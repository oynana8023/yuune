export {};

declare const require: (name: string) => any;
const { readFileSync } = require('fs');
const read = (path: string) => readFileSync(path, 'utf-8') as string;

describe('下载链路与一键匹配界面契约', () => {
  it('原生下载/删除/打开文件夹与 JS 桥接一一对应', () => {
    const native = read('android/app/src/main/java/com/yuune/app/YuuneNativeModule.kt');
    expect(native).toContain('fun downloadAudio(');
    expect(native).toContain('fun deleteDownloadedFile(');
    expect(native).toContain('fun openMusicFolder(');
    expect(native).toContain('Music/Yuune');
    expect(native).toContain('MediaStore.Audio.Media.RELATIVE_PATH');
    const bridge = read('src/native/bridge.ts');
    expect(bridge).toContain('downloadAudioFile(');
    expect(bridge).toContain('deleteDownloadedFile(');
    expect(bridge).toContain('openMusicFolder(');
  });

  it('下载弹窗允许自定义歌名/歌手，音质仅多档时显示', () => {
    const sheet = read('src/features/download/DownloadSheet.tsx');
    expect(sheet).toContain('qualities.length > 1');
    expect(sheet).not.toContain('当前音源仅提供标准音质');
    expect(sheet).not.toContain('格式按音频实际内容标准化');
    expect(sheet).toContain('buildDownloadFileName(');
    expect(sheet).toContain('onChangeText={setTitle}');
    expect(sheet).toContain('onChangeText={setArtist}');
    const menu = read('src/features/track/TrackMenuProvider.tsx');
    expect(menu).toContain("'下载音频'");
    expect(menu).toContain('openDownloadSheet');
    const player = read('src/features/player/PlayerStageThemes.tsx');
    expect(player).toContain('下载当前歌曲');
  });

  it('下载管理可查看记录、打开手机文件夹并二次确认清空', () => {
    const manager = read('src/features/download/DownloadManagerScreen.tsx');
    expect(manager).toContain('打开手机文件夹');
    expect(manager).toContain('openFolder()');
    expect(manager).not.toContain('styles.rowPath');
    expect(manager).toContain('不可恢复');
    const settings = read('src/features/settings/SettingsScreen.tsx');
    expect(settings).toContain('下载管理');
  });

  it('歌单提供一键匹配与已匹配/未匹配分组筛选', () => {
    const playlist = read('src/features/playlist/PlaylistScreen.tsx');
    expect(playlist).toContain('一键匹配');
    expect(playlist).toContain('buildPlaylistSections(list, filter)');
    expect(playlist).toContain("renderFilter('unmatched'");
    expect(playlist).toContain('batchMatchPlaylist(');
    const sections = read('src/features/playlist/sections.ts');
    expect(sections).toContain('已匹配 ·');
    expect(sections).toContain('未匹配 ·');
    const library = read('src/core/library/LibraryProvider.tsx');
    expect(library).toContain('PENDING_SEARCH_FAILED');
    expect(library).toContain('markPendingFailed(track.id)');
  });
});
