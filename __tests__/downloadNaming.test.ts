import {
  buildDownloadFileName,
  cleanDownloadTitle,
  extractArtistFromTitle,
  looksLikeUploaderName,
  normalizeDownloadMetadata,
  sanitizeFileNamePart,
} from '../src/core/download/naming';
import {
  getQualityOptions,
  mimeTypeForFormat,
  normalizeAudioFormat,
} from '../src/core/download/quality';

describe('下载命名规则进化', () => {
  it('清理 B站平台尾巴与画质标签，保留版本词', () => {
    expect(
      cleanDownloadTitle('【4K 60fps】IU - Love wins all (Live)_哔哩哔哩_bilibili'),
    ).toBe('IU - Love wins all (Live)');
    expect(cleanDownloadTitle('[中字] 晴天 (Remix) 【无损】')).toBe('晴天 (Remix)');
  });

  it('识别发布者/UP主名字，不把它写进歌手字段', () => {
    expect(looksLikeUploaderName('未知歌手')).toBe(true);
    expect(looksLikeUploaderName('某某音乐UP主')).toBe(true);
    expect(looksLikeUploaderName('IU')).toBe(false);
    expect(
      extractArtistFromTitle('IU - Love wins all', '搬运工小王', 'yuune.bilibili'),
    ).toEqual({ title: 'Love wins all', artist: 'IU' });
    expect(
      extractArtistFromTitle('晴天', '周杰伦', 'yuune.kuwo'),
    ).toEqual({ title: '晴天', artist: '周杰伦' });
  });

  it('生成标准化文件名并过滤非法字符', () => {
    expect(sanitizeFileNamePart('A/B:C*D?E"F<G>H|I')).toBe('A B C D E F G H I');
    expect(buildDownloadFileName('晴天', '周杰伦', 'mp3')).toBe('周杰伦 - 晴天.mp3');
    expect(buildDownloadFileName('晴天', '某某UP主', 'm4a')).toBe('晴天.m4a');
    expect(
      normalizeDownloadMetadata({
        title: '【1080p】IU - Love wins all (Live)_哔哩哔哩_bilibili',
        artist: '搬运工小王',
        pluginId: 'yuune.bilibili',
      }).fileName,
    ).toBe('IU - Love wins all (Live).mp3');
  });

  it('超长歌名会截断到安全长度', () => {
    const longTitle = '很长'.repeat(60);
    expect(buildDownloadFileName(longTitle, '歌手', 'mp3').length).toBeLessThanOrEqual(110);
  });
});

describe('音质与格式标准化', () => {
  it('未声明音质能力的音源只给标准音质', () => {
    expect(getQualityOptions({ pluginId: 'yuune.bilibili' }).map(o => o.value)).toEqual([
      'standard',
    ]);
    expect(getQualityOptions({ pluginId: 'yuune.kuwo' }).length).toBe(1);
  });

  it('声明多档音质时才展示选择项', () => {
    expect(
      getQualityOptions({
        pluginId: 'custom',
        raw: { qualityOptions: 'standard,high,lossless' },
      }).map(o => o.label),
    ).toEqual(['标准音质', '高品音质', '无损音质']);
  });

  it('按真实 URL 扩展名或 MIME 推断格式，不把 m4a 误标成 mp3', () => {
    expect(normalizeAudioFormat('https://cdn.example/a.m4a?token=1')).toBe('m4a');
    expect(normalizeAudioFormat('https://cdn.example/play', 'audio/flac')).toBe('flac');
    expect(normalizeAudioFormat('https://cdn.example/play', 'audio/mp4')).toBe('m4a');
    expect(normalizeAudioFormat('https://cdn.example/play', '', 'lossless')).toBe('flac');
    expect(normalizeAudioFormat('https://cdn.example/play')).toBe('mp3');
    expect(mimeTypeForFormat('m4a')).toBe('audio/mp4');
  });
});
