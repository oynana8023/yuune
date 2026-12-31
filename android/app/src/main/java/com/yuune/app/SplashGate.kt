package com.yuune.app

import android.app.Activity
import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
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
import org.json.JSONObject
import kotlin.math.max

/**
 * 冷启动品牌过渡层。
 *
 * 系统启动窗口（windowBackground / SplashScreen）只能引用编译期资源，无法随用户
 * 自定义的 Logo 变化。因此在 Activity 创建后立即在窗口最上层铺一层过渡视图：
 * 背景是「上次退出时保存的背景主题」对应的随包插画（CENTER_CROP 铺满，与首屏
 * 无缝衔接，不再是没有任何背景的纯色），中央叠当前 Logo（含自定义图片）；
 * 等 React 首屏就绪（hideBrandSplash）后移除。
 * 首次启动没有存档、主题为 none 或插画资源缺失时，退回 Logo 主色纯背景。
 */
object SplashGate {
    private const val LOGO_DP = 84f
    private const val CORNER_RADIUS_RATIO = 0.23f
    private const val FALLBACK_HIDE_MS = 6000L

    /** 设置存储：与 JS 侧 STORAGE_KEYS.settings / storageSet 的 SharedPreferences 同源 */
    private const val STORE_PREFS = "yuune_store"
    private const val SETTINGS_KEY = "yuune.settings.v1"

    /** 与 src/design/backdrop/BackdropArt.ts 的六套主题保持一致 */
    private val ART_THEMES = setOf(
        "snow", "sakura", "maple", "rain", "firefly", "meteor",
    )

    private var overlay: View? = null
    private var booted = false

    /** 在 Activity 窗口最上层显示启动过渡层（仅首次启动显示）。 */
    fun show(activity: Activity) {
        if (booted || overlay != null) {
            return
        }
        try {
            val root = activity.window?.decorView as? ViewGroup ?: return
            val density = activity.resources.displayMetrics.density
            val sizePx = (LOGO_DP * density).toInt().coerceAtLeast(1)
            val container = FrameLayout(activity).apply {
                // 先铺 Logo 主色兜底，插画缺失时也不会出现白屏
                setBackgroundColor(Branding.backgroundColor(activity))
                isClickable = false
            }
            val backdrop = backdropBitmap(activity)
            if (backdrop != null) {
                val bg = ImageView(activity).apply {
                    setImageBitmap(backdrop)
                    scaleType = ImageView.ScaleType.CENTER_CROP
                }
                container.addView(
                    bg,
                    ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    ),
                )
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

    /**
     * 上次退出时保存的背景主题插画。
     * 读取 JS 持久化的设置 JSON（appearance.backdropTheme + themeMode），
     * 映射到 Metro 打包进 drawable 的 src_assets_backdrop_{theme}_{mode} 资源；
     * themeMode 为 system 时按系统深浅色解析。
     */
    private fun backdropBitmap(activity: Activity): Bitmap? {
        return try {
            val prefs = activity.applicationContext
                .getSharedPreferences(STORE_PREFS, Context.MODE_PRIVATE)
            val raw = prefs.getString(SETTINGS_KEY, null) ?: return null
            val appearance = JSONObject(raw).optJSONObject("appearance") ?: return null
            val theme = appearance.optString("backdropTheme", "")
            if (theme !in ART_THEMES) {
                return null
            }
            val mode = when (appearance.optString("themeMode", "system")) {
                "dark" -> "dark"
                "light" -> "light"
                else ->
                    if ((activity.resources.configuration.uiMode and
                            Configuration.UI_MODE_NIGHT_MASK) ==
                        Configuration.UI_MODE_NIGHT_YES
                    ) {
                        "dark"
                    } else {
                        "light"
                    }
            }
            val res = activity.resources
            val id = res.getIdentifier(
                "src_assets_backdrop_${theme}_${mode}",
                "drawable",
                activity.packageName,
            )
            if (id == 0) {
                return null
            }
            BitmapFactory.decodeResource(res, id)
        } catch (_: Throwable) {
            null
        }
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
