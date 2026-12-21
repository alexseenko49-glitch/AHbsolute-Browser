'use strict';
// Keyboard shortcuts. Pure function (no Electron imports) so it can be unit
// tested. It receives Electron's `before-input-event` Input object and returns
// an action descriptor, or null when the key should reach the page.

/**
 * @param {{type: string, key: string, code?: string, control: boolean, meta?: boolean, shift: boolean, alt: boolean}} input
 * @returns {{action: string, arg?: any} | null}
 */
function matchShortcut(input) {
  if (input.type !== 'keyDown') return null;
  const ctrl = input.control || input.meta;
  const { shift, alt } = input;
  const key = input.key.length === 1 ? input.key.toLowerCase() : input.key;
  const code = input.code || '';
  // Use the physical key for letters so shortcuts work on Russian layouts too.
  const letter = /^Key[A-Z]$/.test(code) ? code.slice(3).toLowerCase() : key;
  const digit = /^Digit[0-9]$/.test(code) ? code.slice(5) : /^[0-9]$/.test(key) ? key : null;

  if (ctrl && !alt) {
    if (shift) {
      switch (letter) {
        case 't': return { action: 'reopenClosedTab' };
        case 'n': return { action: 'newPrivateTab' };
        case 'b': return { action: 'toggleBookmarksBar' };
        case 'i': return { action: 'devtools' };
        case 'r': return { action: 'hardReload' };
        case 'delete': return null;
      }
      if (key === 'Tab') return { action: 'prevTab' };
      if (key === 'Delete') return { action: 'openSettings', arg: 'privacy' };
    } else {
      switch (letter) {
        case 't': return { action: 'newTab' };
        case 'n': return { action: 'newTab' };
        case 'w': return { action: 'closeTab' };
        case 'l': return { action: 'focusOmnibox' };
        case 'k': return { action: 'focusOmnibox', arg: 'search' };
        case 'e': return { action: 'focusOmnibox', arg: 'search' };
        case 'f': return { action: 'find' };
        case 'g': return { action: 'findNext' };
        case 'd': return { action: 'toggleBookmark' };
        case 'h': return { action: 'openHistory' };
        case 'j': return { action: 'openDownloads' };
        case 'r': return { action: 'reload' };
        case 'p': return { action: 'print' };
        case 'u': return { action: 'viewSource' };
      }
      if (key === 'Tab') return { action: 'nextTab' };
      if (key === 'PageDown') return { action: 'nextTab' };
      if (key === 'PageUp') return { action: 'prevTab' };
      if (key === ',') return { action: 'openSettings' };
      if (key === 'F5') return { action: 'hardReload' };
    }
    // Zoom: Ctrl + '=' / '+' / '-' / '0' (main row and numpad)
    if (key === '+' || key === '=' || code === 'Equal' || code === 'NumpadAdd') return { action: 'zoomIn' };
    if (key === '-' || code === 'Minus' || code === 'NumpadSubtract') return { action: 'zoomOut' };
    if (!shift && (code === 'Digit0' || code === 'Numpad0' || key === '0')) return { action: 'zoomReset' };
    if (!shift && digit && digit !== '0') return { action: 'selectTab', arg: digit === '9' ? -1 : Number(digit) - 1 };
    return null;
  }
  if (alt && !ctrl && !shift) {
    if (key === 'ArrowLeft') return { action: 'back' };
    if (key === 'ArrowRight') return { action: 'forward' };
    if (key === 'Home') return { action: 'home' };
    if (letter === 'd') return { action: 'focusOmnibox' };
    if (letter === 'f' || letter === 'e') return { action: 'openMenu' };
    return null;
  }
  if (!ctrl && !alt) {
    if (key === 'F5') return { action: shift ? 'hardReload' : 'reload' };
    if (key === 'F6') return { action: 'focusOmnibox' };
    if (key === 'F11') return { action: 'fullscreen' };
    if (key === 'F12') return { action: 'devtools' };
    if (key === 'F3') return { action: shift ? 'findPrev' : 'findNext' };
    if (key === 'BrowserBack') return { action: 'back' };
    if (key === 'BrowserForward') return { action: 'forward' };
    if (key === 'BrowserRefresh') return { action: 'reload' };
    if (key === 'BrowserHome') return { action: 'home' };
  }
  return null;
}

module.exports = { matchShortcut };
