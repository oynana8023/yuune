package com.yuune.app.playback

import android.app.AlarmManager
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
import android.widget.FrameLayout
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
import androidx.media3.datasource.HttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.MediaSource
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import com.yuune.app.AppLog
import com.yuune.app.Branding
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
        const val ACTION_LIKE = "com.yuune.app.action.LIKE"
        const val ACTION_LYRICS = "com.yuune.app.action.LYRICS"
        const val EXTRA_OPEN_LYRICS = "openLyrics"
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

        /** 睡眠定时到点（AlarmManager 兜底触发）。 */
        private const val ACTION_SLEEP_ALARM = "com.yuune.app.action.SLEEP_ALARM"

        /** 睡眠定时截止时间戳（epoch ms），持久化以便服务重启后恢复。 */
        private const val KEY_SLEEP_DEADLINE = "yuune_sleep_deadline_ms"

        /** 睡前渐弱时长。 */
        private const val SLEEP_FADE_MS = 30_000L

        /** 睡眠定时相关 prefs 文件名，与 YuuneNativeModule 保持一致。 */
        private const val SLEEP_PREFS = "yuune_store"

        /**
         * 是否使用「系统媒体通知模板」。
         *
         * true  = 不设 customContentView，交给 vivo OriginOS / 小米 HyperOS 等 ROM 自带的
         *         媒体卡片模板渲染：左侧是专辑封面，整张卡片都是播放内容，不再画应用图标。
         * false = 用我们自己的 RemoteViews（有主题色底、自定义排版），但系统会退回
         *         普通通知外框，左侧被强制画上应用图标（那颗用户反复要删掉的小 logo）。
         */
        private const val USE_SYSTEM_MEDIA_TEMPLATE = true

        @Volatile
        var instance: PlaybackService? = null
            private set

        /**
         * 主线程 Handler。
         *
         * 【为什么需要】setThemeAccent / setLiked 由 JS 桥接层直接调用，
         * 调用线程是 RN 的原生模块线程（pool-4-thread-1），而 ExoPlayer 只允许
         * 在主线程访问；在子线程读 exo.playbackState 会抛
         * IllegalStateException: Player is accessed on the wrong thread 并杀掉进程。
         * 所以这里一律 post 回主线程再刷新通知。
         */
        private val mainThread = Handler(Looper.getMainLooper())

        /** 通知栏强调色，跟随 App 背景主题（默认暖棕红）。 */
        @Volatile
        var themeAccent: Int = 0xFF8C4A4A.toInt()
            private set

        @Volatile
        var themeKey: String = "none"
            private set

        /** 当前曲目是否已收藏，驱动通知栏心形图标。 */
        @Volatile
        var liked: Boolean = false
            private set

        fun setThemeAccent(theme: String?) {
            val key = theme ?: "none"
            themeKey = key
            themeAccent = when (key) {
                "snow" -> 0xFF557089.toInt()
                "meteor" -> 0xFF5A5E94.toInt()
                "maple" -> 0xFFA55E32.toInt()
                "sakura" -> 0xFFAE5D80.toInt()
                "firefly" -> 0xFF3C7A66.toInt()
                "rain" -> 0xFF4C677F.toInt()
                else -> 0xFF8C4A4A.toInt()
            }
            mainThread.post { instance?.syncNotification() }
        }

        fun setLiked(liked: Boolean) {
            if (this.liked == liked) return
            this.liked = liked
            mainThread.post { instance?.syncNotification() }
        }

        /** Logo 切换后重建通知，让状态栏小图标、大图标与封面占位角标同步换新。 */
        fun refreshBranding() {
            mainThread.post { instance?.syncNotification() }
        }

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

    /** 最近一次播放失败的可读原因（只在主线程读写），随播放状态一起回传给 JS 与日志。 */
    private var lastErrorDetail: String? = null
    /** 最近一次失败对应的曲目 mediaId；新队列提交后清空，避免旧错误串到新曲目。 */
    private var lastErrorMediaId: String? = null

    /** 睡眠定时：截止时间戳（epoch ms），0 表示未开启。只在主线程读写。 */
    private var sleepDeadlineMs = 0L
    private val sleepHandler = Handler(Looper.getMainLooper())

    /**
     * 睡眠定时心跳。
     *
     * 【为什么放在原生层】
     * 以前定时跑在 JS 的 setInterval 里，App 进后台后 JS 引擎被系统挂起，
     * 到点不会执行；等用户回到前台 JS 恢复，计时器才补跑一次 ——
     * 表现就是"定了 10 分钟，后台听 10 分钟不关，一进 App 立刻关"。
     * 播放服务是前台服务、进程活着，这里用 Handler 计时，到点直接停播并结束服务。
     */
    private val sleepTick = object : Runnable {
        override fun run() {
            val deadline = sleepDeadlineMs
            if (deadline <= 0L) {
                return
            }
            val remaining = deadline - System.currentTimeMillis()
            if (remaining <= 0L) {
                finishSleepTimer()
                return
            }
            if (remaining <= SLEEP_FADE_MS) {
                val factor = (remaining.toFloat() / SLEEP_FADE_MS).coerceIn(0.05f, 1f)
                player?.volume = factor
            }
            sleepHandler.postDelayed(this, 500L)
        }
    }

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
            when (playbackState) {
                Player.STATE_READY -> {
                    val item = player?.currentMediaItem
                    AppLog.i(
                        "Playback",
                        "state=READY index=${item?.mediaId ?: "-"} title=${item?.mediaMetadata?.title ?: "-"}",
                    )
                    lastErrorDetail = null
                    lastErrorMediaId = null
                }
                Player.STATE_ENDED -> {
                    AppLog.i("Playback", "state=ENDED")
                }
            }
            publishState()
            syncNotification()
        }

        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            lastErrorDetail = null
            lastErrorMediaId = null
            AppLog.i(
                "Playback",
                "transition index=${player?.currentMediaItemIndex ?: -1} title=${mediaItem?.mediaMetadata?.title ?: "-"} reason=$reason",
            )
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
            val item = player?.currentMediaItem
            val itemUri = item?.localConfiguration?.uri?.toString()
            var detail = describePlayerError(error)
            // 本地文件容器不被识别时，顺手读出文件头真实格式（APE/WMA/加密封装等），
            // 既写进日志也带给 JS，用户能直接看到「这个文件到底是什么格式」。
            if (
                error.errorCode == PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED &&
                isLocalUri(itemUri)
            ) {
                val format = detectLocalFormat(itemUri)
                if (!format.isNullOrBlank()) {
                    detail = "$detail · format=$format"
                    AppLog.w("Playback", "local unsupported format=$format uri=${sanitizeUrl(itemUri)}")
                }
            }
            lastErrorDetail = detail
            lastErrorMediaId = item?.mediaId
            AppLog.e(
                "Playback",
                "onPlayerError detail=[$detail] " +
                    "title=${item?.mediaMetadata?.title ?: "-"} " +
                    "artist=${item?.mediaMetadata?.artist ?: "-"} " +
                    "mediaId=${item?.mediaId ?: "-"} " +
                    "uri=${sanitizeUrl(itemUri)}",
                error,
            )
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
        // 播放期间持有 PARTIAL_WAKE_LOCK：息屏后 CPU 不进入深度休眠，
        // 音频不中断、睡眠定时的 Handler 计时也照常走（需要 WAKE_LOCK 权限）。
        try {
            exoPlayer.setWakeMode(C.WAKE_MODE_NETWORK)
        } catch (_: Exception) {
        }
        player = exoPlayer

        val session = MediaSession.Builder(this, exoPlayer).build()
        mediaSession = session
        // 主动注册会话，保证未通过 MediaController 绑定时也能展示通知并进入前台
        addSession(session)

        // 服务被系统重建时，把未到点的睡眠定时接着跑完
        restoreSleepTimer()

        val noisyFilter = IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY)
        // 【Android 13+ / API 33+】registerReceiver 必须显式声明导出标志，
        // 否则抛 SecurityException；【Android 14+ / API 34+】未声明会直接崩溃。
        // ACTION_AUDIO_BECOMING_NOISY 是系统广播，用 RECEIVER_NOT_EXPORTED 即可。
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(
                becomingNoisyReceiver,
                noisyFilter,
                Context.RECEIVER_NOT_EXPORTED,
            )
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

    /**
     * 确保服务处于前台状态。
     *
     * 优先用真实播放通知；若队列为空（尚未收到播放请求）则退回占位通知。
     * 占位通知刻意只用系统标准 MediaStyle，不含任何自定义 RemoteViews：
     * 自定义 RemoteViews 在个别 ROM 上 inflate 会失败，
     * 若在占位阶段就抛异常，服务永远进不了前台，5 秒后会被系统杀掉。
     */
    private fun ensureForeground() {
        if (foregroundActive) {
            return
        }
        val exo = player
        val notification = if (exo != null && exo.mediaItemCount > 0) {
            buildNotificationSafely(exo)
        } else {
            null
        } ?: try {
            buildPlaceholderNotification()
        } catch (_: Exception) {
            null
        } ?: return
        enterForeground(notification)
    }

    /**
     * 占位用的系统标准媒体通知，不含任何自定义 RemoteViews，也不含 Action。
     *
     * 【崩溃根因】此前这里调用了 setShowActionsInCompactView(0)，但一条 Action 都没 addAction。
     * Android 16 / vivo OriginOS 在 SystemUI inflate 通知时会校验紧凑视图索引，
     * 抛出 IllegalArgumentException: setShowActionsInCompactView: action 0 out of bounds (max -1)，
     * 进而以 RemoteServiceException$BadForegroundServiceNotificationException 杀掉整个进程 ——
     * 表现就是「一播放本地音乐就闪退」。占位通知没有任何按钮，绝不能声明 compact action 索引。
     */
    private fun buildPlaceholderNotification(): Notification {
        val style = Notification.MediaStyle()
        mediaSession?.let { style.setMediaSession(it.platformToken) }
        return Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(brandingSmallIcon())
            .setContentTitle("予音")
            .setContentText("准备播放")
            .setContentIntent(
                PendingIntent.getActivity(
                    this,
                    0,
                    Intent(this, MainActivity::class.java).apply {
                        setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                    },
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                ),
            )
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .setColor(themeAccent)
            .setStyle(style)
            .build()
    }

    /**
     * 统一的进入前台实现。
     *
     * 【Android 14+ / API 34+】调用 startForeground(id, notification, type) 时，
     * type 必须是清单里声明过的前台服务类型，否则抛 SecurityException。
     * 【Android 12+ / API 31+】从后台启动前台服务会抛
     * ForegroundServiceStartNotAllowedException，这两种都要捕获住，
     * 否则异常冒泡到主线程会让整个进程崩溃。
     *
     * 【关键降级链】自定义 RemoteViews 通知在个别国产 ROM 的 SystemUI 里
     * inflate 会失败，系统此时抛 RemoteServiceException("Bad notification for startForeground")，
     * 这是"一播放就闪退"的经典成因。所以失败后先用不含 RemoteViews 的
     * 系统标准媒体通知重试一次，两次都失败才结束服务。
     *
     * 最后失败时必须主动 stopSelf()：服务是被 startForegroundService 拉起的，
     * 一直不 startForeground 的话，5 秒后系统会抛
     * ForegroundServiceDidNotStartInTimeException 直接杀进程。
     */
    private fun enterForeground(notification: Notification): Boolean {
        if (tryStartForeground(notification)) {
            foregroundActive = true
            return true
        }
        // 第一次失败：换系统标准通知再试一次（去掉自定义 RemoteViews）
        val fallback = try {
            val exo = player
            if (exo != null) {
                buildFallbackNotification(exo, IllegalStateException("custom notification rejected"))
            } else {
                buildPlaceholderNotification()
            }
        } catch (_: Exception) {
            null
        }
        if (fallback != null && tryStartForeground(fallback)) {
            foregroundActive = true
            return true
        }
        foregroundActive = false
        // 两次都进不了前台，就不能挂在这个进程里等系统的 5 秒超时
        try {
            stopSelf()
        } catch (_: Exception) {
        }
        return false
    }

    private fun tryStartForeground(notification: Notification): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK,
                )
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
            true
        } catch (e: Exception) {
            false
        }
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {
        return mediaSession
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // 【Android 8.0+ 前台服务契约】
        // 本服务既可能被 startForegroundService() 拉起（RN 播放入口、通知栏按钮），
        // 也可能被 startService() 拉起（停止按钮）。
        // 前者要求：5 秒内必须调用 startForeground()，
        // 否则系统抛 ForegroundServiceDidNotStartInTimeException 直接杀死进程（表现为闪退）。
        // 所以凡是"需要继续播放"的动作，都必须无条件先进前台。
        val action = intent?.action
        when (action) {
            ACTION_TOGGLE -> {
                ensureForeground()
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
                ensureForeground()
                skipPreviousManual()
                syncNotification()
                return START_STICKY
            }
            ACTION_NEXT -> {
                ensureForeground()
                skipNextManual()
                syncNotification()
                return START_STICKY
            }
            ACTION_SLEEP_ALARM -> {
                // 闹钟兜底：系统把服务重新拉起后，判断时间是否真的到了。
                // 到点 → 立刻停播并结束服务；没到点 → 重新排一次闹钟。
                val deadline = if (sleepDeadlineMs > 0L) {
                    sleepDeadlineMs
                } else {
                    sleepPrefs().getLong(KEY_SLEEP_DEADLINE, 0L)
                }
                if (deadline > 0L && System.currentTimeMillis() >= deadline) {
                    finishSleepTimer()
                } else if (deadline > 0L) {
                    sleepDeadlineMs = deadline
                    armSleepAlarm(deadline)
                    sleepHandler.removeCallbacks(sleepTick)
                    sleepHandler.post(sleepTick)
                    return START_STICKY
                } else {
                    stopSelf()
                }
                return START_NOT_STICKY
            }
            ACTION_STOP -> {
                // 停止动作走 startService()，不需要（也不应该）再进前台，
                // 直接退下前台并结束服务。
                clearSleepTimer()
                clearQueue()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_LIKE -> {
                // 收藏状态以 RN 曲库为准，这里只转发事件，由 RN 切换后回写图标
                ensureForeground()
                PlaybackBus.emitUiEvent("like")
                return START_STICKY
            }
            ACTION_LYRICS -> {
                ensureForeground()
                PlaybackBus.emitUiEvent("lyrics")
                val launch = Intent(this, MainActivity::class.java).apply {
                    setFlags(
                        Intent.FLAG_ACTIVITY_NEW_TASK or
                            Intent.FLAG_ACTIVITY_SINGLE_TOP or
                            Intent.FLAG_ACTIVITY_CLEAR_TOP,
                    )
                    putExtra(EXTRA_OPEN_LYRICS, true)
                }
                try {
                    startActivity(launch)
                } catch (_: Exception) {
                    // Android 10+ 禁止后台启动 Activity，这里静默忽略
                }
                return START_STICKY
            }
            ACTION_PLAY_QUEUE -> {
                // 先占住前台身份，再处理队列。
                // RN 侧用 startForegroundService() 拉起本服务，
                // 系统要求 5 秒内必须 startForeground()，否则直接杀进程。
                ensureForeground()
                handlePlayQueue(intent)
                flushPendingActions()
                return START_STICKY
            }
            else -> {
                // 【关键兜底】这里的两种来源都可能是 startForegroundService 拉起的，
                // 必须在 5 秒内 startForeground()，否则系统抛
                // ForegroundServiceDidNotStartInTimeException 直接杀进程：
                //
                // 1) action == null：系统按 START_STICKY 重启被杀的服务时，
                //    只会传一个空 Intent。此时播放器是新建的，队列是空的。
                //
                // 2) action == ACTION_MEDIA_BUTTON：耳机 / 蓝牙 / 通知栏媒体按钮。
                //    androidx.media3.session.MediaButtonReceiver 内部调用的是
                //    ContextCompat.startForegroundService()，同样受 5 秒契约约束；
                //    而 Media3 的 MediaSessionService.onStartCommand 只负责
                //    分发按键，本身不会调用 startForeground()，
                //    所以必须由我们自己兜住前台身份。
                ensureForeground()
                if (action == null && player?.mediaItemCount == 0) {
                    // 系统重启后没有任何内容可播，不要留下一条划不掉的"准备播放"通知。
                    // 这与 handlePlayQueue 空队列分支是同一套收尾逻辑。
                    leaveForeground()
                    stopSelf()
                    return START_NOT_STICKY
                }
                return super.onStartCommand(intent, flags, startId)
            }
        }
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
        sleepHandler.removeCallbacks(sleepTick)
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
        val headerBundles = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            // 【Android 13+ / API 33+】必须用类型化重载。
            // 旧版 getParcelableArrayListExtra(String) 在 API 33+ 已废弃，
            // 跨进程反序列化时可能抛 BadParcelableException。
            intent.getParcelableArrayListExtra(EXTRA_HEADERS, Bundle::class.java)
                ?: arrayListOf()
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableArrayListExtra<Bundle>(EXTRA_HEADERS)
                ?: arrayListOf()
        }

        val sources = ArrayList<MediaSource>(urls.size)
        val requestedStart = intent.getIntExtra(EXTRA_INDEX, 0).coerceAtLeast(0)
        var mappedStart = -1
        // 起点 url 为空（未解析成功）时优先落到它之后第一首可播曲目，其次才回退到前面一首
        var nextAfterStart = -1
        AppLog.i(
            "Playback",
            "playQueue items=${urls.size} start=$requestedStart " +
                "playWhenReady=${intent.getBooleanExtra(EXTRA_PLAY_WHEN_READY, true)}",
        )
        for (index in urls.indices) {
            val url = urls[index]
            if (url.isBlank()) {
                AppLog.w(
                    "Playback",
                    "skip blank url index=$index title=${titles.getOrNull(index) ?: "-"}",
                )
                continue
            }
            val headers = headerBundles.getOrNull(index)
            if (index == requestedStart) {
                AppLog.i(
                    "Playback",
                    "startItem index=$index title=${titles.getOrNull(index) ?: "-"} " +
                        "artist=${artists.getOrNull(index) ?: "-"} " +
                        "uri=${sanitizeUrl(url)} " +
                        "headers=${headerKeys(headers)}",
                )
            }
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
            if (index >= requestedStart && nextAfterStart < 0) {
                nextAfterStart = sources.size
            }
            sources.add(buildMediaSource(item, headers))
        }
        if (sources.isEmpty()) {
            // 队列为空：onCreate 里已经用占位通知进过前台，
            // 这里直接退出前台并结束服务，绝不能留下"启动了却没进前台"的悬空状态
            // （那会触发 ForegroundServiceDidNotStartInTimeException 直接杀进程）。
            leaveForeground()
            stopSelf()
            return
        }
        val preferredStart = if (nextAfterStart >= 0) nextAfterStart else mappedStart
        val startIndex = if (preferredStart in sources.indices) {
            preferredStart
        } else {
            requestedStart.coerceIn(0, sources.size - 1)
        }
        val playWhenReady = intent.getBooleanExtra(EXTRA_PLAY_WHEN_READY, true)
        val startPosition = intent.getLongExtra(EXTRA_START_POSITION, 0L).coerceAtLeast(0L)
        // 新队列生效前先清掉上一首的错误标记：旧错误绝不能再挂到新曲目上
        lastErrorDetail = null
        lastErrorMediaId = null
        try {
            exo.setMediaSources(sources, startIndex, startPosition)
            exo.prepare()
            exo.playWhenReady = playWhenReady
        } catch (e: Exception) {
            lastErrorDetail = "播放器初始化失败: ${e.message ?: e.javaClass.simpleName}"
            AppLog.e("Playback", "setMediaSources failed start=$startIndex", e)
            publishState()
            updateNotification(true)
            return
        }
        publishState()
        // 强制进前台：本服务是被 startForegroundService() 拉起的，
        // 无论 playWhenReady 是否为 true，都必须在 5 秒内完成 startForeground，
        // 否则系统抛 ForegroundServiceDidNotStartInTimeException 直接杀进程。
        updateNotification(true)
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

        // 默认 UA：仅当插件没有提供 User-Agent 时才使用。
        // 关键：B站等 CDN 的音频直链会绑定"生成链接时的 UA"做签名，播放时 UA 必须与
        // 生成时一致，否则 403。插件(如 B站音源)会在 headers 里带回它生成链接用的 UA，
        // 这里必须原样使用，绝不能用写死的 App UA 去覆盖，否则签名失效导致大面积播放失败。
        var effectiveUa = "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 " +
            "(KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
        if (headers != null && !headers.isEmpty) {
            val requestHeaders = HashMap<String, String>()
            for (key in headers.keySet()) {
                val value = headers.getString(key)
                if (value.isNullOrEmpty()) continue
                // 大小写不敏感匹配 User-Agent；插件提供的值覆盖默认 UA
                if (key.equals("User-Agent", ignoreCase = true)) {
                    effectiveUa = value
                } else {
                    requestHeaders[key] = value
                }
            }
            httpFactory.setUserAgent(effectiveUa)
            if (requestHeaders.isNotEmpty()) {
                httpFactory.setDefaultRequestProperties(requestHeaders)
            }
        } else {
            httpFactory.setUserAgent(effectiveUa)
        }
        val dataSourceFactory = DefaultDataSource.Factory(this, httpFactory)
        return DefaultMediaSourceFactory(dataSourceFactory).createMediaSource(item)
    }

    /** 清空队列并停止播放（清空本地数据时调用，避免通知栏残留旧队列）。 */
    fun clearQueue() {
        val exo = player ?: return
        lastErrorDetail = null
        lastErrorMediaId = null
        exo.stop()
        exo.clearMediaItems()
        leaveForeground()
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        manager?.cancel(NOTIFICATION_ID)
        publishState()
    }

    private fun sleepPrefs() =
        getSharedPreferences(SLEEP_PREFS, Context.MODE_PRIVATE)

    /**
     * 设置 / 取消睡眠定时。minutes <= 0 表示取消。必须在主线程调用。
     */
    fun applySleepTimer(minutes: Int) {
        clearSleepTimer()
        if (minutes <= 0) {
            player?.volume = 1f
            return
        }
        val deadline = System.currentTimeMillis() + minutes * 60_000L
        sleepDeadlineMs = deadline
        sleepPrefs().edit().putLong(KEY_SLEEP_DEADLINE, deadline).apply()
        armSleepAlarm(deadline)
        sleepHandler.post(sleepTick)
    }

    private fun restoreSleepTimer() {
        val deadline = sleepPrefs().getLong(KEY_SLEEP_DEADLINE, 0L)
        if (deadline <= 0L) {
            return
        }
        if (deadline <= System.currentTimeMillis()) {
            // 已经过期的定时不要误杀新的播放会话
            sleepPrefs().edit().remove(KEY_SLEEP_DEADLINE).apply()
            return
        }
        sleepDeadlineMs = deadline
        armSleepAlarm(deadline)
        sleepHandler.removeCallbacks(sleepTick)
        sleepHandler.post(sleepTick)
    }

    /** 用 AlarmManager 兜底：服务被系统回收或 CPU 休眠时，到点仍能把服务拉起来收尾。 */
    private fun armSleepAlarm(deadline: Long) {
        try {
            val am = getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val pi = sleepAlarmIntent()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, deadline, pi)
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, deadline, pi)
            }
        } catch (_: Exception) {
            // 没有精确闹钟权限等异常时，服务内的 Handler 定时仍在工作
        }
    }

    private fun cancelSleepAlarm() {
        try {
            val am = getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            am.cancel(sleepAlarmIntent())
        } catch (_: Exception) {
        }
    }

    private fun sleepAlarmIntent(): PendingIntent {
        val intent = Intent(this, PlaybackService::class.java).apply {
            action = ACTION_SLEEP_ALARM
        }
        return PendingIntent.getService(
            this,
            7,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    /** 清掉定时状态与闹钟，但不改变播放。 */
    private fun clearSleepTimer() {
        sleepHandler.removeCallbacks(sleepTick)
        sleepDeadlineMs = 0L
        sleepPrefs().edit().remove(KEY_SLEEP_DEADLINE).apply()
        cancelSleepAlarm()
    }

    /** 睡眠定时到点：渐弱收尾，直接结束后台播放（清队列 + 退前台 + 移除通知 + 停服务）。 */
    private fun finishSleepTimer() {
        clearSleepTimer()
        player?.let {
            it.volume = 1f
            it.pause()
        }
        clearQueue()
        // 通知 JS：清掉界面上的倒计时（JS 在后台时这条事件可能丢失，回前台 tick 也会兜底清理）
        PlaybackBus.emitUiEvent("sleepTimerEnded")
        stopSelf()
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

    /** 追加已解析曲目到原生队列末尾（JS 侧按连续窗口懒解析时保持队列与下标对齐）。 */
    fun appendQueueItem(
        id: String,
        url: String,
        title: String,
        artist: String,
        album: String,
        artwork: String?,
        headers: Bundle? = null,
    ) {
        val exo = player ?: return
        val item = buildMediaItem(id, url, title, artist, album, artwork, headers)
        exo.addMediaSource(exo.mediaItemCount, buildMediaSource(item, headers))
        publishState()
    }

    /**
     * 替换队列中某一下标的曲目（后台预解析回填）。
     * 正在播放的当前项绝不替换，避免打断出声；只替换后面尚未播到的占位项。
     * Media3 没有 replaceMediaSource API，这里移除后按同一位置 addMediaSource，
     * 保留每首独立请求头（Referer / UA）的 DataSource 配置。
     */
    fun replaceAt(
        index: Int,
        id: String,
        url: String,
        title: String,
        artist: String,
        album: String,
        artwork: String?,
        headers: Bundle? = null,
    ) {
        val exo = player ?: return
        if (index !in 0 until exo.mediaItemCount) return
        if (index == exo.currentMediaItemIndex) return
        try {
            exo.removeMediaItem(index)
            val item = buildMediaItem(id, url, title, artist, album, artwork, headers)
            exo.addMediaSource(index, buildMediaSource(item, headers))
        } catch (e: Exception) {
            AppLog.e("Playback", "replaceAt failed index=$index", e)
        }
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
            // 队列已空：这是明确的"停止"语义，退下前台并撤下通知
            leaveForeground()
            manager.cancel(NOTIFICATION_ID)
            return
        }
        val notification = buildNotificationSafely(exo) ?: return
        if (startInForeground || foregroundActive) {
            // 已经或即将进入前台：startForeground 会顺带刷新通知内容。
            // 重复调用是安全的（覆盖同一 id 的通知）。
            enterForeground(notification)
        } else {
            notifySafely(manager, notification)
        }
    }

    /**
     * 预检：自定义通知布局能否在当前系统上 inflate。
     *
     * 【为什么必须预检】
     * Android 16 起 RemoteViews 在系统进程 inflate 时会校验 @RemoteView 注解。
     * 布局里一旦混入没有该注解的控件（例如 android.view.View），SystemUI
     * inflate 失败后会抛 RemoteServiceException$BadForegroundServiceNotificationException
     * 直接把应用进程杀掉 —— 这个异常发生在系统进程，应用侧 try/catch 抓不到，
     * 唯一可靠的办法是「绝不把坏通知交给系统」。
     *
     * 这里用同一套 RemoteViews 在本地先 apply 一次，走的是与 SystemUI
     * 完全相同的 inflate 路径；一旦失败就永久降级到系统标准通知。
     */
    private var customNotificationInflatable: Boolean? = null

    private fun canInflateCustomNotification(): Boolean {
        customNotificationInflatable?.let { return it }
        val ok = try {
            val layoutId = if (useCompactNotification()) {
                R.layout.notification_player_compact
            } else {
                R.layout.notification_player
            }
            RemoteViews(packageName, layoutId).apply(this, FrameLayout(this))
            true
        } catch (_: Throwable) {
            false
        }
        customNotificationInflatable = ok
        return ok
    }

    /**
     * 构造播放通知，任何异常都就地降级，绝不让异常冒泡到主线程。
     *
     * 自定义 RemoteViews 在个别国产 ROM 的 SystemUI 里 inflate 会失败，
     * 此时退回系统标准媒体通知；连兜底通知都构造不出来时才放弃。
     */
    private fun buildNotificationSafely(exo: ExoPlayer): Notification? {
        // 预检不通过就直接走系统标准通知，不再尝试自定义布局
        if (!canInflateCustomNotification()) {
            return try {
                buildFallbackNotification(exo, IllegalStateException("custom notification precheck failed"))
            } catch (_: Exception) {
                null
            }
        }
        return try {
            buildNotification(exo)
        } catch (e: Exception) {
            try {
                buildFallbackNotification(exo, e)
            } catch (_: Exception) {
                null
            }
        }
    }

    private fun notifySafely(manager: NotificationManager, notification: Notification) {
        try {
            manager.notify(NOTIFICATION_ID, notification)
        } catch (_: Exception) {
            // 通知权限被关闭时不阻断播放
        }
    }

    /**
     * 退出前台状态。
     *
     * 【Android 13+ / API 33+】Service.STOP_FOREGROUND_DETACH 已废弃，
     * 【Android 14+ / API 34+】传 DETACH 会被系统当作 REMOVE 处理。
     * 这里统一使用 STOP_FOREGROUND_REMOVE（API 24+，本项目 minSdk 26 恒可用）。
     */
    private fun leaveForeground() {
        if (!foregroundActive) {
            return
        }
        foregroundActive = false
        try {
            stopForeground(Service.STOP_FOREGROUND_REMOVE)
        } catch (_: Exception) {
        }
    }

    /** 自定义通知视图不可用时的系统标准媒体通知兜底。 */
    private fun buildFallbackNotification(exo: ExoPlayer, error: Exception): Notification {
        val meta = exo.mediaMetadata
        val title = meta.title?.toString().orEmpty().ifBlank { "予音" }
        val artist = meta.artist?.toString().orEmpty().ifBlank { "未知歌手" }
        val playing = exo.isPlaying || exo.playWhenReady
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val contentIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).apply {
                setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            },
            flags,
        )
        val toggleIntent = servicePendingIntent(ACTION_TOGGLE, 2)
        val toggleIcon = if (playing) R.drawable.ic_notif_pause else R.drawable.ic_notif_play
        val actions = arrayOf(
            Notification.Action.Builder(
                Icon.createWithResource(this, toggleIcon),
                if (playing) "暂停" else "播放",
                toggleIntent,
            ).build(),
        )
        // 紧凑视图索引必须与实际 addAction 数量一致；与 v0.47 修复的越界崩溃同源，
        // 这里统一按数量动态生成，避免后续增删按钮时再次踩坑。
        val style = Notification.MediaStyle()
            .setShowActionsInCompactView(*(0 until minOf(3, actions.size)).toList().toIntArray())
        mediaSession?.let { style.setMediaSession(it.platformToken) }
        val builder = Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(brandingSmallIcon())
            .setContentTitle(title)
            .setContentText(artist)
            .setContentIntent(contentIntent)
            .setDeleteIntent(stopPendingIntent(ACTION_STOP, 4))
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setOngoing(playing)
            .setColor(themeAccent)
            .setStyle(style)
        actions.forEach { builder.addAction(it) }
        return builder.build()
    }

    /**
     * 通知栏控制按钮的 PendingIntent。
     *
     * 【Android 8.0+ / API 26+】必须用 PendingIntent.getForegroundService，
     * 不能用 getService：本服务在清单里声明了 foregroundServiceType="mediaPlayback"，
     * 用 getService 从后台拉起时，系统会把它当成"普通服务"处理，
     * 后续 startForeground() 会因类型不匹配抛异常，
     * 通知栏点一下播放/暂停就可能直接把 App 干掉。
     * getForegroundService 让系统按前台服务语义拉起，通知按钮才真正可用。
     *
     * 【Android 12+ / API 31+】FLAG_IMMUTABLE 是必需的，缺少它会抛 IllegalArgumentException。
     */
    private fun servicePendingIntent(action: String, requestCode: Int): PendingIntent {
        val intent = Intent(this, PlaybackService::class.java).apply {
            this.action = action
        }
        return PendingIntent.getForegroundService(
            this,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    /**
     * 停止类动作的 PendingIntent。
     *
     * 停止不需要进入前台，用 getService 即可：
     * 反过来用 getForegroundService 会在后台凭空拉起一个前台服务，
     * 系统随后要求 5 秒内 startForeground，而停止分支根本没打算进前台，
     * 结果就是 ForegroundServiceDidNotStartInTimeException 杀进程。
     */
    private fun stopPendingIntent(action: String, requestCode: Int): PendingIntent {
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

    /**
     * 国产 ROM（MIUI / EMUI / ColorOS / One UI 等）会在系统层二次压缩通知内容区宽度，
     * 横排布局里的封面 + 三个按钮会把文字挤到只剩一个字。对这些厂商改用紧凑布局：
     * 封面、边距、按钮都压紧，把宽度让给歌名 / 歌手。原生 Android 通知更宽，继续用完整版。
     */
    private fun useCompactNotification(): Boolean {
        val brand = Build.BRAND.lowercase()
        val manufacturer = Build.MANUFACTURER.lowercase()
        val oems = listOf(
            "xiaomi", "redmi", "huawei", "honor", "oppo", "oneplus",
            "vivo", "iqoo", "realme", "meizu", "samsung", "lenovo",
            "motorola", "asus", "nubia", "zte", "smartisan", "blackshark",
            "rog", "nokia", "sony", "lg", "htc", "tcl", "transsion",
            "tecno", "infinix", "gionee", "coolpad", "hisense",
        )
        return oems.any { brand.contains(it) || manufacturer.contains(it) }
    }

    private fun playBgFor(theme: String): Int = when (theme) {
        "snow" -> R.drawable.notification_play_bg_snow
        "meteor" -> R.drawable.notification_play_bg_meteor
        "maple" -> R.drawable.notification_play_bg_maple
        "sakura" -> R.drawable.notification_play_bg_sakura
        "firefly" -> R.drawable.notification_play_bg_firefly
        "rain" -> R.drawable.notification_play_bg_rain
        else -> R.drawable.notification_play_bg
    }

    private fun buildNotification(exo: ExoPlayer): Notification {
        ensureNotificationChannel()
        val meta = exo.mediaMetadata
        val title = meta.title?.toString().orEmpty().ifBlank { "予音" }
        val artist = meta.artist?.toString().orEmpty().ifBlank { "未知歌手" }
        val artworkUri = meta.artworkUri?.toString()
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
        val stopIntent = stopPendingIntent(ACTION_STOP, 4)
        val likeIntent = servicePendingIntent(ACTION_LIKE, 5)
        val lyricsLaunch = Intent(this, MainActivity::class.java).apply {
            setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            putExtra(EXTRA_OPEN_LYRICS, true)
        }
        val lyricsIntent = PendingIntent.getActivity(this, 6, lyricsLaunch, flags)

        val compact = useCompactNotification()
        val views = RemoteViews(
            packageName,
            if (compact) R.layout.notification_player_compact
            else R.layout.notification_player,
        )
        views.setTextViewText(
            R.id.notif_status,
            when {
                playing && compact -> "♪ 播放中"
                playing -> "♪ 正在播放"
                else -> "♪ 已暂停"
            },
        )
        views.setTextViewText(R.id.notif_title, title)
        views.setTextViewText(R.id.notif_artist, artist)
        if (bitmap != null) {
            views.setImageViewBitmap(R.id.notif_cover, bitmap)
        } else {
            val badge = Branding.badgeBitmap(this)
            if (badge != null) {
                views.setImageViewBitmap(R.id.notif_cover, badge)
            } else {
                views.setImageViewResource(R.id.notif_cover, R.drawable.ic_brand_badge)
            }
        }
        Branding.badgeBitmap(this)?.let { badge ->
            views.setImageViewBitmap(R.id.notif_brand_badge, badge)
        }
        // 播放按钮的主题底色与图标拆成两层 ImageView，全部用 setImageViewResource 切换。
        // 绝不调用 RemoteViews.setInt 反射（setBackgroundResource / setColorFilter）：
        // 在部分国产 ROM 的 SystemUI 里，反射 action inflate 失败会抛 ActionException，
        // 进而以 RemoteServiceException: Bad notification for startForeground 让 App 一播放就闪退。
        views.setImageViewResource(R.id.notif_play_bg, playBgFor(themeKey))
        views.setImageViewResource(
            R.id.notif_play_icon,
            if (playing) R.drawable.ic_notif_pause else R.drawable.ic_notif_play,
        )
        views.setImageViewResource(
            R.id.notif_like,
            if (liked) R.drawable.ic_notif_heart_filled else R.drawable.ic_notif_heart,
        )
        views.setOnClickPendingIntent(R.id.notif_root, contentIntent)
        views.setOnClickPendingIntent(R.id.notif_collapse, contentIntent)
        views.setOnClickPendingIntent(R.id.notif_like, likeIntent)
        views.setOnClickPendingIntent(R.id.notif_lyrics, lyricsIntent)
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

        // 紧凑视图索引必须与 addAction 的数量严格一致；否则 Android 16 在 SystemUI
        // inflate 时抛 "setShowActionsInCompactView: action N out of bounds"，直接杀进程。
        val compactIndices = (0 until minOf(3, actions.size)).toList().toIntArray()
        val style = Notification.MediaStyle()
            .setShowActionsInCompactView(*compactIndices)
        mediaSession?.let { session ->
            style.setMediaSession(session.platformToken)
        }

        val likeAction = Notification.Action.Builder(
            Icon.createWithResource(
                this,
                if (liked) R.drawable.ic_notif_heart_filled else R.drawable.ic_notif_heart,
            ),
            if (liked) "取消喜欢" else "喜欢",
            likeIntent,
        ).build()
        val lyricsAction = Notification.Action.Builder(
            Icon.createWithResource(this, R.drawable.ic_notif_lyrics),
            "歌词",
            lyricsIntent,
        ).build()

        val builder = Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(brandingSmallIcon())
            .setContentTitle(title)
            .setContentText(artist)
            .setContentIntent(contentIntent)
            .setDeleteIntent(stopIntent)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setOngoing(playing)
            .setColor(themeAccent)
            .setStyle(style)
            .addAction(actions[0])
            .addAction(actions[1])
            .addAction(actions[2])
            .addAction(likeAction)
            .addAction(lyricsAction)

        if (USE_SYSTEM_MEDIA_TEMPLATE) {
            // 走系统媒体模板：不设 customContentView，系统才会把通知当成「媒体通知」渲染。
            // 左侧的封面位用 largeIcon 填上（有封面用封面，没有用品牌徽章兜底），
            // 这样左侧显示的是封面而不是应用图标。
            // 专辑封面右下角直接合成当前 Logo 徽章：系统媒体模板下系统自己叠加的
            // 应用图标读的是 launcher 资源（无法运行时改任意图片），合成徽章能保证
            // 通知栏与锁屏播放卡片上显示的始终是用户当前选中的 Logo（含自定义图片）。
            val large = if (bitmap != null) {
                Branding.coverWithBadge(this, bitmap) ?: bitmap
            } else {
                Branding.badgeBitmap(this)
            }
            if (large != null) {
                builder.setLargeIcon(Icon.createWithBitmap(large))
            } else {
                builder.setLargeIcon(Icon.createWithResource(this, R.drawable.ic_brand_badge))
            }
        } else {
            builder.setCustomContentView(views).setCustomBigContentView(views)
        }
        // 注意：走自定义 RemoteViews 时不能设 largeIcon —— 系统会在自定义内容左侧
        // 再画一个大图标，把播放信息挤窄；只有走系统媒体模板时 largeIcon 才是封面位。
        return builder.build()
    }

    /** 通知栏小图标：当前 Logo 的剪影位图，缺省回退内置剪影资源。 */
    private fun brandingSmallIcon(): Icon {
        val bitmap = Branding.smallBitmap(this)
        return if (bitmap != null) {
            Icon.createWithBitmap(bitmap)
        } else {
            Icon.createWithResource(this, R.drawable.ic_stat_yuune)
        }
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
        var connection: HttpURLConnection? = null
        return try {
            val isRemote = !(uri.startsWith("content://") ||
                uri.startsWith("file://") || uri.startsWith("/"))
            val decodeOptions = BitmapFactory.Options().apply {
                inPreferredConfig = Bitmap.Config.ARGB_8888
            }
            // 本地封面先做一次 bounds 探测，按 256 上限计算 inSampleSize，
            // 避免个别超高分辨率专辑封面在解码瞬间 OOM；远程封面只开一次连接，不重复请求。
            if (!isRemote) {
                openLocalArtwork(uri)?.use { stream ->
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    BitmapFactory.decodeStream(stream, null, bounds)
                    val longest = maxOf(bounds.outWidth, bounds.outHeight)
                    if (longest > 256) {
                        var sample = 1
                        while (longest / sample > 512) {
                            sample *= 2
                        }
                        decodeOptions.inSampleSize = sample
                    }
                }
            }
            val raw = if (isRemote) {
                val conn = URL(uri).openConnection() as HttpURLConnection
                connection = conn
                conn.connectTimeout = 5000
                conn.readTimeout = 5000
                conn.instanceFollowRedirects = true
                conn.inputStream.use { BitmapFactory.decodeStream(it, null, decodeOptions) }
            } else {
                openLocalArtwork(uri)?.use { BitmapFactory.decodeStream(it, null, decodeOptions) }
            }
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
        } finally {
            try {
                connection?.disconnect()
            } catch (_: Exception) {
            }
        }
    }

    private fun openLocalArtwork(uri: String): InputStream? {
        return when {
            uri.startsWith("content://") -> contentResolver.openInputStream(Uri.parse(uri))
            uri.startsWith("file://") || uri.startsWith("/") ->
                contentResolver.openInputStream(Uri.fromFile(File(uri.removePrefix("file://"))))
            else -> null
        }
    }

    /** 把 ExoPlayer 异常翻译成一眼能看懂的失败原因（错误码 / HTTP 状态 / 超时 / DNS 等）。 */
    private fun describePlayerError(error: PlaybackException): String {
        val parts = ArrayList<String>()
        val name = try {
            error.errorCodeName
        } catch (_: Throwable) {
            ""
        }
        parts.add(name.ifBlank { "ERROR_${error.errorCode}" })
        var cause: Throwable? = error.cause
        var depth = 0
        while (cause != null && depth < 5) {
            when (cause) {
                is HttpDataSource.InvalidResponseCodeException -> {
                    parts.add("HTTP ${cause.responseCode}")
                    val contentType = cause.headerFields.entries
                        .firstOrNull { it.key.equals("Content-Type", ignoreCase = true) }
                        ?.value?.firstOrNull()
                    if (!contentType.isNullOrBlank()) {
                        parts.add("contentType=$contentType")
                    }
                }
                is java.net.UnknownHostException -> {
                    parts.add("DNS 解析失败(${cause.message ?: ""})")
                }
                is java.net.SocketTimeoutException -> parts.add("连接/读取超时")
                is java.net.ConnectException -> parts.add("无法连接服务器(${cause.message ?: ""})")
                is javax.net.ssl.SSLException -> parts.add("TLS 握手失败(${cause.message ?: ""})")
                is java.io.IOException -> {
                    val msg = (cause.message ?: "").trim().take(100)
                    if (msg.isNotEmpty()) parts.add("${cause.javaClass.simpleName}: $msg")
                }
                else -> {
                    val msg = (cause.message ?: "").trim().take(100)
                    if (msg.isNotEmpty()) parts.add("${cause.javaClass.simpleName}: $msg")
                }
            }
            cause = cause.cause
            depth++
        }
        return parts.joinToString(" · ").take(260)
    }

    /** 判断播放地址是否本地文件 / MediaStore 内容地址。 */
    private fun isLocalUri(raw: String?): Boolean {
        if (raw.isNullOrBlank()) return false
        return raw.startsWith("content://") || raw.startsWith("file://") || raw.startsWith("/")
    }

    private fun readUpTo(input: InputStream, buffer: ByteArray, count: Int): Int {
        var total = 0
        while (total < count) {
            val read = input.read(buffer, total, count - total)
            if (read <= 0) break
            total += read
        }
        return total
    }

    /**
     * 读取本地音频文件头，判断真实封装格式。
     *
     * 只在「容器解析失败」的报错路径上调用，用来把「音频格式不支持」变成
     * 可定位的信息（例如 APE / WMA / 加密缓存 / 改错后缀的文件）。
     */
    private fun detectLocalFormat(raw: String?): String? {
        if (raw.isNullOrBlank()) return null
        return try {
            val input: InputStream? = when {
                raw.startsWith("content://") ->
                    contentResolver.openInputStream(Uri.parse(raw))
                raw.startsWith("file://") -> {
                    val path = Uri.parse(raw).path ?: return null
                    java.io.FileInputStream(File(path))
                }
                raw.startsWith("/") -> java.io.FileInputStream(File(raw))
                else -> null
            }
            input?.use { stream ->
                val head = ByteArray(16)
                val n = readUpTo(stream, head, 16)
                if (n < 4) return@use null
                val ascii = { from: Int, len: Int ->
                    if (n < from + len) null else String(head, from, len, Charsets.ISO_8859_1)
                }
                when {
                    ascii(0, 3) == "ID3" -> {
                        // ID3 标签后可能是 MP3，也可能是带 ID3 的 FLAC / OGG，需要跳过标签再看
                        if (n < 10) return@use "MP3_ID3"
                        val size = ((head[6].toInt() and 0x7F) shl 21) or
                            ((head[7].toInt() and 0x7F) shl 14) or
                            ((head[8].toInt() and 0x7F) shl 7) or
                            (head[9].toInt() and 0x7F)
                        val footer = if ((head[5].toInt() and 0x10) != 0) 10 else 0
                        val skip = (size + footer).toLong()
                        if (skip in 0..4_000_000L) {
                            var remaining = skip
                            while (remaining > 0) {
                                val skipped = stream.skip(remaining)
                                if (skipped <= 0) {
                                    // 某些 ContentProvider 的 skip 不可靠，退回逐字节读
                                    if (stream.read() < 0) break
                                    remaining -= 1
                                } else {
                                    remaining -= skipped
                                }
                            }
                            val probe = ByteArray(4)
                            val m = readUpTo(stream, probe, 4)
                            if (m >= 4) {
                                val tag = String(probe, 0, 4, Charsets.ISO_8859_1)
                                when (tag) {
                                    "fLaC" -> return@use "FLAC_ID3"
                                    "OggS" -> return@use "OGG_ID3"
                                    else -> Unit
                                }
                            }
                        }
                        "MP3_ID3"
                    }
                    ascii(0, 4) == "fLaC" -> "FLAC"
                    ascii(0, 4) == "OggS" -> "OGG"
                    ascii(0, 4) == "RIFF" && ascii(8, 4) == "WAVE" -> "WAV"
                    ascii(4, 4) == "ftyp" -> "MP4"
                    ascii(0, 4) == "MAC " -> "APE"
                    ascii(0, 4) == "wvpk" -> "WAVPACK"
                    ascii(0, 4) == "TTA1" -> "TTA"
                    ascii(0, 4) == "DSD " -> "DSF"
                    ascii(0, 4) == "FORM" && (ascii(8, 4) == "AIFF" || ascii(8, 4) == "AIFC") -> "AIFF"
                    ascii(0, 4) == "#!AM" -> "AMR"
                    // WMA / ASF 的固定 GUID 头
                    (head[0].toInt() and 0xFF) == 0x30 &&
                        (head[1].toInt() and 0xFF) == 0x26 &&
                        (head[2].toInt() and 0xFF) == 0xB2 &&
                        (head[3].toInt() and 0xFF) == 0x75 -> "WMA"
                    // 裸 AAC（ADTS）帧同步字
                    (head[0].toInt() and 0xFF) == 0xFF &&
                        ((head[1].toInt() and 0xF6) == 0xF0) -> "AAC"
                    // MPEG 音频帧同步字
                    (head[0].toInt() and 0xFF) == 0xFF &&
                        (head[1].toInt() and 0xE0) == 0xE0 -> "MP3"
                    else -> "UNKNOWN_" + head.take(4).joinToString("") {
                        String.format("%02X", it.toInt() and 0xFF)
                    }
                }
            }
        } catch (_: Throwable) {
            null
        }
    }

    /** URL 只保留协议/主机/路径，避免把签名等长参数写进日志。 */
    private fun sanitizeUrl(raw: String?): String {
        if (raw.isNullOrBlank()) return "-"
        return try {
            val uri = Uri.parse(raw)
            val host = uri.host ?: ""
            val path = uri.path ?: ""
            val queryLen = uri.encodedQuery?.length ?: 0
            if (host.isEmpty()) {
                raw.take(160)
            } else {
                "${uri.scheme ?: "http"}://$host$path" + if (queryLen > 0) "?<${queryLen}chars>" else ""
            }
        } catch (_: Throwable) {
            raw.take(160)
        }
    }

    private fun headerKeys(headers: Bundle?): String {
        if (headers == null || headers.isEmpty) return "none"
        return try {
            headers.keySet().sorted().joinToString(",")
        } catch (_: Throwable) {
            "?"
        }
    }

    /** 在主线程读取 ExoPlayer 的实时播放快照（位置 / 时长 / 状态）。 */
    fun snapshotState(): PlaybackBus.State? {
        // 兜底：ExoPlayer 只能在主线程访问。任何线程误调都退回最近一次快照，
        // 宁可读到略旧的数据，也不能抛 IllegalStateException 让进程崩溃。
        if (Looper.myLooper() != Looper.getMainLooper()) {
            return PlaybackBus.lastState
        }
        val exo = player ?: return null
        val currentItemId = exo.currentMediaItem?.mediaId
        // 只有「错误确实属于当前曲目」时才对外报告 error：
        // 切歌瞬间旧曲目的 playerError 可能还没清掉，若照搬会把旧错误算到刚点的新歌头上，
        // 触发 JS 侧误跳过（v0.49 实测：能播的歌被当成格式不支持跳走）。
        val rawError = exo.playerError
        val activeError = if (
            rawError != null &&
            lastErrorMediaId != null &&
            (currentItemId == null || currentItemId == lastErrorMediaId)
        ) {
            rawError
        } else {
            null
        }
        val status = when {
            activeError != null -> "error"
            exo.playbackState == Player.STATE_BUFFERING -> "buffering"
            exo.playbackState == Player.STATE_ENDED -> "ended"
            exo.playbackState == Player.STATE_IDLE -> "idle"
            exo.isPlaying -> "playing"
            else -> "paused"
        }
        val rawDuration = exo.duration
        val duration = if (rawDuration == C.TIME_UNSET || rawDuration < 0) 0L else rawDuration
        val errorText = if (activeError != null) {
            lastErrorDetail ?: describePlayerError(activeError)
        } else {
            null
        }
        return PlaybackBus.State(
            status = status,
            index = exo.currentMediaItemIndex.coerceAtLeast(0),
            position = exo.currentPosition.coerceAtLeast(0L),
            duration = duration,
            playing = exo.isPlaying,
            buffering = exo.playbackState == Player.STATE_BUFFERING,
            mediaId = currentItemId,
            error = errorText,
            errorMediaId = if (activeError != null) lastErrorMediaId else null,
        )
    }

    private fun publishState() {
        val state = snapshotState() ?: return
        PlaybackBus.publish(state)
    }
}
