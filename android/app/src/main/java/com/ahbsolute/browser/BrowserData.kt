package com.ahbsolute.browser

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/** History and bookmarks, persisted as small JSON files (same shape as on Windows). */
class BrowserData(context: Context) {
    private val dir = context.filesDir
    private val io = Executors.newSingleThreadExecutor()
    private val history: JSONArray = read("history.json")
    private val bookmarks: JSONArray = read("bookmarks.json")

    private fun read(name: String): JSONArray = runCatching { JSONArray(File(dir, name).readText()) }.getOrDefault(JSONArray())

    private fun persist(name: String, arr: JSONArray) {
        val text = arr.toString()
        io.execute {
            val tmp = File(dir, "$name.tmp")
            tmp.writeText(text)
            tmp.renameTo(File(dir, name))
        }
    }

    private fun uid() = java.lang.Long.toString(System.currentTimeMillis(), 36) + (Math.random() * 1e6).toLong().toString(36)

    // ---------------------------------------------------------------- history
    fun addHistory(url: String, title: String?) {
        val now = System.currentTimeMillis()
        val first = history.optJSONObject(0)
        if (first != null && first.optString("url") == url && now - first.optLong("time") < 30 * 60 * 1000) {
            first.put("time", now)
            if (!title.isNullOrEmpty()) first.put("title", title)
        } else {
            val e = JSONObject().put("id", uid()).put("url", url).put("title", title ?: url).put("time", now)
            // JSONArray has no insert-at-0; rebuild (history is capped, so this is cheap).
            val items = mutableListOf(e)
            for (i in 0 until minOf(history.length(), 4999)) items += history.getJSONObject(i)
            while (history.length() > 0) history.remove(history.length() - 1)
            items.forEach { history.put(it) }
        }
        persist("history.json", history)
    }

    fun updateHistoryTitle(url: String, title: String) {
        for (i in 0 until minOf(history.length(), 20)) {
            val e = history.getJSONObject(i)
            if (e.optString("url") == url) {
                e.put("title", title)
                persist("history.json", history)
                return
            }
        }
    }

    fun queryHistory(query: String, limit: Int): JSONArray {
        val q = query.lowercase()
        val out = JSONArray()
        for (i in 0 until history.length()) {
            val e = history.getJSONObject(i)
            if (q.isEmpty() || e.optString("url").lowercase().contains(q) || e.optString("title").lowercase().contains(q)) out.put(e)
            if (out.length() >= limit) break
        }
        return out
    }

    fun deleteHistory(id: String) = removeWhere(history, "history.json") { it.optString("id") == id }

    fun clearHistory() {
        while (history.length() > 0) history.remove(0)
        persist("history.json", history)
    }

    // ---------------------------------------------------------------- bookmarks
    fun bookmarks(): JSONArray = JSONArray(bookmarks.toString())

    fun findBookmark(url: String): JSONObject? = (0 until bookmarks.length()).map { bookmarks.getJSONObject(it) }.firstOrNull { it.optString("url") == url }

    fun addBookmark(url: String, title: String): JSONObject {
        findBookmark(url)?.let { return it }
        val b = JSONObject().put("id", uid()).put("url", url).put("title", title.ifEmpty { url }).put("created", System.currentTimeMillis())
        val items = mutableListOf(b)
        for (i in 0 until bookmarks.length()) items += bookmarks.getJSONObject(i)
        while (bookmarks.length() > 0) bookmarks.remove(0)
        items.forEach { bookmarks.put(it) }
        persist("bookmarks.json", bookmarks)
        return b
    }

    fun updateBookmark(id: String, title: String?, url: String?) {
        for (i in 0 until bookmarks.length()) {
            val b = bookmarks.getJSONObject(i)
            if (b.optString("id") == id) {
                if (!title.isNullOrEmpty()) b.put("title", title)
                if (!url.isNullOrEmpty() && (url.startsWith("http://") || url.startsWith("https://"))) b.put("url", url)
            }
        }
        persist("bookmarks.json", bookmarks)
    }

    fun removeBookmark(id: String) = removeWhere(bookmarks, "bookmarks.json") { it.optString("id") == id }

    private fun removeWhere(arr: JSONArray, file: String, pred: (JSONObject) -> Boolean) {
        for (i in arr.length() - 1 downTo 0) if (pred(arr.getJSONObject(i))) arr.remove(i)
        persist(file, arr)
    }
}
