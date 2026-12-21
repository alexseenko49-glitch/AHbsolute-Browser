'use strict';
// App-wide services shared by all windows: configuration, history, bookmarks,
// downloads, search suggestions, and event broadcasting to UIs.
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, net, session, webContents, shell } = require('electron');
const paths = require('./paths');
const { JsonFile, History, Bookmarks, uid } = require('./store');

/** @type {typeof import('../../../shared/ui/config.js')} */
let configLib;
/** @type {typeof import('../../../shared/ui/search.js')} */
let searchLib;

const services = {
  configFile: null,
  history: null,
  bookmarks: null,
  sessionFile: null,
  downloads: [], // { id, filename, path, url, state, received, total, startTime }
  downloadItems: new Map(),
  controllers: new Set(), // BrowserController instances
  get search() {
    return searchLib;
  },
  get configLib() {
    return configLib;
  },

  async init() {
    // shared/ui is ESM; load it from CommonJS with dynamic import.
    configLib = await import(pathToFileURL(path.join(paths.sharedUi, 'config.js')).href);
    searchLib = await import(pathToFileURL(path.join(paths.sharedUi, 'search.js')).href);
    this.configFile = new JsonFile('config.json', () => configLib.defaultConfig());
    this.configFile.data = configLib.normalizeConfig(this.configFile.data);
    this.history = new History();
    this.bookmarks = new Bookmarks();
    this.sessionFile = new JsonFile('session.json', { windows: [] });
  },

  get config() {
    return this.configFile.get();
  },

  setConfig(next) {
    const prev = this.config;
    const config = configLib.normalizeConfig(next);
    this.configFile.set(config);
    this.broadcast('config', config);
    if (prev.privacy.doNotTrack !== config.privacy.doNotTrack || prev.privacy.blockThirdPartyCookies !== config.privacy.blockThirdPartyCookies) {
      require('./security').applyPrivacy(config);
    }
    return config;
  },

  /** Sends an event to every chrome renderer and every internal page. */
  broadcast(name, data) {
    for (const c of this.controllers) c.sendChrome(name, data);
    for (const wc of webContents.getAllWebContents()) {
      if (wc.isDestroyed()) continue;
      const url = wc.getURL();
      if (/^ahb:\/\/(newtab|settings|history|bookmarks)\b/.test(url)) wc.send('ahb:event', name, data);
    }
  },

  // ------------------------------------------------------------------ bookmarks
  bookmarksChanged() {
    this.broadcast('bookmarks', this.bookmarks.list());
    for (const c of this.controllers) c.pushState();
  },

  // ------------------------------------------------------------------ suggestions
  async suggest(query) {
    const cfg = this.config;
    const url = cfg.search.suggestions ? searchLib.suggestUrl(cfg.search, query) : null;
    if (!url || !query.trim()) return [];
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2500);
      const res = await net.fetch(url, { signal: ctrl.signal, credentials: 'omit' });
      clearTimeout(timer);
      // Yandex/Google may answer in a legacy charset for some locales; we ask
      // for the UTF-8 OpenSearch flavour which they all support.
      return searchLib.parseSuggestions(await res.text(), 6);
    } catch {
      return [];
    }
  },

  // ------------------------------------------------------------------ downloads
  trackDownload(item, wc) {
    const id = uid();
    const dir = app.getPath('downloads');
    item.setSavePath(uniquePath(dir, item.getFilename()));
    const entry = {
      id,
      filename: path.basename(item.getSavePath()),
      path: item.getSavePath(),
      url: item.getURL(),
      state: 'progressing',
      received: 0,
      total: item.getTotalBytes(),
      startTime: Date.now(),
      paused: false,
    };
    this.downloads.unshift(entry);
    if (this.downloads.length > 100) this.downloads.length = 100;
    this.downloadItems.set(id, item);
    const push = () => this.broadcast('downloads', this.downloads);
    item.on('updated', (_e, state) => {
      entry.state = state === 'interrupted' ? 'interrupted' : 'progressing';
      entry.received = item.getReceivedBytes();
      entry.total = item.getTotalBytes();
      entry.paused = item.isPaused();
      push();
    });
    item.once('done', (_e, state) => {
      entry.state = state; // completed | cancelled | interrupted
      entry.received = item.getReceivedBytes();
      this.downloadItems.delete(id);
      push();
      for (const c of this.controllers) c.sendChrome('download-done', entry);
    });
    push();
    for (const c of this.controllers) if (c.ownsWebContents(wc)) c.sendChrome('download-started', entry);
  },

  downloadAction(id, action) {
    const entry = this.downloads.find((d) => d.id === id);
    if (!entry) return;
    const item = this.downloadItems.get(id);
    if (action === 'open' && entry.state === 'completed') shell.openPath(entry.path);
    else if (action === 'show') shell.showItemInFolder(entry.path);
    else if (action === 'cancel' && item) item.cancel();
    else if (action === 'pause' && item) item.pause();
    else if (action === 'resume' && item?.canResume()) item.resume();
    else if (action === 'clear') {
      this.downloads = this.downloads.filter((d) => d.state === 'progressing');
      this.broadcast('downloads', this.downloads);
    }
  },

  // ------------------------------------------------------------------ data
  async clearBrowsingData() {
    this.history.clear();
    const ses = session.defaultSession;
    await ses.clearStorageData();
    await ses.clearCache();
    this.broadcast('history', null);
  },

  appInfo() {
    return {
      version: app.getVersion(),
      engine: `Chromium ${process.versions.chrome} · Electron ${process.versions.electron}`,
      platform: `Windows (${process.arch})`,
    };
  },
};

function uniquePath(dir, name) {
  const fs = require('node:fs');
  const ext = path.extname(name);
  const base = path.basename(name, ext) || 'download';
  let candidate = path.join(dir, `${base}${ext}`);
  for (let i = 1; fs.existsSync(candidate); i++) candidate = path.join(dir, `${base} (${i})${ext}`);
  return candidate;
}

module.exports = services;
