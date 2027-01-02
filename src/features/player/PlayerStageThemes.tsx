import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { mixHex, relativeLuminance, withAlpha } from '../../design/color';
import { Cover } from '../../design/components/Cover';
import { motionEnabled } from '../../design/motion';
import { useTheme } from '../../design/theme';
import type { PlayerLayoutProps } from './playerTypes';
import { computePortraitLyricViewport } from './lyricLayout';
import {
  useCoverDominantColor,
  useStageLyricTone,
  useImmersiveChrome,
  useMeasuredLyricHeight,
  ImmersiveTapLayer,
} from './stageHooks';
import {
  VerticalGradient,
  CoverAmbientBackground,
  AlphaFade,
  GlowOrb,
  SpectrumBars,
  NeonWave,
  RotatingDisc,
} from './StageVisuals';
import {
  MintLyrics,
  EditorialLyrics,
  GlassLyrics,
  KineticLyrics,
} from './StageLyrics';
import {
  CoverThumb,
  StageTopBar,
  StageFooter,
  LyricsPlaceholder,
} from './StageChrome';

/* 兼容再导出：横屏播放页与既有测试仍从本模块导入共享组件与取色 Hook */
export {
  VerticalGradient,
  CoverAmbientBackground,
  AlphaFade,
  GlowOrb,
  SpectrumBars,
  NeonWave,
  RotatingDisc,
} from './StageVisuals';
export {
  MintLyrics,
  EditorialLyrics,
  GlassLyrics,
  KineticLyrics,
} from './StageLyrics';
export {
  CoverThumb,
  StageTopBar,
  StageFooter,
  LyricsPlaceholder,
} from './StageChrome';
export {
  useCoverDominantColor,
  useStageLyricTone,
  useImmersiveChrome,
  useMeasuredLyricHeight,
  ImmersiveTapLayer,
} from './stageHooks';
/* ------------------------------------------------------------------ */
/* 舞台一 · 清透（薄荷白、左对齐青绿歌词）                             */
/* ------------------------------------------------------------------ */

const MINT_TEAL = '#0B7B75';
const MINT_INK = '#123D3A';
const MINT_PALE = '#3E9B94';

