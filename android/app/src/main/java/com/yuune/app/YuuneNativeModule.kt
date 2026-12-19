package com.yuune.app

import android.Manifest
import android.app.Activity
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import androidx.core.content.ContextCompat
import androidx.media3.common.Player
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.yuune.app.media.ColorExtractor
import com.yuune.app.playback.PlaybackBus
import com.yuune.app.playback.PlaybackService
import java.util.concurrent.Executors

class YuuneNativeModule(
    private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

    companion object {
        private const val NAME = "YuuneNative"
        private const val REQUEST_AUDIO_PERMISSION = 4201
        private const val REQUEST_NOTIFICATION_PERMISSION = 4202
    }

    private val executor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private var pendingAudioPromise: Promise? = null
    private var pendingNotificationPromise: Promise? = null

    private val prefs = reactContext.getSharedPreferences("yuune_store", Context.MODE_PRIVATE)

    private val busListener: (PlaybackBus.State) -> Unit = { state ->
        mainHandler.post {
            emitState(state)
        }
    }

    private val permissionListener = object : BaseActivityEventListener() {
        override fun onRequestPermissionsResult(
            activity: Activity,
            requestCode: Int,
            permissions: Array<out String>,
            grantResults: IntArray,
        ) {
            val granted = grantResults.isNotEmpty() &&
                grantResults[0] == PackageManager.PERMISSION_GRANTED
            if (requestCode == REQUEST_AUDIO_PERMISSION) {
                pendingAudioPromise?.resolve(granted)
                pendingAudioPromise = null
            } else if (requestCode == REQUEST_NOTIFICATION_PERMISSION) {
                pendingNotificationPromise?.resolve(granted)
                pendingNotificationPromise = null
            }
        }
    }

    init {
        PlaybackBus.addListener(busListener)
        reactContext.addActivityEventListener(permissionListener)
    }

    override fun getName(): String = NAME

    override fun invalidate() {
        PlaybackBus.removeListener(busListener)
        reactContext.removeActivityEventListener(permissionListener)
        pendingAudioPromise?.resolve(false)
        pendingAudioPromise = null
        pendingNotificationPromise?.resolve(false)
        pendingNotificationPromise = null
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
        val activity = currentActivity
        if (activity == null) {
            promise.reject("E_NO_ACTIVITY", "当前没有可用的界面")
            return
        }
        pendingAudioPromise?.resolve(false)
        pendingAudioPromise = promise
        activity.requestPermissions(arrayOf(permission), REQUEST_AUDIO_PERMISSION)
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
        val activity = currentActivity
        if (activity == null) {
            promise.resolve(false)
            return
        }
        pendingNotificationPromise?.resolve(false)
        pendingNotificationPromise = promise
        activity.requestPermissions(arrayOf(permission), REQUEST_NOTIFICATION_PERMISSION)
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
                            putString(
                                "albumArtUri",
                                "content://media/external/audio/albumart/$albumId",
                            )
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
    fun playQueue(items: ReadableArray, startIndex: Int, playWhenReady: Boolean, promise: Promise) {
        try {
            val urls = ArrayList<String>()
            val ids = ArrayList<String>()
            val titles = ArrayList<String>()
            val artists = ArrayList<String>()
            val albums = ArrayList<String>()
            val artworks = ArrayList<String>()
            for (index in 0 until items.size()) {
                val map = items.getMap(index) ?: continue
                urls.add(stringOf(map, "url"))
                ids.add(stringOf(map, "id"))
                titles.add(stringOf(map, "title"))
                artists.add(stringOf(map, "artist"))
                albums.add(stringOf(map, "album"))
                artworks.add(optionalStringOf(map, "artwork") ?: "")
            }
            val intent = Intent(reactContext, PlaybackService::class.java).apply {
                action = PlaybackService.ACTION_PLAY_QUEUE
                putStringArrayListExtra(PlaybackService.EXTRA_URLS, urls)
                putStringArrayListExtra(PlaybackService.EXTRA_IDS, ids)
                putStringArrayListExtra(PlaybackService.EXTRA_TITLES, titles)
                putStringArrayListExtra(PlaybackService.EXTRA_ARTISTS, artists)
                putStringArrayListExtra(PlaybackService.EXTRA_ALBUMS, albums)
                putStringArrayListExtra(PlaybackService.EXTRA_ARTWORKS, artworks)
                putExtra(PlaybackService.EXTRA_INDEX, startIndex)
                putExtra(PlaybackService.EXTRA_PLAY_WHEN_READY, playWhenReady)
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
        withService { it.setRepeatMode(mapped) }
        promise.resolve(true)
    }

    @ReactMethod
    fun setShuffle(enabled: Boolean, promise: Promise) {
        withService { it.setShuffleMode(enabled) }
        promise.resolve(true)
    }

    @ReactMethod
    fun setVolume(volume: Double, promise: Promise) {
        withService { it.setPlaybackVolume(volume.toFloat()) }
        promise.resolve(true)
    }

    @ReactMethod
    fun getPlaybackState(promise: Promise) {
        val state = PlaybackBus.lastState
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

    @ReactMethod
    fun setLyricLine(line: String?, promise: Promise) {
        withService { it.setLyricLine(line) }
        promise.resolve(true)
    }

    @ReactMethod
    fun insertNext(item: ReadableMap, promise: Promise) {
        val id = stringOf(item, "id")
        val url = stringOf(item, "url")
        val title = stringOf(item, "title")
        val artist = stringOf(item, "artist")
        val album = stringOf(item, "album")
        val artwork = optionalStringOf(item, "artwork")
        if (url.isNotBlank()) {
            withService { it.insertNext(id, url, title, artist, album, artwork) }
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
}
