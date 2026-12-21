// AHbsolute Browser — common bootstrap for internal pages.
import ahb from './bridge.js';
import { applyConfig, ensureBackdrop } from './theme.js';
import { applyI18n, setLanguage, t } from './i18n.js';

/**
 * Loads config, applies theme + language, and keeps the page in sync with
 * config changes made elsewhere (settings page, other windows).
 * @param {(config) => void} [onChange] called initially and on every change
 */
export async function bootPage(onChange) {
  ensureBackdrop();
  const apply = (config) => {
    setLanguage(config.language);
    applyConfig(config);
    applyI18n(document);
    document.documentElement.dataset.platform = ahb.platform;
    if (ahb.isPrivate) document.documentElement.dataset.private = 'on';
    onChange?.(config);
  };
  const config = await ahb.getConfig();
  apply(config);
  ahb.onConfigChanged(apply);
  // Reveal after first paint with the right theme (avoids a theme flash).
  requestAnimationFrame(() => document.body.classList.add('ready'));
  return config;
}

let toastTimer;
export function toast(message) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast glass glass--float';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

export const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Favicon via the site's own /favicon.ico (no third-party favicon service). */
export function faviconUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return `${u.origin}/favicon.ico`;
  } catch {
    return '';
  }
}

export { ahb };

/**
 * Small glass form dialog (Electron has no window.prompt).
 * @param {{title: string, fields: {name: string, label: string, value?: string, type?: string}[]}} opts
 * @returns {Promise<Record<string,string>|null>}
 */
export function askFields({ title, fields }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'glass glass--float ahb-ask';
    dlg.innerHTML = `<form method="dialog" style="display:grid;gap:.9rem">
      <h2 style="margin:0;font-size:1.15rem;font-weight:600">${escapeHtml(title)}</h2>
      ${fields
        .map(
          (f) => `<label style="display:grid;gap:.35rem;color:var(--text-dim);font-size:.85rem">${escapeHtml(f.label)}
          <input class="field" name="${escapeHtml(f.name)}" type="${f.type || 'text'}" value="${escapeHtml(f.value || '')}" /></label>`,
        )
        .join('')}
      <div style="display:flex;gap:.5rem;justify-content:flex-end">
        <button class="btn" value="cancel" formnovalidate>${escapeHtml(t('common.cancel'))}</button>
        <button class="btn btn--primary" value="ok">${escapeHtml(t('common.save'))}</button>
      </div></form>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('close', () => {
      const ok = dlg.returnValue === 'ok';
      const data = Object.fromEntries(new FormData(dlg.querySelector('form')));
      dlg.remove();
      resolve(ok ? data : null);
    });
    dlg.showModal();
  });
}

/** Removes favicons that fail to load and hides the letter fallback for those that do. */
export function wireFavicons(container) {
  container.addEventListener('error', (e) => e.target.tagName === 'IMG' && e.target.remove(), true);
  container.addEventListener(
    'load',
    (e) => {
      if (e.target.tagName === 'IMG') e.target.parentElement?.querySelector('.letter')?.remove();
    },
    true,
  );
}
