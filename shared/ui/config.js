// AHbsolute Browser — shared configuration schema.
//
// One JSON document describes the whole user-facing configuration (theme, Liquid
// Glass, layout, search, new-tab tiles, language, privacy). The same schema is
// used on Windows (Electron) and Android; native code stores the JSON verbatim
// and every consumer runs it through `normalizeConfig()` so that missing or
// invalid values fall back to defaults.
//
// This module is pure (no DOM access) so it can be unit-tested with node:test.

export const CONFIG_VERSION = 1;

/** Ids of built-in themes. The first one is the main theme. */
export const THEMES = [
  { id: 'cosmos-glass', nameKey: 'theme.cosmosGlass', dark: true },
  { id: 'liquid-light', nameKey: 'theme.liquidLight', dark: false },
  { id: 'dark', nameKey: 'theme.dark', dark: true },
  { id: 'light', nameKey: 'theme.light', dark: false },
];

/**
 * Toolbar items that can be shown/hidden and reordered by the user.
 * `fixed` items cannot be hidden (the omnibox must always exist).
 * `platforms` limits an item to some platforms.
 */
export const TOOLBAR_ITEMS = [
  { id: 'back', icon: 'back', labelKey: 'tb.back' },
  { id: 'forward', icon: 'forward', labelKey: 'tb.forward' },
  { id: 'reload', icon: 'reload', labelKey: 'tb.reload' },
  { id: 'home', icon: 'home', labelKey: 'tb.home' },
  { id: 'omnibox', icon: 'search', labelKey: 'tb.omnibox', fixed: true },
  { id: 'bookmarks', icon: 'star', labelKey: 'tb.bookmarks' },
  { id: 'history', icon: 'history', labelKey: 'tb.history' },
  { id: 'downloads', icon: 'download', labelKey: 'tb.downloads', platforms: ['windows', 'web'] },
  { id: 'newTab', icon: 'plus', labelKey: 'tb.newTab' },
  { id: 'private', icon: 'mask', labelKey: 'tb.private' },
  { id: 'tabs', icon: 'tabs', labelKey: 'tb.tabs', platforms: ['android', 'web'] },
  { id: 'settings', icon: 'settings', labelKey: 'tb.settings' },
  { id: 'menu', icon: 'menu', labelKey: 'tb.menu', fixed: true },
];

export const DEFAULT_TILES = [
  { title: 'YouTube', url: 'https://www.youtube.com/' },
  { title: 'Wikipedia', url: 'https://ru.wikipedia.org/' },
  { title: 'GitHub', url: 'https://github.com/' },
  { title: 'Яндекс', url: 'https://ya.ru/' },
  { title: 'Google', url: 'https://www.google.com/' },
  { title: 'Reddit', url: 'https://www.reddit.com/' },
  { title: 'VK', url: 'https://vk.com/' },
  { title: 'Telegram', url: 'https://web.telegram.org/' },
];

const DEFAULT_TOOLBAR = [
  ['back', true], ['forward', true], ['reload', true], ['home', false],
  ['omnibox', true], ['bookmarks', true], ['history', false], ['downloads', true],
  ['newTab', false], ['private', false], ['tabs', true], ['settings', false], ['menu', true],
].map(([id, visible]) => ({ id, visible }));

/** Returns a fresh copy of the default configuration. */
export function defaultConfig() {
  return {
    version: CONFIG_VERSION,
    language: 'ru',
    theme: {
      id: 'cosmos-glass',
      accent: '#7b5cff',
      background: { type: 'theme', color: '#070816', imageUrl: '' }, // theme | cosmos | solid | image
    },
    glass: {
      enabled: true,
      blur: 24, // px, backdrop blur radius
      transparency: 0.62, // 0 = opaque panels, 1 = fully clear
      tint: '#7b5cff', // colour mixed into glass panels
      tintStrength: 0.14, // 0..0.6
      specular: 0.7, // 0..1 strength of the light rim / sheen
      saturation: 1.6, // backdrop saturation multiplier
    },
    layout: {
      tabBarPosition: 'top', // 'top' | 'bottom'
      addressBarPosition: 'top', // Android: 'top' | 'bottom'
      compact: false,
      cornerRadius: 14, // px
      uiScale: 1, // 0.8 .. 1.4
      fontSize: 14, // px
      showBookmarksBar: true,
      animations: true,
      toolbar: DEFAULT_TOOLBAR.map((x) => ({ ...x })),
    },
    search: {
      engine: 'google',
      customTemplate: '',
      suggestions: true,
    },
    newTab: {
      showClock: true,
      showSearch: true,
      showTiles: true,
      showLogo: true,
      tiles: DEFAULT_TILES.map((x) => ({ ...x })),
    },
    privacy: {
      doNotTrack: true,
      blockThirdPartyCookies: false,
      restoreTabs: true,
      clearOnExit: false,
      saveHistory: true,
    },
    homepage: 'ahb://newtab',
    advanced: {
      customCss: '',
    },
  };
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

function num(v, def, min, max) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? clamp(n, min, max) : def;
}
function bool(v, def) {
  return typeof v === 'boolean' ? v : def;
}
function oneOf(v, allowed, def) {
  return allowed.includes(v) ? v : def;
}
function color(v, def) {
  return typeof v === 'string' && HEX_COLOR.test(v.trim()) ? v.trim().toLowerCase() : def;
}
function str(v, def, maxLen = 2048) {
  return typeof v === 'string' ? v.slice(0, maxLen) : def;
}

