import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { CategoryBreakdownItem } from '@/types/models';
import { formatCurrency } from '@/utils/currency';
import { AppIcon } from '@/components/common/AppIcon';
import { AnimatedPressable } from '@/components/common/Motion';
import { MiniProgressRing } from '@/components/charts/MiniProgressRing';

interface CategoryGridCardProps {
  item: CategoryBreakdownItem;
  currencyCode: string;
  locale: string;
  onPress: () => void;
}

export function CategoryGridCard({
  item,
  currencyCode,
  locale,
  onPress,
}: CategoryGridCardProps) {
  const palette = useThemePalette();
  const hasTrend = item.momChangePercent !== null;
  const isIncrease = (item.momChangePercent ?? 0) > 0;

  return (
    <AnimatedPressable
      onPress={onPress}
      scaleDown={0.955}
      haptic="selection"
      style={styles.cardFlex}
      contentStyle={[
        styles.card,
        SHADOW.card,
        {
          backgroundColor: palette.cardBg,
          borderColor: palette.cardBorder,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={[styles.iconWrap, { backgroundColor: `${item.color}24` }]}>
          <AppIcon name={item.icon} size={17} color={item.color} />
        </View>
        <View style={styles.titleCol}>
          <Text numberOfLines={1} style={[styles.name, { color: palette.primaryText }]}>
            {item.name}
          </Text>
          <Text numberOfLines={1} style={[styles.count, { color: palette.secondaryText }]}>
            {item.transactionCount} {item.transactionCount === 1 ? 'Transaction' : 'Transactions'}
          </Text>
        </View>
      </View>

      <View style={styles.bottomRow}>
        <View style={styles.amountCol}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            style={[styles.amount, { color: palette.primaryText }]}
          >
            -{formatCurrency(item.totalMinor, currencyCode, locale)}
          </Text>
          {hasTrend ? (
            <View style={styles.trendRow}>
              <AppIcon
                name={isIncrease ? 'trending-up' : 'trending-down'}
                size={12}
                color={isIncrease ? palette.expense : palette.income}
              />
              <Text
                style={[
                  styles.trendText,
                  { color: isIncrease ? palette.expense : palette.income },
                ]}
              >
                {Math.abs(item.momChangePercent ?? 0).toFixed(1)}%
              </Text>
            </View>
          ) : (
            <Text style={[styles.trendText, { color: palette.mutedText }]}>This month</Text>
          )}
        </View>

        <MiniProgressRing percentage={item.percentage} color={item.color} />
      </View>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  cardFlex: {
    flex: 1,
  },
  card: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.md,
    justifyContent: 'space-between',
    minHeight: 126,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginBottom: SPACING.md,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCol: {
    flex: 1,
    gap: 1,
  },
  name: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.base,
  },
  count: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
  },
  amountCol: {
    flex: 1,
    gap: 3,
  },
  amount: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
    fontVariant: ['tabular-nums'],
  },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  trendText: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
    fontVariant: ['tabular-nums'],
  },
});
