import { greetingForHour } from '../src/design/components/BrandWordmark';
import { applyPendingResolution } from '../src/core/import/pendingMatch';
import { resolvePlaylistCover } from '../src/core/library/playlistCover';
import { sanitizePlaylist, sanitizeTrack } from '../src/core/validation';
import type { Playlist, Track } from '../src/core/types';

declare const require: (name: string) => any;
const { readFileSync } = require('fs');
const read = (path: string) => readFileSync(path, 'utf-8') as string;

function makeTrack(partial: Partial<Track> = {}): Track {
  return {
    id: 'pending:abc:0',
    source: 'pending',
    title: '爱错',
    artist: '王力宏',
    album: '',
    duration: 235000,
    uri: '',
    ...partial,
  };
}

describe('发现页品牌字标与时段问候', () => {
  it('24 小时覆盖五个时段且越界输入归一化', () => {
    expect(greetingForHour(5).greeting).toBe('早上好');
    expect(greetingForHour(8).greeting).toBe('早上好');
    expect(greetingForHour(10).greeting).toBe('早上好');
    expect(greetingForHour(11).greeting).toBe('中午好');
    expect(greetingForHour(13).greeting).toBe('中午好');
    expect(greetingForHour(14).greeting).toBe('下午好');
    expect(greetingForHour(17).greeting).toBe('下午好');
    expect(greetingForHour(18).greeting).toBe('晚上好');
    expect(greetingForHour(22).greeting).toBe('晚上好');
    expect(greetingForHour(23).greeting).toBe('夜深了');
    expect(greetingForHour(2).greeting).toBe('夜深了');
    expect(greetingForHour(-1).greeting).toBe('夜深了');
    expect(greetingForHour(25).greeting).toBe('夜深了');
    expect(greetingForHour(29).greeting).toBe('早上好');
    expect(greetingForHour(7).mood).toBeTruthy();
    expect(greetingForHour(20).mood).not.toBe(greetingForHour(7).mood);
  });

  it('字标以 slogan 错落排版与细装饰线取代大号应用名', () => {
    const wordmark = read('src/design/components/BrandWordmark.tsx');
    const music = read('src/features/music/MusicScreen.tsx');
    expect(wordmark).toContain('你喜欢');
    expect(wordmark).toContain('音乐');
    expect(wordmark).toContain('我喜欢');
    expect(wordmark).toContain('～');
    expect(wordmark).toContain('greetingForHour');
    expect(wordmark).toContain('60_000'); // 定时检查跨时段
    expect(wordmark).toContain('<Path'); // 波浪线与心形
    expect(wordmark).not.toContain('>予音<');
    expect(music).toContain('<BrandWordmark />');
    expect(music).not.toContain('>予音<');
    expect(music).not.toMatch(/styles\.brand\b/);
  });
});

