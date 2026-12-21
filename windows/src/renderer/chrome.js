// AHbsolute Browser — Windows browser chrome renderer.
// Talks to the main process only through window.chromeApi (see chrome-preload.js).
import { applyConfig, ensureBackdrop } from '../../../shared/ui/theme.js';
import { applyI18n, setLanguage, t } from '../../../shared/ui/i18n.js';
import { icon } from '../../../shared/ui/icons.js';
import { toolbarFor, normalizeConfig } from '../../../shared/ui/config.js';
import { classifyInput, displayUrl, SEARCH_ENGINES } from '../../../shared/ui/search.js';

const api = window.chromeApi;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let config;
let state = { tabs: [], activeId: null, window: {} };
let bookmarks = [];
let downloads = [];
const LOGO = '../../../assets/brand/logo-mark.svg';

const activeTab = () => state.tabs.find((x) => x.id === state.activeId);
const isInternal = (url) => /^ahb:\/\//.test(url || '');

// ====================================================================== config / layout
function applyAll(cfg) {
  config = normalizeConfig(cfg);
  cfg = config;
  setLanguage(cfg.language);
  applyConfig(cfg);
  applyI18n(document);
  placeTabstrip();
  renderToolbar();
  renderBookmarksBar();
  renderTabs();
  requestAnimationFrame(reportInsets);
}

function placeTabstrip() {
  const strip = $('tabstrip');
  const slot = config.layout.tabBarPosition === 'bottom' ? $('slotBottom') : $('slotTop');
  if (strip.parentElement !== slot) slot.appendChild(strip);
}

/** Tells main where the page view goes (distance of #viewport from each window edge). */
function reportInsets() {
  const r = $('viewport').getBoundingClientRect();
  const radius = parseFloat(getComputedStyle($('viewport')).borderTopLeftRadius) || 0;
  api.cmd('insets', {
    top: r.top,
    left: r.left,
    right: window.innerWidth - r.right,
    bottom: window.innerHeight - r.bottom,
    radius,
  });
  // Clip path for overlay mode: whole window minus the viewport rectangle.
  const W = window.innerWidth;
  const H = window.innerHeight;
  document.body.style.setProperty(
    '--hole',
    `polygon(evenodd, 0 0, ${W}px 0, ${W}px ${H}px, 0 ${H}px, 0 0, ${r.left}px ${r.top}px, ${r.left}px ${r.bottom}px, ${r.right}px ${r.bottom}px, ${r.right}px ${r.top}px, ${r.left}px ${r.top}px)`,
  );
}
new ResizeObserver(() => reportInsets()).observe($('viewport'));

// ====================================================================== tabs
function tabHtml(tab) {
  let fav;
  if (tab.loading && !tab.private) fav = '<span class="tab__spinner"></span>';
  else if (tab.private) fav = icon('mask');
  else if (isInternal(tab.url) || tab.favicon === 'internal') fav = `<img src="${LOGO}" alt="" />`;
  else if (tab.favicon) fav = `<img src="${esc(tab.favicon)}" alt="" referrerpolicy="no-referrer" />`;
  else fav = icon('globe');
  const title = tab.title || (isInternal(tab.url) ? internalTitle(tab.url) : displayUrl(tab.url) || t('tabs.newTab'));
  return `<div class="tab ${tab.id === state.activeId ? 'active glass' : ''} ${tab.private ? 'private' : ''}" role="tab"
      aria-selected="${tab.id === state.activeId}" data-id="${tab.id}" title="${esc(title)}">
      <span class="tab__fav">${fav}</span>
      <span class="tab__title">${esc(title)}</span>
      ${tab.audible || tab.muted ? `<span class="tab__audio">${tab.muted ? '🔇' : '🔊'}</span>` : ''}
      <button class="icon-btn tab__close" data-close="${tab.id}" title="${esc(t('tabs.close'))}" tabindex="-1">${icon('close')}</button>
    </div>`;
}

function internalTitle(url) {
  const page = (url.match(/^ahb:\/\/([a-z]+)/) || [])[1];
  return { newtab: t('tabs.newTab'), settings: t('settings.title'), history: t('history.title'), bookmarks: t('bookmarks.title') }[page] || 'AHbsolute';
}

