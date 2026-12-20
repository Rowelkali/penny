import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { BalanceComparison } from '@/types/models';
import { formatCurrency } from '@/utils/currency';
import { AppIcon } from '@/components/common/AppIcon';

interface BalanceHeroCardProps {
  summary: BalanceComparison;
  currencyCode: string;
  locale: string;
}

export function BalanceHeroCard({ summary, currencyCode, locale }: BalanceHeroCardProps) {
  const palette = useThemePalette();
  const isPositiveDelta = summary.balanceDeltaMinor >= 0;

  return (
    <View
      style={[
        styles.card,
        SHADOW.card,
        { backgroundColor: palette.primaryYellow },
      ]}
    >
      <Text style={[styles.eyebrow, { color: palette.onYellow }]}>Total Balance</Text>

      <Text
        adjustsFontSizeToFit
        numberOfLines={1}
        minimumFontScale={0.55}
        style={[styles.heroAmount, { color: palette.onYellow }]}
      >
        {formatCurrency(summary.totalBalanceMinor, currencyCode, locale)}
      </Text>

      {/* Net change pill matching reference Screen 1 */}
      <View style={[styles.deltaPill, { backgroundColor: palette.heroBadgeBg }]}>
        <AppIcon
          name={isPositiveDelta ? 'trending-up' : 'trending-down'}
          size={13}
          color={isPositiveDelta ? palette.heroBadgeIncome : palette.heroBadgeExpense}
        />
        <Text
          numberOfLines={1}
          style={[
            styles.deltaText,
            { color: isPositiveDelta ? palette.heroBadgeIncome : palette.heroBadgeExpense },
          ]}
        >
          {formatCurrency(Math.abs(summary.balanceDeltaMinor), currencyCode, locale, {
            showDecimals: false,
          })}
        </Text>
        <Text style={[styles.deltaSub, { color: palette.heroBadgeSubText }]}>this month</Text>
      </View>

      {/* Income & Expenses Row */}
      <View style={styles.metricsRow}>
        <View style={styles.metricCol}>
          <View style={[styles.metricIcon, { backgroundColor: palette.income }]}>
            <AppIcon name="arrow-down" size={16} color={palette.onYellow} strokeWidth={2.5} />
          </View>
          <View style={styles.metricCopy}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={[styles.metricAmount, { color: palette.onYellow }]}
            >
              +{formatCurrency(summary.currentMonthIncomeMinor, currencyCode, locale, {
                showDecimals: false,
              })}
            </Text>
            <Text style={[styles.metricLabel, { color: palette.onYellowMuted }]}>Total Income</Text>
          </View>
        </View>

        <View style={[styles.vDivider, { backgroundColor: 'rgba(17, 26, 46, 0.14)' }]} />

        <View style={styles.metricCol}>
          <View style={[styles.metricIcon, { backgroundColor: palette.expense }]}>
            <AppIcon name="arrow-up" size={16} color={palette.white} strokeWidth={2.5} />
          </View>
          <View style={styles.metricCopy}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={[styles.metricAmount, { color: palette.onYellow }]}
            >
              -{formatCurrency(summary.currentMonthExpenseMinor, currencyCode, locale, {
                showDecimals: false,
              })}
            </Text>
            <Text style={[styles.metricLabel, { color: palette.onYellowMuted }]}>Total Expenses</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.xxl,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xl,
    alignItems: 'center',
  },
  eyebrow: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.md,
    opacity: 0.78,
    marginBottom: 4,
  },
  heroAmount: {
    fontFamily: FONT_FAMILY.extraBold,
    fontSize: FONT_SIZE.hero,
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
    width: '100%',
    textAlign: 'center',
  },
  deltaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    marginTop: SPACING.xs,
    marginBottom: SPACING.lg,
  },
  deltaText: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.sm,
    fontVariant: ['tabular-nums'],
  },
  deltaSub: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  metricCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  metricIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricCopy: {
    flexShrink: 1,
  },
  metricAmount: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
    fontVariant: ['tabular-nums'],
  },
  metricLabel: {
    fontFamily: FONT_FAMILY.medium,
    fontSize: FONT_SIZE.xs,
    marginTop: 1,
  },
  vDivider: {
    width: 1,
    height: 30,
  },
});
