package com.yuune.app

import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.util.Base64
import android.webkit.WebViewClient
import android.widget.FrameLayout
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.URL
import java.nio.charset.Charset
import java.util.concurrent.Executors
import java.util.zip.GZIPInputStream
import java.util.zip.InflaterInputStream

/**
 * 予音 JS 音源沙箱：在不可见的隔离 WebView 中执行音源插件，
 * 仅通过受控桥接暴露 HTTP 请求与结果回传，不开放文件或设备能力。
 *
 * runtime 支持两种：
 *  - "yuune"：予音自有音源协议 YSP v1（第一方音源）
 *  - "musicfree"：第三方 MusicFree 兼容层（仅用于导入外部插件）
 */
class MusicFreeSandbox(
    private val context: ReactApplicationContext,
    private val runtime: String = "musicfree",
) {

    companion object {
        private const val MAX_RESPONSE_BYTES = 12 * 1024 * 1024
        private const val RUNTIME_YUUNE = "yuune"
    }

    private val isYuuneRuntime = runtime == RUNTIME_YUUNE

    private val mainHandler = Handler(Looper.getMainLooper())
    private val httpExecutor = Executors.newFixedThreadPool(4)
    private var webView: WebView? = null
    private var runtimeReady = false
    private var callCounter = 0L
    private val pending = mutableMapOf<String, PendingCall>()
    private val queue = mutableListOf<PendingCall>()
    private var cachedHtml: String? = null

    private data class PendingCall(
        val id: String,
        val script: String,
        val promise: Promise,
        val label: String = "",
    )

    private inner class HostBridge {
        @JavascriptInterface
        fun request(payload: String): String = handleHttpRequest(payload)

        @JavascriptInterface
        fun requestAsync(payload: String) {
            try {
                val outer = JSONObject(payload)
                val id = outer.optString("id", "")
                if (id.isEmpty()) {
                    return
                }
                val inner = outer.optString("payload", "{}")
                val deliver: (String) -> Unit = { result ->
                    mainHandler.post {
                        val view = webView
                        if (view != null) {
                            val script = "window.__mfHttpResponse(" +
                                JSONObject.quote(id) + "," +
                                JSONObject.quote(result) + ")"
                            evaluate(view, script)
                        } else {
                            AppLog.w(
                                "Sandbox[$runtime]",
                                "http 回调被丢弃：沙箱 WebView 不存在 id=$id",
                            )
                        }
                    }
                }
                try {
                    httpExecutor.execute {
                        val result = try {
                            handleHttpRequest(inner)
                        } catch (e: Exception) {
                            AppLog.e("Sandbox[$runtime]", "http 处理异常", e)
                            httpError(e.message ?: "网络请求失败")
                        }
                        logHttpOutcome(inner, result)
                        deliver(result)
                    }
                } catch (e: Exception) {
                    AppLog.e("Sandbox[$runtime]", "http 任务提交失败 id=$id", e)
                    // 线程池已关闭或拒绝任务时也必须回调，避免 JS Promise 永久挂起
                    deliver(httpError(e.message ?: "请求队列已关闭"))
                }
            } catch (e: Exception) {
                // 参数解析失败时也尽量回调错误
                try {
                    val outer = JSONObject(payload)
                    val id = outer.optString("id", "")
                    if (id.isNotEmpty()) {
                        mainHandler.post {
                            val view = webView
                            if (view != null) {
                                val script = "window.__mfHttpResponse(" +
                                    JSONObject.quote(id) + "," +
                                    JSONObject.quote(httpError(e.message ?: "请求失败")) + ")"
                                evaluate(view, script)
                            }
                        }
                    }
                } catch (_: Exception) {
                }
            }
        }

        @JavascriptInterface
        fun onResult(id: String, ok: Boolean, payload: String) {
            mainHandler.post {
                finishCall(id, ok, payload)
            }
        }

        /** 沙箱内 JS 主动写入运行日志（网络失败、脚本异常、插件抛错等）。 */
        @JavascriptInterface
        fun log(level: String, tag: String, message: String) {
            try {
                val text = (message ?: "").take(1500)
                val fullTag = "Js[$runtime/${tag.take(20)}]"
                when ((level ?: "").lowercase()) {
                    "e", "error" -> AppLog.e(fullTag, text)
                    "w", "warn" -> AppLog.w(fullTag, text)
                    else -> AppLog.i(fullTag, text)
                }
            } catch (_: Throwable) {
            }
        }
    }

    fun load(pluginId: String, source: String, envJson: String, promise: Promise) {
        val payload = JSONObject().apply {
            put("pluginId", pluginId)
            put("source", source)
            put("env", envJson)
        }
        dispatch("load", payload, 45000L, promise)
    }

    fun invoke(pluginId: String, method: String, argsJson: String, promise: Promise) {
        val payload = JSONObject().apply {
            put("pluginId", pluginId)
            put("method", method)
            put("args", argsJson)
        }
        dispatch("invoke", payload, 60000L, promise)
    }

    fun destroy() {
        mainHandler.post {
            runtimeReady = false
            val calls = pending.values.toList()
            pending.clear()
            queue.clear()
            try {
                httpExecutor.shutdownNow()
            } catch (_: Exception) {
            }
            for (call in calls) {
                try {
                    call.promise.reject("E_MF_DESTROYED", "插件运行时已关闭")
                } catch (_: Exception) {
                }
            }
            val view = webView
            webView = null
            if (view != null) {
                try {
                    (view.parent as? ViewGroup)?.removeView(view)
                    view.removeJavascriptInterface("YuuneHost")
                    view.destroy()
                } catch (_: Exception) {
                }
            }
        }
    }

    private fun dispatch(
        kind: String,
        payload: JSONObject,
        timeoutMs: Long,
        promise: Promise,
    ) {
        mainHandler.post {
            try {
                ensureWebView()
            } catch (e: Exception) {
                AppLog.e("Sandbox[$runtime]", "ensureWebView failed", e)
                promise.reject(
                    "E_MF_SANDBOX",
                    e.message ?: "无法初始化插件沙箱（runtime=$runtime）",
                    e,
                )
                return@post
            }
            val pluginId = payload.optString("pluginId", "")
            val method = payload.optString("method", "")
            val action = if (kind == "load") "加载音源" else "调用方法 $method"
            val id = "mf${++callCounter}"
            payload.put("id", id)
            val prefix = if (isYuuneRuntime) "__yuune" else "__mf"
            val fn = if (kind == "load") "${prefix}Load" else "${prefix}Invoke"
            val script = "window.$fn(${JSONObject.quote(payload.toString())})"
            val call = PendingCall(id, script, promise, "$action($pluginId)")
            pending[id] = call
            mainHandler.postDelayed({
                if (pending.containsKey(id)) {
                    AppLog.e("Sandbox[$runtime]", "${call.label} 超时 ${timeoutMs}ms")
                    finishCall(id, false, "${action}超时（${timeoutMs / 1000} 秒），音源无响应")
                }
            }, timeoutMs)
            val view = webView
            if (view == null) {
                AppLog.e("Sandbox[$runtime]", "${call.label} 失败：沙箱 WebView 不可用")
                finishCall(id, false, "插件沙箱不可用")
                return@post
            }
            if (runtimeReady) {
                evaluate(view, script)
            } else {
                queue.add(call)
            }
        }
    }

    private fun finishCall(id: String, ok: Boolean, payload: String) {
        val call = pending.remove(id) ?: return
        queue.removeAll { it.id == id }
        if (!ok) {
            AppLog.e("Sandbox[$runtime]", "${call.label} 失败: ${payload.take(400)}")
        }
        try {
            if (ok) {
                call.promise.resolve(payload)
            } else {
                call.promise.reject("E_MF_CALL", payload.ifBlank { "插件调用失败" })
            }
        } catch (_: Exception) {
        }
    }

    /** 判断现有 WebView 是否仍然可用（Activity 销毁/重建后旧 WebView 已脱离窗口）。 */
    private fun isViewUsable(view: WebView?): Boolean {
        if (view == null) return false
        return try {
            view.isAttachedToWindow
        } catch (_: Throwable) {
            true
        }
    }

    /** 销毁当前 WebView，并把挂起的调用明确失败掉，避免 JS Promise 永久挂起。 */
    private fun teardownView(reason: String) {
        runtimeReady = false
        val view = webView
        webView = null
        try {
            view?.let {
                (it.parent as? ViewGroup)?.removeView(it)
                it.removeJavascriptInterface("YuuneHost")
                it.destroy()
            }
        } catch (_: Throwable) {
        }
        val calls = pending.values.toList()
        pending.clear()
        queue.clear()
        for (call in calls) {
            AppLog.e("Sandbox[$runtime]", "${call.label} 中止: $reason")
            try {
                call.promise.reject("E_MF_CALL", reason)
            } catch (_: Throwable) {
            }
        }
    }

    private fun ensureWebView() {
        val existing = webView
        if (existing != null) {
            if (isViewUsable(existing)) {
                return
            }
            AppLog.w("Sandbox[$runtime]", "沙箱 WebView 已脱离窗口，重建（$runtime）")
            teardownView("插件沙箱已失效，正在重建，请重试")
        }
        val activity = context.currentActivity
            ?: throw IllegalStateException("当前没有可用的界面，无法启动插件沙箱")
        val view = WebView(activity)
        @Suppress("DEPRECATION")
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_NO_CACHE
        }
        view.setBackgroundColor(Color.TRANSPARENT)
        view.isClickable = false
        view.isFocusable = false
        view.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        view.addJavascriptInterface(HostBridge(), "YuuneHost")
        view.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                if (consoleMessage == null) return true
                val message = consoleMessage.message() ?: return true
                val level = consoleMessage.messageLevel()
                val important = level == ConsoleMessage.MessageLevel.ERROR ||
                    message.contains("Uncaught", ignoreCase = true) ||
                    message.contains("yuune", ignoreCase = true) ||
                    message.contains("YSP", ignoreCase = false)
                if (important) {
                    AppLog.w(
                        "Sandbox[$runtime]",
                        "console[${level.name}] ${consoleMessage.sourceId()}:${consoleMessage.lineNumber()} ${message.take(600)}",
                    )
                }
                return true
            }
        }
        view.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (webView === view) {
                    runtimeReady = true
                    flushQueue()
                }
            }

            override fun onRenderProcessGone(
                view: WebView?,
                detail: RenderProcessGoneDetail?,
            ): Boolean {
                AppLog.e(
                    "Sandbox[$runtime]",
                    "WebView 渲染进程退出 didCrash=${detail?.didCrash()} runtime=$runtime",
                )
                mainHandler.post {
                    if (webView === view) {
                        teardownView("音源沙箱进程崩溃，请重试")
                    }
                }
                return true
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?,
            ): Boolean = true
        }
        val parent = activity.findViewById<ViewGroup>(android.R.id.content)
            ?: throw IllegalStateException("无法挂载插件沙箱")
        val params = FrameLayout.LayoutParams(1, 1)
        params.gravity = Gravity.TOP or Gravity.START
        parent.addView(view, params)
        webView = view
        runtimeReady = false
        view.loadDataWithBaseURL(
            "https://yuune.local/",
            buildRuntimeHtml(),
            "text/html",
            "utf-8",
            null,
        )
    }

    private fun flushQueue() {
        val view = webView ?: return
        if (!runtimeReady) {
            return
        }
        val calls = queue.toList()
        queue.clear()
        for (call in calls) {
            if (pending.containsKey(call.id)) {
                evaluate(view, call.script)
            }
        }
    }

    private fun evaluate(view: WebView, script: String) {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            mainHandler.post { evaluate(view, script) }
            return
        }
        try {
            view.evaluateJavascript(script, null)
        } catch (e: Exception) {
            AppLog.e("Sandbox[$runtime]", "evaluateJavascript 失败", e)
        }
    }

    private fun buildRuntimeHtml(): String {
        cachedHtml?.let { return it }
        val cryptoJs = readAsset("musicfree/crypto-js.min.js")
            .replace("</script", "<\\/script")
        val runtimePath = if (isYuuneRuntime) {
            "yuune/runtime.js"
        } else {
            "musicfree/runtime.js"
        }
        val runtimeJs = readAsset(runtimePath)
            .replace("</script", "<\\/script")
        // 注入统一错误钩子：WebView 内未捕获的脚本错误与 Promise 拒绝都写进运行日志，
        // 这样音源/运行时抛错不会再"悄无声息地失败"。
        val errorHook = """<script>(function(){""" +
            """window.__yuuneHostLog=function(l,t,m){try{window.YuuneHost&&window.YuuneHost.log&&window.YuuneHost.log(String(l),String(t),String(m).slice(0,1200));}catch(e){}};""" +
            """window.onerror=function(m,s,ln,c,e){window.__yuuneHostLog('E','WebView',m+' @'+(s||'')+':'+(ln||0)+(e&&e.stack?' '+String(e.stack).slice(0,500):''));};""" +
            """window.addEventListener('unhandledrejection',function(ev){var r=ev&&ev.reason;window.__yuuneHostLog('E','WebView','unhandledrejection: '+(r&&(r.stack||r.message)||r));});""" +
            """})();</script>"""
        val html = """<!doctype html><html><head><meta charset="utf-8">$errorHook""" +
            """<style>html,body{margin:0;padding:0;background:transparent}</style></head>""" +
            """<body><script>$cryptoJs</script><script>$runtimeJs</script></body></html>"""
        cachedHtml = html
        return html
    }

    private fun readAsset(name: String): String {
        return context.assets.open(name).bufferedReader(Charsets.UTF_8).use {
            it.readText()
        }
    }

    // ---------- 同步 HTTP 代理（仅由沙箱 JS 调用） ----------

    /** 记录失败的 HTTP 请求（网络异常 / 4xx / 5xx），成功请求不写日志避免刷屏。 */
    private fun logHttpOutcome(requestJson: String, result: String) {
        try {
            val req = JSONObject(requestJson)
            val rawUrl = req.optString("url", "")
            val uri = try {
                Uri.parse(rawUrl)
            } catch (_: Throwable) {
                null
            }
            val hostPath = if (uri?.host != null) "${uri.scheme}://${uri.host}${uri.path ?: ""}" else rawUrl.take(120)
            val res = JSONObject(result)
            val status = res.optInt("status", 0)
            val error = res.optString("error", "")
            if (status == 0 || status >= 400) {
                AppLog.w(
                    "Http[$runtime]",
                    "${req.optString("method", "GET")} $hostPath -> status=$status" +
                        if (error.isNotEmpty()) " error=${error.take(200)}" else "",
                )
            }
        } catch (_: Throwable) {
            // 日志失败不影响请求
        }
    }

    private fun handleHttpRequest(payload: String): String {
        return try {
            performHttp(payload)
        } catch (e: Exception) {
            httpError(e.message ?: "网络请求失败")
        }
    }

    private fun performHttp(payload: String): String {
        val req = JSONObject(payload)
        val rawUrl = req.optString("url", "").trim()
        if (!rawUrl.startsWith("http://") && !rawUrl.startsWith("https://")) {
            return httpError("仅支持 http(s) 网络请求")
        }
        // v0.90.0：拦截链路本地 / 云元数据地址（如 169.254.169.254），
        // 防止插件探测所在环境的云实例元数据；局域网与回环地址对
        // 「自建音乐服务器」类插件是合法场景，保留放行并在导入页提示风险。
        val parsedHost = try {
            URL(rawUrl).host
        } catch (_: Exception) {
            null
        }
        if (parsedHost.isNullOrBlank()) {
            return httpError("无法解析请求地址")
        }
        if (
            parsedHost.equals("metadata.google.internal", true) ||
            parsedHost.endsWith(".aliyun-inc.com", true) ||
            parsedHost.equals("100.100.100.200")
        ) {
            return httpError("不允许请求云实例元数据地址")
        }
        try {
            val addresses = InetAddress.getAllByName(parsedHost)
            if (addresses.any { it.isLinkLocalAddress && it.hostAddress?.startsWith("169.254") == true }) {
                return httpError("不允许请求链路本地 / 元数据地址")
            }
        } catch (_: Exception) {
            // 解析失败交由 HttpURLConnection 报网络错误
        }
        var currentMethod = req.optString("method", "GET").uppercase().ifBlank { "GET" }
        val timeout = req.optInt("timeout", 15000).coerceIn(1000, 60000)
        val binary = req.optBoolean("binary", false)
        val headers = req.optJSONObject("headers")
        var currentBody = if (req.has("body") && !req.isNull("body")) {
            req.optString("body", "")
        } else {
            null
        }
        var currentBodyBase64 = if (req.has("bodyBase64") && !req.isNull("bodyBase64")) {
            req.optString("bodyBase64", "")
        } else {
            null
        }
        var currentUrl = rawUrl
        var redirects = 0
        var finalResult: String? = null
        while (finalResult == null) {
            val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = currentMethod
                instanceFollowRedirects = false
                connectTimeout = timeout
                readTimeout = timeout
                useCaches = false
            }
            try {
                var hasAcceptEncoding = false
                if (headers != null) {
                    val keys = headers.keys()
                    while (keys.hasNext()) {
                        val key = keys.next()
                        val value = headers.optString(key, "")
                        if (
                            key.equals("content-length", true) ||
                            key.equals("host", true) ||
                            key.equals("connection", true)
                        ) {
                            continue
                        }
                        if (key.equals("accept-encoding", true)) {
                            hasAcceptEncoding = true
                            // 原生只解 gzip / deflate，去掉不支持的 br
                            val cleaned = value
                                .split(",")
                                .map { it.trim() }
                                .filter { it.isNotEmpty() && !it.equals("br", true) }
                                .joinToString(", ")
                            if (cleaned.isNotEmpty()) {
                                try {
                                    conn.setRequestProperty(key, cleaned)
                                } catch (_: Exception) {
                                }
                            }
                            continue
                        }
                        try {
                            conn.setRequestProperty(key, value)
                        } catch (_: Exception) {
                        }
                    }
                }
                if (!hasAcceptEncoding) {
                    conn.setRequestProperty("Accept-Encoding", "gzip, deflate")
                }
                if (
                    (currentBody != null || currentBodyBase64 != null) &&
                    currentMethod != "GET" &&
                    currentMethod != "HEAD"
                ) {
                    conn.doOutput = true
                    val encodedBody = currentBodyBase64
                    val bytes = if (encodedBody != null) {
                        try {
                            Base64.decode(encodedBody, Base64.DEFAULT)
                        } catch (_: Exception) {
                            ByteArray(0)
                        }
                    } else {
                        currentBody!!.toByteArray(Charsets.UTF_8)
                    }
                    conn.setFixedLengthStreamingMode(bytes.size)
                    conn.outputStream.use { it.write(bytes) }
                }
                val code = conn.responseCode
                if (code in 301..308 && redirects < 5) {
                    val location = conn.getHeaderField("Location")
                    if (!location.isNullOrBlank()) {
                        if (
                            code == 303 ||
                            ((code == 301 || code == 302) && currentMethod == "POST")
                        ) {
                            currentMethod = "GET"
                            currentBody = null
                            currentBodyBase64 = null
                        }
                        currentUrl = URL(URL(currentUrl), location).toString()
                        redirects += 1
                        continue
                    }
                }
                val encoding = conn.contentEncoding?.lowercase() ?: ""
                val stream: InputStream? = if (code >= 400) conn.errorStream else conn.inputStream
                val bytes = stream?.let { raw ->
                    val source = decompressStream(raw, encoding)
                    source.use { readLimited(it, MAX_RESPONSE_BYTES) }
                } ?: ByteArray(0)
                val contentType = conn.contentType ?: ""
                val headersObj = JSONObject()
                val headerFields = conn.headerFields
                if (headerFields != null) {
                    for ((key, values) in headerFields) {
                        if (key == null) {
                            continue
                        }
                        headersObj.put(key, values.joinToString(", "))
                    }
                }
                finalResult = if (binary) {
                    JSONObject().apply {
                        put("status", code)
                        put("headers", headersObj)
                        put("body", Base64.encodeToString(bytes, Base64.NO_WRAP))
                        put("binary", true)
                    }.toString()
                } else {
                    val charset = detectCharset(contentType, bytes)
                    val text = String(bytes, charset)
                    JSONObject().apply {
                        put("status", code)
                        put("headers", headersObj)
                        put("body", text)
                    }.toString()
                }
            } finally {
                conn.disconnect()
            }
        }
        return finalResult ?: httpError("网络请求失败")
    }

    private fun decompressStream(raw: InputStream, encoding: String): InputStream {
        return when {
            encoding.contains("gzip") -> GZIPInputStream(raw)
            encoding.contains("deflate") -> {
                val buffered = java.io.BufferedInputStream(raw)
                buffered.mark(2)
                val first = buffered.read()
                val second = buffered.read()
                buffered.reset()
                val isZlib = first >= 0 && second >= 0 &&
                    (first and 0x0f) == 8 &&
                    (((first shl 8) + second) % 31 == 0)
                InflaterInputStream(buffered, java.util.zip.Inflater(!isZlib))
            }
            else -> raw
        }
    }

    private fun readLimited(input: InputStream, maxBytes: Int): ByteArray {
        val output = ByteArrayOutputStream()
        val chunk = ByteArray(8192)
        var total = 0
        while (true) {
            val read = input.read(chunk)
            if (read < 0) {
                break
            }
            total += read
            if (total > maxBytes) {
                throw IllegalStateException("响应内容过大")
            }
            output.write(chunk, 0, read)
        }
        return output.toByteArray()
    }

    private fun detectCharset(contentType: String, bytes: ByteArray): Charset {
        val declared = parseCharsetName(contentType)
        if (!declared.isNullOrBlank()) {
            val charset = resolveCharset(declared)
            if (charset != null) {
                return charset
            }
        }
        // Content-Type 未声明时嗅探 HTML / XML 里的 meta charset（兼容 GBK 源）
        val headLength = minOf(bytes.size, 4096)
        val head = String(bytes, 0, headLength, Charsets.ISO_8859_1)
        val metaMatch = Regex(
            "charset\\s*=\\s*[\"']?([\\w.-]+)",
            RegexOption.IGNORE_CASE,
        ).find(head)
        val sniffed = metaMatch?.groupValues?.getOrNull(1)
        if (!sniffed.isNullOrBlank()) {
            val charset = resolveCharset(sniffed)
            if (charset != null) {
                return charset
            }
        }
        return Charsets.UTF_8
    }

    private fun parseCharsetName(contentType: String): String? {
        val match = Regex("charset\\s*=\\s*[\"']?([\\w.-]+)", RegexOption.IGNORE_CASE)
            .find(contentType)
        return match?.groupValues?.getOrNull(1)?.trim('"', '\'')
    }

    private fun resolveCharset(name: String): Charset? {
        val normalized = name.trim().lowercase()
        val mapped = when (normalized) {
            "gb2312", "gbk", "x-gbk" -> "GB18030"
            "gb18030" -> "GB18030"
            else -> name.trim()
        }
        return try {
            Charset.forName(mapped)
        } catch (_: Exception) {
            null
        }
    }

    private fun httpError(message: String): String {
        return JSONObject().put("status", 0).put("error", message).toString()
    }
}
