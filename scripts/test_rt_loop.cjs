const assert = require('node:assert/strict');
const { controller, encode, validValue, versionGate } = require(process.cwd() + '/loop.cjs');
const build = { name: 'rt-app', target: 'linux_x64_sim', version: '0.0.1', dependencies: [] };
let resets = 0;
const gate = versionGate(build, () => resets++);
const good = { success: true, data: { ...build } };
assert.equal(gate.ready(), false);
assert.equal(gate.response(good), false);
gate.request();
assert(gate.response(good) && gate.ready());
gate.reset();
assert(!gate.ready());
assert(!gate.response(good));
for (const invalid of [null, { ...good, success: false }, { ...good, success: 1 },
  { success: true }, ...Object.keys(build).map((key) => ({ success: true, data: { ...build, [key]: 'stale' } }))]) {
  gate.request();
  const before = resets;
  assert(!gate.response(invalid));
  assert(!gate.ready());
  assert.equal(resets, before + 1);
}
gate.request();
assert(gate.response(good));
const profile = { units: 14, contract: 'f'.repeat(64) };
const s = { units: 14, speed: 0, rev: 0, fault: 0, recipe: 3, heartbeat: 1, ack: 0, accepted: 0 };
for (let i = 1; i <= 14; i++) s['dev' + i] = i;
profile.contract.match(/.{1,7}/g).forEach((t, i) => (s['tag' + i] = parseInt(t, 16)));
assert(validValue('recipe', 16383, 14));
assert(!validValue('recipe', 16384, 14));
assert(!validValue('fault', 15, 14));
assert(!validValue('start', 1, 14));
assert(!validValue('start', false, 14));
assert.equal(encode(16383 << 17, 'start', 0), 147456);
const sent = [];
let time = 0;
const c = controller(
  profile,
  (x) => sent.push(x),
  () => time
);
const sample = (patch) => c.sample({ ...s, heartbeat: ++s.heartbeat, ...patch });
(async () => {
  sample({});
  assert.equal(c.frame(), null);
  sample({});
  const body = { session: c.frame().session, revision: 0, action: 'recipe', value: 8193 };
  const pending = c.request(body);
  assert.equal(await c.request(body), 409);
  assert.equal(sent.length, 1);
  assert.equal(sent[0] & 16383, 8193);
  sample({ ack: sent[0], rev: 1, accepted: 1, recipe: 8193 });
  assert.equal(await pending, 202);
  assert(c.frame().units[13].participating);
  assert.equal(await c.request(body), 409);
  sample({ tag9: 0 });
  assert.equal(c.frame(), null);
  sample({});
  sample({});
  assert.equal(await c.request(body), 409);
  time = 601;
  assert.equal(c.frame(), null);
  sample({});
  sample({});
  const delayed = c.request({ ...body, session: c.frame().session });
  sample({ ack: sent[1] + 1, rev: 1, accepted: 1 });
  assert.equal(await delayed, 504);
  assert.equal(c.frame(), null);
  assert.equal(await c.request(body), 503);
  assert.equal(sent.length, 2);
  sample({ ack: sent[1], rev: 1, recipe: 8193, accepted: 1 });
  assert.equal(c.frame().revision, 1);
  assert.equal(c.frame().events.length, 0);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