function renderTabs() {
  if (dragging) return; // don't rebuild while the user drags a tab
  const tabs = $('tabs');
  tabs.innerHTML = state.tabs.map(tabHtml).join('');
  tabs.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => (img.outerHTML = icon('globe')), { once: true }));
  requestAnimationFrame(() => {
    tabs.querySelectorAll('.tab').forEach((el) => el.classList.toggle('narrow', el.offsetWidth < 70));
  });
}

$('tabs').addEventListener('mousedown', (e) => {
  const tabEl = e.target.closest('.tab');
  if (!tabEl) return;
  const id = Number(tabEl.dataset.id);
  if (e.button === 1) {
    e.preventDefault();
    api.cmd('closeTab', { id });
  }
});
$('tabs').addEventListener('click', (e) => {
  const close = e.target.closest('[data-close]');
  if (close) return void api.cmd('closeTab', { id: Number(close.dataset.close) });
});
$('tabs').addEventListener('contextmenu', (e) => {
  const tabEl = e.target.closest('.tab');
  if (tabEl) api.cmd('tabMenu', { id: Number(tabEl.dataset.id) });
});
$('tabs').addEventListener('dblclick', (e) => {
  if (!e.target.closest('.tab')) api.cmd('newTab', {});
});
$('newTabBtn').addEventListener('click', () => api.cmd('newTab', {}));

// Pointer-based tab dragging (reorder within the strip).
let dragging = null;
$('tabs').addEventListener('pointerdown', (e) => {
  const el = e.target.closest('.tab');
  if (!el || e.button !== 0 || e.target.closest('[data-close]')) return;
  const id = Number(el.dataset.id);
  if (id !== state.activeId) api.cmd('activateTab', { id });
  dragging = { id, el, startX: e.clientX, moved: false, pointerId: e.pointerId };
  el.setPointerCapture(e.pointerId);
});
$('tabs').addEventListener('pointermove', (e) => {
  if (!dragging || e.pointerId !== dragging.pointerId) return;
  const dx = e.clientX - dragging.startX;
  if (!dragging.moved && Math.abs(dx) < 6) return;
  dragging.moved = true;
  dragging.el.classList.add('dragging');
  dragging.el.style.transform = `translateX(${dx}px)`;
});
const endDrag = (e) => {
  if (!dragging) return;
  const d = dragging;
  dragging = null;
  if (d.moved) {
    const x = e.clientX;
    const others = [...$('tabs').querySelectorAll('.tab')].filter((el) => el !== d.el);
    let index = others.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return x < r.left + r.width / 2;
    });
    if (index < 0) index = others.length;
    d.el.style.transform = '';
    api.cmd('moveTab', { id: d.id, index });
  }
  renderTabs();
};
$('tabs').addEventListener('pointerup', endDrag);
$('tabs').addEventListener('pointercancel', endDrag);

// ====================================================================== toolbar
const TB_ACTIONS = {
  back: () => api.cmd('action', { action: 'back' }),
  forward: () => api.cmd('action', { action: 'forward' }),
  reload: () => api.cmd('action', { action: activeTab()?.loading ? 'stop' : 'reload' }),
  home: () => api.cmd('action', { action: 'home' }),
  bookmarks: () => api.cmd('action', { action: 'openBookmarks' }),
  history: () => api.cmd('action', { action: 'openHistory' }),
  downloads: () => togglePanel('downloads'),
  newTab: () => api.cmd('newTab', {}),
  private: () => api.cmd('newTab', { private: true }),
  settings: () => api.cmd('action', { action: 'openSettings' }),
  menu: () => togglePanel('menu'),
};

function renderToolbar() {
  const items = toolbarFor(config, 'windows').filter((i) => i.visible);
  $('toolbar').innerHTML = items
    .map((i) => {
      if (i.id === 'omnibox') {
        return `<div class="omnibox" id="omniboxWrap">
          <button class="icon-btn omnibox__site" id="siteBtn" tabindex="-1"></button>
          <input id="omnibox" type="text" spellcheck="false" autocomplete="off" placeholder="${esc(t('omnibox.placeholder'))}" aria-label="${esc(t('tb.omnibox'))}" aria-controls="omniDrop" />
          <button class="omnibox__zoom" id="zoomBtn" hidden></button>
          <button class="icon-btn omnibox__star" id="starBtn" title="${esc(t('tb.addBookmark'))}">${icon('star')}</button>
        </div>`;
      }
      return `<button class="icon-btn" data-tb="${i.id}" title="${esc(t(i.labelKey))}" aria-label="${esc(t(i.labelKey))}">${icon(i.icon)}</button>`;
    })
    .join('');
  wireOmnibox();
  renderNavState();
  renderDownloadsButton();
}

