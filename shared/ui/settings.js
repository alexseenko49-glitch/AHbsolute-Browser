// Settings page. Every control with `data-path="a.b.c"` is bound generically to
// the config; changes apply live (theme.js) and are saved with a short debounce.
import { bootPage, ahb, toast, escapeHtml } from './page.js';
import { applyConfig } from './theme.js';
import { applyI18n, setLanguage, t } from './i18n.js';
import { icon } from './icons.js';
import {
  THEMES,
  DEFAULT_TILES,
  defaultConfig,
  patchConfig,
  exportConfig,
  importConfig,
  normalizeConfig,
  toolbarFor,
  validTemplate,
  isSafeUrl,
  hostLabel,
} from './config.js';
import { SEARCH_ENGINES } from './search.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
let config;

const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
const patchAt = (path, value) => path.split('.').reduceRight((acc, k) => ({ [k]: acc }), value);

// ------------------------------------------------------------------ saving
let saveTimer;
function commit(patch, { immediate = false } = {}) {
  const prevLang = config.language;
  config = patchConfig(config, patch);
  applyConfig(config);
  if (config.language !== prevLang) {
    setLanguage(config.language);
    applyI18n(document);
  }
  sync();
  clearTimeout(saveTimer);
  const save = () => ahb.setConfig(config).catch((e) => toast(String(e.message || e)));
  if (immediate) save();
  else saveTimer = setTimeout(save, 250);
}
const update = (path, value) => commit(patchAt(path, value));

// ------------------------------------------------------------------ generic bindings
function formatOutput(fmt, v) {
  if (fmt === 'px') return `${v} px`;
  if (fmt === 'pct') return `${Math.round(v * 100)}%`;
  if (fmt === 'x') return `×${(+v).toFixed(2)}`;
  return String(v);
}

function setRangeFill(el) {
  const p = ((el.value - el.min) / (el.max - el.min)) * 100;
  el.style.setProperty('--p', `${p}%`);
}

function bindControls() {
  $$('input[data-path], select[data-path]').forEach((el) => {
    const path = el.dataset.path;
    const isText = el.type === 'text' || el.type === 'url';
    el.addEventListener(isText ? 'change' : 'input', () => {
      let v;
      if (el.type === 'checkbox') v = el.checked;
      else if (el.type === 'range' || el.type === 'number') v = Number(el.value);
      else v = el.value;
      if (el.type === 'range') setRangeFill(el);
      update(path, v);
    });
  });
  $$('.segmented[data-path]').forEach((seg) => {
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-value]');
      if (b) update(seg.dataset.path, b.dataset.value);
    });
  });
}

/** Pushes config values into every control (skipping the one being edited). */
function sync() {
  $$('input[data-path], select[data-path]').forEach((el) => {
    if (el === document.activeElement && (el.type === 'text' || el.type === 'url')) return;
    const v = getPath(config, el.dataset.path);
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v ?? '';
    if (el.type === 'range') setRangeFill(el);
    const out = el.parentElement.querySelector('output');
    if (out) out.textContent = formatOutput(out.dataset.fmt, v);
  });
  $$('.segmented[data-path]').forEach((seg) => {
    const v = getPath(config, seg.dataset.path);
    $$('button', seg).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === v)));
  });
  $$('[data-show-if]').forEach((el) => {
    const [path, val] = el.dataset.showIf.split('=');
    el.hidden = String(getPath(config, path)) !== val;
  });
  $$('[data-disabled-unless]').forEach((el) => {
    el.dataset.disabled = String(!getPath(config, el.dataset.disabledUnless));
  });
  renderThemes();
  renderAccents();
  renderToolbarEditor();
  renderEngines();
  renderTiles();
  const json = $('#jsonEditor');
  if (document.activeElement !== json) json.value = JSON.stringify(config, null, 2);
  const css = $('#cssEditor');
  if (document.activeElement !== css) css.value = config.advanced.customCss;
  const tpl = $('#customTemplate');
  if (document.activeElement !== tpl) tpl.value = config.search.customTemplate;
}

