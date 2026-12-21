# AHbsolute Browser

Браузер на базе Chromium для **Windows** и **Android** с фирменной темой
**«AHbsolute Browser Design 1 — Космос и Liquid Glass»**: космический фон,
матовые полупрозрачные «стеклянные» панели с бликом и мягкими тенями.

![Новая вкладка на Windows](docs/screenshots/windows-newtab.png)

| Настройки (Windows) | Liquid Glass | Android |
| --- | --- | --- |
| ![](docs/screenshots/windows-settings.png) | ![](docs/screenshots/settings-liquid-glass.png) | ![](docs/screenshots/mobile-newtab.png) |

## Возможности (версия 1)

- **Поиск** — единая адресная строка: сама отличает адрес от запроса
  (`example.com`, `localhost:3000`, `яндекс.рф` → переход; `погода в москве` → поиск),
  подсказки поисковой системы, истории и закладок.
  Поисковые системы: Google, Яндекс, Bing, DuckDuckGo или своя (шаблон URL с `%s`).
- **Вкладки** — открыть / закрыть / переключить / перетащить, восстановление
  закрытой вкладки, восстановление сессии при запуске, сетка вкладок на Android
  (смахните карточку, чтобы закрыть).
- **Приватные вкладки** — отдельная сессия в памяти (Windows) / отдельный профиль WebView
  (Android), история не сохраняется, данные удаляются после закрытия.
- Назад / вперёд / обновить / домой, **закладки** (+ панель закладок на Windows),
  **история** (поиск, удаление, очистка), **поиск на странице**, **масштаб**,
  **загрузки** (панель с прогрессом на Windows, системный DownloadManager на Android),
  режим «Версия для ПК» и «Поделиться» на Android.
- **Новая вкладка** — часы, приветствие, строка поиска, редактируемые плитки быстрого доступа.
- **Настройки интерфейса**:
  - темы: *AHbsolute Browser Design 1 — Космос и Liquid Glass* (основная),
    *Liquid Glass (светлая)*, *Тёмная*, *Светлая*; акцентный цвет;
    фон: как в теме / космос / сплошной цвет / своё изображение;
  - **Liquid Glass**: вкл/выкл, размытие, прозрачность, оттенок и его сила,
    блик (specular), насыщенность — с живым предпросмотром;
  - **ручная настройка элементов**: показать/скрыть и перетащить кнопки панели
    инструментов, панель вкладок сверху/снизу, адресная строка сверху/снизу (Android),
    компактный режим, скругление углов, масштаб интерфейса, размер шрифта, панель закладок;
  - экспорт / импорт всей конфигурации в JSON, сброс к умолчаниям,
    раздел «Расширенные» с редактором JSON и пользовательским CSS.
- Язык интерфейса: русский (по умолчанию) и английский.
- **Входа в аккаунт в версии 1 нет** — все данные хранятся только на устройстве
  (в настройках есть пометка «Скоро»).

### Горячие клавиши (Windows)

| Клавиши | Действие |
| --- | --- |
| `Ctrl+T` / `Ctrl+W` | новая / закрыть вкладку |
| `Ctrl+Shift+T` | открыть закрытую вкладку |
| `Ctrl+Shift+N` | новая приватная вкладка |
| `Ctrl+Tab` / `Ctrl+Shift+Tab`, `Ctrl+1…9` | переключение вкладок |
| `Ctrl+L`, `Alt+D`, `F6` | адресная строка |
| `Ctrl+F`, `F3` | поиск на странице |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | масштаб |
| `F5`, `Ctrl+R` / `Ctrl+F5` | обновить / без кэша |
| `Alt+←` / `Alt+→`, `Alt+Home` | назад / вперёд / домой |
| `Ctrl+D` | добавить в закладки |
| `Ctrl+H` / `Ctrl+J` | история / загрузки |
| `Ctrl+Shift+B` | панель закладок |
| `Ctrl+,` | настройки |
| `F11` / `F12` | полный экран / DevTools |

Сочетания работают и в русской раскладке (используются физические клавиши).

## Структура проекта

