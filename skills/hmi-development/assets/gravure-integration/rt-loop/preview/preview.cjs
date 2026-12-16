// HTTPS terminates at the authenticated IDE port. Only this server handles HTTP.
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { performance } = require('node:perf_hooks');

function validHost(host) {
  return typeof host === 'string' && host.length <= 253 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host);
}

// No client-selected destinations. Discard all browser payloads after checking the
// message type. The diagnostic subscription is built only from this SDK's export.
function diagnostics(browser, od, expected, WS = require('ws')) {
  const rt = new WS('ws://127.0.0.1:27001/ws', { handshakeTimeout: 2000, perMessageDeflate: false });
  const values = ['rt_error.error_flag', 'rt_error.error_nr'].map(k => {
    const { oid, sid } = od[k];
    return { oid, sid };
  });
  const stop = () => { rt.terminate(); browser.terminate(); };
  browser.on('close', () => rt.terminate()).on('error', stop);
  rt.on('close', () => browser.terminate()).on('error', stop);
  browser.on('message', (data, binary) => {
    try {
      if (binary || !['AuthRequest', 'PollingConfig', 'VersionInfoRequest'].includes(JSON.parse(data).msg_type)) stop();
    } catch { stop(); }
  });
  let verified = false, reported = false;
  const timer = setTimeout(() => { if (!reported) stop(); }, 4000);
  rt.once('close', () => clearTimeout(timer));
  rt.on('open', () => {
    const send = (msg_type, msg) => rt.send(JSON.stringify({ msg_type, msg }));
    send('AuthRequest', { clientId: 'ia-preview-' + randomBytes(6).toString('hex') });
    send('PollingConfig', { intervalMs: 100, values });
    send('VersionInfoRequest', {});
  });
  rt.on('message', data => {
    try {
      const { msg_type: type, msg } = JSON.parse(data);
      if (type === 'VersionInfoResponse') {
        if (!msg.success || !require('node:util').isDeepStrictEqual(msg.data, expected)) return stop();
        verified = true;
      } else if (type === 'ReadObjectsResponse') {
        if (!verified) return;
        // ServiceCom may poll before the original Demo has registered its OD.
        // Never forward an empty sample or extend the first-sample deadline.
        if (!reported && Array.isArray(msg.results) && !msg.results.length) return;
        if (msg.results.length !== 2 || !values.every(v => msg.results.some(
          r => r.id.oid === v.oid && (r.id.sid || 0) === v.sid))) return stop();
        if (!reported) {
          clearTimeout(timer);
          console.log('DIAG_VERSION_OK 2');
        }
        reported = true;
      } else if (type !== 'MachineStatus') return;
      if (browser.bufferedAmount > 65536) return stop();
      browser.send(data.toString());
    } catch { stop(); }
  });
}

const mime = {
  '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
  '.webp': 'image/webp', '.json': 'application/json', '.ico': 'image/x-icon'
};

