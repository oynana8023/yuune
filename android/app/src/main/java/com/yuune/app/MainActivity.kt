package com.yuune.app

import android.content.Intent
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.yuune.app.playback.PlaybackBus
import com.yuune.app.playback.PlaybackService

class MainActivity : ReactActivity() {

  override fun onCreate(savedInstanceState: android.os.Bundle?) {
    // 必须在 super.onCreate（ReactActivityDelegate 创建窗口/内容视图）之前设置主题，
    // 让冷启动窗口的 Logo 与用户当前选择一致。
    setTheme(
      if (Branding.prefersDark(this)) R.style.AppTheme_SplashDark
      else R.style.AppTheme_SplashLight,
    )
    super.onCreate(savedInstanceState)
    handleOpenLyrics(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    handleOpenLyrics(intent)
  }

  private fun handleOpenLyrics(intent: Intent?) {
    if (intent?.getBooleanExtra(PlaybackService.EXTRA_OPEN_LYRICS, false) == true) {
      intent.removeExtra(PlaybackService.EXTRA_OPEN_LYRICS)
      PlaybackBus.emitUiEvent("lyrics")
    }
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "Yuune"

  /**
   * Returns the instance of the [ReactActivityDelegate].
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName)

  override fun onRequestPermissionsResult(
      requestCode: Int,
      permissions: Array<out String>,
      grantResults: IntArray,
  ) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    PermissionBridge.onRequestPermissionsResult(requestCode, grantResults)
  }
}
