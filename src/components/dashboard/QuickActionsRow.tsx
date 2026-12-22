import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import { AppIcon } from '@/components/common/AppIcon';
import { AnimatedPressable } from '@/components/common/Motion';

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
        <AnimatedPressable
          key={action.key}
          scaleDown={0.93}
          haptic="selection"
          onPress={action.onPress}
          contentStyle={[
            styles.pill,
            {
              backgroundColor: palette.cardBg,
              borderColor: palette.cardBorder,
            },
          ]}
        >
          <View style={[styles.dot, { backgroundColor: action.iconBg }]}>
            <AppIcon name={action.icon} size={13} color={action.iconColor} strokeWidth={2.5} />
          </View>
          <Text style={[styles.label, { color: palette.primaryText }]}>{action.label}</Text>
        </AnimatedPressable>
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
