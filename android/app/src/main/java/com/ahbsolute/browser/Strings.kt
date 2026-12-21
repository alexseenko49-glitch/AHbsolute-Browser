package com.ahbsolute.browser

/** Native UI strings (Russian default, English available) — follows config.language. */
object Strings {
    var lang = "ru"

    private val ru = mapOf(
        "omnibox" to "Поиск или адрес сайта",
        "newTab" to "Новая вкладка",
        "newPrivate" to "Новая приватная вкладка",
        "tabs" to "Вкладки",
        "bookmarks" to "Закладки",
        "history" to "История",
        "downloads" to "Загрузки",
        "addBookmark" to "Добавить в закладки",
        "removeBookmark" to "Удалить из закладок",
        "find" to "Найти на странице",
        "desktop" to "Версия для ПК",
        "share" to "Поделиться",
        "settings" to "Настройки",
        "interface" to "Настроить интерфейс",
        "reopen" to "Открыть закрытую вкладку",
        "exit" to "Выход",
        "private" to "Приватная",
        "closeAll" to "Закрыть все",
        "searchWith" to "Искать в %s",
        "open" to "Открыть",
        "noMatches" to "Нет совпадений",
        "downloadStarted" to "Загрузка начата: %s",
        "saved" to "Сохранено",
        "loadError" to "Не удалось открыть страницу",
        "openWith" to "Открыть во внешнем приложении",
        "back" to "Назад",
        "forward" to "Вперёд",
        "reload" to "Обновить",
        "home" to "Домой",
        "menu" to "Меню",
        "privateNote" to "Приватные вкладки не сохраняют историю",
    )

    private val en = mapOf(
        "omnibox" to "Search or enter address",
        "newTab" to "New tab",
        "newPrivate" to "New private tab",
        "tabs" to "Tabs",
        "bookmarks" to "Bookmarks",
        "history" to "History",
        "downloads" to "Downloads",
        "addBookmark" to "Bookmark this page",
        "removeBookmark" to "Remove bookmark",
        "find" to "Find in page",
        "desktop" to "Desktop site",
        "share" to "Share",
        "settings" to "Settings",
        "interface" to "Customize interface",
        "reopen" to "Reopen closed tab",
        "exit" to "Exit",
        "private" to "Private",
        "closeAll" to "Close all",
        "searchWith" to "Search with %s",
        "open" to "Open",
        "noMatches" to "No matches",
        "downloadStarted" to "Download started: %s",
        "saved" to "Saved",
        "loadError" to "Couldn't open the page",
        "openWith" to "Open in external app",
        "back" to "Back",
        "forward" to "Forward",
        "reload" to "Reload",
        "home" to "Home",
        "menu" to "Menu",
        "privateNote" to "Private tabs don't save history",
    )

    operator fun get(key: String): String = (if (lang == "en") en[key] else ru[key]) ?: ru[key] ?: key
    fun fmt(key: String, vararg args: Any): String = String.format(get(key), *args)
}
