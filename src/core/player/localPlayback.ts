/**
 * 本地播放失败相关的纯逻辑：错误归属校验、真实格式解析、下一首候选挑选。
 *
 * 抽成纯函数便于单测，也避免在 PlayerProvider 里堆叠更多难以验证的分支。
 */

/** 单轮自动跳过最多尝试的本地曲目数量，防止整库坏文件时无限切歌 / 提示刷屏。 */
export const MAX_LOCAL_AUTO_SKIP = 6;

const FORMAT_LABELS: Record<string, string> = {
  FLAC: 'FLAC 无损',
  FLAC_ID3: 'FLAC 无损',
  MP3: 'MP3',
  MP3_ID3: 'MP3',
  OGG: 'OGG / Opus',
  OGG_ID3: 'OGG / Opus',
  WAV: 'WAV',
  MP4: 'M4A / MP4',
  APE: 'APE 无损',
  WMA: 'WMA',
  WAVPACK: 'WavPack 无损',
  TTA: 'TTA 无损',
  DSF: 'DSF / DSD',
  AIFF: 'AIFF',
  AMR: 'AMR',
  AAC: 'AAC',
};

/** 从原生错误描述里提取 `format=XXX` 标记（y 由 detectLocalFormat 写入）。 */
export function parseLocalFormatTag(reason: string): string | null {
  if (!reason) {
    return null;
  }
  const matched = /\bformat=([A-Za-z0-9_]+)/.exec(reason);
  return matched ? matched[1] : null;
}

/** 把原生格式代号翻译成用户能看懂的格式名。 */
export function localFormatLabel(format: string | null): string | null {
  if (!format) {
    return null;
  }
  if (format.startsWith('UNKNOWN')) {
    return '非标准音频封装';
  }
  return FORMAT_LABELS[format] ?? format;
}

/**
 * 判断一条原生错误事件是否「已经过期 / 不属于当前曲目」。
 *
 * 切歌瞬间旧曲目的 onPlayerError 可能晚于新请求到达，此时事件里的 mediaId
 * 仍是上一首；若直接按当前曲目处理，会把能播的新歌误判为格式不支持并跳过。
 */
export function isStalePlaybackError(
  event: { mediaId?: string | null; errorMediaId?: string | null },
  currentTrackId: string | undefined,
): boolean {
  if (!currentTrackId) {
    return true;
  }
  if (event.errorMediaId && event.errorMediaId !== currentTrackId) {
    return true;
  }
  if (event.mediaId && event.mediaId !== currentTrackId) {
    return true;
  }
  return false;
}

/**
 * 为本地播放失败挑选下一首候选：
 * - 跳过已失败过的曲目，避免在几个坏文件之间来回循环；
 * - 随机模式从所有未失败曲目中随机挑；
 * - 顺序模式优先当前之后的曲末，列表循环才回头找前面的；
 * - 没有候选时返回 -1。
 */
export function pickNextLocalCandidate(
  tracks: { id: string }[],
  currentIndex: number,
  failedIds: Set<string>,
  shuffle: boolean,
  repeatMode: string,
  random: () => number = Math.random,
): number {
  const length = tracks.length;
  if (length <= 1) {
    return -1;
  }
  const usable = (index: number) =>
    index >= 0 &&
    index < length &&
    index !== currentIndex &&
    !failedIds.has(tracks[index].id);
  if (shuffle) {
    const candidates: number[] = [];
    for (let i = 0; i < length; i++) {
      if (usable(i)) {
        candidates.push(i);
      }
    }
    if (candidates.length === 0) {
      return -1;
    }
    const pick = Math.floor(random() * candidates.length);
    return candidates[Math.min(Math.max(pick, 0), candidates.length - 1)];
  }
  for (let i = currentIndex + 1; i < length; i++) {
    if (usable(i)) {
      return i;
    }
  }
  if (repeatMode === 'all') {
    for (let i = 0; i < currentIndex; i++) {
      if (usable(i)) {
        return i;
      }
    }
  }
  return -1;
}
