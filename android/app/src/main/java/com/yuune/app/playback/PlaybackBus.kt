package com.yuune.app.playback

import java.util.concurrent.CopyOnWriteArrayList

/** 进程内播放状态总线：播放服务发布状态，JS 桥接模块转发给 React Native。 */
object PlaybackBus {
    data class State(
        val status: String = "idle",
        val index: Int = -1,
        val position: Long = 0L,
        val duration: Long = 0L,
        val playing: Boolean = false,
        val buffering: Boolean = false,
        /** 当前播放项的业务 id（App 队列里的 track.id），用于 JS 侧对齐原生队列下标。 */
        val mediaId: String? = null,
        /** 播放出错时的可读原因（错误码 / HTTP 状态 / 异常摘要），供界面提示与日志定位。 */
        val error: String? = null,
        /**
         * 出错曲目的 mediaId（即真正播放失败的那一项）。
         *
         * 防止「上一首的迟到错误」被 JS 误算到刚点的新曲目头上：
         * JS 只有在 errorMediaId 与当前曲目一致时才执行跳过 / 换源。
         */
        val errorMediaId: String? = null,
    )

    @Volatile
    var lastState: State = State()
        private set

    private val listeners = CopyOnWriteArrayList<(State) -> Unit>()
    private val uiListeners = CopyOnWriteArrayList<(String) -> Unit>()

    fun addListener(listener: (State) -> Unit) {
        listeners.add(listener)
    }

    fun removeListener(listener: (State) -> Unit) {
        listeners.remove(listener)
    }

    fun addUiListener(listener: (String) -> Unit) {
        uiListeners.add(listener)
    }

    fun removeUiListener(listener: (String) -> Unit) {
        uiListeners.remove(listener)
    }

    /** 通知栏自定义按钮（喜欢 / 歌词）发给 RN 的 UI 事件。 */
    fun emitUiEvent(event: String) {
        for (listener in uiListeners) {
            listener(event)
        }
    }

    fun publish(state: State) {
        lastState = state
        for (listener in listeners) {
            listener(state)
        }
    }
}
