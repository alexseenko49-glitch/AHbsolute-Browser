// Playwright init script: fakes window.chromeApi so the Windows chrome
// renderer (windows/src/renderer/index.html) can be rendered in a plain browser.
(() => {
  const listeners = [];
  const state = {
    tabs: [
      { id: 1, title: 'AHbsolute — Новая вкладка', url: 'ahb://newtab/', favicon: 'internal', loading: false, private: false, canGoBack: false, canGoForward: false, zoom: 100 },
      { id: 2, title: 'GitHub: Let’s build from here', url: 'https://github.com/', favicon: '', loading: true, private: false, canGoBack: true, canGoForward: false, zoom: 110 },
      { id: 3, title: 'Приватная вкладка', url: 'https://duckduckgo.com/', favicon: '', loading: false, private: true, canGoBack: false, canGoForward: false, zoom: 100 },
    ],
    activeId: 2,
    bookmarked: true,
    canReopen: true,
    window: { maximized: false, fullscreen: false, focused: true },
  };
  const bookmarks = [
    { id: 'a', title: 'YouTube', url: 'https://www.youtube.com/' },
    { id: 'b', title: 'Википедия', url: 'https://ru.wikipedia.org/' },
    { id: 'c', title: 'GitHub', url: 'https://github.com/' },
  ];
  const downloads = [{ id: 'd1', filename: 'ahbsolute-setup.exe', state: 'progressing', received: 4.2e6, total: 9.8e6, startTime: Date.now() }];
  window.__mockCalls = [];
  window.chromeApi = {
    cmd: async (name, payload) => {
      window.__mockCalls.push([name, payload]);
      if (name === 'init') return { config: {}, state, bookmarks, downloads, platform: 'windows' };
      if (name === 'suggest') return { remote: [`${payload.query} сегодня`, `${payload.query} москва`], history: [], bookmarks: [] };
      return null;
    },
    onEvent: (cb) => listeners.push(cb),
  };
  window.__emit = (n, d) => listeners.forEach((cb) => cb(n, d));
})();
