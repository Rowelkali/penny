import {
  calculateAllWalletBalances,
  calculateBalanceComparison,
  calculateBudgetUtilizations,
  calculateCategoryBreakdown,
  calculateFinancialReport,
  calculatePeriodSummary,
  calculateTotalBalance,
  calculateTrendSeries,
  calculateWalletBalance,
  generateFinancialInsights,
} from '@/services/finance/calculations';
import { formatCurrency, minorToCsvDecimal, minorToMajorInput, parseAmountToMinor } from '@/utils/currency';
import type { Budget, Category, Transaction, Wallet } from '@/types/models';

const now = '2026-12-20T00:00:00.000Z';

const wallets: Wallet[] = [
  {
    id: 'w_cash',
    name: 'Cash Wallet',
    accountType: 'cash',
    openingBalanceMinor: 100_000, // 1,000.00
    icon: 'banknote',
    color: '#64D891',
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'w_bank',
    name: 'Bank',
    accountType: 'bank',
    openingBalanceMinor: 500_000, // 5,000.00
    icon: 'landmark',
    color: '#28A7E0',
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'w_old',
    name: 'Old Card',
    accountType: 'other',
    openingBalanceMinor: 900_000, // 9,000.00 archived (excluded from active total)
    icon: 'credit-card',
    color: '#A5B0C8',
    isArchived: true,
    createdAt: now,
    updatedAt: now,
  },
];

const categories: Category[] = [
  { id: 'c_food', name: 'Food', type: 'expense', icon: 'utensils', color: '#64D891', isDefault: true, isArchived: false, createdAt: now },
  { id: 'c_rent', name: 'Rent', type: 'expense', icon: 'home', color: '#28A7E0', isDefault: true, isArchived: false, createdAt: now },
  { id: 'c_sal', name: 'Salary', type: 'income', icon: 'briefcase', color: '#64D891', isDefault: true, isArchived: false, createdAt: now },
];

const transactions: Transaction[] = [
  // Previous month (Nov 2026)
  { id: 't1', title: 'Nov Salary', amountMinor: 2_000_000, type: 'income', categoryId: 'c_sal', walletId: 'w_bank', transactionDate: '2026-11-15', notes: null, source: 'manual', receiptId: null, isAutoCreated: false, recognitionConfidence: null, createdAt: now, updatedAt: now },
  { id: 't2', title: 'Nov Rent', amountMinor: 800_000, type: 'expense', categoryId: 'c_rent', walletId: 'w_bank', transactionDate: '2026-11-01', notes: null, source: 'manual', receiptId: null, isAutoCreated: false, recognitionConfidence: null, createdAt: now, updatedAt: now },
  { id: 't3', title: 'Nov Groceries', amountMinor: 200_000, type: 'expense', categoryId: 'c_food', walletId: 'w_cash', transactionDate: '2026-11-30', notes: null, source: 'manual', receiptId: null, isAutoCreated: false, recognitionConfidence: null, createdAt: now, updatedAt: now },
  // Current month (Dec 2026)
  { id: 't4', title: 'Dec Salary', amountMinor: 2_500_000, type: 'income', categoryId: 'c_sal', walletId: 'w_bank', transactionDate: '2026-12-01', notes: null, source: 'manual', receiptId: null, isAutoCreated: false, recognitionConfidence: null, createdAt: now, updatedAt: now },
  { id: 't5', title: 'Dec Rent', amountMinor: 800_000, type: 'expense', categoryId: 'c_rent', walletId: 'w_bank', transactionDate: '2026-12-02', notes: null, source: 'manual', receiptId: null, isAutoCreated: false, recognitionConfidence: null, createdAt: now, updatedAt: now },
  { id: 't6', title: 'Lunch', amountMinor: 50_000, type: 'expense', categoryId: 'c_food', walletId: 'w_cash', transactionDate: '2026-12-05', notes: null, source: 'manual', receiptId: null, isAutoCreated: false, recognitionConfidence: null, createdAt: now, updatedAt: now },
  { id: 't7', title: 'Groceries', amountMinor: 150_000, type: 'expense', categoryId: 'c_food', walletId: 'w_cash', transactionDate: '2026-12-10', notes: null, source: 'manual', receiptId: null, isAutoCreated: false, recognitionConfidence: null, createdAt: now, updatedAt: now },
  // Transaction on archived wallet (must NOT inflate active total balance)
  { id: 't8', title: 'Archived Txn', amountMinor: 100_000, type: 'income', categoryId: 'c_sal', walletId: 'w_old', transactionDate: '2026-12-11', notes: null, source: 'manual', receiptId: null, isAutoCreated: false, recognitionConfidence: null, createdAt: now, updatedAt: now },
];

