// History page: grouped by day, searchable, per-entry delete and "clear all".
import { bootPage, ahb, escapeHtml } from './page.js';
import { t, getLanguage } from './i18n.js';
import { itemHtml, initListChrome } from './list-common.js';

const list = document.getElementById('list');
const q = document.getElementById('q');

function dayLabel(ts) {
  const d = new Date(ts);
  const today = new Date();
  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOf(today) - startOf(d)) / 86400000);
  if (diff === 0) return t('history.today');
  if (diff === 1) return t('history.yesterday');
  return d.toLocaleDateString(getLanguage() === 'ru' ? 'ru-RU' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

async function render() {
  const entries = await ahb.getHistory({ query: q.value.trim(), limit: 1000 });
  if (!entries.length) {
    list.innerHTML = `<div class="lp-empty glass">${escapeHtml(t('common.empty'))}</div>`;
    return;
  }
  const groups = new Map();
  for (const e of entries) {
    const label = dayLabel(e.time);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(e);
  }
  const locale = getLanguage() === 'ru' ? 'ru-RU' : 'en-GB';
  list.innerHTML = [...groups]
    .map(
      ([label, items]) => `<section class="lp-group glass"><h2>${escapeHtml(label)}</h2>${items
        .map((e) =>
          itemHtml({
            ...e,
            time: new Date(e.time).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
            actions: [{ action: 'delete', icon: 'close', label: t('common.delete') }],
          }),
        )
        .join('')}</section>`,
    )
    .join('');
}

list.addEventListener('click', async (e) => {
  const item = e.target.closest('.lp-item');
  if (!item) return;
  e.preventDefault();
  if (e.target.closest('[data-action=delete]')) {
    await ahb.deleteHistory(item.dataset.id);
    return render();
  }
  if (e.ctrlKey || e.metaKey) ahb.openTab(item.dataset.url);
  else ahb.navigate(item.dataset.url);
});
document.getElementById('clear').addEventListener('click', async () => {
  if (!confirm(t('history.confirmClear'))) return;
  await ahb.clearHistory();
  render();
});
let timer;
q.addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(render, 150);
});

initListChrome();
await bootPage(() => render());
ahb.on('history', render);
