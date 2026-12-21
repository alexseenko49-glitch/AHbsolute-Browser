// New tab page: clock, unified search box with suggestions, editable speed dial.
import { bootPage, ahb, escapeHtml, faviconUrl } from './page.js';
import { t, getLanguage } from './i18n.js';
import { icon } from './icons.js';
import { resolveInput, classifyInput, SEARCH_ENGINES } from './search.js';
import { patchConfig, isSafeUrl, hostLabel } from './config.js';

const $ = (id) => document.getElementById(id);
let config;

// ---------------------------------------------------------------- clock
function tick() {
  const now = new Date();
  const locale = getLanguage() === 'ru' ? 'ru-RU' : 'en-GB';
  $('time').textContent = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const date = now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  $('date').textContent = date.charAt(0).toUpperCase() + date.slice(1);
  const h = now.getHours();
  const part = h < 5 ? 'night' : h < 12 ? 'morning' : h < 18 ? 'day' : h < 23 ? 'evening' : 'night';
  $('greeting').textContent = t(`newtab.greeting.${part}`);
}

// ---------------------------------------------------------------- search
const input = $('q');
const list = $('suggest');
let items = [];
let selected = -1;
let suggestSeq = 0;

function engineName() {
  return config.search.engine === 'custom' ? t('search.custom') : SEARCH_ENGINES[config.search.engine].name;
}

function go(text, newTab = false) {
  const url = resolveInput(text, config.search);
  if (!url) return;
  if (newTab) ahb.openTab(url, { private: ahb.isPrivate });
  else ahb.navigate(url);
}

function renderSuggestions(query) {
  if (!items.length) {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    return;
  }
  const q = query.toLowerCase();
  list.innerHTML = items
    .map((it, i) => {
      const text = escapeHtml(it.text);
      // Bold the part the user hasn't typed yet (Chrome-style).
      const label = it.text.toLowerCase().startsWith(q) && it.kind === 'search' ? `${escapeHtml(it.text.slice(0, q.length))}<b>${escapeHtml(it.text.slice(q.length))}</b>` : text;
      return `<li role="option" id="sg${i}" data-i="${i}" aria-selected="${i === selected}">${icon(it.icon)}<span>${label}</span>${
        it.hint ? `<span class="muted" style="margin-left:auto;font-size:.8em">${escapeHtml(it.hint)}</span>` : ''
      }</li>`;
    })
    .join('');
  list.hidden = false;
  input.setAttribute('aria-expanded', 'true');
}

async function updateSuggestions() {
  const query = input.value;
  const seq = ++suggestSeq;
  selected = -1;
  if (!query.trim()) {
    items = [];
    return renderSuggestions(query);
  }
  const c = classifyInput(query);
  const base = [];
  if (c.type === 'url') base.push({ kind: 'url', text: c.url, icon: 'globe', value: c.url, hint: t('omnibox.open') });
  base.push({ kind: 'search', text: query.trim(), icon: 'search', value: `?${query.trim()}`, hint: t('omnibox.searchWith', { engine: engineName() }) });
  items = base;
  renderSuggestions(query);

  const [remote, history] = await Promise.all([
    config.search.suggestions && !ahb.isPrivate ? ahb.getSuggestions(query, config.search) : [],
    ahb.isPrivate ? [] : ahb.getHistory({ query, limit: 3 }).catch(() => []),
  ]);
  if (seq !== suggestSeq) return; // a newer keystroke won
  const seen = new Set(base.map((b) => b.text.toLowerCase()));
  const extra = [];
  for (const h of history) {
    if (seen.has(h.url)) continue;
    seen.add(h.url);
    extra.push({ kind: 'url', text: h.title || h.url, icon: 'history', value: h.url, hint: hostLabel(h.url) });
  }
  for (const s of remote) {
    if (seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase());
    extra.push({ kind: 'search', text: s, icon: 'search', value: `?${s}` });
  }
  items = [...base, ...extra].slice(0, 8);
  renderSuggestions(query);
}

input.addEventListener('input', updateSuggestions);
input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!items.length) return;
    e.preventDefault();
    // Cycle through -1 (the typed text) and every suggestion.
    const n = items.length;
    if (e.key === 'ArrowDown') selected = selected + 1 >= n ? -1 : selected + 1;
    else selected = selected - 1 < -1 ? n - 1 : selected - 1;
    list.querySelectorAll('li').forEach((li, i) => li.setAttribute('aria-selected', String(i === selected)));
    input.setAttribute('aria-activedescendant', selected >= 0 ? `sg${selected}` : '');
  } else if (e.key === 'Escape') {
    items = [];
    renderSuggestions('');
  }
});
$('searchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const pick = selected >= 0 ? items[selected] : null;
  go(pick ? pick.value : input.value);
});
list.addEventListener('mousedown', (e) => {
  const li = e.target.closest('li');
  if (!li) return;
  e.preventDefault();
  go(items[+li.dataset.i].value, e.button === 1);
});
input.addEventListener('blur', () =>
  setTimeout(() => {
    items = [];
    renderSuggestions('');
  }, 120),
);

