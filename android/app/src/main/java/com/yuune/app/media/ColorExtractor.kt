package com.yuune.app.media

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.LruCache
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import kotlin.math.max
import kotlin.math.min

/** 封面取色：支持本地 content:// 与在线 http(s) 封面，缩略取样 + 量化分桶，内存缓存结果。 */
object ColorExtractor {
    private const val MAX_REMOTE_BYTES = 6 * 1024 * 1024
    private const val REMOTE_TIMEOUT_MS = 4000
    private val cache = LruCache<String, String>(64)

    fun extract(context: Context, uriString: String): String? {
        val key = uriString.trim()
        if (key.isEmpty()) {
            return null
        }
        cache.get(key)?.let { return it }
        val hex = try {
            val bitmap = decodeBitmap(context, key) ?: return null
            analyze(bitmap)
        } catch (e: Exception) {
            null
        }
        if (hex != null) {
            cache.put(key, hex)
        }
        return hex
    }

    private fun decodeBitmap(context: Context, uriString: String): Bitmap? {
        if (uriString.startsWith("http://", true) || uriString.startsWith("https://", true)) {
            return decodeRemote(uriString)
        }
        val uri = Uri.parse(uriString)
        val stream = try {
            context.contentResolver.openInputStream(uri)
        } catch (e: Exception) {
            null
        } ?: return null
        return stream.use { BitmapFactory.decodeStream(it, null, sampleOptions()) }
    }

    private fun sampleOptions(): BitmapFactory.Options {
        return BitmapFactory.Options().apply { inSampleSize = 4 }
    }

    private fun decodeRemote(urlString: String): Bitmap? {
        val conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = REMOTE_TIMEOUT_MS
            readTimeout = REMOTE_TIMEOUT_MS
            instanceFollowRedirects = true
            setRequestProperty("Accept", "image/*")
        }
        return try {
            if (conn.responseCode !in 200..299) {
                return null
            }
            val length = conn.contentLengthLong
            if (length > MAX_REMOTE_BYTES) {
                return null
            }
            val bytes = conn.inputStream.use { readLimited(it, MAX_REMOTE_BYTES) } ?: return null
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, sampleOptions())
        } catch (e: Exception) {
            null
        } finally {
            conn.disconnect()
        }
    }

    private fun readLimited(input: InputStream, maxBytes: Int): ByteArray? {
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
                return null
            }
            output.write(chunk, 0, read)
        }
        return output.toByteArray()
    }

    private fun analyze(bitmap: Bitmap): String? {
        val width = min(bitmap.width, 36).coerceAtLeast(1)
        val height = min(bitmap.height, 36).coerceAtLeast(1)
        val scaled = Bitmap.createScaledBitmap(bitmap, width, height, false)
        if (scaled !== bitmap) {
            bitmap.recycle()
        }
        return try {
            val pixels = IntArray(width * height)
            scaled.getPixels(pixels, 0, width, 0, 0, width, height)
            pickColor(pixels)
        } finally {
            scaled.recycle()
        }
    }

    private fun pickColor(pixels: IntArray): String? {
        val buckets = HashMap<Int, LongArray>()
        var fallbackR = 0L
        var fallbackG = 0L
        var fallbackB = 0L
        var fallbackCount = 0L

        for (pixel in pixels) {
            val alpha = (pixel ushr 24) and 0xff
            if (alpha < 128) {
                continue
            }
            val r = (pixel shr 16) and 0xff
            val g = (pixel shr 8) and 0xff
            val b = pixel and 0xff
            fallbackR += r
            fallbackG += g
            fallbackB += b
            fallbackCount += 1

            val maxChannel = max(r, max(g, b))
            val minChannel = min(r, min(g, b))
            val saturation = if (maxChannel == 0) 0.0 else (maxChannel - minChannel).toDouble() / maxChannel
            val brightness = (r + g + b) / 3.0
            if (brightness < 28 || brightness > 238 || saturation < 0.12) {
                continue
            }
            val key = ((r shr 4) shl 8) or ((g shr 4) shl 4) or (b shr 4)
            val bucket = buckets[key]
            if (bucket == null) {
                buckets[key] = longArrayOf(1, r.toLong(), g.toLong(), b.toLong())
            } else {
                bucket[0] += 1
                bucket[1] += r
                bucket[2] += g
                bucket[3] += b
            }
        }

        if (buckets.isEmpty()) {
            if (fallbackCount == 0L) {
                return null
            }
            return toHex(
                (fallbackR / fallbackCount).toInt(),
                (fallbackG / fallbackCount).toInt(),
                (fallbackB / fallbackCount).toInt(),
            )
        }

        var best: LongArray? = null
        var bestScore = -1.0
        for (bucket in buckets.values) {
            val count = bucket[0]
            val r = (bucket[1] / count).toInt()
            val g = (bucket[2] / count).toInt()
            val b = (bucket[3] / count).toInt()
            val maxChannel = max(r, max(g, b))
            val minChannel = min(r, min(g, b))
            val saturation = if (maxChannel == 0) 0.0 else (maxChannel - minChannel).toDouble() / maxChannel
            val score = count.toDouble() * (0.4 + saturation)
            if (score > bestScore) {
                bestScore = score
                best = bucket
            }
        }
        val chosen = best ?: return null
        val count = chosen[0]
        return toHex(
            (chosen[1] / count).toInt(),
            (chosen[2] / count).toInt(),
            (chosen[3] / count).toInt(),
        )
    }

    private fun toHex(r: Int, g: Int, b: Int): String {
        return String.format(
            Locale.US,
            "#%02X%02X%02X",
            r.coerceIn(0, 255),
            g.coerceIn(0, 255),
            b.coerceIn(0, 255),
        )
    }
}
