package com.yuune.app.media

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import java.util.Locale
import kotlin.math.max
import kotlin.math.min

/** 纯本地封面取色：缩略取样 + 量化分桶，挑选出现频率和饱和度综合最高的颜色。 */
object ColorExtractor {
    fun extract(context: Context, uriString: String): String? {
        return try {
            val uri = Uri.parse(uriString)
            val options = BitmapFactory.Options().apply {
                inSampleSize = 4
            }
            val stream = try {
                context.contentResolver.openInputStream(uri)
            } catch (e: Exception) {
                null
            } ?: return null
            val decoded = stream.use { BitmapFactory.decodeStream(it, null, options) }
            val bitmap = decoded ?: return null
            val width = min(bitmap.width, 36).coerceAtLeast(1)
            val height = min(bitmap.height, 36).coerceAtLeast(1)
            val scaled = Bitmap.createScaledBitmap(bitmap, width, height, false)
            if (scaled !== bitmap) {
                bitmap.recycle()
            }
            val pixels = IntArray(width * height)
            scaled.getPixels(pixels, 0, width, 0, 0, width, height)
            scaled.recycle()
            pickColor(pixels)
        } catch (e: Exception) {
            null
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
