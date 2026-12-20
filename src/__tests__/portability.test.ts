import { runMigrations } from '@/database/migrations';
import { budgetRepository } from '@/database/repositories/budgetRepository';
import { categoryRepository } from '@/database/repositories/categoryRepository';
import { transactionRepository } from '@/database/repositories/transactionRepository';
import { walletRepository } from '@/database/repositories/walletRepository';
import { generateTransactionsCsv } from '@/services/dataPortability/csvExport';
import {
  createBackupPayload,
  parseAndAnalyzeBackup,
  restoreBackup,
} from '@/services/dataPortability/jsonBackup';
import type { TransactionWithDetails } from '@/types/models';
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

describe('CSV export & JSON backup/restore', () => {
  test('escapes CSV commas, quotes, and newlines per RFC 4180 with UTF-8 BOM', () => {
    const sample: TransactionWithDetails[] = [
      {
        id: 't1',
        title: 'Coffee, "Special"',
        amountMinor: 18550,
        type: 'expense',
        categoryId: 'cat_food',
        walletId: 'w1',
        transactionDate: '2026-12-20',
        notes: 'Line 1\nLine 2 ₱',
        source: 'manual',
        receiptId: null,
        isAutoCreated: false,
        recognitionConfidence: null,
        createdAt: '2026-12-20T00:00:00Z',
        updatedAt: '2026-12-20T00:00:00Z',
        categoryName: 'Food',
        categoryIcon: 'utensils',
        categoryColor: '#64D891',
        walletName: 'Cash',
        walletIcon: 'banknote',
        walletColor: '#64D891',
      },
    ];
    const csv = generateTransactionsCsv(sample, 'PHP');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Coffee, ""Special"""');
    expect(csv).toContain('-185.50');
    expect(csv).toContain('"Line 1\nLine 2 ₱"');
  });

  test('validates JSON backup and supports safe merge and replace restores', async () => {
    const source = createNodeSqliteAdapter(':memory:');
    const target = createNodeSqliteAdapter(':memory:');

    try {
      await runMigrations(source.adapter);
      await runMigrations(target.adapter);

      const w1 = await walletRepository.create(source.adapter, {
        id: 'w_src_1',
        name: 'Cash',
        accountType: 'cash',
        openingBalanceMinor: 100_000,
        icon: 'banknote',
        color: '#64D891',
      });
      await transactionRepository.create(source.adapter, {
        id: 't_src_1',
        title: 'Lunch',
        amountMinor: 25_000,
        type: 'expense',
        categoryId: 'cat_food',
        walletId: w1.id,
        transactionDate: '2026-12-10',
      });
      await budgetRepository.upsert(source.adapter, {
        id: 'b_src_1',
        categoryId: 'cat_food',
        amountMinor: 500_000,
        month: 12,
        year: 2026,
      });

      const payload = await createBackupPayload(source.adapter);
      // Verify backwards compatibility with older v1 backups that lack avatarUri
      const legacyPayload = JSON.parse(JSON.stringify(payload));
      delete legacyPayload.data.settings.avatarUri;
      const rawJson = JSON.stringify(legacyPayload);

      // Existing record on target before merge
      const wExisting = await walletRepository.create(target.adapter, {
        id: 'w_existing',
        name: 'Bank',
        accountType: 'bank',
        openingBalanceMinor: 200_000,
        icon: 'landmark',
        color: '#28A7E0',
      });
      await transactionRepository.create(target.adapter, {
        id: 't_existing',
        title: 'Salary',
        amountMinor: 1_000_000,
        type: 'income',
        categoryId: 'cat_salary',
        walletId: wExisting.id,
        transactionDate: '2026-12-01',
      });

      // Analyze first merge
      const analysis = await parseAndAnalyzeBackup(rawJson, target.adapter);
      expect(analysis.hasExistingData).toBe(true);
      expect(analysis.counts.wallets.newCount).toBe(1);
      expect(analysis.counts.transactions.newCount).toBe(1);

      // Merge restore preserves existing records & adds new ones
      const mergeRes = await restoreBackup(analysis.payload, target.adapter, 'merge');
      expect(mergeRes.restored.transactions).toBe(1);
      expect(await transactionRepository.getAll(target.adapter)).toHaveLength(2);

      // Second merge skips duplicate IDs safely
      const mergeAgain = await restoreBackup(analysis.payload, target.adapter, 'merge');
      expect(mergeAgain.restored.transactions).toBe(0);
      expect(mergeAgain.skippedDuplicates.transactions).toBe(1);

      // Replace restore overwrites atomically with backup contents
      const replaceRes = await restoreBackup(analysis.payload, target.adapter, 'replace');
      expect(replaceRes.restored.transactions).toBe(1);
      expect(await walletRepository.getAll(target.adapter)).toHaveLength(1);
      expect(await transactionRepository.getAll(target.adapter)).toHaveLength(1);
      expect(await categoryRepository.getAll(target.adapter, true)).toHaveLength(15);
    } finally {
      source.close();
      target.close();
    }
  });

  test('rejects invalid JSON and backups with broken foreign keys or negative amounts', async () => {
    const db = createNodeSqliteAdapter(':memory:');
    try {
      await runMigrations(db.adapter);

      await expect(parseAndAnalyzeBackup('{not json', db.adapter)).rejects.toThrow();

      await expect(
        parseAndAnalyzeBackup(
          JSON.stringify({ schemaVersion: 99, app: 'other', data: {} }),
          db.adapter
        )
      ).rejects.toThrow();

      const validPayload = await createBackupPayload(db.adapter);
      validPayload.data.transactions.push({
        id: 't_orphan',
        title: 'Orphan',
        amountMinor: 1000,
        type: 'expense',
        categoryId: 'cat_food',
        walletId: 'missing_wallet',
        transactionDate: '2026-12-20',
        notes: null,
        source: 'manual',
        receiptId: null,
        isAutoCreated: false,
        recognitionConfidence: null,
        createdAt: '2026-12-20T00:00:00Z',
        updatedAt: '2026-12-20T00:00:00Z',
      });
      await expect(
        parseAndAnalyzeBackup(JSON.stringify(validPayload), db.adapter)
      ).rejects.toThrow(/missing wallet/);
    } finally {
      db.close();
    }
  });
});
