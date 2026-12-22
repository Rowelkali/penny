import { runMigrations } from '@/database/migrations';
import { migration001Initial } from '@/database/migrations/001_initial';
import { migration002ProfileAvatar } from '@/database/migrations/002_profile_avatar';
import { migration003LightTheme } from '@/database/migrations/003_light_theme';
import { migration004PennyAi } from '@/database/migrations/004_penny_ai';
import { migration005UserGuide } from '@/database/migrations/005_user_guide';
import { migration006DefaultLightTheme } from '@/database/migrations/006_default_light_theme';
import { budgetRepository } from '@/database/repositories/budgetRepository';
import { categoryRepository } from '@/database/repositories/categoryRepository';
import { goalRepository } from '@/database/repositories/goalRepository';
import { recurringRepository } from '@/database/repositories/recurringRepository';
import { settingsRepository } from '@/database/repositories/settingsRepository';
import { transactionRepository } from '@/database/repositories/transactionRepository';
import { transferRepository } from '@/database/repositories/transferRepository';
import { walletRepository } from '@/database/repositories/walletRepository';
import {
  advanceRecurringDate,
  calculateAllWalletBalances,
  calculateBudgetUtilizations,
  calculateGoalProgress,
  calculateOverallSafeToSpend,
  calculatePeriodSummary,
  calculateTotalBalance,
} from '@/services/finance/calculations';
import {
  createBackupPayload,
  parseAndAnalyzeBackup,
  restoreBackup,
} from '@/services/dataPortability/jsonBackup';
import { createNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

// Mock native Expo modules not available in Node Jest environment
jest.mock('expo-file-system', () => ({
  File: class MockFile {},
  Paths: { cache: '/tmp' },
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: async () => false,
  shareAsync: async () => {},
}));
jest.mock('expo-document-picker', () => ({
  getDocumentAsync: async () => ({ canceled: true }),
}));

describe('Power Features — Transfers, Recurring, Goals, Rollover, Safe-to-Spend & Migration 007', () => {
  test('wallet transfers adjust balances without affecting income or expense totals', async () => {
    const handle = createNodeSqliteAdapter(':memory:');
    try {
      await runMigrations(handle.adapter);
      const cash = await walletRepository.create(handle.adapter, {
        name: 'Cash',
        accountType: 'cash',
        openingBalanceMinor: 500000,
        icon: 'cash-bills',
        color: '#22C55E',
      });
      const gcash = await walletRepository.create(handle.adapter, {
        name: 'GCash',
        accountType: 'ewallet',
        openingBalanceMinor: 100000,
        icon: 'wallet-gcash',
        color: '#007DFE',
      });

      const trf = await transferRepository.create(handle.adapter, {
        fromWalletId: cash.id,
        toWalletId: gcash.id,
        amountMinor: 200000,
        feeMinor: 1500,
        transferDate: '2026-12-15',
        notes: 'Cash-in to GCash',
      });

      const wallets = await walletRepository.getAll(handle.adapter);
      const txns = await transactionRepository.getAll(handle.adapter);
      const transfers = await transferRepository.getAll(handle.adapter);

      const balances = calculateAllWalletBalances(wallets, txns, transfers);
      const cashBal = balances.find((w) => w.id === cash.id)!.balanceMinor;
      const gcashBal = balances.find((w) => w.id === gcash.id)!.balanceMinor;

      expect(trf.feeMinor).toBe(1500);
      expect(cashBal).toBe(500000 - 200000 - 1500); // 298500
      expect(gcashBal).toBe(100000 + 200000); // 300000
      expect(calculateTotalBalance(wallets, txns, transfers)).toBe(600000 - 1500);

      // Income & expense period summary MUST ignore transfers
      const summary = calculatePeriodSummary(txns, '2026-12-01', '2026-12-31');
      expect(summary.totalIncomeMinor).toBe(0);
      expect(summary.totalExpenseMinor).toBe(0);
      expect(summary.transactionCount).toBe(0);

      // Same-wallet transfer must be rejected
      await expect(
        transferRepository.create(handle.adapter, {
          fromWalletId: cash.id,
          toWalletId: cash.id,
          amountMinor: 5000,
          transferDate: '2026-12-15',
        })
      ).rejects.toThrow();
    } finally {
      handle.close();
    }
  });

  test('budget rollover carries positive unused surplus and computes daily safe-to-spend', async () => {
    const handle = createNodeSqliteAdapter(':memory:');
    try {
      await runMigrations(handle.adapter);
      const w = await walletRepository.create(handle.adapter, {
        name: 'Cash',
        accountType: 'cash',
        openingBalanceMinor: 1000000,
        icon: 'cash-bills',
        color: '#22C55E',
      });

      // November budget: 5000, spent: 3500 -> surplus: 1500
      await budgetRepository.upsert(handle.adapter, {
        categoryId: 'cat_food',
        amountMinor: 500000,
        month: 11,
        year: 2026,
      });
      await transactionRepository.create(handle.adapter, {
        title: 'Nov Groceries',
        amountMinor: 350000,
        type: 'expense',
        categoryId: 'cat_food',
        walletId: w.id,
        transactionDate: '2026-11-20',
      });

      // December budget: 5000 with rollover enabled -> effective 6500
      await budgetRepository.upsert(handle.adapter, {
        categoryId: 'cat_food',
        amountMinor: 500000,
        month: 12,
        year: 2026,
        rolloverEnabled: true,
      });
      await transactionRepository.create(handle.adapter, {
        title: 'Dec Lunch',
        amountMinor: 50000,
        type: 'expense',
        categoryId: 'cat_food',
        walletId: w.id,
        transactionDate: '2026-12-22',
      });

      const budgets = await budgetRepository.getAll(handle.adapter);
      const txns = await transactionRepository.getAll(handle.adapter);
      const cats = await categoryRepository.getAll(handle.adapter, true);

      // Reference today: Dec 22, 2026 -> 10 days remaining (Dec 22..31 inclusive)
      const [decBudget] = calculateBudgetUtilizations(budgets, txns, cats, 2026, 12, '2026-12-22');
      expect(decBudget).toBeDefined();
      expect(decBudget!.rolloverMinor).toBe(150000);
      expect(decBudget!.effectiveBudgetMinor).toBe(650000);
      expect(decBudget!.remainingMinor).toBe(600000);
      expect(decBudget!.daysRemainingInMonth).toBe(10);
      expect(decBudget!.safeToSpendPerDayMinor).toBe(60000); // ₱600/day

      const overall = calculateOverallSafeToSpend([decBudget!]);
      expect(overall.safeToSpendPerDayMinor).toBe(60000);
      expect(overall.totalRolloverMinor).toBe(150000);

      // Last day of month edge case: Dec 31 -> 1 day remaining
      const [lastDay] = calculateBudgetUtilizations(budgets, txns, cats, 2026, 12, '2026-12-31');
      expect(lastDay!.daysRemainingInMonth).toBe(1);
      expect(lastDay!.safeToSpendPerDayMinor).toBe(600000);
    } finally {
      handle.close();
    }
  });

  test('advanceRecurringDate clamps month-end & leap years accurately', () => {
    expect(advanceRecurringDate('2026-12-01', 'daily')).toBe('2026-12-02');
    expect(advanceRecurringDate('2026-12-01', 'weekly')).toBe('2026-12-08');
    expect(advanceRecurringDate('2026-12-01', 'biweekly')).toBe('2026-12-15');
    // Jan 31 -> Feb 28 (non-leap 2026) and Feb 29 (leap 2028)
    expect(advanceRecurringDate('2026-01-31', 'monthly')).toBe('2026-02-28');
    expect(advanceRecurringDate('2028-01-31', 'monthly')).toBe('2028-02-29');
    expect(advanceRecurringDate('2026-12-15', 'monthly')).toBe('2027-01-15');
    // Leap day yearly -> Feb 28 next year
    expect(advanceRecurringDate('2028-02-29', 'yearly')).toBe('2029-02-28');
  });

  test('savings goal progress, deposits, withdrawals, and auto-completion', async () => {
    const handle = createNodeSqliteAdapter(':memory:');
    try {
      await runMigrations(handle.adapter);
      const goal = await goalRepository.create(handle.adapter, {
        name: 'Emergency Fund',
        targetAmountMinor: 1000000,
        currentAmountMinor: 250000,
        targetDate: '2027-01-21',
        icon: 'shield-check',
        color: '#64D891',
      });

      const progress = calculateGoalProgress(goal, '2026-12-22');
      expect(progress.percent).toBe(25);
      expect(progress.remainingMinor).toBe(750000);
      expect(progress.daysRemaining).toBe(30);
      expect(progress.recommendedDailyMinor).toBe(25000);

      const reached = await goalRepository.adjustAmount(handle.adapter, goal.id, 800000);
      expect(reached!.isCompleted).toBe(true);
      expect(reached!.currentAmountMinor).toBe(1050000);

      const clamped = await goalRepository.adjustAmount(handle.adapter, goal.id, -2000000);
      expect(clamped!.currentAmountMinor).toBe(0);
      expect(clamped!.isCompleted).toBe(false);
    } finally {
      handle.close();
    }
  });

  test('migration 007 preserves v6 data and JSON backup round-trips all power features', async () => {
    const v6 = createNodeSqliteAdapter(':memory:');
    const target = createNodeSqliteAdapter(':memory:');
    try {
      // Build a v6 database before applying migration 007
      await v6.adapter.execAsync(`
        CREATE TABLE schema_migrations (
          version INTEGER PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          applied_at TEXT NOT NULL
        );
      `);
      for (const m of [
        migration001Initial,
        migration002ProfileAvatar,
        migration003LightTheme,
        migration004PennyAi,
        migration005UserGuide,
        migration006DefaultLightTheme,
      ]) {
        await m.up(v6.adapter);
        await v6.adapter.runAsync(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [m.version, m.name, '2026-12-01T00:00:00Z']
        );
      }

      const w1 = await walletRepository.create(v6.adapter, {
        name: 'Cash',
        accountType: 'cash',
        openingBalanceMinor: 100000,
        icon: 'cash-bills',
        color: '#22C55E',
      });
      await transactionRepository.create(v6.adapter, {
        title: 'Coffee',
        amountMinor: 15000,
        type: 'expense',
        categoryId: 'cat_food',
        walletId: w1.id,
        transactionDate: '2026-12-10',
      });

      // Upgrade v6 -> v7
      await runMigrations(v6.adapter);
      const settings = await settingsRepository.get(v6.adapter);
      expect(settings.pinLockEnabled).toBe(false);
      expect(settings.theme).toBe('light');

      const w2 = await walletRepository.create(v6.adapter, {
        name: 'Maya',
        accountType: 'ewallet',
        openingBalanceMinor: 50000,
        icon: 'wallet-maya',
        color: '#00D678',
      });

      await transferRepository.create(v6.adapter, {
        fromWalletId: w1.id,
        toWalletId: w2.id,
        amountMinor: 20000,
        feeMinor: 1000,
        transferDate: '2026-12-12',
      });
      await recurringRepository.create(v6.adapter, {
        title: 'Wi-Fi',
        amountMinor: 169900,
        type: 'expense',
        categoryId: 'cat_bills',
        walletId: w2.id,
        frequency: 'monthly',
        nextDueDate: '2026-12-28',
      });
      await goalRepository.create(v6.adapter, {
        name: 'New Laptop',
        targetAmountMinor: 5000000,
        currentAmountMinor: 1000000,
      });

      const payload = await createBackupPayload(v6.adapter);
      const rawJson = JSON.stringify(payload);

      await runMigrations(target.adapter);
      const analysis = await parseAndAnalyzeBackup(rawJson, target.adapter);
      expect(analysis.counts.transfers?.incoming).toBe(1);
      expect(analysis.counts.recurringRules?.incoming).toBe(1);
      expect(analysis.counts.savingsGoals?.incoming).toBe(1);

      const res = await restoreBackup(analysis.payload, target.adapter, 'replace');
      expect(res.restored.transfers).toBe(1);
      expect(res.restored.recurringRules).toBe(1);
      expect(res.restored.savingsGoals).toBe(1);

      // Verify legacy backup (without transfers/recurringRules/savingsGoals) still validates
      const legacy = JSON.parse(rawJson);
      delete legacy.data.transfers;
      delete legacy.data.recurringRules;
      delete legacy.data.savingsGoals;
      const legacyAnalysis = await parseAndAnalyzeBackup(JSON.stringify(legacy), target.adapter);
      expect(legacyAnalysis.counts.transfers?.incoming).toBe(0);
    } finally {
      v6.close();
      target.close();
    }
  });
});
