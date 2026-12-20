import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SHADOW, SPACING } from '@/theme';
import type { BudgetWithUtilization } from '@/types/models';
import { formatCurrency } from '@/utils/currency';
import { AppIcon } from '@/components/common/AppIcon';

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
        ? palette.primaryYellow
        : palette.income;
  const fillWidth = Math.max(0, Math.min(100, budget.utilizationPercent));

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
          <Text style={[styles.subtitle, { color: palette.secondaryText }]}>
            {Math.round(budget.utilizationPercent)}% utilized
            {budget.status === 'exceeded'
              ? ' · Over limit'
              : budget.status === 'warning'
                ? ' · Near limit'
                : ''}
          </Text>
        </View>

        <View style={styles.actions}>
          <Pressable
            onPress={onEdit}
            hitSlop={8}
            style={[styles.actionBtn, { backgroundColor: palette.elevatedSurface }]}
          >
            <AppIcon name="pencil" size={14} color={palette.primaryText} />
          </Pressable>
          <Pressable
            onPress={onDelete}
            hitSlop={8}
            style={[styles.actionBtn, { backgroundColor: palette.dangerBg }]}
          >
            <AppIcon name="trash-2" size={14} color={palette.expense} />
          </Pressable>
        </View>
      </View>

      {/* Progress Track */}
      <View style={[styles.track, { backgroundColor: palette.elevatedSurface }]}>
        <View
          style={[
            styles.fill,
            {
              width: `${fillWidth}%`,
              backgroundColor: barColor,
            },
          ]}
        />
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metric}>
          <Text style={[styles.metricLabel, { color: palette.secondaryText }]}>Budget</Text>
          <Text style={[styles.metricVal, { color: palette.primaryText }]}>
            {formatCurrency(budget.amountMinor, currencyCode, locale, { showDecimals: false })}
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
    gap: SPACING.md,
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
  subtitle: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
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
