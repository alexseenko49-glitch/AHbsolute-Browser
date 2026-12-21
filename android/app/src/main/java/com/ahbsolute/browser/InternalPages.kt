package com.ahbsolute.browser

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream
import java.io.IOException

/**
 * Internal pages (ahb://newtab, settings, history, bookmarks) are the shared
 * web UI from shared/ui, bundled as assets by Gradle (see app/build.gradle.kts)
 * and served from the virtual https origin of WebViewAssetLoader, mirroring
 * the repository layout:
 *
 *   https://appassets.androidplatform.net/shared/ui/newtab.html
 *   https://appassets.androidplatform.net/assets/textures/cosmos-bg.svg
 */
object InternalPages {
    const val HOST = WebViewAssetLoader.DEFAULT_DOMAIN // appassets.androidplatform.net
    const val ORIGIN = "https://$HOST"
    private const val UI_PREFIX = "$ORIGIN/shared/ui/"

    /** "ahb://settings#layout" → "https://appassets…/shared/ui/settings.html?private=1#layout". */
    fun toLoadUrl(ahbUrl: String, private: Boolean): String {
        val uri = Uri.parse(ahbUrl)
        val page = uri.host?.takeIf { it in SearchEngines.INTERNAL_PAGES } ?: "newtab"
        val b = Uri.parse("$UI_PREFIX$page.html").buildUpon()
        if (private) b.appendQueryParameter("private", "1")
        uri.fragment?.let { b.fragment(it) }
        return b.build().toString()
    }

    fun isInternal(url: String?): Boolean = url != null && url.startsWith(UI_PREFIX)

    fun pageOf(url: String?): String? {
        if (!isInternal(url)) return null
        return Uri.parse(url).lastPathSegment?.removeSuffix(".html")?.takeIf { it in SearchEngines.INTERNAL_PAGES }
    }

    /** Text for the omnibox: "" for the new tab page, "ahb://page" for others. */
    fun toDisplay(url: String?): String {
        val page = pageOf(url)
        return when {
            page == "newtab" -> ""
            page != null -> "ahb://$page"
            url == null -> ""
            url.startsWith("https://") -> url.removePrefix("https://").removeSuffix("/")
            else -> url
        }
    }

    fun createAssetLoader(context: Context): WebViewAssetLoader =
        WebViewAssetLoader.Builder()
            .setDomain(HOST)
            .addPathHandler("/shared/ui/", AssetDirHandler(context.applicationContext, "shared/ui/"))
            .addPathHandler("/assets/", AssetDirHandler(context.applicationContext, "assets/"))
            .build()

    /** Serves files from an APK asset sub-directory with correct MIME types. */
    private class AssetDirHandler(private val context: Context, private val dir: String) : WebViewAssetLoader.PathHandler {
        override fun handle(path: String): WebResourceResponse {
            if (path.contains("..")) return notFound()
            val clean = path.ifEmpty { "index.html" }
            return try {
                val stream = context.assets.open(dir + clean)
                val mime = mimeOf(clean)
                val encoding = if (mime.startsWith("text/") || mime.endsWith("json") || mime.endsWith("svg+xml")) "utf-8" else null
                WebResourceResponse(mime, encoding, stream).apply {
                    responseHeaders = mapOf("X-Content-Type-Options" to "nosniff", "Cache-Control" to "no-cache")
                }
            } catch (e: IOException) {
                notFound()
            }
        }

        private fun notFound() =
            WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))
    }

    fun mimeOf(name: String): String = when (name.substringAfterLast('.', "").lowercase()) {
        "html", "htm" -> "text/html"
        "js", "mjs" -> "text/javascript"
        "css" -> "text/css"
        "json" -> "application/json"
        "svg" -> "image/svg+xml"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "webp" -> "image/webp"
        "ico" -> "image/x-icon"
        "woff2" -> "font/woff2"
        else -> "application/octet-stream"
    }
}
