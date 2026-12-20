package com.yuune.app.playback

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.drawable.Icon
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.widget.RemoteViews
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.MediaSource
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import com.yuune.app.MainActivity
import com.yuune.app.R
import java.io.File
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * 前台媒体播放服务：基于 Media3 ExoPlayer + MediaSession，
 * 负责后台播放、自定义美化通知栏 / 锁屏控制、音频焦点和线控。
 */
@OptIn(UnstableApi::class)
class PlaybackService : MediaSessionService() {

    companion object {
        const val ACTION_PLAY_QUEUE = "com.yuune.app.action.PLAY_QUEUE"
        const val ACTION_TOGGLE = "com.yuune.app.action.TOGGLE"
        const val ACTION_PREV = "com.yuune.app.action.PREV"
        const val ACTION_NEXT = "com.yuune.app.action.NEXT"
        const val ACTION_STOP = "com.yuune.app.action.STOP"
        const val EXTRA_URLS = "urls"
        const val EXTRA_IDS = "ids"
        const val EXTRA_TITLES = "titles"
        const val EXTRA_ARTISTS = "artists"
        const val EXTRA_ALBUMS = "albums"
        const val EXTRA_ARTWORKS = "artworks"
        const val EXTRA_HEADERS = "headers"
        const val EXTRA_INDEX = "index"
        const val EXTRA_PLAY_WHEN_READY = "playWhenReady"
        const val EXTRA_START_POSITION = "startPosition"

        private const val CHANNEL_ID = "yuune_playback"
        private const val NOTIFICATION_ID = 4201

        @Volatile
        var instance: PlaybackService? = null
            private set

        private val pendingActions = mutableListOf<(PlaybackService) -> Unit>()

        /**
         * 服务尚未创建时（首次拖进度 / 首次播放的配置调用）暂存动作，
         * 待播放队列加载完成后按调用顺序补应用，避免配置被静默丢弃。
         */
        fun runWhenReady(action: (PlaybackService) -> Unit) {
            val service = instance
            if (service != null) {
                action(service)
            } else {
                synchronized(pendingActions) {
                    pendingActions.add(action)
                }
            }
        }

        fun buildMediaItem(
            id: String,
            url: String,
            title: String,
            artist: String,
            album: String,
            artwork: String?,
            headers: Bundle? = null,
        ): MediaItem {
            val metadataBuilder = MediaMetadata.Builder()
                .setTitle(title)
                .setArtist(artist)
                .setAlbumTitle(album)
                .setExtras(
                    Bundle().apply {
                        putString("originalTitle", title)
                    },
                )
            if (!artwork.isNullOrBlank()) {
                metadataBuilder.setArtworkUri(Uri.parse(artwork))
            }
            val requestMetadata = MediaItem.RequestMetadata.Builder()
                .setMediaUri(Uri.parse(url))
                .apply {
                    if (headers != null && !headers.isEmpty) {
                        setExtras(
                            Bundle().apply {
                                putBundle("httpHeaders", Bundle(headers))
                            },
                        )
                    }
                }
                .build()
            return MediaItem.Builder()
                .setUri(Uri.parse(url))
                .setMediaId(id)
                .setMediaMetadata(metadataBuilder.build())
                .setRequestMetadata(requestMetadata)
                .build()
        }
    }

    private var player: ExoPlayer? = null
    private var mediaSession: MediaSession? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private val artworkExecutor = Executors.newSingleThreadExecutor()
    private var artworkUriCache: String? = null
    private var artworkBitmapCache: Bitmap? = null
    private var artworkLoadingUri: String? = null
    private var foregroundActive = false
    private var channelReady = false

