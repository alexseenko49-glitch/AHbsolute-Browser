// Headless UI smoke test for shared/ui pages and the Windows chrome renderer.
// Requires Playwright (`npm i -D playwright` or a global install).
//   node scripts/ui-check.mjs [outDir] [--scale=2]
// Fails (exit 1) on console errors / page errors or broken interactions.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { startPreviewServer } from './preview-server.mjs';
import { DEFAULT_TILES } from '../shared/ui/config.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const outDir = path.resolve(process.argv.find((a, i) => i > 1 && !a.startsWith('--')) || 'test-results/ui');
const scale = Number((process.argv.find((a) => a.startsWith('--scale=')) || '--scale=1').split('=')[1]);
fs.mkdirSync(outDir, { recursive: true });

const server = await startPreviewServer(0);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const problems = [];
const check = (cond, msg) => {
  if (!cond) problems.push(msg);
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
};

async function open(url, viewport = { width: 1280, height: 800 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    // Missing textures/favicons are expected in CI before assets exist.
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`${url}: console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`${url}: pageerror: ${e.message}`));
  await page.goto(`${base}${url}`);
  await page.waitForSelector('body.ready');
  await page.waitForTimeout(300);
  return page;
}

// ---------------------------------------------------------------- new tab
{
  const page = await open('/shared/ui/newtab.html');
  // default tiles + the "add site" tile
  check((await page.locator('.tile').count()) === DEFAULT_TILES.length + 1, 'newtab: speed-dial tiles rendered');
  check((await page.locator('html').getAttribute('data-theme')) === 'cosmos-glass', 'newtab: default theme is cosmos-glass');
  await page.fill('#q', 'example.com');
  await page.waitForTimeout(100);
  check((await page.locator('#suggest li').count()) >= 2, 'newtab: omnibox suggestions (url + search) shown');
  await page.fill('#q', '');
  await page.click('#addTile');
  await page.fill('#tileForm input[name=title]', 'Test');
  await page.fill('#tileForm input[name=url]', 'test.example.org');
  await page.click('#tileForm button[value=save]');
  await page.waitForTimeout(200);
  check((await page.locator('.tile__title', { hasText: 'Test' }).count()) === 1, 'newtab: tile added via dialog');
  await page.locator('#q').blur();
  await page.screenshot({ path: path.join(outDir, 'newtab.png') });
  await page.context().close();
}

// ---------------------------------------------------------------- settings
{
  const page = await open('/shared/ui/settings.html');
  check((await page.locator('.theme-card').count()) === 4, 'settings: 4 themes listed');
  await page.screenshot({ path: path.join(outDir, 'settings-appearance.png') });

  await page.click('[data-theme-id=liquid-light]');
  check((await page.locator('html').getAttribute('data-theme')) === 'liquid-light', 'settings: switching theme applies live');
  await page.screenshot({ path: path.join(outDir, 'settings-liquid-light.png') });
  await page.click('[data-theme-id=cosmos-glass]');

  await page.locator('#glass').scrollIntoViewIfNeeded();
  await page.locator('input[data-path="glass.blur"]').fill('40');
  check((await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--glass-blur'))).trim() === '40px', 'settings: glass blur slider updates CSS');
  await page.screenshot({ path: path.join(outDir, 'settings-glass.png'), fullPage: false });
  await page.click('input[data-path="glass.enabled"]', { force: true });
  check((await page.locator('html').getAttribute('data-glass')) === 'off', 'settings: Liquid Glass toggle off');
  await page.click('input[data-path="glass.enabled"]', { force: true });
  check((await page.locator('html').getAttribute('data-glass')) === 'on', 'settings: Liquid Glass toggle on');

  // Toolbar: hide "reload", then drag "menu" before "back".
  await page.locator('#layout').scrollIntoViewIfNeeded();
  await page.click('[data-toggle=reload]', { force: true });
  await page.waitForTimeout(350);
  let cfg = await page.evaluate(() => JSON.parse(localStorage.getItem('ahb.config')));
  check(cfg.layout.toolbar.find((x) => x.id === 'reload').visible === false, 'settings: toolbar item hidden & saved');
  await page.dragAndDrop('.tb-item[data-id=menu] .handle', '.tb-item[data-id=back]', { targetPosition: { x: 20, y: 4 } });
  await page.waitForTimeout(350);
  cfg = await page.evaluate(() => JSON.parse(localStorage.getItem('ahb.config')));
  check(cfg.layout.toolbar[0].id === 'menu', `settings: drag & drop reorders toolbar (first=${cfg.layout.toolbar[0].id})`);
  await page.click('.tb-item[data-id=menu] [data-move="1"]');
  await page.waitForTimeout(350);
  cfg = await page.evaluate(() => JSON.parse(localStorage.getItem('ahb.config')));
  check(cfg.layout.toolbar[1].id === 'menu', 'settings: ↓ button reorders toolbar');
  await page.screenshot({ path: path.join(outDir, 'settings-layout.png') });

  // Export / import JSON
  await page.locator('#advanced').scrollIntoViewIfNeeded();
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#exportJson')]);
  const exported = fs.readFileSync(await download.path(), 'utf8');
  check(JSON.parse(exported).config.layout.toolbar[1].id === 'menu', 'settings: export JSON contains config');
  const modified = JSON.parse(exported);
  modified.config.theme.id = 'dark';
  modified.config.glass.blur = 12;
  const tmp = path.join(outDir, 'import.json');
  fs.writeFileSync(tmp, JSON.stringify(modified));
  await page.setInputFiles('#importJson', tmp);
  await page.waitForTimeout(300);
  check((await page.locator('html').getAttribute('data-theme')) === 'dark', 'settings: import JSON applies theme');
  // Raw JSON editor
  await page.fill('#jsonEditor', '{ broken');
  await page.click('#applyJson');
  check(await page.locator('#jsonError').isVisible(), 'settings: invalid JSON is rejected with an error');
  await page.fill('#jsonEditor', JSON.stringify({ theme: { id: 'cosmos-glass' }, language: 'en' }));
  await page.click('#applyJson');
  await page.waitForTimeout(100);
  check((await page.locator('#nav a[href="#glass"]').innerText()).includes('Liquid Glass') && (await page.locator('html').getAttribute('lang')) === 'en', 'settings: JSON apply switches language to English');
  page.once('dialog', (d) => d.accept());
  await page.click('#resetAll');
  await page.waitForTimeout(100);
  check((await page.locator('html').getAttribute('lang')) === 'ru', 'settings: reset to defaults');
  await page.context().close();
}

// ---------------------------------------------------------------- mobile settings & newtab (Android-like)
{
  const page = await open('/shared/ui/settings.html', { width: 400, height: 860 });
  await page.screenshot({ path: path.join(outDir, 'settings-mobile.png') });
  await page.context().close();
  const nt = await open('/shared/ui/newtab.html', { width: 400, height: 860 });
  await nt.screenshot({ path: path.join(outDir, 'newtab-mobile.png') });
  await nt.context().close();
}

// ---------------------------------------------------------------- history / bookmarks
{
  const page = await open('/shared/ui/history.html');
  await page.evaluate(() => {
    const now = Date.now();
    localStorage.setItem(
      'ahb.history',
      JSON.stringify([
        { id: 'a', url: 'https://github.com/', title: 'GitHub', time: now },
        { id: 'b', url: 'https://ru.wikipedia.org/', title: 'Википедия', time: now - 86400000 },
      ]),
    );
  });
  await page.reload();
  await page.waitForSelector('body.ready');
  check((await page.locator('.lp-item').count()) === 2, 'history: entries listed and grouped');
  await page.screenshot({ path: path.join(outDir, 'history.png') });
  await page.context().close();
  const bm = await open('/shared/ui/bookmarks.html');
  await bm.click('#add');
  await bm.fill('.ahb-ask input[name=url]', 'github.com');
  await bm.click('.ahb-ask button[value=ok]');
  await bm.waitForTimeout(200);
  check((await bm.locator('.lp-item').count()) === 1, 'bookmarks: add via dialog');
  await bm.context().close();
}

// ---------------------------------------------------------------- Android transport (mocked WebMessageListener)
{
  const ctx = await browser.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: scale, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => {
    let stored = {};
    window.__androidCalls = [];
    window.AHBAndroid = {
      onmessage: null,
      postMessage(s) {
        const { id, method, params } = JSON.parse(s);
        window.__androidCalls.push(method);
        let result = null;
        if (method === 'getConfig') result = stored;
        if (method === 'setConfig') (stored = params), (result = true);
        if (method === 'getAppInfo') result = { version: '1.0.0', engine: 'WebView', platform: 'Android 15' };
        setTimeout(() => this.onmessage({ data: JSON.stringify({ id, result }) }), 0);
      },
    };
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`android: pageerror: ${e.message}`));
  await page.goto(`${base}/shared/ui/settings.html`);
  await page.waitForSelector('body.ready');
  check((await page.locator('html').getAttribute('data-platform')) === 'android', 'android: bridge picks the AHBAndroid transport');
  check((await page.locator('.tb-item[data-id=downloads]').count()) === 0 && (await page.locator('.tb-item[data-id=tabs]').count()) === 1, 'android: toolbar editor shows Android items');
  await page.click('[data-theme-id=dark]');
  await page.waitForTimeout(400);
  check((await page.evaluate(() => window.__androidCalls)).includes('setConfig'), 'android: settings saved through native bridge');
  await page.screenshot({ path: path.join(outDir, 'android-settings.png') });
  await ctx.close();
}

// ---------------------------------------------------------------- Windows chrome renderer (mocked IPC)
if (fs.existsSync(path.resolve('windows/src/renderer/index.html'))) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: scale, reducedMotion: 'reduce' });
  await ctx.addInitScript({ path: path.resolve('scripts/mock-chrome-api.js') });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`chrome: pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`chrome: console: ${m.text()}`));
  await page.goto(`${base}/windows/src/renderer/index.html`);
  await page.waitForSelector('body.ready');
  await page.waitForTimeout(300);
  check((await page.locator('.tab').count()) === 3, 'chrome: tab strip renders mocked tabs');
  check((await page.locator('#toolbar .icon-btn').count()) >= 4, 'chrome: toolbar buttons rendered from config');
  await page.screenshot({ path: path.join(outDir, 'chrome.png') });
  await page.click('#omnibox');
  await page.keyboard.type('погода');
  await page.waitForTimeout(150);
  check((await page.locator('#omniDrop li').count()) >= 1, 'chrome: omnibox dropdown');
  await page.screenshot({ path: path.join(outDir, 'chrome-omnibox.png') });
  await page.keyboard.press('Escape');
  await page.click('[data-tb=menu]');
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(outDir, 'chrome-menu.png') });
  await ctx.close();
}

await browser.close();
server.close();
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n${problems.join('\n')}`);
  process.exit(1);
}
console.log(`\nAll UI checks passed. Screenshots: ${outDir}`);
