'use strict';
// Saves open (non-private) tabs on exit and restores them on the next start
// when "privacy.restoreTabs" is enabled.
const services = require('./services');

function snapshotWindow(c) {
  const tabs = c.tabs.filter((t) => !t.private && t.url && !t.url.startsWith('data:'));
  if (!tabs.length) return null;
  const active = tabs.findIndex((t) => t.id === c.activeId);
  return {
    urls: tabs.map((t) => t.url.replace(/[?&]private=1/, '')),
    activeIndex: Math.max(0, active),
    bounds: c.win.isMaximized() ? undefined : c.win.getBounds(),
    maximized: c.win.isMaximized(),
  };
}

function saveAll() {
  const windows = [...services.controllers].map(snapshotWindow).filter(Boolean);
  services.sessionFile.set({ windows });
  services.sessionFile.flush();
}

/** Called when a window is closing: only the last window defines the session. */
function saveWindow(controller) {
  if (services.controllers.size === 1 && services.controllers.has(controller)) saveAll();
}

function restorable() {
  if (!services.config.privacy.restoreTabs) return [];
  const data = services.sessionFile.get();
  return Array.isArray(data?.windows) ? data.windows.filter((w) => Array.isArray(w.urls) && w.urls.length) : [];
}

module.exports = { saveAll, saveWindow, restorable };
