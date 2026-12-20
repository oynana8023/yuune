package com.yuune.app

import android.Manifest
import android.app.Activity
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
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
import java.util.concurrent.Executors

class YuuneNativeModule(
    private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

    companion object {
        private const val NAME = "YuuneNative"
        private const val REQUEST_PICK_PLUGIN = 4711
        private const val REQUEST_OVERLAY = 4712
        private const val MAX_PLUGIN_FILE_BYTES = 1024 * 1024
    }

    private val executor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())

    private val prefs = reactContext.getSharedPreferences("yuune_store", Context.MODE_PRIVATE)

    private var musicFreeSandbox: MusicFreeSandbox? = null
    private var pendingFilePromise: Promise? = null
    private var pendingOverlayPromise: Promise? = null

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

    init {
        PlaybackBus.addListener(busListener)
        reactContext.addActivityEventListener(activityEventListener)
        reactContext.addLifecycleEventListener(lifecycleListener)
    }

    override fun getName(): String = NAME

    override fun invalidate() {
        PlaybackBus.removeListener(busListener)
        PermissionBridge.cancelPending()
        pendingFilePromise?.resolve(null)
        pendingFilePromise = null
        pendingOverlayPromise?.resolve(false)
        pendingOverlayPromise = null
        reactContext.removeActivityEventListener(activityEventListener)
        reactContext.removeLifecycleEventListener(lifecycleListener)
        musicFreeSandbox?.destroy()
        musicFreeSandbox = null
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
                    val idCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
                    val titleCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE)
                    val artistCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST)
                    val albumCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM)
                    val albumIdCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM_ID)
                    val durationCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION)
                    val dateAddedCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.DATE_ADDED)
                    val trackCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.TRACK)
                    val displayNameCol = c.getColumnIndex(MediaStore.Audio.Media.DISPLAY_NAME)
                    val coverCache = HashMap<Long, String>()
                    while (c.moveToNext()) {
                        val id = c.getLong(idCol)
                        val duration = c.getLong(durationCol)
                        if (duration <= 0) {
                            continue
                        }
                        val albumId = c.getLong(albumIdCol)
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
                            putString("title", clean(c.getString(titleCol)))
                            putString("artist", clean(c.getString(artistCol)))
                            putString("album", clean(c.getString(albumCol)))
                            putString("albumId", albumId.toString())
                            putDouble("duration", duration.toDouble())
                            putDouble("dateAdded", c.getLong(dateAddedCol) * 1000.0)
                            putInt("trackNumber", c.getInt(trackCol))
                            putString("uri", contentUri.toString())
                            putString("albumArtUri", artUri)
                            if (displayNameCol >= 0) {
                                putString("fileName", clean(c.getString(displayNameCol)))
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

    // ---------- MusicFree JS 插件沙箱 ----------

    private fun sandbox(): MusicFreeSandbox {
        return musicFreeSandbox ?: MusicFreeSandbox(reactContext).also {
            musicFreeSandbox = it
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
            reactContext.startForegroundService(intent)
            promise.resolve(true)
        } catch (e: Exception) {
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
}
