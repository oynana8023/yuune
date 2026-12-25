package com.yuune.app

import android.content.Context
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * 运行日志（播放失败 / 音源解析 / 网络请求 / 沙箱错误）。
 *
 * 以前只有「崩溃日志」：进程没崩的时候什么都留不下，播放失败只能看到一句
 * "播放失败，请检查网络或音源"，根本不知道是解析没拿到地址、地址过期、
 * CDN 403 还是解码失败。这里提供一个任意线程可写的滚动日志文件，
 * 由「我的 → 运行日志」读取、复制，随崩溃日志一起交给开发者定位。
 */
object AppLog {

    private const val LOG_DIR = "logs"
    private const val LOG_FILE = "diagnostic.log"
    private const val MAX_BYTES = 160 * 1024
    private const val KEEP_BYTES = 96 * 1024
    private const val MAX_LINE_CHARS = 1200
    private const val MAX_STACK_LINES = 8

    @Volatile
    private var appContext: Context? = null

    private val lock = Any()
    private val timeFormat = SimpleDateFormat("MM-dd HH:mm:ss.SSS", Locale.US)

    fun install(app: Context) {
        appContext = app.applicationContext
    }

    fun i(tag: String, message: String) = write("I", tag, message, null)

    fun w(tag: String, message: String) = write("W", tag, message, null)

    fun e(tag: String, message: String, error: Throwable? = null) =
        write("E", tag, message, error)

    private fun write(level: String, tag: String, message: String, error: Throwable?) {
        val context = appContext ?: return
        val line = buildString {
            append(timeFormat.format(Date()))
            append(' ')
            append(level)
            append('/')
            append(tag.take(24))
            append(": ")
            append(message.replace('\n', ' ').take(MAX_LINE_CHARS))
            if (error != null) {
                append(" | ")
                append(error.javaClass.simpleName)
                append(": ")
                append((error.message ?: "").take(300))
                val frames = error.stackTrace
                if (frames.isNotEmpty()) {
                    append(" @ ")
                    append(
                        frames.take(MAX_STACK_LINES).joinToString(" <- ") {
                            "${it.className.substringAfterLast('.')}.${it.methodName}:${it.lineNumber}"
                        },
                    )
                }
            }
        }
        synchronized(lock) {
            try {
                val file = logFile(context) ?: return
                file.parentFile?.mkdirs()
                file.appendText(line + "\n")
                trimIfNeeded(file)
            } catch (_: Throwable) {
                // 写日志失败绝不能影响主流程
            }
        }
    }

    fun read(): String {
        val context = appContext ?: return ""
        return try {
            val file = logFile(context) ?: return ""
            if (file.exists()) file.readText() else ""
        } catch (_: Throwable) {
            ""
        }
    }

    fun clear() {
        val context = appContext ?: return
        synchronized(lock) {
            try {
                logFile(context)?.delete()
            } catch (_: Throwable) {
            }
        }
    }

    private fun logFile(context: Context): File? =
        File(File(context.filesDir, LOG_DIR), LOG_FILE)

    private fun trimIfNeeded(file: File) {
        try {
            if (file.length() <= MAX_BYTES) {
                return
            }
            val text = file.readText()
            file.writeText(text.takeLast(KEEP_BYTES))
        } catch (_: Throwable) {
        }
    }
}
