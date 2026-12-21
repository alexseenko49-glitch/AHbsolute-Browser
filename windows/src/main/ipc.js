'use strict';
// IPC entry points. Two separate surfaces, each with sender validation:
//   * "chrome:*"  — only from a BrowserController's chrome view (ahb://chrome)
//   * "ahb:invoke" — only from internal pages (ahb://newtab|settings|history|bookmarks)
//     loaded in the main frame of a tab.
const { ipcMain } = require('electron');
const services = require('./services');
const { isInternalUrl } = require('./protocol');

function controllerForChrome(event) {
  for (const c of services.controllers) {
    if (c.chrome.webContents === event.sender) {
      // The chrome view never navigates, but double-check its origin anyway.
      if (!event.senderFrame || !event.senderFrame.url.startsWith('ahb://chrome/')) return null;
      return c;
    }
  }
  return null;
}

function internalSender(event) {
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame || !isInternalUrl(frame.url)) return null;
  for (const c of services.controllers) {
    const tab = c.tabFor(event.sender);
    if (tab) return { controller: c, tab };
  }
  return null;
}

const str = (v, max = 8192) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Commands the browser chrome may send. */
const chromeCommands = {
  init: (c) => c.initialData(),
  newTab: (c, p) => void c.newTab({ url: p?.url ? str(p.url) : undefined, private: !!p?.private }),
  closeTab: (c, p) => c.closeTab(p?.id),
  activateTab: (c, p) => c.activate(p?.id),
  moveTab: (c, p) => c.moveTab(p?.id, Number(p?.index)),
  tabMenu: (c, p) => c.showTabContextMenu(p?.id),
  navigate: (c, p) => c.navigate(str(p?.input), { newTab: !!p?.newTab }),
  openUrl: (c, p) => {
    // Bookmarks bar / history items: explicit URLs, never searched.
    const url = str(p?.url);
    if (!/^(https?|ahb):/.test(url)) return;
    if (p?.newTab) c.newTab({ url, active: !p.background, private: c.active?.private });
    else c.active?.load(url);
  },
  action: (c, p) => c.runAction(str(p?.action, 64), p?.arg),
  find: (c, p) => c.find(str(p?.text, 512), { forward: p?.forward !== false, findNext: !!p?.findNext }),
  stopFind: (c) => c.stopFind(),
  insets: (c, p) => c.setInsets(p || {}),
  overlay: (c, p) => c.setOverlay(!!p?.open),
  window: (c, p) => c.windowControl(str(p?.action, 16)),
  suggest: async (c, p) => {
    const q = str(p?.query, 256);
    const isPrivate = c.active?.private;
    const [remote, history, bookmarks] = await Promise.all([
      isPrivate ? [] : services.suggest(q),
      isPrivate ? [] : services.history.query({ query: q, limit: 4 }),
      services.bookmarks.list().filter((b) => b.url.includes(q) || b.title.toLowerCase().includes(q.toLowerCase())).slice(0, 3),
    ]);
    return { remote, history, bookmarks };
  },
  download: (_c, p) => services.downloadAction(str(p?.id, 64), str(p?.action, 16)),
  focusPage: (c) => c.active?.wc.focus(),
};

/** Methods internal pages may call through window.ahb. */
const internalMethods = {
  getConfig: () => services.config,
  setConfig: (_s, cfg) => services.setConfig(cfg),
  navigate: ({ controller, tab }, p) => controller.navigate(str(p?.url), { tab }),
  openTab: ({ controller, tab }, p) => {
    const url = services.search.resolveInput(str(p?.url), services.config.search);
    if (url) controller.newTab({ url, private: !!p?.private || tab.private, openerId: tab.id });
  },
  getHistory: (_s, p) => services.history.query({ query: str(p?.query, 256), limit: Math.min(5000, Number(p?.limit) || 500) }),
  deleteHistory: (_s, p) => {
    services.history.remove(str(p?.id, 64));
    services.broadcast('history', null);
  },
  clearHistory: () => {
    services.history.clear();
    services.broadcast('history', null);
  },
  getBookmarks: () => services.bookmarks.list(),
  addBookmark: (_s, p) => {
    const b = services.bookmarks.add({ url: str(p?.url), title: str(p?.title, 300) });
    services.bookmarksChanged();
    return b;
  },
  updateBookmark: (_s, p) => {
    services.bookmarks.update(str(p?.id, 64), { title: p?.title, url: p?.url });
    services.bookmarksChanged();
  },
  removeBookmark: (_s, p) => {
    services.bookmarks.remove(str(p?.id, 64));
    services.bookmarksChanged();
  },
  getSuggestions: ({ tab }, p) => (tab.private ? [] : services.suggest(str(p?.query, 256))),
  clearBrowsingData: () => services.clearBrowsingData(),
  getAppInfo: () => services.appInfo(),
};

function registerIpc() {
  ipcMain.handle('chrome:cmd', async (event, cmd, payload) => {
    const c = controllerForChrome(event);
    if (!c || !Object.hasOwn(chromeCommands, cmd)) throw new Error('forbidden');
    return chromeCommands[cmd](c, payload);
  });
  ipcMain.handle('ahb:invoke', async (event, method, params) => {
    const sender = internalSender(event);
    if (!sender || !Object.hasOwn(internalMethods, method)) throw new Error('forbidden');
    return internalMethods[method](sender, params);
  });
}

module.exports = { registerIpc };
