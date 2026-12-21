import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultConfig,
  normalizeConfig,
  patchConfig,
  importConfig,
  exportConfig,
  toolbarFor,
  validTemplate,
  TOOLBAR_ITEMS,
} from '../ui/config.js';

test('defaults are the Cosmos + Liquid Glass theme, Russian, glass on', () => {
  const c = defaultConfig();
  assert.equal(c.theme.id, 'cosmos-glass');
  assert.equal(c.language, 'ru');
  assert.equal(c.glass.enabled, true);
  assert.deepEqual(normalizeConfig(c), c, 'defaults must survive normalization unchanged');
});

test('garbage input falls back to defaults', () => {
  for (const bad of [null, undefined, 42, 'str', [], { theme: 'x' }]) {
    assert.deepEqual(normalizeConfig(bad), defaultConfig());
  }
});

test('values are clamped and coerced', () => {
  const c = normalizeConfig({
    glass: { blur: 500, transparency: -3, specular: '0.5', tint: 'red', enabled: 'yes' },
    layout: { cornerRadius: 99, uiScale: 0.1, fontSize: '16', tabBarPosition: 'left' },
    theme: { id: 'nope', accent: '#ABC', background: { type: 'image', imageUrl: 'javascript:alert(1)' } },
    language: 'de',
  });
  assert.equal(c.glass.blur, 64);
  assert.equal(c.glass.transparency, 0);
  assert.equal(c.glass.specular, 0.5);
  assert.equal(c.glass.tint, defaultConfig().glass.tint);
  assert.equal(c.glass.enabled, true);
  assert.equal(c.layout.cornerRadius, 28);
  assert.equal(c.layout.uiScale, 0.8);
  assert.equal(c.layout.fontSize, 16);
  assert.equal(c.layout.tabBarPosition, 'top');
  assert.equal(c.theme.id, 'cosmos-glass');
  assert.equal(c.theme.accent, '#abc');
  assert.equal(c.theme.background.imageUrl, '', 'non-http image URLs are rejected');
  assert.equal(c.language, 'ru');
});

test('unknown keys are dropped and prototype pollution is ignored', () => {
  const c = patchConfig(defaultConfig(), JSON.parse('{"__proto__": {"polluted": true}, "evil": 1, "glass": {"blur": 10}}'));
  assert.equal(c.evil, undefined);
  assert.equal({}.polluted, undefined);
  assert.equal(c.glass.blur, 10);
});

test('patchConfig deep-merges partial updates', () => {
  const c = patchConfig(defaultConfig(), { glass: { blur: 40 }, layout: { compact: true } });
  assert.equal(c.glass.blur, 40);
  assert.equal(c.glass.enabled, true, 'siblings are kept');
  assert.equal(c.layout.compact, true);
  assert.equal(c.layout.toolbar.length, TOOLBAR_ITEMS.length);
});

test('toolbar: order kept, duplicates/unknown removed, missing items appended, fixed items forced visible', () => {
  const c = normalizeConfig({
    layout: {
      toolbar: [
        { id: 'menu', visible: false },
        { id: 'omnibox', visible: false },
        { id: 'back', visible: false },
        { id: 'back', visible: true },
        { id: 'bogus', visible: true },
        'reload',
      ],
    },
  });
  const ids = c.layout.toolbar.map((x) => x.id);
  assert.deepEqual(ids.slice(0, 4), ['menu', 'omnibox', 'back', 'reload']);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, TOOLBAR_ITEMS.length);
  assert.equal(c.layout.toolbar[0].visible, true, 'menu is fixed');
  assert.equal(c.layout.toolbar[1].visible, true, 'omnibox is fixed');
  assert.equal(c.layout.toolbar[2].visible, false);
});

test('toolbarFor filters by platform', () => {
  const c = defaultConfig();
  assert.ok(!toolbarFor(c, 'android').some((i) => i.id === 'downloads'));
  assert.ok(!toolbarFor(c, 'windows').some((i) => i.id === 'tabs'));
  assert.ok(toolbarFor(c, 'windows').some((i) => i.id === 'downloads'));
});

test('tiles: unsafe URLs dropped, titles derived from host', () => {
  const c = normalizeConfig({
    newTab: { tiles: [{ title: '', url: 'https://www.example.com/x' }, { title: 'x', url: 'javascript:alert(1)' }, { url: 'ftp://a' }] },
  });
  assert.deepEqual(c.newTab.tiles, [{ title: 'example.com', url: 'https://www.example.com/x' }]);
});

test('custom search template validation', () => {
  assert.ok(validTemplate('https://s.example/?q=%s'));
  assert.ok(!validTemplate('https://s.example/?q='));
  assert.ok(!validTemplate('javascript:%s'));
  const c = normalizeConfig({ search: { engine: 'custom', customTemplate: 'nope' } });
  assert.equal(c.search.customTemplate, '');
});

test('removed search engine falls back to the default', () => {
  const c = normalizeConfig({ search: { engine: 'yandex' } });
  assert.equal(c.search.engine, defaultConfig().search.engine);
});

test('export → import round-trip', () => {
  const c = patchConfig(defaultConfig(), { theme: { id: 'liquid-light' }, glass: { blur: 12 } });
  const res = importConfig(exportConfig(c));
  assert.ok(res.ok);
  assert.deepEqual(res.config, c);
});

test('import rejects invalid JSON and unrelated objects', () => {
  assert.equal(importConfig('{oops').ok, false);
  assert.equal(importConfig('[1,2]').ok, false);
  assert.equal(importConfig('{"foo": 1}').ok, false);
  assert.ok(importConfig('{"glass": {"blur": 3}}').ok);
});
