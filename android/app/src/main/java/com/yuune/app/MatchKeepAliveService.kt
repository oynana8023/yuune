package com.yuune.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.content.ContextCompat

/**
 * 歌单后台匹配保活服务。
 *
 * 为什么需要它：批量匹配几百首歌需要持续请求音源，App 切到后台或锁屏后，
 * 没有前台服务的进程会被系统限制网络 / 冻结定时器，匹配速度会明显变慢甚至停住。
 * 这里用 dataSync 类型前台服务 + 局部 WakeLock 保活，只负责「让匹配按原速度跑完」，
 * 匹配逻辑仍在 JS 层（LibraryProvider）串行执行；匹配完成、取消或用户划掉后台时立即停止。
 */
class MatchKeepAliveService : Service() {

    companion object {
        private const val CHANNEL_ID = "yuune_match"
        private const val NOTIFICATION_ID = 0x594D
        private const val ACTION_STOP = "com.yuune.app.action.MATCH_KEEPALIVE_STOP"
        private const val EXTRA_TITLE = "title"
        private const val EXTRA_TEXT = "text"
        private const val WAKE_LOCK_TIMEOUT_MS = 3 * 60 * 60 * 1000L

        @Volatile
        private var instance: MatchKeepAliveService? = null

        fun start(context: Context, title: String, text: String) {
            val app = context.applicationContext
            val intent = Intent(app, MatchKeepAliveService::class.java).apply {
                putExtra(EXTRA_TITLE, title.ifBlank { "予音" })
                putExtra(EXTRA_TEXT, text.ifBlank { "正在后台匹配歌曲" })
            }
            ContextCompat.startForegroundService(app, intent)
        }

        fun update(text: String) {
            val service = instance ?: return
            service.mainHandler.post {
                service.currentText = text
                service.refreshNotification()
            }
        }

        fun stop(context: Context) {
            val app = context.applicationContext
            val service = instance
            if (service != null) {
                service.mainHandler.post {
                    service.releaseWakeLock()
                    service.stopForeground(STOP_FOREGROUND_REMOVE)
                    service.stopSelf()
                }
            } else {
                try {
                    app.stopService(Intent(app, MatchKeepAliveService::class.java))
                } catch (_: Exception) {
                }
            }
        }
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private var wakeLock: PowerManager.WakeLock? = null
    private var foregroundStarted = false
    private var currentTitle = "予音"
    private var currentText = "正在后台匹配歌曲"

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
        ensureChannel()
        acquireWakeLock()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            releaseWakeLock()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }
        instance = this
        currentTitle = intent?.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() }
            ?: currentTitle
        currentText = intent?.getStringExtra(EXTRA_TEXT)?.takeIf { it.isNotBlank() }
            ?: currentText
        ensureChannel()
        acquireWakeLock()
        val notification = buildNotification(currentTitle, currentText)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
                )
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
            foregroundStarted = true
        } catch (e: Exception) {
            // Android 12+ 后台启动限制或 ROM 通知限制：退化失败就直接停掉服务，
            // 绝不能在 5 秒内不调用 startForeground 而被系统杀进程
            AppLog.w("MatchKeepAlive", "startForeground failed: ${e.message}")
            releaseWakeLock()
            stopSelf()
            return START_NOT_STICKY
        }
        return START_NOT_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // 用户主动划掉后台：匹配随进程结束，保活服务同步退出，不留残留通知
        releaseWakeLock()
        stopSelf()
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        foregroundStarted = false
        releaseWakeLock()
        if (instance === this) {
            instance = null
        }
        super.onDestroy()
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return
        }
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return
        if (manager.getNotificationChannel(CHANNEL_ID) != null) {
            return
        }
        val channel = NotificationChannel(
            CHANNEL_ID,
            "后台匹配",
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = "歌单在后台匹配音源时显示进度"
            setShowBadge(false)
            enableVibration(false)
            setSound(null, null)
        }
        manager.createNotificationChannel(channel)
    }

    private fun buildNotification(title: String, text: String): Notification {
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        return builder
            .setSmallIcon(R.drawable.ic_stat_yuune)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(
                PendingIntent.getActivity(
                    this,
                    1,
                    Intent(this, MainActivity::class.java).apply {
                        setFlags(
                            Intent.FLAG_ACTIVITY_SINGLE_TOP or
                                Intent.FLAG_ACTIVITY_CLEAR_TOP
                        )
                    },
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                ),
            )
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .setShowWhen(false)
            .build()
    }

    private fun refreshNotification() {
        if (!foregroundStarted) {
            return
        }
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return
        try {
            manager.notify(
                NOTIFICATION_ID,
                buildNotification(currentTitle, currentText),
            )
        } catch (_: Exception) {
        }
    }

    private fun acquireWakeLock() {
        if (wakeLock?.isHeld == true) {
            return
        }
        try {
            val power = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
            val lock = power.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK,
                "yuune:match-keepalive",
            )
            lock.setReferenceCounted(false)
            lock.acquire(WAKE_LOCK_TIMEOUT_MS)
            wakeLock = lock
        } catch (_: Exception) {
        }
    }

    private fun releaseWakeLock() {
        try {
            if (wakeLock?.isHeld == true) {
                wakeLock?.release()
            }
        } catch (_: Exception) {
        }
        wakeLock = null
    }
}