    private val becomingNoisyReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) {
                player?.pause()
            }
        }
    }

    private val playerListener = object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) {
            publishState()
            syncNotification()
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            publishState()
            syncNotification()
        }

        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            publishState()
            syncNotification()
        }

        override fun onPositionDiscontinuity(
            oldPosition: Player.PositionInfo,
            newPosition: Player.PositionInfo,
            reason: Int,
        ) {
            publishState()
        }

        override fun onPlayerError(error: PlaybackException) {
            publishState()
            syncNotification()
        }
    }

    override fun onCreate() {
        super.onCreate()
        instance = this
        ensureNotificationChannel()

        val audioAttributes = AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build()

        val exoPlayer = ExoPlayer.Builder(this)
            .setAudioAttributes(audioAttributes, true)
            .setHandleAudioBecomingNoisy(true)
            .build()
        exoPlayer.addListener(playerListener)
        exoPlayer.repeatMode = Player.REPEAT_MODE_ALL
        player = exoPlayer

        val session = MediaSession.Builder(this, exoPlayer).build()
        mediaSession = session
        // 主动注册会话，保证未通过 MediaController 绑定时也能展示通知并进入前台
        addSession(session)

        val noisyFilter = IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(becomingNoisyReceiver, noisyFilter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            registerReceiver(becomingNoisyReceiver, noisyFilter)
        }
    }

    private fun ensureNotificationChannel() {
        if (channelReady) {
            return
        }
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (manager.getNotificationChannel(CHANNEL_ID) == null) {
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    "播放控制",
                    NotificationManager.IMPORTANCE_LOW,
                ).apply {
                    description = "显示当前播放歌曲与播放控制按钮"
                    setShowBadge(false)
                    enableVibration(false)
                    setSound(null, null)
                }
                manager.createNotificationChannel(channel)
            }
        }
        channelReady = true
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {
        return mediaSession
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_TOGGLE -> {
                val exo = player
                if (exo != null) {
                    if (exo.isPlaying || exo.playWhenReady) {
                        exo.pause()
                    } else {
                        exo.play()
                    }
                    syncNotification()
                }
                return START_STICKY
            }
            ACTION_PREV -> {
                skipPreviousManual()
                syncNotification()
                return START_STICKY
            }
            ACTION_NEXT -> {
                skipNextManual()
                syncNotification()
                return START_STICKY
            }
            ACTION_STOP -> {
                clearQueue()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_PLAY_QUEUE -> {
                handlePlayQueue(intent)
                flushPendingActions()
                return START_STICKY
            }
        }
        return super.onStartCommand(intent, flags, startId)
    }

    /** 接管 Media3 默认通知，替换为与 App 设计一致的自定义播放通知卡片。 */
    override fun onUpdateNotification(
        session: MediaSession,
        startInForegroundRequired: Boolean,
    ) {
        updateNotification(startInForegroundRequired)
    }

    private fun flushPendingActions() {
        val actions = synchronized(pendingActions) {
            val copy = pendingActions.toList()
            pendingActions.clear()
            copy
        }
        actions.forEach { it(this) }
    }

    override fun onDestroy() {
        if (instance === this) {
            instance = null
        }
        try {
            unregisterReceiver(becomingNoisyReceiver)
        } catch (e: Exception) {
            // 接收器可能尚未注册
        }
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        try {
            stopForeground(Service.STOP_FOREGROUND_REMOVE)
        } catch (_: Exception) {
        }
        foregroundActive = false
        manager?.cancel(NOTIFICATION_ID)
        artworkExecutor.shutdownNow()
        player?.removeListener(playerListener)
        mediaSession?.release()
        mediaSession = null
        player?.release()
        player = null
        super.onDestroy()
    }

    private fun handlePlayQueue(intent: Intent) {
        val exo = player ?: return
        val urls = intent.getStringArrayListExtra(EXTRA_URLS) ?: arrayListOf()
        val ids = intent.getStringArrayListExtra(EXTRA_IDS) ?: arrayListOf()
        val titles = intent.getStringArrayListExtra(EXTRA_TITLES) ?: arrayListOf()
        val artists = intent.getStringArrayListExtra(EXTRA_ARTISTS) ?: arrayListOf()
        val albums = intent.getStringArrayListExtra(EXTRA_ALBUMS) ?: arrayListOf()
        val artworks = intent.getStringArrayListExtra(EXTRA_ARTWORKS) ?: arrayListOf()
        val headerBundles = intent.getParcelableArrayListExtra<Bundle>(EXTRA_HEADERS)
            ?: arrayListOf()

        val sources = ArrayList<MediaSource>(urls.size)
        val requestedStart = intent.getIntExtra(EXTRA_INDEX, 0).coerceAtLeast(0)
        var mappedStart = -1
        for (index in urls.indices) {
            val url = urls[index]
            if (url.isBlank()) {
                continue
            }
            val headers = headerBundles.getOrNull(index)
            val item = buildMediaItem(
                id = ids.getOrNull(index) ?: index.toString(),
                url = url,
                title = titles.getOrNull(index) ?: "",
                artist = artists.getOrNull(index) ?: "",
                album = albums.getOrNull(index) ?: "",
                artwork = artworks.getOrNull(index),
                headers = headers,
            )
            if (index <= requestedStart) {
                mappedStart = sources.size
            }
            sources.add(buildMediaSource(item, headers))
        }
        if (sources.isEmpty()) {
            return
        }
        val startIndex = if (mappedStart in sources.indices) {
            mappedStart
        } else {
            requestedStart.coerceIn(0, sources.size - 1)
        }
        val playWhenReady = intent.getBooleanExtra(EXTRA_PLAY_WHEN_READY, true)
        val startPosition = intent.getLongExtra(EXTRA_START_POSITION, 0L).coerceAtLeast(0L)
        exo.setMediaSources(sources, startIndex, startPosition)
        exo.prepare()
        exo.playWhenReady = playWhenReady
        publishState()
        updateNotification(playWhenReady)
    }

    /**
     * 为单首曲目创建带专属请求头的 MediaSource：
     * B 站 / 抖音等 CDN 会校验 Referer / User-Agent，必须逐条注入到 ExoPlayer 的 HTTP 数据源。
     */
    private fun buildMediaSource(item: MediaItem, headers: Bundle?): MediaSource {
        val httpFactory = DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(15000)
            .setReadTimeoutMs(20000)
            .setUserAgent(
                "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 " +
                    "(KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36 Yuune/0.29",
            )
        if (headers != null && !headers.isEmpty) {
            val requestHeaders = HashMap<String, String>()
            for (key in headers.keySet()) {
                val value = headers.getString(key)
                if (!value.isNullOrEmpty()) {
                    requestHeaders[key] = value
                }
            }
            if (requestHeaders.isNotEmpty()) {
                httpFactory.setDefaultRequestProperties(requestHeaders)
            }
        }
        val dataSourceFactory = DefaultDataSource.Factory(this, httpFactory)
        return DefaultMediaSourceFactory(dataSourceFactory).createMediaSource(item)
    }

    /** 清空队列并停止播放（清空本地数据时调用，避免通知栏残留旧队列）。 */
    fun clearQueue() {
        val exo = player ?: return
        exo.stop()
        exo.clearMediaItems()
        if (foregroundActive) {
            stopForeground(Service.STOP_FOREGROUND_REMOVE)
            foregroundActive = false
        }
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        manager?.cancel(NOTIFICATION_ID)
        publishState()
    }

    fun pausePlayback() {
        player?.pause()
    }

    fun resumePlayback() {
        player?.play()
    }

    fun seekTo(positionMs: Long) {
        player?.seekTo(positionMs.coerceAtLeast(0L))
    }

    fun setRepeatMode(mode: Int) {
        player?.repeatMode = mode
    }

    fun setShuffleMode(enabled: Boolean) {
        player?.shuffleModeEnabled = enabled
    }

    fun setPlaybackVolume(volume: Float) {
        player?.volume = volume.coerceIn(0f, 1f)
    }

    fun skipNextManual() {
        val exo = player ?: return
        val repeat = exo.repeatMode
        val target = if (repeat == Player.REPEAT_MODE_ONE) {
            exo.repeatMode = Player.REPEAT_MODE_OFF
            val next = exo.nextMediaItemIndex
            exo.repeatMode = repeat
            next
        } else {
            exo.nextMediaItemIndex
        }
        if (target != C.INDEX_UNSET) {
            exo.seekTo(target, 0L)
            exo.play()
        }
    }

    fun skipPreviousManual() {
        val exo = player ?: return
        val repeat = exo.repeatMode
        val target = if (repeat == Player.REPEAT_MODE_ONE) {
            exo.repeatMode = Player.REPEAT_MODE_OFF
            val previous = exo.previousMediaItemIndex
            exo.repeatMode = repeat
            previous
        } else {
            exo.previousMediaItemIndex
        }
        if (target != C.INDEX_UNSET && target != exo.currentMediaItemIndex) {
            exo.seekTo(target, 0L)
        } else {
            exo.seekTo(0L)
        }
        exo.play()
    }

    fun insertNext(
        id: String,
        url: String,
        title: String,
        artist: String,
        album: String,
        artwork: String?,
        headers: Bundle? = null,
    ) {
        val exo = player ?: return
        val insertIndex = (exo.currentMediaItemIndex + 1).coerceIn(0, exo.mediaItemCount)
        val item = buildMediaItem(id, url, title, artist, album, artwork, headers)
        exo.addMediaSource(insertIndex, buildMediaSource(item, headers))
    }

    fun removeAt(index: Int) {
        val exo = player ?: return
        if (index in 0 until exo.mediaItemCount) {
            exo.removeMediaItem(index)
        }
    }

    fun seekToIndex(index: Int) {
        val exo = player ?: return
        if (index in 0 until exo.mediaItemCount) {
            exo.seekTo(index, 0L)
            exo.play()
        }
    }

    // ---------- 通知栏 ----------

    private fun syncNotification() {
        val exo = player ?: return
        val state = exo.playbackState
        val active = state != Player.STATE_IDLE && state != Player.STATE_ENDED
        val shouldForeground = active &&
            (exo.playWhenReady || exo.isPlaying || state == Player.STATE_BUFFERING)
        updateNotification(shouldForeground)
    }

    private fun updateNotification(startInForeground: Boolean) {
        val exo = player ?: return
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return
        if (exo.mediaItemCount == 0) {
            if (foregroundActive) {
                stopForeground(Service.STOP_FOREGROUND_REMOVE)
                foregroundActive = false
            }
            manager.cancel(NOTIFICATION_ID)
            return
        }
        val notification = buildNotification(exo)
        if (startInForeground) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK,
                )
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
            foregroundActive = true
        } else {
            if (foregroundActive) {
                stopForeground(Service.STOP_FOREGROUND_DETACH)
                foregroundActive = false
            }
            manager.notify(NOTIFICATION_ID, notification)
        }
    }

    private fun servicePendingIntent(action: String, requestCode: Int): PendingIntent {
        val intent = Intent(this, PlaybackService::class.java).apply {
            this.action = action
        }
        return PendingIntent.getService(
            this,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun buildNotification(exo: ExoPlayer): Notification {
        ensureNotificationChannel()
        val meta = exo.mediaMetadata
        val title = meta?.title?.toString().orEmpty().ifBlank { "予音" }
        val artist = meta?.artist?.toString().orEmpty().ifBlank { "未知歌手" }
        val artworkUri = meta?.artworkUri?.toString()
        val bitmap = artworkFor(artworkUri)
        val playing = exo.isPlaying || exo.playWhenReady

        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val launchIntent = Intent(this, MainActivity::class.java).apply {
            setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        val contentIntent = PendingIntent.getActivity(this, 0, launchIntent, flags)
        val prevIntent = servicePendingIntent(ACTION_PREV, 1)
        val toggleIntent = servicePendingIntent(ACTION_TOGGLE, 2)
        val nextIntent = servicePendingIntent(ACTION_NEXT, 3)
        val stopIntent = servicePendingIntent(ACTION_STOP, 4)

        val views = RemoteViews(packageName, R.layout.notification_player)
        views.setTextViewText(R.id.notif_title, title)
        views.setTextViewText(R.id.notif_artist, artist)
        if (bitmap != null) {
            views.setImageViewBitmap(R.id.notif_cover, bitmap)
        } else {
            views.setImageViewResource(R.id.notif_cover, R.drawable.ic_brand_badge)
        }
        views.setImageViewResource(
            R.id.notif_play,
            if (playing) R.drawable.ic_notif_pause else R.drawable.ic_notif_play,
        )
        views.setOnClickPendingIntent(R.id.notif_root, contentIntent)
        views.setOnClickPendingIntent(R.id.notif_prev, prevIntent)
        views.setOnClickPendingIntent(R.id.notif_play, toggleIntent)
        views.setOnClickPendingIntent(R.id.notif_next, nextIntent)

        val toggleIconRes =
            if (playing) R.drawable.ic_notif_pause else R.drawable.ic_notif_play
        val actions = arrayOf(
            Notification.Action.Builder(
                Icon.createWithResource(this, R.drawable.ic_notif_prev),
                "上一首",
                prevIntent,
            ).build(),
            Notification.Action.Builder(
                Icon.createWithResource(this, toggleIconRes),
                if (playing) "暂停" else "播放",
                toggleIntent,
            ).build(),
            Notification.Action.Builder(
                Icon.createWithResource(this, R.drawable.ic_notif_next),
                "下一首",
                nextIntent,
            ).build(),
        )

        val style = Notification.MediaStyle()
            .setShowActionsInCompactView(0, 1, 2)
        mediaSession?.let { session ->
            style.setMediaSession(session.platformToken)
        }

        val builder = Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_yuune)
            .setContentTitle(title)
            .setContentText(artist)
            .setContentIntent(contentIntent)
            .setDeleteIntent(stopIntent)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setOngoing(playing)
            .setColor(0xFF8C4A4A.toInt())
            .setStyle(style)
            .setCustomContentView(views)
            .setCustomBigContentView(views)
            .addAction(actions[0])
            .addAction(actions[1])
            .addAction(actions[2])
        if (bitmap != null) {
            builder.setLargeIcon(bitmap)
        } else {
            builder.setLargeIcon(
                Icon.createWithResource(this, R.drawable.ic_brand_badge),
            )
        }
        return builder.build()
    }

    private fun artworkFor(uri: String?): Bitmap? {
        if (uri.isNullOrBlank()) {
            return null
        }
        if (artworkUriCache == uri) {
            return artworkBitmapCache
        }
        if (artworkLoadingUri != uri) {
            artworkLoadingUri = uri
            artworkExecutor.execute {
                val loaded = loadArtwork(uri)
                mainHandler.post {
                    if (artworkLoadingUri == uri) {
                        artworkUriCache = uri
                        artworkBitmapCache = loaded
                        artworkLoadingUri = null
                        syncNotification()
                    }
                }
            }
        }
        return null
    }

    private fun loadArtwork(uri: String): Bitmap? {
        return try {
            val input: InputStream? = when {
                uri.startsWith("content://") ->
                    contentResolver.openInputStream(Uri.parse(uri))
                uri.startsWith("file://") || uri.startsWith("/") ->
                    contentResolver.openInputStream(Uri.fromFile(File(uri.removePrefix("file://"))))
                else -> {
                    val connection = URL(uri).openConnection() as HttpURLConnection
                    connection.connectTimeout = 5000
                    connection.readTimeout = 5000
                    connection.instanceFollowRedirects = true
                    connection.inputStream
                }
            }
            val raw = input?.use { stream -> BitmapFactory.decodeStream(stream) }
            if (raw == null) {
                null
            } else {
                val maxSide = 256
                if (raw.width <= maxSide && raw.height <= maxSide) {
                    raw
                } else {
                    val scale = maxSide.toFloat() / maxOf(raw.width, raw.height)
                    val scaled = Bitmap.createScaledBitmap(
                        raw,
                        (raw.width * scale).toInt().coerceAtLeast(1),
                        (raw.height * scale).toInt().coerceAtLeast(1),
                        true,
                    )
                    if (scaled !== raw) {
                        raw.recycle()
                    }
                    scaled
                }
            }
        } catch (_: Exception) {
            null
        }
    }

    /** 在主线程读取 ExoPlayer 的实时播放快照（位置 / 时长 / 状态）。 */
    fun snapshotState(): PlaybackBus.State? {
        val exo = player ?: return null
        val status = when {
            exo.playerError != null -> "error"
            exo.playbackState == Player.STATE_BUFFERING -> "buffering"
            exo.playbackState == Player.STATE_ENDED -> "ended"
            exo.playbackState == Player.STATE_IDLE -> "idle"
            exo.isPlaying -> "playing"
            else -> "paused"
        }
        val rawDuration = exo.duration
        val duration = if (rawDuration == C.TIME_UNSET || rawDuration < 0) 0L else rawDuration
        return PlaybackBus.State(
            status = status,
            index = exo.currentMediaItemIndex.coerceAtLeast(0),
            position = exo.currentPosition.coerceAtLeast(0L),
            duration = duration,
            playing = exo.isPlaying,
            buffering = exo.playbackState == Player.STATE_BUFFERING,
        )
    }

    private fun publishState() {
        val state = snapshotState() ?: return
        PlaybackBus.publish(state)
    }
}
