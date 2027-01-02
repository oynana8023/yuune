import { useCallback, useEffect, useRef } from 'react';
import { subscribeUiEvent } from '../../native/bridge';
import type { PlaybackStatus, Track } from '../types';
import type { SleepTimerState } from './playerContext';

/** 播放历史与真实收听时长：每 10 秒结算一次，暂停 / 切歌时立即落账。 */
export function useListenTimeTracking(input: {
  currentTrack: Track | null;
  status: PlaybackStatus;
  recordPlay: (track: Track) => number;
  recordListenTime: (playedAt: number, delta: number) => void;
  lastRecordedRef: { current: string | null };
}) {
  const { currentTrack, status, recordPlay, recordListenTime, lastRecordedRef } = input;
  const listenEventRef = useRef<{ trackId: string; playedAt: number } | null>(null);
  const listenTickRef = useRef<number | null>(null);
const flushListenTick = useCallback(() => {
  const event = listenEventRef.current;
  const tick = listenTickRef.current;
  if (!event || tick == null) {
    return;
  }
  const now = Date.now();
  const delta = now - tick;
  listenTickRef.current = now;
  if (delta > 0) {
    recordListenTime(event.playedAt, delta);
  }
}, [recordListenTime]);

// 记录播放历史，并按真实播放时间累计收听时长（每 10 秒落一次，暂停 / 切歌时结算）
useEffect(() => {
  if (!currentTrack || status !== 'playing') {
    if (listenTickRef.current != null) {
      flushListenTick();
    }
    listenTickRef.current = null;
    return;
  }
  if (lastRecordedRef.current !== currentTrack.id) {
    if (listenTickRef.current != null) {
      flushListenTick();
    }
    listenTickRef.current = null;
    const playedAt = recordPlay(currentTrack);
    listenEventRef.current = { trackId: currentTrack.id, playedAt };
    lastRecordedRef.current = currentTrack.id;
  } else if (
    !listenEventRef.current ||
    listenEventRef.current.trackId !== currentTrack.id
  ) {
    const playedAt = recordPlay(currentTrack);
    listenEventRef.current = { trackId: currentTrack.id, playedAt };
  }
  if (listenTickRef.current == null) {
    listenTickRef.current = Date.now();
  }
  const timer = setInterval(flushListenTick, 10000);
  return () => {
    clearInterval(timer);
    flushListenTick();
    listenTickRef.current = null;
  };
}, [currentTrack, status, recordPlay, flushListenTick, lastRecordedRef]);
}

/** 睡眠定时倒计时与原生到点事件的状态清理。 */
export function useSleepTimerCountdown(input: {
  sleepTimer: SleepTimerState | null;
  setSleepTimer: (timer: SleepTimerState | null) => void;
  setSleepRemainingMs: (ms: number) => void;
  statusRef: { current: PlaybackStatus };
  applyStatus: (status: PlaybackStatus) => void;
  showNotice: (message: string) => void;
}) {
  const { sleepTimer, setSleepTimer, setSleepRemainingMs, statusRef, applyStatus, showNotice } = input;
// 睡眠定时：界面倒计时。
// 计时与到点停播都在原生 PlaybackService 里（Handler + AlarmManager），
// 这里只负责把剩余时间画出来，并兜底清理已过期的状态。
useEffect(() => {
  if (!sleepTimer) {
    setSleepRemainingMs(0);
    return;
  }
  const tick = () => {
    const remaining = sleepTimer.endsAt - Date.now();
    if (remaining <= 0) {
      setSleepRemainingMs(0);
      setSleepTimer(null);
      return;
    }
    setSleepRemainingMs(remaining);
  };
  tick();
  const timer = setInterval(tick, 1000);
  return () => clearInterval(timer);
}, [sleepTimer, setSleepRemainingMs, setSleepTimer]);

// 原生定时到点后会发 sleepTimerEnded：把界面状态收干净
useEffect(() => {
  const sub = subscribeUiEvent(event => {
    if (event !== 'sleepTimerEnded') {
      return;
    }
    setSleepTimer(null);
    setSleepRemainingMs(0);
    showNotice('睡眠定时已结束');
    if (
      statusRef.current === 'playing' ||
      statusRef.current === 'buffering'
    ) {
      applyStatus('paused');
    }
  });
  return () => sub.remove();
}, [applyStatus, showNotice, setSleepRemainingMs, setSleepTimer, statusRef]);
}
