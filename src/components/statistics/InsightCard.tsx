import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { FinancialInsight } from '@/types/models';
import { AppIcon } from '@/components/common/AppIcon';

export function InsightCard({ insight }: { insight: FinancialInsight }) {
  const palette = useThemePalette();

  return (
    <View
      style={[
        styles.card,
        SHADOW.card,
        { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
      ]}
    >
      <View style={[styles.iconBadge, { backgroundColor: palette.secondaryBg }]}>
        <AppIcon name={insight.icon} size={17} color={insight.accentColor} />
      </View>
      <Text style={[styles.message, { color: palette.primaryText }]}>
        {insight.message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.md,
    minHeight: 118,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  message: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.sm,
    lineHeight: 19,
  },
});
