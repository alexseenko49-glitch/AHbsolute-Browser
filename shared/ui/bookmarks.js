// Bookmarks page: list, search, rename/edit, delete, add.
import { bootPage, ahb, escapeHtml, askFields } from './page.js';
import { t } from './i18n.js';
import { itemHtml, initListChrome } from './list-common.js';
import { isSafeUrl, hostLabel } from './config.js';

const list = document.getElementById('list');
const q = document.getElementById('q');

async function render() {
  const query = q.value.trim().toLowerCase();
  const all = await ahb.getBookmarks();
  const items = all.filter((b) => !query || b.title.toLowerCase().includes(query) || b.url.toLowerCase().includes(query));
  if (!items.length) {
    list.innerHTML = `<div class="lp-empty glass">${escapeHtml(t('common.empty'))}</div>`;
    return;
  }
  list.innerHTML = `<section class="lp-group glass">${items
    .map((b) =>
      itemHtml({
        ...b,
        actions: [
          { action: 'edit', icon: 'edit', label: t('common.edit') },
          { action: 'delete', icon: 'trash', label: t('common.delete') },
        ],
      }),
    )
    .join('')}</section>`;
}

function cleanUrl(raw) {
  let url = String(raw || '').trim();
  if (!url) return null;
  if (!/^[a-z]+:/i.test(url)) url = `https://${url}`;
  return isSafeUrl(url) ? url : null;
}

async function editDialog(title, bm = {}) {
  const res = await askFields({
    title,
    fields: [
      { name: 'title', label: t('common.title'), value: bm.title || '' },
      { name: 'url', label: t('common.url'), value: bm.url || 'https://' },
    ],
  });
  if (!res) return null;
  const url = cleanUrl(res.url);
  if (!url) return null;
  return { url, title: res.title.trim() || hostLabel(url) };
}

list.addEventListener('click', async (e) => {
  const item = e.target.closest('.lp-item');
  if (!item) return;
  e.preventDefault();
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'delete') {
    await ahb.removeBookmark(item.dataset.id);
    return render();
  }
  if (action === 'edit') {
    const res = await editDialog(t('common.edit'), { title: item.querySelector('.lp-item__title').textContent, url: item.dataset.url });
    if (res) await ahb.updateBookmark(item.dataset.id, res);
    return render();
  }
  if (e.ctrlKey || e.metaKey) ahb.openTab(item.dataset.url);
  else ahb.navigate(item.dataset.url);
});
document.getElementById('add').addEventListener('click', async () => {
  const res = await editDialog(t('bookmarks.add'));
  if (res) await ahb.addBookmark(res);
  render();
});
q.addEventListener('input', render);

initListChrome();
await bootPage(() => render());
ahb.on('bookmarks', render);
