package com.yuune.app

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.Icon
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import com.yuune.app.playback.PlaybackService
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * 应用 Logo（品牌标志）单一数据源。
 *
 * 来源：内置「白底黑猫 / 暗夜白猫 / 樱粉 / 薄荷 / 暖金 / 暮蓝」六套图片，
 * 以及用户在设置里选的自定义图片（保存到 filesDir/brand/custom-logo.png）。
 * 任何地方都通过这里读取当前 Logo：应用内由 JS 的 BrandLogo 读取设置展示，
 * 通知栏小图标（剪影）、大图标 / 封面占位 / 角标（圆角徽章）由这里统一生成缓存，
 * 切换后调用 PlaybackService.refreshBranding() 立即刷新通知。
 *
 * 桌面图标：Android 不允许运行时把任意图片写入 APK 的图标资源，只能通过清单里
 * 预置的 activity-alias 切换（与阅读3.0 等应用同一方案）。六套内置图标各有自己的
 * 别名，可立即切换桌面主图标；自定义图片则以桌面快捷方式（ShortcutManager）呈现。
 */
object Branding {
    const val KIND_LIGHT = "light"
    const val KIND_DARK = "dark"
    const val KIND_SAKURA = "sakura"
    const val KIND_MINT = "mint"
    const val KIND_AMBER = "amber"
    const val KIND_MIDNIGHT = "midnight"
    const val KIND_CUSTOM = "custom"

    /** 全部内置图标（不含自定义），顺序即设置页展示顺序。 */
    val BUILTIN_KINDS = listOf(
        KIND_LIGHT,
        KIND_DARK,
        KIND_SAKURA,
        KIND_MINT,
        KIND_AMBER,
        KIND_MIDNIGHT,
    )

    private const val ALIAS_LIGHT = "com.yuune.app.LauncherLight"
    private const val ALIAS_DARK = "com.yuune.app.LauncherDark"

    /** 所有可作为桌面入口的图标别名（含兜底别名）。 */
    private val LAUNCHER_ALIASES = listOf(
        ALIAS_LIGHT to KIND_LIGHT,
        ALIAS_DARK to KIND_DARK,
        "com.yuune.app.LauncherSakura" to KIND_SAKURA,
        "com.yuune.app.LauncherMint" to KIND_MINT,
        "com.yuune.app.LauncherAmber" to KIND_AMBER,
        "com.yuune.app.LauncherMidnight" to KIND_MIDNIGHT,
    )

    const val MAX_SOURCE = 512
    private const val BADGE_SIZE = 192
    private const val SMALL_SIZE = 96
    private const val PREFS = "yuune_store"
    private const val KEY_KIND = "brand_logo_kind"
    private const val KEY_PATH = "brand_logo_path"
    private const val CORNER_RADIUS_RATIO = 0.23f
    private const val BRAND_DIR = "brand"
    private const val SHORTCUT_ID = "yuune_brand_logo"

    private val lock = Any()
    private var cacheKey: String? = null
    private var source: Bitmap? = null
    private var badge: Bitmap? = null
    private var small: Bitmap? = null

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** 默认 Logo：暮蓝（与 JS 侧 DEFAULT_SETTINGS.branding.logo 保持一致）。 */
    const val DEFAULT_KIND = KIND_MIDNIGHT

    fun currentKind(context: Context): String {
        val value = prefs(context).getString(KEY_KIND, DEFAULT_KIND) ?: DEFAULT_KIND
        return if (isSupportedKind(value)) value else DEFAULT_KIND
    }

    private fun isSupportedKind(kind: String?): Boolean =
        kind == KIND_CUSTOM || (kind != null && BUILTIN_KINDS.contains(kind))

    fun currentPath(context: Context): String? = prefs(context).getString(KEY_PATH, null)

