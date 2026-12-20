import { useMemo } from 'react';
import { usePennyStore } from '@/store/usePennyStore';
import {
  calculateCategoryBreakdown,
  calculateTrendSeries,
  generateFinancialInsights,
} from '@/services/finance/calculations';
import type { ChartRangeKey, CustomDateRange } from '@/types/models';
import { getMonthBounds, getTodayString } from '@/utils/dates';

export function useStatisticsData(
  rangeKey: ChartRangeKey,
  customRange?: CustomDateRange
) {
  const transactions = usePennyStore((s) => s.transactions);
  const categories = usePennyStore((s) => s.categories);
  const selectedMonth = usePennyStore((s) => s.selectedMonth);
  const selectedYear = usePennyStore((s) => s.selectedYear);
  const settings = usePennyStore((s) => s.settings);

  return useMemo(() => {
    const categoryBreakdown = calculateCategoryBreakdown(
      transactions,
      categories,
      selectedYear,
      selectedMonth,
      'expense'
    );
    const totalMonthSpendingMinor = categoryBreakdown.reduce((s, c) => s + c.totalMinor, 0);

    const today = new Date();
    const isCurrentMonth =
      selectedYear === today.getFullYear() && selectedMonth === today.getMonth() + 1;
    const referenceDate = isCurrentMonth
      ? getTodayString()
      : getMonthBounds(selectedYear, selectedMonth).endDate;

    const trend = calculateTrendSeries(transactions, rangeKey, referenceDate, customRange);
    const insights = generateFinancialInsights(
      transactions,
      categories,
      selectedYear,
      selectedMonth,
      settings.currencyCode,
      settings.locale
    );

    return {
      selectedYear,
      selectedMonth,
      categoryBreakdown,
      totalMonthSpendingMinor,
      trend,
      insights,
      settings,
    };
  }, [transactions, categories, selectedYear, selectedMonth, rangeKey, customRange, settings]);
}
