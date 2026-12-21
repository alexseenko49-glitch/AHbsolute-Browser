package com.ahbsolute.browser

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.app.SearchManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.Gravity
import android.view.KeyEvent
import android.view.Menu
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.ListPopupWindow
import androidx.appcompat.widget.PopupMenu
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.ItemTouchHelper
import androidx.recyclerview.widget.RecyclerView
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * The whole browser UI on Android: glass omnibox + toolbar (position and
 * buttons from the shared config), WebView tabs, tab switcher grid, find bar,
 * menus, downloads and the internal pages bridge.
 */
class MainActivity : AppCompatActivity() {

    lateinit var config: ConfigStore
        private set
    lateinit var data: BrowserData
        private set
    private lateinit var assetLoader: WebViewAssetLoader
    private lateinit var bridge: NativeBridge
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()

    private val tabs = mutableListOf<BrowserTab>()
    private var activeId = -1
    private var nextTabId = 1
    private val closedUrls = ArrayDeque<String>()
    private val active: BrowserTab? get() = tabs.firstOrNull { it.id == activeId }

    // Views
    private lateinit var root: FrameLayout
    private lateinit var column: LinearLayout
    private lateinit var topSlot: LinearLayout
    private lateinit var bottomSlot: LinearLayout
    private lateinit var webContainer: FrameLayout
    private lateinit var progress: ProgressBar
    private lateinit var bgImage: ImageView
    private lateinit var switcher: FrameLayout
    private lateinit var fullscreenContainer: FrameLayout

    private lateinit var omniPanel: GlassPanel
    private lateinit var omnibox: EditText
    private lateinit var siteIcon: ImageView
    private lateinit var starBtn: ImageButton
    private lateinit var clearBtn: ImageButton
    private lateinit var toolPanel: GlassPanel
    private lateinit var toolRow: LinearLayout
    private lateinit var findPanel: GlassPanel
    private lateinit var findInput: EditText
    private lateinit var findCount: TextView
    private var tabCountView: TextView? = null
    private val toolButtons = mutableMapOf<String, View>()

    private var suggestPopup: ListPopupWindow? = null
    private var suggestions = listOf<Suggestion>()
    private var suggestSeq = 0
    private var backdropBitmap: Bitmap? = null
    private var cosmosBitmap: Bitmap? = null
    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingSave: Pair<String, (Boolean) -> Unit>? = null
    private var switcherAdapter: TabSwitcherAdapter? = null

    private val density get() = resources.displayMetrics.density
    private fun dp(v: Int) = (v * density).toInt()
    private val fg get() = if (config.ui.dark) Color.rgb(244, 246, 255) else Color.rgb(21, 23, 58)
    private val fgDim get() = Color.argb(150, Color.red(fg), Color.green(fg), Color.blue(fg))

