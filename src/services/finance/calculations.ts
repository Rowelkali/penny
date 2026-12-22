import type {
  BalanceComparison,
  Budget,
  BudgetWithUtilization,
  Category,
  CategoryBreakdownItem,
  ChartRangeKey,
  CustomDateRange,
  FinancialInsight,
  FinancialReport,
  PeriodSummary,
  RecurringFrequency,
  ReportGrouping,
  ReportPeriodRow,
  SavingsGoal,
  SavingsGoalWithProgress,
  Transaction,
  TrendBucket,
  TrendSeriesResult,
  Wallet,
  WalletTransfer,
  WalletWithBalance,
  WeekStartDay,
} from '@/types/models';
import { formatCurrency } from '@/utils/currency';
import {
  addDays,
  diffDaysInclusive,
  formatMonthYear,
  formatShortMonthDay,
  getDaysInMonth,
  getMonthBounds,
  getMonthName,
  getPreviousMonth,
  getShortDayName,
  getTodayString,
  getWeekStart,
  parseLocalDate,
  toLocalDateString,
} from '@/utils/dates';

/**
 * Pure, side-effect-free centralized financial calculation engine.
 * All monetary amounts are integer minor units (centavos).
 */

export function calculateWalletBalance(
  wallet: Wallet,
  transactions: readonly Transaction[],
  transfers: readonly WalletTransfer[] = []
): number {
  let balance = wallet.openingBalanceMinor;
  for (const tx of transactions) {
    if (tx.walletId !== wallet.id) continue;
    if (tx.type === 'income') {
      balance += tx.amountMinor;
    } else {
      balance -= tx.amountMinor;
    }
  }
  for (const trf of transfers) {
    if (trf.fromWalletId === wallet.id) {
      balance -= trf.amountMinor + trf.feeMinor;
    }
    if (trf.toWalletId === wallet.id) {
      balance += trf.amountMinor;
    }
  }
  return balance;
}

export function calculateAllWalletBalances(
  wallets: readonly Wallet[],
  transactions: readonly Transaction[],
  transfers: readonly WalletTransfer[] = []
): WalletWithBalance[] {
  const deltaByWallet = new Map<string, number>();
  const countByWallet = new Map<string, number>();

  for (const tx of transactions) {
    const prevDelta = deltaByWallet.get(tx.walletId) ?? 0;
    const signed = tx.type === 'income' ? tx.amountMinor : -tx.amountMinor;
    deltaByWallet.set(tx.walletId, prevDelta + signed);
    countByWallet.set(tx.walletId, (countByWallet.get(tx.walletId) ?? 0) + 1);
  }

  for (const trf of transfers) {
    deltaByWallet.set(
      trf.fromWalletId,
      (deltaByWallet.get(trf.fromWalletId) ?? 0) - (trf.amountMinor + trf.feeMinor)
    );
    deltaByWallet.set(
      trf.toWalletId,
      (deltaByWallet.get(trf.toWalletId) ?? 0) + trf.amountMinor
    );
  }

  return wallets.map((wallet) => ({
    ...wallet,
    balanceMinor: wallet.openingBalanceMinor + (deltaByWallet.get(wallet.id) ?? 0),
    transactionCount: countByWallet.get(wallet.id) ?? 0,
  }));
}

export function calculateTotalBalance(
  wallets: readonly Wallet[],
  transactions: readonly Transaction[],
  transfers: readonly WalletTransfer[] = []
): number {
  const activeIds = new Set<string>();
  let total = 0;

  for (const wallet of wallets) {
    if (wallet.isArchived) continue;
    activeIds.add(wallet.id);
    total += wallet.openingBalanceMinor;
  }

  for (const tx of transactions) {
    if (!activeIds.has(tx.walletId)) continue;
    total += tx.type === 'income' ? tx.amountMinor : -tx.amountMinor;
  }

  for (const trf of transfers) {
    if (activeIds.has(trf.fromWalletId)) {
      total -= trf.amountMinor + trf.feeMinor;
    }
    if (activeIds.has(trf.toWalletId)) {
      total += trf.amountMinor;
    }
  }

  return total;
}

