package com.yuune.app

import android.app.Application
import android.content.Context
import android.os.Build
import android.os.Process
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * 崩溃现场捕获器。
 *
 * 目的：闪退是"结果"，只有拿到崩溃时的调用栈才能定位真正的根因。
 * 这里在进程最早期装上默认异常处理器，把未捕获异常（原生崩溃 + JS 未捕获异常）
 * 连同设备信息一起落盘到应用私有目录，再由 YuuneNativeModule 暴露给 JS 读取。
 *
 * 这样下次再出现闪退时，只要在「我的 → 崩溃日志」里复制出来，
 * 就能拿到确切的异常类型与栈帧，而不是靠猜。
 */
object CrashReporter {

    private const val LOG_DIR = "crash_logs"
    private const val LOG_FILE = "last_crash.txt"
    private const val MAX_LOG_BYTES = 256 * 1024

    @Volatile
    private var appContext: Context? = null

    @Volatile
    private var installed = false

    fun install(app: Application) {
        AppLog.install(app)
        if (installed) return
        installed = true
        appContext = app.applicationContext
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            try {
                writeCrashReport(thread, error)
            } catch (_: Throwable) {
                // 记录失败也不能影响系统默认流程
            }
            // 交给系统默认处理器，保证进程按原生方式退出（保留系统崩溃记录）
            if (previous != null) {
                previous.uncaughtException(thread, error)
            } else {
                // 极端情况下没有默认处理器，主动结束进程，避免进程僵死在半死状态
                Process.killProcess(Process.myPid())
            }
        }
    }

    /** 追加一条 JS 侧未捕获异常（RN 的 JS 异常不会走原生 uncaught handler）。 */
    fun recordJsError(message: String, stack: String) {
        try {
            val file = logFile() ?: return
            file.parentFile?.mkdirs()
            file.appendText(
                buildString {
                    appendLine("---- JS ERROR ----")
                    appendLine("time: ${now()}")
                    appendLine("message: $message")
                    appendLine(stack)
                    appendLine()
                },
            )
            trimIfNeeded(file)
        } catch (_: Throwable) {
        }
    }

    /** 读取最近一次崩溃日志（供 JS 展示）。 */
    fun readLastCrash(): String {
        return try {
            val file = logFile() ?: return ""
            if (file.exists()) file.readText() else ""
        } catch (_: Throwable) {
            ""
        }
    }

    fun clearLastCrash() {
        try {
            logFile()?.delete()
        } catch (_: Throwable) {
        }
    }

    private fun writeCrashReport(thread: Thread, error: Throwable) {
        val file = logFile() ?: return
        file.parentFile?.mkdirs()
        val stack = StringWriter().also { writer ->
            PrintWriter(writer).use { error.printStackTrace(it) }
        }.toString()
        file.appendText(
            buildString {
                appendLine("---- NATIVE CRASH ----")
                appendLine("time: ${now()}")
                appendLine("thread: ${thread.name}")
                appendLine("device: ${Build.MANUFACTURER} ${Build.MODEL}")
                appendLine("android: ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
                appendLine("abi: ${Build.SUPPORTED_ABIS.joinToString(",")}")
                appendLine("error: ${error.javaClass.name}: ${error.message}")
                appendLine(stack)
                appendLine()
            },
        )
        trimIfNeeded(file)
    }

    private fun logFile(): File? {
        val context = appContext ?: return null
        val dir = File(context.filesDir, LOG_DIR)
        return File(dir, LOG_FILE)
    }

    private fun trimIfNeeded(file: File) {
        try {
            if (file.length() > MAX_LOG_BYTES) {
                val text = file.readText()
                file.writeText(text.takeLast(MAX_LOG_BYTES / 2))
            }
        } catch (_: Throwable) {
        }
    }

    private fun now(): String =
        SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS", Locale.US).format(Date())
}
