package com.ahbsolute.browser

import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Outline
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView

/** Grid of tab cards (thumbnail + title + close) shown by the tabs button. */
class TabSwitcherAdapter(
    private val tabs: () -> List<BrowserTab>,
    private val activeId: () -> Int,
    private val style: () -> GlassStyle,
    private val onOpen: (BrowserTab) -> Unit,
    private val onClose: (BrowserTab) -> Unit,
) : RecyclerView.Adapter<TabSwitcherAdapter.Holder>() {

    class Holder(
        val card: FrameLayout,
        val glass: GlassDrawable,
        val icon: ImageView,
        val title: TextView,
        val close: ImageButton,
        val thumb: ImageView,
        val ring: View,
    ) : RecyclerView.ViewHolder(card)

    init {
        setHasStableIds(true)
    }

    override fun getItemId(position: Int): Long = tabs()[position].id.toLong()

    override fun getItemCount(): Int = tabs().size

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): Holder {
        val ctx = parent.context
        val d = ctx.resources.displayMetrics.density
        val dp = { v: Int -> (v * d).toInt() }

        val card = FrameLayout(ctx).apply {
            layoutParams = RecyclerView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(224)).apply { setMargins(dp(6), dp(6), dp(6), dp(6)) }
            clipToOutline = true
            elevation = 6 * d
        }
        val glass = GlassDrawable(d)
        card.background = glass
        val column = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        val header = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(10), dp(4), dp(2), dp(2))
        }
        val icon = ImageView(ctx).apply { layoutParams = LinearLayout.LayoutParams(dp(16), dp(16)) }
        val title = TextView(ctx).apply {
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dp(8) }
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            textSize = 13f
        }
        val close = ImageButton(ctx).apply {
            layoutParams = LinearLayout.LayoutParams(dp(40), dp(40))
            setImageResource(R.drawable.ic_ahb_close)
            background = null
            contentDescription = "close"
        }
        header.addView(icon)
        header.addView(title)
        header.addView(close)
        val thumb = ImageView(ctx).apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f).apply { setMargins(dp(6), 0, dp(6), dp(6)) }
            scaleType = ImageView.ScaleType.CENTER_CROP
            clipToOutline = true
            outlineProvider = object : ViewOutlineProvider() {
                override fun getOutline(view: View, outline: Outline) = outline.setRoundRect(0, 0, view.width, view.height, 12 * d)
            }
            setBackgroundColor(Color.argb(40, 255, 255, 255))
        }
        column.addView(header)
        column.addView(thumb)
        card.addView(column, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        val ring = View(ctx)
        card.addView(ring, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        return Holder(card, glass, icon, title, close, thumb, ring)
    }

    override fun onBindViewHolder(h: Holder, position: Int) {
        val tab = tabs()[position]
        val s = style()
        val d = h.card.resources.displayMetrics.density
        h.glass.spec = s.copy(radiusPx = 18 * d)
        h.card.outlineProvider = object : ViewOutlineProvider() {
            override fun getOutline(view: View, outline: Outline) = outline.setRoundRect(0, 0, view.width, view.height, 18 * d)
        }
        val fg = if (s.dark) Color.rgb(244, 246, 255) else Color.rgb(21, 23, 58)
        h.title.setTextColor(fg)
        h.title.text = tab.displayTitle()
        h.close.imageTintList = ColorStateList.valueOf(fg)
        when {
            tab.isPrivate -> {
                h.icon.setImageResource(R.drawable.ic_ahb_mask)
                h.icon.imageTintList = ColorStateList.valueOf(Color.rgb(214, 91, 255))
            }
            tab.favicon != null -> {
                h.icon.imageTintList = null
                h.icon.setImageBitmap(tab.favicon)
            }
            else -> {
                h.icon.setImageResource(R.drawable.ic_ahb_globe)
                h.icon.imageTintList = ColorStateList.valueOf(fg)
            }
        }
        if (tab.thumbnail != null) h.thumb.setImageBitmap(tab.thumbnail) else h.thumb.setImageDrawable(null)
        val active = tab.id == activeId()
        h.ring.background = if (active || tab.isPrivate) {
            GradientDrawable().apply {
                cornerRadius = 18 * d
                setStroke((2 * d).toInt(), if (active) s.accent else Color.argb(150, 214, 91, 255))
            }
        } else {
            null
        }
        h.card.setOnClickListener { onOpen(tab) }
        h.close.setOnClickListener { onClose(tab) }
    }
}