describe('封面回退链路：优先使用导入平台原始封面', () => {
  it('匹配回填不抹掉导入封面，且保存永不覆盖的 originCoverUri', () => {
    const pending = makeTrack({
      artworkUri: 'https://p1.music.126.net/orig.jpg',
      originCoverUri: 'https://p1.music.126.net/orig.jpg',
    });
    const resolved = makeTrack({
      id: 'bili:1',
      source: 'plugin',
      uri: 'https://cdn.example/a.m4a',
      artworkUri: undefined,
    });
    const merged = applyPendingResolution(pending, resolved);
    expect(merged.artworkUri).toBe('https://p1.music.126.net/orig.jpg');
    expect(merged.originCoverUri).toBe('https://p1.music.126.net/orig.jpg');
    expect(merged.uri).toBe(resolved.uri);
  });

  it('音源带封面时优先展示音源封面，原始封面仍保留作次级回退', () => {
    const pending = makeTrack({
      artworkUri: 'https://p1.music.126.net/orig.jpg',
      originCoverUri: 'https://p1.music.126.net/orig.jpg',
    });
    const resolved = makeTrack({
      source: 'plugin',
      uri: 'https://cdn.example/a.m4a',
      artworkUri: 'https://cdn.example/better.jpg',
    });
    const merged = applyPendingResolution(pending, resolved);
    expect(merged.artworkUri).toBe('https://cdn.example/better.jpg');
    expect(merged.originCoverUri).toBe('https://p1.music.126.net/orig.jpg');
  });

  it('磁盘恢复保留歌单与曲目封面字段', () => {
    const track = sanitizeTrack({
      id: 'p1',
      source: 'pending',
      title: '青花',
      artworkUri: 'https://cdn.example/c.jpg',
      originCoverUri: 'https://music.163.com/d.jpg',
    });
    expect(track?.artworkUri).toBe('https://cdn.example/c.jpg');
    expect(track?.originCoverUri).toBe('https://music.163.com/d.jpg');

    const playlist = sanitizePlaylist({
      id: 'pl1',
      name: '网络热门精选',
      artworkUri: 'https://p1.music.126.net/playlist.jpg',
      tracks: [track],
    });
    expect(playlist?.artworkUri).toBe('https://p1.music.126.net/playlist.jpg');
  });

  it('歌单封面优先级：歌单自带 > 曲目当前 > 曲目原始，且按引用缓存', () => {
    const withOrig = makeTrack({
      id: 'p1',
      artworkUri: 'https://cdn.example/song.jpg',
      originCoverUri: 'https://music.163.com/orig.jpg',
    });
    const base: Playlist = {
      id: 'pl',
      name: '歌单',
      tracks: [withOrig],
      createdAt: 1,
      updatedAt: 1,
    };
    const fromSong = resolvePlaylistCover(base);
    expect(fromSong.uri).toBe('https://cdn.example/song.jpg');
    expect(fromSong.fallbackUri).toBe('https://music.163.com/orig.jpg');
    expect(resolvePlaylistCover(base)).toBe(fromSong);

    const withPlaylistCover: Playlist = {
      ...base,
      artworkUri: 'https://p1.music.126.net/playlist.jpg',
    };
    expect(resolvePlaylistCover(withPlaylistCover).uri).toBe(
      'https://p1.music.126.net/playlist.jpg',
    );

    const onlyOrig: Playlist = {
      ...base,
      tracks: [makeTrack({ originCoverUri: 'https://music.163.com/orig.jpg' })],
    };
    expect(resolvePlaylistCover(onlyOrig).uri).toBe(
      'https://music.163.com/orig.jpg',
    );
    expect(resolvePlaylistCover(onlyOrig).fallbackUri).toBeUndefined();
  });

  it('导入与展示全链路传递原始封面', () => {
    const linkImport = read('src/features/import/LinkImportScreen.tsx');
    const library = read('src/core/library/LibraryProvider.tsx');
    const cover = read('src/design/components/Cover.tsx');
    const row = read('src/design/components/TrackRow.tsx');
    expect(linkImport).toContain('originCoverUri: song.cover');
    expect(linkImport).toContain('resolved.kind === \'playlist\' ? resolved.cover : undefined');
    expect(library).toContain('createPlaylistWithTracks');
    expect(library).toContain('artworkUri?: string');
    expect(cover).toContain('fallbackUri?: string');
    expect(cover).toContain('FAILED_URI_TTL_MS');
    expect(cover).toContain('React.memo(CoverImpl)');
    expect(row).toContain('fallbackUri={track.originCoverUri}');
    expect(row).toContain('React.memo(TrackRowImpl)');
  });
});

describe('长歌单滚动与全局响应优化', () => {
  it('歌单页不再让匹配进度触发全表重渲染，索引 O(1) 且窗口化渲染', () => {
    const screen = read('src/features/playlist/PlaylistScreen.tsx');
    expect(screen).toContain('const indexById = useMemo');
    expect(screen).toContain('index={indexById.get(item.id) ?? 0}');
    expect(screen).not.toContain('list.findIndex');
    expect(screen).toContain('extraData={`${currentTrack?.id ?? \'\'}|${filter}`}');
    expect(screen).not.toContain('progress?.done ?? 0');
    expect(screen).toContain('initialNumToRender={10}');
    expect(screen).toContain('maxToRenderPerBatch={10}');
    expect(screen).toContain('windowSize={7}');
    expect(screen).toContain('updateCellsBatchingPeriod={50}');
    expect(screen).toContain('removeClippedSubviews');
    expect(screen).toContain('const getRowHandlers = useCallback');
    expect(screen).toContain('renderItem={renderItem}');
    expect(screen).toContain('useMemo(() => summarizeMatch(list), [list])');
  });

  it('背景层与歌单状态更新避免无谓重算', () => {
    const backdrop = read('src/design/components/AmbientBackdrop.tsx');
    const library = read('src/core/library/LibraryProvider.tsx');
    const otherLists = [
      'src/features/library/LibraryScreen.tsx',
      'src/features/library/CollectionScreen.tsx',
      'src/features/search/SearchScreen.tsx',
    ];
    expect(backdrop).toContain('React.memo(AmbientBackdropImpl)');
    expect(library).toContain('has(playlist.tracks)');
    expect(library).toContain('? { ...playlist, tracks: playlist.tracks.map(merge) }');
    for (const path of otherLists) {
      const source = read(path);
      expect(source).toContain('windowSize={7}');
      expect(source).toContain('removeClippedSubviews');
    }
  });
});
