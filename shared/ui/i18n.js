// AHbsolute Browser — tiny i18n dictionary (Russian default, English available).
// Usage: t('key'), or mark elements with data-i18n / data-i18n-placeholder /
// data-i18n-title / data-i18n-aria and call applyI18n(document).

const ru = {
  'app.name': 'AHbsolute Browser',
  'common.save': 'Сохранить',
  'common.cancel': 'Отмена',
  'common.delete': 'Удалить',
  'common.edit': 'Изменить',
  'common.add': 'Добавить',
  'common.close': 'Закрыть',
  'common.reset': 'Сбросить',
  'common.search': 'Поиск',
  'common.soon': 'Скоро',
  'common.on': 'Вкл',
  'common.off': 'Выкл',
  'common.clearAll': 'Очистить всё',
  'common.empty': 'Здесь пока пусто',
  'common.title': 'Название',
  'common.url': 'Адрес',

  'omnibox.placeholder': 'Поиск или адрес сайта',
  'omnibox.searchWith': 'Искать в {engine}',
  'omnibox.open': 'Открыть',
  'omnibox.history': 'Из истории',
  'omnibox.bookmark': 'Закладка',

  'tb.back': 'Назад',
  'tb.forward': 'Вперёд',
  'tb.reload': 'Обновить',
  'tb.stop': 'Остановить',
  'tb.home': 'Домой',
  'tb.omnibox': 'Адресная строка',
  'tb.bookmarks': 'Закладки',
  'tb.history': 'История',
  'tb.downloads': 'Загрузки',
  'tb.newTab': 'Новая вкладка',
  'tb.private': 'Приватная вкладка',
  'tb.tabs': 'Вкладки',
  'tb.settings': 'Настройки',
  'tb.menu': 'Меню',
  'tb.addBookmark': 'Добавить в закладки',
  'tb.removeBookmark': 'Удалить из закладок',

  'menu.newTab': 'Новая вкладка',
  'menu.newPrivate': 'Новая приватная вкладка',
  'menu.reopen': 'Открыть закрытую вкладку',
  'menu.history': 'История',
  'menu.bookmarks': 'Закладки',
  'menu.downloads': 'Загрузки',
  'menu.find': 'Найти на странице',
  'menu.zoom': 'Масштаб',
  'menu.print': 'Печать',
  'menu.settings': 'Настройки',
  'menu.interface': 'Настроить интерфейс',
  'menu.about': 'О браузере',
  'menu.devtools': 'Инструменты разработчика',
  'menu.fullscreen': 'Полноэкранный режим',
  'menu.exit': 'Выход',

  'tabs.private': 'Приватная',
  'tabs.newTab': 'Новая вкладка',
  'tabs.close': 'Закрыть вкладку',
  'tabs.loading': 'Загрузка…',

  'find.placeholder': 'Найти на странице',
  'find.noResults': 'Нет совпадений',

  'downloads.title': 'Загрузки',
  'downloads.empty': 'Загрузок пока нет',
  'downloads.open': 'Открыть',
  'downloads.showInFolder': 'Показать в папке',
  'downloads.cancel': 'Отменить',
  'downloads.done': 'Готово',
  'downloads.failed': 'Ошибка',
  'downloads.cancelled': 'Отменено',

  'newtab.title': 'Новая вкладка',
  'newtab.search': 'Искать в {engine} или ввести адрес',
  'newtab.addTile': 'Добавить сайт',
  'newtab.editTile': 'Изменить сайт',
  'newtab.customize': 'Настроить',
  'newtab.greeting.morning': 'Доброе утро',
  'newtab.greeting.day': 'Добрый день',
  'newtab.greeting.evening': 'Добрый вечер',
  'newtab.greeting.night': 'Доброй ночи',
  'newtab.private': 'Приватный режим: история, cookies и данные сайтов не сохраняются после закрытия приватных вкладок.',

  'history.title': 'История',
  'history.search': 'Поиск в истории',
  'history.clear': 'Очистить историю',
  'history.confirmClear': 'Удалить всю историю просмотров?',
  'history.today': 'Сегодня',
  'history.yesterday': 'Вчера',

  'bookmarks.title': 'Закладки',
  'bookmarks.search': 'Поиск в закладках',
  'bookmarks.add': 'Добавить закладку',

  'settings.title': 'Настройки',
  'settings.search': 'Поиск настроек',
  'nav.appearance': 'Внешний вид',
  'nav.glass': 'Liquid Glass',
  'nav.layout': 'Элементы интерфейса',
  'nav.search': 'Поиск',
  'nav.newtab': 'Новая вкладка',
  'nav.privacy': 'Конфиденциальность',
  'nav.language': 'Язык',
  'nav.advanced': 'Расширенные',
  'nav.account': 'Аккаунт',
  'nav.about': 'О браузере',

  'appearance.theme': 'Тема',
  'appearance.themeHint': 'Основная тема — AHbsolute Browser Design 1: Космос и Liquid Glass.',
  'appearance.mainTheme': 'Основная тема',
  'appearance.accent': 'Акцентный цвет',
  'appearance.background': 'Фон',
  'appearance.bg.theme': 'Как в теме',
  'appearance.bg.cosmos': 'Космос',
  'appearance.bg.solid': 'Сплошной цвет',
  'appearance.bg.image': 'Своё изображение',
  'appearance.bgColor': 'Цвет фона',
  'appearance.bgImage': 'URL изображения',
  'appearance.animations': 'Анимации',

  'theme.cosmosGlass': 'AHbsolute Browser Design 1 — Космос и Liquid Glass',
  'theme.cosmosGlass.short': 'Космос и Liquid Glass',
  'theme.liquidLight': 'Liquid Glass (светлая)',
  'theme.dark': 'Тёмная',
  'theme.light': 'Светлая',

  'glass.enabled': 'Liquid Glass',
  'glass.enabledHint': 'Полупрозрачные «стеклянные» панели с размытием и бликом.',
  'glass.blur': 'Размытие',
  'glass.transparency': 'Прозрачность',
  'glass.tint': 'Оттенок стекла',
  'glass.tintStrength': 'Сила оттенка',
  'glass.specular': 'Блик (specular)',
  'glass.saturation': 'Насыщенность',
  'glass.preview': 'Предпросмотр',

  'layout.toolbar': 'Панель инструментов',
  'layout.toolbarHint': 'Перетаскивайте элементы, чтобы изменить порядок. Переключатель скрывает или показывает кнопку.',
  'layout.tabBar': 'Положение панели вкладок',
  'layout.addressBar': 'Положение адресной строки (Android)',
  'layout.top': 'Сверху',
  'layout.bottom': 'Снизу',
  'layout.compact': 'Компактный режим',
  'layout.cornerRadius': 'Скругление углов',
  'layout.uiScale': 'Масштаб интерфейса',
  'layout.fontSize': 'Размер шрифта',
  'layout.bookmarksBar': 'Панель закладок',

  'search.engine': 'Поисковая система',
  'search.custom': 'Своя',
  'search.customTemplate': 'Шаблон URL (используйте %s вместо запроса)',
  'search.customInvalid': 'Шаблон должен начинаться с http(s):// и содержать %s',
  'search.suggestions': 'Подсказки при вводе',
  'search.homepage': 'Домашняя страница',

  'newtabSettings.clock': 'Часы',
  'newtabSettings.search': 'Строка поиска',
  'newtabSettings.tiles': 'Быстрый доступ (плитки)',
  'newtabSettings.logo': 'Логотип',
  'newtabSettings.tilesList': 'Сайты быстрого доступа',
  'newtabSettings.resetTiles': 'Вернуть стандартные',

  'privacy.dnt': 'Отправлять «Do Not Track»',
  'privacy.thirdParty': 'Блокировать сторонние cookies',
  'privacy.restoreTabs': 'Восстанавливать вкладки при запуске',
  'privacy.saveHistory': 'Сохранять историю',
  'privacy.clearOnExit': 'Очищать данные при выходе',
  'privacy.clearNow': 'Очистить данные просмотра',
  'privacy.cleared': 'Данные очищены',

  'language.label': 'Язык интерфейса',

  'advanced.json': 'Конфигурация интерфейса (JSON)',
  'advanced.jsonHint': 'Полная конфигурация. Изменения проверяются и применяются по кнопке «Применить».',
  'advanced.apply': 'Применить',
  'advanced.export': 'Экспорт JSON',
  'advanced.import': 'Импорт JSON',
  'advanced.reset': 'Сбросить все настройки',
  'advanced.confirmReset': 'Вернуть все настройки интерфейса по умолчанию?',
  'advanced.css': 'Пользовательский CSS',
  'advanced.cssHint': 'Применяется к интерфейсу браузера и внутренним страницам.',
  'advanced.invalid': 'Некорректный JSON',
  'advanced.applied': 'Конфигурация применена',
  'advanced.imported': 'Конфигурация импортирована',

  'account.title': 'Вход в аккаунт',
  'account.soon': 'Синхронизация и вход в аккаунт появятся в следующих версиях. В версии 1 все данные хранятся только на этом устройстве.',

  'about.version': 'Версия',
  'about.engine': 'Движок',
  'about.platform': 'Платформа',
  'about.tagline': 'Браузер на базе Chromium с темой «Космос и Liquid Glass».',

  'toast.saved': 'Сохранено',
};

