package com.ahbsolute.browser

import java.net.URLEncoder

/**
 * Omnibox logic for the native Android address bar.
 * Mirrors shared/ui/search.js (URL-vs-query detection and search URL building);
 * keep both in sync.
 */
object SearchEngines {
    data class Engine(val name: String, val search: String, val suggest: String?)

    val ENGINES: Map<String, Engine> = linkedMapOf(
        "google" to Engine("Google", "https://www.google.com/search?q=%s", "https://suggestqueries.google.com/complete/search?client=firefox&q=%s"),
        "yandex" to Engine("Яндекс", "https://yandex.ru/search/?text=%s", "https://suggest.yandex.ru/suggest-ff.cgi?part=%s"),
        "bing" to Engine("Bing", "https://www.bing.com/search?q=%s", "https://api.bing.com/osjson.aspx?query=%s"),
        "duckduckgo" to Engine("DuckDuckGo", "https://duckduckgo.com/?q=%s", "https://duckduckgo.com/ac/?type=list&q=%s"),
    )

    val INTERNAL_PAGES = setOf("newtab", "settings", "history", "bookmarks")

    sealed class Input {
        data class Url(val url: String) : Input()
        data class Search(val query: String) : Input()
        data object Empty : Input()
    }

    private val NOT_CC_TLD = setOf("js", "ts", "rb", "kt", "db", "hs", "cs", "gz", "xz")
    private val GTLDS = (
        "com net org info biz edu gov mil int name pro mobi asia tel travel museum aero coop jobs cat post xxx " +
            "app dev page io ai xyz online site store shop tech blog cloud club top live news space website fun " +
            "world today life art design studio media agency digital network email link click host press social " +
            "games game video music tv one wiki guru solutions services support software systems center company " +
            "group team zone city moscow tatar kim ltd inc llc gmbh bank finance money law health care school " +
            "academy education science global int localhost test example invalid onion " +
            "рф рус онлайн сайт москва дети орг ком укр бел срб қаз"
        ).split(" ").toSet()

    private val INTERNAL_RE = Regex("^(?:ahb:(?://)?|about:)([a-z]+)/?$", RegexOption.IGNORE_CASE)
    private val SCHEME_RE = Regex("^([a-zA-Z][a-zA-Z0-9+.-]*):")
    private val HOST_PORT_RE = Regex("^[a-zA-Z][a-zA-Z0-9+.-]*:\\d+")
    private val IPV4_RE = Regex("^(?:(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)$")
    private val LABEL_RE = Regex("^[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]*[\\p{L}\\p{N}])?$")

    private fun isKnownTld(tld: String): Boolean {
        val t = tld.lowercase()
        if (t.startsWith("xn--")) return true
        if (Regex("^[a-z]{2}$").matches(t)) return t !in NOT_CC_TLD
        return t in GTLDS
    }

    fun classify(raw: String?): Input {
        val input = raw?.trim().orEmpty()
        if (input.isEmpty()) return Input.Empty
        if (input.startsWith("?")) return Input.Search(input.substring(1).trim())
        if (input.any { it.isWhitespace() }) return Input.Search(input)

        INTERNAL_RE.matchEntire(input)?.let { m ->
            val page = m.groupValues[1].lowercase()
            if (page in INTERNAL_PAGES) return Input.Url("ahb://$page")
        }
        if (input.equals("about:blank", ignoreCase = true)) return Input.Url("about:blank")

        SCHEME_RE.find(input)?.let { m ->
            when (m.groupValues[1].lowercase()) {
                "http", "https" -> {
                    val host = runCatching { android.net.Uri.parse(input).host }.getOrNull()
                    return if (host.isNullOrEmpty()) Input.Search(input) else Input.Url(input)
                }
                "file", "data", "mailto", "tel", "intent" -> return Input.Url(input)
            }
            if (!HOST_PORT_RE.containsMatchIn(input)) return Input.Search(input)
        }

        val hostPart = input.split('/', '?', '#').first()
        val (host, port) = splitHostPort(hostPart)
        if (port != null && !Regex("^\\d{1,5}$").matches(port)) return Input.Search(input)
        val lower = host.lowercase()
        val isLocal = lower == "localhost" || lower.endsWith(".localhost") || lower.endsWith(".local")
        val isIp = IPV4_RE.matches(lower) || Regex("^\\[[0-9a-f:]+]$").matches(lower)
        val labels = lower.split('.')
        val looksLikeDomain = labels.size >= 2 && labels.all { LABEL_RE.matches(it) } && isKnownTld(labels.last())
        if (isLocal || isIp || looksLikeDomain) {
            val proto = if (isLocal || isIp) "http" else "https"
            return Input.Url("$proto://$input")
        }
        return Input.Search(input)
    }

    private fun splitHostPort(hostPart: String): Pair<String, String?> {
        if (hostPart.startsWith("[")) {
            val end = hostPart.indexOf(']')
            if (end < 0) return hostPart to null
            val rest = hostPart.substring(end + 1)
            return hostPart.substring(0, end + 1) to (if (rest.startsWith(":")) rest.substring(1) else null)
        }
        val idx = hostPart.lastIndexOf(':')
        return if (idx < 0) hostPart to null else hostPart.substring(0, idx) to hostPart.substring(idx + 1)
    }

    fun template(engine: String, customTemplate: String): String =
        if (engine == "custom" && customTemplate.contains("%s")) customTemplate
        else (ENGINES[engine] ?: ENGINES.getValue("google")).search

    fun buildSearchUrl(engine: String, customTemplate: String, query: String): String {
        val q = URLEncoder.encode(query.trim(), "UTF-8")
        return template(engine, customTemplate).replace("%s", q)
    }

    fun suggestUrl(engine: String, query: String): String? {
        val e = ENGINES[engine] ?: return null
        return e.suggest?.replace("%s", URLEncoder.encode(query, "UTF-8").replace("+", "%20"))
    }

    fun engineName(engine: String, lang: String): String =
        ENGINES[engine]?.name ?: if (lang == "en") "Custom" else "Своя"

    /** Resolves omnibox input to a URL to load (ahb:// URLs are returned as-is). */
    fun resolve(raw: String?, engine: String, customTemplate: String): String? = when (val c = classify(raw)) {
        is Input.Empty -> null
        is Input.Url -> c.url
        is Input.Search -> buildSearchUrl(engine, customTemplate, c.query)
    }

    /** Parses an OpenSearch suggestion response `["q", ["a","b"]]`. */
    fun parseSuggestions(body: String, limit: Int = 6): List<String> = runCatching {
        val arr = org.json.JSONArray(body)
        val list = arr.optJSONArray(1) ?: return@runCatching emptyList<String>()
        (0 until minOf(limit, list.length())).mapNotNull { list.optString(it).takeIf { s -> s.isNotEmpty() } }
    }.getOrDefault(emptyList())
}
