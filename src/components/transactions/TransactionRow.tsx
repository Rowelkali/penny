import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemePalette } from '@/hooks/useThemePalette';
import { FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/theme';
import type { TransactionWithDetails } from '@/types/models';
import { formatSignedCurrency } from '@/utils/currency';
import { AppIcon } from '@/components/common/AppIcon';

interface TransactionRowProps {
  transaction: TransactionWithDetails;
  currencyCode: string;
  locale: string;
  onPress: () => void;
}

export function TransactionRow({
  transaction,
  currencyCode,
  locale,
  onPress,
}: TransactionRowProps) {
  const palette = useThemePalette();
  const isIncome = transaction.type === 'income';

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: palette.cardBg,
          borderColor: palette.cardBorder,
          opacity: pressed ? 0.82 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.iconCircle,
          { backgroundColor: `${transaction.categoryColor}24` },
        ]}
      >
        <AppIcon
          name={transaction.categoryIcon}
          size={18}
          color={transaction.categoryColor}
        />
      </View>

      <View style={styles.mid}>
        <Text numberOfLines={1} style={[styles.title, { color: palette.primaryText }]}>
          {transaction.title}
        </Text>
        <Text numberOfLines={1} style={[styles.subtitle, { color: palette.secondaryText }]}>
          {transaction.categoryName} · {transaction.walletName}
        </Text>
      </View>

      <View style={styles.right}>
        <Text
          numberOfLines={1}
          style={[
            styles.amount,
            { color: isIncome ? palette.income : palette.expense },
          ]}
        >
          {formatSignedCurrency(transaction.amountMinor, transaction.type, currencyCode, locale)}
        </Text>
        <Text numberOfLines={1} style={[styles.typeBadge, { color: palette.secondaryText }]}>
          {isIncome ? 'Income' : 'Expense'}
        </Text>
      </View>

      <AppIcon name="chevron-right" size={16} color={palette.mutedText} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mid: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: FONT_FAMILY.semiBold,
    fontSize: FONT_SIZE.base,
  },
  subtitle: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.sm,
  },
  right: {
    alignItems: 'flex-end',
    gap: 2,
  },
  amount: {
    fontFamily: FONT_FAMILY.bold,
    fontSize: FONT_SIZE.base,
    fontVariant: ['tabular-nums'],
  },
  typeBadge: {
    fontFamily: FONT_FAMILY.regular,
    fontSize: FONT_SIZE.xs,
  },
});
