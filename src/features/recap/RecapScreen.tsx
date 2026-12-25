import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibrary } from '../../core/library/LibraryProvider';
import { useCardTint } from '../../design/backdrop/cardTint';
import { withAlpha } from '../../design/color';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { CardDecor } from '../../design/components/CardDecor';
import { EmptyState } from '../../design/components/EmptyState';
import { Icon, type IconName } from '../../design/components/Icon';
import { PageHeader } from '../../design/components/PageHeader';
import { contentMaxWidth, radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';

const CHART_MAX_HEIGHT = 84;

export function RecapScreen() {
  const { colors } = useTheme();
  const cardTint = useCardTint();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { recap, history } = useLibrary();

  const maxDaily = Math.max(1, ...recap.daily.map(item => item.count));

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: colors.background, paddingTop: insets.top },
      ]}
    >
      <AmbientBackdrop intensity={0.6} />
      <PageHeader title="听歌回顾" onBack={navigation.pop} />
      {history.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState title="还没有听歌记录" />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.overviewRow}>
            {[
              {
                value: recap.totalPlays,
                label: '累计播放次数',
                icon: 'music' as IconName,
              },
              {
                value: recap.totalMinutes,
                label: '累计分钟',
                icon: 'timer' as IconName,
              },
            ].map(item => (
              <View
                key={item.label}
                style={[
                  styles.overviewCard,
                  {
                    backgroundColor: cardTint.wash,
                    borderColor: colors.border,
                  },
                ]}
              >
                <CardDecor borderRadius={radius[26]} blobSize={120} wash={0.55} />
                <View style={styles.overviewTop}>
                  <Text style={[styles.overviewValue, { color: colors.text }]}>
                    {item.value}
                  </Text>
                  <View
                    style={[
                      styles.overviewIcon,
                      { backgroundColor: withAlpha(cardTint.ink, 0.16) },
                    ]}
                  >
                    <Icon name={item.icon} size={18} color={cardTint.ink} />
                  </View>
                </View>
                <Text
                  style={[styles.overviewLabel, { color: colors.textMuted }]}
                >
                  {item.label}
                </Text>
              </View>
            ))}
          </View>

          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            最近七天
          </Text>
          <View
            style={[
              styles.chartCard,
              { backgroundColor: cardTint.wash, borderColor: colors.border },
            ]}
          >
            <CardDecor borderRadius={radius[24]} blobSize={150} wash={0.55} />
            <View style={styles.chartRow}>
              {recap.daily.map((day, index) => {
                const height =
                  day.count === 0
                    ? 4
                    : Math.max(
                        10,
                        Math.round((day.count / maxDaily) * CHART_MAX_HEIGHT),
                      );
                return (
                  <View key={`${day.label}-${index}`} style={styles.chartCol}>
                    <Text
                      style={[styles.chartCount, { color: colors.textMuted }]}
                    >
                      {day.count > 0 ? day.count : ''}
                    </Text>
                    <View
                      style={[
                        styles.chartBarTrack,
                        { backgroundColor: colors.surfaceAlt },
                      ]}
                    >
                      <View
                        style={[
                          styles.chartBar,
                          {
                            height,
                            backgroundColor:
                              day.count > 0 ? cardTint.ink : colors.border,
                          },
                        ]}
                      />
                    </View>
                    <Text
                      style={[styles.chartLabel, { color: colors.textMuted }]}
                    >
                      {day.label}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>

          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            最常听的歌
          </Text>
          <View
            style={[
              styles.listCard,
              { backgroundColor: cardTint.wash, borderColor: colors.border },
            ]}
          >
            <CardDecor borderRadius={radius[24]} blobSize={160} wash={0.55} />
            {recap.topTracks.map((item, index) => (
              <View
                key={item.key}
                style={[
                  styles.rankRow,
                  index === 0 ? null : { borderTopColor: colors.border },
                  index === 0 ? styles.firstRow : styles.borderedRow,
                ]}
              >
                <View
                  style={[
                    styles.rankBadge,
                    {
                      backgroundColor:
                        index === 0 ? cardTint.ink : withAlpha(cardTint.ink, 0.16),
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.rankIndex,
                      { color: index === 0 ? colors.onAccent : cardTint.ink },
                    ]}
                  >
                    {index + 1}
                  </Text>
                </View>
                <View style={styles.rankInfo}>
                  <Text
                    numberOfLines={1}
                    style={[styles.rankTitle, { color: colors.text }]}
                  >
                    {item.title}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.rankSub, { color: colors.textMuted }]}
                  >
                    {item.subtitle}
                  </Text>
                </View>
                <Text style={[styles.rankCount, { color: colors.textMuted }]}>
                  {item.count} 次
                </Text>
              </View>
            ))}
          </View>

          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            最常听的歌手
          </Text>
          <View
            style={[
              styles.listCard,
              { backgroundColor: cardTint.wash, borderColor: colors.border },
            ]}
          >
            <CardDecor borderRadius={radius[24]} blobSize={160} wash={0.55} />
            {recap.topArtists.map((item, index) => (
              <View
                key={item.key}
                style={[
                  styles.rankRow,
                  index === 0 ? styles.firstRow : styles.borderedRow,
                  index === 0 ? null : { borderTopColor: colors.border },
                ]}
              >
                <View
                  style={[
                    styles.rankBadge,
                    {
                      backgroundColor:
                        index === 0 ? cardTint.ink : withAlpha(cardTint.ink, 0.16),
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.rankIndex,
                      { color: index === 0 ? colors.onAccent : cardTint.ink },
                    ]}
                  >
                    {index + 1}
                  </Text>
                </View>
                <View style={styles.rankInfo}>
                  <Text
                    numberOfLines={1}
                    style={[styles.rankTitle, { color: colors.text }]}
                  >
                    {item.title}
                  </Text>
                </View>
                <Text style={[styles.rankCount, { color: colors.textMuted }]}>
                  {item.count} 次
                </Text>
              </View>
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: space[20],
    paddingBottom: space[32],
    // Android 16 大屏（平板 / 折叠屏展开）下限制内容宽度并居中，避免卡片横向拉满变形
    width: '100%',
    maxWidth: contentMaxWidth,
    alignSelf: 'center',
  },
  overviewRow: {
    flexDirection: 'row',
    gap: space[12],
    marginTop: space[8],
  },
  overviewCard: {
    flex: 1,
    padding: space[18],
    borderRadius: radius[26],
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 5,
  },
  overviewTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  overviewValue: {
    fontSize: 30,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  overviewIcon: {
    width: 36,
    height: 36,
    borderRadius: radius[12],
    alignItems: 'center',
    justifyContent: 'center',
  },
  overviewLabel: {
    marginTop: space[8],
    fontSize: 12,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginTop: space[26],
    marginBottom: space[12],
  },
  chartCard: {
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[14],
    paddingVertical: space[18],
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  chartCol: {
    flex: 1,
    alignItems: 'center',
  },
  chartCount: {
    fontSize: 12,
    height: 16,
    fontVariant: ['tabular-nums'],
  },
  chartBarTrack: {
    width: 20,
    height: CHART_MAX_HEIGHT,
    borderRadius: radius.full,
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginVertical: space[4],
    overflow: 'hidden',
  },
  chartBar: {
    width: 20,
    borderRadius: radius.full,
  },
  chartLabel: {
    fontSize: 12,
  },
  listCard: {
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[18],
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space[12],
    minHeight: 60,
  },
  firstRow: {
    borderTopWidth: 0,
  },
  borderedRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rankBadge: {
    width: 28,
    height: 28,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: space[12],
  },
  rankIndex: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  rankInfo: {
    flex: 1,
    marginRight: space[12],
  },
  rankTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  rankSub: {
    marginTop: 2,
    fontSize: 12,
  },
  rankCount: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
});
