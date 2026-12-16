// Run the installed Vue component, excluding WebGL, CSS and optional report rendering.
const assert = require('node:assert/strict'),
  v = require('vue'),
  ts = require('typescript');
const fs = require('node:fs'),
  sc = require('vue/compiler-sfc');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Compile before opening ServiceCom. Synchronous compilation during a live
// subscription can prevent the Demo's WebSocket watchdog from receiving frames.
module.exports = function prepare(compilerOptions) {
  const routerLib = require('vue-router');
  const router = routerLib.createRouter({
    history: routerLib.createMemoryHistory(),
    routes: [{ path: '/gravure', component: { render: () => null } }],
  });

  require.extensions['.vue'] = (m, p) => {
    if (p.endsWith('GravureLine.vue')) {
      m.exports = { render: () => null };
      return;
    }
    const descriptor = sc.parse(fs.readFileSync(p, 'utf8'), { filename: p }).descriptor;
    const compiled = sc.compileScript(descriptor, { id: 'press', inlineTemplate: true });
    m._compile(ts.transpileModule(compiled.content, { compilerOptions }).outputText, p);
  };
  require.extensions['.css'] = () => {};
  fs.mkdirSync('line', { recursive: true });
  fs.writeFileSync('line/GravureLine.vue', '');
  fs.writeFileSync('theme.css', '');
  fs.writeFileSync('pages.ts', 'export const Report=null;');
  const Press = require('./Press.vue').default;
  return async function verify({ loop, server, counters, profile }) {
    let displayedSession;
    function el(type, text = '') {
      return {
        type,
        text,
        props: {},
        children: [],
        events: {},
        addEventListener(k, f) {
          this.events[k] = f;
        },
        removeEventListener(k) {
          delete this.events[k];
        },
        getAttribute(k) {
          return this.props[k];
        },
      };
    }
    function remove(n) {
      if (n.parent) {
        const a = n.parent.children;
        let i = a.indexOf(n);
        if (i >= 0) a.splice(i, 1);
      }
    }
    const r = v.createRenderer({
      createElement: (t) => el(t),
      createComment: () => el('#comment'),
      createText: (t) => el('#text', t),
      setText(n, s) {
        n.text = s;
      },
      setElementText(n, s) {
        n.text = s;
        n.children = [];
      },
      patchProp(n, k, prev, a) {
        n.props[k] = a;
        if (k === 'value') {
          n._value = a;
          n.value = a;
        }
      },
      insert(n, p, a) {
        remove(n);
        n.parent = p;
        const i = p.children.indexOf(a);
        if (i < 0) p.children.push(n);
        else p.children.splice(i, 0, n);
      },
      remove,
      parentNode: (n) => n.parent,
      nextSibling: (n) => n.parent?.children[n.parent.children.indexOf(n) + 1],
      setScopeId() {},
      insertStaticContent(s, p, a) {
        const n = el('static', s);
        n.parent = p;
        p.children.push(n);
        return [n, n];
      },
    });
    const root = el('root');
    const all = (n) => [n, ...n.children.flatMap(all)],
      text = (n) => n.text + n.children.map(text).join('');
    const button = (s) => all(root).find((n) => n.type === 'button' && text(n).trim() === s);
    async function until(f, label, ms = 5000) {
      for (let j = 0; j < ms / 40; j++) {
        if (f()) return;
        await wait(40);
      }
      throw Error(label + ' ' + text(root).slice(0, 180));
    }
    async function click(s) {
      const b = button(s);
      assert(b, 'missing ' + s);
      assert(!b.props.disabled, 'disabled ' + s);
      b.props.onClick({});
      await v.nextTick();
      await wait(45);
    }
    const seen = (t) => text(root).includes(t);
    async function check(label, predicate) {
      let s;
      await until(() => {
        const frame = loop.frame();
        if (!frame || frame.session !== displayedSession) return false;
        s = loop.state();
        return s && predicate();
      }, label);
      console.log('UI', label, s.rev, s.speed, s.recipe, s.fault, counters.reads, counters.writes);
    }
    const n = profile.units,
      ids = profile.recipeUnits;
    const mask = ids.reduce((bits, id) => bits | (1 << (Number(id.slice(2)) - 1)), 0);
    const first = ids[0];
    await router.push('/gravure?page=工艺调试&object=' + first);
    await router.isReady();
    assert.equal(loop.state().recipe, mask);
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    const orig = fetch,
      origin = 'http://127.0.0.1:' + server.address().port;
    global.fetch = async (path, opts) => {
      assert.equal(path, '/api/gravure');
      const response = await orig(origin + path, opts);
      if (!opts.method)
        displayedSession = response.ok ? (await response.clone().json()).session : undefined;
      return response;
    };
    global.window = { setTimeout, clearTimeout };
    const app = r.createApp(Press);
    app.use(router);
    app.mount(root);
    const read = () => loop.state();
    const ready = () =>
      seen('仿真在线') && seen(ids.length + ' 组参与') && !button('启动仿真').props.disabled;
    await check('online', ready);
    const session = loop.frame().session;
    const start = button('启动仿真').props.onClick;
    start({});
    start({});
    await check('running', () => seen('120') && read().speed === 120 && seen('仿真指令已回读'));
    assert.equal(counters.writes, 1);
    await click('生产准备');
    assert(button('应用仿真配方').props.disabled);
    assert.equal(await loop.request({ action: 'recipe', value: 1, revision: 0, session }), 409);
    assert.equal(counters.writes, 1);
    // Deliberately bypass the disabled widget to check rejection by the RT itself.
    assert.equal(await loop.request({ action: 'recipe', value: 1, revision: 1, session }), 409);
    assert.equal(read().rev, 1);
    assert.equal(read().recipe, mask);
    assert.equal(counters.writes, 2);
    await click('工艺调试');
    await click('注入仿真报警');
    await click('报警记录');
    await check(
      'fault',
      () =>
        seen(first + ' 模拟故障') &&
        !button('复位报警').props.disabled &&
        read().speed === 0 &&
        read().fault === Number(first.slice(2))
    );
    await click('复位报警');
    await check(
      'clear',
      () => read().rev === 3 && !seen(first + ' 模拟故障') && !button('启动仿真').props.disabled
    );
    await click('生产准备');
    // Always include the last physical unit, even on the 14-unit configuration.
    let next = 1 | (1 << (n - 1));
    if (mask === next) next |= 2;
    for (let i = 0; i < n; i++) {
      const id = 'PU' + (i + 1),
        active = !!(next & (1 << i));
      if (ids.includes(id) === active) continue;
      const box = all(root).find((e) => e.type === 'input' && e.value === id);
      assert(box && !box.props.disabled, id);
      box.checked = active;
      box.events.change({ target: box });
      await v.nextTick();
    }
    await click('应用仿真配方');
    await check(
      'recipe',
      () =>
        seen(next.toString(2).replaceAll('0', '').length + ' 组参与') &&
        read().recipe === next &&
        !button('启动仿真').props.disabled
    );
    await click('工艺调试');
    await click('PU' + n);
    await click('模拟套准修正');
    await check(
      'trim',
      () =>
        read().rev === 5 &&
        read()['dev' + n] === 0 &&
        seen('0.000 mm') &&
        !button('启动仿真').props.disabled
    );
    async function startStop(expected) {
      await click('启动仿真');
      await check('start', () => read().speed === 120 && seen('120'));
      await click('停止仿真');
      await check(
        'stop',
        () => read().rev === expected && read().speed === 0 && !button('启动仿真').props.disabled
      );
    }
    await startStop(7);
    assert.equal(counters.writes, 8);
    assert.equal(counters.writeOK, 8);
    assert.equal(loop.frame().events.length, 7);
    fs.writeFileSync('cycle-tested', 'ok');
    await until(() => seen('数据无效') && button('启动仿真').props.disabled, 'offline');
    assert.equal(counters.writes, 8);
    assert.equal(loop.frame(), null);
    fs.writeFileSync('offline-tested', 'ok');
    await until(
      () => ready() && read()?.rev === 0 && displayedSession === loop.frame()?.session,
      'recover',
      12000
    );
    assert.notEqual(loop.frame().session, session);
    assert.equal(read().speed, 0);
    assert.equal(read().recipe, mask);
    assert.equal(loop.frame().events.length, 0);
    assert.equal(await loop.request({ action: 'start', value: 0, revision: 0, session }), 409);
    assert.equal(counters.writes, 8);
    await startStop(2);
    assert.equal(counters.writeOK, 10);
    assert.equal(counters.writes, 10);
    console.log('RECOVERY_OK', n, mask, next, counters.reads, counters.writes);
    process.exit(0);
  };
};
