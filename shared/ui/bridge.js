// AHbsolute Browser — platform bridge.
//
// Internal pages (new tab, settings, history, bookmarks) talk to the browser
// through `window.ahb`, which this module builds on top of whichever native
// transport is present:
//
//   * Windows / Electron — `window.ahbNative` exposed by the internal-page
//     preload via contextBridge (`invoke(method, params)` → Promise,
//     `onEvent(cb)`). Only exposed on ahb:// pages; main re-checks the sender.
//   * Android — `window.AHBAndroid`, a WebMessageListener injected by
//     androidx.webkit *only* for the https://appassets.androidplatform.net
//     origin. Messages are JSON `{id, method, params}`; replies `{id, result|error}`.
//     Push events arrive through `window.__ahbNativeEvent(name, data)`.
//   * Anything else (opening the HTML directly in a browser, Playwright tests)
//     — a localStorage fallback so the UI is fully usable stand-alone.
//
// All methods return Promises. Config is always normalized via config.js.

import { normalizeConfig, defaultConfig } from './config.js';

const listeners = new Map(); // event name → Set<callback>
function emit(name, data) {
  listeners.get(name)?.forEach((cb) => {
    try {
      cb(data);
    } catch (e) {
      console.error(e);
    }
  });
}

/** Creates a request/response RPC over a string message channel. */
function messageRpc(post) {
  let seq = 0;
  const pending = new Map();
  return {
    invoke(method, params) {
      return new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject });
        post(JSON.stringify({ id, method, params: params ?? null }));
        setTimeout(() => {
          if (pending.delete(id)) reject(new Error(`ahb: ${method} timed out`));
        }, 15000);
      });
    },
    receive(raw) {
      let msg;
      try {
        msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {
        return;
      }
      if (msg && msg.event) return emit(msg.event, msg.data);
      const p = msg && pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error));
      else p.resolve(msg.result);
    },
  };
}

// ---------------------------------------------------------------------------
// Transports
// ---------------------------------------------------------------------------

function electronTransport(native) {
  native.onEvent((name, data) => emit(name, data));
  return { platform: 'windows', invoke: (m, p) => native.invoke(m, p) };
}

function androidTransport(port) {
  const rpc = messageRpc((s) => port.postMessage(s));
  port.onmessage = (e) => rpc.receive(e.data);
  window.__ahbNativeEvent = (name, data) => emit(name, data);
  return { platform: 'android', invoke: rpc.invoke };
}

/** Stand-alone implementation backed by localStorage (preview & tests). */
function localTransport() {
  const KEY = 'ahb.';
  const read = (k, def) => {
    try {
      const v = localStorage.getItem(KEY + k);
      return v ? JSON.parse(v) : def;
    } catch {
      return def;
    }
  };
  const write = (k, v) => {
    try {
      localStorage.setItem(KEY + k, JSON.stringify(v));
    } catch {
      /* storage may be unavailable on file:// */
    }
  };
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  // Other same-origin tabs (e.g. settings ↔ newtab preview) get live updates.
  window.addEventListener('storage', (e) => {
    if (e.key === KEY + 'config') emit('config', read('config', null));
  });

  const methods = {
    getConfig: () => read('config', null),
    setConfig: (cfg) => {
      write('config', cfg);
      emit('config', cfg);
      return true;
    },
    navigate: ({ url }) => {
      location.href = url.startsWith('ahb://') ? `${url.slice(6)}.html` : url;
    },
    openTab: ({ url }) => {
      window.open(url.startsWith('ahb://') ? `${url.slice(6)}.html` : url, '_blank', 'noopener');
    },
    getHistory: ({ query = '', limit = 500 } = {}) => {
      const q = query.toLowerCase();
      return read('history', [])
        .filter((h) => !q || h.title?.toLowerCase().includes(q) || h.url.toLowerCase().includes(q))
        .slice(0, limit);
    },
    deleteHistory: ({ id }) => write('history', read('history', []).filter((h) => h.id !== id)),
    clearHistory: () => write('history', []),
    getBookmarks: () => read('bookmarks', []),
    addBookmark: ({ url, title }) => {
      const list = read('bookmarks', []);
      const b = { id: uid(), url, title: title || url, created: Date.now() };
      list.unshift(b);
      write('bookmarks', list);
      return b;
    },
    updateBookmark: ({ id, title, url }) => {
      write('bookmarks', read('bookmarks', []).map((b) => (b.id === id ? { ...b, title: title ?? b.title, url: url ?? b.url } : b)));
    },
    removeBookmark: ({ id }) => write('bookmarks', read('bookmarks', []).filter((b) => b.id !== id)),
    // Browsers block cross-origin suggestion endpoints (CORS), so the stand-alone
    // preview offers no remote suggestions; native platforms fetch them.
    getSuggestions: () => [],
    clearBrowsingData: () => {
      write('history', []);
      return true;
    },
    getAppInfo: () => ({ version: '1.0.0', engine: navigator.userAgent.match(/Chrom(?:e|ium)\/([\d.]+)/)?.[0] || 'Web', platform: 'web' }),
  };
  return {
    platform: 'web',
    invoke: async (m, p) => {
      if (!methods[m]) throw new Error(`ahb: unknown method ${m}`);
      return methods[m](p ?? {});
    },
  };
}

