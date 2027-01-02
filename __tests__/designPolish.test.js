const { readFileSync } = require('fs');
const { join } = require('path');

const root = join(__dirname, '..');
const read = rel => readFileSync(join(root, rel), 'utf8');

describe('设计系统统一：返回按钮', () => {
  it('三处页面头部共用同一个 BackButton，不再各写一套尺寸与样式', () => {
    const pageHeader = read('src/design/components/PageHeader.tsx');
    const search = read('src/features/search/SearchScreen.tsx');
    const collection = read('src/features/search/SourceCollectionScreen.tsx');

    [pageHeader, search, collection].forEach(source => {
      expect(source).toContain('<BackButton');
    });
    // 旧的三套手写返回按钮样式已移除
    expect(pageHeader).not.toContain('styles.back');
    expect(search).not.toContain('searchBack');
    expect(collection).not.toContain('styles.backButton');
  });

  it('返回按钮走统一尺寸并带轻触感反馈', () => {
    const backButton = read('src/design/components/BackButton.tsx');
    expect(backButton).toContain('haptic(');
    expect(backButton).toContain('size = compact ? 36 : 40');
  });
});

describe('设计系统统一：触感反馈', () => {
  it('原生层用系统 HapticFeedback 实现，不需要额外权限', () => {
    const module = read(
      'android/app/src/main/java/com/yuune/app/YuuneNativeModule.kt',
    );
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    expect(module).toContain('fun haptic(');
    expect(module).toContain('performHapticFeedback');
    expect(module).toContain('HapticFeedbackConstants');
    expect(manifest).not.toContain('android.permission.VIBRATE');
  });

  it('桥接层暴露 nativeHaptic，JS 侧统一经 haptics 调用', () => {
    const bridge = read('src/native/bridge.ts');
    const haptics = read('src/design/haptics.ts');
    expect(bridge).toContain('nativeHaptic');
    expect(haptics).toContain('nativeHaptic');
    expect(haptics).toContain("NODE_ENV === 'test'");
  });

  it('关键交互（返回、切页、播放控制、设置项）都接入触感', () => {
    expect(read('src/features/navigation/LiquidDock.tsx')).toContain(
      "haptic('tick')",
    );
    expect(read('src/features/player/PlayerScreen.tsx')).toContain(
      "haptic('medium')",
    );
    expect(read('src/features/settings/SettingsScreen.tsx')).toContain(
      "haptic('light')",
    );
  });
});

