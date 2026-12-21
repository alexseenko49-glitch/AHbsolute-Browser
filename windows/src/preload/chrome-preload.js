'use strict';
// Preload for the browser chrome (ahb://chrome). Exposes a minimal, typed
// command channel — never ipcRenderer itself.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('chromeApi', {
  /** Sends a whitelisted command to the main process (validated there too). */
  cmd: (name, payload) => ipcRenderer.invoke('chrome:cmd', String(name), payload ?? null),
  /** Subscribes to events pushed by main: state, config, downloads, find-result, … */
  onEvent: (cb) => {
    const listener = (_e, name, data) => cb(name, data);
    ipcRenderer.on('chrome:event', listener);
    return () => ipcRenderer.removeListener('chrome:event', listener);
  },
});