```
shared/ui/            Общий интерфейс для обеих платформ (HTML/CSS/ES-модули, без сборки)
  themes/             base.css (Liquid Glass) + cosmos-glass, liquid-light, dark, light
  config.js           схема конфигурации: значения по умолчанию, проверка, слияние, импорт/экспорт
  search.js           адрес или запрос, построение URL поиска, подсказки
  bridge.js           window.ahb: Electron preload / Android WebMessageListener / localStorage
  i18n.js, theme.js, icons.js, page.js
  newtab.*, settings.*, history.*, bookmarks.*   внутренние страницы (ahb://…)
shared/tests/         модульные тесты (node:test)
windows/              Electron-приложение
  src/main/           главный процесс: окно, вкладки (WebContentsView), протокол ahb://,
                      IPC с проверкой отправителя, разрешения, загрузки, история, сессии
  src/preload/        contextBridge (chrome-preload — интерфейс, internal-preload — ahb://-страницы)
  src/renderer/       интерфейс браузера: стеклянная панель вкладок, адресная строка, меню
android/              Android-приложение (Kotlin, minSdk 26, targetSdk 35)
  app/src/main/java/com/ahbsolute/browser/   MainActivity, мост, стекло, вкладки, поиск
assets/               логотип и текстуры (Texture Agent)
scripts/              предпросмотр UI, UI-тесты Playwright, генерация иконок Android
.github/workflows/    CI: тесты, установщик Windows, APK для Android
```

Конфигурация — один JSON-документ (тема, стекло, раскладка, поиск, плитки, язык,
приватность) с одинаковой схемой на Windows и Android (`shared/ui/config.js`).
Внутренние страницы — одни и те же файлы `shared/ui` на обеих платформах.

## Сборка и запуск

### Общий интерфейс (быстрый предпросмотр)

```bash
npm test                 # модульные тесты
npm run lint             # статические проверки shared/ui
npm run preview          # http://localhost:5173/shared/ui/newtab.html (данные в localStorage)
node scripts/ui-check.mjs  # headless-проверка страниц (нужен Playwright)
```

### Windows

Требуется Node.js 20+.

```bash
cd windows
npm ci
npm start                # запуск в режиме разработки
npm test                 # тесты горячих клавиш
npm run dist             # установщик NSIS (x64 + arm64) и portable .exe в windows/dist/
```

Иконка установщика — `assets/brand/icon.ico`; `shared/ui` и `assets` копируются
в ресурсы приложения через `extraResources`.

### Android

Требуется JDK 17 и Android SDK (platform 35).

```bash
cd android
./gradlew assembleDebug        # app/build/outputs/apk/debug/app-debug.apk
./gradlew assembleRelease      # подписан debug-ключом (замените своим для публикации)
```

Gradle-задача `collectWebAssets` подключает `shared/ui` и `assets/{brand,textures}`
как сгенерированный источник assets (без копирования в репозиторий). Страницы
открываются через `WebViewAssetLoader` по адресу `https://appassets.androidplatform.net/shared/ui/…`,
а мост `AHBAndroid` выдаётся **только** этому origin (WebMessageListener).

## Безопасность

- Electron: `contextIsolation`, `sandbox`, без `nodeIntegration`; IPC проверяет
  отправителя (интерфейс браузера и `ahb://`-страницы — разные каналы);
  всплывающие окна открываются вкладками; запросы разрешений — через диалог;
  сайты не могут перейти на `ahb://`; интерфейс браузера не может навигировать.
- Android: мост только для внутреннего origin и только для главного фрейма,
  `allowFileAccess=false`, Safe Browsing, блокировка всплывающих окон без жеста пользователя.

## Дорожная карта

- **v1 (сейчас)** — поиск, вкладки, приватный режим, закладки, история, загрузки,
  темы и Liquid Glass, ручная настройка интерфейса. **Без входа в аккаунт.**
- v1.x — папки закладок, менеджер загрузок на Android, разрешения камеры/геолокации
  на Android, блокировщик рекламы, режим чтения.
- v2 — аккаунт AHbsolute и синхронизация закладок/настроек между Windows и Android.

## Известные ограничения v1

- Android без поддержки `MULTI_PROFILE` в System WebView (старые версии WebView):
  приватные вкладки не сохраняют историю и кэш, но cookies общие с обычными вкладками.
- «Do Not Track» на Android добавляется только к запросам верхнего уровня.
- Блокировка сторонних cookies на Windows работает по упрощённому сравнению доменов.