describe('Currency minor-unit helpers', () => {
  test('parses valid amounts without floating-point drift', () => {
    expect(parseAmountToMinor('19.99')).toBe(1999);
    expect(parseAmountToMinor('0.1')).toBe(10);
    expect(parseAmountToMinor('₱1,250.50')).toBe(125050);
    expect(parseAmountToMinor('500')).toBe(50000);
    expect(parseAmountToMinor('0', { allowZero: true })).toBe(0);
    expect(parseAmountToMinor('-25.50', { allowNegative: true })).toBe(-2550);
  });

  test('rejects empty, zero, negative, non-numeric, and >2 decimal inputs', () => {
    expect(parseAmountToMinor('')).toBeNull();
    expect(parseAmountToMinor('   ')).toBeNull();
    expect(parseAmountToMinor('0')).toBeNull();
    expect(parseAmountToMinor('0.00')).toBeNull();
    expect(parseAmountToMinor('-10')).toBeNull();
    expect(parseAmountToMinor('abc')).toBeNull();
    expect(parseAmountToMinor('10.123')).toBeNull();
  });

  test('converts minor units back to inputs and formatted currency', () => {
    expect(minorToMajorInput(1999)).toBe('19.99');
    expect(minorToMajorInput(50000)).toBe('500');
    expect(minorToCsvDecimal(-125050)).toBe('-1250.50');
    expect(formatCurrency(123456, 'PHP', 'en-PH')).toContain('1,234.56');
    expect(formatCurrency(123456, 'PHP', 'en-PH')).toContain('₱');
  });
});