    /** 由 JS 设置同步调用（工作线程）：记录选择并重建尺寸缓存，随后刷新通知栏。 */
    fun apply(context: Context, kind: String, path: String?): Boolean {
        val app = context.applicationContext
        val requested = if (isSupportedKind(kind)) kind else DEFAULT_KIND
        val validPath = path?.takeIf { it.isNotBlank() && File(it).isFile }
        val finalKind = if (requested == KIND_CUSTOM && validPath == null) DEFAULT_KIND else requested
        prefs(app).edit()
            .putString(KEY_KIND, finalKind)
            .putString(KEY_PATH, if (finalKind == KIND_CUSTOM) validPath else null)
            .apply()
        invalidate()
        ensureLoaded(app)
        syncLauncherIcon(app)
        syncCustomShortcut(app)
        PlaybackService.refreshBranding()
        return true
    }

    /** 清空本地数据时恢复默认 Logo 并删除自行上传的图片，避免隐私残留。 */
    fun clearCustom(context: Context) {
        apply(context, DEFAULT_KIND, null)
        removeCustomShortcut(context)
        val dir = File(context.applicationContext.filesDir, BRAND_DIR)
        dir.listFiles()?.forEach { file ->
            if (file.name.startsWith("custom-logo.")) {
                file.delete()
            }
        }
    }

    /** 进程启动时按持久化选择校正桌面图标别名（不弹快捷方式确认框）。 */
    fun syncLauncherIcon(context: Context) {
        updateLauncherIcon(context.applicationContext)
    }

    /**
     * 切换桌面 launcher 图标（activity-alias）。
     *
     * Android 不允许运行时替换 APK 内已编译的图标资源，唯一标准做法就是
     * 在 Manifest 里预置多个 activity-alias，各自绑定不同图标，再通过
     * PackageManager.setComponentEnabledSetting 启用目标别名。
     * 这样桌面图标、系统媒体通知卡片封面右下角的应用角标、锁屏都会一起刷新。
     * 自定义图片按明暗自动选用最接近的内置别名作为系统层兜底。
     */
    private fun updateLauncherIcon(context: Context) {
        val kind = currentKind(context)
        // 自定义图片无法写入 APK 图标资源，桌面主图标按图片明暗回退到最接近的内置别名；
        // 自定义图片本身通过桌面快捷方式呈现（见 requestPinCustomShortcut）。
        val targetKind = if (kind == KIND_CUSTOM) {
            if (prefersDark(context)) KIND_DARK else KIND_LIGHT
        } else {
            kind
        }
        val fallbackAlias = LAUNCHER_ALIASES
            .firstOrNull { it.second == DEFAULT_KIND }?.first ?: ALIAS_LIGHT
        val target = LAUNCHER_ALIASES.firstOrNull { it.second == targetKind }?.first ?: fallbackAlias
        val pm = context.packageManager
        // 先启用目标，再禁用其余，避免切换瞬间桌面出现图标空档
        val ordered = listOf(target) + LAUNCHER_ALIASES.map { it.first }.filter { it != target }
        for (alias in ordered) {
            val state = if (alias == target) {
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED
            } else {
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED
            }
            try {
                pm.setComponentEnabledSetting(
                    ComponentName(context.packageName, alias),
                    state,
                    PackageManager.DONT_KILL_APP,
                )
            } catch (_: Exception) {
                // 个别 ROM 限制别名切换时，不影响应用内与通知栏 Logo
            }
        }
    }

    /** 当前 Logo 是否偏暗色，供启动画面与桌面图标别名共用同一判断。 */
    fun prefersDark(context: Context): Boolean {
        val app = context.applicationContext
        val kind = currentKind(app)
        val path = currentPath(app)
        return kind == KIND_DARK || kind == KIND_MIDNIGHT ||
            (kind == KIND_CUSTOM && path != null && isDarkImage(path))
    }

