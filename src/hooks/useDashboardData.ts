import { useMemo } from 'react';
import { usePennyStore } from '@/store/usePennyStore';
import {
  calculateAllWalletBalances,
  calculateBalanceComparison,
  calculateBudgetUtilizations,
  calculateOverallSafeToSpend,
} from '@/services/finance/calculations';
import type { TransactionWithDetails } from '@/types/models';
import { formatRelativeGroupHeader, getTodayString } from '@/utils/dates';

export interface GroupedTransactionSection {
  title: string;
  dateKey: string;
  totalMinor: number;
  data: TransactionWithDetails[];
}

export function useDashboardData() {
  const wallets = usePennyStore((s) => s.wallets);
  const categories = usePennyStore((s) => s.categories);
  const transactions = usePennyStore((s) => s.transactions);
  const transactionsWithDetails = usePennyStore((s) => s.transactionsWithDetails);
  const transfers = usePennyStore((s) => s.transfers);
  const recurringRules = usePennyStore((s) => s.recurringRules);
  const budgets = usePennyStore((s) => s.budgets);
  const settings = usePennyStore((s) => s.settings);

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const todayStr = getTodayString();

  return useMemo(() => {
    const activeWallets = wallets.filter((w) => !w.isArchived);
    const walletBalances = calculateAllWalletBalances(activeWallets, transactions, transfers);
    const balanceSummary = calculateBalanceComparison(
      wallets,
      transactions,
      currentYear,
      currentMonth,
      transfers
    );
    const currentMonthBudgets = calculateBudgetUtilizations(
      budgets,
      transactions,
      categories,
      currentYear,
      currentMonth,
      todayStr
    );
    const budgetAlerts = currentMonthBudgets.filter(
      (b) => b.status === 'warning' || b.status === 'exceeded'
    );
    const safeToSpend = calculateOverallSafeToSpend(currentMonthBudgets);
    const dueRecurringCount = recurringRules.filter(
      (r) => r.isActive && r.nextDueDate <= todayStr
    ).length;

    // Group latest 8 transactions by date for dashboard display
    const recent = transactionsWithDetails.slice(0, 8);
    const sectionMap = new Map<string, TransactionWithDetails[]>();
    for (const tx of recent) {
      const list = sectionMap.get(tx.transactionDate) ?? [];
      list.push(tx);
      sectionMap.set(tx.transactionDate, list);
    }

    const recentSections: GroupedTransactionSection[] = Array.from(sectionMap.entries()).map(
      ([dateKey, items]) => {
        const net = items.reduce(
          (sum, t) => sum + (t.type === 'income' ? t.amountMinor : -t.amountMinor),
          0
        );
        return {
          title: formatRelativeGroupHeader(dateKey),
          dateKey,
          totalMinor: net,
          data: items,
        };
      }
    );

    const recentExpenseTotalMinor = recent
      .filter((t) => t.type === 'expense')
      .reduce((sum, t) => sum + t.amountMinor, 0);

    return {
      settings,
      currentYear,
      currentMonth,
      activeWallets,
      walletBalances,
      balanceSummary,
      recentTransactions: recent,
      recentSections,
      recentExpenseTotalMinor,
      totalTransactionCount: transactions.length,
      alertCount: budgetAlerts.length,
      budgetAlerts,
      safeToSpend,
      dueRecurringCount,
    };
  }, [
    wallets,
    categories,
    transactions,
    transactionsWithDetails,
    transfers,
    recurringRules,
    budgets,
    settings,
    currentYear,
    currentMonth,
    todayStr,
  ]);
}