export function calculatePeriodSummary(
  transactions: readonly Transaction[],
  startDate: string,
  endDate: string
): PeriodSummary {
  let totalIncomeMinor = 0;
  let totalExpenseMinor = 0;
  let transactionCount = 0;

  for (const tx of transactions) {
    if (tx.transactionDate < startDate || tx.transactionDate > endDate) continue;
    transactionCount += 1;
    if (tx.type === 'income') {
      totalIncomeMinor += tx.amountMinor;
    } else {
      totalExpenseMinor += tx.amountMinor;
    }
  }

  const netSavingsMinor = totalIncomeMinor - totalExpenseMinor;
  const savingsRatePercent =
    totalIncomeMinor > 0 ? Math.round((netSavingsMinor / totalIncomeMinor) * 1000) / 10 : null;

  return {
    totalIncomeMinor,
    totalExpenseMinor,
    netSavingsMinor,
    savingsRatePercent,
    transactionCount,
  };
}

export function calculatePercentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

export function calculateBalanceComparison(
  wallets: readonly Wallet[],
  transactions: readonly Transaction[],
  year: number,
  month: number,
  transfers: readonly WalletTransfer[] = []
): BalanceComparison {
  const totalBalanceMinor = calculateTotalBalance(wallets, transactions, transfers);
  const currentBounds = getMonthBounds(year, month);
  const prev = getPreviousMonth(year, month);
  const prevBounds = getMonthBounds(prev.year, prev.month);

  const currentSummary = calculatePeriodSummary(transactions, currentBounds.startDate, currentBounds.endDate);
  const prevSummary = calculatePeriodSummary(transactions, prevBounds.startDate, prevBounds.endDate);

  // Net cash-flow delta of current month vs previous month
  const balanceDeltaMinor = currentSummary.netSavingsMinor;
  const balanceDeltaPercent = calculatePercentChange(
    currentSummary.netSavingsMinor,
    prevSummary.netSavingsMinor
  );

  return {
    totalBalanceMinor,
    currentMonthIncomeMinor: currentSummary.totalIncomeMinor,
    currentMonthExpenseMinor: currentSummary.totalExpenseMinor,
    currentMonthNetMinor: currentSummary.netSavingsMinor,
    previousMonthNetMinor: prevSummary.netSavingsMinor,
    balanceDeltaMinor,
    balanceDeltaPercent,
  };
}

export function calculateCategoryBreakdown(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  year: number,
  month: number,
  type: 'expense' | 'income' = 'expense'
): CategoryBreakdownItem[] {
  const currentBounds = getMonthBounds(year, month);
  const prev = getPreviousMonth(year, month);
  const prevBounds = getMonthBounds(prev.year, prev.month);

  const categoryMap = new Map<string, Category>();
  for (const cat of categories) {
    categoryMap.set(cat.id, cat);
  }

  const currentAgg = new Map<string, { total: number; count: number }>();
  const prevAgg = new Map<string, number>();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (tx.type !== type) continue;
    if (tx.transactionDate >= currentBounds.startDate && tx.transactionDate <= currentBounds.endDate) {
      const existing = currentAgg.get(tx.categoryId) ?? { total: 0, count: 0 };
      existing.total += tx.amountMinor;
      existing.count += 1;
      currentAgg.set(tx.categoryId, existing);
      grandTotal += tx.amountMinor;
    } else if (tx.transactionDate >= prevBounds.startDate && tx.transactionDate <= prevBounds.endDate) {
      prevAgg.set(tx.categoryId, (prevAgg.get(tx.categoryId) ?? 0) + tx.amountMinor);
    }
  }

  const items: CategoryBreakdownItem[] = [];
  for (const [categoryId, agg] of currentAgg.entries()) {
    const cat = categoryMap.get(categoryId);
    const previousTotalMinor = prevAgg.get(categoryId) ?? 0;
    const percentage = grandTotal > 0 ? Math.round((agg.total / grandTotal) * 1000) / 10 : 0;
    items.push({
      categoryId,
      name: cat?.name ?? 'Other',
      icon: cat?.icon ?? 'layout-grid',
      color: cat?.color ?? '#A5B0C8',
      transactionCount: agg.count,
      totalMinor: agg.total,
      percentage,
      previousTotalMinor,
      momChangePercent: calculatePercentChange(agg.total, previousTotalMinor),
    });
  }

  items.sort((a, b) => b.totalMinor - a.totalMinor);
  return items;
}

