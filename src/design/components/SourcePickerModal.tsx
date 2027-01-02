import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import type { PluginSourceCandidate } from '../../core/plugins/pluginSource';
import { radius, space } from '../tokens';
import { useTheme } from '../theme';
import { Icon } from './Icon';

interface SourcePickerModalProps {
  visible: boolean;
  candidates: PluginSourceCandidate[];
  repoLabel?: string;
  installingPath?: string | null;
  onClose: () => void;
  onSelect: (candidate: PluginSourceCandidate) => void;
}

/** 仓库检测到多个音源脚本时，弹出列表供用户点选后直接拉取安装。 */
export function SourcePickerModal({
  visible,
  candidates,
  repoLabel,
  installingPath = null,
  onClose,
  onSelect,
}: SourcePickerModalProps) {
  const { colors, mode } = useTheme();
  const { width, height } = useWindowDimensions();
  const landscapeCompact = width > height && height < 520;
  const busy = Boolean(installingPath);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!busy) {
          onClose();
        }
      }}
    >
      <View style={styles.root}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="关闭弹窗"
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
          onPress={() => {
            if (!busy) {
              onClose();
            }
          }}
        />
        <View
          style={[
            styles.card,
            landscapeCompact
              ? { maxHeight: '94%', padding: space[14], width: '86%' }
              : null,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              shadowColor: colors.shadow,
              shadowOpacity: mode === 'dark' ? 0.5 : 0.18,
            },
          ]}
        >
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={[styles.title, { color: colors.text }]}>
                检测到 {candidates.length} 个音源
              </Text>
              {repoLabel ? (
                <Text
                  numberOfLines={1}
                  style={[styles.repo, { color: colors.textMuted }]}
                >
                  {repoLabel}
                </Text>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭"
              disabled={busy}
              hitSlop={8}
              onPress={onClose}
              style={[
                styles.close,
                { backgroundColor: colors.surfaceAlt },
                busy ? styles.dim : null,
              ]}
            >
              <Icon name="close" size={17} color={colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {candidates.map(candidate => {
              const installing = installingPath === candidate.path;
              const disabled = busy && !installing;
              return (
                <Pressable
                  key={candidate.path}
                  accessibilityRole="button"
                  accessibilityLabel={`导入音源 ${candidate.name}`}
                  disabled={busy}
                  onPress={() => onSelect(candidate)}
                  style={({ pressed }) => [
                    styles.row,
                    {
                      backgroundColor: pressed
                        ? colors.accentSoft
                        : colors.surfaceAlt,
                      borderColor: colors.border,
                    },
                    disabled ? styles.dim : null,
                  ]}
                >
                  <View
                    style={[
                      styles.rowIcon,
                      { backgroundColor: colors.accentSoft },
                    ]}
                  >
                    <Icon name="file" size={19} color={colors.accent} />
                  </View>
                  <View style={styles.rowText}>
                    <Text
                      numberOfLines={1}
                      style={[styles.name, { color: colors.text }]}
                    >
                      {candidate.name}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.path, { color: colors.textMuted }]}
                    >
                      {candidate.path}
                    </Text>
                  </View>
                  {installing ? (
                    <ActivityIndicator size="small" color={colors.accent} />
                  ) : (
                    <Icon
                      name="chevronRight"
                      size={18}
                      color={colors.textMuted}
                    />
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[24],
  },
  card: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '72%',
    borderRadius: radius[28],
    borderWidth: StyleSheet.hairlineWidth,
    padding: space[20],
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: space[16],
  },
  headerText: {
    flex: 1,
    marginRight: space[12],
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  repo: {
    marginTop: space[4],
    fontSize: 12,
  },
  close: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    flexGrow: 0,
  },
  listContent: {
    gap: space[10],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space[14],
    paddingVertical: space[12],
    borderRadius: radius[16],
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: radius[12],
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: space[12],
  },
  rowText: {
    flex: 1,
    marginRight: space[10],
  },
  name: {
    fontSize: 15,
    fontWeight: '600',
  },
  path: {
    marginTop: 2,
    fontSize: 12,
  },
  dim: {
    opacity: 0.45,
  },
});
