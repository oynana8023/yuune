package com.yuune.app

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          add(YuunePackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    // 崩溃捕获必须早于 React Native 初始化，
    // 否则 RN 初始化阶段的崩溃就抓不到了。
    CrashReporter.install(this)
    loadReactNative(this)
  }
}