export function calculatePeriodCategoryBreakdown(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  startDate: string,
  endDate: string,
  type: 'expense' | 'income' = 'expense'
): CategoryBreakdownItem[] {
  const categoryMap = new Map<string, Category>();
  for (const cat of categories) {
    categoryMap.set(cat.id, cat);
  }

  const agg = new Map<string, { total: number; count: number }>();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (tx.type !== type) continue;
    if (tx.transactionDate < startDate || tx.transactionDate > endDate) continue;
    const entry = agg.get(tx.categoryId) ?? { total: 0, count: 0 };
    entry.total += tx.amountMinor;
    entry.count += 1;
    agg.set(tx.categoryId, entry);
    grandTotal += tx.amountMinor;
  }

  const items: CategoryBreakdownItem[] = [];
  for (const [categoryId, entry] of agg.entries()) {
    const cat = categoryMap.get(categoryId);
    items.push({
      categoryId,
      name: cat?.name ?? 'Other',
      icon: cat?.icon ?? 'layout-grid',
      color: cat?.color ?? '#A5B0C8',
      transactionCount: entry.count,
      totalMinor: entry.total,
      percentage: grandTotal > 0 ? Math.round((entry.total / grandTotal) * 1000) / 10 : 0,
      previousTotalMinor: 0,
      momChangePercent: null,
    });
  }

  items.sort((a, b) => b.totalMinor - a.totalMinor);
  return items;
}

function buildMonthBuckets(endYear: number, endMonth: number, count: number): Omit<TrendBucket, 'incomeMinor' | 'expenseMinor' | 'netMinor'>[] {
  const months: { year: number; month: number }[] = [];
  let y = endYear;
  let m = endMonth;
  for (let i = 0; i < count; i++) {
    months.unshift({ year: y, month: m });
    const prev = getPreviousMonth(y, m);
    y = prev.year;
    m = prev.month;
  }

  return months.map(({ year, month }, index) => {
    const bounds = getMonthBounds(year, month);
    return {
      index,
      key: `${year}-${String(month).padStart(2, '0')}`,
      label: getMonthName(month, true),
      fullLabel: formatMonthYear(year, month),
      startDate: bounds.startDate,
      endDate: bounds.endDate,
    };
  });
}

function buildDayBuckets(startDate: string, endDate: string, maxBuckets = 10): Omit<TrendBucket, 'incomeMinor' | 'expenseMinor' | 'netMinor'>[] {
  const totalDays = diffDaysInclusive(startDate, endDate);
  if (totalDays <= maxBuckets) {
    const buckets: Omit<TrendBucket, 'incomeMinor' | 'expenseMinor' | 'netMinor'>[] = [];
    for (let i = 0; i < totalDays; i++) {
      const dateStr = addDays(startDate, i);
      buckets.push({
        index: i,
        key: dateStr,
        label: totalDays <= 7 ? getShortDayName(dateStr) : formatShortMonthDay(dateStr),
        fullLabel: formatShortMonthDay(dateStr),
        startDate: dateStr,
        endDate: dateStr,
      });
    }
    return buckets;
  }

  // Group into even multi-day spans so charts stay clean and legible
  const span = Math.ceil(totalDays / maxBuckets);
  const buckets: Omit<TrendBucket, 'incomeMinor' | 'expenseMinor' | 'netMinor'>[] = [];
  let cursor = startDate;
  let idx = 0;
  while (cursor <= endDate) {
    const candidateEnd = addDays(cursor, span - 1);
    const bEnd = candidateEnd <= endDate ? candidateEnd : endDate;
    buckets.push({
      index: idx,
      key: `${cursor}_${bEnd}`,
      label: formatShortMonthDay(cursor),
      fullLabel: cursor === bEnd ? formatShortMonthDay(cursor) : `${formatShortMonthDay(cursor)} – ${formatShortMonthDay(bEnd)}`,
      startDate: cursor,
      endDate: bEnd,
    });
    cursor = addDays(bEnd, 1);
    idx += 1;
  }
  return buckets;
}