    /** 当前 Logo 的主背景色（取原图四角平均色），冷启动与启动过渡层共用。 */
    fun backgroundColor(context: Context): Int {
        val fallback = if (prefersDark(context)) Color.rgb(11, 11, 13) else Color.WHITE
        val source = sourceBitmap(context) ?: return fallback
        return try {
            val points = arrayOf(
                2 to 2,
                source.width - 3 to 2,
                2 to source.height - 3,
                source.width - 3 to source.height - 3,
            )
            var r = 0
            var g = 0
            var b = 0
            var opaque = 0
            for ((x, y) in points) {
                val c = source.getPixel(x.coerceIn(0, source.width - 1), y.coerceIn(0, source.height - 1))
                if (Color.alpha(c) < 128) continue
                r += Color.red(c)
                g += Color.green(c)
                b += Color.blue(c)
                opaque += 1
            }
            // 透明底的自定义图片（四角全透明）无法取色，按明暗回退
            if (opaque < 2) fallback else Color.rgb(r / opaque, g / opaque, b / opaque)
        } catch (_: Throwable) {
            fallback
        }
    }

    private fun isDarkImage(path: String): Boolean {
        return try {
            val decoded = BitmapFactory.decodeFile(path) ?: return false
            val small = Bitmap.createScaledBitmap(decoded, 24, 24, true)
            if (small !== decoded) decoded.recycle()
            var sum = 0f
            var count = 0
            for (y in 0 until small.height) {
                for (x in 0 until small.width) {
                    val c = small.getPixel(x, y)
                    if (Color.alpha(c) < 64) continue
                    sum += 0.299f * Color.red(c) + 0.587f * Color.green(c) + 0.114f * Color.blue(c)
                    count += 1
                }
            }
            small.recycle()
            count > 0 && sum / count < 110f
        } catch (_: Throwable) {
            false
        }
    }

    /**
     * 若用户已把自定义图标固定到桌面，则静默更新其图标使其始终跟随当前 Logo；
     * 不在启动时自动弹「添加到桌面」确认框 —— 只在设置页选中自定义图片或点击
     * 「添加到桌面」时请求固定（见 requestPinCustomShortcut）。
     * 系统桌面主图标不能用运行时 Bitmap 直接替换，快捷方式是让用户自定义图片
     * 真正出现在桌面的唯一官方途径。
     */
    private fun syncCustomShortcut(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return
        Handler(Looper.getMainLooper()).post {
            try {
                val manager = context.getSystemService(ShortcutManager::class.java) ?: return@post
                val badge = badgeBitmap(context) ?: return@post
                val shortcut = buildCustomShortcut(context, badge)
                // 已固定到桌面时让快捷方式图标始终跟随当前 Logo
                val pinned = manager.pinnedShortcuts.any { it.id == SHORTCUT_ID }
                if (pinned) {
                    manager.updateShortcuts(listOf(shortcut))
                }
            } catch (_: Exception) {
                // 桌面不支持固定快捷方式时，应用内与通知栏 Logo 仍然生效
            }
        }
    }

    private fun buildCustomShortcut(
        context: Context,
        badge: Bitmap,
    ): ShortcutInfo {
        val intent = Intent(Intent.ACTION_MAIN).apply {
            setClass(context, MainActivity::class.java)
            addCategory(Intent.CATEGORY_LAUNCHER)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        return ShortcutInfo.Builder(context, SHORTCUT_ID)
            .setShortLabel("予音")
            .setLongLabel("予音")
            .setIcon(Icon.createWithBitmap(badge))
            .setIntent(intent)
            .build()
    }

    /**
     * 把当前自定义 Logo 固定成桌面快捷方式（由设置页按钮显式触发）。
     * 返回 true 表示系统已弹出/完成固定，false 表示当前桌面不支持或没有自定义图片。
     */
    fun requestPinCustomShortcut(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
        if (currentKind(context) != KIND_CUSTOM) return false
        return try {
            val manager = context.getSystemService(ShortcutManager::class.java) ?: return false
            if (!manager.isRequestPinShortcutSupported) return false
            val badge = badgeBitmap(context) ?: return false
            val shortcut = buildCustomShortcut(context, badge)
            manager.requestPinShortcut(shortcut, null)
        } catch (_: Exception) {
            false
        }
    }

    /** 移除曾经固定的自定义图标快捷方式（清空数据时调用）。 */
    private fun removeCustomShortcut(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return
        Handler(Looper.getMainLooper()).post {
            try {
                val manager = context.getSystemService(ShortcutManager::class.java) ?: return@post
                val pinned = manager.pinnedShortcuts.filter { it.id == SHORTCUT_ID }
                if (pinned.isEmpty()) return@post
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    manager.removeLongLivedShortcuts(pinned.map { it.id })
                } else {
                    // Android 11 以下无法移除已固定的快捷方式，只能禁用其入口
                    manager.disableShortcuts(pinned.map { it.id }, "已在应用内移除自定义图标")
                }
            } catch (_: Exception) {
                // 忽略：桌面不支持或快捷方式已被用户移除
            }
        }
    }

