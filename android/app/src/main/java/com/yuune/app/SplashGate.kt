package com.yuune.app

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import kotlin.math.max

/**
 * 冷启动品牌过渡层。
 *
 * 系统启动窗口（windowBackground / SplashScreen）只能引用编译期资源，无法随用户
 * 自定义的 Logo 变化。因此在 Activity 创建后立即在窗口最上层铺一层「当前 Logo 主色
 * 背景 + 当前 Logo」的过渡视图，等 React 首屏就绪（hideBrandSplash）后移除；
 * 这样启动页看到的始终是当前选择的 Logo（含自定义图片），而不是写死的旧图标。
 */
object SplashGate {
    private const val LOGO_DP = 84f
    private const val CORNER_RADIUS_RATIO = 0.23f
    private const val FALLBACK_HIDE_MS = 6000L

    private var overlay: View? = null
    private var booted = false

    /** 在 Activity 窗口最上层显示启动 Logo 过渡层（仅首次启动显示）。 */
    fun show(activity: Activity) {
        if (booted || overlay != null) {
            return
        }
        try {
            val root = activity.window?.decorView as? ViewGroup ?: return
            val density = activity.resources.displayMetrics.density
            val sizePx = (LOGO_DP * density).toInt().coerceAtLeast(1)
            val background = Branding.backgroundColor(activity)
            val container = FrameLayout(activity).apply {
                setBackgroundColor(background)
                isClickable = false
            }
            val logo = Branding.sourceBitmap(activity)?.let { rounded(it, sizePx) }
            if (logo != null) {
                val image = ImageView(activity).apply {
                    setImageBitmap(logo)
                    scaleType = ImageView.ScaleType.FIT_CENTER
                }
                container.addView(
                    image,
                    FrameLayout.LayoutParams(sizePx, sizePx, Gravity.CENTER),
                )
            }
            root.addView(
                container,
                ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                ),
            )
            overlay = container
            container.postDelayed({ hide() }, FALLBACK_HIDE_MS)
        } catch (_: Throwable) {
            // 过渡层失败不能影响正常启动
        }
    }

    /** React 首屏已渲染，移除过渡层。可从任意线程调用。 */
    fun hide() {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            Handler(Looper.getMainLooper()).post { hide() }
            return
        }
        booted = true
        val view = overlay ?: return
        overlay = null
        (view.parent as? ViewGroup)?.removeView(view)
    }

    private fun rounded(source: Bitmap, sizePx: Int): Bitmap? {
        return try {
            val output = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(output)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
            val shader = BitmapShader(source, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
            val scale = sizePx.toFloat() / max(source.width, source.height)
            val matrix = Matrix().apply {
                setScale(scale, scale)
                postTranslate(
                    (sizePx - source.width * scale) / 2f,
                    (sizePx - source.height * scale) / 2f,
                )
            }
            shader.setLocalMatrix(matrix)
            paint.shader = shader
            val radius = sizePx * CORNER_RADIUS_RATIO
            canvas.drawRoundRect(RectF(0f, 0f, sizePx.toFloat(), sizePx.toFloat()), radius, radius, paint)
            output
        } catch (_: Throwable) {
            null
        }
    }
}