    private val fileChooser = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        fileCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data))
        fileCallback = null
    }

    private val createDocument = registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        val pending = pendingSave
        pendingSave = null
        if (pending == null) return@registerForActivityResult
        if (uri == null) return@registerForActivityResult pending.second(false)
        val ok = runCatching { contentResolver.openOutputStream(uri)?.use { it.write(pending.first.toByteArray()) } != null }.getOrDefault(false)
        if (ok) toast(Strings["saved"])
        pending.second(ok)
    }

    // ===================================================================== lifecycle
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        setContentView(R.layout.activity_main)
        config = ConfigStore(this)
        data = BrowserData(this)
        assetLoader = InternalPages.createAssetLoader(this)
        bridge = NativeBridge(this)
        Strings.lang = config.ui.language

        root = findViewById(R.id.root)
        column = findViewById(R.id.column)
        topSlot = findViewById(R.id.topSlot)
        bottomSlot = findViewById(R.id.bottomSlot)
        webContainer = findViewById(R.id.webContainer)
        progress = findViewById(R.id.progress)
        bgImage = findViewById(R.id.bgImage)
        switcher = findViewById(R.id.switcher)
        fullscreenContainer = findViewById(R.id.fullscreenContainer)

        buildOmnibox()
        buildToolbar()
        buildFindBar()
        buildSwitcher()
        setupInsets()
        cosmosBitmap = loadCosmosBitmap()
        applyConfig()
        onBackPressedDispatcher.addCallback(this, backCallback)

        if (!handleIntent(intent)) restoreSession()
        if (tabs.isEmpty()) newTab(config.ui.homepage)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIntent(intent)
    }

    override fun onPause() {
        super.onPause()
        saveSession()
        CookieManager.getInstance().flush()
        tabs.forEach { it.webView.onPause() }
    }

    override fun onResume() {
        super.onResume()
        tabs.forEach { it.webView.onResume() }
    }

    override fun onDestroy() {
        if (isFinishing && config.ui.clearOnExit) clearAllData()
        tabs.forEach { destroyWebView(it.webView) }
        tabs.clear()
        deletePrivateProfileIfUnused()
        bridge.shutdown()
        super.onDestroy()
    }

    private fun handleIntent(intent: Intent?): Boolean {
        intent ?: return false
        val target = when (intent.action) {
            Intent.ACTION_VIEW -> intent.dataString
            Intent.ACTION_WEB_SEARCH -> intent.getStringExtra(SearchManager.QUERY)?.let { "? $it" }
            Intent.ACTION_SEND -> intent.getStringExtra(Intent.EXTRA_TEXT)
            else -> null
        } ?: return false
        val url = resolveInput(target) ?: return false
        newTab(url)
        return true
    }

    // ===================================================================== window insets
    private fun setupInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(column) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
            switcher.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
    }

    // ===================================================================== chrome construction
    private fun iconButton(icon: Int, label: String, onClick: (View) -> Unit): ImageButton = ImageButton(this).apply {
        setImageResource(icon)
        contentDescription = label
        tooltipText = label
        val tv = android.util.TypedValue()
        context.theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, tv, true)
        setBackgroundResource(tv.resourceId)
        scaleType = ImageView.ScaleType.CENTER
        setOnClickListener(onClick)
    }

    private fun buildOmnibox() {
        omniPanel = GlassPanel(this)
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(6), 0, dp(4), 0)
        }
        siteIcon = ImageView(this).apply {
            setPadding(dp(8), dp(8), dp(8), dp(8))
            setOnClickListener { omnibox.requestFocus() }
        }
        omnibox = EditText(this).apply {
            background = null
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            imeOptions = EditorInfo.IME_ACTION_GO or EditorInfo.IME_FLAG_NO_EXTRACT_UI
            textSize = 15f
            setSelectAllOnFocus(true)
            setPadding(dp(4), 0, dp(4), 0)
        }
        clearBtn = iconButton(R.drawable.ic_ahb_close, "clear") { omnibox.setText("") }.apply { visibility = View.GONE }
        starBtn = iconButton(R.drawable.ic_ahb_star, Strings["addBookmark"]) { toggleBookmark() }
        row.addView(siteIcon, LinearLayout.LayoutParams(dp(40), dp(40)))
        row.addView(omnibox, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
        row.addView(clearBtn, LinearLayout.LayoutParams(dp(40), dp(40)))
        row.addView(starBtn, LinearLayout.LayoutParams(dp(40), dp(40)))
        omniPanel.addView(row, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

        omnibox.setOnFocusChangeListener { _, has ->
            if (has) {
                omnibox.setText(active?.let { if (it.isInternal) "" else it.logicalUrl } ?: "")
                omnibox.selectAll()
            } else {
                dismissSuggestions()
                updateChrome()
            }
            clearBtn.visibility = if (has) View.VISIBLE else View.GONE
            starBtn.visibility = if (has) View.GONE else starVisibility()
        }
        omnibox.setOnEditorActionListener { _, actionId, event ->
            val enter = actionId == EditorInfo.IME_ACTION_GO || (event?.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN)
            if (enter) submitOmnibox(omnibox.text.toString())
            enter
        }
        omnibox.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
            override fun afterTextChanged(s: Editable?) {
                if (omnibox.hasFocus()) updateSuggestions(s?.toString().orEmpty())
            }
        })
    }

    /** Android toolbar items (downloads is a Windows-only button). */
    private fun androidToolbar() = config.ui.toolbar.filter { it.id != "omnibox" && it.id != "downloads" && it.visible }

    private fun buildToolbar() {
        toolPanel = GlassPanel(this)
        toolRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(4), 0, dp(4), 0)
        }
        toolPanel.addView(toolRow, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }

    private fun rebuildToolbarButtons() {
        toolRow.removeAllViews()
        toolButtons.clear()
        tabCountView = null
        for (item in androidToolbar()) {
            val v: View = when (item.id) {
                "back" -> iconButton(R.drawable.ic_ahb_back, Strings["back"]) { active?.webView?.let { if (it.canGoBack()) it.goBack() } }
                "forward" -> iconButton(R.drawable.ic_ahb_forward, Strings["forward"]) { active?.webView?.let { if (it.canGoForward()) it.goForward() } }
                "reload" -> iconButton(R.drawable.ic_ahb_reload, Strings["reload"]) { active?.let { if (it.loading) it.webView.stopLoading() else it.webView.reload() } }
                "home" -> iconButton(R.drawable.ic_ahb_home, Strings["home"]) { navigate(config.ui.homepage, active) }
                "bookmarks" -> iconButton(R.drawable.ic_ahb_star, Strings["bookmarks"]) { openInternal("bookmarks") }
                "history" -> iconButton(R.drawable.ic_ahb_history, Strings["history"]) { openInternal("history") }
                "newTab" -> iconButton(R.drawable.ic_ahb_plus, Strings["newTab"]) { newTab("ahb://newtab") }
                "private" -> iconButton(R.drawable.ic_ahb_mask, Strings["newPrivate"]) { newTab("ahb://newtab", private = true) }
                "settings" -> iconButton(R.drawable.ic_ahb_settings, Strings["settings"]) { openInternal("settings") }
                "menu" -> iconButton(R.drawable.ic_ahb_menu, Strings["menu"]) { showMenu(it) }
                "tabs" -> FrameLayout(this).apply {
                    val tv = android.util.TypedValue()
                    context.theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, tv, true)
                    setBackgroundResource(tv.resourceId)
                    contentDescription = Strings["tabs"]
                    setOnClickListener { showSwitcher() }
                    val count = TextView(context).apply {
                        gravity = Gravity.CENTER
                        textSize = 12f
                        setTypeface(typeface, android.graphics.Typeface.BOLD)
                    }
                    addView(count, FrameLayout.LayoutParams(dp(22), dp(22), Gravity.CENTER))
                    tabCountView = count
                }
                else -> continue
            }
            toolButtons[item.id] = v
            toolRow.addView(v, LinearLayout.LayoutParams(0, dp(44), 1f))
        }
        updateChrome()
    }

    private fun buildFindBar() {
        findPanel = GlassPanel(this)
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(12), 0, dp(4), 0)
        }
        findInput = EditText(this).apply {
            background = null
            isSingleLine = true
            imeOptions = EditorInfo.IME_ACTION_SEARCH
            textSize = 15f
            addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                override fun afterTextChanged(s: Editable?) {
                    val q = s?.toString().orEmpty()
                    if (q.isEmpty()) {
                        active?.webView?.clearMatches()
                        findCount.text = ""
                    } else {
                        active?.webView?.findAllAsync(q)
                    }
                }
            })
            setOnEditorActionListener { _, _, _ ->
                active?.webView?.findNext(true)
                true
            }
        }
        findCount = TextView(this).apply { textSize = 12f }
        row.addView(findInput, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f))
        row.addView(findCount, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginEnd = dp(6) })
        row.addView(iconButton(R.drawable.ic_ahb_up, "prev") { active?.webView?.findNext(false) }, LinearLayout.LayoutParams(dp(40), dp(40)))
        row.addView(iconButton(R.drawable.ic_ahb_down, "next") { active?.webView?.findNext(true) }, LinearLayout.LayoutParams(dp(40), dp(40)))
        row.addView(iconButton(R.drawable.ic_ahb_close, "close") { closeFind() }, LinearLayout.LayoutParams(dp(40), dp(40)))
        findPanel.addView(row, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        findPanel.visibility = View.GONE
    }

    // ===================================================================== config & theme
    /** Called by the bridge when the settings page saved a new config. */
    fun onConfigSaved(cfg: JSONObject) {
        val prev = config.ui
        config.save(cfg)
        applyConfig()
        if (prev.blockThirdPartyCookies != config.ui.blockThirdPartyCookies) {
            tabs.forEach { CookieManager.getInstance().setAcceptThirdPartyCookies(it.webView, !config.ui.blockThirdPartyCookies) }
        }
        broadcastEvent("config", cfg.toString())
    }

    private fun applyConfig() {
        val ui = config.ui
        Strings.lang = ui.language
        omnibox.hint = Strings["omnibox"]
        findInput.hint = Strings["find"]

        // Backdrop: cosmos texture, theme gradient or a solid colour.
        val bgDrawable: Drawable = when {
            ui.bgType == "solid" || ui.bgType == "image" -> ColorDrawable(ui.bgColor)
            ui.cosmosBackdrop && cosmosBitmap != null -> android.graphics.drawable.BitmapDrawable(resources, cosmosBitmap)
            ui.cosmosBackdrop -> getDrawable(R.drawable.bg_cosmos)!!
            ui.themeId == "liquid-light" -> GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(0xFFF3EEFF.toInt(), 0xFFE6F3FF.toInt(), 0xFFF1ECFF.toInt()))
            ui.themeId == "light" -> ColorDrawable(0xFFF4F5F8.toInt())
            else -> GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(0xFF1A1B26.toInt(), 0xFF111218.toInt()))
        }
        bgImage.setImageDrawable(bgDrawable)
        backdropBitmap = if (ui.cosmosBackdrop && cosmosBitmap != null) cosmosBitmap else renderToBitmap(bgDrawable)

        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = !ui.dark
            isAppearanceLightNavigationBars = !ui.dark
        }

        val style = GlassStyle.from(ui, density)
        val barH = dp(if (ui.compact) 44 else 52)
        val margin = dp(if (ui.compact) 4 else 8)
        for (p in listOf(omniPanel, toolPanel, findPanel)) p.apply(style, backdropBitmap)

        // Place bars: omnibox top or bottom; toolbar always at the bottom (thumb reach).
        (omniPanel.parent as? ViewGroup)?.removeView(omniPanel)
        (toolPanel.parent as? ViewGroup)?.removeView(toolPanel)
        (findPanel.parent as? ViewGroup)?.removeView(findPanel)
        fun lp(h: Int) = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, h).apply { setMargins(margin, margin / 2, margin, margin / 2) }
        bottomSlot.addView(findPanel, lp(dp(48)))
        if (ui.addressBarBottom) {
            bottomSlot.addView(omniPanel, lp(barH))
        } else {
            topSlot.addView(omniPanel, lp(barH))
        }
        bottomSlot.addView(toolPanel, lp(barH))

        // Text & icon colours.
        val fgList = ColorStateList.valueOf(fg)
        omnibox.setTextColor(fg)
        omnibox.setHintTextColor(fgDim)
        omnibox.highlightColor = Color.argb(110, Color.red(ui.accent), Color.green(ui.accent), Color.blue(ui.accent))
        findInput.setTextColor(fg)
        findInput.setHintTextColor(fgDim)
        findCount.setTextColor(fgDim)
        clearBtn.imageTintList = fgList
        rebuildToolbarButtons()
        for (v in toolButtons.values) (v as? ImageButton)?.imageTintList = fgList
        (findPanel.getChildAt(2) as? ViewGroup)?.let { row ->
            for (i in 0 until row.childCount) (row.getChildAt(i) as? ImageButton)?.imageTintList = fgList
        }
        tabCountView?.apply {
            setTextColor(fg)
            background = GradientDrawable().apply {
                cornerRadius = 6 * density
                setStroke((1.8f * density).toInt(), fg)
            }
        }
        progress.progressTintList = null
        switcher.setBackgroundColor(if (ui.dark) Color.argb(235, 7, 8, 22) else Color.argb(235, 238, 240, 251))
        switcherAdapter?.notifyDataSetChanged()
        (switcher.getChildAt(0) as? ViewGroup)?.let { tintTree(it, fgList) }
        updateChrome()
    }

    private fun tintTree(group: ViewGroup, tint: ColorStateList) {
        for (i in 0 until group.childCount) {
            when (val c = group.getChildAt(i)) {
                is ImageButton -> c.imageTintList = tint
                is TextView -> c.setTextColor(tint)
                is ViewGroup -> if (c !is RecyclerView) tintTree(c, tint)
            }
        }
    }

    private fun renderToBitmap(d: Drawable): Bitmap {
        val w = 270
        val h = 540
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        d.setBounds(0, 0, w, h)
        d.draw(c)
        return bmp
    }

    /** assets/textures/cosmos-bg.jpg (Texture Agent), down-sampled to screen size. */
    private fun loadCosmosBitmap(): Bitmap? = runCatching {
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        assets.open("assets/textures/cosmos-bg.jpg").use { BitmapFactory.decodeStream(it, null, opts) }
        val target = maxOf(resources.displayMetrics.widthPixels, resources.displayMetrics.heightPixels)
        var sample = 1
        while (maxOf(opts.outWidth, opts.outHeight) / (sample * 2) >= target) sample *= 2
        val decode = BitmapFactory.Options().apply { inSampleSize = sample }
        assets.open("assets/textures/cosmos-bg.jpg").use { BitmapFactory.decodeStream(it, null, decode) }
    }.getOrNull()

    // ===================================================================== tabs
    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView(private: Boolean): WebView {
        val wv = WebView(this)
        if (private && WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
            // A separate WebView profile = separate cookies, storage and cache.
            ProfileStore.getInstance().getOrCreateProfile(PRIVATE_PROFILE)
            WebViewCompat.setProfile(wv, PRIVATE_PROFILE)
        }
        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            loadWithOverviewMode = true
            useWideViewPort = true
            builtInZoomControls = true
            displayZoomControls = false
            setSupportMultipleWindows(true)
            javaScriptCanOpenWindowsAutomatically = false
            mediaPlaybackRequiresUserGesture = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            safeBrowsingEnabled = true
            if (private) cacheMode = WebSettings.LOAD_NO_CACHE
        }
        wv.setBackgroundColor(Color.TRANSPARENT)
        CookieManager.getInstance().setAcceptThirdPartyCookies(wv, !config.ui.blockThirdPartyCookies)
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            // window.AHBAndroid exists only on our internal origin.
            WebViewCompat.addWebMessageListener(wv, "AHBAndroid", setOf(InternalPages.ORIGIN), bridge)
        }
        wv.setDownloadListener { url, userAgent, contentDisposition, mimetype, _ -> startDownload(url, userAgent, contentDisposition, mimetype, private) }
        wv.setFindListener { activeMatch, matches, done ->
            if (done) findCount.text = if (matches == 0) Strings["noMatches"] else "${activeMatch + 1}/$matches"
        }
        return wv
    }

    private fun destroyWebView(wv: WebView) {
        (wv.parent as? ViewGroup)?.removeView(wv)
        wv.stopLoading()
        wv.webChromeClient = null
        wv.destroy()
    }

    fun newTab(url: String, private: Boolean = false, activate: Boolean = true): BrowserTab {
        val tab = BrowserTab(nextTabId++, createWebView(private), private)
        wireTab(tab)
        val idx = tabs.indexOfFirst { it.id == activeId }
        tabs.add(if (idx >= 0) idx + 1 else tabs.size, tab)
        load(tab, url)
        if (activate || active == null) activate(tab)
        updateChrome()
        return tab
    }

    private fun activate(tab: BrowserTab) {
        active?.let { if (it !== tab) captureThumbnail(it) }
        activeId = tab.id
        webContainer.removeAllViews()
        (tab.webView.parent as? ViewGroup)?.removeView(tab.webView)
        webContainer.addView(tab.webView, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        closeFind()
        updateChrome()
    }

    fun closeTab(tab: BrowserTab) {
        val idx = tabs.indexOf(tab)
        if (idx < 0) return
        if (!tab.isPrivate && !tab.isInternal && tab.url.isNotEmpty()) closedUrls.addLast(tab.logicalUrl)
        if (closedUrls.size > 20) closedUrls.removeFirst()
        tabs.removeAt(idx)
        destroyWebView(tab.webView)
        if (tab.id == activeId) {
            activeId = -1
            tabs.getOrNull(minOf(idx, tabs.size - 1))?.let { activate(it) }
        }
        if (tab.isPrivate) deletePrivateProfileIfUnused()
        if (tabs.isEmpty()) newTab("ahb://newtab")
        switcherAdapter?.notifyDataSetChanged()
        updateChrome()
    }

    private fun deletePrivateProfileIfUnused() {
        if (tabs.any { it.isPrivate }) return
        // The profile can only be deleted once no WebView uses it; do it shortly after.
        main.postDelayed({
            if (tabs.none { it.isPrivate } && WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
                runCatching { ProfileStore.getInstance().deleteProfile(PRIVATE_PROFILE) }
            }
        }, 500)
    }

    fun tabForWebView(wv: WebView): BrowserTab? = tabs.firstOrNull { it.webView === wv }

    private fun load(tab: BrowserTab, url: String) {
        tab.errorUrl = null
        val target = if (url.startsWith("ahb://")) InternalPages.toLoadUrl(url, tab.isPrivate) else url
        tab.url = target
        val headers = if (config.ui.doNotTrack && target.startsWith("http")) mapOf("DNT" to "1", "Sec-GPC" to "1") else emptyMap()
        tab.webView.loadUrl(target, headers)
    }

    private fun resolveInput(input: String): String? =
        SearchEngines.resolve(input, config.ui.engine, config.ui.customTemplate)

    /** Navigates a tab (default: active) to omnibox-style input. */
    fun navigate(input: String, tab: BrowserTab?) {
        val url = resolveInput(input) ?: return
        val t = tab ?: active ?: return void(newTab(url))
        if (handleExternalScheme(url)) return
        load(t, url)
    }

    fun openInNewTab(input: String, private: Boolean) {
        val url = resolveInput(input) ?: return
        newTab(url, private)
    }

    private fun openInternal(page: String, hash: String? = null) {
        val existing = tabs.firstOrNull { InternalPages.pageOf(it.url) == page && it.isPrivate == (active?.isPrivate == true) }
        val url = "ahb://$page" + (hash?.let { "#$it" } ?: "")
        if (existing != null) {
            activate(existing)
            if (hash != null) load(existing, url)
        } else {
            newTab(url, private = active?.isPrivate == true)
        }
    }

    private fun submitOmnibox(text: String) {
        dismissSuggestions()
        omnibox.clearFocus()
        hideKeyboard()
        navigate(text, active)
        active?.webView?.requestFocus()
    }

    private fun wireTab(tab: BrowserTab) {
        tab.webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                assetLoader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                val fromInternal = InternalPages.isInternal(view.url)
                return when (uri.scheme?.lowercase()) {
                    "http", "https" -> {
                        // Web pages may not open the internal origin (only the browser itself does).
                        uri.host == InternalPages.HOST && !fromInternal && request.isForMainFrame
                    }
                    "ahb" -> {
                        if (fromInternal) load(tab, uri.toString())
                        true
                    }
                    "about", "data", "blob", "javascript" -> false
                    else -> {
                        handleExternalScheme(uri.toString())
                        true
                    }
                }
            }

            override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                if (!(tab.errorUrl != null && url.startsWith("data:"))) {
                    tab.url = url
                    tab.errorUrl = null
                }
                tab.loading = true
                tab.favicon = favicon
                if (tab.id == activeId) updateChrome()
            }

            override fun onPageFinished(view: WebView, url: String) {
                tab.loading = false
                if (!tab.isPrivate && config.ui.saveHistory && url.startsWith("http")) data.addHistory(url, view.title)
                if (tab.id == activeId) updateChrome()
            }

            override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
                if (tab.errorUrl == null || !url.startsWith("data:")) tab.url = url
                if (tab.id == activeId) updateChrome()
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (!request.isForMainFrame) return
                val failed = request.url.toString()
                tab.errorUrl = failed
                view.loadDataWithBaseURL(null, errorPage(failed, error.description?.toString().orEmpty(), error.errorCode), "text/html", "utf-8", failed)
            }

            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                // Replace the dead WebView instead of crashing the app.
                val url = tab.logicalUrl
                val wasActive = tab.id == activeId
                destroyWebView(view)
                tab.webView = createWebView(tab.isPrivate)
                wireTab(tab)
                load(tab, url.ifEmpty { "ahb://newtab" })
                if (wasActive) activate(tab)
                return true
            }
        }

        tab.webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, newProgress: Int) {
                tab.progress = newProgress
                if (tab.id == activeId) updateProgress()
            }

            override fun onReceivedTitle(view: WebView, title: String?) {
                tab.title = title.orEmpty()
                if (!tab.isPrivate && config.ui.saveHistory && tab.url.startsWith("http") && !title.isNullOrEmpty()) data.updateHistoryTitle(tab.url, title)
            }

            override fun onReceivedIcon(view: WebView, icon: Bitmap?) {
                tab.favicon = icon
            }

            override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
                if (!isUserGesture) return false // block unrequested popups
                val child = newTab("about:blank", tab.isPrivate)
                val transport = resultMsg.obj as? WebView.WebViewTransport ?: return false
                transport.webView = child.webView
                resultMsg.sendToTarget()
                return true
            }

            override fun onCloseWindow(window: WebView) {
                tabForWebView(window)?.let { closeTab(it) }
            }

            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                if (customView != null) return callback.onCustomViewHidden()
                customView = view
                customViewCallback = callback
                fullscreenContainer.addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
                fullscreenContainer.visibility = View.VISIBLE
                WindowInsetsControllerCompat(window, window.decorView).apply {
                    hide(WindowInsetsCompat.Type.systemBars())
                    systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                }
            }

            override fun onHideCustomView() = exitFullscreen()

            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                return try {
                    fileChooser.launch(params.createIntent())
                    true
                } catch (e: ActivityNotFoundException) {
                    fileCallback = null
                    false
                }
            }

            // v1: camera/mic/geolocation are denied (no runtime-permission flow yet).
            override fun onPermissionRequest(request: PermissionRequest) = request.deny()

            override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) =
                callback.invoke(origin, false, false)
        }
    }

    private fun exitFullscreen() {
        val v = customView ?: return
        fullscreenContainer.removeView(v)
        fullscreenContainer.visibility = View.GONE
        customView = null
        customViewCallback?.onCustomViewHidden()
        customViewCallback = null
        WindowInsetsControllerCompat(window, window.decorView).show(WindowInsetsCompat.Type.systemBars())
    }

    private fun errorPage(url: String, desc: String, code: Int): String {
        fun esc(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")
        return """<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
            <style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;color:#f4f6ff;
            background:radial-gradient(60% 50% at 20% 20%,#7b5cff55,transparent 70%),radial-gradient(50% 50% at 80% 80%,#3fe0ff33,transparent 70%),#070816}
            .c{margin:1rem;padding:1.6rem;border-radius:22px;background:rgba(26,30,78,.5);border:1px solid rgba(214,222,255,.16);
            box-shadow:inset 0 1px 0 rgba(255,255,255,.25)}h1{margin:0 0 .4rem;font-weight:600;font-size:1.3rem}p{opacity:.7;word-break:break-all}</style>
            <div class="c"><h1>${esc(Strings["loadError"])}</h1><p>${esc(url)}</p><p>${esc(desc)} ($code)</p></div>"""
    }

    private fun handleExternalScheme(url: String): Boolean {
        val lower = url.lowercase()
        if (lower.startsWith("http://") || lower.startsWith("https://") || lower.startsWith("ahb://") || lower.startsWith("about:")) return false
        try {
            val intent = if (lower.startsWith("intent:")) {
                Intent.parseUri(url, Intent.URI_INTENT_SCHEME).apply {
                    addCategory(Intent.CATEGORY_BROWSABLE)
                    component = null
                    selector = null
                }
            } else {
                Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE)
            }
            try {
                startActivity(intent)
            } catch (e: ActivityNotFoundException) {
                intent.getStringExtra("browser_fallback_url")?.takeIf { it.startsWith("http") }?.let { fb -> active?.let { load(it, fb) } }
            }
        } catch (e: Exception) {
            // malformed intent URI — ignore
        }
        return true
    }

    // ===================================================================== chrome state
    private fun starVisibility(): Int {
        val t = active ?: return View.GONE
        return if (!t.isInternal && t.url.startsWith("http") && t.errorUrl == null) View.VISIBLE else View.GONE
    }

    private fun updateProgress() {
        val t = active ?: return
        progress.progress = t.progress
        progress.visibility = if (t.progress in 1..99) View.VISIBLE else View.GONE
    }

    fun updateChrome() {
        if (!::omnibox.isInitialized) return
        val t = active
        if (!omnibox.hasFocus()) omnibox.setText(t?.let { if (it.isInternal) InternalPages.toDisplay(it.url) else InternalPages.toDisplay(it.logicalUrl) } ?: "")
        val ui = config.ui
        val (icon, tint) = when {
            t == null -> R.drawable.ic_ahb_search to fgDim
            t.isPrivate -> R.drawable.ic_ahb_mask to Color.rgb(214, 91, 255)
            t.isInternal -> R.drawable.ic_ahb_search to ui.accent
            t.logicalUrl.startsWith("https://") -> R.drawable.ic_ahb_lock to Color.rgb(63, 224, 160)
            t.logicalUrl.startsWith("http://") -> R.drawable.ic_ahb_unlock to Color.rgb(255, 184, 77)
            else -> R.drawable.ic_ahb_globe to fgDim
        }
        siteIcon.setImageResource(icon)
        siteIcon.imageTintList = ColorStateList.valueOf(tint)
        val bookmarked = t != null && data.findBookmark(t.url) != null
        starBtn.setImageResource(if (bookmarked) R.drawable.ic_ahb_star_filled else R.drawable.ic_ahb_star)
        starBtn.imageTintList = ColorStateList.valueOf(if (bookmarked) Color.rgb(255, 210, 90) else fg)
        if (!omnibox.hasFocus()) starBtn.visibility = starVisibility()
        toolButtons["back"]?.let { it.isEnabled = t?.webView?.canGoBack() == true; it.alpha = if (it.isEnabled) 1f else 0.35f }
        toolButtons["forward"]?.let { it.isEnabled = t?.webView?.canGoForward() == true; it.alpha = if (it.isEnabled) 1f else 0.35f }
        (toolButtons["reload"] as? ImageButton)?.setImageResource(if (t?.loading == true) R.drawable.ic_ahb_stop else R.drawable.ic_ahb_reload)
        tabCountView?.text = if (tabs.size > 99) ":D" else tabs.size.toString()
        updateProgress()
    }

    // ===================================================================== omnibox suggestions
    private data class Suggestion(val label: String, val go: String, val icon: Int)

    private fun updateSuggestions(text: String) {
        val q = text.trim()
        val seq = ++suggestSeq
        if (q.isEmpty()) return dismissSuggestions()
        val base = mutableListOf<Suggestion>()
        val c = SearchEngines.classify(q)
        if (c is SearchEngines.Input.Url) base += Suggestion(c.url, c.url, R.drawable.ic_ahb_globe)
        base += Suggestion(Strings.fmt("searchWith", SearchEngines.engineName(config.ui.engine, config.ui.language)) + ": " + q, "? $q", R.drawable.ic_ahb_search)
        val priv = active?.isPrivate == true
        if (!priv) {
            val hist = data.queryHistory(q, 3)
            for (i in 0 until hist.length()) {
                val h = hist.getJSONObject(i)
                base += Suggestion(h.optString("title").ifEmpty { h.optString("url") }, h.optString("url"), R.drawable.ic_ahb_history)
            }
        }
        showSuggestions(base)
        if (priv || !config.ui.suggestions) return
        main.postDelayed({
            if (seq != suggestSeq) return@postDelayed
            io.execute {
                val remote = bridge.fetchSuggestions(config.ui.engine, q)
                main.post {
                    if (seq == suggestSeq && omnibox.hasFocus()) {
                        showSuggestions((base + remote.map { Suggestion(it, "? $it", R.drawable.ic_ahb_search) }).distinctBy { it.go }.take(8))
                    }
                }
            }
        }, 150)
    }

    private fun showSuggestions(list: List<Suggestion>) {
        suggestions = list
        val popup = suggestPopup ?: ListPopupWindow(this).also { p ->
            p.anchorView = omniPanel
            p.isModal = false
            p.inputMethodMode = ListPopupWindow.INPUT_METHOD_NEEDED
            p.setBackgroundDrawable(getDrawable(R.drawable.bg_popup))
            p.setOnItemClickListener { _, _, pos, _ -> suggestions.getOrNull(pos)?.let { submitOmnibox(it.go) } }
            suggestPopup = p
        }
        popup.setAdapter(object : ArrayAdapter<Suggestion>(this, android.R.layout.simple_list_item_1, list) {
            override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
                val tv = (super.getView(position, convertView, parent) as TextView)
                val s = getItem(position)!!
                tv.text = s.label
                tv.setTextColor(Color.rgb(244, 246, 255))
                tv.maxLines = 1
                tv.ellipsize = android.text.TextUtils.TruncateAt.END
                tv.compoundDrawablePadding = dp(12)
                val d = getDrawable(s.icon)?.mutate()?.apply { setTint(Color.argb(190, 244, 246, 255)) }
                tv.setCompoundDrawablesRelativeWithIntrinsicBounds(d, null, null, null)
                return tv
            }
        })
        popup.width = omniPanel.width
        popup.height = ListPopupWindow.WRAP_CONTENT
        if (config.ui.addressBarBottom) {
            // Open upwards above the bottom omnibox.
            popup.verticalOffset = -(omniPanel.height + dp(64) * list.size.coerceAtMost(8)) - dp(8)
        } else {
            popup.verticalOffset = dp(6)
        }
        if (!popup.isShowing) popup.show() else popup.show()
    }

    private fun dismissSuggestions() {
        suggestSeq++
        suggestPopup?.dismiss()
    }

    private fun hideKeyboard() {
        (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(omnibox.windowToken, 0)
    }

    // ===================================================================== bookmarks / events
    private fun toggleBookmark() {
        val t = active ?: return
        if (t.isInternal || !t.url.startsWith("http")) return
        val existing = data.findBookmark(t.url)
        if (existing != null) data.removeBookmark(existing.optString("id")) else data.addBookmark(t.url, t.title)
        onBookmarksChanged()
    }

    fun onBookmarksChanged() {
        broadcastEvent("bookmarks", data.bookmarks().toString())
        updateChrome()
    }

    /** Pushes an event to every open internal page (window.__ahbNativeEvent). */
    fun broadcastEvent(name: String, jsonData: String) {
        val js = "window.__ahbNativeEvent && window.__ahbNativeEvent(${JSONObject.quote(name)}, $jsonData)"
        tabs.filter { it.isInternal }.forEach { it.webView.evaluateJavascript(js, null) }
    }

    // ===================================================================== menu
    private fun showMenu(anchor: View) {
        val t = active
        val popup = PopupMenu(this, anchor, Gravity.END)
        val m = popup.menu
        m.add(0, 1, 0, Strings["newTab"])
        m.add(0, 2, 1, Strings["newPrivate"])
        if (closedUrls.isNotEmpty()) m.add(0, 3, 2, Strings["reopen"])
        m.add(0, 4, 3, Strings["bookmarks"])
        m.add(0, 5, 4, Strings["history"])
        m.add(0, 6, 5, Strings["downloads"])
        if (t != null && !t.isInternal && t.url.startsWith("http")) {
            m.add(0, 7, 6, if (data.findBookmark(t.url) != null) Strings["removeBookmark"] else Strings["addBookmark"])
            m.add(0, 8, 7, Strings["find"])
            m.add(0, 9, 8, Strings["desktop"]).apply { isCheckable = true; isChecked = t.desktopMode }
            m.add(0, 10, 9, Strings["share"])
        }
        m.add(0, 11, 10, Strings["settings"])
        m.add(0, 12, 11, Strings["interface"])
        popup.setOnMenuItemClickListener { item ->
            when (item.itemId) {
                1 -> newTab("ahb://newtab")
                2 -> newTab("ahb://newtab", private = true)
                3 -> closedUrls.removeLastOrNull()?.let { newTab(it) }
                4 -> openInternal("bookmarks")
                5 -> openInternal("history")
                6 -> runCatching { startActivity(Intent(DownloadManager.ACTION_VIEW_DOWNLOADS)) }
                7 -> toggleBookmark()
                8 -> openFind()
                9 -> t?.let { toggleDesktop(it) }
                10 -> t?.let { share(it) }
                11 -> openInternal("settings")
                12 -> openInternal("settings", "layout")
            }
            true
        }
        popup.show()
    }

    private fun toggleDesktop(t: BrowserTab) {
        t.desktopMode = !t.desktopMode
        val s = t.webView.settings
        s.userAgentString = if (t.desktopMode) {
            WebSettings.getDefaultUserAgent(this).replace(Regex("\\(Linux; Android[^)]*\\)"), "(X11; Linux x86_64)").replace(" Mobile", "").replace("; wv", "")
        } else {
            null
        }
        t.webView.reload()
    }

    private fun share(t: BrowserTab) {
        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t.logicalUrl).putExtra(Intent.EXTRA_SUBJECT, t.title)
        startActivity(Intent.createChooser(send, Strings["share"]))
    }

    // ===================================================================== find in page
    private fun openFind() {
        findPanel.visibility = View.VISIBLE
        findInput.requestFocus()
        (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).showSoftInput(findInput, 0)
    }

    private fun closeFind() {
        if (!::findPanel.isInitialized || findPanel.visibility != View.VISIBLE) return
        findPanel.visibility = View.GONE
        findInput.setText("")
        active?.webView?.clearMatches()
        (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(findInput.windowToken, 0)
    }

    // ===================================================================== tab switcher
    private fun buildSwitcher() {
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(16), dp(8), dp(8), dp(8))
        }
        val title = TextView(this).apply {
            textSize = 20f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            tag = "switcherTitle"
        }
        header.addView(title, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        header.addView(iconButton(R.drawable.ic_ahb_mask, Strings["newPrivate"]) { hideSwitcher(); newTab("ahb://newtab", private = true) }, LinearLayout.LayoutParams(dp(48), dp(48)))
        header.addView(iconButton(R.drawable.ic_ahb_plus, Strings["newTab"]) { hideSwitcher(); newTab("ahb://newtab") }, LinearLayout.LayoutParams(dp(48), dp(48)))
        header.addView(iconButton(R.drawable.ic_ahb_close, "close") { hideSwitcher() }, LinearLayout.LayoutParams(dp(48), dp(48)))
        val list = RecyclerView(this).apply {
            layoutManager = GridLayoutManager(this@MainActivity, if (resources.configuration.screenWidthDp >= 600) 3 else 2)
            setPadding(dp(8), 0, dp(8), dp(16))
            clipToPadding = false
        }
        val adapter = TabSwitcherAdapter(
            tabs = { tabs },
            activeId = { activeId },
            style = { GlassStyle.from(config.ui, density) },
            onOpen = { hideSwitcher(); activate(it) },
            onClose = { closeTab(it); updateSwitcherTitle() },
        )
        list.adapter = adapter
        switcherAdapter = adapter
        // Swipe a card sideways to close the tab.
        ItemTouchHelper(object : ItemTouchHelper.SimpleCallback(0, ItemTouchHelper.LEFT or ItemTouchHelper.RIGHT) {
            override fun onMove(rv: RecyclerView, vh: RecyclerView.ViewHolder, target: RecyclerView.ViewHolder) = false
            override fun onSwiped(vh: RecyclerView.ViewHolder, direction: Int) {
                tabs.getOrNull(vh.bindingAdapterPosition)?.let { closeTab(it) }
                updateSwitcherTitle()
            }
        }).attachToRecyclerView(list)
        col.addView(header)
        col.addView(list, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        switcher.addView(col, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }

    private fun updateSwitcherTitle() {
        switcher.findViewWithTag<TextView>("switcherTitle")?.text = "${Strings["tabs"]} · ${tabs.size}"
    }

    private fun showSwitcher() {
        active?.let { captureThumbnail(it) }
        dismissSuggestions()
        updateSwitcherTitle()
        switcherAdapter?.notifyDataSetChanged()
        switcher.alpha = 0f
        switcher.visibility = View.VISIBLE
        switcher.animate().alpha(1f).setDuration(180).start()
    }

    private fun hideSwitcher() {
        switcher.animate().alpha(0f).setDuration(150).withEndAction { switcher.visibility = View.GONE }.start()
    }

    private fun captureThumbnail(t: BrowserTab) {
        val v = t.webView
        if (v.width == 0 || v.height == 0) return
        val scale = 0.4f
        val bmp = Bitmap.createBitmap((v.width * scale).toInt().coerceAtLeast(1), (v.height * scale).toInt().coerceAtLeast(1), Bitmap.Config.RGB_565)
        val c = Canvas(bmp)
        c.scale(scale, scale)
        c.translate(-v.scrollX.toFloat(), -v.scrollY.toFloat())
        runCatching { v.draw(c) }
        t.thumbnail = bmp
    }

    // ===================================================================== downloads & files
    private fun startDownload(url: String, userAgent: String?, contentDisposition: String?, mime: String?, private: Boolean) {
        if (!url.startsWith("http")) return toast("blob:/data: downloads are not supported yet")
        val name = URLUtil.guessFileName(url, contentDisposition, mime)
        val req = DownloadManager.Request(Uri.parse(url)).apply {
            setMimeType(mime)
            userAgent?.let { addRequestHeader("User-Agent", it) }
            if (!private) CookieManager.getInstance().getCookie(url)?.let { addRequestHeader("Cookie", it) }
            setTitle(name)
            setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
            } else {
                setDestinationInExternalFilesDir(this@MainActivity, Environment.DIRECTORY_DOWNLOADS, name)
            }
        }
        runCatching { (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).enqueue(req) }
            .onSuccess { toast(Strings.fmt("downloadStarted", name)) }
            .onFailure { toast(it.message ?: "download failed") }
    }

    /** Used by the settings page "Export JSON" (system create-document picker). */
    fun saveTextFile(name: String, text: String, mime: String, done: (Boolean) -> Unit) {
        pendingSave?.second?.invoke(false)
        pendingSave = text to done
        runCatching { createDocument.launch(name) }.onFailure {
            pendingSave = null
            done(false)
        }
    }

    // ===================================================================== session & data
    private fun saveSession() {
        val arr = JSONArray()
        tabs.filter { !it.isPrivate && it.logicalUrl.isNotEmpty() && !it.logicalUrl.startsWith("about:") }.forEach { arr.put(it.logicalUrl) }
        val idx = tabs.filter { !it.isPrivate }.indexOfFirst { it.id == activeId }
        getSharedPreferences("session", MODE_PRIVATE).edit()
            .putString("tabs", arr.toString())
            .putInt("active", idx.coerceAtLeast(0))
            .apply()
    }

    private fun restoreSession() {
        if (!config.ui.restoreTabs) return
        val prefs = getSharedPreferences("session", MODE_PRIVATE)
        val arr = runCatching { JSONArray(prefs.getString("tabs", "[]")) }.getOrDefault(JSONArray())
        val activeIdx = prefs.getInt("active", 0)
        for (i in 0 until arr.length()) newTab(arr.getString(i), activate = i == activeIdx)
    }

    private fun clearAllData() {
        data.clearHistory()
        android.webkit.WebStorage.getInstance().deleteAllData()
        CookieManager.getInstance().removeAllCookies(null)
        tabs.firstOrNull()?.webView?.clearCache(true)
        getSharedPreferences("session", MODE_PRIVATE).edit().clear().apply()
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()

    // ===================================================================== back navigation
    private val backCallback = object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
            when {
                customView != null -> exitFullscreen()
                switcher.visibility == View.VISIBLE -> hideSwitcher()
                suggestPopup?.isShowing == true -> dismissSuggestions()
                findPanel.visibility == View.VISIBLE -> closeFind()
                omnibox.hasFocus() -> {
                    omnibox.clearFocus()
                    hideKeyboard()
                }
                active?.webView?.canGoBack() == true -> active?.webView?.goBack()
                else -> moveTaskToBack(true)
            }
        }
    }

    @Suppress("UNUSED_PARAMETER")
    private fun void(any: Any?) = Unit

    companion object {
        private const val PRIVATE_PROFILE = "ahb-private"
    }
}