describe('背景主题打磨', () => {
  it('主题切换交叉淡入淡出，动画不被二次渲染打断（点一次立即生效）', () => {
    const backdrop = read('src/design/components/AmbientBackdrop.tsx');
    // 用 shownRef 记录当前展示主题，动画 effect 不再依赖 shown，
    // 否则 cleanup 会把淡入动画 stop 在 0，导致「点第二次才生效」
    expect(backdrop).toContain('shownRef.current');
    expect(backdrop).toContain('setPrevious(from)');
    expect(backdrop).toContain('Animated.timing(fade');
    expect(backdrop).toContain('previous ? fade : 1');
    // 回归锁定：切换动画 effect 的依赖里不允许出现 shown
    const effect = backdrop.split('useEffect(').find(part =>
      part.includes('Animated.timing(fade'),
    );
    expect(effect).toBeTruthy();
    expect(effect).not.toMatch(/\[theme, shown/);
    expect(effect).not.toMatch(/, shown, /);
  });

  it('场景之上叠一层氛围光晕，让静态背景有呼吸感', () => {
    const backdrop = read('src/design/components/AmbientBackdrop.tsx');
    expect(backdrop).toContain('function AmbientGlow');
    expect(backdrop).toContain('RadialGradient');
    expect(backdrop).toContain('<AmbientGlow');
  });

  it('粒子共享统一风向偏置，本体之外不套圆形色块', () => {
    const particles = read('src/design/backdrop/BackdropParticles.tsx');
    expect(particles).toContain('const WIND_BIAS');
    // 雪 / 枫叶 / 花瓣三处都用同一偏置，而不是左右对称摆动
    expect(
      particles.match(/\[-item\.sway \* WIND_BIAS, item\.sway\]/g) || [],
    ).toHaveLength(3);
    // 近景粒子只画本体，不再套一层圆形色块容器
    expect(particles).not.toContain('styles.halo');
  });
});

describe('设置页信息架构', () => {
  it('分组可折叠并带当前配置摘要，默认全部收起由用户自行点开', () => {
    const settings = read('src/features/settings/SettingsScreen.tsx');
    const group = read('src/features/settings/SettingsGroup.tsx');
    expect(settings).toContain('useState<string | null>(null)');
    expect(settings).not.toContain("useState<string | null>('appearance')");
    expect(settings).toContain('toggleGroup');
    expect(group).toContain('accessibilityState={{ expanded }}');
    expect(group).toContain('summary');
  });

  it('舞台与横屏布局改为可视化缩略选择，不再用「舞台 1/2/3/4」代号', () => {
    const settings = read('src/features/settings/SettingsScreen.tsx');
    expect(settings).not.toContain('舞台 1');
    expect(settings).toContain('StageThumb');
    expect(settings).toContain('LandscapeThumb');
    expect(settings).toContain('清透');
    expect(settings).toContain('圆盘');
  });

  it('背景主题选项带主题色点，与底栏取色同源', () => {
    const settings = read('src/features/settings/SettingsScreen.tsx');
    expect(settings).toContain('dockTint(value, mode).primary');
  });
});

describe('播放页四套舞台美术统一', () => {
  // v0.90.0 拆分：共享顶栏/播控/空歌词在 StageChrome，四套舞台编排仍在 PlayerStageThemes；
  // v0.94.0 样式外置到 stageThemeStyles，契约检查覆盖编排与样式两个文件
  const chrome = read('src/features/player/StageChrome.tsx');
  const stages =
    read('src/features/player/PlayerStageThemes.tsx') +
    read('src/features/player/stageThemeStyles.ts');

  it('四套舞台顶栏都使用圆形按钮，浅色舞台给淡描边而非裸图标', () => {
    // StageTopBar 自身提供 circle 分支，四套舞台都必须传入 circle
    expect(chrome).toContain('styles.stageCircleButton');
    expect(stages.match(/<StageTopBar/g) || []).toHaveLength(4);
    expect(stages.match(/circleBg=/g) || []).toHaveLength(4);
    expect(stages.match(/circleBorder=/g) || []).toHaveLength(4);
  });

  it('四套舞台播控两侧（收藏 / 更多）都套同一种圆形底', () => {
    expect(stages.match(/sideCircle=\{\{/g) || []).toHaveLength(4);
  });

  it('头部封面缩略图共用同一尺寸与描边组件', () => {
    expect(chrome).toContain('export function CoverThumb');
    expect(chrome).toContain('size={56}');
    expect(stages.match(/<CoverThumb/g) || []).toHaveLength(2);
  });

  it('歌名统一 800 字重、歌手统一 12.5 号与 500 字重', () => {
    const titleWeights = stages.match(/fontWeight: '800'/g) || [];
    const artistSizes = stages.match(/fontSize: 12\.5/g) || [];
    expect(titleWeights.length).toBeGreaterThanOrEqual(4);
    expect(artistSizes.length).toBeGreaterThanOrEqual(4);
  });

  it('舞台顶栏与收藏 / 更多按钮也带轻触感反馈', () => {
    expect(chrome).toContain("haptic('light')");
  });
});

describe('空态 / 加载 / 错误三态统一', () => {
  it('统一的 LoadingState / ErrorState 入口存在，错误态带 danger 色调与重试', () => {
    const stateView = read('src/design/components/StateView.tsx');
    expect(stateView).toContain('export function LoadingState');
    expect(stateView).toContain('export function ErrorState');
    expect(stateView).toContain('tone="danger"');
    expect(stateView).toContain("actionLabel = '重试'");
    // 图标库补齐 alert，错误态不再是裸文字
    expect(read('src/design/components/Icon.tsx')).toContain("| 'alert'");
    expect(read('src/design/components/EmptyState.tsx')).toContain(
      "tone?: 'accent' | 'danger'",
    );
  });

  it('各页面统一使用三态组件，不再各写一套转圈 + 小字', () => {
    const library = read('src/features/library/LibraryScreen.tsx');
    const collection = read('src/features/search/SourceCollectionScreen.tsx');
    const search = read('src/features/search/SearchScreen.tsx');
    const music = read('src/features/music/MusicScreen.tsx');
    expect(library).toContain('<LoadingState');
    expect(collection).toContain('<LoadingState');
    expect(collection).toContain('<ErrorState');
    expect(search).toContain('<LoadingState');
    expect(music).toContain('<LoadingState');
    // 库页 / 音乐页的原生转圈已移除
    expect(library).not.toContain('ActivityIndicator');
    expect(music).not.toContain('ActivityIndicator');
    expect(collection).not.toContain('ActivityIndicator');
  });

  it('空态文案统一为「还没有」口径，不再混用「暂无」', () => {
    const files = [
      'src/features/library/LibraryScreen.tsx',
      'src/features/player/StageChrome.tsx',
      'src/features/player/StageLyrics.tsx',
      'src/features/player/StageVisuals.tsx',
      'src/features/player/PlayerStageThemes.tsx',
      'src/features/me/CrashLogModal.tsx',
    ];
    files.forEach(file => {
      expect(read(file)).not.toContain('暂无');
    });
  });
});

describe('危险操作二次确认', () => {
  it('删除歌单与卸载插件都先经过带「不可恢复」提示的确认弹层', () => {
    const playlist = read('src/features/playlist/PlaylistScreen.tsx');
    const plugins = read('src/features/plugins/PluginsScreen.tsx');
    expect(playlist).toContain('deleteVisible');
    expect(playlist).toContain("label: '确认删除（不可恢复）'");
    expect(plugins).toContain('removeTarget');
    expect(plugins).toContain("label: '确认卸载（不可恢复）'");
    [playlist, plugins].forEach(source => {
      expect(source).not.toContain('hint:');
    });
  });
});

describe('背景落点反馈与薄雾', () => {
  it('雪 / 枫叶 / 花瓣落地前淡出，不再在屏幕底边凭空消失', () => {
    const particles = read('src/design/backdrop/BackdropParticles.tsx');
    expect(particles).toContain('function fallOpacity');
    expect(particles).toContain('inputRange: [0, 0.05, 0.88, 1]');
    // 定义 1 处 + 雪（远/近）、枫叶、花瓣 4 处调用
    expect(particles.match(/fallOpacity\(fall,/g) || []).toHaveLength(4);
  });

  it('每个背景主题都叠一层贴地薄雾，随深浅色换色并缓慢呼吸', () => {
    const backdrop = read('src/design/components/AmbientBackdrop.tsx');
    expect(backdrop).toContain('function SceneMist');
    expect(backdrop).toContain('MIST_TINTS');
    expect(backdrop).toContain('<SceneMist theme={theme}');
    ['snow', 'sakura', 'maple', 'rain', 'firefly', 'meteor'].forEach(theme => {
      expect(backdrop).toContain(`${theme}: {`);
    });
  });
});

describe('AI 定制背景插画', () => {
  const { existsSync } = require('fs');

  it('六套主题 × 深浅色共 12 张静态插画全部随包提供', () => {
    const themes = [
      'snow',
      'sakura',
      'maple',
      'rain',
      'firefly',
      'meteor',
    ];
    for (const theme of themes) {
      for (const mode of ['light', 'dark']) {
        expect(existsSync(join(root, `src/assets/backdrop/${theme}_${mode}.webp`))).toBe(
          true,
        );
      }
    }
    const art = read('src/design/backdrop/BackdropArt.ts');
    expect(art).toContain('export const BACKDROP_ART');
    // 竖版 12 张 + 横版 12 张（横版以竖版为基准图生图重绘）
    expect(art.match(/require\('\.\.\/\.\.\/assets\/backdrop\//g) || []).toHaveLength(24);
  });

  it('主路径直接绘制插画，矢量场景只作为解码失败兜底', () => {
    const backdrop = read('src/design/components/AmbientBackdrop.tsx');
    expect(backdrop).toContain('BACKDROP_ART[theme as ArtTheme]');
    // 原比例完整展示，不再裁切放大
    expect(backdrop).toContain('resizeMode="contain"');
    expect(backdrop).toContain('BACKDROP_ART_RATIO');
    expect(backdrop).toContain('onError={() => setArtFailed(true)}');
    // 光晕与薄雾已调轻，不再压过插画本身
    expect(backdrop).toContain('const glowOpacity = dark ? 0.14 : 0.08;');
  });

  it('粒子美术克制：柔焦雪晶、柔光萤火、淡化的叶脉与星芒', () => {
    const art = read('src/design/backdrop/ParticleArt.tsx');
    expect(art).toContain('柔焦六枝雪晶');
    expect(art).not.toContain('M-3.4 -4.4 L-2 -5.9');
    expect(art).toContain('stopOpacity="0.6"');
    expect(art).not.toContain('<Ellipse');
  });
});

describe('粒子动效精致化', () => {
  const particles = read('src/design/backdrop/BackdropParticles.tsx');

  it('花瓣与枫叶是翻滚摇摆（摆动旋转 + 翻面），不再匀速 360° 自转', () => {
    expect(particles.match(/0deg', '360deg'/g) || []).toHaveLength(0);
    expect(particles.match(/outputRange: \[0\.4[0-9]?, 1\],/g) || []).toHaveLength(2);
    expect(particles).toContain("outputRange: ['-26deg', '38deg']");
    expect(particles).toContain("outputRange: ['-38deg', '52deg']");
  });

  it('流星是偶发划落：长周期、只在周期前段可见，不再流星雨', () => {
    expect(particles).toContain('const visible = 0.18;');
    expect(particles).not.toContain('duration: rand(950, 1500)');
  });

  it('已删除旧矢量场景遗留的烟囱烟雾，不再凭空冒烟', () => {
    expect(particles).not.toContain('SmokePuff');
  });

  it('萤火虫是忽明忽暗的眨眼，不做满亮呼吸', () => {
    expect(particles).toContain('outputRange: [0.1, 0.9]');
  });
});