// ------------------------------------------------------------------ appearance
function renderThemes() {
  $('#themes').innerHTML = THEMES.map(
    (th, i) => `<button type="button" class="theme-card" role="radio" aria-checked="${config.theme.id === th.id}" data-theme-id="${th.id}">
      <span class="theme-card__preview pv-${th.id}"><i></i><i></i></span>
      <span class="theme-card__name">${escapeHtml(t(th.nameKey))}</span>
      ${i === 0 ? `<span class="theme-card__badge">★ ${escapeHtml(t('appearance.mainTheme'))}</span>` : ''}
    </button>`,
  ).join('');
}
$('#themes').addEventListener('click', (e) => {
  const card = e.target.closest('[data-theme-id]');
  if (card) update('theme.id', card.dataset.themeId);
});

const ACCENTS = ['#7b5cff', '#3fe0ff', '#d65bff', '#ff5c86', '#ffb84d', '#3fe0a0', '#4d8bff'];
function renderAccents() {
  const wrap = $('#accents');
  const picker = $('input[type=color]', wrap);
  $$('.accent-dot', wrap).forEach((d) => d.remove());
  ACCENTS.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'accent-dot';
    b.style.background = c;
    b.dataset.color = c;
    b.title = c;
    b.setAttribute('aria-pressed', String(config.theme.accent === c));
    wrap.insertBefore(b, picker);
  });
}
$('#accents').addEventListener('click', (e) => {
  const d = e.target.closest('.accent-dot');
  if (d) update('theme.accent', d.dataset.color);
});

// ------------------------------------------------------------------ toolbar editor
const platform = ahb.platform === 'web' ? 'windows' : ahb.platform;

function renderToolbarEditor() {
  const items = toolbarFor(config, platform);
  $('#tbPreview').innerHTML = items
    .filter((i) => i.visible)
    .map((i) =>
      i.id === 'omnibox'
        ? `<div class="omni">${icon('lock')}<span>${escapeHtml(t('omnibox.placeholder'))}</span></div>`
        : `<span class="icon-btn" title="${escapeHtml(t(i.labelKey))}">${icon(i.icon)}</span>`,
    )
    .join('');
  const ed = $('#tbEditor');
  ed.innerHTML = items
    .map(
      (i, idx) => `<li class="tb-item" draggable="true" data-id="${i.id}" data-hidden="${!i.visible}">
        <span class="handle">${icon('drag')}</span>
        <span class="name">${icon(i.icon)}<span>${escapeHtml(t(i.labelKey))}</span></span>
        <button class="icon-btn move" type="button" data-move="-1" ${idx === 0 ? 'disabled' : ''} aria-label="up">${icon('up')}</button>
        <button class="icon-btn move" type="button" data-move="1" ${idx === items.length - 1 ? 'disabled' : ''} aria-label="down">${icon('down')}</button>
        ${
          i.fixed
            ? `<span class="fixed">${icon('lock')}</span>`
            : `<span class="switch"><input type="checkbox" data-toggle="${i.id}" ${i.visible ? 'checked' : ''} aria-label="${escapeHtml(t(i.labelKey))}" /><span></span></span>`
        }
      </li>`,
    )
    .join('');
}

/** Reorders the *full* toolbar list (including items hidden on this platform). */
function moveToolbarItem(id, targetId, after) {
  const list = config.layout.toolbar.slice();
  const from = list.findIndex((x) => x.id === id);
  const [item] = list.splice(from, 1);
  let to = list.findIndex((x) => x.id === targetId);
  if (after) to += 1;
  list.splice(to, 0, item);
  commit({ layout: { toolbar: list } });
}

const tbEd = $('#tbEditor');
tbEd.addEventListener('change', (e) => {
  const id = e.target.dataset.toggle;
  if (!id) return;
  commit({ layout: { toolbar: config.layout.toolbar.map((x) => (x.id === id ? { ...x, visible: e.target.checked } : x)) } });
});
tbEd.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-move]');
  if (!btn) return;
  const li = btn.closest('li');
  const sib = +btn.dataset.move < 0 ? li.previousElementSibling : li.nextElementSibling;
  if (sib) moveToolbarItem(li.dataset.id, sib.dataset.id, +btn.dataset.move > 0);
});
makeSortable(tbEd, '.tb-item', (id, targetId, after) => moveToolbarItem(id, targetId, after));

