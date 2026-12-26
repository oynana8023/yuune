package com.yuune.app.playback

import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.WindowManager
import android.widget.TextView

/**
 * 桌面歌词悬浮窗：在其他应用上层展示当前歌词行，支持拖动并记住位置。
 * 需要 SYSTEM_ALERT_WINDOW（悬浮窗）权限，未授权时自动退出。
 */
class DesktopLyricService : Service() {

    companion object {
        private const val ACTION_SHOW = "com.yuune.app.action.DESKTOP_LYRIC_SHOW"
        private const val ACTION_HIDE = "com.yuune.app.action.DESKTOP_LYRIC_HIDE"
        private const val EXTRA_TEXT = "text"
        private const val EXTRA_PLAYING = "playing"
        private const val PREFS = "yuune_desktop_lyric"
        private const val KEY_X = "x"
        private const val KEY_Y = "y"

        @Volatile
        private var instance: DesktopLyricService? = null

        fun show(context: Context, text: String, playing: Boolean) {
            val running = instance
            if (running != null) {
                // 同进程直接更新，避免后台时 startService 被系统限制
                running.showOverlay(text, playing)
                return
            }
            val intent = Intent(context, DesktopLyricService::class.java).apply {
                action = ACTION_SHOW
                putExtra(EXTRA_TEXT, text)
                putExtra(EXTRA_PLAYING, playing)
            }
            try {
                context.startService(intent)
            } catch (_: Exception) {
                // 后台启动受限时忽略，等待下次前台更新
            }
        }

        fun hide(context: Context) {
            val running = instance
            if (running != null) {
                running.stopSelf()
            }
        }
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private var windowManager: WindowManager? = null
    private var lyricView: TextView? = null
    private var layoutParams: WindowManager.LayoutParams? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        instance = this
        when (intent?.action) {
            ACTION_HIDE -> {
                removeOverlay()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_SHOW -> {
                val text = intent.getStringExtra(EXTRA_TEXT).orEmpty()
                val playing = intent.getBooleanExtra(EXTRA_PLAYING, true)
                if (text.isBlank() || !Settings.canDrawOverlays(this)) {
                    removeOverlay()
                    stopSelf()
                    return START_NOT_STICKY
                }
                showOverlay(text, playing)
                return START_STICKY
            }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        if (instance === this) {
            instance = null
        }
        removeOverlay()
        super.onDestroy()
    }

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density).toInt()

    private fun showOverlay(text: String, playing: Boolean) {
        // WindowManager 与 TextView 只允许主线程访问，桥接层/未来扩展可能从子线程调用。
        if (Looper.myLooper() != Looper.getMainLooper()) {
            mainHandler.post { showOverlay(text, playing) }
            return
        }
        val wm = windowManager
            ?: (getSystemService(Context.WINDOW_SERVICE) as WindowManager).also {
                windowManager = it
            }
        var view = lyricView
        if (view == null) {
            val created = TextView(this).apply {
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                setTypeface(typeface, Typeface.BOLD)
                setShadowLayer(6f, 0f, 2f, 0x99000000.toInt())
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
                gravity = Gravity.CENTER
                maxWidth = dp(300)
                setPadding(dp(18), dp(9), dp(18), dp(9))
                includeFontPadding = false
                elevation = dp(8).toFloat()
                background = GradientDrawable().apply {
                    shape = GradientDrawable.RECTANGLE
                    cornerRadius = dp(22).toFloat()
                    setColor(0xCC1B1517.toInt())
                    setStroke(dp(1), 0x38FFFFFF)
                }
            }
            val prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val metrics = resources.displayMetrics
            val defaultX = (metrics.widthPixels * 0.14f).toInt()
            val defaultY = (metrics.heightPixels * 0.68f).toInt()
            val params = WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                    WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT,
            ).apply {
                gravity = Gravity.TOP or Gravity.START
                x = prefs.getInt(KEY_X, defaultX)
                y = prefs.getInt(KEY_Y, defaultY)
            }
            var downRawX = 0f
            var downRawY = 0f
            var startX = 0
            var startY = 0
            created.setOnTouchListener { _, event ->
                when (event.actionMasked) {
                    MotionEvent.ACTION_DOWN -> {
                        downRawX = event.rawX
                        downRawY = event.rawY
                        startX = params.x
                        startY = params.y
                        true
                    }
                    MotionEvent.ACTION_MOVE -> {
                        val metrics = resources.displayMetrics
                        val viewWidth = if (created.width > 0) created.width else dp(120)
                        val viewHeight = if (created.height > 0) created.height else dp(44)
                        val maxX = (metrics.widthPixels - viewWidth).coerceAtLeast(0)
                        val maxY = (metrics.heightPixels - viewHeight).coerceAtLeast(0)
                        params.x = (startX + (event.rawX - downRawX).toInt()).coerceIn(0, maxX)
                        params.y = (startY + (event.rawY - downRawY).toInt()).coerceIn(0, maxY)
                        try {
                            wm.updateViewLayout(created, params)
                        } catch (_: Exception) {
                            // 窗口状态变化时忽略
                        }
                        true
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        prefs.edit()
                            .putInt(KEY_X, params.x)
                            .putInt(KEY_Y, params.y)
                            .apply()
                        true
                    }
                    else -> false
                }
            }
            lyricView = created
            layoutParams = params
            try {
                wm.addView(created, params)
            } catch (_: Exception) {
                lyricView = null
                layoutParams = null
                stopSelf()
                return
            }
            view = created
        }
        view.text = text
        view.alpha = if (playing) 1f else 0.72f
        val params = layoutParams
        if (params != null) {
            if (view.width > 0 && view.height > 0) {
                val metrics = resources.displayMetrics
                val maxX = (metrics.widthPixels - view.width).coerceAtLeast(0)
                val maxY = (metrics.heightPixels - view.height).coerceAtLeast(0)
                params.x = params.x.coerceIn(0, maxX)
                params.y = params.y.coerceIn(0, maxY)
            }
            try {
                wm.updateViewLayout(view, params)
            } catch (_: Exception) {
                // 忽略刷新异常
            }
        }
    }

    private fun removeOverlay() {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            mainHandler.post { removeOverlay() }
            return
        }
        val view = lyricView
        if (view != null) {
            try {
                windowManager?.removeViewImmediate(view)
            } catch (_: Exception) {
                // 视图可能尚未挂载
            }
        }
        lyricView = null
        layoutParams = null
    }
}