export function calculateTrendSeries(
  transactions: readonly Transaction[],
  rangeKey: ChartRangeKey,
  referenceDate: string,
  customRange?: CustomDateRange
): TrendSeriesResult {
  const ref = parseLocalDate(referenceDate);
  const refYear = ref.getFullYear();
  const refMonth = ref.getMonth() + 1;

  let rawBuckets: Omit<TrendBucket, 'incomeMinor' | 'expenseMinor' | 'netMinor'>[];

  switch (rangeKey) {
    case '7D':
      rawBuckets = buildDayBuckets(addDays(referenceDate, -6), referenceDate, 7);
      break;
    case '1M': {
      const bounds = getMonthBounds(refYear, refMonth);
      rawBuckets = buildDayBuckets(bounds.startDate, bounds.endDate, 6);
      break;
    }
    case '3M':
      rawBuckets = buildMonthBuckets(refYear, refMonth, 3);
      break;
    case '1Y':
      rawBuckets = buildMonthBuckets(refYear, refMonth, 12);
      break;
    case 'CUSTOM': {
      const start = customRange?.startDate ?? addDays(referenceDate, -29);
      const end = customRange?.endDate ?? referenceDate;
      const orderedStart = start <= end ? start : end;
      const orderedEnd = start <= end ? end : start;
      const days = diffDaysInclusive(orderedStart, orderedEnd);
      if (days <= 62) {
        rawBuckets = buildDayBuckets(orderedStart, orderedEnd, 8);
      } else {
        // Monthly buckets covering custom range
        const startDt = parseLocalDate(orderedStart);
        const endDt = parseLocalDate(orderedEnd);
        const list: Omit<TrendBucket, 'incomeMinor' | 'expenseMinor' | 'netMinor'>[] = [];
        let y = startDt.getFullYear();
        let m = startDt.getMonth() + 1;
        const endY = endDt.getFullYear();
        const endM = endDt.getMonth() + 1;
        let idx = 0;
        while (y < endY || (y === endY && m <= endM)) {
          const b = getMonthBounds(y, m);
          const s = b.startDate < orderedStart ? orderedStart : b.startDate;
          const e = b.endDate > orderedEnd ? orderedEnd : b.endDate;
          list.push({
            index: idx,
            key: `${y}-${String(m).padStart(2, '0')}`,
            label: getMonthName(m, true),
            fullLabel: formatMonthYear(y, m),
            startDate: s,
            endDate: e,
          });
          if (m === 12) {
            y += 1;
            m = 1;
          } else {
            m += 1;
          }
          idx += 1;
        }
        rawBuckets = list.length >= 2 ? list : buildDayBuckets(orderedStart, orderedEnd, 2);
      }
      break;
    }
    case '6M':
    default:
      rawBuckets = buildMonthBuckets(refYear, refMonth, 6);
      break;
  }

  let totalIncomeMinor = 0;
  let totalExpenseMinor = 0;
  let hasAnyData = false;

  const buckets: TrendBucket[] = rawBuckets.map((b) => {
    const summary = calculatePeriodSummary(transactions, b.startDate, b.endDate);
    totalIncomeMinor += summary.totalIncomeMinor;
    totalExpenseMinor += summary.totalExpenseMinor;
    if (summary.transactionCount > 0) hasAnyData = true;
    return {
      ...b,
      incomeMinor: summary.totalIncomeMinor,
      expenseMinor: summary.totalExpenseMinor,
      netMinor: summary.netSavingsMinor,
    };
  });

  // Always compute true calendar-month comparison for the headline metric
  const currentMonthBounds = getMonthBounds(refYear, refMonth);
  const prevMonth = getPreviousMonth(refYear, refMonth);
  const prevMonthBounds = getMonthBounds(prevMonth.year, prevMonth.month);
  const curMonthSummary = calculatePeriodSummary(transactions, currentMonthBounds.startDate, currentMonthBounds.endDate);
  const prevMonthSummary = calculatePeriodSummary(transactions, prevMonthBounds.startDate, prevMonthBounds.endDate);

  // Average monthly figures across the range
  let divisor = 1;
  if (rangeKey === '3M') divisor = 3;
  else if (rangeKey === '6M') divisor = 6;
  else if (rangeKey === '1Y') divisor = 12;
  else if (rangeKey === '7D' || rangeKey === '1M') divisor = 1;
  else if (rangeKey === 'CUSTOM' && buckets.length > 0) {
    const first = buckets[0]!;
    const last = buckets[buckets.length - 1]!;
    divisor = Math.max(1, diffDaysInclusive(first.startDate, last.endDate) / 30);
  }

  // Prefer active months count for monthly averages only when the user actually has data across multiple months
  const averageMonthlyExpenseMinor = Math.round(totalExpenseMinor / divisor);
  const averageMonthlySavingsMinor = Math.round((totalIncomeMinor - totalExpenseMinor) / divisor);
  const expenseDeltaMinor = curMonthSummary.totalExpenseMinor - prevMonthSummary.totalExpenseMinor;
  const expenseDeltaPercent = calculatePercentChange(
    curMonthSummary.totalExpenseMinor,
    prevMonthSummary.totalExpenseMinor
  );

  return {
    rangeKey,
    buckets,
    totalIncomeMinor,
    totalExpenseMinor,
    averageMonthlyExpenseMinor,
    averageMonthlySavingsMinor,
    currentMonthExpenseMinor: curMonthSummary.totalExpenseMinor,
    previousMonthExpenseMinor: prevMonthSummary.totalExpenseMinor,
    expenseDeltaMinor,
    expenseDeltaPercent,
    hasAnyData,
  };
}

