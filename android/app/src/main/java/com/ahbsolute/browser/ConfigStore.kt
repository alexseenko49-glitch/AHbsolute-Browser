package com.ahbsolute.browser

import android.content.Context
import android.graphics.Color
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Stores the shared configuration document (schema: shared/ui/config.js)
 * verbatim and exposes a parsed, defaulted view for the native chrome.
 * The settings page always writes a normalized config; anything missing here
 * falls back to the same defaults as config.js.
 */
class ConfigStore(context: Context) {
    private val file = File(context.filesDir, "config.json")
    private var json: JSONObject = load()
    var ui: UiConfig = UiConfig.from(json)
        private set

    private fun load(): JSONObject = runCatching { JSONObject(file.readText()) }.getOrDefault(JSONObject())

    fun raw(): JSONObject = JSONObject(json.toString())

    fun save(config: JSONObject) {
        json = config
        ui = UiConfig.from(config)
        val tmp = File(file.parentFile, "config.json.tmp")
        tmp.writeText(config.toString())
        tmp.renameTo(file)
    }
}

data class ToolbarItem(val id: String, val visible: Boolean)

data class UiConfig(
    val language: String,
    val themeId: String,
    val accent: Int,
    val bgType: String,
    val bgColor: Int,
    val glassEnabled: Boolean,
    val blur: Float,
    val transparency: Float,
    val tint: Int,
    val tintStrength: Float,
    val specular: Float,
    val addressBarBottom: Boolean,
    val compact: Boolean,
    val cornerRadius: Int,
    val toolbar: List<ToolbarItem>,
    val engine: String,
    val customTemplate: String,
    val suggestions: Boolean,
    val homepage: String,
    val saveHistory: Boolean,
    val restoreTabs: Boolean,
    val doNotTrack: Boolean,
    val blockThirdPartyCookies: Boolean,
    val clearOnExit: Boolean,
) {
    val dark: Boolean get() = themeId == "cosmos-glass" || themeId == "dark"

    /** Cosmic backdrop for the cosmos theme or explicit "cosmos" background. */
    val cosmosBackdrop: Boolean get() = bgType == "cosmos" || (bgType == "theme" && themeId == "cosmos-glass")

    /** Glass surface alpha (0..1) — same mapping as theme.js glassAlpha(). */
    val glassAlpha: Float get() = (0.94f - transparency * 0.82f).coerceIn(0.05f, 1f)

    companion object {
        /** Default toolbar order/visibility; must match DEFAULT_TOOLBAR in config.js. */
        val DEFAULT_TOOLBAR = listOf(
            "back" to true, "forward" to true, "reload" to true, "home" to false, "omnibox" to true,
            "bookmarks" to true, "history" to false, "downloads" to true, "newTab" to false, "private" to false,
            "tabs" to true, "settings" to false, "menu" to true,
        ).map { ToolbarItem(it.first, it.second) }
        private val FIXED = setOf("omnibox", "menu")

        fun from(c: JSONObject): UiConfig {
            val theme = c.optJSONObject("theme") ?: JSONObject()
            val bg = theme.optJSONObject("background") ?: JSONObject()
            val glass = c.optJSONObject("glass") ?: JSONObject()
            val layout = c.optJSONObject("layout") ?: JSONObject()
            val search = c.optJSONObject("search") ?: JSONObject()
            val privacy = c.optJSONObject("privacy") ?: JSONObject()
            return UiConfig(
                language = c.optString("language", "ru").takeIf { it == "en" } ?: "ru",
                themeId = theme.optString("id", "cosmos-glass").takeIf { it in setOf("cosmos-glass", "liquid-light", "dark", "light") } ?: "cosmos-glass",
                accent = color(theme.optString("accent"), 0xFF7B5CFF.toInt()),
                bgType = bg.optString("type", "theme"),
                bgColor = color(bg.optString("color"), 0xFF070816.toInt()),
                glassEnabled = glass.optBoolean("enabled", true),
                blur = glass.optDouble("blur", 24.0).toFloat().coerceIn(0f, 64f),
                transparency = glass.optDouble("transparency", 0.62).toFloat().coerceIn(0f, 1f),
                tint = color(glass.optString("tint"), 0xFF7B5CFF.toInt()),
                tintStrength = glass.optDouble("tintStrength", 0.14).toFloat().coerceIn(0f, 0.6f),
                specular = glass.optDouble("specular", 0.7).toFloat().coerceIn(0f, 1f),
                addressBarBottom = layout.optString("addressBarPosition", "top") == "bottom",
                compact = layout.optBoolean("compact", false),
                cornerRadius = layout.optInt("cornerRadius", 14).coerceIn(0, 28),
                toolbar = toolbar(layout.optJSONArray("toolbar")),
                engine = search.optString("engine", "google"),
                customTemplate = search.optString("customTemplate", ""),
                suggestions = search.optBoolean("suggestions", true),
                homepage = c.optString("homepage", "ahb://newtab").ifEmpty { "ahb://newtab" },
                saveHistory = privacy.optBoolean("saveHistory", true),
                restoreTabs = privacy.optBoolean("restoreTabs", true),
                doNotTrack = privacy.optBoolean("doNotTrack", true),
                blockThirdPartyCookies = privacy.optBoolean("blockThirdPartyCookies", false),
                clearOnExit = privacy.optBoolean("clearOnExit", false),
            )
        }

        private fun toolbar(arr: JSONArray?): List<ToolbarItem> {
            if (arr == null) return DEFAULT_TOOLBAR
            val known = DEFAULT_TOOLBAR.map { it.id }.toSet()
            val out = mutableListOf<ToolbarItem>()
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val id = o.optString("id")
                if (id !in known || out.any { it.id == id }) continue
                out += ToolbarItem(id, id in FIXED || o.optBoolean("visible", true))
            }
            DEFAULT_TOOLBAR.filter { d -> out.none { it.id == d.id } }.forEach { out += it }
            return out
        }

        private fun color(s: String?, def: Int): Int {
            if (s.isNullOrEmpty() || !s.startsWith("#")) return def
            var hex = s.substring(1)
            if (hex.length == 3) hex = hex.map { "$it$it" }.joinToString("")
            return runCatching { Color.parseColor("#$hex") }.getOrDefault(def)
        }
    }
}