function front({ host, dist, od, expected, loop, input, now = () => performance.now() }) {
  if (!validHost(host)) throw Error('Use the exact HTTPS preview hostname');
  const wss = new (require('ws').WebSocketServer)({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
  const pending = new Map();
  const name = '__Host-iaPreview=';
  const origin = 'https://' + host;
  let active, until = 0;
  function revoke() {
    active = undefined;
    pending.clear();
    for (const socket of wss.clients) socket.terminate();
  }
  const clock = setInterval(() => {
    if (active && now() >= until) revoke();
    for (const [code, item] of pending) if (now() >= item.end) pending.delete(code);
  }, 500);
  input.on('line', line => {
    if (line === 'revoke') { revoke(); return console.log('PREVIEW_REVOKED'); }
    const item = pending.get(line.trim().toUpperCase());
    if (!item || now() >= item.end) return console.log('Pairing request unknown or expired');
    revoke();
    active = item.cookie;
    until = now() + 600000;
    console.log('PREVIEW_PAIRED 600');
  });
  input.once('close', revoke);
  function authorized(req) {
    return !!active && now() < until && (req.headers.cookie || '').split(/;\s*/).includes(name + active);
  }
  function valid(req, strict) {
    return req.headersDistinct.host?.length === 1 && req.headers.host === host &&
      ((!strict && !req.headersDistinct.origin) ||
       (req.headersDistinct.origin?.length === 1 && req.headers.origin === origin));
  }
  const server = http.createServer({ requestTimeout: 5000, headersTimeout: 5000 }, async (req, res) => {
    function reply(code, body = '{}', type = 'application/json') {
      res.writeHead(code, {
        'Cache-Control': 'no-store', 'Content-Type': type,
        'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' wss://" + host + "; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      });
      res.end(body);
    }
    const post = req.method === 'POST';
    if (!valid(req, post) || (!post && req.method !== 'GET') || !req.url.startsWith('/') ||
        req.url.startsWith('//')) return reply(403);
    const page = req.url.split('?')[0];
    const entry = page === '/' || page === '/gravure';
    if (!authorized(req)) {
      if (!entry || post || active || pending.size >= 16) return reply(403);
      const code = randomBytes(6).toString('hex').toUpperCase();
      const cookie = randomBytes(32).toString('hex');
      pending.set(code, {cookie, end: now() + 120000});
      res.setHeader('Set-Cookie', name + cookie + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=720');
      return reply(403, '工业仿真预览 · 等待配对\n\n请在启动预览的终端输入本页编号并回车，然后刷新页面。\n编号 ' +
        code + '（2 分钟内有效）\n只确认自己浏览器显示的编号。', 'text/plain; charset=utf-8');
    }
    try {
      if (req.url === '/api/gravure' && loop) {
        if (!post) {
          const frame = loop.frame();
          return frame ? reply(200, JSON.stringify(frame)) : reply(503);
        }
        if (req.headers['content-type'] !== 'application/json' || req.headers['transfer-encoding'] ||
            !/^[1-9]\d{0,3}$/.test(req.headers['content-length']) || +req.headers['content-length'] > 1024)
          return reply(400);
        let raw = '';
        req.setTimeout(3000, () => req.destroy());
        for await (const chunk of req) raw += chunk;
        if (!authorized(req)) return reply(403);
        const code = await loop.request(JSON.parse(raw));
        console.log('PREVIEW_COMMAND', code);
        return reply(code, JSON.stringify({ accepted: code === 202 }));
      }
      if (post) return reply(403);
      if (entry) {
        const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
          .replace(/<link\b[^>]*(?:https?:\/\/|rel="icon")[^>]*>/g, '')
          .replace('<head>', '<head><meta name="ia-preview" content="isolated">');
        return reply(200, html, 'text/html; charset=utf-8');
      }
      if (!(page === '/version.json' || /^\/(?:assets|demo\/images)\/[\w./-]+$/.test(page)) ||
          page.includes('..') || !Object.hasOwn(mime, path.extname(page))) return reply(404);
      const file = path.join(dist, page);
      if (!fs.existsSync(file) || fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) return reply(404);
      return reply(200, fs.readFileSync(file), mime[path.extname(file)]);
    } catch { return reply(400); }
  });
  server.on('upgrade', (req, socket, head) => {
    if (!valid(req, true) || !authorized(req) || req.url !== '/ws/' || req.method !== 'GET' || wss.clients.size >= 4)
      return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    wss.handleUpgrade(req, socket, head, browser => diagnostics(browser, od, expected));
  });
  server.once('close', () => { clearInterval(clock); revoke(); });
  return server;
}

function start(options) {
  const input = require('node:readline').createInterface({ input: process.stdin, terminal: false });
  front({ ...options, input }).listen('../preview.sock');
}

if (require.main === module && process.argv[2] === 'relay') {
  // Only a private Unix socket reaches the namespace. Never forward a device port.
  const server = net.createServer(client => {
    const peer = net.connect('preview.sock');
    const close = () => { client.destroy(); peer.destroy(); };
    client.on('error', close).on('close', close).setTimeout(30000, close);
    peer.on('error', close).on('close', close);
    client.pipe(peer).pipe(client);
  });
  server.maxConnections = 32;
  server.listen(8080, '127.0.0.1', () => console.log('PREVIEW_READY 8080'));
}

module.exports = { start, front, validHost, diagnostics };