$('toolbar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tb]');
  if (b) TB_ACTIONS[b.dataset.tb]?.();
});
$('toolbar').addEventListener('auxclick', (e) => {
  // Middle-click on back/forward/home is a common power-user gesture: ignore safely.
  if (e.button === 1) e.preventDefault();
});

function renderNavState() {
  const tab = activeTab();
  const q = (sel) => $('toolbar').querySelector(sel);
  const back = q('[data-tb=back]');
  const fwd = q('[data-tb=forward]');
  const reload = q('[data-tb=reload]');
  if (back) back.disabled = !tab?.canGoBack;
  if (fwd) fwd.disabled = !tab?.canGoForward;
  if (reload) {
    reload.innerHTML = icon(tab?.loading ? 'stop' : 'reload');
    reload.title = t(tab?.loading ? 'tb.stop' : 'tb.reload');
  }
  $('toolbar').classList.toggle('private-mode', !!tab?.private);

  const input = $('omnibox');
  if (!input) return;
  if (document.activeElement !== input) input.value = tab ? omniText(tab.url) : '';

  const site = $('siteBtn');
  site.className = 'icon-btn omnibox__site';
  if (tab?.private) {
    site.classList.add('private');
    site.innerHTML = icon('mask');
    site.title = t('tabs.private');
  } else if (isInternal(tab?.url)) {
    site.classList.add('internal');
    site.innerHTML = `<img src="${LOGO}" alt="" />`;
    site.title = 'AHbsolute';
  } else if (/^https:/.test(tab?.url || '')) {
    site.classList.add('secure');
    site.innerHTML = icon('lock');
    site.title = 'HTTPS';
  } else if (/^http:/.test(tab?.url || '')) {
    site.classList.add('insecure');
    site.innerHTML = icon('unlock');
    site.title = 'HTTP';
  } else site.innerHTML = icon('search');

  const zoom = $('zoomBtn');
  zoom.hidden = !tab || tab.zoom === 100;
  if (tab) zoom.textContent = `${tab.zoom}%`;
  const star = $('starBtn');
  star.hidden = !tab || isInternal(tab.url) || !/^https?:/.test(tab.url);
  star.classList.toggle('on', !!state.bookmarked);
  star.innerHTML = icon(state.bookmarked ? 'starFilled' : 'star');
  star.title = t(state.bookmarked ? 'tb.removeBookmark' : 'tb.addBookmark');
}

function omniText(url) {
  if (!url) return '';
  if (isInternal(url)) {
    const page = (url.match(/^ahb:\/\/([a-z]+)/) || [])[1];
    return page === 'newtab' ? '' : `ahb://${page}`;
  }
  return displayUrl(url);
}

// ====================================================================== omnibox
let drop = [];
let dropSel = -1;
let suggestSeq = 0;
let suggestTimer;

function wireOmnibox() {
  const input = $('omnibox');
  if (!input) return;
  let justFocused = false;
  input.addEventListener('focus', () => {
    // Show the full URL while editing; select it for quick replacement.
    const tab = activeTab();
    if (tab && !isInternal(tab.url)) input.value = tab.url.startsWith('data:') ? '' : tab.url;
    input.select();
    justFocused = true;
  });
  // Keep the select-all from the focus click (the mouseup would collapse it).
  input.addEventListener('mouseup', (e) => {
    if (justFocused) e.preventDefault();
    justFocused = false;
  });
  input.addEventListener('blur', () => {
    setTimeout(() => {
      if (document.activeElement !== input) {
        closeDrop();
        renderNavState();
      }
    }, 100);
  });
  input.addEventListener('input', () => {
    clearTimeout(suggestTimer);
    buildLocalSuggestions(input.value);
    suggestTimer = setTimeout(() => fetchSuggestions(input.value), 90);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!drop.length) return;
      e.preventDefault();
      const n = drop.length;
      dropSel = e.key === 'ArrowDown' ? (dropSel + 1) % n : (dropSel - 1 + n) % n;
      renderDrop();
      input.value = drop[dropSel].fill;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const pick = dropSel >= 0 ? drop[dropSel] : null;
      submitOmnibox(pick ? pick.go : input.value, e.altKey || e.ctrlKey && e.shiftKey);
    } else if (e.key === 'Escape') {
      if (drop.length) closeDrop();
      else {
        input.value = omniText(activeTab()?.url);
        api.cmd('focusPage');
      }
    }
  });
  $('zoomBtn').addEventListener('click', () => api.cmd('action', { action: 'zoomReset' }));
  $('starBtn').addEventListener('click', () => api.cmd('action', { action: 'toggleBookmark' }));
  $('siteBtn').addEventListener('click', () => input.focus());
}