// ---------------------------------------------------------------- tiles
function tileHtml(tile, i) {
  const fav = faviconUrl(tile.url);
  const letter = escapeHtml((tile.title || hostLabel(tile.url)).trim().charAt(0).toUpperCase() || '•');
  return `<a class="tile glass" href="${escapeHtml(tile.url)}" data-i="${i}" style="--i:${i}">
      <span class="tile__icon"><span>${letter}</span>${fav ? `<img src="${escapeHtml(fav)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : ''}</span>
      <span class="tile__title">${escapeHtml(tile.title)}</span>
      <button class="tile__edit icon-btn" data-edit="${i}" title="${escapeHtml(t('newtab.editTile'))}" aria-label="${escapeHtml(t('newtab.editTile'))}">${icon('edit')}</button>
    </a>`;
}

function renderTiles() {
  const el = $('tiles');
  el.hidden = !config.newTab.showTiles;
  const tiles = config.newTab.tiles;
  el.innerHTML =
    tiles.map(tileHtml).join('') +
    (tiles.length < 24
      ? `<button class="tile tile--add" id="addTile" style="--i:${tiles.length}"><span class="tile__icon">${icon('plus')}</span><span class="tile__title">${escapeHtml(t('newtab.addTile'))}</span></button>`
      : '');
  // Hide favicon images that fail to load; the gradient letter stays.
  el.querySelectorAll('.tile__icon img').forEach((img) => {
    img.addEventListener('error', () => img.remove(), { once: true });
    img.addEventListener('load', () => img.previousElementSibling?.remove(), { once: true });
  });
}

$('tiles').addEventListener('click', (e) => {
  const edit = e.target.closest('[data-edit]');
  if (edit) {
    e.preventDefault();
    e.stopPropagation();
    return openTileDialog(+edit.dataset.edit);
  }
  if (e.target.closest('#addTile')) return openTileDialog(-1);
  const a = e.target.closest('a.tile');
  if (a && !e.ctrlKey && !e.metaKey && e.button === 0) {
    e.preventDefault();
    ahb.navigate(config.newTab.tiles[+a.dataset.i].url);
  }
});
$('tiles').addEventListener('auxclick', (e) => {
  const a = e.target.closest('a.tile');
  if (a && e.button === 1) {
    e.preventDefault();
    ahb.openTab(config.newTab.tiles[+a.dataset.i].url);
  }
});

let editing = -1;
function openTileDialog(index) {
  editing = index;
  const form = $('tileForm');
  const tile = config.newTab.tiles[index];
  $('tileDialogTitle').textContent = t(index >= 0 ? 'newtab.editTile' : 'newtab.addTile');
  form.title.value = tile?.title || '';
  form.url.value = tile?.url || '';
  $('tileDelete').hidden = index < 0;
  $('tileDialog').showModal();
  form.url.focus();
}
$('tileDialog').addEventListener('close', async () => {
  const action = $('tileDialog').returnValue;
  const form = $('tileForm');
  const tiles = config.newTab.tiles.slice();
  if (action === 'delete' && editing >= 0) tiles.splice(editing, 1);
  else if (action === 'save') {
    let url = form.url.value.trim();
    if (!/^[a-z]+:/i.test(url)) url = `https://${url}`;
    if (!isSafeUrl(url)) return;
    const tile = { title: form.title.value.trim() || hostLabel(url), url };
    if (editing >= 0) tiles[editing] = tile;
    else tiles.push(tile);
  } else return;
  config = await ahb.setConfig(patchConfig(config, { newTab: { tiles } }));
  render();
});

$('customize').addEventListener('click', () => ahb.navigate('ahb://settings#newtab'));

// ---------------------------------------------------------------- render
function render() {
  $('logo').hidden = !config.newTab.showLogo;
  $('clock').hidden = !config.newTab.showClock;
  $('greeting').hidden = !config.newTab.showClock;
  $('searchForm').hidden = !config.newTab.showSearch;
  input.placeholder = t('newtab.search', { engine: engineName() });
  $('engineName').textContent = engineName();
  $('privateNote').hidden = !ahb.isPrivate;
  renderTiles();
  tick();
}

$('searchIcon').innerHTML = icon('search');
$('privateIcon').innerHTML = icon('mask');
$('customize').innerHTML = icon('palette');

config = await bootPage((c) => {
  config = c;
  render();
});
setInterval(tick, 1000);
// Focus the search box unless the platform focuses its own omnibox.
if (ahb.platform !== 'windows') input.focus({ preventScroll: true });
