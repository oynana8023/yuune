import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibrary } from '../../core/library/LibraryProvider';
import { EmptyState } from '../../design/components/EmptyState';
import { PageHeader } from '../../design/components/PageHeader';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';

const CHART_MAX_HEIGHT = 84;

export function RecapScreen() {
  const { colors } = useTheme();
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
      <PageHeader
        title="听歌回顾"
        subtitle="仅保存在本机的播放统计"
        onBack={navigation.pop}
      />
      {history.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            title="还没有听歌记录"
            description="播放几首歌后，这里会出现你的本地听歌回顾：最常听的歌、常听的歌手和最近七天的节奏"
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.overviewRow}>
            <View
              style={[
                styles.overviewCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.overviewValue, { color: colors.accent }]}>
                {recap.totalPlays}
              </Text>
              <Text style={[styles.overviewLabel, { color: colors.textMuted }]}>
                累计播放次数
              </Text>
            </View>
            <View
              style={[
                styles.overviewCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.overviewValue, { color: colors.accent }]}>
                {recap.totalMinutes}
              </Text>
              <Text style={[styles.overviewLabel, { color: colors.textMuted }]}>
                累计分钟
              </Text>
            </View>
          </View>

          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            最近七天
          </Text>
          <View
            style={[
              styles.chartCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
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
                              day.count > 0
                                ? colors.accent
                                : colors.border,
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
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {recap.topTracks.map((item, index) => (
              <View
                key={item.key}
                style={[
                  styles.rankRow,
                  index === 0 ? null : { borderTopColor: colors.border },
                  index === 0 ? styles.firstRow : styles.borderedRow,
                ]}
              >
                <Text style={[styles.rankIndex, { color: colors.accent }]}>
                  {index + 1}
                </Text>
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
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {recap.topArtists.map((item, index) => (
              <View
                key={item.key}
                style={[
                  styles.rankRow,
                  index === 0 ? styles.firstRow : styles.borderedRow,
                  index === 0 ? null : { borderTopColor: colors.border },
                ]}
              >
                <Text style={[styles.rankIndex, { color: colors.accent }]}>
                  {index + 1}
                </Text>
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

          <Text style={[styles.footnote, { color: colors.textMuted }]}>
            所有统计都在本机计算与保存，不上传任何数据。
          </Text>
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
  },
  overviewRow: {
    flexDirection: 'row',
    gap: space[12],
    marginTop: space[8],
  },
  overviewCard: {
    flex: 1,
    padding: space[16],
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
  },
  overviewValue: {
    fontSize: 28,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  overviewLabel: {
    marginTop: space[4],
    fontSize: 12,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginTop: space[24],
    marginBottom: space[12],
  },
  chartCard: {
    borderRadius: radius[16],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[12],
    paddingVertical: space[16],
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
    fontSize: 10,
    height: 14,
    fontVariant: ['tabular-nums'],
  },
  chartBarTrack: {
    width: 18,
    height: CHART_MAX_HEIGHT,
    borderRadius: radius.full,
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginVertical: space[4],
    overflow: 'hidden',
  },
  chartBar: {
    width: 18,
    borderRadius: radius.full,
  },
  chartLabel: {
    fontSize: 11,
  },
  listCard: {
    borderRadius: radius[16],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[16],
  },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space[12],
    minHeight: 54,
  },
  firstRow: {
    borderTopWidth: 0,
  },
  borderedRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rankIndex: {
    width: 24,
    fontSize: 15,
    fontWeight: '700',
  },
  rankInfo: {
    flex: 1,
    marginRight: space[12],
  },
  rankTitle: {
    fontSize: 14,
    fontWeight: '500',
  },
  rankSub: {
    marginTop: 2,
    fontSize: 12,
  },
  rankCount: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  footnote: {
    marginTop: space[24],
    fontSize: 11,
    textAlign: 'center',
  },
});
