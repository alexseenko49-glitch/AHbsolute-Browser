'use strict';
// Preload attached to every tab. It exposes `window.ahbNative` ONLY when the
// main frame is an internal page (ahb://newtab|settings|history|bookmarks);
// ordinary websites get nothing. The main process re-validates every call.
const { contextBridge, ipcRenderer } = require('electron');

const INTERNAL = /^ahb:\/\/(newtab|settings|history|bookmarks)(\/|$|\?|#)/;

if (INTERNAL.test(location.href)) {
  contextBridge.exposeInMainWorld('ahbNative', {
    invoke: (method, params) => ipcRenderer.invoke('ahb:invoke', String(method), params ?? null),
    onEvent: (cb) => {
      ipcRenderer.on('ahb:event', (_e, name, data) => cb(name, data));
    },
  });
}
