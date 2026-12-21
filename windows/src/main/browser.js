'use strict';
// BrowserController — one frameless window: a full-window chrome view (tab
// strip, toolbar, omnibox, panels; rendered from ahb://chrome) plus one
// WebContentsView per tab placed inside the chrome's "viewport" rectangle.
//
// Z-order: normally the active tab view sits above the chrome view. When the
// chrome opens a popup (omnibox dropdown, app menu, downloads panel) it asks
// for "overlay mode" and we raise the chrome view above the tab; the chrome
// renderer then makes its viewport area transparent so the page stays visible.
const { BaseWindow, WebContentsView, Menu, clipboard, shell, session, app, dialog } = require('electron');
const paths = require('./paths');
const services = require('./services');
const security = require('./security');
const { Tab } = require('./tab');
const { matchShortcut } = require('./shortcuts');
const { isInternalUrl } = require('./protocol');

const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];

class BrowserController {
  constructor({ urls = [], activeIndex = 0, bounds } = {}) {
    this.tabs = [];
    this.activeId = null;
    this.closed = []; // stack of { url, private, index } for Ctrl+Shift+T
    this.insets = { top: 92, right: 0, bottom: 0, left: 0 };
    this.overlay = false;
    this.htmlFullscreen = false;
    this.chromeReady = false;
    this.pendingChrome = [];

    this.win = new BaseWindow({
      width: bounds?.width || 1360,
      height: bounds?.height || 860,
      x: bounds?.x,
      y: bounds?.y,
      minWidth: 520,
      minHeight: 360,
      frame: false,
      show: false,
      backgroundColor: '#070816',
      title: 'AHbsolute Browser',
      icon: paths.icon,
      // Windows 11: mica/acrylic behind the (transparent) chrome where supported.
      ...(process.platform === 'win32' ? { roundedCorners: true } : {}),
    });

    this.chrome = new WebContentsView({
      webPreferences: {
        preload: paths.preload.chrome,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false,
        backgroundThrottling: false,
      },
    });
    this.chrome.setBackgroundColor('#00000000');
    this.win.contentView.addChildView(this.chrome);
    this.#wireChrome();
    this.#wireWindow();
    this.layout();

    services.controllers.add(this);
    this.chrome.webContents.loadURL('ahb://chrome/');

    const list = urls.length ? urls : [services.config.homepage];
    list.forEach((u, i) => this.newTab({ url: u, active: i === (urls.length ? activeIndex : 0) }));
  }

