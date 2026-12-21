'use strict';
// AHbsolute Browser — Electron main process entry point.
const { app, session, Menu } = require('electron');
const protocol = require('./protocol');
const services = require('./services');
const security = require('./security');
const { registerIpc } = require('./ipc');
const { BrowserController } = require('./browser');
const sessionRestore = require('./session-restore');

app.setName('AHbsolute Browser');
if (process.platform === 'win32') app.setAppUserModelId('com.ahbsolute.browser');

// Must happen before 'ready'.
protocol.registerPrivileged();
// Sandbox every renderer. (Skipped only when explicitly launched with
// --no-sandbox, e.g. headless CI running as root, where Chromium requires it.)
if (!app.commandLine.hasSwitch('no-sandbox')) app.enableSandbox();
security.hardenWebContents();

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const target = [...services.controllers].pop();
    const urls = urlsFromArgv(argv);
    if (!target) return void new BrowserController({ urls });
    for (const u of urls) target.newTab({ url: u });
    if (target.win.isMinimized()) target.win.restore();
    target.win.focus();
  });
  app.whenReady().then(start);
}

/** URLs / files passed on the command line (e.g. when set as default browser). */
function urlsFromArgv(argv) {
  return argv.slice(app.isPackaged ? 1 : 2).filter((a) => /^(https?:\/\/|ahb:\/\/|file:\/\/)/i.test(a) || /\.(html?|pdf|svg)$/i.test(a)).map((a) => (/^[a-z]+:\/\//i.test(a) ? a : require('node:url').pathToFileURL(a).href));
}

async function start() {
  await services.init();
  Menu.setApplicationMenu(null); // frameless chrome draws its own UI
  security.applyPrivacy(services.config);
  security.setupSession(session.defaultSession, services);
  registerIpc();

  const cliUrls = urlsFromArgv(process.argv);
  const restored = cliUrls.length ? [] : sessionRestore.restorable();
  if (restored.length) {
    for (const w of restored) {
      const c = new BrowserController({ urls: w.urls, activeIndex: w.activeIndex, bounds: w.bounds });
      if (w.maximized) c.win.maximize();
    }
  } else {
    new BrowserController({ urls: cliUrls });
  }

  app.on('activate', () => {
    if (!services.controllers.size) new BrowserController();
  });
}

app.on('before-quit', () => {
  sessionRestore.saveAll();
  services.configFile?.flush();
  services.history?.f.flush();
  services.bookmarks?.f.flush();
});

app.on('will-quit', async (e) => {
  if (services.config?.privacy.clearOnExit && !app.__ahbCleared) {
    e.preventDefault();
    app.__ahbCleared = true;
    await services.clearBrowsingData().catch(() => {});
    services.history.f.flush();
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ----------------------------------------------------------------------------
// Smoke test hook (used by CI / developers): `electron . --ahb-smoke=<dir>`
// opens the browser, exercises internal pages and a web page, saves
// screenshots of the chrome and the active tab (plus their layout) into <dir>,
// prints a JSON report prefixed with AHB_SMOKE and quits.
const smokeArg = process.argv.find((a) => a.startsWith('--ahb-smoke='));
if (smokeArg) {
  const dir = smokeArg.slice('--ahb-smoke='.length);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  app.whenReady().then(async () => {
    const fs = require('node:fs');
    const path = require('node:path');
    fs.mkdirSync(dir, { recursive: true });
    await wait(3000);
    const report = { errors: [] };
    const c = [...services.controllers][0];
    const shot = async (name) => {
      await wait(1200);
      fs.writeFileSync(path.join(dir, `${name}-chrome.png`), (await c.chrome.webContents.capturePage()).toPNG());
      fs.writeFileSync(path.join(dir, `${name}-tab.png`), (await c.active.wc.capturePage()).toPNG());
      fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ insets: c.insets, size: c.win.getContentBounds() }));
    };
    try {
      report.windows = services.controllers.size;
      c.newTab({ url: 'ahb://newtab' });
      await wait(1500);
      report.newtabTiles = await c.active.wc.executeJavaScript('document.querySelectorAll(".tile").length');
      report.newtabHasBridge = await c.active.wc.executeJavaScript('typeof window.ahbNative === "object"');
      await shot('newtab');
      c.newTab({ url: 'ahb://settings' });
      await wait(1500);
      report.settingsTheme = await c.active.wc.executeJavaScript('document.documentElement.dataset.theme');
      report.configRoundTrip = await c.active.wc.executeJavaScript('window.ahb.getConfig().then(c => c.glass.enabled === true && c.theme.id === "cosmos-glass")');
      await shot('settings');
      c.navigate('example.com');
      await wait(3500);
      report.webPage = c.active.url;
      report.webPageHasNoBridge = await c.active.wc.executeJavaScript('typeof window.ahbNative === "undefined" && typeof window.chromeApi === "undefined"');
      report.tabs = c.state().tabs.map((t) => t.title || t.url);
    } catch (e) {
      report.errors.push(String((e && e.stack) || e));
    }
    console.log(`AHB_SMOKE ${JSON.stringify(report)}`);
    app.exit(report.errors.length ? 1 : 0);
  });
}
