import {
  calculateAllWalletBalances,
  calculateBudgetUtilizations,
  calculatePeriodCategoryBreakdown,
  calculatePeriodSummary,
} from '@/services/finance/calculations';
import type {
  AssistantMessage,
  AssistantMetricCard,
  AssistantTransactionPreview,
  Budget,
  Category,
  Settings,
  Transaction,
  TransactionWithDetails,
  Wallet,
} from '@/types/models';
import { formatCurrency } from '@/utils/currency';
import {
  addDays,
  formatMonthYear,
  getMonthBounds,
  getPreviousMonth,
  getTodayString,
  toLocalDateString,
} from '@/utils/dates';
import { generateId } from '@/utils/id';

export interface FinancialQueryContext {
  wallets: Wallet[];
  categories: Category[];
  transactions: Transaction[];
  transactionsWithDetails: TransactionWithDetails[];
  budgets: Budget[];
  settings: Settings;
  referenceDate?: string; // YYYY-MM-DD (defaults to today)
}

export const SUGGESTED_ASSISTANT_PROMPTS: readonly string[] = [
  'How much did I spend this month?',
  'What is my biggest expense category?',
  'How much did I spend on transportation?',
  'Compare my income and expenses this month.',
  'Show my five most expensive transactions.',
  'How much is left in my food budget?',
  'Summarize my financial activity this week.',
];

function getWeekRange(refDate: string, weekStartDay: 0 | 1): { startDate: string; endDate: string } {
  const parts = refDate.split('-').map(Number);
  const d = new Date(parts[0] ?? 2026, (parts[1] ?? 1) - 1, parts[2] ?? 1);
  const dow = d.getDay(); // 0=Sun..6=Sat
  const offset = (dow - weekStartDay + 7) % 7;
  const startDate = addDays(refDate, -offset);
  const endDate = addDays(startDate, 6);
  return { startDate, endDate };
}

function parseMonthYearFromRef(refDate: string): { year: number; month: number } {
  const parts = refDate.split('-').map(Number);
  return { year: parts[0] ?? new Date().getFullYear(), month: parts[1] ?? new Date().getMonth() + 1 };
}

function formatTxPreviews(
  rows: TransactionWithDetails[],
  currencyCode: string,
  locale: string
): AssistantTransactionPreview[] {
  return rows.map((t) => ({
    id: t.id,
    title: t.title,
    categoryName: t.categoryName,
    date: t.transactionDate,
    amountFormatted: formatCurrency(t.amountMinor, currencyCode, locale),
    type: t.type,
  }));
}

/**
 * Controlled, read-only local financial query engine for Ask Penny AI.
 * ZERO arbitrary SQL execution — all numbers come from Penny's validated
 * calculation service over real SQLite records.
 */
