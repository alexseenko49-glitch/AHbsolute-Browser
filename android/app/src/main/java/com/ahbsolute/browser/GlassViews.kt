package com.ahbsolute.browser

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.Shader
import android.graphics.drawable.Drawable
import android.os.Build
import android.util.AttributeSet
import android.view.View
import android.view.ViewOutlineProvider
import android.widget.FrameLayout
import androidx.core.graphics.ColorUtils
import kotlin.math.max

/** Visual parameters of a Liquid Glass surface (derived from UiConfig). */
data class GlassStyle(
    val enabled: Boolean,
    val dark: Boolean,
    val alpha: Float,
    val tint: Int,
    val tintStrength: Float,
    val specular: Float,
    val radiusPx: Float,
    val blurPx: Float,
    val accent: Int,
) {
    companion object {
        fun from(c: UiConfig, density: Float, radiusScale: Float = 1f) = GlassStyle(
            enabled = c.glassEnabled,
            dark = c.dark,
            alpha = c.glassAlpha,
            tint = c.tint,
            tintStrength = c.tintStrength,
            specular = c.specular,
            radiusPx = c.cornerRadius * density * radiusScale,
            blurPx = c.blur * density,
            accent = c.accent,
        )
    }
}

/**
 * Draws the glass surface: tinted translucent fill, top sheen and a 1px
 * diagonal light rim (white → transparent → cyan), matching base.css `.glass`.
 */
class GlassDrawable(private val density: Float) : Drawable() {
    var spec: GlassStyle? = null
        set(value) {
            field = value
            invalidateSelf()
        }

    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val sheen = Paint(Paint.ANTI_ALIAS_FLAG)
    private val rim = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val rect = RectF()

    override fun draw(canvas: Canvas) {
        val s = spec ?: return
        val b = bounds
        rect.set(b.left.toFloat(), b.top.toFloat(), b.right.toFloat(), b.bottom.toFloat())
        val r = s.radiusPx
        val surface = if (s.dark) Color.rgb(26, 30, 78) else Color.WHITE
        val solid = if (s.dark) Color.rgb(20, 23, 58) else Color.WHITE

        val base = if (s.enabled) {
            val mixed = ColorUtils.blendARGB(surface, s.tint, s.tintStrength)
            ColorUtils.setAlphaComponent(mixed, (255 * (s.alpha + s.tintStrength * 0.3f).coerceAtMost(1f)).toInt())
        } else {
            solid
        }
        fill.color = base
        canvas.drawRoundRect(rect, r, r, fill)
        if (!s.enabled) return

        // Top sheen.
        sheen.shader = LinearGradient(
            0f, rect.top, 0f, rect.top + rect.height() * 0.6f,
            intArrayOf(Color.argb((255 * s.specular * 0.13f).toInt(), 255, 255, 255), Color.TRANSPARENT),
            null, Shader.TileMode.CLAMP,
        )
        canvas.drawRoundRect(rect, r, r, sheen)

        // Light rim.
        val w = density
        rim.strokeWidth = w
        rim.shader = LinearGradient(
            rect.left, rect.top, rect.right, rect.bottom,
            intArrayOf(
                Color.argb((255 * s.specular * 0.7f).toInt(), 255, 255, 255),
                Color.argb((255 * s.specular * 0.12f).toInt(), 255, 255, 255),
                Color.TRANSPARENT,
                ColorUtils.setAlphaComponent(s.accent, (255 * s.specular * 0.25f).toInt()),
                Color.argb((255 * s.specular * 0.45f).toInt(), 63, 224, 255),
            ),
            floatArrayOf(0f, 0.28f, 0.5f, 0.78f, 1f), Shader.TileMode.CLAMP,
        )
        val inset = w / 2
        rect.inset(inset, inset)
        canvas.drawRoundRect(rect, r - inset, r - inset, rim)
    }

    override fun setAlpha(alpha: Int) {}
    override fun setColorFilter(colorFilter: ColorFilter?) {}
    @Deprecated("Deprecated in Java")
    override fun getOpacity(): Int = PixelFormat.TRANSLUCENT
}

/**
 * Draws a background bitmap in *window* coordinates, so that inside a glass
 * panel it lines up with the real backdrop; blurred with RenderEffect on
 * Android 12+ (API 31). On older devices it is not drawn at all and the panel
 * simply stays translucent over the sharp backdrop (graceful fallback).
 */
class BackdropView @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null) : View(context, attrs) {
    var bitmap: Bitmap? = null
        set(value) {
            field = value
            invalidate()
        }
    private val loc = IntArray(2)
    private val m = Matrix()
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)

    fun setBlur(radiusPx: Float, enabled: Boolean) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            setRenderEffect(if (enabled && radiusPx > 0.5f) RenderEffect.createBlurEffect(radiusPx, radiusPx, Shader.TileMode.CLAMP) else null)
            visibility = if (enabled) VISIBLE else INVISIBLE
        } else {
            visibility = GONE
        }
    }

    override fun onDraw(canvas: Canvas) {
        val b = bitmap ?: return
        val root = rootView
        if (root.width == 0 || root.height == 0) return
        getLocationInWindow(loc)
        val scale = max(root.width.toFloat() / b.width, root.height.toFloat() / b.height)
        val dx = (root.width - b.width * scale) / 2f - loc[0]
        val dy = (root.height - b.height * scale) / 2f - loc[1]
        m.setScale(scale, scale)
        m.postTranslate(dx, dy)
        canvas.drawBitmap(b, m, paint)
    }
}

/**
 * A rounded Liquid Glass container: [BackdropView] (blurred backdrop) +
 * [GlassDrawable] surface layer + the panel's own content on top.
 */
class GlassPanel @JvmOverloads constructor(context: Context, attrs: AttributeSet? = null) : FrameLayout(context, attrs) {
    private val density = resources.displayMetrics.density
    val backdrop = BackdropView(context)
    private val surface = View(context)
    private val glass = GlassDrawable(density)
    private var radius = 14 * density

    init {
        addView(backdrop, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        surface.background = glass
        addView(surface, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        clipToOutline = true
        outlineProvider = object : ViewOutlineProvider() {
            override fun getOutline(view: View, outline: Outline) {
                outline.setRoundRect(0, 0, view.width, view.height, radius)
            }
        }
        elevation = 6 * density
    }

    fun apply(style: GlassStyle, backdropBitmap: Bitmap?) {
        radius = style.radiusPx
        glass.spec = style
        backdrop.bitmap = backdropBitmap
        backdrop.setBlur(style.blurPx, style.enabled)
        invalidateOutline()
        surface.invalidate()
    }

    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
        super.onLayout(changed, left, top, right, bottom)
        if (changed) backdrop.invalidate()
    }
}
