import { useMemo } from 'react';
import { usePennyStore } from '@/store/usePennyStore';
import { calculateBudgetUtilizations } from '@/services/finance/calculations';

export function useBudgetsData(year: number, month: number) {
  const budgets = usePennyStore((s) => s.budgets);
  const transactions = usePennyStore((s) => s.transactions);
  const categories = usePennyStore((s) => s.categories);

  return useMemo(() => {
    const items = calculateBudgetUtilizations(budgets, transactions, categories, year, month);
    const totalBudgetMinor = items.reduce((s, b) => s + b.amountMinor, 0);
    const totalSpentMinor = items.reduce((s, b) => s + b.spentMinor, 0);
    const totalRemainingMinor = totalBudgetMinor - totalSpentMinor;
    const overallPercent =
      totalBudgetMinor > 0 ? Math.round((totalSpentMinor / totalBudgetMinor) * 1000) / 10 : 0;

    return {
      items,
      totalBudgetMinor,
      totalSpentMinor,
      totalRemainingMinor,
      overallPercent,
      alertCount: items.filter((b) => b.status === 'warning' || b.status === 'exceeded').length,
    };
  }, [budgets, transactions, categories, year, month]);
}
