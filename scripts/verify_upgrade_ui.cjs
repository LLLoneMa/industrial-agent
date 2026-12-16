// Test only the isolated six-unit preview from verify_lifecycle.py. No request leaves the browser.
const { chromium } = require('playwright');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');

async function check(browser, dist, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, locale: 'zh-CN', serviceWorkers: 'block' });
  const errors = [];
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://preview.invalid') return route.abort();
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!/^[A-Za-z0-9._/-]+$/.test(name) || name.includes('..')) return route.abort();
    const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml' };
    try {
      await route.fulfill({ contentType: types[path.extname(name)], body: await fs.readFile(path.join(dist, name)) });
    } catch {
      await route.fulfill({ status: 404, body: '' });
    }
  });
  const click = name => page.getByRole('button', { name, exact: true }).click();
  await page.goto('https://preview.invalid/#/registration');
  const units = page.locator('article.deviation-card');
  await units.nth(5).waitFor();
  assert.equal(await units.count(), 6);
  assert.match(await page.locator('.source').innerText(), /未连接设备/);
  const theme = await page.locator('.unified-console').evaluate(el => getComputedStyle(el).getPropertyValue('--ui-primary').trim());
  assert.equal(theme, '#124e76');
  await click('演示场景');
  await click('模拟运行');
  await click('历史曲线');
  const curves = page.locator('button.deviation-card');
  await curves.nth(5).waitFor();
  assert.equal(await curves.count(), 6);
  await curves.nth(2).click();
  await page.waitForFunction(() => location.hash.includes('trend=PU3'));
  const label = page.locator('.history-detailed .axis-unit');
  await page.locator('.history-detailed .hmi-chart-surface svg').waitFor();
  await page.waitForFunction(() => /纵向\s*[1-9]\d*/.test(document.querySelector('.history-detailed .axis-unit')?.innerText || ''));
  assert.match(await label.innerText(), /套准有效样本/);
  const weight = await label.evaluate(el => getComputedStyle(el).fontWeight);
  assert.equal(weight, '600');
  const samples = await label.innerText();
  await click('偏差统计');
  await page.locator('.statistics-panel').waitFor();
  await click('当前偏差');
  await units.nth(5).waitFor();
  assert.deepEqual(errors, []);
  await page.close();
  return { width, height, units: 6, theme, weight, selection: 'PU3', samples, errors };
}

(async () => {
  if (!process.argv[2]) throw new Error('需要隔离示范的 dist 目录');
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, headless: true,
                                          args: ['--disable-background-networking'] });
  try {
    const results = [];
    for (const [w, h] of [[1920, 1080], [1280, 720]]) {
      results.push(await check(browser, path.resolve(process.argv[2]), w, h));
    }
    console.log(JSON.stringify({ version: browser.version(), results }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