/** Minimal HTML5 drag & drop sorting for desktop (touch uses the ↑/↓ buttons). */
function makeSortable(container, itemSel, onMove) {
  let dragId = null;
  const clear = () => $$(itemSel, container).forEach((el) => el.classList.remove('drop-before', 'drop-after', 'dragging'));
  container.addEventListener('dragstart', (e) => {
    const li = e.target.closest(itemSel);
    if (!li) return;
    dragId = li.dataset.id;
    li.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
  });
  container.addEventListener('dragover', (e) => {
    const li = e.target.closest(itemSel);
    if (!li || dragId == null) return;
    e.preventDefault();
    const after = e.clientY > li.getBoundingClientRect().top + li.offsetHeight / 2;
    $$(itemSel, container).forEach((el) => el.classList.remove('drop-before', 'drop-after'));
    if (li.dataset.id !== dragId) li.classList.add(after ? 'drop-after' : 'drop-before');
  });
  container.addEventListener('drop', (e) => {
    const li = e.target.closest(itemSel);
    e.preventDefault();
    if (li && dragId != null && li.dataset.id !== dragId) {
      const after = e.clientY > li.getBoundingClientRect().top + li.offsetHeight / 2;
      onMove(dragId, li.dataset.id, after);
    }
    dragId = null;
    clear();
  });
  container.addEventListener('dragend', () => {
    dragId = null;
    clear();
  });
}

// ------------------------------------------------------------------ search engines
const ENGINE_STYLE = {
  google: ['G', 'linear-gradient(135deg,#4285f4,#34a853)'],
  yandex: ['Я', 'linear-gradient(135deg,#fc3f1d,#ff7a59)'],
  bing: ['b', 'linear-gradient(135deg,#008373,#2ab7ca)'],
  duckduckgo: ['D', 'linear-gradient(135deg,#de5833,#f39c5a)'],
  custom: ['%s', 'var(--brand-gradient)'],
};
function renderEngines() {
  const ids = [...Object.keys(SEARCH_ENGINES), 'custom'];
  $('#engines').innerHTML = ids
    .map((id) => {
      const [letter, bg] = ENGINE_STYLE[id];
      const name = id === 'custom' ? t('search.custom') : SEARCH_ENGINES[id].name;
      return `<button type="button" class="engine" role="radio" data-engine="${id}" aria-checked="${config.search.engine === id}">
        <span class="engine__logo" style="background:${bg}">${letter}</span><span>${escapeHtml(name)}</span></button>`;
    })
    .join('');
}
$('#engines').addEventListener('click', (e) => {
  const b = e.target.closest('[data-engine]');
  if (!b) return;
  const id = b.dataset.engine;
  // Selecting "custom" without a valid template keeps the old engine until one is entered.
  if (id === 'custom' && !validTemplate(config.search.customTemplate)) {
    $$('#engines .engine').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    $('[data-show-if="search.engine=custom"]').hidden = false;
    $('#customTemplate').focus();
    return;
  }
  update('search.engine', id);
});
$('#customTemplate').addEventListener('change', (e) => {
  const v = e.target.value.trim();
  const ok = validTemplate(v);
  $('#templateError').hidden = ok || !v;
  if (ok) commit({ search: { engine: 'custom', customTemplate: v } });
});

// ------------------------------------------------------------------ tiles
function renderTiles() {
  const ed = $('#tileEditor');
  if (ed.contains(document.activeElement)) return; // don't clobber typing
  const tiles = config.newTab.tiles;
  ed.innerHTML = tiles
    .map(
      (tl, i) => `<li class="tile-item" draggable="true" data-id="${i}">
        <span class="handle">${icon('drag')}</span>
        <input class="field" name="title" value="${escapeHtml(tl.title)}" aria-label="${escapeHtml(t('common.title'))}" />
        <input class="field" name="url" value="${escapeHtml(tl.url)}" aria-label="${escapeHtml(t('common.url'))}" />
        <button class="icon-btn move" type="button" data-move="-1" ${i === 0 ? 'disabled' : ''} aria-label="up">${icon('up')}</button>
        <button class="icon-btn move" type="button" data-move="1" ${i === tiles.length - 1 ? 'disabled' : ''} aria-label="down">${icon('down')}</button>
        <button class="icon-btn" type="button" data-remove="${i}" aria-label="${escapeHtml(t('common.delete'))}">${icon('trash')}</button>
      </li>`,
    )
    .join('');
}
function setTiles(tiles) {
  commit({ newTab: { tiles } });
}
const tileEd = $('#tileEditor');
tileEd.addEventListener('change', (e) => {
  const li = e.target.closest('li');
  if (!li) return;
  const i = +li.dataset.id;
  const tiles = config.newTab.tiles.slice();
  let url = $('input[name=url]', li).value.trim();
  if (url && !/^[a-z]+:/i.test(url)) url = `https://${url}`;
  if (!isSafeUrl(url)) return;
  tiles[i] = { title: $('input[name=title]', li).value.trim() || hostLabel(url), url };
  setTiles(tiles);
});
tileEd.addEventListener('click', (e) => {
  const rm = e.target.closest('[data-remove]');
  const mv = e.target.closest('[data-move]');
  const tiles = config.newTab.tiles.slice();
  if (rm) {
    tiles.splice(+rm.dataset.remove, 1);
    setTiles(tiles);
  } else if (mv) {
    const i = +mv.closest('li').dataset.id;
    const j = i + +mv.dataset.move;
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    setTiles(tiles);
  }
});
makeSortable(tileEd, '.tile-item', (from, to, after) => {
  const tiles = config.newTab.tiles.slice();
  const [item] = tiles.splice(+from, 1);
  let idx = +to > +from ? +to - 1 : +to;
  if (after) idx += 1;
  tiles.splice(idx, 0, item);
  setTiles(tiles);
});
$('#addTile').addEventListener('click', () => {
  setTiles([...config.newTab.tiles, { title: 'AHbsolute', url: 'https://example.com/' }]);
  requestAnimationFrame(() => $('#tileEditor li:last-child input[name=url]')?.select());
});
$('#resetTiles').addEventListener('click', () => setTiles(DEFAULT_TILES.map((x) => ({ ...x }))));