function submitOmnibox(text, newTab = false) {
  if (!text.trim()) return;
  closeDrop();
  $('omnibox').blur();
  api.cmd('navigate', { input: text, newTab });
}

function engineName() {
  return config.search.engine === 'custom' ? t('search.custom') : SEARCH_ENGINES[config.search.engine].name;
}

function buildLocalSuggestions(text) {
  const q = text.trim();
  if (!q) return closeDrop();
  const c = classifyInput(q);
  drop = [];
  if (c.type === 'url') drop.push({ icon: 'globe', html: esc(c.url), sub: t('omnibox.open'), go: c.url, fill: q });
  drop.push({ icon: 'search', html: esc(q), sub: t('omnibox.searchWith', { engine: engineName() }), go: `? ${q}`, fill: q });
  dropSel = 0;
  renderDrop();
}

async function fetchSuggestions(text) {
  const q = text.trim();
  if (!q) return;
  const seq = ++suggestSeq;
  const res = await api.cmd('suggest', { query: q }).catch(() => null);
  if (!res || seq !== suggestSeq || $('omnibox')?.value.trim() !== q) return;
  const seen = new Set(drop.map((d) => d.go));
  const lower = q.toLowerCase();
  const add = (item) => {
    if (seen.has(item.go) || drop.length >= 9) return;
    seen.add(item.go);
    drop.push(item);
  };
  for (const b of res.bookmarks) add({ icon: 'starFilled', html: esc(b.title), sub: displayUrl(b.url), go: b.url, fill: b.url });
  for (const h of res.history) add({ icon: 'history', html: esc(h.title || h.url), sub: displayUrl(h.url), go: h.url, fill: h.url });
  for (const s of res.remote) {
    const html = s.toLowerCase().startsWith(lower) ? `${esc(s.slice(0, q.length))}<b>${esc(s.slice(q.length))}</b>` : esc(s);
    add({ icon: 'search', html, go: `? ${s}`, fill: s });
  }
  renderDrop();
}

function renderDrop() {
  const el = $('omniDrop');
  if (!drop.length) return closeDrop();
  el.innerHTML = drop
    .map(
      (d, i) => `<li role="option" data-i="${i}" aria-selected="${i === dropSel}">${icon(d.icon)}<span class="txt">${d.html}</span>${
        d.sub ? `<span class="sub">${esc(d.sub)}</span>` : ''
      }</li>`,
    )
    .join('');
  const r = $('omniboxWrap').getBoundingClientRect();
  Object.assign(el.style, { left: `${r.left}px`, top: `${r.bottom + 6}px`, width: `${r.width}px` });
  if (el.hidden) {
    el.hidden = false;
    setOverlay(true);
  }
}

function closeDrop() {
  drop = [];
  dropSel = -1;
  if (!$('omniDrop').hidden) {
    $('omniDrop').hidden = true;
    setOverlay(false);
  }
}

$('omniDrop').addEventListener('mousedown', (e) => {
  const li = e.target.closest('li');
  if (!li) return;
  e.preventDefault();
  submitOmnibox(drop[Number(li.dataset.i)].go, e.button === 1);
});

// ====================================================================== overlay management
let overlayCount = 0;
function setOverlay(open) {
  overlayCount = Math.max(0, overlayCount + (open ? 1 : -1));
  const on = overlayCount > 0;
  document.body.classList.toggle('overlay', on);
  $('scrim').hidden = !on;
  api.cmd('overlay', { open: on });
}

$('scrim').addEventListener('mousedown', () => {
  closeDrop();
  closePanels();
  $('omnibox')?.blur();
});

