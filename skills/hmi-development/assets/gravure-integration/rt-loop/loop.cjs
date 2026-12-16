// One controller owns a private simulation RT. No machine endpoints or OD IDs are configurable.
const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const actions = ['start', 'stop', 'recipe', 'fault', 'clear', 'trim'];
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Require a new response on the current socket after every reconnect.
function versionGate(expected, invalidate) {
  let pending = false, verified = false;
  function reset() {
    pending = verified = false;
    invalidate();
  }
  return {
    reset,
    request() {
      reset();
      pending = true;
    },
    response(msg) {
      verified = pending && msg?.success === true && isDeepStrictEqual(msg.data, expected);
      pending = false;
      if (!verified) invalidate();
      return verified;
    },
    ready: () => verified,
  };
}

function validValue(action, value, n) {
  if (!Number.isInteger(value)) return false;
  if (action === 'recipe') return value > 0 && value < 2 ** n;
  if (action === 'trim' || action === 'fault') return value >= 1 && value <= n;
  return actions.includes(action) && value === 0;
}

function encode(ack, action, value) {
  const next = ((ack >>> 17) % 16383) + 1;
  return next * 131072 + (actions.indexOf(action) + 1) * 16384 + value;
}

function controller(profile, write, now = () => performance.now()) {
  const tags = profile.contract.match(/.{1,7}/g).map((s) => parseInt(s, 16));
  const history = [],
    events = [];
  let session = randomUUID(),
    latest,
    pulse,
    changedAt,
    pending,
    uncertain;
  function invalidate() {
    if (pulse === undefined) return;
    session = randomUUID();
    latest = pulse = undefined;
    history.length = events.length = 0;
  }
  function state() {
    if (now() - changedAt > 600) invalidate();
    return latest;
  }
  function sample(s) {
    const n = profile.units;
    if (
      !s ||
      !['speed', 'rev', 'fault', 'recipe', 'heartbeat', 'ack', 'accepted'].every((k) =>
        Number.isInteger(s[k])
      ) ||
      s.units !== n ||
      tags.some((v, i) => s['tag' + i] !== v) ||
      s.speed < 0 ||
      s.speed > 120 ||
      s.recipe < 1 ||
      s.recipe >= 2 ** n ||
      s.fault < 0 ||
      s.fault > n ||
      s.rev < 0 ||
      s.ack < 0 ||
      s.heartbeat < 0 ||
      (s.fault !== 0 && !(s.recipe & (1 << (s.fault - 1)))) ||
      ![0, 1].includes(s.accepted) ||
      Array.from({ length: n }, (_, i) => s['dev' + (i + 1)]).some((x) => !Number.isInteger(x))
    ) {
      invalidate();
      return;
    }
    state();
    if (s.heartbeat < pulse) invalidate();
    if (s.heartbeat === pulse) return;
    const priming = pulse === undefined;
    pulse = s.heartbeat;
    changedAt = now();
    if (priming) return; // First require a moving RT clock, including after reconnect.
    if (uncertain && s.ack === uncertain) uncertain = undefined;
    const units = Array.from({ length: n }, (_, i) => {
      const bit = 1 << i,
        participating = !!(s.recipe & bit),
        reference = participating && !(s.recipe & (bit - 1));
      const dev = s['dev' + (i + 1)],
        follower = participating && !reference;
      return {
        id: 'PU' + (i + 1),
        participating,
        reference,
        alarm: s.fault === i + 1,
        deviation: follower ? dev / 1000 : null,
        horizontalDeviation: follower ? dev / -2000 : null,
      };
    });
    latest = { ...s, units };
    if (!history.length || pulse % 5 === 1) {
      history.push({
        time: Date.now(),
        speed: s.speed,
        values: Object.fromEntries(units.map((u) => [u.id, u.deviation])),
      });
      if (history.length > 90) history.shift();
    }
  }
  function frame() {
    const s = state();
    if (!s || uncertain) return null;
    return {
      source: 'simulation',
      session,
      sequence: s.heartbeat,
      profile,
      revision: s.rev,
      speed: s.speed,
      units: s.units,
      history,
      events,
    };
  }
  async function request(b) {
    const s = state();
    if (!s || uncertain) return 503;
    if (
      !b ||
      pending ||
      b.session !== session ||
      b.revision !== s.rev ||
      !validValue(b.action, b.value, profile.units)
    )
      return 409;
    const { action, value } = b;
    const command = encode(s.ack, action, value);
    pending = command;
    try {
      await write(command);
      for (let i = 0; i < 50; i++) {
        await delay(20);
        const a = state();
        if (!a || b.session !== session) break;
        if (a.ack !== command) continue;
        if (!a.accepted && a.rev === s.rev) return 409;
        if (a.accepted && a.rev === (s.rev + 1) % 1000000000) {
          events.push({ time: Date.now(), action, value });
          if (events.length > 32) events.shift();
          return 202;
        }
      }
    } catch {
      /* Lost transport has unknown effect. Do not retry. */
    } finally {
      pending = undefined;
    }
    uncertain = command;
    return 504;
  }
  return { frame, request, sample, invalidate, state };
}

module.exports = { controller, validValue, encode, versionGate };