/** Only http(s) URLs (and internal ahb:// pages) are accepted for tiles/homepage. */
export function isSafeUrl(url) {
  if (typeof url !== 'string') return false;
  try {
    const u = new URL(url);
    return ['http:', 'https:', 'ahb:'].includes(u.protocol);
  } catch {
    return false;
  }
}

function normalizeToolbar(list, defaults) {
  const known = new Map(TOOLBAR_ITEMS.map((i) => [i.id, i]));
  const out = [];
  const seen = new Set();
  if (Array.isArray(list)) {
    for (const entry of list) {
      const id = isObj(entry) ? entry.id : entry;
      if (!known.has(id) || seen.has(id)) continue;
      seen.add(id);
      const fixed = known.get(id).fixed;
      out.push({ id, visible: fixed ? true : bool(isObj(entry) ? entry.visible : true, true) });
    }
  }
  // Append items the user's list doesn't know about yet (e.g. after an update),
  // using their default visibility, so new features never silently disappear.
  for (const d of defaults) {
    if (!seen.has(d.id)) out.push({ ...d });
  }
  return out;
}

function normalizeTiles(list, def) {
  if (!Array.isArray(list)) return def;
  return list
    .filter((t) => isObj(t) && isSafeUrl(t.url))
    .slice(0, 24)
    .map((t) => ({ title: str(t.title, '', 60).trim() || hostLabel(t.url), url: t.url }));
}

