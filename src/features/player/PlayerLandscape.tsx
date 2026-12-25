import React, { useEffect, useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { mixHex, relativeLuminance, withAlpha } from '../../design/color';
import { Cover } from '../../design/components/Cover';
import { Icon } from '../../design/components/Icon';
import { getDominantColor } from '../../native/bridge';
import type { LyricLine } from '../../core/types';
import type { PlayerLayoutProps } from './playerTypes';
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

const L_MINT_TEAL = '#0B7B75';
const L_MINT_INK = '#123D3A';
const L_MINT_PALE = '#3E9B94';
const L_DISC_INK = '#5C1F2C';
const L_DISC_ACTIVE = '#6C1B2F';
const L_DISC_ROSE = '#B97483';

interface LandscapePalette {
  rootBg: string;
  title: string;
  textMuted: string;
  closeTint: string;
  closeBg: string;
  closeBorder: string;
  slider: string;
  track: string;
  thumbBorder: string;
  time: string;
  tint: string;
  muted: string;
  activeTint: string;
  playBg: string;
  playInk: string;
  playBorder?: string;
  playShadow: string;
  sideCircle?: { backgroundColor: string; borderColor: string };
  placeholderColor: string;
  placeholderMuted: string;
  placeholderOrb: string;
  searchBg: string;
  searchBorder: string;
  searchColor: string;
  artBg: string;
  artBorder: string;
  artShadow: string;
  controlPanelBg: string;
  controlPanelBorder: string;
}

/**
 * 横屏播放页：与竖屏完全独立的另一套布局系统。
 * 四个舞台统一采用：左侧 1/3 为封面且封面下方是播控按钮，右侧 2/3 整块为歌词区域，
 * 歌名与歌手居中显示在歌词区域上方。竖屏布局由 PlayerStageThemes 单独维护，不受此处影响。
 */
export function PlayerLandscape(props: PlayerLayoutProps) {
  const { width, height } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading, lyricsFocus } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  // v0.31：歌名大小可调（默认 1），横屏歌名适度缩小
  const titleScale = props.titleScale ?? 1;

  const isMint = props.layout === 'minimal';
  const isGlass = props.layout === 'theater';
  const isDisc = props.layout === 'disc';
  const isEditorial = !isMint && !isGlass && !isDisc;

  // 以屏幕高度区分手机横屏与平板横屏：手机横屏高度通常 < 520dp
  const compact = height < 520;
  const wide = !compact && width >= 1080;
  const lyricsCompact = compact;
  const pad = wide ? 32 : compact ? 14 : 24;
  const gap = wide ? 28 : compact ? 18 : 24;

  const bottomPad = props.insetBottom + (compact ? 8 : 14);
  const topBarHeight = props.insetTop + (compact ? 40 : 56);
  const bodyHeight = Math.max(160, height - topBarHeight - bottomPad);
  const usableWidth = width - pad * 2;
  const showArt = !lyricsFocus;
  const columnsWidth = usableWidth - gap;
  const baseLeftPane = columnsWidth / 3;
  const baseRightPane = columnsWidth - baseLeftPane;
  const leftPaneWidth = showArt ? baseLeftPane : 0;
  const rightPaneWidth = showArt ? baseRightPane : usableWidth;
  const footerHeight = compact ? 96 : 106;
  const artGap = compact ? 8 : 12;
  const artSize = Math.max(
    84,
    Math.min(
      baseLeftPane - (compact ? 12 : 18),
      bodyHeight - footerHeight - artGap - (compact ? 4 : 8),
      wide ? 300 : compact ? 232 : 272,
    ),
  );
  const narrowControls = leftPaneWidth > 0 && leftPaneWidth < 240;
  const controlWidth = Math.min(leftPaneWidth, 320);
  const lyricsWidth = isGlass
    ? Math.max(150, rightPaneWidth - (compact ? 28 : 44))
    : Math.max(180, rightPaneWidth - (isDisc ? 28 : 16));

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

  const rawAccent = coverColor ?? '#2F5F9E';
  const accent = /^#[0-9a-fA-F]{6}$/.test(rawAccent) ? rawAccent : '#2F5F9E';
  const accentLum = relativeLuminance(accent);
  const panelBase =
    accentLum > 0.56
      ? mixHex(accent, '#143A63', 0.52)
      : accentLum < 0.13
      ? mixHex(accent, '#426392', 0.42)
      : mixHex(accent, '#0D213C', 0.24);
  const panelDeep = mixHex(panelBase, '#07101E', 0.36);

  const palette: LandscapePalette = isMint
    ? {
        rootBg: '#F6FBF9',
        title: L_MINT_INK,
        textMuted: withAlpha(L_MINT_TEAL, 0.82),
        closeTint: L_MINT_INK,
        closeBg: 'rgba(255,255,255,0.72)',
        closeBorder: 'rgba(11,123,117,0.14)',
        slider: L_MINT_TEAL,
        track: withAlpha(L_MINT_TEAL, 0.14),
        thumbBorder: '#FFFFFF',
        time: withAlpha(L_MINT_TEAL, 0.68),
        tint: L_MINT_INK,
        muted: withAlpha(L_MINT_INK, 0.6),
        activeTint: L_MINT_TEAL,
        playBg: L_MINT_TEAL,
        playInk: '#FFFFFF',
        playShadow: L_MINT_TEAL,
        placeholderColor: L_MINT_TEAL,
        placeholderMuted: L_MINT_PALE,
        placeholderOrb: withAlpha(L_MINT_TEAL, 0.1),
        searchBg: withAlpha(L_MINT_TEAL, 0.1),
        searchBorder: withAlpha(L_MINT_TEAL, 0.24),
        searchColor: L_MINT_TEAL,
        artBg: '#FFFFFF',
        artBorder: 'rgba(11,123,117,0.08)',
        artShadow: '#4C8E88',
        controlPanelBg: 'transparent',
        controlPanelBorder: 'transparent',
      }
    : isGlass
    ? {
        rootBg: '#0E0B20',
        title: '#FFFFFF',
        textMuted: 'rgba(255,255,255,0.7)',
        closeTint: '#FFFFFF',
        closeBg: 'rgba(255,255,255,0.12)',
        closeBorder: 'rgba(255,255,255,0.34)',
        slider: '#FFFFFF',
        track: 'rgba(255,255,255,0.24)',
        thumbBorder: 'rgba(255,255,255,0.9)',
        time: 'rgba(255,255,255,0.66)',
        tint: '#FFFFFF',
        muted: 'rgba(255,255,255,0.8)',
        activeTint: '#FF9DB8',
        playBg: 'rgba(255,255,255,0.16)',
        playInk: '#FFFFFF',
        playBorder: 'rgba(255,255,255,0.58)',
        playShadow: '#7B61FF',
        sideCircle: {
          backgroundColor: 'rgba(255,255,255,0.1)',
          borderColor: 'rgba(255,255,255,0.28)',
        },
        placeholderColor: '#FFFFFF',
        placeholderMuted: 'rgba(255,255,255,0.7)',
        placeholderOrb: 'rgba(255,255,255,0.14)',
        searchBg: 'rgba(255,255,255,0.14)',
        searchBorder: 'rgba(255,255,255,0.34)',
        searchColor: '#FFFFFF',
        artBg: 'rgba(255,255,255,0.14)',
        artBorder: 'rgba(255,255,255,0.36)',
        artShadow: '#000000',
        controlPanelBg: 'rgba(255,255,255,0.1)',
        controlPanelBorder: 'rgba(255,255,255,0.32)',
      }
    : isDisc
    ? {
        rootBg: '#FFF6F4',
        title: L_DISC_INK,
        textMuted: withAlpha(L_DISC_ROSE, 0.95),
        closeTint: L_DISC_INK,
        closeBg: 'rgba(255,255,255,0.5)',
        closeBorder: 'rgba(108,27,47,0.2)',
        slider: '#8A3346',
        track: 'rgba(122,34,54,0.16)',
        thumbBorder: '#FFF8F7',
        time: 'rgba(92,31,44,0.62)',
        tint: L_DISC_INK,
        muted: withAlpha(L_DISC_ROSE, 0.95),
        activeTint: L_DISC_ACTIVE,
        playBg: '#8A3346',
        playInk: '#FFFFFF',
        playShadow: 'rgba(138,51,70,0.4)',
        placeholderColor: L_DISC_ACTIVE,
        placeholderMuted: L_DISC_ROSE,
        placeholderOrb: 'rgba(108,27,47,0.08)',
        searchBg: 'rgba(108,27,47,0.08)',
        searchBorder: 'rgba(108,27,47,0.22)',
        searchColor: L_DISC_ACTIVE,
        artBg: 'transparent',
        artBorder: 'transparent',
        artShadow: '#7A3248',
        controlPanelBg: 'rgba(255,255,255,0.42)',
        controlPanelBorder: 'rgba(108,27,47,0.12)',
      }
    : {
        rootBg: panelBase,
        title: '#FFFFFF',
        textMuted: 'rgba(255,255,255,0.74)',
        closeTint: '#FFFFFF',
        closeBg: 'rgba(10,18,32,0.28)',
        closeBorder: 'rgba(255,255,255,0.32)',
        slider: '#FFFFFF',
        track: 'rgba(255,255,255,0.24)',
        thumbBorder: panelBase,
        time: 'rgba(255,255,255,0.66)',
        tint: '#FFFFFF',
        muted: 'rgba(255,255,255,0.7)',
        activeTint: '#FF9DB8',
        playBg: 'rgba(255,255,255,0.16)',
        playInk: '#FFFFFF',
        playBorder: 'rgba(255,255,255,0.5)',
        playShadow: '#000000',
        placeholderColor: '#FFFFFF',
        placeholderMuted: 'rgba(255,255,255,0.68)',
        placeholderOrb: 'rgba(255,255,255,0.14)',
        searchBg: 'rgba(255,255,255,0.14)',
        searchBorder: 'rgba(255,255,255,0.34)',
        searchColor: '#FFFFFF',
        artBg: panelBase,
        artBorder: 'rgba(255,255,255,0.16)',
        artShadow: '#000000',
        controlPanelBg: 'rgba(6,12,24,0.3)',
        controlPanelBorder: 'rgba(255,255,255,0.16)',
      };

  const renderLyrics = (areaWidth: number) => {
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
    // v0.31：横屏歌词区占 2/3，空间充足，固定显示 6 行（上下各 3 行）形成呼吸感，
    // 不再受手机横屏 compact 的 3 行限制。
    const landscapeLineCount = compact ? 5 : 7;
    const common = {
      lines,
      activeIndex: activeLineIndex,
      maxWidth: areaWidth,
      compact: lyricsCompact,
      lyricColor: props.lyricColor,
      lyricScale: props.lyricScale,
      onPressLine: (line: LyricLine) => props.onSeek(line.time),
    };
    if (isMint) {
      return <MintLyrics {...common} lineCount={landscapeLineCount} />;
    }
    if (isGlass) {
      return <GlassLyrics {...common} radiusCount={Math.floor(landscapeLineCount / 2)} />;
    }
    if (isDisc) {
      return <KineticLyrics {...common} lineCount={landscapeLineCount} width={Math.min(areaWidth, 560)} />;
    }
    return <EditorialLyrics {...common} lineCount={landscapeLineCount} />;
  };

  const glassPanel = (areaWidth: number, minimal = false) => (
    <View style={[styles.glassPanel, minimal ? styles.phoneGlassPanel : null]}>
      <View pointerEvents="none" style={styles.glassPanelSheen} />
      <View pointerEvents="none" style={styles.glassPanelSheenLower} />
      <View pointerEvents="none" style={styles.glassPanelInner} />
      <View pointerEvents="none" style={styles.glassPanelEdge} />
      <View pointerEvents="none" style={styles.glassPanelBottomEdge} />
      {!minimal && !lyricsCompact ? (
        <View style={styles.glassSpectrum}>
          <SpectrumBars playing={playing} count={29} height={22} />
        </View>
      ) : null}
      <View style={styles.flex}>{renderLyrics(areaWidth)}</View>
      {!minimal ? (
        <View style={styles.glassWave}>
          <NeonWave
            width={Math.min(areaWidth, 300)}
            height={30}
            playing={playing}
          />
        </View>
      ) : null}
    </View>
  );

  const artNode = (
    <View
      style={[
        styles.artFrame,
        {
          width: artSize,
          height: artSize,
          borderRadius: isDisc ? artSize / 2 : isGlass ? 26 : 22,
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
    </View>
  );

  const headerNode = (
    <View style={[styles.lyricsHeader, { paddingBottom: compact ? 14 : 20 }]}>
      <Text
        numberOfLines={1}
        style={[
          styles.lyricsHeaderTitle,
          {
            color: palette.title,
            // v0.31：横屏歌名适度缩小（原 compact19/wide25/normal22 → 16/21/19），受 titleScale 调节
            fontSize: Math.round((compact ? 16 : wide ? 21 : 19) * titleScale),
          },
        ]}
      >
        {track.title}
      </Text>
      <Text
        numberOfLines={1}
        style={[
          styles.lyricsHeaderArtist,
          {
            color: palette.textMuted,
            fontSize: Math.round((compact ? 11 : wide ? 13 : 12) * titleScale),
          },
        ]}
      >
        {track.artist}
      </Text>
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

  return (
    <View style={[styles.flex, { backgroundColor: palette.rootBg }]}>
      {/* 背景层：按舞台切换材质，布局与竖屏无关 */}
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

      <View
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
              paddingHorizontal: pad,
            },
          ]}
        >
          {closeButton}
          {wide ? (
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
          style={[styles.flex, styles.bodyRow, { paddingHorizontal: pad, gap }]}
        >
          {showArt ? (
            <View style={[styles.leftColumn, { width: leftPaneWidth }]}>
              {artNode}
              <View
                style={[
                  styles.leftControls,
                  { width: controlWidth, marginTop: artGap },
                ]}
              >
                {footer(compact, true, narrowControls)}
              </View>
            </View>
          ) : null}
          <View style={[styles.rightColumn, { width: rightPaneWidth }]}>
            {headerNode}
            {isGlass ? (
              glassPanel(lyricsWidth, compact)
            ) : (
              <View style={styles.flex}>{renderLyrics(lyricsWidth)}</View>
            )}
            {lyricsFocus ? (
              <View style={styles.focusFooter}>
                <View style={{ width: Math.min(rightPaneWidth, 560) }}>
                  {footer(compact, true)}
                </View>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 8,
  },
  topBarCaption: {
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: 1.2,
  },
  circleButton: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  bodyRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  leftColumn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  leftControls: {
    alignItems: 'stretch',
  },
  rightColumn: {
    flexDirection: 'column',
  },
  lyricsHeader: {
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 8,
  },
  lyricsHeaderTitle: {
    fontWeight: '800',
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  lyricsHeaderArtist: {
    marginTop: 2,
    fontWeight: '500',
    textAlign: 'center',
  },
  focusFooter: {
    alignItems: 'center',
    paddingTop: 8,
  },
  phoneGlassPanel: {
    borderRadius: 22,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  artFrame: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.28,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 16 },
    elevation: 10,
  },
  artGloss: {
    position: 'absolute',
    top: 4,
    left: 4,
    right: 4,
    bottom: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.26)',
  },
  backdropFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '62%',
  },
  glassPanel: {
    flex: 1,
    borderRadius: 28,
    borderWidth: 1.2,
    borderColor: 'rgba(255,255,255,0.34)',
    backgroundColor: 'rgba(255,255,255,0.11)',
    overflow: 'hidden',
    paddingHorizontal: 16,
    paddingVertical: 6,
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  glassPanelSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '46%',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  glassPanelSheenLower: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '34%',
    backgroundColor: 'rgba(123,97,255,0.1)',
  },
  glassPanelInner: {
    position: 'absolute',
    top: 5,
    left: 5,
    right: 5,
    bottom: 5,
    borderRadius: 23,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  glassPanelEdge: {
    position: 'absolute',
    top: 0,
    left: 30,
    right: 30,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255,255,255,0.5)',
  },
  glassPanelBottomEdge: {
    position: 'absolute',
    bottom: 0,
    left: 44,
    right: 44,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  glassSpectrum: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 2,
  },
  glassWave: {
    alignItems: 'center',
    paddingTop: 2,
    paddingBottom: 2,
  },
});
