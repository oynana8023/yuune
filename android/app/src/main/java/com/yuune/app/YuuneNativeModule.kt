package com.yuune.app

import android.Manifest
import android.app.Activity
import android.app.ActivityManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
import android.view.HapticFeedbackConstants
import androidx.core.content.ContextCompat
import androidx.media3.common.Player
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.ReadableType
import com.yuune.app.media.ColorExtractor
import com.yuune.app.playback.DesktopLyricService
import com.yuune.app.playback.PlaybackBus
import com.yuune.app.playback.PlaybackService
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import org.json.JSONObject

class YuuneNativeModule(
    private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

    companion object {
        private const val NAME = "YuuneNative"
        private const val REQUEST_PICK_PLUGIN = 4711
        private const val REQUEST_OVERLAY = 4712
        private const val REQUEST_PICK_LOGO = 4713
        private const val MAX_PLUGIN_FILE_BYTES = 1024 * 1024
    }

    private val executor = Executors.newSingleThreadExecutor()
    private val downloadExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())

    private val prefs = reactContext.getSharedPreferences("yuune_store", Context.MODE_PRIVATE)

    private var musicFreeSandbox: MusicFreeSandbox? = null
    private var yuuneSandbox: MusicFreeSandbox? = null
    private var pendingFilePromise: Promise? = null
    private var pendingOverlayPromise: Promise? = null
    private var pendingLogoPromise: Promise? = null

    private val lifecycleListener = object : LifecycleEventListener {
        override fun onHostResume() {
            val promise = pendingOverlayPromise ?: return
            // 部分系统不回调 onActivityResult，回到前台后主动确认悬浮窗权限
            mainHandler.postDelayed({
                if (pendingOverlayPromise === promise) {
                    pendingOverlayPromise = null
                    promise.resolve(Settings.canDrawOverlays(reactContext))
                }
            }, 350)
        }

        override fun onHostPause() = Unit

        override fun onHostDestroy() = Unit
    }

    private val activityEventListener = object : ActivityEventListener {
        override fun onActivityResult(
            activity: Activity,
            requestCode: Int,
            resultCode: Int,
            data: Intent?,
        ) {
            if (requestCode == REQUEST_OVERLAY) {
                val promise = pendingOverlayPromise
                pendingOverlayPromise = null
                promise?.resolve(Settings.canDrawOverlays(reactContext))
                return
            }
            if (requestCode == REQUEST_PICK_LOGO) {
                val promise = pendingLogoPromise
                pendingLogoPromise = null
                if (promise == null) {
                    return
                }
                if (resultCode != Activity.RESULT_OK) {
                    promise.resolve(null)
                    return
                }
                val uri = data?.data
                if (uri == null) {
                    promise.resolve(null)
                    return
                }
                executor.execute {
                    try {
                        val path = Branding.saveCustomLogo(reactContext, uri)
                        if (path == null) {
                            promise.reject("E_LOGO_DECODE", "无法解析所选图片")
                        } else {
                            promise.resolve(path)
                        }
                    } catch (e: Exception) {
                        promise.reject("E_LOGO_DECODE", e.message ?: "无法读取所选图片", e)
                    }
                }
                return
            }
            if (requestCode != REQUEST_PICK_PLUGIN) {
                return
            }
            val promise = pendingFilePromise ?: return
            pendingFilePromise = null
            if (resultCode != Activity.RESULT_OK) {
                promise.resolve(null)
                return
            }
            val uri = data?.data
            if (uri == null) {
                promise.resolve(null)
                return
            }
            executor.execute {
                try {
                    val content = readUriText(uri, MAX_PLUGIN_FILE_BYTES)
                    val result = Arguments.createMap().apply {
                        putString("name", displayNameOf(uri))
                        putString("content", content)
                    }
                    promise.resolve(result)
                } catch (e: Exception) {
                    promise.reject("E_READ_PLUGIN", e.message ?: "读取插件文件失败", e)
                }
            }
        }

        override fun onNewIntent(intent: Intent) = Unit
    }

    private val busListener: (PlaybackBus.State) -> Unit = { state ->
        mainHandler.post {
            emitState(state)
        }
    }

    private val uiListener: (String) -> Unit = { event ->
        mainHandler.post {
            if (reactContext.hasActiveReactInstance()) {
                reactContext.emitDeviceEvent("YuuneUiEvent", event)
            }
        }
    }

    init {
        PlaybackBus.addListener(busListener)
        PlaybackBus.addUiListener(uiListener)
        reactContext.addActivityEventListener(activityEventListener)
        reactContext.addLifecycleEventListener(lifecycleListener)
        PlaybackService.setThemeAccent(
            prefs.getString("yuune_backdrop_theme", "snow") ?: "snow",
        )
    }

    override fun getName(): String = NAME

    override fun invalidate() {
        PlaybackBus.removeListener(busListener)
        PlaybackBus.removeUiListener(uiListener)
        PermissionBridge.cancelPending()
        pendingFilePromise?.resolve(null)
        pendingFilePromise = null
        pendingOverlayPromise?.resolve(false)
        pendingOverlayPromise = null
        reactContext.removeActivityEventListener(activityEventListener)
        reactContext.removeLifecycleEventListener(lifecycleListener)
        musicFreeSandbox?.destroy()
        musicFreeSandbox = null
        yuuneSandbox?.destroy()
        yuuneSandbox = null
        super.invalidate()
    }

    private fun emitState(state: PlaybackBus.State) {
        if (!reactContext.hasActiveReactInstance()) {
            return
        }
        val payload = Arguments.createMap().apply {
            putString("status", state.status)
            putInt("index", state.index)
            putDouble("position", state.position.toDouble())
            putDouble("duration", state.duration.toDouble())
            putBoolean("playing", state.playing)
            putBoolean("buffering", state.buffering)
            if (!state.mediaId.isNullOrBlank()) {
                putString("mediaId", state.mediaId)
            }
            if (!state.error.isNullOrBlank()) {
                putString("error", state.error)
            }
            if (!state.errorMediaId.isNullOrBlank()) {
                putString("errorMediaId", state.errorMediaId)
            }
        }
        reactContext.emitDeviceEvent("YuunePlaybackState", payload)
    }

    private fun withService(action: (PlaybackService) -> Unit) {
        mainHandler.post {
            val service = PlaybackService.instance
            if (service != null) {
                action(service)
            }
        }
    }

    /** 播放器配置类调用：服务尚未创建时先暂存，待队列加载完成后补应用。 */
    private fun configService(action: (PlaybackService) -> Unit) {
        mainHandler.post {
            PlaybackService.runWhenReady(action)
        }
    }

    private fun audioPermission(): String {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Manifest.permission.READ_MEDIA_AUDIO
        } else {
            Manifest.permission.READ_EXTERNAL_STORAGE
        }
    }

    private fun clean(value: String?): String {
        if (value == null || value == "<unknown>") {
            return ""
        }
        return value
    }

    private fun stringOf(map: ReadableMap, key: String): String {
        if (!map.hasKey(key) || map.isNull(key)) {
            return ""
        }
        return map.getString(key) ?: ""
    }

    private fun optionalStringOf(map: ReadableMap, key: String): String? {
        if (!map.hasKey(key) || map.isNull(key)) {
            return null
        }
        return map.getString(key)
    }

    // ---------- 权限 ----------

    @ReactMethod
    fun checkAudioPermission(promise: Promise) {
        val granted = ContextCompat.checkSelfPermission(
            reactContext,
            audioPermission(),
        ) == PackageManager.PERMISSION_GRANTED
        promise.resolve(granted)
    }

    @ReactMethod
    fun requestAudioPermission(promise: Promise) {
        val permission = audioPermission()
        if (ContextCompat.checkSelfPermission(reactContext, permission) == PackageManager.PERMISSION_GRANTED) {
            promise.resolve(true)
            return
        }
        val activity = reactContext.currentActivity
        if (activity == null || activity.isFinishing) {
            promise.reject("E_NO_ACTIVITY", "当前没有可用的界面")
            return
        }
        PermissionBridge.awaitAudio { granted ->
            promise.resolve(granted)
        }
        activity.requestPermissions(
            arrayOf(permission),
            PermissionBridge.REQUEST_AUDIO,
        )
    }

    @ReactMethod
    fun checkOverlayPermission(promise: Promise) {
        promise.resolve(Settings.canDrawOverlays(reactContext))
    }

    @ReactMethod
    fun requestOverlayPermission(promise: Promise) {
        if (Settings.canDrawOverlays(reactContext)) {
            promise.resolve(true)
            return
        }
        val activity = reactContext.currentActivity
        if (activity == null || activity.isFinishing) {
            promise.resolve(false)
            return
        }
        pendingOverlayPromise?.resolve(false)
        pendingOverlayPromise = promise
        try {
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:${reactContext.packageName}"),
            )
            activity.startActivityForResult(intent, REQUEST_OVERLAY)
        } catch (e: Exception) {
            pendingOverlayPromise = null
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun requestNotificationPermission(promise: Promise) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            promise.resolve(true)
            return
        }
        val permission = Manifest.permission.POST_NOTIFICATIONS
        if (ContextCompat.checkSelfPermission(reactContext, permission) == PackageManager.PERMISSION_GRANTED) {
            promise.resolve(true)
            return
        }
        val activity = reactContext.currentActivity
        if (activity == null || activity.isFinishing) {
            promise.resolve(false)
            return
        }
        PermissionBridge.awaitNotification { granted ->
            promise.resolve(granted)
        }
        activity.requestPermissions(
            arrayOf(permission),
            PermissionBridge.REQUEST_NOTIFICATION,
        )
    }

    // ---------- 媒体库扫描 ----------

    @ReactMethod
    fun scanAudio(promise: Promise) {
        executor.execute {
            try {
                val result = Arguments.createArray()
                val projection = arrayOf(
                    MediaStore.Audio.Media._ID,
                    MediaStore.Audio.Media.TITLE,
                    MediaStore.Audio.Media.ARTIST,
                    MediaStore.Audio.Media.ALBUM,
                    MediaStore.Audio.Media.ALBUM_ID,
                    MediaStore.Audio.Media.DURATION,
                    MediaStore.Audio.Media.DATE_ADDED,
                    MediaStore.Audio.Media.TRACK,
                    MediaStore.Audio.Media.DISPLAY_NAME,
                )
                val selection =
                    "${MediaStore.Audio.Media.IS_MUSIC} != 0 AND ${MediaStore.Audio.Media.DURATION} >= 1000"
                val sortOrder = "${MediaStore.Audio.Media.DATE_ADDED} DESC"
                val cursor = try {
                    reactContext.contentResolver.query(
                        MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                        projection,
                        selection,
                        null,
                        sortOrder,
                    )
                } catch (e: Exception) {
                    null
                }
                cursor?.use { c ->
                    // 个别 ROM 的 MediaStore 投影可能缺少可选列，用 getColumnIndex 兜底，
                    // 避免单列缺失导致整个本地曲库扫描失败（getColumnIndexOrThrow 会直接抛异常）。
                    val idCol = c.getColumnIndex(MediaStore.Audio.Media._ID)
                    val titleCol = c.getColumnIndex(MediaStore.Audio.Media.TITLE)
                    val artistCol = c.getColumnIndex(MediaStore.Audio.Media.ARTIST)
                    val albumCol = c.getColumnIndex(MediaStore.Audio.Media.ALBUM)
                    val albumIdCol = c.getColumnIndex(MediaStore.Audio.Media.ALBUM_ID)
                    val durationCol = c.getColumnIndex(MediaStore.Audio.Media.DURATION)
                    val dateAddedCol = c.getColumnIndex(MediaStore.Audio.Media.DATE_ADDED)
                    val trackCol = c.getColumnIndex(MediaStore.Audio.Media.TRACK)
                    val displayNameCol = c.getColumnIndex(MediaStore.Audio.Media.DISPLAY_NAME)
                    if (idCol < 0 || durationCol < 0) {
                        return@use
                    }
                    fun textAt(index: Int): String =
                        if (index >= 0) clean(c.getString(index)) else ""
                    fun longAt(index: Int, fallback: Long = 0L): Long =
                        if (index >= 0) c.getLong(index) else fallback
                    fun intAt(index: Int, fallback: Int = 0): Int =
                        if (index >= 0) c.getInt(index) else fallback
                    val coverCache = HashMap<Long, String>()
                    while (c.moveToNext()) {
                        val id = longAt(idCol)
                        val duration = longAt(durationCol)
                        if (duration <= 0) {
                            continue
                        }
                        val albumId = longAt(albumIdCol)
                        val contentUri = ContentUris.withAppendedId(
                            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                            id,
                        )
                        val artUri = coverCache.getOrPut(albumId) {
                            if (albumId > 0) {
                                val candidate = "content://media/external/audio/albumart/$albumId"
                                val exists = try {
                                    reactContext.contentResolver.openAssetFileDescriptor(
                                        Uri.parse(candidate),
                                        "r",
                                    )?.use { true } ?: false
                                } catch (e: Exception) {
                                    false
                                }
                                if (exists) candidate else ""
                            } else {
                                ""
                            }
                        }
                        val item = Arguments.createMap().apply {
                            putString("id", id.toString())
                            putString("title", textAt(titleCol))
                            putString("artist", textAt(artistCol))
                            putString("album", textAt(albumCol))
                            putString("albumId", albumId.toString())
                            putDouble("duration", duration.toDouble())
                            putDouble("dateAdded", longAt(dateAddedCol) * 1000.0)
                            putInt("trackNumber", intAt(trackCol))
                            putString("uri", contentUri.toString())
                            putString("albumArtUri", artUri)
                            if (displayNameCol >= 0) {
                                putString("fileName", textAt(displayNameCol))
                            }
                        }
                        result.pushMap(item)
                    }
                }
                promise.resolve(result)
            } catch (e: Exception) {
                promise.reject("E_SCAN", e.message ?: "扫描本地音乐失败", e)
            }
        }
    }

    // ---------- 封面取色 ----------

    @ReactMethod
    fun getDominantColor(uri: String, promise: Promise) {
        executor.execute {
            val hex = try {
                ColorExtractor.extract(reactContext, uri)
            } catch (e: Exception) {
                null
            }
            promise.resolve(hex)
        }
    }

    // ---------- 本地插件文件选择 ----------

    private fun displayNameOf(uri: Uri): String {
        var name: String? = null
        try {
            reactContext.contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME),
                null,
                null,
                null,
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (index >= 0) {
                        name = cursor.getString(index)
                    }
                }
            }
        } catch (_: Exception) {
        }
        val resolved = name
        return resolved?.takeIf { it.isNotBlank() }
            ?: uri.lastPathSegment?.substringAfterLast('/')?.takeIf { it.isNotBlank() }
            ?: "plugin.json"
    }

    private fun readUriText(uri: Uri, maxBytes: Int): String {
        val input = reactContext.contentResolver.openInputStream(uri)
            ?: throw IllegalStateException("无法打开所选文件")
        input.use { stream ->
            val output = ByteArrayOutputStream()
            val chunk = ByteArray(8192)
            var total = 0
            while (true) {
                val read = stream.read(chunk)
                if (read < 0) {
                    break
                }
                total += read
                if (total > maxBytes) {
                    throw IllegalArgumentException("插件文件过大（最多 1 MB）")
                }
                output.write(chunk, 0, read)
            }
            return output.toString("UTF-8")
        }
    }

    @ReactMethod
    fun pickPluginFile(promise: Promise) {
        mainHandler.post {
            pendingFilePromise?.resolve(null)
            pendingFilePromise = null
            val activity = reactContext.currentActivity
            if (activity == null || activity.isFinishing) {
                promise.reject("E_NO_ACTIVITY", "当前没有可用的界面")
                return@post
            }
            pendingFilePromise = promise
            try {
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                }
                activity.startActivityForResult(intent, REQUEST_PICK_PLUGIN)
            } catch (e: Exception) {
                pendingFilePromise = null
                promise.reject("E_PICK_PLUGIN", e.message ?: "无法打开文件选择器", e)
            }
        }
    }

    // ---------- 应用 Logo（品牌标志） ----------

    /** 打开系统图片选择器，把所选图片裁成正方形并保存到应用私有目录，返回文件路径。 */
    @ReactMethod
    fun pickBrandLogo(promise: Promise) {
        mainHandler.post {
            pendingLogoPromise?.resolve(null)
            pendingLogoPromise = null
            val activity = reactContext.currentActivity
            if (activity == null || activity.isFinishing) {
                promise.reject("E_NO_ACTIVITY", "当前没有可用的界面")
                return@post
            }
            pendingLogoPromise = promise
            try {
                val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "image/*"
                }
                activity.startActivityForResult(intent, REQUEST_PICK_LOGO)
            } catch (e: Exception) {
                pendingLogoPromise = null
                promise.reject("E_PICK_LOGO", e.message ?: "无法打开图片选择器", e)
            }
        }
    }

    /** 同步当前 Logo 选择到原生层（通知栏小图标 / 大图标 / 角标与状态栏缓存）。 */
    @ReactMethod
    fun applyBrandLogo(kind: String?, path: String?, promise: Promise) {
        executor.execute {
            try {
                Branding.apply(reactContext, kind ?: Branding.DEFAULT_KIND, path)
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("E_BRAND_LOGO", e.message ?: "应用 Logo 失败", e)
            }
        }
    }

    /** 把当前自定义 Logo 固定到桌面（系统会弹出「添加到桌面」确认框）。 */
    @ReactMethod
    fun pinBrandShortcut(promise: Promise) {
        mainHandler.post {
            try {
                val pinned = Branding.requestPinCustomShortcut(reactContext)
                promise.resolve(pinned)
            } catch (e: Exception) {
                promise.reject("E_BRAND_SHORTCUT", e.message ?: "无法添加到桌面", e)
            }
        }
    }

    /**
     * 轻触感反馈：走系统 HapticFeedback，无需 VIBRATE 权限，
     * 且遵循用户在系统设置里对触感反馈的开关。
     */
    @ReactMethod
    fun haptic(kind: String, promise: Promise) {
        mainHandler.post {
            try {
                val view = reactContext.currentActivity?.window?.decorView
                if (view == null) {
                    promise.resolve(false)
                    return@post
                }
                val constant = when (kind) {
                    "medium" -> HapticFeedbackConstants.CONTEXT_CLICK
                    "tick" -> HapticFeedbackConstants.CLOCK_TICK
                    "long" -> HapticFeedbackConstants.LONG_PRESS
                    else -> HapticFeedbackConstants.KEYBOARD_TAP
                }
                promise.resolve(view.performHapticFeedback(constant))
            } catch (e: Exception) {
                promise.resolve(false)
            }
        }
    }

    /** React 首屏已渲染：移除冷启动 Logo 过渡层。 */
    @ReactMethod
    fun hideBrandSplash(promise: Promise) {
        SplashGate.hide()
        promise.resolve(true)
    }

    /** 清空本地数据时恢复默认 Logo 并删除自定义图片文件。 */
    @ReactMethod
    fun clearBrandLogo(promise: Promise) {
        executor.execute {
            try {
                Branding.clearCustom(reactContext)
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("E_BRAND_LOGO", e.message ?: "恢复默认 Logo 失败", e)
            }
        }
    }

    // ---------- 予音原生音源（YSP）与 MusicFree 兼容沙箱 ----------

    private fun sandbox(): MusicFreeSandbox {
        return musicFreeSandbox ?: MusicFreeSandbox(reactContext, "musicfree").also {
            musicFreeSandbox = it
        }
    }

    private fun yuuneSandbox(): MusicFreeSandbox {
        return yuuneSandbox ?: MusicFreeSandbox(reactContext, "yuune").also {
            yuuneSandbox = it
        }
    }

    @ReactMethod
    fun yuuneLoad(
        pluginId: String,
        source: String,
        envJson: String,
        promise: Promise,
    ) {
        try {
            yuuneSandbox().load(pluginId, source, envJson, promise)
        } catch (e: Exception) {
            promise.reject("E_YUUNE_SANDBOX", e.message ?: "无法启动予音音源沙箱", e)
        }
    }

    @ReactMethod
    fun yuuneInvoke(
        pluginId: String,
        method: String,
        argsJson: String,
        promise: Promise,
    ) {
        try {
            yuuneSandbox().invoke(pluginId, method, argsJson, promise)
        } catch (e: Exception) {
            promise.reject("E_YUUNE_SANDBOX", e.message ?: "予音音源调用失败", e)
        }
    }

    @ReactMethod
    fun musicFreeLoad(
        pluginId: String,
        source: String,
        envJson: String,
        promise: Promise,
    ) {
        try {
            sandbox().load(pluginId, source, envJson, promise)
        } catch (e: Exception) {
            promise.reject("E_MF_SANDBOX", e.message ?: "无法启动 MusicFree 插件沙箱", e)
        }
    }

    @ReactMethod
    fun musicFreeInvoke(
        pluginId: String,
        method: String,
        argsJson: String,
        promise: Promise,
    ) {
        try {
            sandbox().invoke(pluginId, method, argsJson, promise)
        } catch (e: Exception) {
            promise.reject("E_MF_SANDBOX", e.message ?: "MusicFree 插件调用失败", e)
        }
    }

    // ---------- 本地键值存储 ----------

    @ReactMethod
    fun storageGet(key: String, promise: Promise) {
        promise.resolve(prefs.getString(key, null))
    }

    @ReactMethod
    fun storageSet(key: String, value: String, promise: Promise) {
        prefs.edit().putString(key, value).apply()
        promise.resolve(true)
    }

    @ReactMethod
    fun storageRemove(key: String, promise: Promise) {
        prefs.edit().remove(key).apply()
        promise.resolve(true)
    }

    // ---------- 播放控制 ----------

    @ReactMethod
    fun playQueue(
        items: ReadableArray,
        startIndex: Int,
        playWhenReady: Boolean,
        startPositionMs: Double,
        promise: Promise,
    ) {
        try {
            val urls = ArrayList<String>()
            val ids = ArrayList<String>()
            val titles = ArrayList<String>()
            val artists = ArrayList<String>()
            val albums = ArrayList<String>()
            val artworks = ArrayList<String>()
            val headerBundles = ArrayList<Bundle>()
            for (index in 0 until items.size()) {
                val map = items.getMap(index) ?: continue
                urls.add(stringOf(map, "url"))
                ids.add(stringOf(map, "id"))
                titles.add(stringOf(map, "title"))
                artists.add(stringOf(map, "artist"))
                albums.add(stringOf(map, "album"))
                artworks.add(optionalStringOf(map, "artwork") ?: "")
                headerBundles.add(headersBundleOf(map))
            }
            val startTitle = titles.getOrNull(startIndex.coerceIn(0, (titles.size - 1).coerceAtLeast(0))) ?: "-"
            val startUrl = urls.getOrNull(startIndex.coerceIn(0, (urls.size - 1).coerceAtLeast(0))) ?: ""
            val host = try {
                Uri.parse(startUrl).host ?: ""
            } catch (_: Exception) {
                ""
            }
            AppLog.i(
                "Bridge",
                "playQueue items=${items.size()} start=$startIndex title=$startTitle " +
                    "urlLength=${startUrl.length} host=${host.ifBlank { "-" }} " +
                    "headerKeys=${headerBundles.getOrNull(startIndex)?.keySet()?.sorted()?.joinToString(",") ?: "none"}",
            )
            val intent = Intent(reactContext, PlaybackService::class.java).apply {
                action = PlaybackService.ACTION_PLAY_QUEUE
                putStringArrayListExtra(PlaybackService.EXTRA_URLS, urls)
                putStringArrayListExtra(PlaybackService.EXTRA_IDS, ids)
                putStringArrayListExtra(PlaybackService.EXTRA_TITLES, titles)
                putStringArrayListExtra(PlaybackService.EXTRA_ARTISTS, artists)
                putStringArrayListExtra(PlaybackService.EXTRA_ALBUMS, albums)
                putStringArrayListExtra(PlaybackService.EXTRA_ARTWORKS, artworks)
                putParcelableArrayListExtra(PlaybackService.EXTRA_HEADERS, headerBundles)
                putExtra(PlaybackService.EXTRA_INDEX, startIndex)
                putExtra(PlaybackService.EXTRA_PLAY_WHEN_READY, playWhenReady)
                putExtra(
                    PlaybackService.EXTRA_START_POSITION,
                    startPositionMs.toLong().coerceAtLeast(0L),
                )
            }
            // 【Android 12+ / API 31+】从后台启动前台服务会抛
            // ForegroundServiceStartNotAllowedException。
            // 这类异常若冒泡到 RN 桥线程会让整个 App 崩掉，
            // 所以这里显式捕获并转成可读错误交给 JS 侧提示。
            // 注意：该类在 API 31 才引入，直接引用会让低版本设备在类加载时崩，
            // 因此只能按类名匹配，不能写类型判断。
            try {
                reactContext.startForegroundService(intent)
                promise.resolve(true)
            } catch (e: Exception) {
                val message = if (e.javaClass.simpleName ==
                    "ForegroundServiceStartNotAllowedException"
                ) {
                    "后台启动播放受限，请回到应用内再试"
                } else {
                    e.message ?: "启动播放失败"
                }
                AppLog.e("Bridge", "startForegroundService failed: $message", e)
                promise.reject("E_PLAY", message, e)
            }
        } catch (e: Exception) {
            AppLog.e("Bridge", "playQueue failed", e)
            promise.reject("E_PLAY", e.message ?: "启动播放失败", e)
        }
    }

    @ReactMethod
    fun pause(promise: Promise) {
        withService { it.pausePlayback() }
        promise.resolve(true)
    }

    @ReactMethod
    fun resume(promise: Promise) {
        withService { it.resumePlayback() }
        promise.resolve(true)
    }

    @ReactMethod
    fun seekTo(positionMs: Double, promise: Promise) {
        withService { it.seekTo(positionMs.toLong()) }
        promise.resolve(true)
    }

    @ReactMethod
    fun skipNext(promise: Promise) {
        withService { it.skipNextManual() }
        promise.resolve(true)
    }

    @ReactMethod
    fun skipPrevious(promise: Promise) {
        withService { it.skipPreviousManual() }
        promise.resolve(true)
    }

    @ReactMethod
    fun setRepeatMode(mode: String, promise: Promise) {
        val mapped = when (mode) {
            "one" -> Player.REPEAT_MODE_ONE
            "all" -> Player.REPEAT_MODE_ALL
            else -> Player.REPEAT_MODE_OFF
        }
        configService { it.setRepeatMode(mapped) }
        promise.resolve(true)
    }

    @ReactMethod
    fun setShuffle(enabled: Boolean, promise: Promise) {
        configService { it.setShuffleMode(enabled) }
        promise.resolve(true)
    }

    @ReactMethod
    fun setVolume(volume: Double, promise: Promise) {
        configService { it.setPlaybackVolume(volume.toFloat()) }
        promise.resolve(true)
    }

    @ReactMethod
    fun getPlaybackState(promise: Promise) {
        // ExoPlayer 必须在主线程访问，这里实时读取当前进度，而不是返回开始播放时的旧快照
        mainHandler.post {
            val state = PlaybackService.instance?.snapshotState() ?: PlaybackBus.lastState
            val payload = Arguments.createMap().apply {
                putString("status", state.status)
                putInt("index", state.index)
                putDouble("position", state.position.toDouble())
                putDouble("duration", state.duration.toDouble())
                putBoolean("playing", state.playing)
                putBoolean("buffering", state.buffering)
                if (!state.mediaId.isNullOrBlank()) {
                    putString("mediaId", state.mediaId)
                }
                if (!state.error.isNullOrBlank()) {
                    putString("error", state.error)
                }
                if (!state.errorMediaId.isNullOrBlank()) {
                    putString("errorMediaId", state.errorMediaId)
                }
            }
            promise.resolve(payload)
        }
    }

    @ReactMethod
    fun setDesktopLyric(text: String?, playing: Boolean, promise: Promise) {
        mainHandler.post {
            if (text.isNullOrBlank() || !Settings.canDrawOverlays(reactContext)) {
                DesktopLyricService.hide(reactContext)
                promise.resolve(false)
            } else {
                DesktopLyricService.show(reactContext, text, playing)
                promise.resolve(true)
            }
        }
    }

    @ReactMethod
    fun insertNext(item: ReadableMap, promise: Promise) {
        val id = stringOf(item, "id")
        val url = stringOf(item, "url")
        val title = stringOf(item, "title")
        val artist = stringOf(item, "artist")
        val album = stringOf(item, "album")
        val artwork = optionalStringOf(item, "artwork")
        val headers = headersBundleOf(item)
        if (url.isNotBlank()) {
            withService { it.insertNext(id, url, title, artist, album, artwork, headers) }
        }
        promise.resolve(true)
    }

    /** 追加已解析曲目到原生队列末尾（保持原生队列与 App 队列连续对齐）。 */
    @ReactMethod
    fun appendQueueItem(item: ReadableMap, promise: Promise) {
        val id = stringOf(item, "id")
        val url = stringOf(item, "url")
        val title = stringOf(item, "title")
        val artist = stringOf(item, "artist")
        val album = stringOf(item, "album")
        val artwork = optionalStringOf(item, "artwork")
        val headers = headersBundleOf(item)
        if (url.isNotBlank()) {
            withService { it.appendQueueItem(id, url, title, artist, album, artwork, headers) }
        }
        promise.resolve(true)
    }

    private fun headersBundleOf(map: ReadableMap): Bundle {
        val bundle = Bundle()
        if (!map.hasKey("headers") || map.isNull("headers")) {
            return bundle
        }
        val headers = map.getMap("headers") ?: return bundle
        val iterator = headers.keySetIterator()
        while (iterator.hasNextKey()) {
            val key = iterator.nextKey()
            if (headers.getType(key) == ReadableType.String) {
                val value = headers.getString(key)
                if (!value.isNullOrEmpty()) {
                    bundle.putString(key, value)
                }
            }
        }
        return bundle
    }

    /** 后台预解析完成后回填队列指定下标（不打断当前播放）。 */
    @ReactMethod
    fun replaceQueueItem(index: Int, item: ReadableMap, promise: Promise) {
        val id = stringOf(item, "id")
        val url = stringOf(item, "url")
        val title = stringOf(item, "title")
        val artist = stringOf(item, "artist")
        val album = stringOf(item, "album")
        val artwork = optionalStringOf(item, "artwork")
        val headers = headersBundleOf(item)
        if (url.isNotBlank()) {
            withService { it.replaceAt(index, id, url, title, artist, album, artwork, headers) }
        }
        promise.resolve(true)
    }

    @ReactMethod
    fun removeAt(index: Int, promise: Promise) {
        withService { it.removeAt(index) }
        promise.resolve(true)
    }

    @ReactMethod
    fun seekToIndex(index: Int, promise: Promise) {
        withService { it.seekToIndex(index) }
        promise.resolve(true)
    }

    @ReactMethod
    fun clearQueue(promise: Promise) {
        withService { it.clearQueue() }
        promise.resolve(true)
    }

    /** 通知栏播放按钮颜色跟随背景主题。 */
    @ReactMethod
    fun setNotificationTheme(theme: String, promise: Promise) {
        prefs.edit().putString("yuune_backdrop_theme", theme).apply()
        PlaybackService.setThemeAccent(theme)
        promise.resolve(true)
    }

    /**
     * 设置睡眠定时（分钟），0 表示取消。
     *
     * 【为什么放到原生层】定时跑在 JS 的 setInterval 里时，App 进后台 JS 会被系统挂起，
     * 到点不执行，用户回到前台才补跑 —— 表现就是"后台听 10 分钟不关，一进 App 立刻关"。
     * 现在由 PlaybackService 用 Handler + AlarmManager 计时，到点直接停播并结束后台服务。
     */
    @ReactMethod
    fun setSleepTimer(minutes: Int, promise: Promise) {
        try {
            val deadline = if (minutes > 0) {
                System.currentTimeMillis() + minutes * 60_000L
            } else {
                0L
            }
            prefs.edit().apply {
                if (deadline > 0L) {
                    putLong("yuune_sleep_deadline_ms", deadline)
                } else {
                    remove("yuune_sleep_deadline_ms")
                }
            }.apply()
            val service = PlaybackService.instance
            if (service != null) {
                mainHandler.post { service.applySleepTimer(minutes) }
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("E_SLEEP_TIMER", e.message ?: "设置睡眠定时失败", e)
        }
    }

    /** 通知栏「喜欢」按钮图标与当前曲目收藏状态保持一致。 */
    @ReactMethod
    fun setNotificationLiked(liked: Boolean, promise: Promise) {
        PlaybackService.setLiked(liked)
        promise.resolve(true)
    }

    // ---------- 设备性能等级 ----------

    /**
     * 查询设备的渲染性能等级，供 JS 侧按能力分级降级粒子与特效。
     *
     * 【为什么需要】
     * 本应用的背景是一整套矢量场景（300+ 个 SVG 节点）加多层粒子动画。
     * 在低内存设备上同时铺满这些图层，容易触发 ANR 甚至被系统 OOM Killer 杀掉，
     * 表现为「打开就闪退」。与其一刀切地砍掉特效（牺牲体验），
     * 不如让低端机自动降到低负载档位。
     *
     * 判定依据（全部为系统官方公开 API，不含任何猜测）：
     * - ActivityManager.isLowRamDevice()：系统直接给出的低内存设备标记
     * - ActivityManager.getMemoryClass()：应用可用内存等级（MB）
     *   正常设备通常 >= 192MB，紧张设备在 96MB 上下
     * - ActivityManager.getLargeMemoryClass()：是否为 largeMemory 设备
     *
     * 注意：smallMemoryClass 并不是 ActivityManager 的公开 API，
     * 它只存在于 ComponentCallbacks2 回调里，不能直接读取。
     */
    @ReactMethod
    fun getDevicePerformanceTier(promise: Promise) {
        try {
            val manager =
                reactContext.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            if (manager == null) {
                promise.resolve("high")
                return
            }
            val lowRam = manager.isLowRamDevice
            val memoryClass = manager.memoryClass
            val largeMemoryClass = manager.largeMemoryClass
            val tier = when {
                lowRam -> "low"
                // largeHeap 应用被单独放宽了内存额度，能扛住全量特效
                largeMemoryClass >= 256 && memoryClass >= 256 -> "high"
                memoryClass >= 192 -> "medium"
                else -> "low"
            }
            promise.resolve(tier)
        } catch (e: Exception) {
            // 查询失败时按中等档位处理，既不误伤体验，也不让特效失控
            promise.resolve("medium")
        }
    }

    // ---------- 崩溃与运行诊断日志 ----------

    /**
     * 读取诊断日志：运行日志（播放失败 / 音源解析 / 网络请求）+ 崩溃日志。
     * 两者分节展示，方便用户一键复制后直接定位"为什么失败"。
     */
    @ReactMethod
    fun readCrashLog(promise: Promise) {
        val runtime = AppLog.read().trim()
        val crash = CrashReporter.readLastCrash().trim()
        val combined = buildString {
            if (runtime.isNotEmpty()) {
                appendLine("===== 运行日志（播放 / 音源 / 网络）=====")
                appendLine(runtime)
            }
            if (crash.isNotEmpty()) {
                if (isNotEmpty()) appendLine()
                appendLine("===== 崩溃日志 =====")
                appendLine(crash)
            }
        }.trim()
        promise.resolve(combined)
    }

    /** 由 JS 侧写入一条运行日志（播放请求、解析阶段、失败原因等）。 */
    @ReactMethod
    fun appendAppLog(level: String, tag: String, message: String, promise: Promise) {
        when (level.uppercase()) {
            "E", "ERROR" -> AppLog.e(tag, message)
            "W", "WARN" -> AppLog.w(tag, message)
            else -> AppLog.i(tag, message)
        }
        promise.resolve(true)
    }

    /** 读取当前安装包的版本号与 versionCode，供设置页显示、核对是否装到新包。 */
    @ReactMethod
    fun getAppVersion(promise: Promise) {
        try {
            val pm = reactContext.packageManager
            val info = pm.getPackageInfo(reactContext.packageName, 0)
            val result = Arguments.createMap().apply {
                putString("versionName", info.versionName ?: "")
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    putInt("versionCode", info.longVersionCode.toInt())
                } else {
                    @Suppress("DEPRECATION")
                    putInt("versionCode", info.versionCode)
                }
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("E_APP_VERSION", e.message ?: "读取版本失败", e)
        }
    }

    /** 把长文本（崩溃日志等）写入系统剪贴板，供用户一键复制发给开发者。 */
    @ReactMethod
    fun copyToClipboard(text: String, promise: Promise) {
        try {
            val manager =
                reactContext.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
            if (manager == null) {
                promise.resolve(false)
                return
            }
            manager.setPrimaryClip(ClipData.newPlainText("yuune", text))
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("E_CLIPBOARD", e.message ?: "复制失败", e)
        }
    }

    /** 读取系统剪贴板文本（链接导入时自动填充用），读不到返回空串。 */
    @ReactMethod
    fun getClipboardText(promise: Promise) {
        try {
            val manager =
                reactContext.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
            val text = manager?.primaryClip?.getItemAt(0)?.text?.toString() ?: ""
            promise.resolve(text)
        } catch (e: Exception) {
            promise.resolve("")
        }
    }

    /** 清除运行日志与崩溃日志。 */
    @ReactMethod
    fun clearCrashLog(promise: Promise) {
        CrashReporter.clearLastCrash()
        AppLog.clear()
        promise.resolve(true)
    }

    /** 由 JS 全局错误处理器写入 JS 侧异常。 */
    @ReactMethod
    fun recordJsError(message: String, stack: String, promise: Promise) {
        CrashReporter.recordJsError(message, stack)
        promise.resolve(true)
    }

    /**
     * 原平台兜底播放：分级唤起导入来源的官方音乐 App。
     *
     * 依次尝试：直达播放 scheme（定向包名）→ 原曲网页（定向包名，走 App Links）→
     * 通用 ACTION_VIEW 网页（交给系统选择器 / 浏览器）。
     * 返回 mode=app/browser/none 与 installed，供 JS 给出准确提示。
     */
    @ReactMethod
    fun openOriginPlayer(
        packageName: String,
        deepLink: String,
        webUrl: String,
        marketUri: String,
        promise: Promise
    ) {
        mainHandler.post {
            try {
                val pm = reactContext.packageManager
                val installed = try {
                    pm.getPackageInfo(packageName, 0) != null
                } catch (e: PackageManager.NameNotFoundException) {
                    false
                }
                val candidates = mutableListOf<Intent>()
                if (installed) {
                    if (deepLink.isNotBlank()) {
                        candidates += Intent(Intent.ACTION_VIEW, Uri.parse(deepLink))
                            .setPackage(packageName)
                    }
                    candidates += Intent(Intent.ACTION_VIEW, Uri.parse(webUrl))
                        .setPackage(packageName)
                }
                candidates += Intent(Intent.ACTION_VIEW, Uri.parse(webUrl))

                var launched: String? = null
                for (intent in candidates) {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    if (intent.resolveActivity(pm) == null) {
                        continue
                    }
                    try {
                        reactContext.startActivity(intent)
                        launched = if (intent.`package` == packageName) "app" else "browser"
                        break
                    } catch (_: Exception) {
                        // 当前候选无法启动，继续尝试下一级降级
                    }
                }

                val result = Arguments.createMap().apply {
                    putString("mode", launched ?: "none")
                    putBoolean("installed", installed)
                    putString("packageName", packageName)
                    putString("marketUri", marketUri)
                }
                promise.resolve(result)
            } catch (e: Exception) {
                promise.reject("E_OPEN_ORIGIN", e.message ?: "唤起原平台失败", e)
            }
        }
    }

    private fun mimeForDownloadName(name: String): String = when (
        name.substringAfterLast('.', "").lowercase()
    ) {
        "m4a", "aac" -> "audio/mp4"
        "flac" -> "audio/flac"
        "ogg", "opus" -> "audio/ogg"
        "wav" -> "audio/wav"
        else -> "audio/mpeg"
    }

    private fun extForDownloadMime(mime: String): String = when {
        mime.contains("flac") -> "flac"
        mime.contains("mp4") || mime.contains("m4a") || mime.contains("aac") -> "m4a"
        mime.contains("ogg") || mime.contains("opus") -> "ogg"
        mime.contains("wav") -> "wav"
        else -> "mp3"
    }

    /**
     * 下载已匹配音频到手机 Music/Yuune 目录，并写入 MediaStore，
     * 让系统文件管理器、音乐播放器都能直接看到。
     */
    @ReactMethod
    fun downloadAudio(
        url: String,
        headersJson: String,
        fileName: String,
        title: String,
        artist: String,
        album: String,
        promise: Promise
    ) {
        downloadExecutor.execute {
            var connection: HttpURLConnection? = null
            var pendingUri: Uri? = null
            var legacyFile: File? = null
            var completed = false
            try {
                var safeName = fileName.replace(Regex("[\\\\/:*?\"<>|\\u0000-\\u001f]"), "_")
                    .trim('.', ' ')
                    .ifBlank { "yuune_audio.mp3" }
                var mime = mimeForDownloadName(safeName)
                val headers = JSONObject(headersJson.ifBlank { "{}" })
                connection = URL(url).openConnection() as HttpURLConnection
                connection.instanceFollowRedirects = true
                connection.connectTimeout = 15000
                connection.readTimeout = 60000
                connection.setRequestProperty(
                    "User-Agent",
                    "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
                )
                val keys = headers.keys()
                while (keys.hasNext()) {
                    val key = keys.next()
                    val value = headers.optString(key, "")
                    if (key.isNotBlank() && value.isNotBlank()) {
                        connection.setRequestProperty(key, value)
                    }
                }
                val status = connection.responseCode
                if (status !in 200..299) {
                    promise.reject("E_DOWNLOAD_HTTP", "音频服务器返回 $status")
                    return@execute
                }
                // 按服务器真实 Content-Type 校准扩展名，避免把 m4a/flac 误标成 mp3
                val rawContentType = connection.contentType?.substringBefore(';')?.trim()?.lowercase()
                if (!rawContentType.isNullOrBlank() &&
                    rawContentType.startsWith("audio/") &&
                    rawContentType != "audio/octet-stream"
                ) {
                    val actualMime = when {
                        rawContentType.contains("mpeg") || rawContentType.contains("mp3") -> "audio/mpeg"
                        rawContentType.contains("flac") -> "audio/flac"
                        rawContentType.contains("mp4") || rawContentType.contains("m4a") || rawContentType.contains("aac") -> "audio/mp4"
                        rawContentType.contains("ogg") || rawContentType.contains("opus") -> "audio/ogg"
                        rawContentType.contains("wav") -> "audio/wav"
                        else -> ""
                    }
                    if (actualMime.isNotBlank() && actualMime != mime) {
                        mime = actualMime
                        safeName = safeName.substringBeforeLast('.') + "." + extForDownloadMime(actualMime)
                    }
                }

                val resolver = reactContext.contentResolver
                val useMediaStore = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                var outputUri: Uri? = null
                var isPublicDir = true
                val values = ContentValues().apply {
                    put(MediaStore.Audio.Media.DISPLAY_NAME, safeName)
                    put(MediaStore.Audio.Media.MIME_TYPE, mime)
                    put(MediaStore.Audio.Media.TITLE, title.ifBlank { safeName })
                    put(MediaStore.Audio.Media.ARTIST, artist)
                    put(MediaStore.Audio.Media.ALBUM, album)
                    if (useMediaStore) {
                        put(
                            MediaStore.Audio.Media.RELATIVE_PATH,
                            "${Environment.DIRECTORY_MUSIC}/Yuune"
                        )
                        put(MediaStore.Audio.Media.IS_PENDING, 1)
                    }
                }
                if (useMediaStore) {
                    outputUri = resolver.insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, values)
                        ?: throw IllegalStateException("无法在 Music/Yuune 创建文件")
                    pendingUri = outputUri
                } else {
                    // Android 9 及以下写公共 Music 目录需要存储权限；没授权时退回应用专属目录，
                    // 至少保证下载成功、能在应用内播放与管理
                    @Suppress("DEPRECATION")
                    val publicDir = File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC),
                        "Yuune"
                    )
                    val canWritePublic = ContextCompat.checkSelfPermission(
                        reactContext,
                        Manifest.permission.WRITE_EXTERNAL_STORAGE
                    ) == PackageManager.PERMISSION_GRANTED
                    val targetDir = if (canWritePublic) {
                        publicDir
                    } else {
                        isPublicDir = false
                        File(reactContext.getExternalFilesDir(Environment.DIRECTORY_MUSIC) ?: reactContext.filesDir, "Yuune")
                    }
                    if (!targetDir.exists() && !targetDir.mkdirs()) {
                        throw IllegalStateException("无法创建下载目录")
                    }
                    legacyFile = File(targetDir, safeName)
                }

                var totalBytes = 0L
                connection.inputStream.use { input ->
                    val target = if (outputUri != null) {
                        resolver.openOutputStream(outputUri!!) ?: throw IllegalStateException("无法写入下载文件")
                    } else {
                        FileOutputStream(legacyFile!!)
                    }
                    target.use { out ->
                        val buffer = ByteArray(64 * 1024)
                        while (true) {
                            val read = input.read(buffer)
                            if (read <= 0) break
                            out.write(buffer, 0, read)
                            totalBytes += read
                        }
                        out.flush()
                    }
                }
                if (totalBytes <= 0L) {
                    throw IllegalStateException("下载内容为空")
                }
                // 服务器声明了长度时必须收满，避免把截断的文件写进媒体库
                val expectedBytes = connection.contentLengthLong
                if (expectedBytes > 0L && totalBytes != expectedBytes) {
                    throw IllegalStateException("下载不完整（$totalBytes/$expectedBytes 字节）")
                }
                if (useMediaStore && outputUri != null) {
                    val clearPending = ContentValues().apply {
                        put(MediaStore.Audio.Media.IS_PENDING, 0)
                    }
                    resolver.update(outputUri!!, clearPending, null, null)
                    pendingUri = null
                } else if (legacyFile != null) {
                    MediaScannerConnection.scanFile(
                        reactContext,
                        arrayOf(legacyFile!!.absolutePath),
                        arrayOf(mime),
                        null
                    )
                }
                completed = true
                // 同名文件已存在时 MediaStore 会自动改名（如「歌 (1).mp3」），
                // 返回真实落盘名才能让下载管理里的删除 / 展示与之对应
                var actualName = safeName
                if (useMediaStore && outputUri != null) {
                    try {
                        resolver.query(
                            outputUri,
                            arrayOf(MediaStore.Audio.Media.DISPLAY_NAME),
                            null,
                            null,
                            null
                        )?.use { cursor ->
                            if (cursor.moveToFirst()) {
                                val column = cursor.getColumnIndex(MediaStore.Audio.Media.DISPLAY_NAME)
                                val name = if (column >= 0) cursor.getString(column) else null
                                if (!name.isNullOrBlank()) {
                                    actualName = name
                                }
                            }
                        }
                    } catch (_: Exception) {
                    }
                }
                val displayPath = when {
                    useMediaStore -> "${Environment.DIRECTORY_MUSIC}/Yuune/$actualName"
                    legacyFile != null && isPublicDir -> "${Environment.DIRECTORY_MUSIC}/Yuune/$actualName"
                    legacyFile != null -> legacyFile!!.absolutePath
                    else -> actualName
                }
                val result = Arguments.createMap().apply {
                    putString("uri", (outputUri?.toString() ?: legacyFile?.toURI()?.toString()) ?: "")
                    putString("fileName", actualName)
                    putString("path", displayPath)
                    putString("mime", mime)
                    putDouble("size", totalBytes.toDouble())
                }
                promise.resolve(result)
            } catch (e: Exception) {
                // 失败时清掉已插入的占位行 / 半截文件，避免在媒体库里留下看不见的坏条目
                if (!completed) {
                    pendingUri?.let { uri ->
                        try {
                            reactContext.contentResolver.delete(uri, null, null)
                        } catch (_: Exception) {
                        }
                    }
                    legacyFile?.let { file ->
                        try {
                            if (file.exists()) {
                                file.delete()
                            }
                        } catch (_: Exception) {
                        }
                    }
                }
                promise.reject("E_DOWNLOAD", e.message ?: "下载失败", e)
            } finally {
                connection?.disconnect()
            }
        }
    }

    /** 删除一条已下载音频（支持 MediaStore content:// 与 legacy 文件路径）。 */
    @ReactMethod
    fun deleteDownloadedFile(fileRef: String, promise: Promise) {
        downloadExecutor.execute {
            try {
                val deleted = if (fileRef.startsWith("content://")) {
                    reactContext.contentResolver.delete(Uri.parse(fileRef), null, null) > 0
                } else {
                    val file = File(fileRef)
                    file.exists() && file.delete()
                }
                promise.resolve(deleted)
            } catch (e: Exception) {
                promise.reject("E_DELETE_DOWNLOAD", e.message ?: "删除失败", e)
            }
        }
    }

    /** 打开系统文件管理器并定位到 Music/Yuune 目录。 */
    @ReactMethod
    fun openMusicFolder(promise: Promise) {
        mainHandler.post {
            try {
                val pm = reactContext.packageManager
                val folderUri = DocumentsContract.buildDocumentUri(
                    "com.android.externalstorage.documents",
                    "primary:${Environment.DIRECTORY_MUSIC}/Yuune"
                )
                val base = Intent(Intent.ACTION_VIEW)
                    .setDataAndType(folderUri, "vnd.android.document/directory")
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                val candidates = mutableListOf<Intent>()
                for (pkg in listOf("com.google.android.documentsui", "com.android.documentsui")) {
                    val intent = Intent(base).setPackage(pkg)
                    if (intent.resolveActivity(pm) != null) {
                        candidates += intent
                    }
                }
                candidates += base
                var opened = false
                for (intent in candidates) {
                    try {
                        reactContext.startActivity(intent)
                        opened = true
                        break
                    } catch (_: Exception) {
                        // 继续尝试下一个文件管理器候选
                    }
                }
                promise.resolve(opened)
            } catch (e: Exception) {
                promise.reject("E_OPEN_FOLDER", e.message ?: "打开文件夹失败", e)
            }
        }
    }

    // ==================== 应用内更新（后台断点续传下载 APK） ====================

    private fun sanitizeVersion(version: String): String =
        version.replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank { "unknown" }

    private fun updatesDir(): File {
        // 回退目录必须与 file_paths.xml 的 files-path（path="updates/"）一致，
        // 否则安装时 FileProvider.getUriForFile 会因路径不在白名单里而抛异常
        val base = reactContext.getExternalFilesDir(null)
            ?: reactContext.filesDir
        val dir = File(base, "updates")
        if (!dir.exists()) {
            dir.mkdirs()
        }
        return dir
    }

    private fun normalizeVariant(variant: String): String =
        if (variant == "lite") "lite" else "full"

    private fun variantSuffix(variant: String): String =
        if (normalizeVariant(variant) == "lite") "-lite" else ""

    private fun updateApkFile(version: String, variant: String): File =
        File(updatesDir(), "yuune-${sanitizeVersion(version)}${variantSuffix(variant)}.apk")

    private fun updatePartFile(version: String, variant: String): File =
        File(updatesDir(), "yuune-${sanitizeVersion(version)}${variantSuffix(variant)}.apk.part")

    private fun updateMetaFile(version: String, variant: String): File =
        File(updatesDir(), "yuune-${sanitizeVersion(version)}${variantSuffix(variant)}.json")

    /** APK 本质是 ZIP 容器：文件头必须是 PK 标记，避免把错误页 / 截断文件当成安装包 */
    private fun looksLikeZipArchive(file: File): Boolean {
        if (!file.exists() || file.length() < 4L) {
            return false
        }
        return try {
            FileInputStream(file).use { input ->
                val header = ByteArray(4)
                if (input.read(header) < 4) {
                    return false
                }
                header[0] == 0x50.toByte() &&
                    header[1] == 0x4B.toByte() &&
                    (header[2] == 0x03.toByte() ||
                        header[2] == 0x05.toByte() ||
                        header[2] == 0x07.toByte())
            }
        } catch (_: Exception) {
            false
        }
    }

    /** 语义化版本比较：正数表示 a 更新。 */
    private fun compareAppVersions(a: String, b: String): Int {
        fun parse(v: String): List<Int> = v.trim()
            .removePrefix("v").removePrefix("V")
            .substringBefore('-')
            .split('.')
            .map { it.toIntOrNull() ?: 0 }
        val pa = parse(a)
        val pb = parse(b)
        for (i in 0 until maxOf(pa.size, pb.size)) {
            val x = pa.getOrElse(i) { 0 }
            val y = pb.getOrElse(i) { 0 }
            if (x != y) return x - y
        }
        return 0
    }

    private fun emitUpdateProgress(payload: com.facebook.react.bridge.WritableMap) {
        if (!reactContext.hasActiveReactInstance()) {
            return
        }
        mainHandler.post {
            if (reactContext.hasActiveReactInstance()) {
                reactContext.emitDeviceEvent("YuuneUpdateProgress", payload)
            }
        }
    }

    private fun updateProgressEvent(
        version: String,
        variant: String,
        received: Long,
        total: Long,
        phase: String,
        message: String = "",
    ) = Arguments.createMap().apply {
        putString("version", version)
        putString("variant", variant)
        putDouble("received", received.toDouble())
        putDouble("total", total.toDouble())
        putString("phase", phase)
        if (message.isNotBlank()) {
            putString("message", message)
        }
    }

    /** 查询某个版本的更新包状态：半成品大小与是否完整。 */
    @ReactMethod
    fun getUpdateApkStatus(version: String, variant: String, promise: Promise) {
        downloadExecutor.execute {
            try {
                val safe = sanitizeVersion(version)
                val safeVariant = normalizeVariant(variant)
                val apk = updateApkFile(safe, safeVariant)
                val part = updatePartFile(safe, safeVariant)
                val complete = apk.exists() && apk.length() > 0L
                val result = Arguments.createMap().apply {
                    putString("version", safe)
                    putString("variant", safeVariant)
                    putDouble("partialSize", (if (complete) 0L else part.length()).toDouble())
                    putDouble("completeSize", (if (complete) apk.length() else 0L).toDouble())
                    putBoolean("complete", complete)
                    putString("path", apk.absolutePath)
                }
                promise.resolve(result)
            } catch (e: Exception) {
                promise.reject("E_UPDATE_STATUS", e.message ?: "查询更新包状态失败", e)
            }
        }
    }

    /**
     * 后台断点续传下载更新 APK：
     * - 半成品存于 Android/data 包私有目录 updates 下的 .apk.part 文件，跨进程与网络波动保留；
     * - 已有半成品时发送 Range 请求接续下载，服务器不支持 Range 时自动从头重下；
     * - 下载完成后改名 .apk 并写 meta 标记，进度通过 YuuneUpdateProgress 事件上报；
     * - v0.90.0：expectedSha256 非空时下载完成后先验 SHA-256，不匹配直接丢弃成品与半成品并报错。
     */
    @ReactMethod
    fun downloadUpdateApk(
        url: String,
        version: String,
        variant: String,
        expectedSha256: String,
        promise: Promise,
    ) {
        downloadExecutor.execute {
            var connection: HttpURLConnection? = null
            val safe = sanitizeVersion(version)
            val safeVariant = normalizeVariant(variant)
            try {
                // v0.90.0：更新包属于第一方请求，强制 HTTPS，杜绝降级明文下载
                if (!url.startsWith("https://")) {
                    promise.reject("E_UPDATE_HTTP", "更新包下载地址必须为 HTTPS")
                    return@execute
                }
                val part = updatePartFile(safe, safeVariant)
                val meta = updateMetaFile(safe, safeVariant)
                // 换了下载地址（新 Release 替换资产）时丢弃旧半成品
                if (meta.exists()) {
                    try {
                        val old = JSONObject(meta.readText())
                        if (old.optString("url") != url) {
                            part.delete()
                            meta.delete()
                        }
                    } catch (_: Exception) {
                        meta.delete()
                    }
                }
                val resumed = part.length()
                var retriedFresh = false
                var total = -1L
                var append = false
                while (true) {
                    connection = URL(url).openConnection() as HttpURLConnection
                    connection!!.instanceFollowRedirects = true
                    connection!!.connectTimeout = 15000
                    connection!!.readTimeout = 60000
                    connection!!.setRequestProperty(
                        "User-Agent",
                        "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
                    )
                    val resumeFrom = if (retriedFresh) 0L else resumed
                    if (resumeFrom > 0L) {
                        connection!!.setRequestProperty("Range", "bytes=$resumeFrom-")
                    }
                    val status = connection!!.responseCode
                    if (status == 416 && resumeFrom > 0L && !retriedFresh) {
                        // 本地半成品已不可续传（比远端还大 / 资源已替换）：丢弃后从头下载一次
                        part.delete()
                        retriedFresh = true
                        connection!!.disconnect()
                        connection = null
                        continue
                    }
                    if (status != 200 && status != 206) {
                        promise.reject("E_UPDATE_HTTP", "更新服务器返回 $status")
                        return@execute
                    }
                    append = status == 206 && resumeFrom > 0L
                    // 服务器不支持断点续传：从头重下
                    if (!append && resumeFrom > 0L) {
                        part.delete()
                    }
                    val contentLength = connection!!.contentLengthLong
                    total = when {
                        append -> resumeFrom + contentLength
                        contentLength > 0L -> contentLength
                        else -> -1L
                    }
                    var received = if (append) resumeFrom else 0L
                    var lastEmit = 0L
                    connection!!.inputStream.use { input ->
                        FileOutputStream(part, append).use { out ->
                            val buffer = ByteArray(128 * 1024)
                            while (true) {
                                val read = input.read(buffer)
                                if (read <= 0) break
                                out.write(buffer, 0, read)
                                received += read
                                val now = System.currentTimeMillis()
                                if (now - lastEmit > 400L) {
                                    lastEmit = now
                                    emitUpdateProgress(
                                        updateProgressEvent(safe, safeVariant, received, total, "downloading")
                                    )
                                }
                            }
                            out.flush()
                        }
                    }
                    if (received <= 0L) {
                        throw IOException("更新包内容为空")
                    }
                    val expected = if (append) resumeFrom + contentLength else contentLength
                    if (expected > 0L && received != expected) {
                        // 连接中途断开 / 被截断：保留半成品供下次续传，但不能当完整包安装
                        throw IOException("更新包下载不完整（$received/$expected 字节）")
                    }
                    if (!looksLikeZipArchive(part)) {
                        part.delete()
                        throw IOException("更新包校验失败：文件不是有效的 APK")
                    }
                    break
                }
                val apk = updateApkFile(safe, safeVariant)
                if (!part.renameTo(apk)) {
                    part.copyTo(apk, overwrite = true)
                    part.delete()
                }
                // v0.90.0：完整性校验。Release 说明提供摘要时必须一致，
                // 否则删除成品/半成品/meta，防止被替换的安装包进入安装流程
                val expectedDigest = expectedSha256.trim().lowercase()
                if (expectedDigest.isNotEmpty()) {
                    val actualDigest = sha256File(apk)
                    if (actualDigest != expectedDigest) {
                        apk.delete()
                        part.delete()
                        meta.delete()
                        throw IOException("更新包完整性校验失败：SHA-256 不匹配（可能被替换或下载损坏）")
                    }
                }
                meta.writeText(JSONObject().apply {
                    put("url", url)
                    put("version", safe)
                    put("variant", safeVariant)
                    put("size", apk.length())
                    put("complete", true)
                    if (expectedDigest.isNotEmpty()) {
                        put("sha256", expectedDigest)
                    }
                }.toString())
                emitUpdateProgress(updateProgressEvent(safe, safeVariant, apk.length(), apk.length(), "done"))
                val result = Arguments.createMap().apply {
                    putString("path", apk.absolutePath)
                    putDouble("size", apk.length().toDouble())
                    putBoolean("resumed", append)
                }
                promise.resolve(result)
            } catch (e: Exception) {
                // 失败保留半成品，等下次进入应用或手动重试时续传
                emitUpdateProgress(
                    updateProgressEvent(safe, safeVariant, 0L, -1L, "error", e.message ?: "下载失败")
                )
                promise.reject("E_UPDATE_DOWNLOAD", e.message ?: "下载更新包失败", e)
            } finally {
                connection?.disconnect()
            }
        }
    }

    /** 流式计算文件 SHA-256（hex 小写），不整读进内存。 */
    private fun sha256File(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { input ->
            val buffer = ByteArray(128 * 1024)
            while (true) {
                val read = input.read(buffer)
                if (read <= 0) break
                digest.update(buffer, 0, read)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    /** 读取一个包（已安装应用或 APK 文件）的签名证书 SHA-256 指纹集合。 */
    private fun packageCertSha256(
        packageInfo: android.content.pm.PackageInfo,
    ): Set<String> {
        val signatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            packageInfo.signingInfo?.apkContentsSigners?.toList() ?: emptyList()
        } else {
            @Suppress("DEPRECATION")
            packageInfo.signatures?.toList() ?: emptyList()
        }
        return signatures.mapNotNull { sig ->
            try {
                val md = MessageDigest.getInstance("SHA-256")
                md.update(sig.toByteArray())
                md.digest().joinToString("") { "%02x".format(it) }
            } catch (_: Exception) {
                null
            }
        }.toSet()
    }

    /** 当前已安装应用的签名证书指纹集合。 */
    private fun currentAppCertSha256(): Set<String> {
        return try {
            val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P)
                PackageManager.GET_SIGNING_CERTIFICATES
            else
                @Suppress("DEPRECATION") PackageManager.GET_SIGNATURES
            val info = reactContext.packageManager.getPackageInfo(
                reactContext.packageName, flags
            )
            packageCertSha256(info)
        } catch (_: Exception) {
            emptySet()
        }
    }

    /** 待安装 APK 文件的签名证书指纹集合；无法解析时返回空集合。 */
    private fun apkFileCertSha256(file: File): Set<String> {
        return try {
            val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P)
                PackageManager.GET_SIGNING_CERTIFICATES
            else
                @Suppress("DEPRECATION") PackageManager.GET_SIGNATURES
            val info = reactContext.packageManager
                .getPackageArchiveInfo(file.absolutePath, flags) ?: return emptySet()
            packageCertSha256(info)
        } catch (_: Exception) {
            emptySet()
        }
    }

    /** 拉起系统安装器安装更新包；无安装权限时先跳转授权页。 */
    @ReactMethod
    fun installUpdateApk(version: String, variant: String, promise: Promise) {
        mainHandler.post {
            try {
                val apk = updateApkFile(version, normalizeVariant(variant))
                if (!apk.exists() || apk.length() <= 0L || !looksLikeZipArchive(apk)) {
                    promise.reject("E_UPDATE_NO_APK", "更新包不存在或尚未下载完成")
                    return@post
                }
                // v0.90.0：安装前校验更新包签名证书与当前应用一致。
                // 不一致（如被重打包，或用户从旧签名版本升级）时阻止安装并返回专门状态，
                // 由界面提示用户卸载后重新安装，绝不静默继续。
                val apkCerts = apkFileCertSha256(apk)
                val currentCerts = currentAppCertSha256()
                if (apkCerts.isEmpty() || currentCerts.isEmpty() ||
                    apkCerts.intersect(currentCerts).isEmpty()
                ) {
                    promise.resolve(Arguments.createMap().apply {
                        putString("status", "signatureMismatch")
                    })
                    return@post
                }
                val pm = reactContext.packageManager
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                    !pm.canRequestPackageInstalls()
                ) {
                    try {
                        val intent = Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:${reactContext.packageName}")
                        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        reactContext.startActivity(intent)
                    } catch (_: Exception) {
                        val fallback = Intent(Settings.ACTION_SECURITY_SETTINGS)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        reactContext.startActivity(fallback)
                    }
                    promise.resolve(Arguments.createMap().apply {
                        putString("status", "permission")
                    })
                    return@post
                }
                val uri: Uri = androidx.core.content.FileProvider.getUriForFile(
                    reactContext,
                    "${reactContext.packageName}.fileprovider",
                    apk
                )
                val intent = Intent(Intent.ACTION_INSTALL_PACKAGE).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    addFlags(
                        Intent.FLAG_GRANT_READ_URI_PERMISSION or
                            Intent.FLAG_ACTIVITY_NEW_TASK
                    )
                }
                reactContext.startActivity(intent)
                promise.resolve(Arguments.createMap().apply {
                    putString("status", "installing")
                })
            } catch (e: Exception) {
                promise.reject("E_UPDATE_INSTALL", e.message ?: "无法拉起安装器", e)
            }
        }
    }

    /** 删除某个版本的更新包（半成品、成品与 meta 一起清理）。 */
    @ReactMethod
    fun deleteUpdateApk(version: String, variant: String, promise: Promise) {
        downloadExecutor.execute {
            try {
                val safe = sanitizeVersion(version)
                val safeVariant = normalizeVariant(variant)
                val deleted = updatePartFile(safe, safeVariant).delete() or
                    updateMetaFile(safe, safeVariant).delete() or
                    updateApkFile(safe, safeVariant).delete()
                promise.resolve(deleted)
            } catch (e: Exception) {
                promise.reject("E_UPDATE_DELETE", e.message ?: "删除更新包失败", e)
            }
        }
    }

    /**
     * 启动清理：删除已不需要的更新包。
     * 版本小于等于当前版本的都视为「已安装或过期」，直接删除；
     * 比当前版本新的（下载完还没装）保留，供用户继续安装。
     */
    @ReactMethod
    fun cleanupUpdateApks(currentVersion: String, promise: Promise) {
        downloadExecutor.execute {
            try {
                var removed = 0
                val dir = updatesDir()
                for (file in dir.listFiles() ?: emptyArray()) {
                    val name = file.name
                    if (!name.startsWith("yuune-")) {
                        continue
                    }
                    val version = name
                        .removePrefix("yuune-")
                        .removeSuffix(".apk.part")
                        .removeSuffix(".apk")
                        .removeSuffix(".json")
                    if (compareAppVersions(version, currentVersion) <= 0) {
                        if (file.delete()) {
                            removed += 1
                        }
                    }
                }
                promise.resolve(removed)
            } catch (e: Exception) {
                promise.reject("E_UPDATE_CLEANUP", e.message ?: "清理更新包失败", e)
            }
        }
    }

    // ==================== 后台匹配保活（前台服务 + WakeLock） ====================

    /**
     * 启动歌单批量匹配的后台保活：前台服务通知 + 局部 WakeLock，
     * 保证锁屏 / 切到其他 App 后 JS 仍能持续请求音源并按原速度匹配。
     */
    @ReactMethod
    fun startMatchKeepAlive(title: String, text: String, promise: Promise) {
        try {
            MatchKeepAliveService.start(reactContext, title, text)
            promise.resolve(true)
        } catch (e: Exception) {
            AppLog.w("MatchKeepAlive", "start failed: ${e.message}")
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun updateMatchKeepAlive(text: String, promise: Promise) {
        try {
            MatchKeepAliveService.update(text)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun stopMatchKeepAlive(promise: Promise) {
        try {
            MatchKeepAliveService.stop(reactContext)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.resolve(false)
        }
    }
}
