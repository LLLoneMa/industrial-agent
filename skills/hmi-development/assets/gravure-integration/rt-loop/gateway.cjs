// Started only by the isolated runner. Use the actual Demo Vue connection and generated client OD.
const fs = require('node:fs'),
  http = require('node:http'),
  ts = require('typescript'),
  v = require('vue');
const { controller, versionGate } = require('./loop.cjs');
const profile = require('./profile.json'),
  od = require('./od.json');
const key = 'ia_sim.command';
const names = Object.keys(od).filter((k) => k.startsWith('ia_sim.') && k !== key);
const counters = { reads: 0, writes: 0, writeOK: 0 };

const compilerOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.CommonJS,
  esModuleInterop: true,
};
function load(m, p) {
  m._compile(ts.transpileModule(fs.readFileSync(p, 'utf8'), { compilerOptions }).outputText, p);
}
require.extensions['.ts'] = load;
const js = require.extensions['.js'];
require.extensions['.js'] = (m, p) =>
  p.endsWith('/assets/available_objects.js') ? load(m, p) : js(m, p);

function start() {
  const loop = controller(profile, (cmd) => h.writeKey(key, cmd));
  const version = versionGate(require('./expected-version.json'), loop.invalidate);
  let current;
  const ids = new Set(names.map((k) => od[k].oid + '/' + od[k].sid));
  let complete = false;
  global.WebSocket = class extends WebSocket {
    constructor(url) {
      if (String(url) !== 'ws://127.0.0.1:27001/ws') throw Error('Unexpected simulation endpoint');
      super(url);
      current = this;
      version.reset();
      this.addEventListener('close', () => {
        if (this === current) version.reset();
      });
      this.addEventListener('message', (e) => {
        if (this !== current) return;
        const m = JSON.parse(e.data);
        if (m.msg_type === 'VersionInfoResponse') {
          if (!version.response(m.msg)) {
            console.error('VERSION_MISMATCH: ServiceCom did not confirm this build');
            process.exit(1);
          }
          console.log('VERSION_OK');
          return;
        }
        if (m.msg_type === 'WriteObjectsResponse' && m.msg.success) counters.writeOK++;
        if (m.msg_type !== 'ReadObjectsResponse' || !version.ready()) return;
        const rows = m.msg.results;
        complete =
          rows.length === ids.size &&
          new Set(rows.map((r) => r.id.oid + '/' + r.id.sid)).size === ids.size &&
          rows.every((r) => ids.has(r.id.oid + '/' + r.id.sid));
        if (!complete) {
          loop.invalidate();
          return;
        }
        counters.reads++;
        // Let the Demo listener consume the entire message before using live values.
        queueMicrotask(() => {
          if (this === current && version.ready() && complete && status.wsConnected && status.machineConnected)
            loop.sample(Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.val])));
        });
      });
    }
    send(data) {
      if (this !== current) throw Error('Stale simulation socket');
      const a = JSON.parse(data);
      if (a.msg_type === 'VersionInfoRequest') version.request();
      if (a.msg_type === 'WriteObjects') {
        if (!version.ready()) throw Error('Simulation version not verified');
        const rows = a.msg.values,
          id = rows[0]?.id;
        if (rows.length !== 1 || id?.oid !== od[key].oid || id?.sid !== od[key].sid)
          throw Error('Only the simulation command is writable');
        counters.writes++;
      } else if (!['AuthRequest', 'PollingConfig', 'VersionInfoRequest'].includes(a.msg_type)) {
        throw Error('Unsupported message');
      }
      return super.send(data);
    }
  };
  const h = require('./src/scripts/connection');
  h.setupTdsConnection({
    protocol: 'ws',
    host: '127.0.0.1:27001',
    path: '/ws',
    pollingIntervalMs: 80,
    clearLiveDataOnDisconnect: true,
  });
  const status = h.useConnectionStatus();
  let fields;
  v.createRenderer({ createComment: () => ({}), insert: () => {} })
    .createApp({
      setup() {
        fields = h.useLiveData(names.map((key) => ({ key, name: key.slice(7) })));
        return () => null;
      },
    })
    .mount({});
  v.watch(
    () => status.machineConnected && status.wsConnected,
    (online) => {
      if (!online) {
        complete = false;
        version.reset();
      }
    },
    { flush: 'sync' }
  );

  const server = http.createServer(async (req, res) => {
    function reply(code, data) {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    }
    try {
      if (req.url !== '/api/gravure') return reply(404, {});
      if (req.method === 'GET') {
        const s = loop.frame();
        return reply(s ? 200 : 503, s || {});
      }
      if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json')
        return reply(403, {});
      let b = '';
      for await (const x of req) {
        b += x;
        if (b.length > 1024) return reply(400, {});
      }
      const code = await loop.request(JSON.parse(b));
      reply(code, { accepted: code === 202 });
    } catch {
      reply(400, {});
    }
  });
  return { loop, server, counters, profile, compilerOptions, version };
}

// A launcher-created private network is mandatory even if someone runs this file directly.
if (
  process.env.IA_SIM_NS !== fs.readlinkSync('/proc/self/ns/net') ||
  Object.keys(require('node:os').networkInterfaces()).some((k) => k !== 'lo')
)
  throw Error('Missing isolated network');
async function ready(ctx) {
  const expected = profile.recipeUnits.reduce(
    (bits, id) => bits | (1 << (Number(id.slice(2)) - 1)),
    0
  );
  const deadline = performance.now() + 12000;
  while (performance.now() < deadline) {
    const s = ctx.loop.state();
    if (s && s.recipe === expected && s.rev === 0 && s.ack === 0 && !s.speed && !s.fault) {
      console.log('RT_READY', profile.units, expected, ctx.counters.reads);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!ctx.version.ready()) throw Error('ServiceCom version response missing');
  throw Error(
    'No advancing RT clock with the expected profile and initial state. Complete frames: ' +
      ctx.counters.reads
  );
}
const verify = process.argv[2] === 'verify' ? require('./verify.cjs')(compilerOptions) : null;
const ctx = start();
ready(ctx)
  .then(() => {
    if (verify) return verify(ctx);
    if (process.argv[3]) {
      return require(process.argv[3]).start({
        host: process.argv[4], dist: process.argv[5], loop: ctx.loop, od,
        expected: require('./expected-version.json'),
      });
    }
    ctx.server.listen('../api.sock');
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