function MintTheme(props: PlayerLayoutProps) {
  const { width, height } = useWindowDimensions();
  const compact = height < 660;
  const { track, lines, activeLineIndex, lyricsLoading } = props;
  const titleScale = props.titleScale ?? 1;
  // 沉浸模式顶栏与播控自动隐藏后，歌词区扩大到安全区全屏
  const chromeVisible = props.lyricsFocus
    ? props.immersiveChromeVisible !== false
    : true;
  const viewport = computePortraitLyricViewport({
    screenHeight: height,
    insetTop: props.insetTop,
    insetBottom: props.insetBottom,
    hasHeader: !props.lyricsFocus,
    immersive: props.lyricsFocus,
    chromeHidden: props.lyricsFocus && !chromeVisible,
  });
  const lyricArea = useMeasuredLyricHeight(viewport.height);
  const lyricTone = useStageLyricTone({
    artworkUri: track.artworkUri,
    fallbackBackground: '#E7F7F3',
    tone: 'light',
    activeBase: '#08766F',
    idleBase: '#3E9B94',
    userColor: props.lyricColor,
  });

  return (
    <View style={styles.flex}>
      {/* v0.31.1：清透舞台用封面主色整屏朦胧背景 */}
      <CoverAmbientBackground
        artworkUri={track.artworkUri}
        tone="light"
        fallbackFrom="#FFFFFF"
        fallbackTo="#E7F7F3"
        blur={props.ambientBlur ?? 14}
      />
      <GlowOrb
        color="#CDEFE9"
        size={width * 0.95}
        opacity={0.5}
        style={{
          position: 'absolute',
          top: -width * 0.45,
          right: -width * 0.35,
        }}
      />
      <View style={[styles.flex, { paddingBottom: props.insetBottom + 8 }]}>
        {chromeVisible ? (
          <StageTopBar
            props={props}
            tint={MINT_INK}
            circle
            circleBg={withAlpha(MINT_INK, 0.05)}
            circleBorder={withAlpha(MINT_INK, 0.14)}
          />
        ) : null}
        <View style={[styles.flex, styles.mintPortraitBody]}>
          {props.lyricsFocus && props.onToggleImmersiveChrome ? (
            <ImmersiveTapLayer
              visible={chromeVisible}
              onPress={props.onToggleImmersiveChrome}
            />
          ) : null}
          {!props.lyricsFocus ? (
            <View style={styles.mintHeader}>
              <CoverThumb
                artworkUri={track.artworkUri}
                title={track.title}
                frameBg={withAlpha(MINT_INK, 0.06)}
                frameBorder={withAlpha(MINT_INK, 0.12)}
              />
              <View style={styles.trackInfo}>
                <Text numberOfLines={1} style={[styles.mintTitle, { fontSize: Math.round(21 * titleScale) }]}>
                  {track.title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.mintArtist,
                    { color: withAlpha(MINT_TEAL, 0.82) },
                  ]}
                >
                  {track.artist}
                </Text>
              </View>
            </View>
          ) : null}
          <View
            style={[styles.flex, styles.mintLyricsWrap]}
            onLayout={lyricArea.onLayout}
          >
            {lines.length > 0 ? (
              <MintLyrics
                lines={lines}
                activeIndex={activeLineIndex}
                maxWidth={width - 44}
                compact={compact}
                lyricColor={props.lyricColor}
                lyricScale={props.lyricScale}
                immersive={props.lyricsFocus}
                viewportHeight={lyricArea.height}
                lyricTone={lyricTone}
                onPressLine={line => props.onSeek(line.time)}
              />
            ) : (
              <LyricsPlaceholder
                loading={lyricsLoading}
                searching={props.lyricsSearching}
                onSearchLyrics={props.onSearchLyrics}
                color={MINT_TEAL}
                muted={MINT_PALE}
                orbBg={withAlpha(MINT_TEAL, 0.1)}
                buttonBg={withAlpha(MINT_TEAL, 0.1)}
                buttonBorder={withAlpha(MINT_TEAL, 0.24)}
                buttonColor={MINT_TEAL}
              />
            )}
          </View>
        </View>
        {chromeVisible ? (
          <View style={styles.mintFooter}>
            <StageFooter
              props={props}
              compact={compact}
              tint={MINT_INK}
              muted={withAlpha(MINT_INK, 0.56)}
              activeTint={MINT_TEAL}
              playBg={MINT_TEAL}
              playInk="#FFFFFF"
              playShadow={MINT_TEAL}
              sliderColor={MINT_TEAL}
              trackColor={withAlpha(MINT_TEAL, 0.14)}
              thumbBorderColor="#FFFFFF"
              timeColor={withAlpha(MINT_TEAL, 0.68)}
              sideCircle={{
                backgroundColor: withAlpha(MINT_INK, 0.05),
                borderColor: withAlpha(MINT_INK, 0.12),
              }}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 舞台二 · 封面（满幅封面渐隐、底色取封面、白色大歌词）               */
/* ------------------------------------------------------------------ */

function EditorialTheme(props: PlayerLayoutProps) {
  const { colors, reducedMotion } = useTheme();
  const { width, height } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const titleScale = props.titleScale ?? 1;

  // 直接读取当前封面主色，保证背景始终由封面颜色推导
  const coverColor = useCoverDominantColor(track.artworkUri);

  const rawAccent = coverColor ?? colors.accent;
  const accent = /^#[0-9a-fA-F]{6}$/.test(rawAccent) ? rawAccent : '#2F5F9E';
  const accentLum = relativeLuminance(accent);
  const panelBase =
    accentLum > 0.56
      ? mixHex(accent, '#143A63', 0.52)
      : accentLum < 0.13
      ? mixHex(accent, '#426392', 0.42)
      : mixHex(accent, '#0D213C', 0.24);
  const panelDeep = mixHex(panelBase, '#07101E', 0.36);

  const zoom = useRef(new Animated.Value(1.06)).current;
  useEffect(() => {
    if (!playing || !motionEnabled(reducedMotion)) {
      zoom.setValue(1.06);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(zoom, {
          toValue: 1.12,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(zoom, {
          toValue: 1.06,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [playing, reducedMotion, zoom]);

  const heroHeight = Math.min(width * 1.12, height * 0.56);
  const compact = height < 680;
  // 沉浸模式顶栏与播控自动隐藏后，歌词区扩大到安全区全屏
  const chromeVisible = props.lyricsFocus
    ? props.immersiveChromeVisible !== false
    : true;
  const viewport = computePortraitLyricViewport({
    screenHeight: height,
    insetTop: props.insetTop,
    insetBottom: props.insetBottom,
    hasHeader: !props.lyricsFocus,
    immersive: props.lyricsFocus,
    chromeHidden: props.lyricsFocus && !chromeVisible,
  });
  const lyricArea = useMeasuredLyricHeight(viewport.height);
  const lyricTone = useStageLyricTone({
    artworkUri: track.artworkUri,
    fallbackBackground: panelBase,
    tone: 'dark',
    activeBase: '#FFFFFF',
    idleBase: '#FFFFFF',
    userColor: props.lyricColor,
  });

  return (
    <View style={[styles.flex, { backgroundColor: panelBase }]}>
      <VerticalGradient from={panelBase} to={panelDeep} />
      <GlowOrb
        color="#FFFFFF"
        size={width * 0.9}
        opacity={0.16}
        style={{
          position: 'absolute',
          bottom: -width * 0.35,
          right: -width * 0.25,
        }}
      />
      {chromeVisible ? (
        <StageTopBar
          props={props}
          tint="#FFFFFF"
          circle
          circleBg="rgba(10,18,32,0.26)"
          circleBorder="rgba(255,255,255,0.32)"
          overlay
        />
      ) : null}
      <View style={styles.flex}>
        {!props.lyricsFocus ? (
          <View
            style={[
              styles.editorialHero,
              { height: heroHeight, backgroundColor: panelBase },
            ]}
          >
            <Animated.View
              style={[styles.absoluteFill, { transform: [{ scale: zoom }] }]}
            >
              {track.artworkUri ? (
                <Image
                  source={{ uri: track.artworkUri }}
                  resizeMode="cover"
                  style={styles.fillImage}
                />
              ) : (
                <Cover
                  uri={undefined}
                  title={track.title}
                  size={width}
                  borderRadius={0}
                />
              )}
            </Animated.View>
            <AlphaFade color={panelBase} style={styles.editorialHeroFade} />
            <View style={styles.editorialMetaRow}>
              <Text numberOfLines={1} style={[styles.editorialTitle, { fontSize: Math.round(19 * titleScale) }]}>
                {track.title}
              </Text>
              <Text numberOfLines={1} style={styles.editorialArtist}>
                {track.artist}
              </Text>
            </View>
          </View>
        ) : null}

        <View
          style={[
            styles.editorialBody,
            props.lyricsFocus
              ? {
                  paddingTop: chromeVisible
                    ? props.insetTop + 62
                    : props.insetTop + 14,
                }
              : null,
          ]}
        >
          {props.lyricsFocus && props.onToggleImmersiveChrome ? (
            <ImmersiveTapLayer
              visible={chromeVisible}
              onPress={props.onToggleImmersiveChrome}
            />
          ) : null}
          <View style={styles.flex} onLayout={lyricArea.onLayout}>
            {lines.length > 0 ? (
              <EditorialLyrics
                lines={lines}
                activeIndex={activeLineIndex}
                maxWidth={width - 44}
                compact={compact}
                lyricColor={props.lyricColor}
                lyricScale={props.lyricScale}
                immersive={props.lyricsFocus}
                viewportHeight={lyricArea.height}
                lyricTone={lyricTone}
                onPressLine={line => props.onSeek(line.time)}
              />
            ) : (
              <LyricsPlaceholder
                loading={lyricsLoading}
                searching={props.lyricsSearching}
                onSearchLyrics={props.onSearchLyrics}
                color="#FFFFFF"
                muted="rgba(255,255,255,0.68)"
                orbBg="rgba(255,255,255,0.14)"
                buttonBg="rgba(255,255,255,0.14)"
                buttonBorder="rgba(255,255,255,0.34)"
                buttonColor="#FFFFFF"
              />
            )}
          </View>
          {chromeVisible ? (
            <View style={styles.editorialFooter}>
              <StageFooter
                props={props}
                compact={compact}
                tint="#FFFFFF"
                muted="rgba(255,255,255,0.7)"
                activeTint="#FF9DB8"
                playBg="rgba(255,255,255,0.16)"
                playInk="#FFFFFF"
                playBorder="rgba(255,255,255,0.5)"
                playShadow="#000000"
                sliderColor="#FFFFFF"
                trackColor="rgba(255,255,255,0.24)"
                thumbBorderColor={panelBase}
                timeColor="rgba(255,255,255,0.66)"
                sideCircle={{
                  backgroundColor: 'rgba(255,255,255,0.1)',
                  borderColor: 'rgba(255,255,255,0.28)',
                }}
              />
            </View>
          ) : null}
        </View>
      </View>
      <View style={{ height: props.insetBottom + 4 }} />
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 舞台三 · 液态玻璃（模糊封面、彩云光晕、玻璃歌词卡、频谱、霓虹波）   */
/* ------------------------------------------------------------------ */

function GlassTheme(props: PlayerLayoutProps) {
  const { width, height } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const compact = height < 680;
  const titleScale = props.titleScale ?? 1;
  // 沉浸模式顶栏与播控自动隐藏后，歌词区扩大到安全区全屏
  const chromeVisible = props.lyricsFocus
    ? props.immersiveChromeVisible !== false
    : true;
  const viewport = computePortraitLyricViewport({
    screenHeight: height,
    insetTop: props.insetTop,
    insetBottom: props.insetBottom,
    hasHeader: !props.lyricsFocus,
    immersive: props.lyricsFocus,
    chromeHidden: props.lyricsFocus && !chromeVisible,
  });
  const lyricArea = useMeasuredLyricHeight(
    Math.max(140, viewport.height - 60),
  );
  const lyricTone = useStageLyricTone({
    artworkUri: track.artworkUri,
    fallbackBackground: '#1B1240',
    tone: 'dark',
    activeBase: '#FFFFFF',
    idleBase: '#FFFFFF',
    userColor: props.lyricColor,
  });

  return (
    <View style={[styles.flex, styles.glassRoot]}>
      {/* v0.31.1：玻璃舞台用封面主色整屏朦胧背景 */}
      <CoverAmbientBackground
        artworkUri={track.artworkUri}
        tone="dark"
        fallbackFrom="#1B1240"
        fallbackTo="#070614"
        blur={props.ambientBlur ?? 16}
      />
      {!track.artworkUri ? (
        <View style={styles.glassFallbackArt}>
          <Cover
            uri={undefined}
            title={track.title}
            size={Math.max(width, height) * 0.9}
            borderRadius={0}
          />
        </View>
      ) : null}
      <GlowOrb
        color="#FF7A9C"
        size={width * 0.8}
        opacity={0.62}
        style={{
          position: 'absolute',
          top: -width * 0.32,
          right: -width * 0.28,
        }}
      />
      <GlowOrb
        color="#FF9E5E"
        size={width * 0.64}
        opacity={0.44}
        style={{
          position: 'absolute',
          top: height * 0.24,
          left: -width * 0.36,
        }}
      />
      <GlowOrb
        color="#7B61FF"
        size={width * 0.9}
        opacity={0.5}
        style={{
          position: 'absolute',
          bottom: -width * 0.44,
          right: -width * 0.25,
        }}
      />
      <GlowOrb
        color="#5AD8FF"
        size={width * 0.58}
        opacity={0.36}
        style={{
          position: 'absolute',
          bottom: height * 0.14,
          left: -width * 0.26,
        }}
      />
      {/* 斜向玻璃光束，增强液态玻璃的通透层次 */}
      <View
        pointerEvents="none"
        style={[
          styles.glassBeam,
          {
            height: height * 1.4,
            top: -height * 0.25,
            left: width * 0.08,
          },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.glassBeam,
          styles.glassBeamThin,
          {
            height: height * 1.2,
            top: -height * 0.15,
            right: width * 0.04,
          },
        ]}
      />

      <View style={[styles.flex, { paddingBottom: props.insetBottom + 8 }]}>
        {chromeVisible ? (
          <StageTopBar
            props={props}
            tint="#FFFFFF"
            circle
            circleBg="rgba(255,255,255,0.12)"
            circleBorder="rgba(255,255,255,0.34)"
          />
        ) : null}

        <View style={[styles.flex, styles.glassPortraitBody]}>
          {!props.lyricsFocus ? (
            <View style={styles.row}>
              <CoverThumb
                artworkUri={track.artworkUri}
                title={track.title}
                frameBg="rgba(255,255,255,0.16)"
                frameBorder="rgba(255,255,255,0.36)"
              />
              <View style={[styles.trackInfo, { marginLeft: 12 }]}>
                <Text numberOfLines={1} style={[styles.glassTitle, { fontSize: Math.round(18 * titleScale) }]}>
                  {track.title}
                </Text>
                <Text numberOfLines={1} style={styles.glassArtist}>
                  {track.artist}
                </Text>
              </View>
            </View>
          ) : null}

          <View style={styles.glassPanel}>
            <View pointerEvents="none" style={styles.glassPanelSheen} />
            <View pointerEvents="none" style={styles.glassPanelSheenLower} />
            <View pointerEvents="none" style={styles.glassPanelInner} />
            <View pointerEvents="none" style={styles.glassPanelEdge} />
            <View pointerEvents="none" style={styles.glassPanelBottomEdge} />
            <View style={styles.glassSpectrum}>
              <SpectrumBars
                playing={playing}
                count={compact ? 21 : 29}
                height={compact ? 16 : 22}
              />
            </View>
            <View style={styles.flex} onLayout={lyricArea.onLayout}>
              {props.lyricsFocus && props.onToggleImmersiveChrome ? (
                <ImmersiveTapLayer
                  visible={chromeVisible}
                  onPress={props.onToggleImmersiveChrome}
                />
              ) : null}
              {lines.length > 0 ? (
                <GlassLyrics
                  lines={lines}
                  activeIndex={activeLineIndex}
                  maxWidth={Math.min(width - 72, 640)}
                  compact={compact}
                  lyricColor={props.lyricColor}
                  lyricScale={props.lyricScale}
                  immersive={props.lyricsFocus}
                  viewportHeight={lyricArea.height}
                  lyricTone={lyricTone}
                  onPressLine={line => props.onSeek(line.time)}
                />
              ) : (
                <LyricsPlaceholder
                  loading={lyricsLoading}
                  searching={props.lyricsSearching}
                  onSearchLyrics={props.onSearchLyrics}
                  color="#FFFFFF"
                  muted="rgba(255,255,255,0.7)"
                  orbBg="rgba(255,255,255,0.14)"
                  buttonBg="rgba(255,255,255,0.14)"
                  buttonBorder="rgba(255,255,255,0.34)"
                  buttonColor="#FFFFFF"
                />
              )}
            </View>
            <View style={styles.glassNeonWave}>
              <NeonWave
                width={Math.min(width - 132, 290)}
                height={compact ? 22 : 30}
                playing={playing}
              />
            </View>
          </View>

          {chromeVisible ? (
            <View style={styles.glassFooter}>
              <StageFooter
                props={props}
                compact={compact}
                tint="#FFFFFF"
                muted="rgba(255,255,255,0.78)"
                activeTint="#FF9DB8"
                playBg="rgba(255,255,255,0.16)"
                playInk="#FFFFFF"
                playBorder="rgba(255,255,255,0.58)"
                playShadow="#7B61FF"
                sliderColor="#FFFFFF"
                trackColor="rgba(255,255,255,0.24)"
                thumbBorderColor="rgba(255,255,255,0.9)"
                timeColor="rgba(255,255,255,0.66)"
                sideCircle={{
                  backgroundColor: 'rgba(255,255,255,0.1)',
                  borderColor: 'rgba(255,255,255,0.28)',
                }}
              />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 舞台四 · 圆盘（绯粉留白、左上旋转唱片、错落 3D 歌词）              */
/* ------------------------------------------------------------------ */

const DISC_INK = '#5C1F2C';
const DISC_ACTIVE = '#6C1B2F';
const DISC_ROSE = '#B97483';

function DiscTheme(props: PlayerLayoutProps) {
  const { width, height } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading, lyricsFocus } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const compact = height < 680;
  // 圆盘略微收小，右缘约 0.224w；歌词左缘 0.231w 起，完全避开圆盘又不浪费右侧空间
  const discSize = Math.min(width * 0.68, 300);
  const discLeftPad = Math.max(width * 0.22, discSize * 0.34);
  const discRightPad = 12;
  const titleScale = props.titleScale ?? 1;
  // 沉浸模式顶栏、歌名与播控自动隐藏后，歌词区扩大到安全区全屏
  const chromeVisible = lyricsFocus
    ? props.immersiveChromeVisible !== false
    : true;
  const viewport = computePortraitLyricViewport({
    screenHeight: height,
    insetTop: props.insetTop,
    insetBottom: props.insetBottom,
    hasHeader: !(lyricsFocus && !chromeVisible),
    immersive: lyricsFocus,
    chromeHidden: lyricsFocus && !chromeVisible,
  });
  const lyricArea = useMeasuredLyricHeight(viewport.height);
  const lyricTone = useStageLyricTone({
    artworkUri: track.artworkUri,
    fallbackBackground: '#F7E4E9',
    tone: 'light',
    activeBase: DISC_ACTIVE,
    idleBase: DISC_ROSE,
    userColor: props.lyricColor,
  });

  return (
    <View style={styles.flex}>
      {/* v0.31.1：圆盘舞台用封面主色整屏朦胧背景 */}
      <CoverAmbientBackground
        artworkUri={track.artworkUri}
        tone="light"
        fallbackFrom="#FFF9F8"
        fallbackTo="#F7E4E9"
        blur={props.ambientBlur ?? 14}
      />
      <AlphaFade color="#F2D3DC" style={styles.discBottomFade} />
      <GlowOrb
        color="#FFFFFF"
        size={width * 0.9}
        opacity={0.55}
        style={{
          position: 'absolute',
          top: -width * 0.35,
          right: -width * 0.3,
        }}
      />
      <GlowOrb
        color="#F3B7C7"
        size={width * 0.8}
        opacity={0.34}
        style={{
          position: 'absolute',
          bottom: -width * 0.35,
          left: -width * 0.3,
        }}
      />

      <View style={[styles.flex, { paddingBottom: props.insetBottom + 8 }]}>
        {chromeVisible ? (
          <StageTopBar
            props={props}
            tint={DISC_INK}
            circle
            circleBg={withAlpha(DISC_INK, 0.05)}
            circleBorder={withAlpha(DISC_INK, 0.14)}
          />
        ) : null}
        {!lyricsFocus ? (
          <View
            pointerEvents="none"
            style={[
              styles.discHero,
              {
                width: discSize,
                height: discSize,
                top: props.insetTop + 112,
                left: -discSize * 0.67,
              },
            ]}
          >
            <RotatingDisc
              artworkUri={track.artworkUri}
              title={track.title}
              size={discSize}
              playing={playing}
            />
          </View>
        ) : null}
        {chromeVisible ? (
          <View style={styles.discHeader}>
            <View style={styles.trackInfo}>
              <Text numberOfLines={1} style={[styles.discTitle, { fontSize: Math.round(25 * titleScale) }]}>
                {track.title}
              </Text>
              <Text numberOfLines={1} style={styles.discArtist}>
                {track.artist}
              </Text>
            </View>
          </View>
        ) : null}

        <View
          style={[
            styles.flex,
            styles.discLyricsWrap,
            lyricsFocus
              ? { paddingHorizontal: 12 }
              : { paddingLeft: discLeftPad, paddingRight: discRightPad },
          ]}
          onLayout={lyricArea.onLayout}
        >
          {lyricsFocus && props.onToggleImmersiveChrome ? (
            <ImmersiveTapLayer
              visible={chromeVisible}
              onPress={props.onToggleImmersiveChrome}
            />
          ) : null}
          {lines.length > 0 ? (
            <KineticLyrics
              lines={lines}
              activeIndex={activeLineIndex}
              maxWidth={
                lyricsFocus
                  ? width - 24
                  : width - discLeftPad - discRightPad
              }
              compact={compact}
              lyricColor={props.lyricColor}
              lyricScale={props.lyricScale}
              immersive={lyricsFocus}
              viewportHeight={lyricArea.height}
              lyricTone={lyricTone}
              onPressLine={line => props.onSeek(line.time)}
            />
          ) : (
            <LyricsPlaceholder
              loading={lyricsLoading}
              searching={props.lyricsSearching}
              onSearchLyrics={props.onSearchLyrics}
              color={DISC_ACTIVE}
              muted={DISC_ROSE}
              orbBg="rgba(108,27,47,0.08)"
              buttonBg="rgba(108,27,47,0.08)"
              buttonBorder="rgba(108,27,47,0.22)"
              buttonColor={DISC_ACTIVE}
            />
          )}
        </View>

        {chromeVisible ? (
          <View style={styles.discFooter}>
            <StageFooter
              props={props}
              compact={compact}
              tint={DISC_INK}
              muted={withAlpha(DISC_ROSE, 0.95)}
              activeTint={DISC_ACTIVE}
              playBg="#8A3346"
              playInk="#FFFFFF"
              playShadow="rgba(138,51,70,0.4)"
              sliderColor="#8A3346"
              trackColor="rgba(122,34,54,0.16)"
              thumbBorderColor="#FFF8F7"
              timeColor="rgba(92,31,44,0.62)"
              sideCircle={{
                backgroundColor: withAlpha(DISC_INK, 0.05),
                borderColor: withAlpha(DISC_INK, 0.12),
              }}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** 竖屏播放页入口：四套独立舞台，只由竖屏系统渲染。 */
export function PlayerStageView(props: PlayerLayoutProps) {
  // 沉浸模式控件自动隐藏：播放 3.5 秒后隐去，点击歌词区空白处唤出
  const playing = props.status === 'playing' || props.status === 'buffering';
  const chrome = useImmersiveChrome(props.lyricsFocus, playing);
  const stageProps: PlayerLayoutProps = {
    ...props,
    immersiveChromeVisible: chrome.visible,
    onToggleImmersiveChrome: chrome.toggle,
  };
  if (stageProps.layout === 'minimal') {
    return <MintTheme {...stageProps} />;
  }
  if (stageProps.layout === 'theater') {
    return <GlassTheme {...stageProps} />;
  }
  if (stageProps.layout === 'disc') {
    return <DiscTheme {...stageProps} />;
  }
  return <EditorialTheme {...stageProps} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  absoluteFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  fillImage: {
    width: '100%',
    height: '100%',
  },
  trackInfo: {
    flex: 1,
    marginLeft: 14,
    marginRight: 10,
  },

  /* 通用顶栏 */

  /* 通用播控 */

  /* 歌词公共：所有舞台都裁剪在各自安全窗口内，禁止穿模覆盖顶栏与播控 */
  /** 圆盘舞台外层：预留 3D 投影空间，但不得越出歌词安全窗口。 */
  /** 圆盘舞台：整块歌词绕竖轴向左倾斜，scaleX 补偿投影压缩，字号不变小。 */

  /* 空歌词 */

  /* 频谱、唱片 */
  /* 清透 */
  mintPortraitBody: {
    paddingHorizontal: 22,
  },
  mintHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
  },
  mintTitle: {
    color: MINT_INK,
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  mintArtist: {
    marginTop: 3,
    fontSize: 12.5,
    fontWeight: '500',
  },
  mintLyricsWrap: {
    paddingTop: 8,
    paddingBottom: 6,
  },
  mintFooter: {
    paddingHorizontal: 22,
  },

  /* 封面 */
  editorialHero: {
    width: '100%',
    overflow: 'hidden',
  },
  editorialHeroFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '62%',
  },
  editorialMetaRow: {
    position: 'absolute',
    left: 22,
    right: 22,
    bottom: 14,
  },
  editorialTitle: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  editorialArtist: {
    color: 'rgba(255,255,255,0.76)',
    fontSize: 12.5,
    marginTop: 3,
    fontWeight: '500',
  },
  editorialBody: {
    flex: 1,
    paddingHorizontal: 22,
    paddingTop: 10,
  },
  editorialFooter: {
    paddingTop: 4,
    paddingBottom: 2,
  },

  /* 液态玻璃 */
  glassRoot: {
    backgroundColor: '#0E0B20',
    overflow: 'hidden',
  },
  glassFallbackArt: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.42,
  },
  glassBeam: {
    position: 'absolute',
    width: 92,
    backgroundColor: 'rgba(255,255,255,0.06)',
    transform: [{ rotate: '22deg' }],
  },
  glassBeamThin: {
    width: 34,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  glassPortraitBody: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  stageCoverFrame: {
    padding: 3,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  glassTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  glassArtist: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12.5,
    marginTop: 3,
    fontWeight: '500',
  },
  glassPanel: {
    flex: 1,
    marginTop: 12,
    marginBottom: 6,
    borderRadius: 32,
    borderWidth: 1.2,
    borderColor: 'rgba(255,255,255,0.34)',
    backgroundColor: 'rgba(255,255,255,0.11)',
    overflow: 'hidden',
    paddingHorizontal: 16,
    paddingVertical: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 14 },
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
    backgroundColor: 'rgba(123,97,255,0.10)',
  },
  glassPanelInner: {
    position: 'absolute',
    top: 5,
    left: 5,
    right: 5,
    bottom: 5,
    borderRadius: 27,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  glassPanelEdge: {
    position: 'absolute',
    top: 0,
    left: 34,
    right: 34,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255,255,255,0.5)',
  },
  glassPanelBottomEdge: {
    position: 'absolute',
    bottom: 0,
    left: 50,
    right: 50,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  glassSpectrum: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 4,
  },
  glassNeonWave: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 2,
  },
  glassFooter: {
    paddingHorizontal: 22,
  },

  /* 圆盘 */
  discBottomFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '58%',
  },
  discHero: {
    position: 'absolute',
    zIndex: 0,
  },
  discHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 22,
    marginTop: 26,
    zIndex: 2,
  },
  discTitle: {
    color: DISC_INK,
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  discArtist: {
    color: withAlpha(DISC_ROSE, 0.95),
    fontSize: 12.5,
    marginTop: 3,
    fontWeight: '500',
  },
  discLyricsWrap: {
    paddingTop: 8,
    paddingBottom: 6,
    overflow: 'hidden',
    zIndex: 2,
  },
  discFooter: {
    paddingHorizontal: 22,
    zIndex: 3,
  },
});
