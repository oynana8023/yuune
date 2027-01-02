import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Cover } from '../../design/components/Cover';
import { Icon } from '../../design/components/Icon';
import { getDominantColor } from '../../native/bridge';
import type { LyricLine } from '../../core/types';
import {
  ArtistLink,
  LandscapeInfoPanel,
  countUpcoming,
} from './LandscapePanels';
import type { PlayerLayoutProps } from './playerTypes';
import {
  computeImmersiveLyrics,
  type ImmersiveLyricMetrics,
} from './lyricLayout';
import {
  AlphaFade,
  EditorialLyrics,
  GlassLyrics,
  GlowOrb,
  KineticLyrics,
  LyricsPlaceholder,
  MintLyrics,
  NeonWave,
  RotatingDisc,
  SpectrumBars,
  StageFooter,
  VerticalGradient,
} from './PlayerStageThemes';
import { resolveLyricTone, type LyricTone } from './lyricTone';
import { styles } from './landscapeStyles';
import {
  L_MINT_TEAL,
  L_MINT_PALE,
  L_DISC_ACTIVE,
  L_DISC_ROSE,
  GOLDEN,
  GOLDEN_MINOR,
  buildLandscapePalette,
} from './landscapePalette';

/**
 * 横屏播放页：与竖屏完全独立的布局系统。
 * 四套横屏布局由设置页选择（双栏 / 双栏+抽屉 / 三栏 / 沉浸歌词），
 * 四个舞台只负责材质与配色，共用同一骨架：
 * - 手机横屏（compact）默认双栏，左 38.2% 封面与播控，右 61.8% 歌词；
 * - 宽屏（≥1080dp）三栏按 38.2 / 38.2 / 23.6 分给封面、歌词、详情与待播；
 * - 沉浸歌词把歌词铺满全宽，封面缩为左上角小图，适合横放与车载。
 */