    /**
     * 把当前 Logo 徽章合成到专辑封面右下角，供走「系统媒体模板」的通知使用。
     * 这样即便系统媒体卡片右下角叠加的是应用图标，也能保证显示的始终是
     * 当前所选 Logo（含自定义图片），而不是写死的旧图标。
     */
    fun coverWithBadge(context: Context, cover: Bitmap): Bitmap? {
        val badge = badgeBitmap(context) ?: return null
        return try {
            val out = cover.copy(Bitmap.Config.ARGB_8888, true)
            val canvas = Canvas(out)
            val side = minOf(out.width, out.height)
            val badgeSize = (side * 0.30f).toInt().coerceAtLeast(1)
            val padding = (side * 0.04f).toInt()
            val left = out.width - badgeSize - padding
            val top = out.height - badgeSize - padding
            val radius = badgeSize * CORNER_RADIUS_RATIO
            val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
            canvas.drawRoundRect(
                RectF(left - 2f, top - 2f, left + badgeSize + 2f, top + badgeSize + 2f),
                radius,
                radius,
                ringPaint,
            )
            canvas.drawBitmap(
                badge,
                Rect(0, 0, badge.width, badge.height),
                RectF(left.toFloat(), top.toFloat(), (left + badgeSize).toFloat(), (top + badgeSize).toFloat()),
                Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG),
            )
            out
        } catch (_: Throwable) {
            null
        }
    }

    /** 当前 Logo 原图（512 方图）。 */
    fun sourceBitmap(context: Context): Bitmap? {
        ensureLoaded(context)
        return source
    }

    /** 圆角方形徽章（通知大图标 / 封面占位 / 角标）。 */
    fun badgeBitmap(context: Context): Bitmap? {
        ensureLoaded(context)
        return badge
    }

    /** 通知栏单色小图标剪影（白 + alpha，系统负责着色）。 */
    fun smallBitmap(context: Context): Bitmap? {
        ensureLoaded(context)
        return small
    }

    private fun invalidate() {
        synchronized(lock) {
            cacheKey = null
            source = null
            badge = null
            small = null
        }
    }

    private fun keyOf(context: Context): String {
        val kind = currentKind(context)
        val path = currentPath(context)
        val stamp = if (kind == KIND_CUSTOM && path != null) File(path).lastModified() else 0L
        return "$kind|${path ?: ""}|$stamp"
    }

    private fun ensureLoaded(context: Context) {
        val app = context.applicationContext
        val key = keyOf(app)
        synchronized(lock) {
            if (key == cacheKey && source != null) {
                return
            }
            val kind = currentKind(app)
            val path = currentPath(app)
            val loaded = loadSource(app, kind, path) ?: loadSource(app, DEFAULT_KIND, null)
            cacheKey = key
            source = loaded
            badge = loaded?.let { roundedBadge(it, BADGE_SIZE) }
            // 自定义复杂照片提取的剪影可能近乎全透明或全白（通知栏变成空白块/白块），
            // 只在有效像素比例合理时采用，否则回退内置剪影保证状态栏图标始终可见。
            val customSmall = if (kind == KIND_CUSTOM && loaded != null) {
                silhouetteFromBitmap(loaded, SMALL_SIZE)
            } else {
                null
            }
            small = if (customSmall != null && silhouetteUsable(customSmall)) {
                customSmall
            } else {
                loadBuiltinSilhouette(app)
            }
        }
    }

    private fun loadSource(context: Context, kind: String, path: String?): Bitmap? {
        return try {
            when (kind) {
                KIND_DARK -> decodeResource(context, R.drawable.brand_logo_dark)
                KIND_SAKURA -> decodeResource(context, R.drawable.brand_logo_sakura)
                KIND_MINT -> decodeResource(context, R.drawable.brand_logo_mint)
                KIND_AMBER -> decodeResource(context, R.drawable.brand_logo_amber)
                KIND_MIDNIGHT -> decodeResource(context, R.drawable.brand_logo_midnight)
                KIND_CUSTOM -> {
                    val file = path?.let { File(it) }
                    if (file == null || !file.isFile) null else {
                        BitmapFactory.decodeFile(file.absolutePath)
                            ?.let { centerSquare(it, MAX_SOURCE) }
                    }
                }
                else -> decodeResource(context, R.drawable.brand_logo_midnight)
            }
        } catch (_: Throwable) {
            null
        }
    }

    private fun decodeResource(context: Context, resId: Int): Bitmap? {
        val raw = BitmapFactory.decodeResource(context.resources, resId) ?: return null
        return if (raw.width == MAX_SOURCE && raw.height == MAX_SOURCE) {
            raw
        } else {
            val scaled = Bitmap.createScaledBitmap(raw, MAX_SOURCE, MAX_SOURCE, true)
            if (scaled !== raw) raw.recycle()
            scaled
        }
    }

    private fun loadBuiltinSilhouette(context: Context): Bitmap? {
        return try {
            val source = BitmapFactory.decodeResource(context.resources, R.drawable.brand_silhouette)
                ?: return null
            if (source.width == SMALL_SIZE && source.height == SMALL_SIZE) {
                source
            } else {
                val scaled = Bitmap.createScaledBitmap(source, SMALL_SIZE, SMALL_SIZE, true)
                if (scaled !== source) source.recycle()
                scaled
            }
        } catch (_: Throwable) {
            null
        }
    }

    // ---------- 自定义图片导入 ----------

    /**
     * 把用户选择的图片裁成正方形、缩到 512、保存为应用私有文件。
     * 保留 PNG（支持透明底 logo），返回文件绝对路径；失败或取消返回 null。
     */
    fun saveCustomLogo(context: Context, uri: Uri): String? {
        val app = context.applicationContext
        val decoded = decodeUri(app, uri) ?: return null
        val square = centerSquare(decoded, MAX_SOURCE)
        if (square !== decoded) decoded.recycle()
        val dir = File(app.filesDir, BRAND_DIR).apply { mkdirs() }
        dir.listFiles()?.forEach { file ->
            if (file.name.startsWith("custom-logo.")) {
                file.delete()
            }
        }
        val output = File(dir, "custom-logo.png")
        return try {
            FileOutputStream(output).use { stream ->
                if (square.compress(Bitmap.CompressFormat.PNG, 100, stream)) {
                    output.absolutePath
                } else {
                    null
                }
            }
        } catch (_: Throwable) {
            null
        } finally {
            square.recycle()
        }
    }

    private fun decodeUri(context: Context, uri: Uri): Bitmap? {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val imageSource = ImageDecoder.createSource(context.contentResolver, uri)
                ImageDecoder.decodeBitmap(imageSource) { decoder, info, _ ->
                    decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                    val width = info.size.width
                    val height = info.size.height
                    val longest = max(width, height)
                    if (longest > 1600) {
                        val scale = 1600f / longest
                        decoder.setTargetSize(
                            (width * scale).toInt().coerceAtLeast(1),
                            (height * scale).toInt().coerceAtLeast(1),
                        )
                    }
                }
            } else {
                val options = BitmapFactory.Options().apply {
                    inJustDecodeBounds = true
                }
                context.contentResolver.openInputStream(uri)?.use { stream ->
                    BitmapFactory.decodeStream(stream, null, options)
                }
                var sample = 1
                val longest = max(options.outWidth, options.outHeight)
                while (longest / sample > 1600) {
                    sample *= 2
                }
                val decodeOptions = BitmapFactory.Options().apply {
                    inSampleSize = sample
                }
                val raw = context.contentResolver.openInputStream(uri)?.use { stream ->
                    BitmapFactory.decodeStream(stream, null, decodeOptions)
                } ?: return null
                rotateByExif(context, uri, raw)
            }
        } catch (_: Throwable) {
            null
        }
    }

    private fun rotateByExif(context: Context, uri: Uri, raw: Bitmap): Bitmap {
        return try {
            val orientation = context.contentResolver.openInputStream(uri)?.use { stream ->
                ExifInterface(stream).getAttributeInt(
                    ExifInterface.TAG_ORIENTATION,
                    ExifInterface.ORIENTATION_NORMAL,
                )
            } ?: ExifInterface.ORIENTATION_NORMAL
            val degrees = when (orientation) {
                ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                else -> 0f
            }
            if (degrees == 0f) {
                raw
            } else {
                val matrix = Matrix().apply { postRotate(degrees) }
                val rotated = Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, matrix, true)
                if (rotated !== raw) raw.recycle()
                rotated
            }
        } catch (_: Throwable) {
            raw
        }
    }

    // ---------- 位图加工 ----------

    private fun centerSquare(bitmap: Bitmap, maxSize: Int): Bitmap {
        val width = bitmap.width
        val height = bitmap.height
        val side = min(width, height)
        val x = (width - side) / 2
        val y = (height - side) / 2
        val target = min(side, maxSize).coerceAtLeast(1)
        val output = Bitmap.createBitmap(target, target, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(output)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        canvas.drawBitmap(
            bitmap,
            Rect(x, y, x + side, y + side),
            Rect(0, 0, target, target),
            paint,
        )
        return output
    }

    private fun roundedBadge(source: Bitmap, size: Int): Bitmap? {
        return try {
            val output = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(output)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
            val shader = BitmapShader(source, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
            val scale = size.toFloat() / max(source.width, source.height)
            val matrix = Matrix().apply {
                setScale(scale, scale)
                postTranslate(
                    (size - source.width * scale) / 2f,
                    (size - source.height * scale) / 2f,
                )
            }
            shader.setLocalMatrix(matrix)
            paint.shader = shader
            val radius = size * CORNER_RADIUS_RATIO
            canvas.drawRoundRect(RectF(0f, 0f, size.toFloat(), size.toFloat()), radius, radius, paint)
            output
        } catch (_: Throwable) {
            null
        }
    }

    /**
     * 从任意 Logo 生成通知栏剪影：
     * - 透明底 PNG：直接把图形 alpha 当作剪影（裁掉透明边后撑满画布）；
     * - 不透明图：取四角背景色，按与背景的色差提取前景（白底黑猫、深底白猫都适用）。
     */
    private fun silhouetteFromBitmap(source: Bitmap, size: Int): Bitmap? {
        return try {
            val square = centerSquare(source, 256)
            val result = if (hasTransparentMargin(square)) {
                alphaSilhouette(square, size)
            } else {
                contrastSilhouette(square, size)
            }
            square.recycle()
            result
        } catch (_: Throwable) {
            null
        }
    }

    /** 剪影有效像素占比需在 2%~85% 之间，避免状态栏出现全透明或全白块。 */
    private fun silhouetteUsable(bitmap: Bitmap): Boolean {
        return try {
            val pixels = IntArray(bitmap.width * bitmap.height)
            bitmap.getPixels(pixels, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
            var visible = 0
            for (color in pixels) {
                if (Color.alpha(color) > 32) visible += 1
            }
            val ratio = visible.toFloat() / max(1, pixels.size)
            ratio >= 0.02f && ratio <= 0.85f
        } catch (_: Throwable) {
            false
        }
    }

    private fun hasTransparentMargin(bitmap: Bitmap): Boolean {
        val width = bitmap.width
        val height = bitmap.height
        val points = arrayOf(
            0 to 0,
            width - 1 to 0,
            0 to height - 1,
            width - 1 to height - 1,
            width / 2 to 0,
            0 to height / 2,
        )
        var transparent = 0
        points.forEach { (x, y) ->
            if (Color.alpha(bitmap.getPixel(x, y)) < 160) {
                transparent += 1
            }
        }
        return transparent >= 3
    }

    private fun alphaSilhouette(source: Bitmap, size: Int): Bitmap? {
        val width = source.width
        val height = source.height
        val pixels = IntArray(width * height)
        source.getPixels(pixels, 0, width, 0, 0, width, height)
        var minX = width
        var minY = height
        var maxX = -1
        var maxY = -1
        for (y in 0 until height) {
            val row = y * width
            for (x in 0 until width) {
                if (Color.alpha(pixels[row + x]) > 24) {
                    if (x < minX) minX = x
                    if (x > maxX) maxX = x
                    if (y < minY) minY = y
                    if (y > maxY) maxY = y
                }
            }
        }
        if (maxX < minX || maxY < minY) {
            return null
        }
        val cropWidth = maxX - minX + 1
        val cropHeight = maxY - minY + 1
        val bigSize = size * 3
        val big = Bitmap.createBitmap(bigSize, bigSize, Bitmap.Config.ARGB_8888)
        val bigCanvas = Canvas(big)
        val scale = bigSize * 0.94f / max(cropWidth, cropHeight)
        val dstWidth = max(1f, cropWidth * scale)
        val dstHeight = max(1f, cropHeight * scale)
        val whitePaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
            colorFilter = PorterDuffColorFilter(Color.WHITE, PorterDuff.Mode.SRC_IN)
        }
        bigCanvas.drawBitmap(
            source,
            Rect(minX, minY, maxX + 1, maxY + 1),
            RectF(
                (bigSize - dstWidth) / 2f,
                (bigSize - dstHeight) / 2f,
                (bigSize + dstWidth) / 2f,
                (bigSize + dstHeight) / 2f,
            ),
            whitePaint,
        )
        val output = Bitmap.createScaledBitmap(big, size, size, true)
        big.recycle()
        return output
    }

    private fun contrastSilhouette(source: Bitmap, size: Int): Bitmap? {
        val work = size * 2
        val scaled = Bitmap.createScaledBitmap(source, work, work, true)
        val pixels = IntArray(work * work)
        scaled.getPixels(pixels, 0, work, 0, 0, work, work)
        if (scaled !== source) scaled.recycle()

        val patch = 6
        var sumR = 0
        var sumG = 0
        var sumB = 0
        var count = 0
        fun sample(x0: Int, y0: Int) {
            for (y in y0 until y0 + patch) {
                for (x in x0 until x0 + patch) {
                    val color = pixels[y * work + x]
                    sumR += Color.red(color)
                    sumG += Color.green(color)
                    sumB += Color.blue(color)
                    count += 1
                }
            }
        }
        sample(0, 0)
        sample(work - patch, 0)
        sample(0, work - patch)
        sample(work - patch, work - patch)
        val bgR = sumR.toFloat() / count
        val bgG = sumG.toFloat() / count
        val bgB = sumB.toFloat() / count

        val result = IntArray(work * work)
        val maxDistance = 441.67f
        val threshold = 0.22f
        val gain = 0.42f
        for (i in pixels.indices) {
            val color = pixels[i]
            val dr = Color.red(color) - bgR
            val dg = Color.green(color) - bgG
            val db = Color.blue(color) - bgB
            val diff = sqrt(dr * dr + dg * dg + db * db) / maxDistance
            val alpha = (((diff - threshold) / gain).coerceIn(0f, 1f) * 255f).toInt()
            result[i] = (alpha shl 24) or 0x00FFFFFF
        }
        val big = Bitmap.createBitmap(work, work, Bitmap.Config.ARGB_8888)
        big.setPixels(result, 0, work, 0, 0, work, work)
        val output = Bitmap.createScaledBitmap(big, size, size, true)
        big.recycle()
        return output
    }
}