// ====================================================================== panels (menu & downloads)
let openPanel = null;
function togglePanel(name) {
  if (openPanel === name) return closePanels();
  closePanels();
  openPanel = name;
  const el = $(name === 'menu' ? 'menuPanel' : 'downloadsPanel');
  if (name === 'menu') renderMenu();
  else renderDownloads();
  // Anchor under its toolbar button (or top-right).
  const btn = $('toolbar').querySelector(`[data-tb=${name}]`);
  const r = btn?.getBoundingClientRect();
  el.style.top = `${(r ? r.bottom : 56) + 6}px`;
  el.style.right = `${r ? Math.max(8, window.innerWidth - r.right) : 10}px`;
  el.hidden = false;
  setOverlay(true);
  el.querySelector('button')?.focus({ preventScroll: true });
}
function closePanels() {
  if (!openPanel) return;
  $('menuPanel').hidden = true;
  $('downloadsPanel').hidden = true;
  openPanel = null;
  setOverlay(false);
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openPanel) closePanels();
});

function renderMenu() {
  const tab = activeTab();
  const item = (action, ic, key, kbd = '', disabled = false) =>
    `<button class="menu-item" data-action="${action}" ${disabled ? 'disabled' : ''}>${icon(ic)}<span>${esc(t(key))}</span>${kbd ? `<kbd>${kbd}</kbd>` : ''}</button>`;
  $('menuPanel').innerHTML = `
    <div class="menu-head"><img src="${LOGO}" alt="" /><div><b>AHbsolute Browser</b><small>${esc(t('theme.cosmosGlass.short'))}</small></div></div>
    ${item('newTab', 'plus', 'menu.newTab', 'Ctrl+T')}
    ${item('newPrivateTab', 'mask', 'menu.newPrivate', 'Ctrl+Shift+N')}
    ${item('reopenClosedTab', 'history', 'menu.reopen', 'Ctrl+Shift+T', !state.canReopen)}
    <div class="menu-sep"></div>
    ${item('openHistory', 'history', 'menu.history', 'Ctrl+H')}
    ${item('openBookmarks', 'star', 'menu.bookmarks')}
    ${item('openDownloads', 'download', 'menu.downloads', 'Ctrl+J')}
    <div class="menu-sep"></div>
    <div class="menu-zoom">${icon('zoomIn')}<span>${esc(t('menu.zoom'))}</span>
      <button class="icon-btn" data-action="zoomOut" title="−">${icon('minimize')}</button>
      <output>${tab ? tab.zoom : 100}%</output>
      <button class="icon-btn" data-action="zoomIn" title="+">${icon('plus')}</button>
      <button class="icon-btn" data-action="fullscreen" title="${esc(t('menu.fullscreen'))}">${icon('maximize')}</button>
    </div>
    ${item('find', 'search', 'menu.find', 'Ctrl+F')}
    ${item('print', 'file', 'menu.print', 'Ctrl+P')}
    <div class="menu-sep"></div>
    ${item('openSettings', 'settings', 'menu.settings', 'Ctrl+,')}
    ${item('customize', 'palette', 'menu.interface')}
    ${item('devtools', 'code', 'menu.devtools', 'F12')}
    ${item('about', 'info', 'menu.about')}
    <div class="menu-sep"></div>
    ${item('exit', 'close', 'menu.exit')}`;
}
$('menuPanel').addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const a = b.dataset.action;
  const keepOpen = a === 'zoomIn' || a === 'zoomOut';
  if (a === 'customize') api.cmd('action', { action: 'openSettings', arg: 'layout' });
  else if (a === 'about') api.cmd('action', { action: 'openSettings', arg: 'about' });
  else if (a === 'openDownloads') return togglePanel('downloads');
  else api.cmd('action', { action: a });
  if (!keepOpen) closePanels();
});

