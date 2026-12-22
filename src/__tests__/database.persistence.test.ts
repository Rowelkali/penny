import fs from 'fs';
import os from 'os';
import path from 'path';
import { runMigrations } from '@/database/migrations';
import { budgetRepository } from '@/database/repositories/budgetRepository';
import { categoryRepository } from '@/database/repositories/categoryRepository';
import { settingsRepository } from '@/database/repositories/settingsRepository';
import { transactionRepository } from '@/database/repositories/transactionRepository';
import { walletRepository } from '@/database/repositories/walletRepository';
import { calculateBudgetUtilizations, calculateTotalBalance } from '@/services/finance/calculations';
import { createNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

describe('SQLite migrations, constraints, CRUD, and restart persistence', () => {
  test('seeds default categories with ZERO fake demo transactions', async () => {
    const handle = createNodeSqliteAdapter(':memory:');
    try {
      await runMigrations(handle.adapter);
      const cats = await categoryRepository.getAll(handle.adapter, true);
      const txns = await transactionRepository.getAll(handle.adapter);
      const settings = await settingsRepository.get(handle.adapter);

      expect(cats.length).toBe(15);
      expect(txns.length).toBe(0);
      expect(settings.currencyCode).toBe('PHP');
      expect(settings.theme).toBe('light'); // Light mode is the default theme
      expect(settings.onboardingCompleted).toBe(false);
      expect(settings.guideCompleted).toBe(false);

      await settingsRepository.update(handle.adapter, { guideCompleted: true });
      const updated = await settingsRepository.get(handle.adapter);
      expect(updated.guideCompleted).toBe(true);
    } finally {
      handle.close();
    }
  });

  test('enforces foreign key and positive amount CHECK constraints', async () => {
    const handle = createNodeSqliteAdapter(':memory:');
    try {
      await runMigrations(handle.adapter);
      const w = await walletRepository.create(handle.adapter, {
        name: 'Cash',
        accountType: 'cash',
        openingBalanceMinor: 0,
        icon: 'banknote',
        color: '#64D891',
      });

      // Invalid foreign key must fail
      await expect(
        handle.adapter.runAsync(
          `INSERT INTO transactions (id, title, amount_minor, type, category_id, wallet_id, transaction_date, notes, created_at, updated_at)
           VALUES ('bad1', 'Test', 100, 'expense', 'missing_cat', ?, '2026-12-20', NULL, '2026-12-20T00:00:00Z', '2026-12-20T00:00:00Z')`,
          [w.id]
        )
      ).rejects.toThrow();

      // Zero/negative amount must fail CHECK constraint
      await expect(
        handle.adapter.runAsync(
          `INSERT INTO transactions (id, title, amount_minor, type, category_id, wallet_id, transaction_date, notes, created_at, updated_at)
           VALUES ('bad2', 'Zero', 0, 'expense', 'cat_food', ?, '2026-12-20', NULL, '2026-12-20T00:00:00Z', '2026-12-20T00:00:00Z')`,
          [w.id]
        )
      ).rejects.toThrow();
    } finally {
      handle.close();
    }
  });

  test('recalculates balances and budgets immediately after edit and delete', async () => {
    const handle = createNodeSqliteAdapter(':memory:');
    try {
      await runMigrations(handle.adapter);
      const w = await walletRepository.create(handle.adapter, {
        name: 'GCash',
        accountType: 'ewallet',
        openingBalanceMinor: 500_000,
        icon: 'smartphone',
        color: '#CE82CD',
      });
      await budgetRepository.upsert(handle.adapter, {
        categoryId: 'cat_food',
        amountMinor: 200_000,
        month: 12,
        year: 2026,
      });

      const t = await transactionRepository.create(handle.adapter, {
        title: 'Dinner',
        amountMinor: 100_000,
        type: 'expense',
        categoryId: 'cat_food',
        walletId: w.id,
        transactionDate: '2026-12-15',
      });

      const check = async () => {
        const ws = await walletRepository.getAll(handle.adapter);
        const ts = await transactionRepository.getAll(handle.adapter);
        const cs = await categoryRepository.getAll(handle.adapter, true);
        const bs = await budgetRepository.getAll(handle.adapter);
        return {
          total: calculateTotalBalance(ws, ts),
          foodBudget: calculateBudgetUtilizations(bs, ts, cs, 2026, 12)[0]!,
        };
      };

      const afterAdd = await check();
      expect(afterAdd.total).toBe(400_000);
      expect(afterAdd.foodBudget.spentMinor).toBe(100_000);

      await transactionRepository.update(handle.adapter, t.id, { amountMinor: 180_000 });
      const afterEdit = await check();
      expect(afterEdit.total).toBe(320_000);
      expect(afterEdit.foodBudget.spentMinor).toBe(180_000);
      expect(afterEdit.foodBudget.status).toBe('warning');

      await transactionRepository.delete(handle.adapter, t.id);
      const afterDelete = await check();
      expect(afterDelete.total).toBe(500_000);
      expect(afterDelete.foodBudget.spentMinor).toBe(0);
    } finally {
      handle.close();
    }
  });

  test('persists all records across real file-backed database close and reopen', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'penny-test-'));
    const dbPath = path.join(tmpDir, 'penny-persist.db');

    try {
      // Session 1: write data and close
      const session1 = createNodeSqliteAdapter(dbPath);
      await runMigrations(session1.adapter);
      const w = await walletRepository.create(session1.adapter, {
        name: 'Savings',
        accountType: 'savings',
        openingBalanceMinor: 1_000_000,
        icon: 'piggy-bank',
        color: '#FFF65C',
      });
      await transactionRepository.create(session1.adapter, {
        title: 'Bonus',
        amountMinor: 250_000,
        type: 'income',
        categoryId: 'cat_salary',
        walletId: w.id,
        transactionDate: '2026-12-20',
      });
      await settingsRepository.update(session1.adapter, {
        userName: 'Maya',
        avatarUri: 'file:///docs/penny-avatar-1.jpg',
        currencyCode: 'USD',
        locale: 'en-US',
        theme: 'light',
        onboardingCompleted: true,
      });
      session1.close();

      // Session 2: reopen from disk and verify everything persisted
      const session2 = createNodeSqliteAdapter(dbPath);
      await runMigrations(session2.adapter);
      const ws = await walletRepository.getAll(session2.adapter);
      const ts = await transactionRepository.getAll(session2.adapter);
      const s = await settingsRepository.get(session2.adapter);

      expect(ws).toHaveLength(1);
      expect(ts).toHaveLength(1);
      expect(calculateTotalBalance(ws, ts)).toBe(1_250_000);
      expect(s.userName).toBe('Maya');
      expect(s.avatarUri).toBe('file:///docs/penny-avatar-1.jpg');
      expect(s.currencyCode).toBe('USD');
      expect(s.theme).toBe('light');
      expect(s.onboardingCompleted).toBe(true);

      // Invalid theme value must be rejected by CHECK constraint
      await expect(
        session2.adapter.runAsync("UPDATE settings SET theme = 'neon' WHERE id = 1")
      ).rejects.toThrow();

      // Verify reset clears avatarUri back to null
      const reset = await settingsRepository.resetAllUserData(session2.adapter, true);
      expect(reset.avatarUri).toBeNull();
      session2.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
