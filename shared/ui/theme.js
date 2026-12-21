// AHbsolute Browser — applies a (normalized) config to a document:
// theme id, Liquid Glass parameters, layout tokens, background and custom CSS.
// Used by internal pages and by the Electron browser chrome.

import { THEMES } from './config.js';

export function hexToRgb(hex) {
  let h = String(hex || '').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (Number.isNaN(n) || h.length !== 6) return [123, 92, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Maps the user-facing "transparency" (0 = opaque, 1 = clear) to the alpha
 * of the glass surface colour. Never fully clear, so text stays readable.
 */
export function glassAlpha(transparency) {
  return +(0.94 - transparency * 0.82).toFixed(3);
}

export function applyConfig(config, doc = document) {
  const root = doc.documentElement;
  const { theme, glass, layout } = config;
  const meta = THEMES.find((t) => t.id === theme.id) || THEMES[0];

  root.dataset.theme = meta.id;
  root.dataset.scheme = meta.dark ? 'dark' : 'light';
  root.dataset.glass = glass.enabled ? 'on' : 'off';
  root.dataset.bg = theme.background.type;
  root.dataset.compact = layout.compact ? 'on' : 'off';
  root.dataset.motion = layout.animations ? 'on' : 'off';
  root.dataset.tabs = layout.tabBarPosition;
  root.style.colorScheme = meta.dark ? 'dark' : 'light';

  const set = (k, v) => root.style.setProperty(k, String(v));
  set('--accent', theme.accent);
  set('--accent-rgb', hexToRgb(theme.accent).join(' '));
  set('--glass-blur', `${glass.blur}px`);
  set('--glass-alpha', glassAlpha(glass.transparency));
  set('--glass-tint', glass.tint);
  set('--glass-tint-pct', `${Math.round(glass.tintStrength * 100)}%`);
  set('--glass-spec', glass.specular);
  set('--glass-sat', glass.saturation);
  set('--radius', `${layout.cornerRadius}px`);
  set('--font-size', `${layout.fontSize * layout.uiScale}px`);
  set('--ui-scale', layout.uiScale);
  set('--bg-color', theme.background.color);
  set(
    '--bg-custom-image',
    theme.background.type === 'image' && theme.background.imageUrl
      ? `url("${theme.background.imageUrl.replace(/["\\\n]/g, encodeURIComponent)}")`
      : 'none',
  );

  // Theme colour for the platform (Android status bar, PWA-ish metadata).
  let metaTheme = doc.querySelector('meta[name="theme-color"]');
  if (!metaTheme) {
    metaTheme = doc.createElement('meta');
    metaTheme.name = 'theme-color';
    doc.head.appendChild(metaTheme);
  }
  metaTheme.content = meta.dark ? '#070816' : '#f3f4fb';

  let style = doc.getElementById('ahb-custom-css');
  if (config.advanced.customCss) {
    if (!style) {
      style = doc.createElement('style');
      style.id = 'ahb-custom-css';
      doc.head.appendChild(style);
    }
    style.textContent = config.advanced.customCss;
  } else if (style) {
    style.remove();
  }
}

/** Adds the shared animated backdrop layers to <body> if missing. */
export function ensureBackdrop(doc = document) {
  if (doc.querySelector('.ahb-backdrop')) return;
  const bd = doc.createElement('div');
  bd.className = 'ahb-backdrop';
  bd.setAttribute('aria-hidden', 'true');
  bd.innerHTML = '<div class="ahb-backdrop__image"></div><div class="ahb-backdrop__stars"></div><div class="ahb-backdrop__glow"></div>';
  doc.body.prepend(bd);
}