export function hostLabel(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * Deep-merges `input` over defaults, dropping unknown keys and coercing/clamping
 * every value. Never throws: garbage in → defaults out.
 * @param {unknown} input
 * @returns {ReturnType<typeof defaultConfig>}
 */
export function normalizeConfig(input) {
  const d = defaultConfig();
  const c = isObj(input) ? input : {};
  const theme = isObj(c.theme) ? c.theme : {};
  const bg = isObj(theme.background) ? theme.background : {};
  const glass = isObj(c.glass) ? c.glass : {};
  const layout = isObj(c.layout) ? c.layout : {};
  const search = isObj(c.search) ? c.search : {};
  const newTab = isObj(c.newTab) ? c.newTab : {};
  const privacy = isObj(c.privacy) ? c.privacy : {};
  const advanced = isObj(c.advanced) ? c.advanced : {};

  const imageUrl = str(bg.imageUrl, '', 4096).trim();
  return {
    version: CONFIG_VERSION,
    language: oneOf(c.language, ['ru', 'en'], d.language),
    theme: {
      id: oneOf(theme.id, THEMES.map((t) => t.id), d.theme.id),
      accent: color(theme.accent, d.theme.accent),
      background: {
        type: oneOf(bg.type, ['theme', 'cosmos', 'solid', 'image'], d.theme.background.type),
        color: color(bg.color, d.theme.background.color),
        imageUrl: /^(https?:|data:image\/)/i.test(imageUrl) ? imageUrl : '',
      },
    },
    glass: {
      enabled: bool(glass.enabled, d.glass.enabled),
      blur: Math.round(num(glass.blur, d.glass.blur, 0, 64)),
      transparency: num(glass.transparency, d.glass.transparency, 0, 1),
      tint: color(glass.tint, d.glass.tint),
      tintStrength: num(glass.tintStrength, d.glass.tintStrength, 0, 0.6),
      specular: num(glass.specular, d.glass.specular, 0, 1),
      saturation: num(glass.saturation, d.glass.saturation, 1, 2.5),
    },
    layout: {
      tabBarPosition: oneOf(layout.tabBarPosition, ['top', 'bottom'], d.layout.tabBarPosition),
      addressBarPosition: oneOf(layout.addressBarPosition, ['top', 'bottom'], d.layout.addressBarPosition),
      compact: bool(layout.compact, d.layout.compact),
      cornerRadius: Math.round(num(layout.cornerRadius, d.layout.cornerRadius, 0, 28)),
      uiScale: num(layout.uiScale, d.layout.uiScale, 0.8, 1.4),
      fontSize: Math.round(num(layout.fontSize, d.layout.fontSize, 11, 20)),
      showBookmarksBar: bool(layout.showBookmarksBar, d.layout.showBookmarksBar),
      animations: bool(layout.animations, d.layout.animations),
      toolbar: normalizeToolbar(layout.toolbar, d.layout.toolbar),
    },
    search: {
      engine: oneOf(search.engine, ['google', 'yandex', 'bing', 'duckduckgo', 'custom'], d.search.engine),
      customTemplate: validTemplate(search.customTemplate) ? search.customTemplate.trim() : '',
      suggestions: bool(search.suggestions, d.search.suggestions),
    },
    newTab: {
      showClock: bool(newTab.showClock, d.newTab.showClock),
      showSearch: bool(newTab.showSearch, d.newTab.showSearch),
      showTiles: bool(newTab.showTiles, d.newTab.showTiles),
      showLogo: bool(newTab.showLogo, d.newTab.showLogo),
      tiles: normalizeTiles(newTab.tiles, d.newTab.tiles),
    },
    privacy: {
      doNotTrack: bool(privacy.doNotTrack, d.privacy.doNotTrack),
      blockThirdPartyCookies: bool(privacy.blockThirdPartyCookies, d.privacy.blockThirdPartyCookies),
      restoreTabs: bool(privacy.restoreTabs, d.privacy.restoreTabs),
      clearOnExit: bool(privacy.clearOnExit, d.privacy.clearOnExit),
      saveHistory: bool(privacy.saveHistory, d.privacy.saveHistory),
    },
    homepage: isSafeUrl(c.homepage) ? c.homepage : d.homepage,
    advanced: {
      customCss: str(advanced.customCss, '', 64 * 1024),
    },
  };
}

/** A custom search template must be an http(s) URL containing `%s`. */
export function validTemplate(t) {
  return typeof t === 'string' && t.includes('%s') && /^https?:\/\//i.test(t.trim());
}

/**
 * Applies a partial patch (e.g. `{ glass: { blur: 30 } }`) over a config and
 * re-normalizes the result.
 */
export function patchConfig(config, patch) {
  return normalizeConfig(deepMerge(config, patch));
}

export function deepMerge(base, patch) {
  if (!isObj(patch)) return patch === undefined ? base : patch;
  const out = isObj(base) ? { ...base } : {};
  for (const [k, v] of Object.entries(patch)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k], v) : v;
  }
  return out;
}

/**
 * Parses an exported config file. Returns `{ ok, config, error }`.
 * Accepts either the bare config or `{ "ahbsolute": 1, "config": {...} }`.
 */
export function importConfig(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: 'json', message: String(e.message || e) };
  }
  if (!isObj(parsed)) return { ok: false, error: 'shape' };
  const body = isObj(parsed.config) && parsed.ahbsolute ? parsed.config : parsed;
  // Must look at least a little like our config.
  const keys = ['theme', 'glass', 'layout', 'search', 'newTab', 'privacy', 'language'];
  if (!keys.some((k) => k in body)) return { ok: false, error: 'shape' };
  return { ok: true, config: normalizeConfig(body) };
}

export function exportConfig(config) {
  return JSON.stringify(
    { ahbsolute: CONFIG_VERSION, exportedAt: new Date().toISOString(), config: normalizeConfig(config) },
    null,
    2,
  );
}

/** Toolbar items available on a platform, in the user's order. */
export function toolbarFor(config, platform) {
  const meta = new Map(TOOLBAR_ITEMS.map((i) => [i.id, i]));
  return config.layout.toolbar
    .map((e) => ({ ...meta.get(e.id), visible: e.visible }))
    .filter((i) => i.id && (!i.platforms || i.platforms.includes(platform)));
}
