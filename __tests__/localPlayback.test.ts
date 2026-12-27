import {
  MAX_LOCAL_AUTO_SKIP,
  isStalePlaybackError,
  localFormatLabel,
  parseLocalFormatTag,
  pickNextLocalCandidate,
} from '../src/core/player/localPlayback';

const tracks = [
  { id: 'a' },
  { id: 'b' },
  { id: 'c' },
  { id: 'd' },
];

describe('本地音频错误格式解析', () => {
  it('从原生错误里提取 format 标记并翻译成中文', () => {
    const reason =
      'ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED · UnrecognizedInputFormatException · format=APE';
    const tag = parseLocalFormatTag(reason);
    expect(tag).toBe('APE');
    expect(localFormatLabel(tag)).toBe('APE 无损');
    expect(localFormatLabel('MP3_ID3')).toBe('MP3');
    expect(localFormatLabel('FLAC_ID3')).toBe('FLAC 无损');
  });

  it('文件头不属于常见音频格式时给出非标准封装提示', () => {
    expect(parseLocalFormatTag('ERROR · format=UNKNOWN_4E45544D')).toBe(
      'UNKNOWN_4E45544D',
    );
    expect(localFormatLabel('UNKNOWN_4E45544D')).toBe('非标准音频封装');
    expect(parseLocalFormatTag('没有格式标记')).toBeNull();
    expect(localFormatLabel(null)).toBeNull();
  });
});

describe('原生错误归属校验（防止旧错误串到新曲目）', () => {
  it('errorMediaId 与当前曲目不一致时判定为过期错误', () => {
    expect(
      isStalePlaybackError(
        { mediaId: 'local:1', errorMediaId: 'local:1' },
        'local:2',
      ),
    ).toBe(true);
    expect(
      isStalePlaybackError({ mediaId: 'local:1' }, 'local:2'),
    ).toBe(true);
    expect(
      isStalePlaybackError({ errorMediaId: 'local:1' }, 'local:2'),
    ).toBe(true);
  });

  it('错误确实属于当前曲目时正常处理', () => {
    expect(
      isStalePlaybackError(
        { mediaId: 'local:2', errorMediaId: 'local:2' },
        'local:2',
      ),
    ).toBe(false);
    // 旧原生版本没有 errorMediaId 字段，但 mediaId 匹配时仍按当前曲目处理
    expect(isStalePlaybackError({ mediaId: 'local:2' }, 'local:2')).toBe(false);
    expect(isStalePlaybackError({}, 'local:2')).toBe(false);
  });

  it('当前没有曲目时一律视为过期事件', () => {
    expect(isStalePlaybackError({ mediaId: 'local:1' }, undefined)).toBe(true);
  });
});

describe('本地失败跳过的候选挑选', () => {
  it('顺序播放优先往后找未失败曲目', () => {
    expect(
      pickNextLocalCandidate(tracks, 1, new Set(['a']), false, 'off'),
    ).toBe(2);
    // 已在失败集合里的下一首会被跳过
    expect(
      pickNextLocalCandidate(tracks, 0, new Set(['b']), false, 'off'),
    ).toBe(2);
  });

  it('顺序模式播到末尾时，列表循环才回头找', () => {
    expect(
      pickNextLocalCandidate(tracks, 3, new Set(), false, 'off'),
    ).toBe(-1);
    expect(
      pickNextLocalCandidate(tracks, 3, new Set(), false, 'all'),
    ).toBe(0);
    expect(
      pickNextLocalCandidate(tracks, 3, new Set(['a', 'b']), false, 'all'),
    ).toBe(2);
  });

  it('随机模式从所有未失败曲目中选择，不会选回当前曲目或坏文件', () => {
    const failed = new Set(['b', 'd']);
    const picked = pickNextLocalCandidate(
      tracks,
      0,
      failed,
      true,
      'off',
      () => 0.99,
    );
    expect(picked).toBe(2);
  });

  it('所有曲目都失败、或队列只有一首时返回 -1，避免无限循环', () => {
    expect(
      pickNextLocalCandidate(
        tracks,
        0,
        new Set(['a', 'b', 'c', 'd']),
        false,
        'all',
      ),
    ).toBe(-1);
    expect(
      pickNextLocalCandidate(tracks, 0, new Set(['a', 'b', 'c', 'd']), true, 'all'),
    ).toBe(-1);
    expect(
      pickNextLocalCandidate([{ id: 'a' }], 0, new Set(), true, 'all'),
    ).toBe(-1);
  });

  it('自动跳过有次数上限，防止整库坏文件长时间连续切歌', () => {
    expect(MAX_LOCAL_AUTO_SKIP).toBeGreaterThan(0);
    expect(MAX_LOCAL_AUTO_SKIP).toBeLessThanOrEqual(10);
  });
});