export function generateFinancialInsights(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  year: number,
  month: number,
  currencyCode: string,
  locale?: string
): FinancialInsight[] {
  const insights: FinancialInsight[] = [];

  if (transactions.length === 0) {
    return [
      {
        id: 'empty_history',
        icon: 'sparkles',
        accentColor: '#FFF65C',
        kind: 'info',
        message: 'Add income or expense transactions to unlock real financial insights.',
      },
    ];
  }

  const curBounds = getMonthBounds(year, month);
  const prev = getPreviousMonth(year, month);
  const prevBounds = getMonthBounds(prev.year, prev.month);

  const curSummary = calculatePeriodSummary(transactions, curBounds.startDate, curBounds.endDate);
  const prevSummary = calculatePeriodSummary(transactions, prevBounds.startDate, prevBounds.endDate);

  // 1. Income peak across the last 6 months ending at selected month
  const sixMonthBuckets = buildMonthBuckets(year, month, 6);
  let peakBucket: { fullLabel: string; incomeMinor: number } | null = null;
  let activeMonthsWithIncome = 0;
  let totalSavingsAcrossActive = 0;
  let activeMonthCount = 0;

  for (const b of sixMonthBuckets) {
    const s = calculatePeriodSummary(transactions, b.startDate, b.endDate);
    if (s.transactionCount > 0) {
      activeMonthCount += 1;
      totalSavingsAcrossActive += s.netSavingsMinor;
    }
    if (s.totalIncomeMinor > 0) {
      activeMonthsWithIncome += 1;
      if (!peakBucket || s.totalIncomeMinor > peakBucket.incomeMinor) {
        peakBucket = { fullLabel: b.fullLabel, incomeMinor: s.totalIncomeMinor };
      }
    }
  }

  if (peakBucket && activeMonthsWithIncome >= 1) {
    insights.push({
      id: 'income_peak',
      icon: 'trending-up',
      accentColor: '#64D891',
      kind: 'income',
      message:
        activeMonthsWithIncome === 1
          ? `Your recorded income in ${peakBucket.fullLabel.split(' ')[0]} was ${formatCurrency(peakBucket.incomeMinor, currencyCode, locale, { showDecimals: false })}`
          : `Your income peaked in ${peakBucket.fullLabel.split(' ')[0]} at ${formatCurrency(peakBucket.incomeMinor, currencyCode, locale, { showDecimals: false })}`,
    });
  }

  // 2. Average monthly savings (or current month savings)
  if (activeMonthCount >= 2) {
    const avgSavings = Math.round(totalSavingsAcrossActive / activeMonthCount);
    insights.push({
      id: 'avg_savings',
      icon: 'wallet',
      accentColor: avgSavings >= 0 ? '#FFF65C' : '#F16E86',
      kind: 'savings',
      message:
        avgSavings >= 0
          ? `You saved an average of ${formatCurrency(avgSavings, currencyCode, locale, { showDecimals: false })} per month`
          : `Expenses exceeded income by ${formatCurrency(Math.abs(avgSavings), currencyCode, locale, { showDecimals: false })} per month on average`,
    });
  } else if (curSummary.transactionCount > 0) {
    const net = curSummary.netSavingsMinor;
    insights.push({
      id: 'month_savings',
      icon: 'wallet',
      accentColor: net >= 0 ? '#FFF65C' : '#F16E86',
      kind: 'savings',
      message:
        net >= 0
          ? `You saved ${formatCurrency(net, currencyCode, locale, { showDecimals: false })} in ${getMonthName(month)}`
          : `Spending exceeded income by ${formatCurrency(Math.abs(net), currencyCode, locale, { showDecimals: false })} in ${getMonthName(month)}`,
    });
  }

  // 3. Expense comparison vs previous month (only when previous month actually has expenses)
  if (prevSummary.totalExpenseMinor > 0 && curSummary.totalExpenseMinor >= 0) {
    const diff = curSummary.totalExpenseMinor - prevSummary.totalExpenseMinor;
    const pct = calculatePercentChange(curSummary.totalExpenseMinor, prevSummary.totalExpenseMinor);
    if (diff < 0) {
      insights.push({
        id: 'expense_down',
        icon: 'arrow-down-right',
        accentColor: '#64D891',
        kind: 'expense',
        message: `Expenses decreased by ${Math.abs(pct ?? 0).toFixed(1)}% compared with ${getMonthName(prev.month)}`,
      });
    } else if (diff > 0) {
      insights.push({
        id: 'expense_up',
        icon: 'arrow-up-right',
        accentColor: '#F16E86',
        kind: 'expense',
        message: `Expenses increased by ${Math.abs(pct ?? 0).toFixed(1)}% compared with ${getMonthName(prev.month)}`,
      });
    } else {
      insights.push({
        id: 'expense_flat',
        icon: 'equal',
        accentColor: '#28A7E0',
        kind: 'expense',
        message: `Expenses matched ${getMonthName(prev.month)} exactly`,
      });
    }
  }

  // 4. Largest spending category in selected month
  const breakdown = calculateCategoryBreakdown(transactions, categories, year, month, 'expense');
  if (breakdown.length > 0) {
    const top = breakdown[0]!;
    insights.push({
      id: 'top_category',
      icon: top.icon,
      accentColor: top.color,
      kind: 'category',
      message: `Top category in ${getMonthName(month)} was ${top.name} (${top.percentage.toFixed(0)}%)`,
    });
  }

  // Honest note if there isn't enough multi-month history yet
  if (activeMonthCount < 2) {
    insights.push({
      id: 'need_more_history',
      icon: 'calendar-clock',
      accentColor: '#A5B0C8',
      kind: 'info',
      message: 'Track across two or more months to unlock full month-over-month trend comparisons.',
    });
  }

  return insights.slice(0, 4);
}