const en = {
  'common.save': 'Save',
  'common.cancel': 'Cancel',
  'common.delete': 'Delete',
  'common.edit': 'Edit',
  'common.add': 'Add',
  'common.close': 'Close',
  'common.reset': 'Reset',
  'common.search': 'Search',
  'common.soon': 'Soon',
  'common.on': 'On',
  'common.off': 'Off',
  'common.clearAll': 'Clear all',
  'common.empty': 'Nothing here yet',
  'common.title': 'Title',
  'common.url': 'URL',

  'omnibox.placeholder': 'Search or enter address',
  'omnibox.searchWith': 'Search with {engine}',
  'omnibox.open': 'Open',
  'omnibox.history': 'From history',
  'omnibox.bookmark': 'Bookmark',

  'tb.back': 'Back',
  'tb.forward': 'Forward',
  'tb.reload': 'Reload',
  'tb.stop': 'Stop',
  'tb.home': 'Home',
  'tb.omnibox': 'Address bar',
  'tb.bookmarks': 'Bookmarks',
  'tb.history': 'History',
  'tb.downloads': 'Downloads',
  'tb.newTab': 'New tab',
  'tb.private': 'Private tab',
  'tb.tabs': 'Tabs',
  'tb.settings': 'Settings',
  'tb.menu': 'Menu',
  'tb.addBookmark': 'Bookmark this page',
  'tb.removeBookmark': 'Remove bookmark',

  'menu.newTab': 'New tab',
  'menu.newPrivate': 'New private tab',
  'menu.reopen': 'Reopen closed tab',
  'menu.history': 'History',
  'menu.bookmarks': 'Bookmarks',
  'menu.downloads': 'Downloads',
  'menu.find': 'Find in page',
  'menu.zoom': 'Zoom',
  'menu.print': 'Print',
  'menu.settings': 'Settings',
  'menu.interface': 'Customize interface',
  'menu.about': 'About',
  'menu.devtools': 'Developer tools',
  'menu.fullscreen': 'Full screen',
  'menu.exit': 'Exit',

  'tabs.private': 'Private',
  'tabs.newTab': 'New tab',
  'tabs.close': 'Close tab',
  'tabs.loading': 'Loading…',

  'find.placeholder': 'Find in page',
  'find.noResults': 'No matches',

  'downloads.title': 'Downloads',
  'downloads.empty': 'No downloads yet',
  'downloads.open': 'Open',
  'downloads.showInFolder': 'Show in folder',
  'downloads.cancel': 'Cancel',
  'downloads.done': 'Done',
  'downloads.failed': 'Failed',
  'downloads.cancelled': 'Cancelled',

  'newtab.title': 'New tab',
  'newtab.search': 'Search with {engine} or type a URL',
  'newtab.addTile': 'Add site',
  'newtab.editTile': 'Edit site',
  'newtab.customize': 'Customize',
  'newtab.greeting.morning': 'Good morning',
  'newtab.greeting.day': 'Good afternoon',
  'newtab.greeting.evening': 'Good evening',
  'newtab.greeting.night': 'Good night',
  'newtab.private': 'Private mode: history, cookies and site data are discarded when you close all private tabs.',

  'history.title': 'History',
  'history.search': 'Search history',
  'history.clear': 'Clear history',
  'history.confirmClear': 'Delete your entire browsing history?',
  'history.today': 'Today',
  'history.yesterday': 'Yesterday',

  'bookmarks.title': 'Bookmarks',
  'bookmarks.search': 'Search bookmarks',
  'bookmarks.add': 'Add bookmark',

  'settings.title': 'Settings',
  'settings.search': 'Search settings',
  'nav.appearance': 'Appearance',
  'nav.glass': 'Liquid Glass',
  'nav.layout': 'Interface elements',
  'nav.search': 'Search',
  'nav.newtab': 'New tab page',
  'nav.privacy': 'Privacy',
  'nav.language': 'Language',
  'nav.advanced': 'Advanced',
  'nav.account': 'Account',
  'nav.about': 'About',

  'appearance.theme': 'Theme',
  'appearance.themeHint': 'The main theme is AHbsolute Browser Design 1: Cosmos & Liquid Glass.',
  'appearance.mainTheme': 'Main theme',
  'appearance.accent': 'Accent colour',
  'appearance.background': 'Background',
  'appearance.bg.theme': 'Theme default',
  'appearance.bg.cosmos': 'Cosmos',
  'appearance.bg.solid': 'Solid colour',
  'appearance.bg.image': 'Custom image',
  'appearance.bgColor': 'Background colour',
  'appearance.bgImage': 'Image URL',
  'appearance.animations': 'Animations',

  'theme.cosmosGlass': 'AHbsolute Browser Design 1 — Cosmos & Liquid Glass',
  'theme.cosmosGlass.short': 'Cosmos & Liquid Glass',
  'theme.liquidLight': 'Liquid Glass (light)',
  'theme.dark': 'Dark',
  'theme.light': 'Light',

  'glass.enabled': 'Liquid Glass',
  'glass.enabledHint': 'Translucent frosted panels with blur and a specular rim.',
  'glass.blur': 'Blur',
  'glass.transparency': 'Transparency',
  'glass.tint': 'Glass tint',
  'glass.tintStrength': 'Tint strength',
  'glass.specular': 'Specular highlight',
  'glass.saturation': 'Saturation',
  'glass.preview': 'Preview',

  'layout.toolbar': 'Toolbar',
  'layout.toolbarHint': 'Drag items to reorder them. The switch shows or hides a button.',
  'layout.tabBar': 'Tab bar position',
  'layout.addressBar': 'Address bar position (Android)',
  'layout.top': 'Top',
  'layout.bottom': 'Bottom',
  'layout.compact': 'Compact mode',
  'layout.cornerRadius': 'Corner radius',
  'layout.uiScale': 'Interface scale',
  'layout.fontSize': 'Font size',
  'layout.bookmarksBar': 'Bookmarks bar',

  'search.engine': 'Search engine',
  'search.custom': 'Custom',
  'search.customTemplate': 'URL template (use %s for the query)',
  'search.customInvalid': 'Template must start with http(s):// and contain %s',
  'search.suggestions': 'Suggestions while typing',
  'search.homepage': 'Home page',

  'newtabSettings.clock': 'Clock',
  'newtabSettings.search': 'Search box',
  'newtabSettings.tiles': 'Speed dial tiles',
  'newtabSettings.logo': 'Logo',
  'newtabSettings.tilesList': 'Speed dial sites',
  'newtabSettings.resetTiles': 'Restore defaults',

  'privacy.dnt': 'Send "Do Not Track"',
  'privacy.thirdParty': 'Block third-party cookies',
  'privacy.restoreTabs': 'Restore tabs on startup',
  'privacy.saveHistory': 'Save history',
  'privacy.clearOnExit': 'Clear data on exit',
  'privacy.clearNow': 'Clear browsing data',
  'privacy.cleared': 'Data cleared',

  'language.label': 'Interface language',

  'advanced.json': 'Interface configuration (JSON)',
  'advanced.jsonHint': 'The complete configuration. Changes are validated and applied with “Apply”.',
  'advanced.apply': 'Apply',
  'advanced.export': 'Export JSON',
  'advanced.import': 'Import JSON',
  'advanced.reset': 'Reset all settings',
  'advanced.confirmReset': 'Restore all interface settings to defaults?',
  'advanced.css': 'Custom CSS',
  'advanced.cssHint': 'Applied to the browser interface and internal pages.',
  'advanced.invalid': 'Invalid JSON',
  'advanced.applied': 'Configuration applied',
  'advanced.imported': 'Configuration imported',

  'account.title': 'Account sign-in',
  'account.soon': 'Sync and account sign-in will arrive in a future version. In version 1 all data stays on this device.',

  'about.version': 'Version',
  'about.engine': 'Engine',
  'about.platform': 'Platform',
  'about.tagline': 'A Chromium-based browser with the Cosmos & Liquid Glass theme.',

  'toast.saved': 'Saved',
};

export const DICTIONARIES = { ru, en };
let current = 'ru';

export function setLanguage(lang) {
  current = DICTIONARIES[lang] ? lang : 'ru';
  if (typeof document !== 'undefined') document.documentElement.lang = current;
}
export function getLanguage() {
  return current;
}

/** Translates a key; `{name}` placeholders are filled from `vars`. Falls back to ru, then key. */
export function t(key, vars) {
  let s = DICTIONARIES[current][key] ?? ru[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Fills elements marked with data-i18n* attributes. */
export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', t(el.dataset.i18nAria));
  });
}
