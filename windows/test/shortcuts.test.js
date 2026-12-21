'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { matchShortcut } = require('../src/main/shortcuts');

const k = (key, mods = {}, code) => ({ type: 'keyDown', key, code, control: false, shift: false, alt: false, meta: false, ...mods });
const a = (input) => matchShortcut(input)?.action ?? null;

test('required shortcuts', () => {
  assert.equal(a(k('t', { control: true }, 'KeyT')), 'newTab');
  assert.equal(a(k('w', { control: true }, 'KeyW')), 'closeTab');
  assert.equal(a(k('l', { control: true }, 'KeyL')), 'focusOmnibox');
  assert.equal(a(k('Tab', { control: true }, 'Tab')), 'nextTab');
  assert.equal(a(k('Tab', { control: true, shift: true }, 'Tab')), 'prevTab');
  assert.equal(a(k('T', { control: true, shift: true }, 'KeyT')), 'reopenClosedTab');
  assert.equal(a(k('f', { control: true }, 'KeyF')), 'find');
  assert.equal(a(k('=', { control: true }, 'Equal')), 'zoomIn');
  assert.equal(a(k('+', { control: true, shift: true }, 'Equal')), 'zoomIn');
  assert.equal(a(k('-', { control: true }, 'Minus')), 'zoomOut');
  assert.equal(a(k('0', { control: true }, 'Digit0')), 'zoomReset');
  assert.equal(a(k('F5', {}, 'F5')), 'reload');
  assert.equal(a(k('ArrowLeft', { alt: true }, 'ArrowLeft')), 'back');
  assert.equal(a(k('ArrowRight', { alt: true }, 'ArrowRight')), 'forward');
  assert.equal(a(k('d', { control: true }, 'KeyD')), 'toggleBookmark');
  assert.equal(a(k('h', { control: true }, 'KeyH')), 'openHistory');
  assert.equal(a(k('N', { control: true, shift: true }, 'KeyN')), 'newPrivateTab');
});

test('Russian keyboard layout uses physical keys', () => {
  assert.equal(a(k('е', { control: true }, 'KeyT')), 'newTab');
  assert.equal(a(k('ц', { control: true }, 'KeyW')), 'closeTab');
});

test('tab selection by number', () => {
  assert.deepEqual(matchShortcut(k('1', { control: true }, 'Digit1')), { action: 'selectTab', arg: 0 });
  assert.deepEqual(matchShortcut(k('9', { control: true }, 'Digit9')), { action: 'selectTab', arg: -1 });
});

test('plain typing and keyUp are ignored', () => {
  assert.equal(a(k('t', {}, 'KeyT')), null);
  assert.equal(a({ ...k('t', { control: true }, 'KeyT'), type: 'keyUp' }), null);
  assert.equal(a(k('c', { control: true }, 'KeyC')), null, 'Ctrl+C must reach the page');
});