export function calculateBudgetUtilizations(
  budgets: readonly Budget[],
  transactions: readonly Transaction[],
  categories: readonly Category[],
  year: number,
  month: number,
  referenceToday?: string
): BudgetWithUtilization[] {
  const { startDate, endDate } = getMonthBounds(year, month);
  const prev = getPreviousMonth(year, month);
  const prevBounds = getMonthBounds(prev.year, prev.month);

  const categoryMap = new Map<string, Category>();
  for (const cat of categories) {
    categoryMap.set(cat.id, cat);
  }

  const spentByCategory = new Map<string, number>();
  const prevSpentByCategory = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== 'expense') continue;
    if (tx.transactionDate >= startDate && tx.transactionDate <= endDate) {
      spentByCategory.set(tx.categoryId, (spentByCategory.get(tx.categoryId) ?? 0) + tx.amountMinor);
    } else if (tx.transactionDate >= prevBounds.startDate && tx.transactionDate <= prevBounds.endDate) {
      prevSpentByCategory.set(
        tx.categoryId,
        (prevSpentByCategory.get(tx.categoryId) ?? 0) + tx.amountMinor
      );
    }
  }

  const prevBudgetByCategory = new Map<string, Budget>();
  for (const b of budgets) {
    if (b.year === prev.year && b.month === prev.month) {
      prevBudgetByCategory.set(b.categoryId, b);
    }
  }

  const todayStr = referenceToday ?? getTodayString();
  const todayDate = parseLocalDate(todayStr);
  const todayYear = todayDate.getFullYear();
  const todayMonth = todayDate.getMonth() + 1;
  const totalDays = getDaysInMonth(year, month);
  let daysRemainingInMonth = 0;
  if (year > todayYear || (year === todayYear && month > todayMonth)) {
    daysRemainingInMonth = totalDays;
  } else if (year === todayYear && month === todayMonth) {
    daysRemainingInMonth = Math.max(1, totalDays - todayDate.getDate() + 1);
  }

  return budgets
    .filter((b) => b.year === year && b.month === month)
    .map((budget) => {
      const cat = categoryMap.get(budget.categoryId);
      let rolloverMinor = 0;
      if (budget.rolloverEnabled) {
        const prevBudget = prevBudgetByCategory.get(budget.categoryId);
        if (prevBudget) {
          const prevSpent = prevSpentByCategory.get(budget.categoryId) ?? 0;
          rolloverMinor = Math.max(0, prevBudget.amountMinor - prevSpent);
        }
      }

      const effectiveBudgetMinor = budget.amountMinor + rolloverMinor;
      const spentMinor = spentByCategory.get(budget.categoryId) ?? 0;
      const remainingMinor = effectiveBudgetMinor - spentMinor;
      const utilizationPercent =
        effectiveBudgetMinor > 0
          ? Math.round((spentMinor / effectiveBudgetMinor) * 1000) / 10
          : 0;
      const safeToSpendPerDayMinor =
        remainingMinor > 0 && daysRemainingInMonth > 0
          ? Math.floor(remainingMinor / daysRemainingInMonth)
          : 0;

      let status: 'safe' | 'warning' | 'exceeded' = 'safe';
      if (utilizationPercent >= 100) status = 'exceeded';
      else if (utilizationPercent >= 80) status = 'warning';

      return {
        ...budget,
        categoryName: cat?.name ?? 'Category',
        categoryIcon: cat?.icon ?? 'layout-grid',
        categoryColor: cat?.color ?? '#A5B0C8',
        rolloverMinor,
        effectiveBudgetMinor,
        spentMinor,
        remainingMinor,
        utilizationPercent,
        daysRemainingInMonth,
        safeToSpendPerDayMinor,
        status,
      };
    })
    .sort((a, b) => b.utilizationPercent - a.utilizationPercent);
}