export function answerFinancialQuestion(
  rawQuestion: string,
  ctx: FinancialQueryContext
): AssistantMessage {
  const question = rawQuestion.trim();
  const q = question.toLowerCase();
  const { currencyCode, locale } = ctx.settings;
  const refDate = ctx.referenceDate ?? getTodayString();
  const { year, month } = parseMonthYearFromRef(refDate);
  const monthRange = getMonthBounds(year, month);
  const monthLabel = formatMonthYear(year, month);
  const fmt = (minor: number) => formatCurrency(minor, currencyCode, locale);
  const nowIso = new Date().toISOString();

  const buildMsg = (
    text: string,
    opts: {
      periodLabel: string;
      recordCount: number;
      observation?: string;
      metrics?: AssistantMetricCard[];
      transactions?: AssistantTransactionPreview[];
      caveat?: string;
    }
  ): AssistantMessage => ({
    id: generateId('ai'),
    role: 'assistant',
    text,
    observation: opts.observation,
    metrics: opts.metrics,
    transactions: opts.transactions,
    evidence: {
      periodLabel: opts.periodLabel,
      recordCount: opts.recordCount,
      engine: 'local_query_engine',
      isFactBased: true,
      caveat: opts.caveat,
    },
    createdAt: nowIso,
  });

  // Guard: completely empty database
  if (ctx.transactions.length === 0) {
    return buildMsg(
      'I don’t have any recorded transactions in your local database yet, so all totals are currently zero.',
      {
        periodLabel: monthLabel,
        recordCount: 0,
        observation:
          'Tip: Record a transaction or scan a receipt with Penny AI to start getting personalized spending answers.',
      }
    );
  }

  // 1. Five / Top N most expensive transactions
  if (/(?:most\s+expensive|largest|biggest\s+transaction|top\s+\d+|highest\s+expense)/i.test(q)) {
    const countMatch = /\b(?:top\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.exec(q);
    const wordMap: Record<string, number> = {
      one: 1,
      two: 2,
      three: 3,
      four: 4,
      five: 5,
      six: 6,
      seven: 7,
      eight: 8,
      nine: 9,
      ten: 10,
    };
    const rawCount = countMatch?.[1]?.toLowerCase();
    const limit = Math.max(
      1,
      Math.min(10, rawCount ? (wordMap[rawCount] ?? (Number(rawCount) || 5)) : 5)
    );

    const expenses = ctx.transactionsWithDetails
      .filter((t) => t.type === 'expense')
      .filter((t) =>
        /this\s+month/i.test(q)
          ? t.transactionDate >= monthRange.startDate && t.transactionDate <= monthRange.endDate
          : true
      )
      .sort((a, b) => b.amountMinor - a.amountMinor)
      .slice(0, limit);

    if (expenses.length === 0) {
      return buildMsg('You have no recorded expenses in that period.', {
        periodLabel: /this\s+month/i.test(q) ? monthLabel : 'All time',
        recordCount: 0,
      });
    }

    const totalTop = expenses.reduce((s, t) => s + t.amountMinor, 0);
    return buildMsg(
      `Here are your ${expenses.length} most expensive recorded expense transaction${expenses.length === 1 ? '' : 's'}:`,
      {
        periodLabel: /this\s+month/i.test(q) ? monthLabel : 'All recorded history',
        recordCount: expenses.length,
        metrics: [
          { label: 'Largest Expense', value: fmt(expenses[0]!.amountMinor), tone: 'expense' },
          { label: `Sum of Top ${expenses.length}`, value: fmt(totalTop), tone: 'neutral' },
        ],
        transactions: formatTxPreviews(expenses, currencyCode, locale),
      }
    );
  }

  // 2. Budget remaining query (specific category or all budgets)
  if (/\bbudget\b/i.test(q)) {
    const utils = calculateBudgetUtilizations(ctx.budgets, ctx.transactions, ctx.categories, year, month);
    if (utils.length === 0) {
      return buildMsg(
        `You don’t have any budgets set for ${monthLabel} yet. Create one in Budgets to track remaining amounts.`,
        {
          periodLabel: monthLabel,
          recordCount: 0,
        }
      );
    }

    const matchedBudget = utils.find((b) =>
      q.includes(b.categoryName.toLowerCase()) ||
      (b.categoryName.toLowerCase() === 'food' && /\b(?:food|grocer|dining|meal)\b/i.test(q)) ||
      (b.categoryName.toLowerCase().includes('transport') && /\b(?:transport|commute|fuel|grab)\b/i.test(q))
    );

    if (matchedBudget) {
      const remainingAbs = fmt(Math.abs(matchedBudget.remainingMinor));
      const statusText =
        matchedBudget.remainingMinor >= 0
          ? `You have ${remainingAbs} left in your ${matchedBudget.categoryName} budget for ${monthLabel}.`
          : `You have exceeded your ${matchedBudget.categoryName} budget by ${remainingAbs} for ${monthLabel}.`;

      return buildMsg(statusText, {
        periodLabel: monthLabel,
        recordCount: ctx.transactions.filter(
          (t) =>
            t.type === 'expense' &&
            t.categoryId === matchedBudget.categoryId &&
            t.transactionDate >= monthRange.startDate &&
            t.transactionDate <= monthRange.endDate
        ).length,
        metrics: [
          { label: 'Budget Limit', value: fmt(matchedBudget.amountMinor), tone: 'neutral' },
          { label: 'Spent', value: fmt(matchedBudget.spentMinor), tone: 'expense' },
          {
            label: matchedBudget.remainingMinor >= 0 ? 'Remaining' : 'Over Budget',
            value: remainingAbs,
            tone: matchedBudget.remainingMinor >= 0 ? 'income' : 'expense',
          },
          { label: 'Used', value: `${Math.round(matchedBudget.utilizationPercent)}%`, tone: 'accent' },
        ],
      });
    }

    const totalLimit = utils.reduce((s, b) => s + b.amountMinor, 0);
    const totalSpent = utils.reduce((s, b) => s + b.spentMinor, 0);
    const totalRem = totalLimit - totalSpent;
    const summaryLines = utils
      .map(
        (b) =>
          `• ${b.categoryName}: ${fmt(b.spentMinor)} / ${fmt(b.amountMinor)} (${b.remainingMinor >= 0 ? `${fmt(b.remainingMinor)} left` : `over by ${fmt(Math.abs(b.remainingMinor))}`})`
      )
      .join('\n');

    return buildMsg(`Here are your ${monthLabel} budgets:\n${summaryLines}`, {
      periodLabel: monthLabel,
      recordCount: utils.length,
      metrics: [
        { label: 'Total Budget', value: fmt(totalLimit), tone: 'neutral' },
        { label: 'Total Spent', value: fmt(totalSpent), tone: 'expense' },
        {
          label: totalRem >= 0 ? 'Remaining' : 'Over Budget',
          value: fmt(Math.abs(totalRem)),
          tone: totalRem >= 0 ? 'income' : 'expense',
        },
      ],
    });
  }

  // 3. Biggest / top expense category
  if (/(?:biggest|largest|top|highest|most)\s+(?:expense\s+|spending\s+)?categor/i.test(q)) {
    const useAllTime = /\ball\s*time\b|\bever\b/i.test(q);
    const startDate = useAllTime ? '1900-01-01' : monthRange.startDate;
    const endDate = useAllTime ? '2100-12-31' : monthRange.endDate;
    const breakdown = calculatePeriodCategoryBreakdown(
      ctx.transactions,
      ctx.categories,
      startDate,
      endDate,
      'expense'
    );

    if (breakdown.length === 0) {
      return buildMsg(
        `No expense transactions were found for ${useAllTime ? 'your history' : monthLabel}.`,
        {
          periodLabel: useAllTime ? 'All time' : monthLabel,
          recordCount: 0,
        }
      );
    }

    const top = breakdown[0]!;
    const second = breakdown[1];
    return buildMsg(
      `Your biggest expense category${useAllTime ? ' overall' : ` in ${monthLabel}`} is ${top.name} at ${fmt(top.totalMinor)} (${top.percentage.toFixed(1)}% of spending across ${top.transactionCount} transaction${top.transactionCount === 1 ? '' : 's'}).`,
      {
        periodLabel: useAllTime ? 'All recorded history' : monthLabel,
        recordCount: breakdown.reduce((s, c) => s + c.transactionCount, 0),
        metrics: [
          { label: top.name, value: fmt(top.totalMinor), tone: 'expense' },
          { label: 'Share of Spending', value: `${top.percentage.toFixed(1)}%`, tone: 'accent' },
          ...(second
            ? [{ label: `2nd: ${second.name}`, value: fmt(second.totalMinor), tone: 'neutral' as const }]
            : []),
        ],
      }
    );
  }

  // 4. Compare income and expenses
  if (/(?:compare|versus|\bvs\b|income\s+and\s+expense|net\s+savings|how\s+much\s+did\s+i\s+save)/i.test(q)) {
    const isPrevMonth = /\blast\s+month|previous\s+month/i.test(q);
    const target = isPrevMonth ? getPreviousMonth(year, month) : { year, month };
    const range = getMonthBounds(target.year, target.month);
    const label = formatMonthYear(target.year, target.month);
    const summary = calculatePeriodSummary(ctx.transactions, range.startDate, range.endDate);

    const savingsPhrase =
      summary.netSavingsMinor >= 0
        ? `a net surplus of ${fmt(summary.netSavingsMinor)}`
        : `a net deficit of ${fmt(Math.abs(summary.netSavingsMinor))}`;

    return buildMsg(
      `In ${label}, you recorded ${fmt(summary.totalIncomeMinor)} in income and ${fmt(summary.totalExpenseMinor)} in expenses, resulting in ${savingsPhrase}.`,
      {
        periodLabel: label,
        recordCount: summary.transactionCount,
        metrics: [
          { label: 'Income', value: fmt(summary.totalIncomeMinor), tone: 'income' },
          { label: 'Expenses', value: fmt(summary.totalExpenseMinor), tone: 'expense' },
          {
            label: 'Net Savings',
            value: fmt(summary.netSavingsMinor),
            tone: summary.netSavingsMinor >= 0 ? 'income' : 'expense',
          },
          ...(summary.savingsRatePercent !== null
            ? [{ label: 'Savings Rate', value: `${summary.savingsRatePercent.toFixed(1)}%`, tone: 'accent' as const }]
            : []),
        ],
        observation:
          summary.totalIncomeMinor === 0 && summary.totalExpenseMinor > 0
            ? 'Observation: No income is recorded for this month yet, so savings rate cannot be computed.'
            : undefined,
      }
    );
  }

  // 5. Weekly activity summary
  if (/\b(?:this\s+week|weekly|past\s+7\s+days|last\s+week)\b/i.test(q)) {
    const range = /\bpast\s+7\s+days\b/i.test(q)
      ? { startDate: addDays(refDate, -6), endDate: refDate }
      : /\blast\s+week\b/i.test(q)
        ? getWeekRange(addDays(refDate, -7), ctx.settings.weekStartDay)
        : getWeekRange(refDate, ctx.settings.weekStartDay);
    const label = `${range.startDate} to ${range.endDate}`;
    const summary = calculatePeriodSummary(ctx.transactions, range.startDate, range.endDate);
    const breakdown = calculatePeriodCategoryBreakdown(
      ctx.transactions,
      ctx.categories,
      range.startDate,
      range.endDate,
      'expense'
    );
    const weekTxns = ctx.transactionsWithDetails
      .filter((t) => t.transactionDate >= range.startDate && t.transactionDate <= range.endDate)
      .slice(0, 5);

    if (summary.transactionCount === 0) {
      return buildMsg(`No transactions are recorded for ${label}.`, {
        periodLabel: label,
        recordCount: 0,
      });
    }

    const topCat = breakdown[0];
    return buildMsg(
      `From ${label}, you had ${summary.transactionCount} transaction${summary.transactionCount === 1 ? '' : 's'}: ${fmt(summary.totalIncomeMinor)} income and ${fmt(summary.totalExpenseMinor)} expenses.`,
      {
        periodLabel: label,
        recordCount: summary.transactionCount,
        metrics: [
          { label: 'Income', value: fmt(summary.totalIncomeMinor), tone: 'income' },
          { label: 'Expenses', value: fmt(summary.totalExpenseMinor), tone: 'expense' },
          {
            label: 'Net',
            value: fmt(summary.netSavingsMinor),
            tone: summary.netSavingsMinor >= 0 ? 'income' : 'expense',
          },
          ...(topCat ? [{ label: `Top: ${topCat.name}`, value: fmt(topCat.totalMinor), tone: 'accent' as const }] : []),
        ],
        transactions: formatTxPreviews(weekTxns, currencyCode, locale),
      }
    );
  }

  // 6. Specific category spending (e.g., transportation, food, bills, shopping, custom categories)
  const matchedCategory = ctx.categories.find((c) => {
    const cname = c.name.toLowerCase();
    if (q.includes(cname)) return true;
    if (cname === 'transport' && /\b(?:transportation|commute|fare|fuel|gas|grab)\b/i.test(q)) return true;
    if (cname === 'food' && /\b(?:dining|grocer|restaurant|coffee|meal)\b/i.test(q)) return true;
    if (cname === 'bills' && /\b(?:utility|utilities|electric|water|internet)\b/i.test(q)) return true;
    if (cname === 'health' && /\b(?:medical|pharmacy|medicine|doctor)\b/i.test(q)) return true;
    return false;
  });

  if (matchedCategory) {
    const isPrevMonth = /\blast\s+month|previous\s+month/i.test(q);
    const useAllTime = /\ball\s*time\b|\bever\b/i.test(q);
    const target = isPrevMonth ? getPreviousMonth(year, month) : { year, month };
    const range = useAllTime
      ? { startDate: '1900-01-01', endDate: '2100-12-31' }
      : getMonthBounds(target.year, target.month);
    const label = useAllTime ? 'All recorded history' : formatMonthYear(target.year, target.month);

    const matchingTxns = ctx.transactionsWithDetails.filter(
      (t) =>
        t.categoryId === matchedCategory.id &&
        t.transactionDate >= range.startDate &&
        t.transactionDate <= range.endDate
    );
    const totalMinor = matchingTxns.reduce((s, t) => s + t.amountMinor, 0);

    return buildMsg(
      matchingTxns.length > 0
        ? `You recorded ${fmt(totalMinor)} for ${matchedCategory.name} in ${label} across ${matchingTxns.length} transaction${matchingTxns.length === 1 ? '' : 's'}.`
        : `You have no recorded ${matchedCategory.name} transactions in ${label}.`,
      {
        periodLabel: label,
        recordCount: matchingTxns.length,
        metrics: [
          {
            label: matchedCategory.name,
            value: fmt(totalMinor),
            tone: matchedCategory.type === 'income' ? 'income' : 'expense',
          },
          { label: 'Transactions', value: String(matchingTxns.length), tone: 'neutral' },
        ],
        transactions: formatTxPreviews(matchingTxns.slice(0, 5), currencyCode, locale),
      }
    );
  }

  // 7. Total balance / wallets query
  if (/\b(?:balance|how\s+much\s+(?:money\s+)?do\s+i\s+have|wallet|account)\b/i.test(q)) {
    const walletBalances = calculateAllWalletBalances(ctx.wallets, ctx.transactions).filter(
      (w) => !w.isArchived
    );
    const totalBalance = walletBalances.reduce((s, w) => s + w.balanceMinor, 0);
    return buildMsg(
      `Your total calculated balance across ${walletBalances.length} active wallet${walletBalances.length === 1 ? '' : 's'} is ${fmt(totalBalance)}.`,
      {
        periodLabel: `As of ${refDate}`,
        recordCount: walletBalances.length,
        metrics: [
          { label: 'Total Balance', value: fmt(totalBalance), tone: 'accent' },
          ...walletBalances.slice(0, 3).map((w) => ({
            label: w.name,
            value: fmt(w.balanceMinor),
            tone: 'neutral' as const,
          })),
        ],
      }
    );
  }

  // 8. Monthly / today / last-month spending total
  if (/\b(?:spend|spent|expense|expenses|income|earned|summary|summarize|today)\b/i.test(q)) {
    const isToday = /\btoday\b/i.test(q);
    const isPrevMonth = /\blast\s+month|previous\s+month/i.test(q);
    const target = isPrevMonth ? getPreviousMonth(year, month) : { year, month };
    const range = isToday
      ? { startDate: refDate, endDate: refDate }
      : getMonthBounds(target.year, target.month);
    const label = isToday ? `Today (${toLocalDateString(new Date(`${refDate}T12:00:00`))})` : formatMonthYear(target.year, target.month);
    const summary = calculatePeriodSummary(ctx.transactions, range.startDate, range.endDate);

    if (/\bincome|earned\b/i.test(q) && !/\bspend|spent|expense/i.test(q)) {
      return buildMsg(
        `Your recorded income for ${label} is ${fmt(summary.totalIncomeMinor)} across ${summary.transactionCount} total transaction${summary.transactionCount === 1 ? '' : 's'}.`,
        {
          periodLabel: label,
          recordCount: summary.transactionCount,
          metrics: [{ label: 'Total Income', value: fmt(summary.totalIncomeMinor), tone: 'income' }],
        }
      );
    }

    return buildMsg(
      `You spent ${fmt(summary.totalExpenseMinor)} in ${label}. Your recorded income was ${fmt(summary.totalIncomeMinor)}.`,
      {
        periodLabel: label,
        recordCount: summary.transactionCount,
        metrics: [
          { label: 'Total Expenses', value: fmt(summary.totalExpenseMinor), tone: 'expense' },
          { label: 'Total Income', value: fmt(summary.totalIncomeMinor), tone: 'income' },
          {
            label: 'Net Savings',
            value: fmt(summary.netSavingsMinor),
            tone: summary.netSavingsMinor >= 0 ? 'income' : 'expense',
          },
        ],
      }
    );
  }

  // Fallback for unsupported / freeform questions (never hallucinates!)
  return buildMsg(
    'I answer questions strictly from your local SQLite financial records without guessing. Try asking about your monthly spending, biggest category, specific category totals, income vs expenses, top transactions, wallet balance, or budget remaining.',
    {
      periodLabel: monthLabel,
      recordCount: ctx.transactions.length,
      caveat: 'No external cloud AI is used; all queries run locally on validated calculations.',
    }
  );
}
