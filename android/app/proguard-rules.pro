# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Add any project specific keep options here:

# v0.90.0：开启 R8 混淆（见 build.gradle enableProguardInReleaseBuilds）。
# RN 模板自带默认 keep 规则；以下为自研模块与依赖的补充规则。

# 原生模块通过反射按方法名注册 @ReactMethod，混淆会切断 JS↔原生桥接
-keep class com.yuune.app.** { *; }

# react-native-svg 的 ViewManager 依赖反射创建 Shadow / Manager
-keep class com.horcrux.svg.** { *; }

# Media3 通知与 MediaSession 依赖 AIDL / Parcelable 字段名
-keep class androidx.media3.** { *; }
-dontwarn androidx.media3.**
