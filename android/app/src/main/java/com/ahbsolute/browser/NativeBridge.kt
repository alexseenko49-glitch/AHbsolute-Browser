package com.ahbsolute.browser

import android.annotation.SuppressLint
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.webkit.CookieManager
import android.webkit.WebStorage
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Native side of `window.ahb` (shared/ui/bridge.js) for internal pages.
 *
 * Registered with WebViewCompat.addWebMessageListener for the single origin
 * https://appassets.androidplatform.net only, so arbitrary websites never get
 * the `AHBAndroid` object. Every message is re-checked (origin + main frame).
 * Protocol: request `{id, method, params}` → reply `{id, result}` / `{id, error}`.
 */
class NativeBridge(private val activity: MainActivity) : WebViewCompat.WebMessageListener {
    private val main = Handler(Looper.getMainLooper())
    private val net = Executors.newFixedThreadPool(2)

    // Only registered when WEB_MESSAGE_LISTENER is supported (see MainActivity.createWebView).
    @SuppressLint("RequiresFeature")
    override fun onPostMessage(
        view: WebView,
        message: WebMessageCompat,
        sourceOrigin: Uri,
        isMainFrame: Boolean,
        replyProxy: JavaScriptReplyProxy,
    ) {
        if (!isMainFrame || sourceOrigin.scheme != "https" || sourceOrigin.host != InternalPages.HOST) return
        if (!InternalPages.isInternal(view.url)) return
        val req = runCatching { JSONObject(message.data ?: return) }.getOrNull() ?: return
        val id = req.optInt("id")
        val params = req.optJSONObject("params") ?: JSONObject()

        fun reply(result: Any?) {
            main.post { runCatching { replyProxy.postMessage(JSONObject().put("id", id).put("result", result ?: JSONObject.NULL).toString()) } }
        }
        fun fail(msg: String) {
            main.post { runCatching { replyProxy.postMessage(JSONObject().put("id", id).put("error", msg).toString()) } }
        }

        val tab = activity.tabForWebView(view)
        val data = activity.data
        try {
            when (req.optString("method")) {
                "getConfig" -> reply(activity.config.raw())
                "setConfig" -> {
                    val cfg = req.optJSONObject("params") ?: return fail("bad config")
                    activity.onConfigSaved(cfg)
                    reply(true)
                }
                "navigate" -> {
                    activity.navigate(params.optString("url"), tab)
                    reply(true)
                }
                "openTab" -> {
                    activity.openInNewTab(params.optString("url"), params.optBoolean("private") || tab?.isPrivate == true)
                    reply(true)
                }
                "getHistory" -> reply(data.queryHistory(params.optString("query"), params.optInt("limit", 500).coerceIn(1, 5000)))
                "deleteHistory" -> {
                    data.deleteHistory(params.optString("id"))
                    reply(true)
                }
                "clearHistory" -> {
                    data.clearHistory()
                    activity.broadcastEvent("history", "null")
                    reply(true)
                }
                "getBookmarks" -> reply(data.bookmarks())
                "addBookmark" -> {
                    val url = params.optString("url")
                    if (!url.startsWith("http://") && !url.startsWith("https://")) return fail("bad url")
                    reply(data.addBookmark(url, params.optString("title")))
                    activity.onBookmarksChanged()
                }
                "updateBookmark" -> {
                    data.updateBookmark(params.optString("id"), params.optString("title"), params.optString("url"))
                    activity.onBookmarksChanged()
                    reply(true)
                }
                "removeBookmark" -> {
                    data.removeBookmark(params.optString("id"))
                    activity.onBookmarksChanged()
                    reply(true)
                }
                "getSuggestions" -> {
                    if (tab?.isPrivate == true) return reply(JSONArray())
                    val q = params.optString("query")
                    val engine = params.optJSONObject("search")?.optString("engine") ?: activity.config.ui.engine
                    net.execute { reply(JSONArray(fetchSuggestions(engine, q))) }
                }
                "clearBrowsingData" -> {
                    data.clearHistory()
                    WebStorage.getInstance().deleteAllData()
                    CookieManager.getInstance().removeAllCookies(null)
                    view.clearCache(true)
                    activity.broadcastEvent("history", "null")
                    reply(true)
                }
                "getAppInfo" -> {
                    val pkg = WebViewCompat.getCurrentWebViewPackage(activity)
                    reply(
                        JSONObject()
                            .put("version", BuildConfig.VERSION_NAME)
                            .put("engine", "Chromium WebView ${pkg?.versionName ?: ""}".trim())
                            .put("platform", "Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})"),
                    )
                }
                "saveFile" -> activity.saveTextFile(params.optString("name", "ahbsolute.json"), params.optString("text"), params.optString("mime", "application/json")) { ok ->
                    reply(ok)
                }
                else -> fail("unknown method")
            }
        } catch (e: Exception) {
            fail(e.message ?: "error")
        }
    }

    /** Fetches OpenSearch suggestions off the main thread (short timeouts). */
    fun fetchSuggestions(engine: String, query: String): List<String> {
        val url = SearchEngines.suggestUrl(engine, query) ?: return emptyList()
        if (query.isBlank()) return emptyList()
        return try {
            val conn = URL(url).openConnection() as HttpURLConnection
            conn.connectTimeout = 2500
            conn.readTimeout = 2500
            conn.setRequestProperty("Accept", "application/json")
            conn.inputStream.bufferedReader().use { SearchEngines.parseSuggestions(it.readText()) }.also { conn.disconnect() }
        } catch (e: Exception) {
            emptyList()
        }
    }

    fun shutdown() = net.shutdownNow()
}
