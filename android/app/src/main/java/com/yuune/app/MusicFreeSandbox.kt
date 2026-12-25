package com.yuune.app

import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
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
                        }
                    }
                }
                try {
                    httpExecutor.execute {
                        val result = try {
                            handleHttpRequest(inner)
                        } catch (e: Exception) {
                            httpError(e.message ?: "网络请求失败")
                        }
                        deliver(result)
                    }
                } catch (e: Exception) {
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
            val id = "mf${++callCounter}"
            payload.put("id", id)
            val prefix = if (isYuuneRuntime) "__yuune" else "__mf"
            val fn = if (kind == "load") "${prefix}Load" else "${prefix}Invoke"
            val script = "window.$fn(${JSONObject.quote(payload.toString())})"
            val call = PendingCall(id, script, promise)
            pending[id] = call
            mainHandler.postDelayed({
                finishCall(id, false, "插件执行超时")
            }, timeoutMs)
            try {
                ensureWebView()
            } catch (e: Exception) {
                finishCall(id, false, e.message ?: "无法初始化 MusicFree 插件沙箱")
                return@post
            }
            val view = webView
            if (view == null) {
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
        try {
            if (ok) {
                call.promise.resolve(payload)
            } else {
                call.promise.reject("E_MF_CALL", payload.ifBlank { "插件调用失败" })
            }
        } catch (_: Exception) {
        }
    }

    private fun ensureWebView() {
        if (webView != null) {
            return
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
        view.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (webView === view) {
                    runtimeReady = true
                    flushQueue()
                }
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
        view.evaluateJavascript(script, null)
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
        val html = """<!doctype html><html><head><meta charset="utf-8">""" +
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