function fmtBytes(n) {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`;
}

function renderDownloads() {
  const el = $('downloadsPanel');
  const head = `<div class="dl-head"><span>${esc(t('downloads.title'))}</span>${
    downloads.length ? `<button class="btn" data-dl-clear>${esc(t('common.clearAll'))}</button>` : ''
  }</div>`;
  if (!downloads.length) {
    el.innerHTML = `${head}<div class="dl-empty">${esc(t('downloads.empty'))}</div>`;
    return;
  }
  el.innerHTML =
    head +
    downloads
      .map((d) => {
        const pct = d.total ? Math.round((d.received / d.total) * 100) : 0;
        const status =
          d.state === 'completed'
            ? `${fmtBytes(d.total || d.received)} · ${t('downloads.done')}`
            : d.state === 'cancelled'
              ? t('downloads.cancelled')
              : d.state === 'interrupted'
                ? t('downloads.failed')
                : `${fmtBytes(d.received)} / ${d.total ? fmtBytes(d.total) : '?'}`;
        const acts =
          d.state === 'progressing'
            ? `<button class="icon-btn" data-dl="${d.id}" data-act="cancel" title="${esc(t('downloads.cancel'))}">${icon('close')}</button>`
            : d.state === 'completed'
              ? `<button class="icon-btn" data-dl="${d.id}" data-act="open" title="${esc(t('downloads.open'))}">${icon('external')}</button>
                 <button class="icon-btn" data-dl="${d.id}" data-act="show" title="${esc(t('downloads.showInFolder'))}">${icon('folder')}</button>`
              : '';
        return `<div class="dl-item">${icon('file')}<span class="name" title="${esc(d.filename)}">${esc(d.filename)}</span>
          ${d.state === 'progressing' ? `<span class="bar"><i style="width:${pct}%"></i></span>` : `<span class="meta">${esc(status)}</span>`}
          <span class="acts">${acts}</span></div>`;
      })
      .join('');
}
$('downloadsPanel').addEventListener('click', (e) => {
  const b = e.target.closest('[data-dl]');
  if (b) api.cmd('download', { id: b.dataset.dl, action: b.dataset.act });
  if (e.target.closest('[data-dl-clear]')) api.cmd('download', { id: '', action: 'clear' });
});

function renderDownloadsButton() {
  const btn = $('toolbar').querySelector('[data-tb=downloads]');
  if (!btn) return;
  const active = downloads.filter((d) => d.state === 'progressing');
  btn.querySelector('.dl-ring')?.remove();
  btn.querySelector('.tb-badge')?.remove();
  if (active.length) {
    const rec = active.reduce((a, d) => a + d.received, 0);
    const tot = active.reduce((a, d) => a + (d.total || 0), 0);
    btn.insertAdjacentHTML('beforeend', `<span class="dl-ring" style="--p:${tot ? Math.round((rec / tot) * 100) : 15}"></span>`);
  } else if (downloads.some((d) => d.state === 'completed' && Date.now() - d.startTime < 60000)) {
    btn.insertAdjacentHTML('beforeend', '<span class="tb-badge"></span>');
  }
}

// ====================================================================== bookmarks bar
function renderBookmarksBar() {
  const bar = $('bookmarksBar');
  const show = config.layout.showBookmarksBar && !state.window.fullscreen;
  bar.hidden = !show;
  if (!show) return;
  if (!bookmarks.length) {
    bar.innerHTML = `<span class="hint">${icon('star')}</span><span class="hint">Ctrl+D — ${esc(t('tb.addBookmark'))}</span>`;
  } else {
    bar.innerHTML = bookmarks
      .slice(0, 40)
      .map((b) => {
        let fav = '';
        try {
          fav = `${new URL(b.url).origin}/favicon.ico`;
        } catch {
          /* ignore */
        }
        return `<button class="bm" data-url="${esc(b.url)}" title="${esc(`${b.title}\n${b.url}`)}">${
          fav ? `<img src="${esc(fav)}" alt="" referrerpolicy="no-referrer" />` : icon('globe')
        }<span>${esc(b.title)}</span></button>`;
      })
      .join('');
    bar.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => (img.outerHTML = icon('globe')), { once: true }));
  }
  requestAnimationFrame(reportInsets);
}
$('bookmarksBar').addEventListener('click', (e) => {
  const b = e.target.closest('.bm');
  if (b) api.cmd('openUrl', { url: b.dataset.url, newTab: e.ctrlKey });
});
$('bookmarksBar').addEventListener('auxclick', (e) => {
  const b = e.target.closest('.bm');
  if (b && e.button === 1) api.cmd('openUrl', { url: b.dataset.url, newTab: true, background: true });
});

// ====================================================================== find bar
function openFind() {
  const bar = $('findbar');
  if (bar.hidden) {
    bar.hidden = false;
    requestAnimationFrame(reportInsets);
  }
  $('findInput').focus();
  $('findInput').select();
}
function closeFind() {
  if ($('findbar').hidden) return;
  $('findbar').hidden = true;
  $('findCount').textContent = '';
  api.cmd('stopFind');
  requestAnimationFrame(reportInsets);
  api.cmd('focusPage');
}
function findStep(forward) {
  const text = $('findInput').value;
  if (text) api.cmd('find', { text, forward, findNext: true });
}
$('findInput').addEventListener('input', () => api.cmd('find', { text: $('findInput').value, forward: true, findNext: false }));
$('findInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') findStep(!e.shiftKey);
  if (e.key === 'Escape') closeFind();
});
$('findNext').addEventListener('click', () => findStep(true));
$('findPrev').addEventListener('click', () => findStep(false));
$('findClose').addEventListener('click', closeFind);

// ====================================================================== window controls
function renderWindowControls() {
  const w = state.window || {};
  document.querySelector('[data-win=minimize]').innerHTML = icon('minimize');
  document.querySelector('[data-win=maximize]').innerHTML = icon(w.maximized ? 'restore' : 'maximize');
  document.querySelector('[data-win=close]').innerHTML = icon('close');
  document.documentElement.dataset.fullscreen = w.fullscreen ? 'on' : 'off';
}
document.querySelector('.win-controls').addEventListener('click', (e) => {
  const b = e.target.closest('[data-win]');
  if (b) api.cmd('window', { action: b.dataset.win });
});

// ====================================================================== events from main
api.onEvent((name, data) => {
  switch (name) {
    case 'state': {
      const prevFs = state.window?.fullscreen;
      const prevActive = state.activeId;
      state = data;
      if (prevActive !== state.activeId) {
        // Switching tabs abandons any half-typed omnibox text.
        closeDrop();
        const input = $('omnibox');
        if (input && document.activeElement === input && !/^ahb:\/\/newtab/.test(activeTab()?.url || '')) input.blur();
      }
      renderTabs();
      renderNavState();
      renderWindowControls();
      if (prevFs !== state.window.fullscreen) {
        renderBookmarksBar();
        requestAnimationFrame(reportInsets);
      }
      const tab = activeTab();
      $('crashed').hidden = !tab?.crashed;
      if (tab?.crashed) $('crashed').innerHTML = `<div style="font-size:2.5rem">☄️</div><div>Вкладка аварийно завершилась</div><button class="btn btn--primary" data-tb="reload">${esc(t('tb.reload'))}</button>`;
      if (openPanel === 'menu') renderMenu();
      break;
    }
    case 'config':
      applyAll(data);
      break;
    case 'bookmarks':
      bookmarks = data;
      renderBookmarksBar();
      break;
    case 'downloads':
      downloads = data;
      renderDownloadsButton();
      if (openPanel === 'downloads') renderDownloads();
      break;
    case 'download-started':
      $('toolbar').querySelector('[data-tb=downloads]')?.classList.add('pulse');
      setTimeout(() => $('toolbar').querySelector('[data-tb=downloads]')?.classList.remove('pulse'), 2000);
      break;
    case 'focus-omnibox': {
      closePanels();
      const input = $('omnibox');
      if (input) {
        input.focus();
        input.select();
      }
      break;
    }
    case 'find-open':
      openFind();
      break;
    case 'find-close':
      closeFind();
      break;
    case 'find-step':
      if ($('findbar').hidden) openFind();
      else findStep(data.forward);
      break;
    case 'find-result':
      $('findCount').textContent = $('findInput').value ? (data.matches ? `${data.active}/${data.matches}` : t('find.noResults')) : '';
      break;
    case 'open-panel':
      togglePanel(data.panel);
      break;
    case 'html-fullscreen':
      document.documentElement.dataset.fullscreen = data ? 'on' : 'off';
      break;
    default:
  }
});
$('crashed').addEventListener('click', (e) => e.target.closest('[data-tb=reload]') && api.cmd('action', { action: 'reload' }));

// ====================================================================== boot
$('newTabBtn').innerHTML = icon('plus');
$('findIcon').innerHTML = icon('search');
$('findPrev').innerHTML = icon('up');
$('findNext').innerHTML = icon('down');
$('findClose').innerHTML = icon('close');
ensureBackdrop();
window.addEventListener('resize', () => {
  reportInsets();
  if (drop.length) renderDrop();
  closePanels();
});

const init = await api.cmd('init');
state = init.state;
bookmarks = init.bookmarks;
downloads = init.downloads;
applyAll(init.config);
renderWindowControls();
requestAnimationFrame(() => document.body.classList.add('ready'));
