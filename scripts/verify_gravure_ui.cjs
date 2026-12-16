// Exercise the built Demo with an isolated C simulation and a separately mocked ServiceCom peer.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createInterface } = require('node:readline');

async function verify(root, browser) {
  const server = spawn(
    process.env.PYTHON || 'python3',
    ['-B', 'edge-gateway/src/gravure_sim.py', '--rt', 'rt-app/application/sim', '--dist', 'hmi/dist'],
    { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const profile = JSON.parse(fs.readFileSync(path.join(root, 'hmi/src/gravure/profile.json'), 'utf8'));
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const errors = [],
    sockets = [];
  ctx.on('page', (page) => {
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('websocket', (s) => sockets.push(s.url()));
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  try {
    const lines = createInterface({ input: server.stdout });
    const url = await Promise.race([
      once(lines, 'line').then(([s]) => s),
      once(server, 'exit').then(() => {
        throw Error('gateway exited');
      }),
    ]);
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/gravure$/);
    const origin = new URL(url).origin;
    await ctx.route('**/*', (route) =>
      route
        .request()
        .url()
        .startsWith(origin + '/')
        ? route.continue()
        : route.abort(),
    );
    const button = (name) => page.getByRole('button', { name, exact: true });
    const click = (name) => button(name).click();
    const wait = (s) => page.getByText(s, { exact: true }).first().waitFor();
    await page.goto(url);
    await wait('仿真在线');
    await page.locator('.gravure-line canvas').waitFor();
    const ids = await page
      .locator('[data-object-id^=PU]')
      .evaluateAll((els) => els.map((el) => el.dataset.objectId));
    assert.deepEqual(
      ids,
      Array.from({ length: profile.units }, (_, i) => 'PU' + (i + 1)),
    );
    await wait(profile.recipeUnits.length + ' 组参与');
    const theme = await button('启动仿真').evaluate((el) =>
      getComputedStyle(el).getPropertyValue('--press-primary').trim(),
    );
    const expected = fs
      .readFileSync(path.join(root, 'hmi/src/gravure/theme.css'), 'utf8')
      .match(/#[a-f0-9]{6}/)[0];
    assert.equal(theme, expected);
    const select = (id) => page.locator('[data-object-id="' + id + '"]').click();
    await select('PU' + profile.units);
    await wait('PU' + profile.units);
    await page.locator('[data-object-id="PU' + profile.units + '"][aria-pressed=true]').waitFor();
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a instanceof CSSTransition)
          .map((a) => a.finished),
      ),
    );
    if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT, fullPage: true });
    console.log('3D', ids.join(' '), 'recipe', profile.recipeUnits, 'theme', theme);
    await select('PU1');
    await wait('配方基准组');
    const follower = profile.recipeUnits[1];
    assert(follower, 'test requires a reference and follower');
    await select(follower);
    await wait('参与组 · 跟随');
    await click('启动仿真');
    await page.waitForFunction(() => document.querySelector('.metrics b').textContent.includes('120'));
    await click('生产准备');
    assert(await button('应用仿真配方').isDisabled());
    await click('套准监测');
    await click('查看套准历史');
    await page.locator('svg path[stroke-width="3"][d*="M"]').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('object'), follower);
    await click('注入仿真报警');
    await click('报警记录');
    await wait(follower + ' 模拟故障');
    await click('复位报警');
    await page.waitForFunction(
      () => document.querySelector('.metrics article:last-child b').textContent === '0',
    );
    await click('工艺调试');
    await click('模拟套准修正');
    await page.waitForFunction(() => document.querySelector('.detail').textContent.includes('0.000 mm'));
    await click('生产准备');
    const id = profile.recipeUnits.at(-1);
    await page.getByLabel(id, { exact: true }).uncheck();
    await click('应用仿真配方');
    await wait(profile.recipeUnits.length - 1 + ' 组参与');
    await page.reload();
    await wait(profile.recipeUnits.length - 1 + ' 组参与');
    console.log('run, reject editing, history, alarm, clear, trim, recipe persistence OK');
    if (fs.existsSync(path.join(root, 'hmi/src/gravure/Report.vue'))) {
      await click('套准统计');
      await page.locator('h2').filter({ hasText: '套准统计' }).waitFor();
      console.log('report OK');
    }
    await ctx.setOffline(true);
    await wait('仿真连接中断');
    assert(await button('启动仿真').isDisabled());
    assert.equal(await page.locator('.metrics article:last-child b').innerText(), '—');
    await ctx.setOffline(false);
    await wait('仿真在线');
    await click('整机总览');
    await page.setViewportSize({ width: 900, height: 720 });
    await page.locator('.gravure-line canvas').waitFor();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(sockets, []);
    console.log('disconnect, recovery, narrow layout, no production sockets OK');
    // Exercise the host client against local test frames only. No real websocket is opened.
    const host = await ctx.newPage();
    let peer;
    await host.routeWebSocket(/.*/, (ws) => {
      if (new URL(ws.url()).pathname === '/ws/') peer = ws;
    });
    await host.route(origin + '/', (r) => r.fulfill({ path: path.join(root, 'hmi/dist/index.html') }));
    await host.goto(origin + '/');
    await host.locator('.sample-card').waitFor();
    assert(peer);
    const exported = JSON.parse(
      fs.readFileSync(path.join(root, 'rt-app/generated/available_objects.json'), 'utf8'),
    );
    const results = Object.entries(exported).map(([key, { oid, sid }]) => ({
      id: { oid, sid },
      value: key.endsWith('error_flag') ? 1 : 321,
    }));
    peer.send(JSON.stringify({ msg_type: 'ReadObjectsResponse', msg: { results } }));
    await host.getByText('321', { exact: true }).waitFor();
    peer.send(JSON.stringify({ msg_type: 'MachineStatus', msg: { connected: false } }));
    await host.getByText('321', { exact: true }).waitFor({ state: 'hidden' });
    assert.deepEqual(errors, []);
    console.log('base ServiceCom read and disconnect (test frames) OK');
  } catch (e) {
    console.error(errors, (await page.locator('body').innerText()).slice(0, 600));
    throw e;
  } finally {
    await ctx.close();
    if (server.exitCode === null) server.kill('SIGINT');
  }
}

(async () => {
  if (!process.argv[2]) throw Error('Specify a built Demo root');
  const browser = await chromium.launch({
    executablePath: process.env.CHROME,
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--disable-background-networking'],
  });
  try {
    await verify(path.resolve(process.argv[2]), browser);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
