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
 * - 手机横屏（width < 720）：左侧封面/圆盘，右侧歌词与播控。
 * - 小平板（720 ~ 1079）：放大封面与歌词字号，加宽留白。
 * - 大平板（>= 1080）：三栏布局（封面信息 / 歌词 / 播控面板）。
 */
export function PlayerLandscape(props: PlayerLayoutProps) {
  const { width, height } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading, lyricsFocus } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';

  const isMint = props.layout === 'minimal';
  const isGlass = props.layout === 'theater';
  const isDisc = props.layout === 'disc';
  const isEditorial = !isMint && !isGlass && !isDisc;

  // 以屏幕高度区分手机横屏与平板横屏：手机横屏高度通常 < 520dp，统一走独立的紧凑双栏布局
  const compact = height < 520;
  const wide = !compact && width >= 1080;
  const lyricsCompact = compact;
  const pad = wide ? 32 : compact ? 14 : 24;
  const gap = wide ? 28 : compact ? 18 : 24;

  const usableHeight = height - props.insetTop - props.insetBottom;
  const artMax = compact
    ? usableHeight - 104
    : usableHeight - (wide ? 210 : 176);
  const artSize = Math.max(
    96,
    Math.min(
      artMax,
      compact ? width * 0.3 : wide ? 320 : 280,
      compact ? 252 : 400,
    ),
  );
  const showArt = !lyricsFocus;
  const baseLeftWidth = compact
    ? artSize
    : wide
    ? Math.max(artSize + 40, width * 0.26)
    : artSize + 36;
  const leftWidth = showArt ? baseLeftWidth : 0;
  const rightWidth = wide
    ? Math.min(340, Math.max(270, width * 0.24))
    : width - pad * 2 - leftWidth - gap;
  const phoneLyricsWidth = showArt
    ? width - pad * 2 - artSize - gap
    : width - pad * 2;
  const centerWidth = wide
    ? width - pad * 2 - leftWidth - rightWidth - (showArt ? gap * 2 : gap)
    : 0;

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

  const renderLyrics = (lyricsWidth: number) => {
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
    const common = {
      lines,
      activeIndex: activeLineIndex,
      maxWidth: lyricsWidth,
      compact: lyricsCompact,
      lyricColor: props.lyricColor,
      lyricScale: props.lyricScale,
      onPressLine: (line: LyricLine) => props.onSeek(line.time),
    };
    if (isMint) {
      return <MintLyrics {...common} />;
    }
    if (isGlass) {
      return <GlassLyrics {...common} />;
    }
    if (isDisc) {
      return <KineticLyrics {...common} width={Math.min(width, 560)} />;
    }
    return <EditorialLyrics {...common} />;
  };

  const glassPanel = (lyricsWidth: number, minimal = false) => (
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
      <View style={styles.flex}>{renderLyrics(lyricsWidth)}</View>
      {!minimal ? (
        <View style={styles.glassWave}>
          <NeonWave
            width={Math.min(lyricsWidth, 300)}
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

  const metaNode = (
    <View
      style={[
        styles.meta,
        {
          marginTop: wide ? 20 : 16,
          width: leftWidth - 8,
        },
      ]}
    >
      <Text
        numberOfLines={1}
        style={[
          styles.metaTitle,
          {
            color: palette.title,
            fontSize: wide ? 25 : 21,
          },
        ]}
      >
        {track.title}
      </Text>
      <Text
        numberOfLines={1}
        style={[
          styles.metaArtist,
          {
            color: palette.textMuted,
            fontSize: wide ? 14 : 13,
          },
        ]}
      >
        {track.artist}
      </Text>
    </View>
  );

  const footer = (footerCompact: boolean, dense = false) => (
    <StageFooter
      props={props}
      compact={footerCompact}
      dense={dense}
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
          blurRadius={48}
          style={[StyleSheet.absoluteFill, { opacity: isGlass ? 0.74 : 0.62 }]}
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

        {compact ? (
          <View
            style={[
              styles.flex,
              styles.phoneBody,
              { paddingHorizontal: pad, gap },
            ]}
          >
            {showArt ? (
              <View style={[styles.phoneArtPane, { width: artSize }]}>
                {artNode}
              </View>
            ) : null}
            <View style={styles.flex}>
              <View style={styles.phoneHeader}>
                <Text
                  numberOfLines={1}
                  style={[styles.phoneTitle, { color: palette.title }]}
                >
                  {track.title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.phoneArtist, { color: palette.textMuted }]}
                >
                  {track.artist}
                </Text>
              </View>
              <View style={styles.phoneLyrics}>
                {isGlass ? (
                  glassPanel(Math.max(140, phoneLyricsWidth - 32), true)
                ) : (
                  <View style={styles.flex}>
                    {renderLyrics(
                      Math.max(160, phoneLyricsWidth - (isDisc ? 22 : 10)),
                    )}
                  </View>
                )}
              </View>
              {footer(true, true)}
            </View>
          </View>
        ) : wide ? (
          <View
            style={[
              styles.flex,
              styles.bodyRow,
              { paddingHorizontal: pad, gap },
            ]}
          >
            {showArt ? (
              <View style={styles.artPane}>
                {artNode}
                {metaNode}
              </View>
            ) : null}
            <View style={styles.flex}>
              {isGlass ? (
                glassPanel(centerWidth - 40)
              ) : (
                <View style={styles.flex}>
                  {renderLyrics(centerWidth - (isDisc ? 28 : 16))}
                </View>
              )}
            </View>
            <View
              style={[
                styles.wideControlPanel,
                {
                  width: rightWidth,
                  backgroundColor: palette.controlPanelBg,
                  borderColor: palette.controlPanelBorder,
                },
              ]}
            >
              {footer(false)}
            </View>
          </View>
        ) : (
          <View
            style={[
              styles.flex,
              styles.bodyRow,
              { paddingHorizontal: pad, gap },
            ]}
          >
            {showArt ? (
              <View style={styles.artPane}>
                {artNode}
                {metaNode}
              </View>
            ) : null}
            <View style={styles.flex}>
              {isGlass ? (
                glassPanel(rightWidth - 40)
              ) : (
                <View style={styles.flex}>
                  {renderLyrics(rightWidth - (isDisc ? 30 : 12))}
                </View>
              )}
              <View style={{ paddingTop: 8 }}>{footer(false)}</View>
            </View>
          </View>
        )}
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
  phoneBody: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  phoneArtPane: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  phoneHeader: {
    paddingHorizontal: 2,
    paddingBottom: 4,
  },
  phoneTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  phoneArtist: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: '500',
  },
  phoneLyrics: {
    flex: 1,
    marginVertical: 2,
    overflow: 'hidden',
  },
  phoneGlassPanel: {
    borderRadius: 22,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  artPane: {
    alignItems: 'center',
    justifyContent: 'center',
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
  meta: {
    alignItems: 'center',
  },
  metaTitle: {
    fontWeight: '800',
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  metaArtist: {
    marginTop: 3,
    fontWeight: '500',
    textAlign: 'center',
  },
  backdropFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '62%',
  },
  wideControlPanel: {
    alignItems: 'stretch',
    justifyContent: 'center',
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingVertical: 16,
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