// ------------------------------------------------------------------ privacy
$('#clearData').addEventListener('click', async () => {
  await ahb.clearBrowsingData();
  toast(t('privacy.cleared'));
});

// ------------------------------------------------------------------ advanced
$('#applyJson').addEventListener('click', () => {
  const res = importConfig($('#jsonEditor').value);
  const err = $('#jsonError');
  if (!res.ok) {
    err.hidden = false;
    err.textContent = `${t('advanced.invalid')}${res.message ? `: ${res.message}` : ''}`;
    return;
  }
  err.hidden = true;
  $('#jsonEditor').blur();
  config = res.config;
  commit({}, { immediate: true });
  toast(t('advanced.applied'));
});
$('#exportJson').addEventListener('click', () => {
  const date = new Date().toISOString().slice(0, 10);
  ahb.saveTextFile(`ahbsolute-interface-${date}.json`, exportConfig(config));
});
$('#importJson').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const res = importConfig(await file.text());
  e.target.value = '';
  if (!res.ok) return toast(t('advanced.invalid'));
  config = res.config;
  commit({}, { immediate: true });
  toast(t('advanced.imported'));
});
$('#resetAll').addEventListener('click', () => {
  if (!confirm(t('advanced.confirmReset'))) return;
  config = defaultConfig();
  commit({}, { immediate: true });
});
$('#applyCss').addEventListener('click', () => {
  commit({ advanced: { customCss: $('#cssEditor').value } }, { immediate: true });
  toast(t('advanced.applied'));
});

// ------------------------------------------------------------------ nav & about
function buildNav() {
  $$('#nav a').forEach((a) => {
    a.innerHTML = `${icon(a.dataset.icon)}<span data-i18n="${a.dataset.i18nKey}">${escapeHtml(t(a.dataset.i18nKey))}</span>`;
  });
  const links = new Map($$('#nav a').map((a) => [a.getAttribute('href').slice(1), a]));
  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        links.forEach((a) => a.classList.remove('active'));
        links.get(en.target.id)?.classList.add('active');
      }
    },
    { rootMargin: '-20% 0px -70% 0px' },
  );
  $$('.st-section').forEach((s) => io.observe(s));
}

async function loadAbout() {
  try {
    const info = await ahb.getAppInfo();
    $('#aboutVersion').textContent = info.version;
    $('#aboutEngine').textContent = info.engine;
    $('#aboutPlatform').textContent = info.platform;
  } catch {
    /* ignore */
  }
}

// Hide controls that make no sense on this platform.
$$('[data-platforms]').forEach((el) => {
  el.hidden = !el.dataset.platforms.split(' ').includes(ahb.platform);
});
if (ahb.platform === 'windows') $('[data-path="layout.addressBarPosition"]')?.closest('.row')?.remove();
$('#accountIcon').innerHTML = icon('user');

buildNav();
bindControls();
config = await bootPage((c) => {
  // External change (other window, JSON import elsewhere): adopt and re-sync.
  config = normalizeConfig(c);
  sync();
});
loadAbout();
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
