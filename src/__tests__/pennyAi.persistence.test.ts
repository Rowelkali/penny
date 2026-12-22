import fs from 'fs';
import os from 'os';
import path from 'path';
import { runMigrations } from '@/database/migrations';
import { migration001Initial } from '@/database/migrations/001_initial';
import { migration002ProfileAvatar } from '@/database/migrations/002_profile_avatar';
import { migration003LightTheme } from '@/database/migrations/003_light_theme';
import { budgetRepository } from '@/database/repositories/budgetRepository';
import { categoryRepository } from '@/database/repositories/categoryRepository';
import { receiptRepository } from '@/database/repositories/receiptRepository';
import { settingsRepository } from '@/database/repositories/settingsRepository';
import { transactionRepository } from '@/database/repositories/transactionRepository';
import { walletRepository } from '@/database/repositories/walletRepository';
import { detectDuplicateReceipt } from '@/services/ai/duplicateDetection';
import { answerFinancialQuestion } from '@/services/ai/financialAssistant';
import { createNodeSqliteAdapter } from './helpers/nodeSqliteAdapter';

describe('Penny AI — Migration v4, persistence, duplicate detection & Ask Penny AI', () => {
  test('migration 004 preserves existing transactions & settings with safe AI defaults', async () => {
    const handle = createNodeSqliteAdapter(':memory:');
    try {
      // Simulate an existing v3 database with real user data before upgrading to v4
      await handle.adapter.execAsync(`
        CREATE TABLE schema_migrations (
          version INTEGER PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          applied_at TEXT NOT NULL
        );
      `);
      for (const m of [migration001Initial, migration002ProfileAvatar, migration003LightTheme]) {
        await m.up(handle.adapter);
        await handle.adapter.runAsync(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [m.version, m.name, '2026-12-01T00:00:00Z']
        );
      }

      await handle.adapter.runAsync(
        `INSERT INTO wallets (id, name, account_type, opening_balance_minor, icon, color, is_archived, created_at, updated_at)
         VALUES ('w1', 'Cash', 'cash', 100000, 'cash-bills', '#22C55E', 0, '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')`
      );
      await handle.adapter.runAsync(
        `INSERT INTO transactions (id, title, amount_minor, type, category_id, wallet_id, transaction_date, notes, created_at, updated_at)
         VALUES ('tx1', 'Existing Lunch', 25000, 'expense', 'cat_food', 'w1', '2026-12-10', 'Preserved', '2026-12-10T00:00:00Z', '2026-12-10T00:00:00Z')`
      );

      // Run full migrations (applies 004 only)
      await runMigrations(handle.adapter);

      const txns = await transactionRepository.getAll(handle.adapter);
      expect(txns.length).toBe(1);
      expect(txns[0]!.title).toBe('Existing Lunch');
      expect(txns[0]!.amountMinor).toBe(25000);
      expect(txns[0]!.source).toBe('manual');
      expect(txns[0]!.isAutoCreated).toBe(false);
      expect(txns[0]!.receiptId).toBeNull();

      const settings = await settingsRepository.get(handle.adapter);
      expect(settings.theme).toBe('light');
      expect(settings.currencyCode).toBe('PHP');
      expect(settings.aiEnabled).toBe(true);
      expect(settings.receiptScannerEnabled).toBe(true);
      expect(settings.aiAutoSaveEnabled).toBe(false); // Disabled by default!
      expect(settings.aiDefaultScanMode).toBe('auto');
      expect(settings.aiRetainReceiptImages).toBe(true);
    } finally {
      handle.close();
    }
  });

  test('persists receipts, line items, and transaction linking across database reopen', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'penny-ai-db-'));
    const dbFile = path.join(tmpDir, 'penny.sqlite');

    const db1 = createNodeSqliteAdapter(dbFile);
    try {
      await runMigrations(db1.adapter);
      const wallet = await walletRepository.create(db1.adapter, {
        name: 'Cash',
        accountType: 'cash',
        openingBalanceMinor: 500000,
        icon: 'cash-bills',
        color: '#22C55E',
      });

      const tx = await transactionRepository.create(db1.adapter, {
        title: 'SM Supermarket',
        amountMinor: 27500,
        type: 'expense',
        categoryId: 'cat_food',
        walletId: wallet.id,
        transactionDate: '2026-12-20',
        source: 'receipt_scan',
        recognitionConfidence: 93,
      });

      const rcpt = await receiptRepository.create(db1.adapter, {
        imagePath: 'file:///local/penny-receipts/r1.jpg',
        imageHash: 'abc123sha256',
        merchantName: 'SM Supermarket',
        documentType: 'expense_receipt',
        transactionDate: '2026-12-20',
        amountMinor: 27500,
        currencyCode: 'PHP',
        ocrText: 'SM SUPERMARKET TOTAL 275.00',
        confidenceScore: 93,
        processingStatus: 'saved',
        transactionId: tx.id,
        items: [
          { name: 'Fresh Milk 1L', quantity: 2, unitPriceMinor: 9500, totalMinor: 19000, categoryId: 'cat_food' },
          { name: 'Bread Loaf', quantity: 1, unitPriceMinor: 8500, totalMinor: 8500, categoryId: 'cat_food' },
        ],
      });
      await receiptRepository.linkTransaction(db1.adapter, rcpt.id, tx.id);
    } finally {
      db1.close();
    }

    // Reopen from disk
    const db2 = createNodeSqliteAdapter(dbFile);
    try {
      const receipts = await receiptRepository.getAllWithItems(db2.adapter);
      expect(receipts.length).toBe(1);
      expect(receipts[0]!.items.length).toBe(2);
      expect(receipts[0]!.imageHash).toBe('abc123sha256');

      const txns = await transactionRepository.getAll(db2.adapter);
      expect(txns[0]!.receiptId).toBe(receipts[0]!.id);
      expect(txns[0]!.source).toBe('receipt_scan');
      expect(txns[0]!.recognitionConfidence).toBe(93);

      // Remove image ONLY -> keeps transaction AND receipt metadata!
      const oldPath = await receiptRepository.removeImageOnly(db2.adapter, receipts[0]!.id);
      expect(oldPath).toBe('file:///local/penny-receipts/r1.jpg');
      const afterRemoveImg = await receiptRepository.getById(db2.adapter, receipts[0]!.id);
      expect(afterRemoveImg?.imagePath).toBeNull();
      expect((await transactionRepository.getAll(db2.adapter)).length).toBe(1);

      // Delete receipt keeping linked transaction
      const delKeep = await receiptRepository.delete(db2.adapter, receipts[0]!.id, false);
      expect(delKeep.deleted).toBe(true);
      expect(delKeep.deletedTransactionId).toBeNull();
      expect((await transactionRepository.getAll(db2.adapter)).length).toBe(1);
      expect((await transactionRepository.getAll(db2.adapter))[0]!.receiptId).toBeNull();

      // Create another linked receipt and explicitly delete BOTH
      const tx2 = await transactionRepository.getAll(db2.adapter);
      const rcpt2 = await receiptRepository.create(db2.adapter, {
        merchantName: 'Second Receipt',
        amountMinor: 27500,
        transactionId: tx2[0]!.id,
      });
      const delBoth = await receiptRepository.delete(db2.adapter, rcpt2.id, true);
      expect(delBoth.deleted).toBe(true);
      expect(delBoth.deletedTransactionId).toBe(tx2[0]!.id);
      expect((await transactionRepository.getAll(db2.adapter)).length).toBe(0);
    } finally {
      db2.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('detects duplicate receipts by image hash, exact match, and fuzzy match', () => {
    const existingReceipts = [
      {
        id: 'rc1',
        imagePath: '/local/1.jpg',
        imageHash: 'hash_xyz',
        merchantName: 'SM Supermarket Manila',
        documentType: 'expense_receipt' as const,
        transactionDate: '2026-12-20',
        amountMinor: 27500,
        currencyCode: 'PHP',
        ocrText: null,
        confidenceScore: 95,
        processingStatus: 'saved' as const,
        transactionId: 'tx1',
        createdAt: '2026-12-20T01:00:00Z',
        updatedAt: '2026-12-20T01:00:00Z',
      },
    ];
    const existingTransactions = [
      {
        id: 'tx1',
        title: 'SM Supermarket Manila',
        amountMinor: 27500,
        type: 'expense' as const,
        categoryId: 'cat_food',
        walletId: 'w1',
        transactionDate: '2026-12-20',
        notes: null,
        source: 'receipt_scan' as const,
        receiptId: 'rc1',
        isAutoCreated: false,
        recognitionConfidence: 95,
        createdAt: '2026-12-20T01:00:00Z',
        updatedAt: '2026-12-20T01:00:00Z',
      },
    ];

    // Exact image hash match
    const byHash = detectDuplicateReceipt(
      { imageHash: 'hash_xyz', amountMinor: 100, currencyCode: 'PHP' },
      existingReceipts,
      existingTransactions
    );
    expect(byHash.hasPotentialDuplicate).toBe(true);
    expect(byHash.matches[0]!.matchType).toBe('image_hash');

    // Exact merchant + date + amount
    const byExact = detectDuplicateReceipt(
      { merchantName: 'SM Supermarket Manila', transactionDate: '2026-12-20', amountMinor: 27500, currencyCode: 'PHP' },
      existingReceipts,
      existingTransactions
    );
    expect(byExact.hasPotentialDuplicate).toBe(true);
    expect(byExact.matches[0]!.matchType).toBe('exact');

    // Fuzzy merchant + 1 day difference
    const byFuzzy = detectDuplicateReceipt(
      { merchantName: 'SM Supermarket', transactionDate: '2026-12-21', amountMinor: 27500, currencyCode: 'PHP' },
      existingReceipts,
      existingTransactions
    );
    expect(byFuzzy.hasPotentialDuplicate).toBe(true);
    expect(byFuzzy.matches[0]!.matchType).toBe('fuzzy');

    // Clearly distinct transaction
    const distinct = detectDuplicateReceipt(
      { merchantName: 'Jollibee', transactionDate: '2026-12-20', amountMinor: 15000, currencyCode: 'PHP' },
      existingReceipts,
      existingTransactions
    );
    expect(distinct.hasPotentialDuplicate).toBe(false);
  });

  test('Ask Penny AI computes accurate local SQLite answers and handles empty database', async () => {
    const handle = createNodeSqliteAdapter(':memory:');
    try {
      await runMigrations(handle.adapter);
      const settings = await settingsRepository.get(handle.adapter);
      const categories = await categoryRepository.getAll(handle.adapter, true);

      // Empty database check
      const emptyAnswer = answerFinancialQuestion('How much did I spend this month?', {
        wallets: [],
        categories,
        transactions: [],
        transactionsWithDetails: [],
        budgets: [],
        settings,
        referenceDate: '2026-12-21',
      });
      expect(emptyAnswer.text).toMatch(/don’t have any recorded transactions/i);
      expect(emptyAnswer.evidence?.recordCount).toBe(0);

      // Seed real synthetic records
      const w = await walletRepository.create(handle.adapter, {
        name: 'Cash',
        accountType: 'cash',
        openingBalanceMinor: 1000000,
        icon: 'cash-bills',
        color: '#22C55E',
      });
      await transactionRepository.create(handle.adapter, {
        title: 'Monthly Salary',
        amountMinor: 3000000,
        type: 'income',
        categoryId: 'cat_salary',
        walletId: w.id,
        transactionDate: '2026-12-01',
      });
      await transactionRepository.create(handle.adapter, {
        title: 'SM Groceries',
        amountMinor: 320000,
        type: 'expense',
        categoryId: 'cat_food',
        walletId: w.id,
        transactionDate: '2026-12-18',
      });
      await transactionRepository.create(handle.adapter, {
        title: 'Grab Ride',
        amountMinor: 45000,
        type: 'expense',
        categoryId: 'cat_transport',
        walletId: w.id,
        transactionDate: '2026-12-19',
      });
      await budgetRepository.upsert(handle.adapter, {
        categoryId: 'cat_food',
        amountMinor: 500000,
        month: 12,
        year: 2026,
      });

      const ctx = {
        wallets: await walletRepository.getAll(handle.adapter),
        categories,
        transactions: await transactionRepository.getAll(handle.adapter),
        transactionsWithDetails: await transactionRepository.getAllWithDetails(handle.adapter),
        budgets: await budgetRepository.getAll(handle.adapter),
        settings,
        referenceDate: '2026-12-21',
      };

      const spend = answerFinancialQuestion('How much did I spend this month?', ctx);
      expect(spend.text).toContain('3,650.00');

      const biggest = answerFinancialQuestion('What is my biggest expense category?', ctx);
      expect(biggest.text).toContain('Food');

      const transport = answerFinancialQuestion('How much did I spend on transportation?', ctx);
      expect(transport.text).toContain('450.00');

      const compare = answerFinancialQuestion('Compare my income and expenses this month.', ctx);
      expect(compare.text).toContain('30,000.00');
      expect(compare.text).toContain('3,650.00');

      const top = answerFinancialQuestion('Show my five most expensive transactions.', ctx);
      expect(top.transactions?.length).toBe(2);
      expect(top.transactions?.[0]?.title).toBe('SM Groceries');

      const foodBudget = answerFinancialQuestion('How much is left in my food budget?', ctx);
      expect(foodBudget.text).toContain('1,800.00');

      const week = answerFinancialQuestion('Summarize my financial activity last week.', ctx);
      expect(week.evidence?.recordCount).toBe(2);
    } finally {
      handle.close();
    }
  });
});
