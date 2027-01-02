import { readFileSync } from 'fs';
import { buildLandscapePalette } from '../src/features/player/landscapePalette';
import { usePlayer, usePlayerProgress } from '../src/core/player/PlayerProvider';

const read = (path: string) => readFileSync(path, 'utf-8');
const lines = (path: string) => read(path).split('\n').length;

describe('v0.94 大文件结构净化（零功能变化）', () => {
  it('三个巨型播放器文件均已降到目标规模以下', () => {
    expect(lines('src/core/player/PlayerProvider.tsx')).toBeLessThan(1400);
    expect(lines('src/features/player/PlayerLandscape.tsx')).toBeLessThan(1050);
    expect(lines('src/features/player/PlayerStageThemes.tsx')).toBeLessThan(950);
  });

  it('拆分出的纯模块各自可独立加载且职责单一', () => {
    const modules = [
      'src/core/player/playerContext.ts',
      'src/core/player/playerUtils.ts',
      'src/core/player/playerSideEffects.ts',
      'src/features/player/landscapePalette.ts',
      'src/features/player/landscapeStyles.ts',
      'src/features/player/stageThemeStyles.ts',
    ];
    for (const file of modules) {
      expect(read(file).length).toBeGreaterThan(100);
    }
    expect(read('src/core/player/playerSideEffects.ts')).toContain('export function useListenTimeTracking');
    expect(read('src/core/player/playerSideEffects.ts')).toContain('export function useSleepTimerCountdown');
  });

  it('对外 hooks 导出面保持不变，调用方无需改动', () => {
    expect(typeof usePlayer).toBe('function');
    expect(typeof usePlayerProgress).toBe('function');
    expect(read('src/core/player/PlayerProvider.tsx')).toContain(
      "export { usePlayer, usePlayerProgress } from './playerContext';",
    );
  });

  it('横屏四套色板纯函数仍输出完整且合法的色值', () => {
    for (const variant of [
      { isMint: true, isGlass: false, isDisc: false },
      { isMint: false, isGlass: true, isDisc: false },
      { isMint: false, isGlass: false, isDisc: true },
      { isMint: false, isGlass: false, isDisc: false },
    ]) {
      const { panelBase, panelDeep, palette, panelPalette } =
        buildLandscapePalette({ coverColor: '#3E9B94', ...variant });
      expect(/^#[0-9A-Fa-f]{6}$/.test(panelBase)).toBe(true);
      expect(/^#[0-9A-Fa-f]{6}$/.test(panelDeep)).toBe(true);
      expect(palette.rootBg).toBeTruthy();
      expect(palette.title).toBeTruthy();
      expect(palette.activeTint).toBeTruthy();
      expect(panelPalette.accent).toBe(palette.activeTint);
      expect(panelPalette.surface).toBe(palette.drawerBg);
    }
    const fallback = buildLandscapePalette({
      coverColor: 'not-a-color',
      isMint: false,
      isGlass: false,
      isDisc: false,
    });
    expect(fallback.panelBase).toBeTruthy();
  });

  it('舞台样式规格仍在（800 字重 / 12.5 号歌手）', () => {
    const styles = read('src/features/player/stageThemeStyles.ts');
    expect((styles.match(/fontWeight: '800'/g) || []).length).toBeGreaterThanOrEqual(4);
    expect((styles.match(/fontSize: 12\.5/g) || []).length).toBeGreaterThanOrEqual(4);
  });
});
