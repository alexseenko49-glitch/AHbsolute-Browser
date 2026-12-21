'use strict';
// ahb:// — serves the browser chrome and the internal pages.
//
//   ahb://chrome/            → windows/src/renderer/index.html (browser UI)
//   ahb://newtab/            → shared/ui/newtab.html   (same for settings, history, bookmarks)
//   ahb://<host>/assets/…    → assets/… (logo, textures)
//   ahb://<host>/shared/ui/… → shared/ui/…
//   ahb://<host>/<file>      → file relative to the host's base directory
//
// Pages use relative URLs (../../assets/…) that resolve identically here, on
// Android (WebViewAssetLoader) and in the plain static preview server.
const path = require('node:path');
const fs = require('node:fs/promises');
const { protocol } = require('electron');
const paths = require('./paths');

const SCHEME = 'ahb';
const INTERNAL_HOSTS = ['newtab', 'settings', 'history', 'bookmarks'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/** Must run before app 'ready'. */
function registerPrivileged() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true },
    },
  ]);
}

/** Maps an ahb:// URL to a file on disk, or null if not allowed. Exported for tests. */
function resolveFile(urlString) {
  let url;
  try {
    url = new URL(urlString);
  } catch {
    return null;
  }
  const host = url.hostname;
  let base;
  let entry;
  if (host === 'chrome') {
    base = paths.renderer;
    entry = 'index.html';
  } else if (INTERNAL_HOSTS.includes(host)) {
    base = paths.sharedUi;
    entry = `${host}.html`;
  } else {
    return null;
  }
  const p = decodeURIComponent(url.pathname);
  let root = base;
  let rel = p;
  if (p === '/' || p === '') rel = entry;
  else if (p.startsWith('/assets/')) {
    root = paths.assets;
    rel = p.slice('/assets/'.length);
  } else if (p.startsWith('/shared/ui/')) {
    root = paths.sharedUi;
    rel = p.slice('/shared/ui/'.length);
  }
  const file = path.normalize(path.join(root, rel));
  // Path traversal guard.
  if (file !== root && !file.startsWith(root + path.sep)) return null;
  return file;
}

async function handle(request) {
  const file = resolveFile(request.url);
  if (!file) return new Response('Not found', { status: 404 });
  try {
    const data = await fs.readFile(file);
    return new Response(data, {
      status: 200,
      headers: {
        'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-cache',
      },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

/** Installs the handler on a session (each partition needs its own). */
function installOn(ses) {
  if (!ses.protocol.isProtocolHandled(SCHEME)) ses.protocol.handle(SCHEME, handle);
}

function isInternalUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === `${SCHEME}:` && INTERNAL_HOSTS.includes(url.hostname);
  } catch {
    return false;
  }
}

module.exports = { SCHEME, INTERNAL_HOSTS, registerPrivileged, installOn, resolveFile, isInternalUrl };
