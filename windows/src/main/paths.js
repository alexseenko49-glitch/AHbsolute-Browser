'use strict';
// Resolves where shared UI, brand assets and the chrome renderer live, both in
// development (repo checkout) and in the packaged app (electron-builder copies
// ../shared/ui and ../assets into resources/ via extraResources).
const path = require('node:path');
const { app } = require('electron');

const repoRoot = path.resolve(__dirname, '..', '..', '..');
const resourcesRoot = app.isPackaged ? process.resourcesPath : repoRoot;

module.exports = {
  sharedUi: path.join(resourcesRoot, 'shared', 'ui'),
  assets: path.join(resourcesRoot, 'assets'),
  renderer: path.join(__dirname, '..', 'renderer'),
  preload: {
    chrome: path.join(__dirname, '..', 'preload', 'chrome-preload.js'),
    internal: path.join(__dirname, '..', 'preload', 'internal-preload.js'),
  },
  icon: path.join(resourcesRoot, 'assets', 'brand', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
};
