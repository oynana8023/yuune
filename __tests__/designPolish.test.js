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
  it('主题切换交叉淡入淡出，不再硬切', () => {
    const backdrop = read('src/design/components/AmbientBackdrop.tsx');
    expect(backdrop).toContain('setPrevious(shown)');
    expect(backdrop).toContain('Animated.timing(fade');
    expect(backdrop).toContain('previous ? fade : 1');
  });

  it('场景之上叠一层氛围光晕，让静态背景有呼吸感', () => {
    const backdrop = read('src/design/components/AmbientBackdrop.tsx');
    expect(backdrop).toContain('function AmbientGlow');
    expect(backdrop).toContain('RadialGradient');
    expect(backdrop).toContain('<AmbientGlow');
  });

  it('粒子共享统一风向偏置，近景带柔光景深', () => {
    const particles = read('src/design/backdrop/BackdropParticles.tsx');
    expect(particles).toContain('const WIND_BIAS');
    // 雪 / 枫叶 / 花瓣三处都用同一偏置，而不是左右对称摆动
    expect(
      particles.match(/\[-item\.sway \* WIND_BIAS, item\.sway\]/g) || [],
    ).toHaveLength(3);
    expect(particles).toContain('styles.halo');
  });
});

describe('设置页信息架构', () => {
  it('分组可折叠并带当前配置摘要，默认只展开最常用的「外观」组', () => {
    const settings = read('src/features/settings/SettingsScreen.tsx');
    const group = read('src/features/settings/SettingsGroup.tsx');
    expect(settings).toContain("useState<string | null>('appearance')");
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
  const stages = read('src/features/player/PlayerStageThemes.tsx');

  it('四套舞台顶栏都使用圆形按钮，浅色舞台给淡描边而非裸图标', () => {
    // StageTopBar 自身提供 circle 分支，四套舞台都必须传入 circle
    expect(stages).toContain('styles.stageCircleButton');
    expect(stages.match(/<StageTopBar/g) || []).toHaveLength(4);
    expect(stages.match(/circleBg=/g) || []).toHaveLength(4);
    expect(stages.match(/circleBorder=/g) || []).toHaveLength(4);
  });

  it('四套舞台播控两侧（收藏 / 更多）都套同一种圆形底', () => {
    expect(stages.match(/sideCircle=\{\{/g) || []).toHaveLength(4);
  });

  it('头部封面缩略图共用同一尺寸与描边组件', () => {
    expect(stages).toContain('function CoverThumb');
    expect(stages).toContain('size={56}');
    expect(stages.match(/<CoverThumb/g) || []).toHaveLength(2);
  });

  it('歌名统一 800 字重、歌手统一 12.5 号与 500 字重', () => {
    const titleWeights = stages.match(/fontWeight: '800'/g) || [];
    const artistSizes = stages.match(/fontSize: 12\.5/g) || [];
    expect(titleWeights.length).toBeGreaterThanOrEqual(4);
    expect(artistSizes.length).toBeGreaterThanOrEqual(4);
  });

  it('舞台顶栏与收藏 / 更多按钮也带轻触感反馈', () => {
    expect(stages).toContain("haptic('light')");
  });
});
