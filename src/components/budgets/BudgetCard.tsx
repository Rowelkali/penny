import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { BudgetWithUtilization } from '@/types/models';
import { formatCurrency } from '@/utils/currency';
import { AppIcon } from '@/components/common/AppIcon';
import { AnimatedPressable } from '@/components/common/Motion';

interface BudgetCardProps {
  budget: BudgetWithUtilization;
  currencyCode: string;
  locale: string;
  onEdit: () => void;
  onDelete: () => void;
}

export function BudgetCard({
  budget,
  currencyCode,
  locale,
  onEdit,
  onDelete,
}: BudgetCardProps) {
  const palette = useThemePalette();
  const barColor =
    budget.status === 'exceeded'
      ? palette.expense
      : budget.status === 'warning'
        ? palette.warning
        : palette.income;
  const fillWidth = Math.max(0, Math.min(100, budget.utilizationPercent));
  const animatedFill = useSharedValue(0);

  useEffect(() => {
    animatedFill.value = withTiming(fillWidth, {
      duration: 550,
      easing: Easing.out(Easing.cubic),
    });
  }, [animatedFill, fillWidth]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${animatedFill.value}%`,
  }));

  return (
    <View
      style={[
        styles.card,
        SHADOW.card,
        { backgroundColor: palette.cardBg, borderColor: palette.cardBorder },
      ]}
    >
      <View style={styles.topRow}>
        <View style={[styles.iconWrap, { backgroundColor: `${budget.categoryColor}24` }]}>
          <AppIcon name={budget.categoryIcon} size={18} color={budget.categoryColor} />
        </View>
        <View style={styles.titleCol}>
          <Text style={[styles.title, { color: palette.primaryText }]}>
            {budget.categoryName} Budget
          </Text>
          <View style={styles.subtitleRow}>
            <Text style={[styles.subtitle, { color: palette.secondaryText }]}>
              {Math.round(budget.utilizationPercent)}% utilized
              {budget.status === 'exceeded'
                ? ' · Over limit'
                : budget.status === 'warning'
                  ? ' · Near limit'
                  : ''}
            </Text>
            {budget.rolloverMinor > 0 && (
              <View style={[styles.rolloverPill, { backgroundColor: palette.incomeBg }]}>
                <Text style={[styles.rolloverText, { color: palette.income }]}>
                  +{formatCurrency(budget.rolloverMinor, currencyCode, locale, { showDecimals: false })} rolled over
                </Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.actions}>
          <AnimatedPressable
            onPress={onEdit}
            scaleDown={0.86}
            hitSlop={8}
            contentStyle={[styles.actionBtn, { backgroundColor: palette.elevatedSurface }]}
          >
            <AppIcon name="pencil" size={14} color={palette.primaryText} />
          </AnimatedPressable>
          <AnimatedPressable
            onPress={onDelete}
            scaleDown={0.86}
            hitSlop={8}
            contentStyle={[styles.actionBtn, { backgroundColor: palette.dangerBg }]}
          >
            <AppIcon name="trash-2" size={14} color={palette.expense} />
          </AnimatedPressable>
        </View>
      </View>

      {/* Animated Progress Track */}
      <View style={[styles.track, { backgroundColor: palette.elevatedSurface }]}>
        <Animated.View
          style={[
            styles.fill,
            { backgroundColor: barColor },
            fillStyle,
          ]}
        />
      </View>

      {/* Daily Safe-to-Spend Pace Indicator */}
      {budget.daysRemainingInMonth > 0 && (
        <View style={[styles.paceStrip, { backgroundColor: palette.cardBgMuted }]}>
          <AppIcon
            name={budget.remainingMinor > 0 ? 'clock' : 'alert-triangle'}
            size={13}
            color={budget.remainingMinor > 0 ? palette.accentText : palette.expense}
          />
          <Text
            style={[
              styles.paceText,
              { color: budget.remainingMinor > 0 ? palette.primaryText : palette.expense },
            ]}
          >
            {budget.remainingMinor > 0
              ? `Safe to spend: ${formatCurrency(budget.safeToSpendPerDayMinor, currencyCode, locale, { showDecimals: false })}/day · ${budget.daysRemainingInMonth}d left`
              : `Limit reached · ${budget.daysRemainingInMonth}d left`}
          </Text>
        </View>
      )}

      <View style={styles.metricsRow}>
        <View style={styles.metric}>
          <Text style={[styles.metricLabel, { color: palette.secondaryText }]}>
            {budget.rolloverMinor > 0 ? 'Effective' : 'Budget'}
          </Text>
          <Text style={[styles.metricVal, { color: palette.primaryText }]}>
            {formatCurrency(budget.effectiveBudgetMinor, currencyCode, locale, { showDecimals: false })}
          </Text>
        </View>
        <View style={styles.metric}>
          <Text style={[styles.metricLabel, { color: palette.secondaryText }]}>Spent</Text>
          <Text style={[styles.metricVal, { color: barColor }]}>
            {formatCurrency(budget.spentMinor, currencyCode, locale, { showDecimals: false })}
          </Text>
        </View>
        <View style={[styles.metric, { alignItems: 'flex-end' }]}>
          <Text style={[styles.metricLabel, { color: palette.secondaryText }]}>
            {budget.remainingMinor >= 0 ? 'Remaining' : 'Overspent'}
          </Text>
          <Text
            style={[
              styles.metricVal,
              { color: budget.remainingMinor >= 0 ? palette.income : palette.expense },
            ]}
          >
            {formatCurrency(Math.abs(budget.remainingMinor), currencyCode, locale, {
              showDecimals: false,
            })}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.sm + 2,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCol: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.base,
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  subtitle: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
  rolloverPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  rolloverText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: 10,
  },
  actions: {
    flexDirection: 'row',
    gap: 6,
  },
  actionBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: {
    height: 8,
    borderRadius: RADIUS.pill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: RADIUS.pill,
  },
  paceStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.md,
  },
  paceText: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.xs,
    fontVariant: ['tabular-nums'],
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  metric: {
    gap: 2,
  },
  metricLabel: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
  metricVal: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.md,
    fontVariant: ['tabular-nums'],
  },
});
