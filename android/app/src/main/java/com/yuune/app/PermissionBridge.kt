package com.yuune.app

import android.content.pm.PackageManager

/** 承接 MainActivity.onRequestPermissionsResult，并把结果回传给 Native 模块。 */
object PermissionBridge {
    const val REQUEST_AUDIO = 4201
    const val REQUEST_NOTIFICATION = 4202

    private var pendingAudio: ((Boolean) -> Unit)? = null
    private var pendingNotification: ((Boolean) -> Unit)? = null

    fun awaitAudio(callback: (Boolean) -> Unit) {
        pendingAudio?.invoke(false)
        pendingAudio = callback
    }

    fun awaitNotification(callback: (Boolean) -> Unit) {
        pendingNotification?.invoke(false)
        pendingNotification = callback
    }

    fun cancelPending() {
        pendingAudio?.invoke(false)
        pendingAudio = null
        pendingNotification?.invoke(false)
        pendingNotification = null
    }

    fun onRequestPermissionsResult(requestCode: Int, grantResults: IntArray) {
        val granted = grantResults.isNotEmpty() &&
            grantResults[0] == PackageManager.PERMISSION_GRANTED
        when (requestCode) {
            REQUEST_AUDIO -> {
                val callback = pendingAudio
                pendingAudio = null
                callback?.invoke(granted)
            }
            REQUEST_NOTIFICATION -> {
                val callback = pendingNotification
                pendingNotification = null
                callback?.invoke(granted)
            }
        }
    }
}