export function calculateOverallSafeToSpend(items: readonly BudgetWithUtilization[]): {
  totalEffectiveBudgetMinor: number;
  totalRolloverMinor: number;
  totalRemainingMinor: number;
  daysRemainingInMonth: number;
  safeToSpendPerDayMinor: number;
} {
  if (items.length === 0) {
    return {
      totalEffectiveBudgetMinor: 0,
      totalRolloverMinor: 0,
      totalRemainingMinor: 0,
      daysRemainingInMonth: 0,
      safeToSpendPerDayMinor: 0,
    };
  }
  const totalRolloverMinor = items.reduce((s, b) => s + b.rolloverMinor, 0);
  const totalEffectiveBudgetMinor = items.reduce((s, b) => s + b.effectiveBudgetMinor, 0);
  const totalSpentMinor = items.reduce((s, b) => s + b.spentMinor, 0);
  const totalRemainingMinor = totalEffectiveBudgetMinor - totalSpentMinor;
  const daysRemainingInMonth = items[0]!.daysRemainingInMonth;
  const safeToSpendPerDayMinor =
    totalRemainingMinor > 0 && daysRemainingInMonth > 0
      ? Math.floor(totalRemainingMinor / daysRemainingInMonth)
      : 0;

  return {
    totalEffectiveBudgetMinor,
    totalRolloverMinor,
    totalRemainingMinor,
    daysRemainingInMonth,
    safeToSpendPerDayMinor,
  };
}

export function advanceRecurringDate(dateStr: string, frequency: RecurringFrequency): string {
  switch (frequency) {
    case 'daily':
      return addDays(dateStr, 1);
    case 'weekly':
      return addDays(dateStr, 7);
    case 'biweekly':
      return addDays(dateStr, 14);
    case 'monthly': {
      const dt = parseLocalDate(dateStr);
      const day = dt.getDate();
      let nextYear = dt.getFullYear();
      let nextMonth = dt.getMonth() + 2; // 1..12 + 1
      if (nextMonth > 12) {
        nextMonth = 1;
        nextYear += 1;
      }
      const clampedDay = Math.min(day, getDaysInMonth(nextYear, nextMonth));
      return toLocalDateString(new Date(nextYear, nextMonth - 1, clampedDay, 12, 0, 0, 0));
    }
    case 'yearly': {
      const dt = parseLocalDate(dateStr);
      const nextYear = dt.getFullYear() + 1;
      const month = dt.getMonth() + 1;
      const clampedDay = Math.min(dt.getDate(), getDaysInMonth(nextYear, month));
      return toLocalDateString(new Date(nextYear, month - 1, clampedDay, 12, 0, 0, 0));
    }
  }
}

