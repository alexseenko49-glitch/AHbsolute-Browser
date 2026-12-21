'use strict';
// One browser tab = one WebContentsView. The Tab wraps navigation state and
// forwards relevant events to its owning BrowserController.
const { WebContentsView } = require('electron');
const paths = require('./paths');
const { isInternalUrl } = require('./protocol');

let nextId = 1;

class Tab {
  /**
   * @param {import('./browser').BrowserController} controller
   * @param {{ private?: boolean, session: Electron.Session }} opts
   */
  constructor(controller, opts) {
    this.id = nextId++;
    this.controller = controller;
    this.private = !!opts.private;
    this.title = '';
    this.url = '';
    this.favicon = '';
    this.loading = false;
    this.crashed = false;
    this.errorUrl = null; // set while our error page is shown
    this.lastActive = Date.now();

    this.view = new WebContentsView({
      webPreferences: {
        session: opts.session,
        preload: paths.preload.internal,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        spellcheck: true,
        safeDialogs: true,
        autoplayPolicy: 'document-user-activation-required',
      },
    });
    this.view.setBackgroundColor('#00000000');
    if (typeof this.view.setBorderRadius === 'function') this.view.setBorderRadius(10);
    this.wc = this.view.webContents;
    this.#wire();
  }

  #wire() {
    const wc = this.wc;
    const update = () => this.controller.onTabUpdated(this);

    wc.on('did-start-loading', () => {
      this.loading = true;
      this.crashed = false;
      update();
    });
    wc.on('did-stop-loading', () => {
      this.loading = false;
      update();
    });
    wc.on('page-title-updated', (_e, title) => {
      this.title = title;
      this.controller.onTitle(this);
      update();
    });
    wc.on('page-favicon-updated', (_e, favicons) => {
      this.favicon = favicons.find((f) => /^(https?|data):/.test(f)) || '';
      update();
    });
    wc.on('did-navigate', (_e, url) => {
      // Our own error page is a data: URL; keep showing the URL that failed.
      if (this.errorUrl && url.startsWith('data:')) {
        this.url = this.errorUrl;
        update();
        return;
      }
      this.errorUrl = null;
      this.url = url;
      this.favicon = isInternalUrl(url) ? 'internal' : '';
      this.controller.onNavigated(this, url);
      update();
    });
    wc.on('did-navigate-in-page', (_e, url, isMainFrame) => {
      if (!isMainFrame) return;
      this.url = url;
      this.controller.onNavigated(this, url);
      update();
    });
    wc.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
      // -3 = aborted (e.g. user typed a new URL) — not an error page.
      if (!isMainFrame || code === -3) return;
      this.controller.onLoadFailed(this, code, desc, url);
    });
    wc.on('render-process-gone', () => {
      this.crashed = true;
      this.loading = false;
      update();
    });
    wc.on('found-in-page', (_e, result) => this.controller.onFindResult(this, result));
    wc.on('zoom-changed', (_e, dir) => this.controller.zoom(this, dir === 'in' ? 0.5 : -0.5));
    wc.on('enter-html-full-screen', () => this.controller.setHtmlFullscreen(this, true));
    wc.on('leave-html-full-screen', () => this.controller.setHtmlFullscreen(this, false));
    wc.on('before-input-event', (event, input) => this.controller.onInput(event, input));
    wc.on('context-menu', (_e, params) => this.controller.showPageContextMenu(this, params));
    wc.on('audio-state-changed', update);

    // Popups / target=_blank / window.open → new tabs (never new native windows).
    wc.setWindowOpenHandler(({ url, disposition }) => {
      if (/^(https?|ahb):/.test(url) || url === 'about:blank') {
        const background = disposition === 'background-tab';
        this.controller.newTab({ url, private: this.private, active: !background, openerId: this.id });
      }
      return { action: 'deny' };
    });

    // Web pages may not navigate (or frame) internal pages; only the browser
    // itself loads ahb:// via loadURL (which doesn't emit will-navigate).
    const guard = (event, url, isMainFrame = true) => {
      const target = safeUrl(url);
      if (!target) return;
      const current = safeUrl(wc.getURL());
      const fromInternal = current && current.protocol === 'ahb:';
      if (target.protocol === 'ahb:' && !fromInternal) event.preventDefault();
      // file: from the web is blocked like in Chrome.
      if (target.protocol === 'file:' && current && /^https?:$/.test(current.protocol)) event.preventDefault();
      if (!/^(https?|ahb|file|data|about|blob|view-source|mailto):$/.test(target.protocol)) event.preventDefault();
      if (!isMainFrame && target.protocol === 'ahb:') event.preventDefault();
    };
    wc.on('will-navigate', (e) => guard(e, e.url, true));
    wc.on('will-frame-navigate', (e) => guard(e, e.url, e.isMainFrame));
    wc.on('will-redirect', (e) => guard(e, e.url, e.isMainFrame));
  }

  /** Loads a URL; internal pages in private tabs get ?private=1 for the UI. */
  load(url) {
    let target = url;
    if (this.private && isInternalUrl(url) && !/[?&]private=1/.test(url)) {
      const u = new URL(url);
      u.searchParams.set('private', '1');
      target = u.href;
    }
    this.url = target;
    this.errorUrl = null;
    this.wc.loadURL(target).catch(() => {
      /* failures are reported through did-fail-load */
    });
  }

  get audible() {
    return !this.wc.isDestroyed() && this.wc.isCurrentlyAudible();
  }

  get muted() {
    return !this.wc.isDestroyed() && this.wc.isAudioMuted();
  }

  snapshot() {
    const wc = this.wc;
    const alive = !wc.isDestroyed();
    return {
      id: this.id,
      title: this.title || (isInternalUrl(this.url) ? '' : this.url),
      url: this.url,
      favicon: this.favicon,
      loading: this.loading,
      private: this.private,
      crashed: this.crashed,
      audible: alive && this.audible,
      muted: alive && this.muted,
      canGoBack: alive && wc.navigationHistory.canGoBack(),
      canGoForward: alive && wc.navigationHistory.canGoForward(),
      zoom: alive ? Math.round(wc.getZoomFactor() * 100) : 100,
    };
  }

  destroy() {
    if (!this.wc.isDestroyed()) this.wc.close();
  }
}

function safeUrl(u) {
  try {
    return new URL(u);
  } catch {
    return null;
  }
}

module.exports = { Tab };