function pickTransport() {
  if (typeof window === 'undefined') return localTransport();
  if (window.ahbNative && typeof window.ahbNative.invoke === 'function') return electronTransport(window.ahbNative);
  if (window.AHBAndroid && typeof window.AHBAndroid.postMessage === 'function') return androidTransport(window.AHBAndroid);
  return localTransport();
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

const transport = pickTransport();
const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');

export const ahb = {
  platform: transport.platform,
  /** True when the internal page is shown inside a private tab. */
  isPrivate: params.get('private') === '1',

  async getConfig() {
    try {
      return normalizeConfig(await transport.invoke('getConfig'));
    } catch (e) {
      console.warn('ahb.getConfig failed, using defaults', e);
      return defaultConfig();
    }
  },
  async setConfig(config) {
    const c = normalizeConfig(config);
    await transport.invoke('setConfig', c);
    return c;
  },
  onConfigChanged(cb) {
    return on('config', (cfg) => cb(normalizeConfig(cfg)));
  },
  navigate: (url) => transport.invoke('navigate', { url }),
  openTab: (url, opts = {}) => transport.invoke('openTab', { url, private: !!opts.private }),
  getHistory: (opts = {}) => transport.invoke('getHistory', opts).then((x) => x || []),
  deleteHistory: (id) => transport.invoke('deleteHistory', { id }),
  clearHistory: () => transport.invoke('clearHistory'),
  getBookmarks: () => transport.invoke('getBookmarks').then((x) => x || []),
  addBookmark: (b) => transport.invoke('addBookmark', b),
  updateBookmark: (id, patch) => transport.invoke('updateBookmark', { id, ...patch }),
  removeBookmark: (id) => transport.invoke('removeBookmark', { id }),
  getSuggestions: (query, search) => transport.invoke('getSuggestions', { query, search }).then((x) => x || []).catch(() => []),
  clearBrowsingData: () => transport.invoke('clearBrowsingData'),
  getAppInfo: () => transport.invoke('getAppInfo'),
  /** Saves a text file chosen by the user (Android: system "create document" picker). */
  async saveTextFile(name, text, mime = 'application/json') {
    if (transport.platform === 'android') return transport.invoke('saveFile', { name, text, mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return true;
  },
  on,
};

function on(name, cb) {
  if (!listeners.has(name)) listeners.set(name, new Set());
  listeners.get(name).add(cb);
  return () => listeners.get(name).delete(cb);
}

if (typeof window !== 'undefined') window.ahb = ahb;
export default ahb;