  // ------------------------------------------------------------------ wiring
  #wireChrome() {
    const wc = this.chrome.webContents;
    // The chrome renderer is never allowed to navigate or open windows.
    wc.on('will-navigate', (e) => e.preventDefault());
    wc.on('will-frame-navigate', (e) => e.preventDefault());
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('before-input-event', (event, input) => this.onInput(event, input));
    wc.once('did-finish-load', () => {
      this.chromeReady = true;
      for (const [n, d] of this.pendingChrome) wc.send('chrome:event', n, d);
      this.pendingChrome = [];
      this.pushState();
      if (!this.win.isVisible()) this.win.show();
    });
    wc.on('render-process-gone', () => setTimeout(() => !wc.isDestroyed() && wc.reload(), 500));
    // Fallback: show the window even if the chrome is slow to load.
    setTimeout(() => !this.win.isDestroyed() && !this.win.isVisible() && this.win.show(), 2500);
  }

  #wireWindow() {
    const win = this.win;
    win.on('resize', () => this.layout());
    win.on('maximize', () => this.pushState());
    win.on('unmaximize', () => this.pushState());
    win.on('enter-full-screen', () => this.pushState());
    win.on('leave-full-screen', () => this.pushState());
    win.on('focus', () => this.pushState());
    win.on('blur', () => this.pushState());
    win.on('close', () => {
      require('./session-restore').saveWindow(this);
    });
    win.on('closed', () => {
      services.controllers.delete(this);
      for (const t of this.tabs) t.destroy();
      if (!this.chrome.webContents.isDestroyed()) this.chrome.webContents.close();
      this.tabs = [];
      this.#maybeClearPrivate();
    });
  }

  ownsWebContents(wc) {
    return wc === this.chrome.webContents || this.tabs.some((t) => t.wc === wc);
  }

  tabFor(wc) {
    return this.tabs.find((t) => t.wc === wc);
  }

  get active() {
    return this.tabs.find((t) => t.id === this.activeId) || null;
  }

  // ------------------------------------------------------------------ layout
  layout() {
    if (this.win.isDestroyed()) return;
    const { width, height } = this.win.getContentBounds();
    this.chrome.setBounds({ x: 0, y: 0, width, height });
    const t = this.active;
    if (!t) return;
    if (this.htmlFullscreen) {
      t.view.setBounds({ x: 0, y: 0, width, height });
      return;
    }
    const i = this.insets;
    t.view.setBounds({
      x: Math.round(i.left),
      y: Math.round(i.top),
      width: Math.max(0, Math.round(width - i.left - i.right)),
      height: Math.max(0, Math.round(height - i.top - i.bottom)),
    });
  }

  setInsets(insets) {
    const n = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(2000, v)) : 0);
    const radius = Math.max(0, Math.min(24, Number(insets.radius) || 0));
    this.insets = { top: n(insets.top), right: n(insets.right), bottom: n(insets.bottom), left: n(insets.left), radius };
    for (const t of this.tabs) t.view.setBorderRadius?.(radius);
    this.layout();
  }

  setOverlay(open) {
    this.overlay = !!open;
    this.#restack();
  }

  #restack() {
    const cv = this.win.contentView;
    const t = this.active;
    // addChildView on an existing child moves it to the top.
    if (this.overlay) cv.addChildView(this.chrome);
    else if (t) cv.addChildView(t.view);
  }

  setHtmlFullscreen(tab, on) {
    if (tab !== this.active) return;
    this.htmlFullscreen = on;
    this.win.setFullScreen(on);
    this.sendChrome('html-fullscreen', on);
    this.layout();
  }

  // ------------------------------------------------------------------ tabs
  newTab({ url, private: isPrivate = false, active = true, openerId = null, index } = {}) {
    const ses = isPrivate ? security.privateSession(services) : session.defaultSession;
    const tab = new Tab(this, { private: isPrivate, session: ses });
    let at = this.tabs.length;
    if (typeof index === 'number') at = index;
    else if (openerId) {
      // Chrome-like: open next to the opener.
      const oi = this.tabs.findIndex((x) => x.id === openerId);
      if (oi >= 0) at = oi + 1;
    }
    this.tabs.splice(at, 0, tab);
    tab.view.setBorderRadius?.(this.insets.radius ?? 10);
    tab.load(url || 'ahb://newtab');
    if (active || !this.activeId) this.activate(tab.id);
    else this.pushState();
    return tab;
  }

  activate(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    const cv = this.win.contentView;
    const prev = this.active;
    if (prev && prev !== tab) cv.removeChildView(prev.view);
    this.activeId = id;
    tab.lastActive = Date.now();
    cv.addChildView(tab.view);
    if (this.overlay) cv.addChildView(this.chrome);
    this.layout();
    if (!this.overlay) {
      // Empty new tabs focus the omnibox, pages get keyboard focus.
      if (isInternalUrl(tab.url) && /^ahb:\/\/newtab/.test(tab.url)) this.sendChrome('focus-omnibox', {});
      else tab.wc.focus();
    }
    this.sendChrome('find-close', {});
    this.pushState();
  }

  closeTab(id) {
    const idx = this.tabs.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const tab = this.tabs[idx];
    if (!tab.private && tab.url && !/^ahb:\/\/newtab/.test(tab.url)) {
      this.closed.push({ url: tab.url, index: idx });
      if (this.closed.length > 25) this.closed.shift();
    }
    this.tabs.splice(idx, 1);
    if (this.activeId === id) {
      this.win.contentView.removeChildView(tab.view);
      this.activeId = null;
      const next = this.tabs[Math.min(idx, this.tabs.length - 1)];
      if (next) this.activate(next.id);
    }
    tab.destroy();
    if (!this.tabs.length) {
      this.win.close();
      return;
    }
    if (tab.private) this.#maybeClearPrivate();
    this.pushState();
  }

  /** When the last private tab (in any window) closes, wipe the private session. */
  #maybeClearPrivate() {
    const anyPrivate = [...services.controllers].some((c) => c.tabs.some((t) => t.private));
    if (!anyPrivate) {
      const ses = session.fromPartition(security.PRIVATE_PARTITION);
      ses.clearStorageData().catch(() => {});
      ses.clearCache().catch(() => {});
    }
  }

  reopenClosed() {
    const last = this.closed.pop();
    if (last) this.newTab({ url: last.url, index: Math.min(last.index, this.tabs.length) });
  }

  moveTab(id, toIndex) {
    const from = this.tabs.findIndex((t) => t.id === id);
    if (from < 0) return;
    const [t] = this.tabs.splice(from, 1);
    this.tabs.splice(Math.max(0, Math.min(this.tabs.length, toIndex)), 0, t);
    this.pushState();
  }

  cycleTab(dir) {
    if (this.tabs.length < 2) return;
    const i = this.tabs.findIndex((t) => t.id === this.activeId);
    this.activate(this.tabs[(i + dir + this.tabs.length) % this.tabs.length].id);
  }

  // ------------------------------------------------------------------ navigation
  navigate(input, { tab = this.active, newTab = false } = {}) {
    const url = services.search.resolveInput(input, services.config.search);
    if (!url) return;
    if (newTab || !tab) this.newTab({ url, private: tab?.private });
    else {
      tab.load(url);
      tab.wc.focus();
    }
  }

  zoom(tab, delta) {
    if (!tab) return;
    const wc = tab.wc;
    if (delta === 0) wc.setZoomFactor(1);
    else {
      const cur = wc.getZoomFactor();
      const next = delta > 0 ? ZOOM_STEPS.find((z) => z > cur + 0.001) : [...ZOOM_STEPS].reverse().find((z) => z < cur - 0.001);
      if (next) wc.setZoomFactor(next);
    }
    this.pushState();
  }

  find(text, { forward = true, findNext = false } = {}) {
    const t = this.active;
    if (!t) return;
    if (!text) {
      t.wc.stopFindInPage('clearSelection');
      this.sendChrome('find-result', { matches: 0, active: 0 });
      return;
    }
    t.wc.findInPage(text, { forward, findNext });
  }

  stopFind() {
    this.active?.wc.stopFindInPage('keepSelection');
  }

  toggleBookmark() {
    const t = this.active;
    if (!t || !t.url || isInternalUrl(t.url)) return;
    const existing = services.bookmarks.find(t.url);
    if (existing) services.bookmarks.remove(existing.id);
    else services.bookmarks.add({ url: t.url, title: t.title });
    services.bookmarksChanged();
  }

  openInternal(page, hash = '') {
    const url = `ahb://${page}${hash ? `#${hash}` : ''}`;
    // Reuse an existing tab with that page.
    const existing = this.tabs.find((t) => t.url.startsWith(`ahb://${page}`));
    if (existing) {
      this.activate(existing.id);
      if (hash) existing.load(url);
    } else this.newTab({ url });
  }

  // ------------------------------------------------------------------ actions (shortcuts & menu)
  runAction(action, arg) {
    const t = this.active;
    switch (action) {
      case 'newTab': return this.newTab({ url: 'ahb://newtab' });
      case 'newPrivateTab': return this.newTab({ url: 'ahb://newtab', private: true });
      case 'closeTab': return t && this.closeTab(t.id);
      case 'reopenClosedTab': return this.reopenClosed();
      case 'nextTab': return this.cycleTab(1);
      case 'prevTab': return this.cycleTab(-1);
      case 'selectTab': {
        const target = arg === -1 ? this.tabs[this.tabs.length - 1] : this.tabs[arg];
        return target && this.activate(target.id);
      }
      case 'focusOmnibox': return this.sendChrome('focus-omnibox', { mode: arg });
      case 'find': return this.sendChrome('find-open', {});
      case 'findNext': return this.sendChrome('find-step', { forward: true });
      case 'findPrev': return this.sendChrome('find-step', { forward: false });
      case 'zoomIn': return this.zoom(t, 1);
      case 'zoomOut': return this.zoom(t, -1);
      case 'zoomReset': return this.zoom(t, 0);
      case 'reload': return t?.wc.reload();
      case 'hardReload': return t?.wc.reloadIgnoringCache();
      case 'stop': return t?.wc.stop();
      case 'back': return t?.wc.navigationHistory.canGoBack() && t.wc.navigationHistory.goBack();
      case 'forward': return t?.wc.navigationHistory.canGoForward() && t.wc.navigationHistory.goForward();
      case 'home': return t && this.navigate(services.config.homepage, { tab: t });
      case 'toggleBookmark': return this.toggleBookmark();
      case 'toggleBookmarksBar': {
        const c = services.config;
        return services.setConfig({ ...c, layout: { ...c.layout, showBookmarksBar: !c.layout.showBookmarksBar } });
      }
      case 'openHistory': return this.openInternal('history');
      case 'openBookmarks': return this.openInternal('bookmarks');
      case 'openSettings': return this.openInternal('settings', arg);
      case 'openDownloads': return this.sendChrome('open-panel', { panel: 'downloads' });
      case 'openMenu': return this.sendChrome('open-panel', { panel: 'menu' });
      case 'print': return t?.wc.print();
      case 'viewSource': return t && /^https?:/.test(t.url) && this.newTab({ url: `view-source:${t.url}`, openerId: t.id });
      case 'devtools': return t?.wc.toggleDevTools();
      case 'fullscreen': return this.win.setFullScreen(!this.win.isFullScreen());
      case 'newWindow': return new BrowserController();
      case 'exit': return app.quit();
      default:
    }
  }

  onInput(event, input) {
    const m = matchShortcut(input);
    if (!m) {
      if (input.type === 'keyDown' && input.key === 'Escape' && this.htmlFullscreen) {
        this.active?.wc.exitFullscreen?.();
      }
      return;
    }
    event.preventDefault();
    this.runAction(m.action, m.arg);
  }

  // ------------------------------------------------------------------ tab events
  onTabUpdated(tab) {
    if (tab === this.active) this.win.setTitle(tab.title ? `${tab.title} — AHbsolute Browser` : 'AHbsolute Browser');
    this.pushState();
  }

  onNavigated(tab, url) {
    const cfg = services.config;
    if (!tab.private && cfg.privacy.saveHistory && /^https?:/.test(url)) {
      services.history.add(url, tab.title);
    }
  }

  onTitle(tab) {
    if (!tab.private && services.config.privacy.saveHistory && /^https?:/.test(tab.url)) services.history.updateTitle(tab.url, tab.title);
  }

  onLoadFailed(tab, code, desc, url) {
    // A tiny glass error page rendered as a data: URL (no privileged API).
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const html = `<!doctype html><meta charset="utf-8"><title>${esc(url)}</title>
      <style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:'Segoe UI',system-ui,sans-serif;color:#f4f6ff;
      background:radial-gradient(60% 50% at 20% 20%,#7b5cff55,transparent 70%),radial-gradient(50% 50% at 80% 80%,#3fe0ff33,transparent 70%),#070816}
      .c{max-width:34rem;padding:2rem 2.2rem;border-radius:22px;background:rgba(26,30,78,.45);backdrop-filter:blur(24px) saturate(1.6);
      border:1px solid rgba(214,222,255,.16);box-shadow:inset 0 1px 0 rgba(255,255,255,.25),0 24px 60px -16px #000a}
      h1{margin:0 0 .4rem;font-weight:600;font-size:1.4rem}p{opacity:.7;margin:.3rem 0;word-break:break-all}code{opacity:.5;font-size:.85rem}</style>
      <div class="c"><h1>Не удалось открыть страницу</h1><p>${esc(url)}</p><p>${esc(desc)}</p><code>${code}</code></div>`;
    tab.errorUrl = url; // keep the real URL in the omnibox for retrying
    tab.url = url;
    tab.wc.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => {});
  }

  onFindResult(tab, result) {
    if (tab !== this.active) return;
    this.sendChrome('find-result', { matches: result.matches, active: result.activeMatchOrdinal });
  }

  // ------------------------------------------------------------------ menus
  showPageContextMenu(tab, p) {
    const items = [];
    if (p.linkURL) {
      items.push(
        { label: 'Открыть ссылку в новой вкладке', click: () => this.newTab({ url: p.linkURL, private: tab.private, active: false, openerId: tab.id }) },
        { label: 'Открыть ссылку в приватной вкладке', click: () => this.newTab({ url: p.linkURL, private: true }) },
        { label: 'Копировать адрес ссылки', click: () => clipboard.writeText(p.linkURL) },
        { type: 'separator' },
      );
    }
    if (p.hasImageContents && p.srcURL) {
      items.push(
        { label: 'Открыть изображение в новой вкладке', click: () => this.newTab({ url: p.srcURL, private: tab.private, openerId: tab.id }) },
        { label: 'Сохранить изображение как…', click: () => tab.wc.downloadURL(p.srcURL) },
        { label: 'Копировать изображение', click: () => tab.wc.copyImageAt(p.x, p.y) },
        { type: 'separator' },
      );
    }
    if (p.isEditable) {
      if (p.misspelledWord && p.dictionarySuggestions.length) {
        for (const s of p.dictionarySuggestions.slice(0, 5)) items.push({ label: s, click: () => tab.wc.replaceMisspelling(s) });
        items.push({ type: 'separator' });
      }
      items.push(
        { label: 'Отменить', role: 'undo' },
        { label: 'Повторить', role: 'redo' },
        { type: 'separator' },
        { label: 'Вырезать', role: 'cut', enabled: p.editFlags.canCut },
        { label: 'Копировать', role: 'copy', enabled: p.editFlags.canCopy },
        { label: 'Вставить', role: 'paste', enabled: p.editFlags.canPaste },
        { label: 'Выделить всё', role: 'selectAll' },
      );
    } else if (p.selectionText) {
      const text = p.selectionText.trim().slice(0, 60);
      items.push(
        { label: 'Копировать', role: 'copy' },
        { label: `Найти «${text}»`, click: () => this.newTab({ url: services.search.buildSearchUrl(services.config.search, p.selectionText), private: tab.private, openerId: tab.id }) },
      );
    } else {
      const nav = tab.wc.navigationHistory;
      items.push(
        { label: 'Назад', enabled: nav.canGoBack(), click: () => nav.goBack() },
        { label: 'Вперёд', enabled: nav.canGoForward(), click: () => nav.goForward() },
        { label: 'Обновить', click: () => tab.wc.reload() },
        { type: 'separator' },
        { label: 'Сохранить страницу как…', click: () => this.#savePage(tab) },
        { label: 'Печать…', click: () => tab.wc.print() },
        { label: 'Добавить в закладки', click: () => this.toggleBookmark() },
      );
    }
    items.push({ type: 'separator' }, { label: 'Просмотреть код', click: () => tab.wc.inspectElement(p.x, p.y) });
    Menu.buildFromTemplate(items).popup({ window: this.win });
  }

  async #savePage(tab) {
    const { filePath, canceled } = await dialog.showSaveDialog(this.win, {
      defaultPath: `${(tab.title || 'page').replace(/[\\/:*?"<>|]/g, '_')}.html`,
      filters: [{ name: 'HTML', extensions: ['html'] }],
    });
    if (!canceled && filePath) tab.wc.savePage(filePath, 'HTMLComplete').catch(() => {});
  }

  showTabContextMenu(id) {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    const idx = this.tabs.indexOf(tab);
    Menu.buildFromTemplate([
      { label: 'Новая вкладка справа', click: () => this.newTab({ index: idx + 1, private: tab.private }) },
      { label: 'Обновить', click: () => tab.wc.reload() },
      { label: 'Дублировать', click: () => this.newTab({ url: tab.url, private: tab.private, index: idx + 1 }) },
      { label: tab.muted ? 'Включить звук' : 'Отключить звук', click: () => (tab.wc.setAudioMuted(!tab.muted), this.pushState()) },
      { type: 'separator' },
      { label: 'Закрыть', accelerator: 'Ctrl+W', click: () => this.closeTab(id) },
      { label: 'Закрыть другие вкладки', enabled: this.tabs.length > 1, click: () => this.tabs.filter((t) => t.id !== id).forEach((t) => this.closeTab(t.id)) },
      { label: 'Закрыть вкладки справа', enabled: idx < this.tabs.length - 1, click: () => this.tabs.slice(idx + 1).forEach((t) => this.closeTab(t.id)) },
      { type: 'separator' },
      { label: 'Открыть закрытую вкладку', accelerator: 'Ctrl+Shift+T', enabled: this.closed.length > 0, click: () => this.reopenClosed() },
    ]).popup({ window: this.win });
  }

  // ------------------------------------------------------------------ chrome communication
  sendChrome(name, data) {
    const wc = this.chrome.webContents;
    if (wc.isDestroyed()) return;
    if (!this.chromeReady) this.pendingChrome.push([name, data]);
    else wc.send('chrome:event', name, data);
  }

  state() {
    const t = this.active;
    return {
      tabs: this.tabs.map((x) => x.snapshot()),
      activeId: this.activeId,
      bookmarked: !!(t && services.bookmarks.find(t.url)),
      canReopen: this.closed.length > 0,
      window: {
        maximized: this.win.isMaximized(),
        fullscreen: this.win.isFullScreen(),
        focused: this.win.isFocused(),
      },
    };
  }

  pushState() {
    if (this.#stateQueued) return;
    // Coalesce bursts of tab events into one update per frame.
    this.#stateQueued = true;
    setImmediate(() => {
      this.#stateQueued = false;
      if (!this.win.isDestroyed()) this.sendChrome('state', this.state());
    });
  }
  #stateQueued = false;

  initialData() {
    return {
      config: services.config,
      state: this.state(),
      bookmarks: services.bookmarks.list(),
      downloads: services.downloads,
      platform: 'windows',
    };
  }

  windowControl(action) {
    if (action === 'minimize') this.win.minimize();
    else if (action === 'maximize') this.win.isMaximized() ? this.win.unmaximize() : this.win.maximize();
    else if (action === 'close') this.win.close();
  }

  openExternal(url) {
    if (/^https?:/.test(url)) shell.openExternal(url);
  }
}

module.exports = { BrowserController };
