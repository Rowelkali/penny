import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import { AppIcon } from '@/components/common/AppIcon';

export interface QuickActionItem {
  key: string;
  label: string;
  icon: string;
  iconBg: string;
  iconColor: string;
  onPress: () => void;
}

export function QuickActionsRow({ actions }: { actions: QuickActionItem[] }) {
  const palette = useThemePalette();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {actions.map((action) => (
        <Pressable
          key={action.key}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            action.onPress();
          }}
          style={({ pressed }) => [
            styles.pill,
            {
              backgroundColor: palette.cardBg,
              borderColor: palette.cardBorder,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <View style={[styles.dot, { backgroundColor: action.iconBg }]}>
            <AppIcon name={action.icon} size={13} color={action.iconColor} strokeWidth={2.5} />
          </View>
          <Text style={[styles.label, { color: palette.primaryText }]}>{action.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: SPACING.lg,
    gap: SPACING.xs,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  dot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.sm,
  },
});