export function PlayerLandscape(props: PlayerLayoutProps) {
  const { width, height } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading, lyricsFocus, queue } =
    props;
  const currentIndex = props.currentIndex;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const titleScale = props.titleScale ?? 1;

  const isMint = props.layout === 'minimal';
  const isGlass = props.layout === 'theater';
  const isDisc = props.layout === 'disc';
  const isEditorial = !isMint && !isGlass && !isDisc;

  // 以屏幕高度区分手机横屏与平板横屏：手机横屏高度通常 < 520dp
  const compact = height < 520;
  const wide = !compact && width >= 1080;

  const requested = props.landscapeLayout;
  const immersive = lyricsFocus || requested === 'immersive';
  // 三栏在手机横屏同样常驻右栏（紧凑间距），抽屉只由「抽屉」布局启用
  const threePane = !immersive && requested === 'threepane';
  const drawerMode = !immersive && requested === 'drawer';
  // 圆盘是完整圆形，底部渐变会切掉文字，圆盘舞台始终把歌名放在封面下方
  const titleOnCover = props.landscapeTitleOnCover && !isDisc;

  const pad = wide ? 32 : compact ? (threePane ? 12 : 16) : 24;
  const gap = wide ? 28 : compact ? (threePane ? 10 : 18) : 24;
  const bottomPad = props.insetBottom + (compact ? 8 : 14);
  const topBarHeight = props.insetTop + (compact ? 40 : 56);
  const bodyHeight = Math.max(150, height - topBarHeight - bottomPad);
  // 横屏刘海 / 侧边系统导航栏占用左右安全区，正文还需要叠一层基础留白
  const padLeft = pad + props.insetLeft;
  const padRight = pad + props.insetRight;
  const usableWidth = Math.max(240, width - padLeft - padRight);

  // 沉浸模式：顶部封面/歌名与底部播控是覆盖层，歌词必须严格落在两者之间
  const immersiveTopChrome = props.insetTop + (compact ? 76 : 92);
  const immersiveBottomChrome = props.insetBottom + (compact ? 120 : 140);
  const immersiveLyricHeight = Math.max(
    120,
    height - immersiveTopChrome - immersiveBottomChrome,
  );
  const immersiveMetrics = immersive
    ? computeImmersiveLyrics({
        width: usableWidth,
        height: immersiveLyricHeight,
        lyricScale: props.lyricScale,
      })
    : null;

  // 分栏宽度：三栏 38.2/38.2/23.6，双栏 38.2/61.8
  const columnsWidth = usableWidth - gap * 2;
  const threeLeftWidth = columnsWidth * GOLDEN;
  const threeRightWidth = columnsWidth * GOLDEN_MINOR;
  const threeMidWidth = columnsWidth - threeLeftWidth - threeRightWidth;
  const twoColumnsWidth = usableWidth - gap;
  const leftPaneWidth = threePane ? threeLeftWidth : twoColumnsWidth * GOLDEN;
  const lyricsPaneWidth = threePane
    ? threeMidWidth
    : twoColumnsWidth - leftPaneWidth;

  // 左栏：封面 + 歌名 + 播控
  const footerHeight = compact ? 96 : 108;
  const metaHeight = titleOnCover
    ? 0
    : Math.round((compact ? 46 : 56) * Math.max(1, titleScale));
  const artGap = compact ? 6 : 10;
  const artSize = Math.max(
    72,
    Math.min(
      leftPaneWidth - (compact ? 24 : 32),
      bodyHeight - footerHeight - metaHeight - artGap,
      wide ? 320 : compact ? 240 : 280,
    ),
  );
  const narrowControls = leftPaneWidth < 260;
  const controlWidth = Math.min(leftPaneWidth - (compact ? 8 : 16), 320);

  // 抽屉宽度：覆盖右侧约 1/3，不重排歌词
  const drawerWidth = Math.min(336, Math.max(236, width * 0.36));
  const drawerAnim = useRef(new Animated.Value(props.drawerOpen ? 0 : 1)).current;
  useEffect(() => {
    Animated.timing(drawerAnim, {
      toValue: props.drawerOpen && drawerMode ? 0 : 1,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [props.drawerOpen, drawerMode, drawerAnim]);
  const drawerTranslate = drawerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, drawerWidth + 24],
  });

  // 封面舞台：从当前封面提取主色作为整屏底色
  const [coverColor, setCoverColor] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setCoverColor(null);
    if (!isEditorial || !track.artworkUri) {
      return () => {
        active = false;
      };
    }
    getDominantColor(track.artworkUri)
      .then(color => {
        if (active && color && /^#[0-9a-fA-F]{6}$/.test(color)) {
          setCoverColor(color);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isEditorial, track.artworkUri]);

  const { panelBase, panelDeep, palette, panelPalette } = buildLandscapePalette({
    coverColor,
    isMint,
    isGlass,
    isDisc,
  });

  const lyricsCompact = compact;
  const lyricTone: LyricTone = resolveLyricTone({
    background: isEditorial ? panelBase : palette.rootBg,
    activeBase: isMint
      ? L_MINT_TEAL
      : isDisc
      ? L_DISC_ACTIVE
      : '#FFFFFF',
    idleBase: isMint ? L_MINT_PALE : isDisc ? L_DISC_ROSE : '#FFFFFF',
    userColor: props.lyricColor,
  });

  // 沉浸歌词：控件默认显示，播放 3.5 秒后自动隐去，只留全屏歌词；点画面可再唤出
  const [chromeVisible, setChromeVisible] = useState(true);
  const chromeVisibleRef = useRef(true);
  const chromeAnim = useRef(new Animated.Value(1)).current;
  const chromeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideChrome = () => {
    chromeVisibleRef.current = false;
    setChromeVisible(false);
    Animated.timing(chromeAnim, {
      toValue: 0,
      duration: 320,
      useNativeDriver: true,
    }).start();
  };
  const revealImmersiveChrome = () => {
    if (chromeTimerRef.current) {
      clearTimeout(chromeTimerRef.current);
      chromeTimerRef.current = null;
    }
    chromeVisibleRef.current = true;
    setChromeVisible(true);
    chromeAnim.stopAnimation();
    Animated.timing(chromeAnim, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
    if (playing) {
      chromeTimerRef.current = setTimeout(hideChrome, 3500);
    }
  };
  const toggleImmersiveChrome = () => {
    if (chromeVisibleRef.current) {
      if (chromeTimerRef.current) {
        clearTimeout(chromeTimerRef.current);
        chromeTimerRef.current = null;
      }
      hideChrome();
    } else {
      revealImmersiveChrome();
    }
  };
  useEffect(() => {
    if (!immersive) {
      return;
    }
    if (chromeTimerRef.current) {
      clearTimeout(chromeTimerRef.current);
      chromeTimerRef.current = null;
    }
    chromeVisibleRef.current = true;
    setChromeVisible(true);
    chromeAnim.stopAnimation();
    chromeAnim.setValue(1);
    if (!playing) {
      return;
    }
    chromeTimerRef.current = setTimeout(hideChrome, 3500);
    return () => {
      if (chromeTimerRef.current) {
        clearTimeout(chromeTimerRef.current);
        chromeTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [immersive, track.id, playing]);

  /** 歌词渲染：块宽由外层按黄金比例算好，行内左对齐，整块居中。 */
  const renderLyrics = (
    areaWidth: number,
    scale: number,
    immersiveStyle: boolean,
    metrics: ImmersiveLyricMetrics | null = null,
  ) => {
    if (lines.length === 0) {
      return (
        <LyricsPlaceholder
          loading={lyricsLoading}
          searching={props.lyricsSearching}
          onSearchLyrics={props.onSearchLyrics}
          color={palette.placeholderColor}
          muted={palette.placeholderMuted}
          orbBg={palette.placeholderOrb}
          buttonBg={palette.searchBg}
          buttonBorder={palette.searchBorder}
          buttonColor={palette.searchColor}
        />
      );
    }
    const landscapeLineCount =
      immersiveStyle && metrics
        ? metrics.lineCount
        : compact
        ? 5
        : 9;
    const baseFontSize =
      immersiveStyle && metrics ? metrics.fontSize : undefined;
    const common = {
      lines,
      activeIndex: activeLineIndex,
      maxWidth: areaWidth,
      compact: lyricsCompact,
      lyricColor: props.lyricColor,
      lyricTone,
      lyricScale: scale,
      baseFontSize,
      viewportHeight:
        immersiveStyle && metrics
          ? immersiveLyricHeight
          : Math.max(140, bodyHeight - (isGlass && !immersiveStyle ? 60 : 0)),
      onPressLine: (line: LyricLine) => {
        props.onSeek(line.time);
        if (immersive) {
          revealImmersiveChrome();
        }
      },
    };
    if (isMint) {
      return (
        <MintLyrics
          {...common}
          lineCount={landscapeLineCount}
          immersive={immersiveStyle}
        />
      );
    }
    if (isGlass) {
      return (
        <GlassLyrics
          {...common}
          radiusCount={Math.floor(landscapeLineCount / 2)}
        />
      );
    }
    if (isDisc) {
      return (
        <KineticLyrics
          {...common}
          lineCount={landscapeLineCount}
        />
      );
    }
    return (
      <EditorialLyrics
        {...common}
        lineCount={landscapeLineCount}
        immersive={immersiveStyle}
      />
    );
  };

  const glassPanel = (
    blockWidth: number,
    node: React.ReactNode,
    minimal = false,
  ) => (
    <View style={[styles.glassPanel, minimal ? styles.phoneGlassPanel : null]}>
      <View pointerEvents="none" style={styles.glassPanelSheen} />
      <View pointerEvents="none" style={styles.glassPanelSheenLower} />
      <View
        pointerEvents="none"
        style={[
          styles.glassPanelInner,
          minimal ? { borderRadius: 17 } : null,
        ]}
      />
      <View pointerEvents="none" style={styles.glassPanelEdge} />
      <View pointerEvents="none" style={styles.glassPanelBottomEdge} />
      {!minimal && !lyricsCompact ? (
        <View style={styles.glassSpectrum}>
          <SpectrumBars playing={playing} count={29} height={22} />
        </View>
      ) : null}
      <View style={styles.glassBody}>
        <View style={{ flex: 1, width: blockWidth, alignSelf: 'center' }}>
          {node}
        </View>
      </View>
      {!minimal ? (
        <View style={styles.glassWave}>
          <NeonWave
            width={Math.min(blockWidth, 300)}
            height={30}
            playing={playing}
          />
        </View>
      ) : null}
    </View>
  );

  /** 按可用列宽生成居中的歌词块；玻璃舞台额外套材质面板（沉浸模式不套）。 */
  const lyricsArea = (paneWidth: number, immersiveStyle = false) => {
    const metrics = immersiveStyle ? immersiveMetrics : null;
    const maxBlock = metrics
      ? metrics.blockWidth
      : immersiveStyle
      ? wide
        ? 720
        : compact
        ? 520
        : 620
      : 460;
    // 圆盘舞台自身按 60° 倾斜与透视反解黄金比例块宽与居中补偿，
    // 需拿到完整可用宽，避免被外层块宽二次收窄导致字偏小或重心偏移。
    const blockWidth = isDisc
      ? Math.max(160, paneWidth)
      : metrics
      ? metrics.blockWidth
      : Math.max(160, Math.min(paneWidth * (immersiveStyle ? 0.94 : 0.9), maxBlock));
    const scale = immersiveStyle ? 1 : props.lyricScale;
    const node = renderLyrics(blockWidth, scale, immersiveStyle, metrics);
    if (isGlass && !immersiveStyle) {
      return glassPanel(blockWidth, node, compact);
    }
    return (
      <View style={styles.lyricsWrap}>
        <View style={{ flex: 1, width: blockWidth }}>{node}</View>
      </View>
    );
  };

  const artRadius = isDisc ? artSize / 2 : isGlass ? 26 : 22;
  const coverTitle = (
    <Text
      numberOfLines={2}
      style={[
        styles.coverTitle,
        {
          fontSize: Math.round((compact ? 15 : wide ? 21 : 18) * titleScale),
        },
      ]}
    >
      {track.title}
    </Text>
  );

  const artNode = (
    <View
      style={[
        styles.artFrame,
        {
          width: artSize,
          height: artSize,
          borderRadius: artRadius,
          backgroundColor: palette.artBg,
          borderColor: palette.artBorder,
          borderWidth: isGlass ? 1.2 : 0,
          padding: isGlass ? 4 : 0,
          shadowColor: palette.artShadow,
        },
      ]}
    >
      {isDisc ? (
        <RotatingDisc
          artworkUri={track.artworkUri}
          title={track.title}
          size={artSize}
          playing={playing}
        />
      ) : (
        <>
          <Cover
            uri={track.artworkUri}
            title={track.title}
            size={isGlass ? artSize - 10 : artSize}
            borderRadius={isGlass ? 20 : 22}
          />
          {isGlass ? (
            <View
              pointerEvents="none"
              style={[styles.artGloss, { borderRadius: 20 }]}
            />
          ) : null}
        </>
      )}
      {titleOnCover ? (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.coverScrim,
              { borderBottomLeftRadius: artRadius, borderBottomRightRadius: artRadius },
            ]}
          >
            <VerticalGradient
              from="rgba(0,0,0,0)"
              to="rgba(0,0,0,0.78)"
            />
          </View>
          <View style={styles.coverMeta} pointerEvents="box-none">
            {coverTitle}
            <ArtistLink
              artist={track.artist}
              color="rgba(255,255,255,0.9)"
              size={Math.round(
                (compact ? 11 : wide ? 13 : 12) * titleScale,
              )}
              onPress={props.onSearchArtist}
            />
          </View>
        </>
      ) : null}
    </View>
  );

  const metaBelow = titleOnCover ? null : (
    <View style={styles.metaBelow}>
      <Text
        numberOfLines={1}
        style={[
          styles.metaBelowTitle,
          {
            color: palette.title,
            fontSize: Math.round((compact ? 15 : wide ? 21 : 18) * titleScale),
          },
        ]}
      >
        {track.title}
      </Text>
      <ArtistLink
        artist={track.artist}
        color={palette.textMuted}
        size={Math.round((compact ? 11 : wide ? 13 : 12) * titleScale)}
        style={{ marginTop: 3 }}
        onPress={props.onSearchArtist}
      />
    </View>
  );

  const footer = (footerCompact: boolean, dense = false, narrow = false) => (
    <StageFooter
      props={props}
      compact={footerCompact}
      dense={dense}
      narrow={narrow}
      tint={palette.tint}
      muted={palette.muted}
      activeTint={palette.activeTint}
      playBg={palette.playBg}
      playInk={palette.playInk}
      playBorder={palette.playBorder}
      playShadow={palette.playShadow}
      sliderColor={palette.slider}
      trackColor={palette.track}
      thumbBorderColor={palette.thumbBorder}
      timeColor={palette.time}
      sideCircle={palette.sideCircle}
    />
  );

  const closeButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={lyricsFocus ? '收起歌词' : '收起播放页'}
      hitSlop={10}
      onPress={lyricsFocus ? props.onExitLyricsFocus : props.onClose}
      style={({ pressed }) => [
        styles.circleButton,
        {
          width: compact ? 34 : 40,
          height: compact ? 34 : 40,
          borderRadius: compact ? 17 : 20,
          backgroundColor: palette.closeBg,
          borderColor: palette.closeBorder,
          opacity: pressed ? 0.6 : 1,
        },
      ]}
    >
      <Icon
        name="chevronDown"
        size={compact ? 18 : 21}
        color={palette.closeTint}
      />
    </Pressable>
  );

  const stageButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="切换舞台"
      hitSlop={10}
      onPress={props.onCycleLayout}
      style={({ pressed }) => [
        styles.circleButton,
        {
          width: compact ? 34 : 40,
          height: compact ? 34 : 40,
          borderRadius: compact ? 17 : 20,
          backgroundColor: palette.closeBg,
          borderColor: palette.closeBorder,
          opacity: pressed ? 0.6 : 1,
        },
      ]}
    >
      <Icon name="stage" size={compact ? 16 : 19} color={palette.closeTint} />
    </Pressable>
  );

  const background = (
    <>
      {isMint ? (
        <>
          <VerticalGradient from="#FFFFFF" to="#E7F7F3" />
          <GlowOrb
            color="#CDEFE9"
            size={width * 0.7}
            opacity={0.5}
            style={{
              position: 'absolute',
              top: -width * 0.32,
              right: -width * 0.22,
            }}
          />
        </>
      ) : null}
      {(isGlass || isDisc) && track.artworkUri ? (
        <Image
          source={{ uri: track.artworkUri }}
          resizeMode="cover"
          blurRadius={Math.min(Math.max(props.ambientBlur ?? 14, 0), 48)}
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: isGlass ? 0.74 : 0.62,
              transform: [{ scale: 1.35 }],
            },
          ]}
        />
      ) : null}
      {isGlass ? (
        <>
          <VerticalGradient
            from="#1B1240"
            to="#070614"
            style={{ opacity: 0.68 }}
          />
          <GlowOrb
            color="#FF7A9C"
            size={height * 1.2}
            opacity={0.54}
            style={{
              position: 'absolute',
              top: -height * 0.5,
              right: width * 0.04,
            }}
          />
          <GlowOrb
            color="#FF9E5E"
            size={height * 0.9}
            opacity={0.38}
            style={{
              position: 'absolute',
              bottom: -height * 0.45,
              left: width * 0.18,
            }}
          />
          <GlowOrb
            color="#7B61FF"
            size={height * 1.1}
            opacity={0.44}
            style={{
              position: 'absolute',
              top: -height * 0.2,
              left: -height * 0.4,
            }}
          />
          <GlowOrb
            color="#5AD8FF"
            size={height * 0.8}
            opacity={0.32}
            style={{
              position: 'absolute',
              bottom: -height * 0.35,
              right: -height * 0.1,
            }}
          />
        </>
      ) : null}
      {isDisc ? (
        <>
          <VerticalGradient
            from="#FFF9F8"
            to="#F7E4E9"
            style={{ opacity: track.artworkUri ? 0.74 : 1 }}
          />
          <AlphaFade color="#F2D3DC" style={styles.backdropFade} />
          <GlowOrb
            color="#FFFFFF"
            size={height * 1.1}
            opacity={0.5}
            style={{
              position: 'absolute',
              top: -height * 0.5,
              right: -height * 0.2,
            }}
          />
          <GlowOrb
            color="#F3B7C7"
            size={height * 0.9}
            opacity={0.32}
            style={{
              position: 'absolute',
              bottom: -height * 0.4,
              left: -height * 0.2,
            }}
          />
        </>
      ) : null}
      {isEditorial ? (
        <>
          <VerticalGradient from={panelBase} to={panelDeep} />
          <GlowOrb
            color="#FFFFFF"
            size={height * 1.1}
            opacity={0.16}
            style={{
              position: 'absolute',
              bottom: -height * 0.5,
              right: -height * 0.2,
            }}
          />
        </>
      ) : null}
    </>
  );

  // 沉浸歌词：歌词铺满全屏；控件覆盖在顶部 / 底部，播放一会儿自动隐去
  if (immersive) {
    return (
      <View style={[styles.flex, { backgroundColor: palette.rootBg }]}>
        {background}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={chromeVisible ? '隐藏播放控制' : '显示播放控制'}
          onPress={toggleImmersiveChrome}
          style={[
            styles.flex,
            {
              paddingTop: immersiveTopChrome,
              paddingBottom: immersiveBottomChrome,
              paddingLeft: padLeft,
              paddingRight: padRight,
            },
          ]}
        >
          {lyricsArea(usableWidth, true)}
        </Pressable>
        <Animated.View
          testID="immersive-chrome"
          pointerEvents={chromeVisible ? 'box-none' : 'none'}
          style={[
            StyleSheet.absoluteFill,
            styles.immersiveOverlay,
            { opacity: chromeAnim },
          ]}
        >
          <View
            pointerEvents="box-none"
            style={[
              styles.immersiveTop,
              {
                paddingTop: props.insetTop + (compact ? 6 : 10),
                paddingLeft: padLeft,
                paddingRight: padRight,
              },
            ]}
          >
            <Cover
              uri={track.artworkUri}
              title={track.title}
              size={compact ? 40 : 52}
              borderRadius={compact ? 10 : 12}
            />
            <View style={styles.immersiveMeta}>
              <Text
                numberOfLines={1}
                style={[
                  styles.immersiveTitle,
                  {
                    color: palette.title,
                    fontSize: Math.round(
                      (compact ? 15 : wide ? 21 : 18) * titleScale,
                    ),
                  },
                ]}
              >
                {track.title}
              </Text>
              <ArtistLink
                artist={track.artist}
                color={palette.textMuted}
                size={Math.round(
                  (compact ? 11 : wide ? 13 : 12) * titleScale,
                )}
                style={{ marginTop: 2 }}
                onPress={props.onSearchArtist}
              />
            </View>
            {stageButton}
            {closeButton}
          </View>
          <View
            pointerEvents="box-none"
            style={[
              styles.immersiveFooter,
              {
                paddingBottom: props.insetBottom + (compact ? 8 : 14),
                paddingLeft: padLeft,
                paddingRight: padRight,
              },
            ]}
          >
            <View style={{ width: Math.min(usableWidth, 560) }}>
              {footer(compact, true)}
            </View>
          </View>
        </Animated.View>
      </View>
    );
  }

  const upcomingCount = countUpcoming(queue.length, currentIndex, props.repeat);
  const drawerLabel =
    upcomingCount > 0 ? `接下来 ${upcomingCount} 首` : '歌曲详情';

  const leftPane = (
    <View style={[styles.leftColumn, { width: leftPaneWidth }]}>
      {artNode}
      {metaBelow}
      <View
        style={[
          styles.leftControls,
          {
            width: controlWidth,
            marginTop: titleOnCover ? artGap : compact ? 4 : 6,
          },
        ]}
      >
        {footer(compact, true, narrowControls)}
      </View>
    </View>
  );

  return (
    <View style={[styles.flex, { backgroundColor: palette.rootBg }]}>
      {background}

      <View
        accessibilityElementsHidden={props.drawerOpen}
        importantForAccessibility={
          props.drawerOpen ? 'no-hide-descendants' : 'auto'
        }
        style={[
          styles.flex,
          { paddingBottom: props.insetBottom + (compact ? 8 : 14) },
        ]}
      >
        <View
          style={[
            styles.topBar,
            {
              paddingTop: props.insetTop + (compact ? 4 : 8),
              paddingBottom: compact ? 2 : 8,
              paddingLeft: padLeft,
              paddingRight: padRight,
            },
          ]}
        >
          {closeButton}
          {drawerMode ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                props.drawerOpen ? '收起歌曲详情与待播列表' : '展开歌曲详情与待播列表'
              }
              accessibilityState={{ expanded: props.drawerOpen }}
              hitSlop={6}
              onPress={props.onToggleDrawer}
              style={({ pressed }) => [
                styles.drawerTrigger,
                {
                  backgroundColor: palette.closeBg,
                  borderColor: palette.closeBorder,
                  opacity: pressed ? 0.65 : 1,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.drawerTriggerText,
                  { color: palette.closeTint },
                ]}
              >
                {drawerLabel}
              </Text>
              <Icon
                name="chevronRight"
                size={14}
                color={palette.closeTint}
              />
            </Pressable>
          ) : wide ? (
            <Text
              numberOfLines={1}
              style={[styles.topBarCaption, { color: palette.textMuted }]}
            >
              正在播放
            </Text>
          ) : null}
          {stageButton}
        </View>

        <View
          style={[
            styles.flex,
            styles.bodyRow,
            { paddingLeft: padLeft, paddingRight: padRight, gap },
          ]}
        >
          {leftPane}
          {threePane ? (
            <>
              <View
                style={[
                  styles.midColumn,
                  compact ? styles.midColumnCompact : null,
                  {
                    width: threeMidWidth,
                    borderLeftColor: palette.divider,
                    borderRightColor: palette.divider,
                  },
                ]}
              >
                {lyricsArea(threeMidWidth - (compact ? 16 : 24))}
              </View>
              <View style={[styles.threeRight, { width: threeRightWidth }]}>
                <ScrollView
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={styles.panelScroll}
                >
                  <LandscapeInfoPanel
                    track={track}
                    queue={queue}
                    currentIndex={currentIndex}
                    repeat={props.repeat}
                    shuffle={props.shuffle}
                    sourceLabel={props.sourceLabel}
                    palette={panelPalette}
                    titleScale={titleScale}
                    compact={compact}
                    upNextLimit={compact ? 2 : 3}
                    onSearchArtist={props.onSearchArtist}
                    onJumpTo={props.onJumpTo}
                    onOpenQueue={props.onOpenQueue}
                  />
                </ScrollView>
              </View>
            </>
          ) : (
            <View style={[styles.rightColumn, { width: lyricsPaneWidth }]}>
              {lyricsArea(lyricsPaneWidth)}
            </View>
          )}
        </View>
      </View>

      {drawerMode ? (
        <>
          {props.drawerOpen ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭歌曲详情抽屉"
              onPress={props.onCloseDrawer}
              style={styles.drawerScrim}
            />
          ) : null}
          <Animated.View
            pointerEvents={props.drawerOpen ? 'auto' : 'none'}
            accessibilityElementsHidden={!props.drawerOpen}
            importantForAccessibility={
              props.drawerOpen ? 'auto' : 'no-hide-descendants'
            }
            accessibilityViewIsModal={props.drawerOpen}
            style={[
              styles.drawer,
              {
                width: drawerWidth,
                backgroundColor: palette.drawerBg,
                borderLeftColor: palette.drawerBorder,
                paddingTop: props.insetTop + (compact ? 10 : 16),
                paddingBottom: props.insetBottom + (compact ? 8 : 14),
                paddingRight: 16 + props.insetRight,
                transform: [{ translateX: drawerTranslate }],
              },
            ]}
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.panelScroll}
            >
              <LandscapeInfoPanel
                track={track}
                queue={queue}
                currentIndex={currentIndex}
                repeat={props.repeat}
                shuffle={props.shuffle}
                sourceLabel={props.sourceLabel}
                palette={panelPalette}
                titleScale={titleScale}
                compact={compact}
                upNextLimit={compact ? 4 : 5}
                showHeader
                onSearchArtist={props.onSearchArtist}
                onJumpTo={props.onJumpTo}
                onOpenQueue={props.onOpenQueue}
                onCloseDrawer={props.onCloseDrawer}
              />
            </ScrollView>
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}