export function calculateGoalProgress(
  goal: SavingsGoal,
  referenceToday?: string
): SavingsGoalWithProgress {
  const remainingMinor = Math.max(0, goal.targetAmountMinor - goal.currentAmountMinor);
  const percent =
    goal.targetAmountMinor > 0
      ? Math.min(100, Math.round((goal.currentAmountMinor / goal.targetAmountMinor) * 1000) / 10)
      : 0;

  let daysRemaining: number | null = null;
  let recommendedDailyMinor: number | null = null;
  let recommendedMonthlyMinor: number | null = null;

  if (goal.targetDate && remainingMinor > 0) {
    const todayStr = referenceToday ?? getTodayString();
    const today = parseLocalDate(todayStr).getTime();
    const target = parseLocalDate(goal.targetDate).getTime();
    const diff = Math.ceil((target - today) / (1000 * 60 * 60 * 24));
    daysRemaining = Math.max(0, diff);
    if (daysRemaining > 0) {
      recommendedDailyMinor = Math.ceil(remainingMinor / daysRemaining);
      const monthsLeft = Math.max(1, daysRemaining / 30);
      recommendedMonthlyMinor = Math.ceil(remainingMinor / monthsLeft);
    } else {
      recommendedDailyMinor = remainingMinor;
      recommendedMonthlyMinor = remainingMinor;
    }
  } else if (goal.targetDate && remainingMinor === 0) {
    daysRemaining = 0;
    recommendedDailyMinor = 0;
    recommendedMonthlyMinor = 0;
  }

  return {
    ...goal,
    remainingMinor,
    percent,
    daysRemaining,
    recommendedDailyMinor,
    recommendedMonthlyMinor,
  };
}

export function calculateFinancialReport(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  startDate: string,
  endDate: string,
  grouping: ReportGrouping,
  weekStartDay: WeekStartDay = 1
): FinancialReport {
  const orderedStart = startDate <= endDate ? startDate : endDate;
  const orderedEnd = startDate <= endDate ? endDate : startDate;

  const summary = calculatePeriodSummary(transactions, orderedStart, orderedEnd);
  const categoryBreakdown = calculatePeriodCategoryBreakdown(
    transactions,
    categories,
    orderedStart,
    orderedEnd,
    'expense'
  );

  const rowMap = new Map<string, ReportPeriodRow>();

  for (const tx of transactions) {
    if (tx.transactionDate < orderedStart || tx.transactionDate > orderedEnd) continue;

    let key: string;
    let label: string;
    let rowStart: string;
    let rowEnd: string;

    if (grouping === 'daily') {
      key = tx.transactionDate;
      label = formatShortMonthDay(tx.transactionDate);
      rowStart = tx.transactionDate;
      rowEnd = tx.transactionDate;
    } else if (grouping === 'weekly') {
      const ws = getWeekStart(tx.transactionDate, weekStartDay);
      const we = addDays(ws, 6);
      key = ws;
      label = `${formatShortMonthDay(ws)} – ${formatShortMonthDay(we)}`;
      rowStart = ws;
      rowEnd = we;
    } else if (grouping === 'annual') {
      const y = tx.transactionDate.slice(0, 4);
      key = y;
      label = y;
      rowStart = `${y}-01-01`;
      rowEnd = `${y}-12-31`;
    } else {
      // monthly or custom default
      const ym = tx.transactionDate.slice(0, 7);
      const parts = ym.split('-').map(Number);
      const y = parts[0] ?? 2026;
      const m = parts[1] ?? 1;
      const bounds = getMonthBounds(y, m);
      key = ym;
      label = formatMonthYear(y, m, true);
      rowStart = bounds.startDate;
      rowEnd = bounds.endDate;
    }

    const row = rowMap.get(key) ?? {
      key,
      label,
      startDate: rowStart,
      endDate: rowEnd,
      incomeMinor: 0,
      expenseMinor: 0,
      netSavingsMinor: 0,
      transactionCount: 0,
    };

    row.transactionCount += 1;
    if (tx.type === 'income') {
      row.incomeMinor += tx.amountMinor;
    } else {
      row.expenseMinor += tx.amountMinor;
    }
    row.netSavingsMinor = row.incomeMinor - row.expenseMinor;
    rowMap.set(key, row);
  }

  const rows = Array.from(rowMap.values()).sort((a, b) => a.key.localeCompare(b.key));

  return {
    startDate: orderedStart,
    endDate: orderedEnd,
    grouping,
    summary,
    rows,
    categoryBreakdown,
    hasData: summary.transactionCount > 0,
  };
}
