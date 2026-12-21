// Helpers shared by history.js and bookmarks.js.
import { escapeHtml, faviconUrl, wireFavicons } from './page.js';
import { icon } from './icons.js';
import { hostLabel } from './config.js';

export function itemHtml({ id, url, title, time, actions }) {
  const fav = faviconUrl(url);
  const letter = escapeHtml((title || hostLabel(url) || '?').trim().charAt(0).toUpperCase());
  return `<a class="lp-item" href="${escapeHtml(url)}" data-url="${escapeHtml(url)}" data-id="${escapeHtml(id)}">
    <span class="lp-item__fav"><span class="letter">${letter}</span>${fav ? `<img src="${escapeHtml(fav)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : ''}</span>
    <span class="lp-item__text"><span class="lp-item__title">${escapeHtml(title || url)}</span><span class="lp-item__url">${escapeHtml(url)}</span></span>
    ${time ? `<span class="lp-item__time">${escapeHtml(time)}</span>` : ''}
    ${actions
      .map((a) => `<button class="icon-btn" type="button" data-action="${a.action}" title="${escapeHtml(a.label)}" aria-label="${escapeHtml(a.label)}">${icon(a.icon)}</button>`)
      .join('')}
  </a>`;
}

export function initListChrome() {
  document.getElementById('searchIcon').innerHTML = icon('search');
  const ti = document.getElementById('titleIcon');
  ti.innerHTML = icon(ti.dataset.icon);
  wireFavicons(document.getElementById('list'));
}