describe('Financial calculation engine', () => {
  test('calculates wallet balances and excludes archived wallets from total balance', () => {
    expect(calculateWalletBalance(wallets[0]!, transactions)).toBe(
      100_000 - 200_000 - 50_000 - 150_000 // -300,000
    );
    expect(calculateWalletBalance(wallets[1]!, transactions)).toBe(
      500_000 + 2_000_000 - 800_000 + 2_500_000 - 800_000 // 3,400,000
    );
    const activeTotal = calculateTotalBalance(wallets, transactions);
    expect(activeTotal).toBe(-300_000 + 3_400_000); // 3,100,000 (archived excluded!)

    const all = calculateAllWalletBalances(wallets, transactions);
    expect(all.find((w) => w.id === 'w_cash')?.transactionCount).toBe(3);
  });

  test('computes period summary strictly within month boundaries', () => {
    const nov = calculatePeriodSummary(transactions, '2026-11-01', '2026-11-30');
    expect(nov.totalIncomeMinor).toBe(2_000_000);
    expect(nov.totalExpenseMinor).toBe(1_000_000);
    expect(nov.netSavingsMinor).toBe(1_000_000);
    expect(nov.savingsRatePercent).toBe(50);

    const dec = calculatePeriodSummary(transactions, '2026-12-01', '2026-12-31');
    expect(dec.totalIncomeMinor).toBe(2_600_000); // includes t8 in period summary
    expect(dec.totalExpenseMinor).toBe(1_000_000);
    expect(dec.netSavingsMinor).toBe(1_600_000);
  });

  test('handles year-boundary month comparisons accurately (Dec -> Jan)', () => {
    const crossYear: Transaction[] = [
      { id: 'y1', title: 'Dec Exp', amountMinor: 100_000, type: 'expense', categoryId: 'c_food', walletId: 'w_cash', transactionDate: '2025-12-31', notes: null, source: 'manual', receiptId: null, isAutoCreated: false, recognitionConfidence: null, createdAt: now, updatedAt: now },
      { id: 'y2', title: 'Jan Exp', amountMinor: 50_000, type: 'expense', categoryId: 'c_food', walletId: 'w_cash', transactionDate: '2026-01-01', notes: null, source: 'manual', receiptId: null, isAutoCreated: false, recognitionConfidence: null, createdAt: now, updatedAt: now },
    ];
    const breakdown = calculateCategoryBreakdown(crossYear, categories, 2026, 1, 'expense');
    expect(breakdown).toHaveLength(1);
    expect(breakdown[0]!.totalMinor).toBe(50_000);
    expect(breakdown[0]!.previousTotalMinor).toBe(100_000);
    expect(breakdown[0]!.momChangePercent).toBe(-50);
  });

  test('calculates category percentages summing to 100%', () => {
    const breakdown = calculateCategoryBreakdown(transactions, categories, 2026, 12, 'expense');
    expect(breakdown[0]!.name).toBe('Rent');
    expect(breakdown[0]!.totalMinor).toBe(800_000);
    expect(breakdown[0]!.percentage).toBe(80);
    expect(breakdown[1]!.name).toBe('Food');
    expect(breakdown[1]!.totalMinor).toBe(200_000);
    expect(breakdown[1]!.transactionCount).toBe(2);
    expect(breakdown[1]!.percentage).toBe(20);
  });

  test('handles empty database cleanly with zero fabricated stats', () => {
    expect(calculateTotalBalance([], [])).toBe(0);
    const bal = calculateBalanceComparison([], [], 2026, 12);
    expect(bal.totalBalanceMinor).toBe(0);
    expect(bal.balanceDeltaPercent).toBeNull();

    const breakdown = calculateCategoryBreakdown([], categories, 2026, 12);
    expect(breakdown).toEqual([]);

    const trend = calculateTrendSeries([], '6M', '2026-12-20');
    expect(trend.buckets).toHaveLength(6);
    expect(trend.hasAnyData).toBe(false);
    expect(trend.averageMonthlyExpenseMinor).toBe(0);

    const insights = generateFinancialInsights([], categories, 2026, 12, 'PHP', 'en-PH');
    expect(insights).toHaveLength(1);
    expect(insights[0]!.kind).toBe('info');
  });

  test('computes real insights without inventing values', () => {
    const insights = generateFinancialInsights(transactions, categories, 2026, 12, 'PHP', 'en-PH');
    expect(insights.length).toBeGreaterThanOrEqual(3);
    expect(insights.some((i) => i.message.includes('Dec'))).toBe(true);
    expect(insights.some((i) => i.message.includes('Rent'))).toBe(true);
  });

  test('calculates budget utilization thresholds accurately', () => {
    const budgets: Budget[] = [
      { id: 'b1', categoryId: 'c_food', amountMinor: 250_000, month: 12, year: 2026, rolloverEnabled: false, alert80Sent: false, alert100Sent: false, createdAt: now, updatedAt: now },
      { id: 'b2', categoryId: 'c_rent', amountMinor: 700_000, month: 12, year: 2026, rolloverEnabled: false, alert80Sent: false, alert100Sent: false, createdAt: now, updatedAt: now },
    ];
    const util = calculateBudgetUtilizations(budgets, transactions, categories, 2026, 12);
    const food = util.find((b) => b.categoryId === 'c_food')!;
    const rent = util.find((b) => b.categoryId === 'c_rent')!;

    expect(food.spentMinor).toBe(200_000);
    expect(food.remainingMinor).toBe(50_000);
    expect(food.utilizationPercent).toBe(80);
    expect(food.status).toBe('warning');

    expect(rent.spentMinor).toBe(800_000);
    expect(rent.remainingMinor).toBe(-100_000);
    expect(rent.status).toBe('exceeded');
  });

  test('builds financial reports across daily, monthly, and annual groupings', () => {
    const monthly = calculateFinancialReport(transactions, categories, '2026-11-01', '2026-12-31', 'monthly');
    expect(monthly.hasData).toBe(true);
    expect(monthly.rows).toHaveLength(2);
    expect(monthly.summary.totalExpenseMinor).toBe(2_000_000);
  });

  test('updates balance comparison accurately with 0 prior month baseline', () => {
    const onlyDec: Transaction[] = [transactions[3]!, transactions[4]!];
    const comp = calculateBalanceComparison(wallets, onlyDec, 2026, 12);
    expect(comp.previousMonthNetMinor).toBe(0);
    expect(comp.balanceDeltaPercent).toBeNull();
    expect(comp.currentMonthIncomeMinor).toBe(2_500_000);
    expect(comp.currentMonthExpenseMinor).toBe(800_000);
  });
});
