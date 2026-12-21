package com.ahbsolute.browser

import android.graphics.Bitmap
import android.webkit.WebView

/** One browser tab: its WebView plus the state shown in the chrome. */
class BrowserTab(val id: Int, var webView: WebView, val isPrivate: Boolean) {
    var title: String = ""
    var url: String = ""
    var progress: Int = 100
    var loading: Boolean = false
    var favicon: Bitmap? = null
    var thumbnail: Bitmap? = null
    var desktopMode: Boolean = false
    /** URL that failed to load while our error page is displayed. */
    var errorUrl: String? = null

    val isInternal: Boolean get() = InternalPages.isInternal(url)

    /** The URL the user thinks of (internal pages as ahb://…). */
    val logicalUrl: String
        get() {
            errorUrl?.let { return it }
            val page = InternalPages.pageOf(url) ?: return url
            return "ahb://$page"
        }

    fun displayTitle(): String = when {
        title.isNotEmpty() && !title.startsWith(InternalPages.ORIGIN) -> title
        InternalPages.pageOf(url) == "newtab" || url.isEmpty() -> Strings["newTab"]
        else -> InternalPages.toDisplay(url)
    }
}
