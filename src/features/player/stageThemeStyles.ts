import { StyleSheet } from 'react-native';
import { withAlpha } from '../../design/color';

/** 舞台样式共享的颜色常量（与四套舞台主题一致） */
export const MINT_INK = '#123D3A';
export const DISC_INK = '#5C1F2C';
export const DISC_ROSE = '#B97483';

export const styles = StyleSheet.create({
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
