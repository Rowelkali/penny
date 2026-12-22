import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import type { DatabaseAdapter } from '@/database/adapter';
import { walletRepository } from '@/database/repositories/walletRepository';
import { categoryRepository } from '@/database/repositories/categoryRepository';
import { transactionRepository } from '@/database/repositories/transactionRepository';
import { budgetRepository } from '@/database/repositories/budgetRepository';
import { transferRepository } from '@/database/repositories/transferRepository';
import { recurringRepository } from '@/database/repositories/recurringRepository';
import { goalRepository } from '@/database/repositories/goalRepository';
import { settingsRepository } from '@/database/repositories/settingsRepository';
import { backupPayloadSchema } from '@/features/validation/schemas';
import type { BackupAnalysis, BackupPayloadV1, RestoreResult } from '@/types/models';
import { getTodayString } from '@/utils/dates';

export async function createBackupPayload(db: DatabaseAdapter): Promise<BackupPayloadV1> {
  const [wallets, categories, transactions, budgets, transfers, recurringRules, savingsGoals, settings] =
    await Promise.all([
      walletRepository.getAll(db),
      categoryRepository.getAll(db, true),
      transactionRepository.getAll(db),
      budgetRepository.getAll(db),
      transferRepository.getAll(db),
      recurringRepository.getAll(db),
      goalRepository.getAll(db),
      settingsRepository.get(db),
    ]);

  return {
    schemaVersion: 1,
    app: 'penny',
    exportedAt: new Date().toISOString(),
    data: {
      wallets,
      categories,
      transactions,
      budgets,
      transfers,
      recurringRules,
      savingsGoals,
      settings,
    },
  };
}

export async function exportAndShareJsonBackup(db: DatabaseAdapter): Promise<string> {
  const payload = await createBackupPayload(db);
  const json = JSON.stringify(payload, null, 2);
  const filename = `penny-backup-${getTodayString()}.json`;
  const file = new File(Paths.cache, filename);
  if (file.exists) {
    file.delete();
  }
  file.create({ intermediates: true });
  file.write(json);

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Export Penny JSON Backup',
      UTI: 'public.json',
    });
  }

  return file.uri;
}

export async function pickBackupFile(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain'],
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0]!;
  const file = new File(asset.uri);
  return await file.text();
}

export async function parseAndAnalyzeBackup(
  rawJson: string,
  db: DatabaseAdapter
): Promise<BackupAnalysis> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  const validation = backupPayloadSchema.safeParse(parsed);
  if (!validation.success) {
    const firstIssue = validation.error.issues[0];
    throw new Error(
      `Invalid Penny backup file: ${firstIssue?.path.join('.') || 'schema'} — ${firstIssue?.message || 'format mismatch'}`
    );
  }

  const payload: BackupPayloadV1 = validation.data;

  // Validate referential integrity inside the backup itself
  const incomingWalletIds = new Set(payload.data.wallets.map((w) => w.id));
  const incomingCategoryIds = new Set(payload.data.categories.map((c) => c.id));

  for (const tx of payload.data.transactions) {
    if (!incomingWalletIds.has(tx.walletId)) {
      throw new Error(`Invalid backup: transaction "${tx.title}" references missing wallet "${tx.walletId}".`);
    }
    if (!incomingCategoryIds.has(tx.categoryId)) {
      throw new Error(`Invalid backup: transaction "${tx.title}" references missing category "${tx.categoryId}".`);
    }
  }

  for (const b of payload.data.budgets) {
    if (!incomingCategoryIds.has(b.categoryId)) {
      throw new Error(`Invalid backup: budget references missing category "${b.categoryId}".`);
    }
  }

  const incomingTransfers = payload.data.transfers ?? [];
  const incomingRecurring = payload.data.recurringRules ?? [];
  const incomingGoals = payload.data.savingsGoals ?? [];

  for (const trf of incomingTransfers) {
    if (!incomingWalletIds.has(trf.fromWalletId) || !incomingWalletIds.has(trf.toWalletId)) {
      throw new Error('Invalid backup: transfer references a missing wallet.');
    }
  }

  for (const rec of incomingRecurring) {
    if (!incomingWalletIds.has(rec.walletId) || !incomingCategoryIds.has(rec.categoryId)) {
      throw new Error(`Invalid backup: recurring rule "${rec.title}" references a missing wallet or category.`);
    }
  }

  for (const g of incomingGoals) {
    if (g.walletId && !incomingWalletIds.has(g.walletId)) {
      throw new Error(`Invalid backup: savings goal "${g.name}" references a missing wallet.`);
    }
  }

  const [
    existingWallets,
    existingCategories,
    existingTransactions,
    existingBudgets,
    existingTransfers,
    existingRecurring,
    existingGoals,
  ] = await Promise.all([
    walletRepository.getAll(db),
    categoryRepository.getAll(db, true),
    transactionRepository.getAll(db),
    budgetRepository.getAll(db),
    transferRepository.getAll(db),
    recurringRepository.getAll(db),
    goalRepository.getAll(db),
  ]);

  const ew = new Set(existingWallets.map((x) => x.id));
  const ec = new Set(existingCategories.map((x) => x.id));
  const et = new Set(existingTransactions.map((x) => x.id));
  const eb = new Set(existingBudgets.map((x) => x.id));
  const etrf = new Set(existingTransfers.map((x) => x.id));
  const erec = new Set(existingRecurring.map((x) => x.id));
  const eg = new Set(existingGoals.map((x) => x.id));

  const walletDup = payload.data.wallets.filter((x) => ew.has(x.id)).length;
  const catDup = payload.data.categories.filter((x) => ec.has(x.id)).length;
  const txnDup = payload.data.transactions.filter((x) => et.has(x.id)).length;
  const budDup = payload.data.budgets.filter((x) => eb.has(x.id)).length;
  const trfDup = incomingTransfers.filter((x) => etrf.has(x.id)).length;
  const recDup = incomingRecurring.filter((x) => erec.has(x.id)).length;
  const goalDup = incomingGoals.filter((x) => eg.has(x.id)).length;

  const hasExistingData =
    existingWallets.length > 0 ||
    existingTransactions.length > 0 ||
    existingBudgets.length > 0 ||
    existingTransfers.length > 0 ||
    existingRecurring.length > 0 ||
    existingGoals.length > 0;

  return {
    payload,
    hasExistingData,
    counts: {
      wallets: {
        incoming: payload.data.wallets.length,
        duplicate: walletDup,
        newCount: payload.data.wallets.length - walletDup,
      },
      categories: {
        incoming: payload.data.categories.length,
        duplicate: catDup,
        newCount: payload.data.categories.length - catDup,
      },
      transactions: {
        incoming: payload.data.transactions.length,
        duplicate: txnDup,
        newCount: payload.data.transactions.length - txnDup,
      },
      budgets: {
        incoming: payload.data.budgets.length,
        duplicate: budDup,
        newCount: payload.data.budgets.length - budDup,
      },
      transfers: {
        incoming: incomingTransfers.length,
        duplicate: trfDup,
        newCount: incomingTransfers.length - trfDup,
      },
      recurringRules: {
        incoming: incomingRecurring.length,
        duplicate: recDup,
        newCount: incomingRecurring.length - recDup,
      },
      savingsGoals: {
        incoming: incomingGoals.length,
        duplicate: goalDup,
        newCount: incomingGoals.length - goalDup,
      },
    },
  };
}

export async function restoreBackup(
  payload: BackupPayloadV1,
  db: DatabaseAdapter,
  mode: 'merge' | 'replace'
): Promise<RestoreResult> {
  const restored = {
    wallets: 0,
    categories: 0,
    transactions: 0,
    budgets: 0,
    transfers: 0,
    recurringRules: 0,
    savingsGoals: 0,
  };
  const skippedDuplicates = {
    wallets: 0,
    categories: 0,
    transactions: 0,
    budgets: 0,
    transfers: 0,
    recurringRules: 0,
    savingsGoals: 0,
  };

  await db.withTransactionAsync(async (tx) => {
    if (mode === 'replace') {
      await tx.runAsync('DELETE FROM receipt_items');
      await tx.runAsync('DELETE FROM receipts');
      await tx.runAsync('DELETE FROM recurring_rules');
      await tx.runAsync('DELETE FROM savings_goals');
      await tx.runAsync('DELETE FROM transfers');
      await tx.runAsync('DELETE FROM transactions');
      await tx.runAsync('DELETE FROM budgets');
      await tx.runAsync('DELETE FROM wallets');
      await tx.runAsync('DELETE FROM categories');
    }

    for (const c of payload.data.categories) {
      const res = await tx.runAsync(
        `INSERT OR IGNORE INTO categories (id, name, type, icon, color, is_default, is_archived, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [c.id, c.name, c.type, c.icon, c.color, c.isDefault ? 1 : 0, c.isArchived ? 1 : 0, c.createdAt]
      );
      if (res.changes > 0) restored.categories += 1;
      else skippedDuplicates.categories += 1;
    }

    for (const w of payload.data.wallets) {
      const res = await tx.runAsync(
        `INSERT OR IGNORE INTO wallets (id, name, account_type, opening_balance_minor, icon, color, is_archived, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          w.id,
          w.name,
          w.accountType,
          Math.round(w.openingBalanceMinor),
          w.icon,
          w.color,
          w.isArchived ? 1 : 0,
          w.createdAt,
          w.updatedAt,
        ]
      );
      if (res.changes > 0) restored.wallets += 1;
      else skippedDuplicates.wallets += 1;
    }

    for (const t of payload.data.transactions) {
      const res = await tx.runAsync(
        `INSERT OR IGNORE INTO transactions (
          id, title, amount_minor, type, category_id, wallet_id, transaction_date, notes,
          source, receipt_id, is_auto_created, recognition_confidence, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          t.id,
          t.title,
          Math.round(t.amountMinor),
          t.type,
          t.categoryId,
          t.walletId,
          t.transactionDate,
          t.notes,
          t.source ?? 'manual',
          null,
          t.isAutoCreated ? 1 : 0,
          t.recognitionConfidence ?? null,
          t.createdAt,
          t.updatedAt,
        ]
      );
      if (res.changes > 0) restored.transactions += 1;
      else skippedDuplicates.transactions += 1;
    }

    for (const b of payload.data.budgets) {
      const res = await tx.runAsync(
        `INSERT OR IGNORE INTO budgets (id, category_id, amount_minor, month, year, rollover_enabled, alert_80_sent, alert_100_sent, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          b.id,
          b.categoryId,
          Math.round(b.amountMinor),
          b.month,
          b.year,
          b.rolloverEnabled ? 1 : 0,
          b.alert80Sent ? 1 : 0,
          b.alert100Sent ? 1 : 0,
          b.createdAt,
          b.updatedAt,
        ]
      );
      if (res.changes > 0) restored.budgets += 1;
      else skippedDuplicates.budgets += 1;
    }

    for (const trf of payload.data.transfers ?? []) {
      const res = await tx.runAsync(
        `INSERT OR IGNORE INTO transfers (
          id, from_wallet_id, to_wallet_id, amount_minor, fee_minor, transfer_date, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          trf.id,
          trf.fromWalletId,
          trf.toWalletId,
          Math.round(trf.amountMinor),
          Math.round(trf.feeMinor ?? 0),
          trf.transferDate,
          trf.notes ?? null,
          trf.createdAt,
          trf.updatedAt,
        ]
      );
      if (res.changes > 0) restored.transfers += 1;
      else skippedDuplicates.transfers += 1;
    }

    for (const rec of payload.data.recurringRules ?? []) {
      const res = await tx.runAsync(
        `INSERT OR IGNORE INTO recurring_rules (
          id, title, amount_minor, type, category_id, wallet_id, frequency,
          next_due_date, last_logged_date, reminder_enabled, notes, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          rec.id,
          rec.title,
          Math.round(rec.amountMinor),
          rec.type,
          rec.categoryId,
          rec.walletId,
          rec.frequency,
          rec.nextDueDate,
          rec.lastLoggedDate ?? null,
          rec.reminderEnabled ? 1 : 0,
          rec.notes ?? null,
          rec.isActive ? 1 : 0,
          rec.createdAt,
          rec.updatedAt,
        ]
      );
      if (res.changes > 0) restored.recurringRules += 1;
      else skippedDuplicates.recurringRules += 1;
    }

    for (const g of payload.data.savingsGoals ?? []) {
      const res = await tx.runAsync(
        `INSERT OR IGNORE INTO savings_goals (
          id, name, target_amount_minor, current_amount_minor, target_date,
          wallet_id, icon, color, notes, is_completed, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          g.id,
          g.name,
          Math.round(g.targetAmountMinor),
          Math.max(0, Math.round(g.currentAmountMinor ?? 0)),
          g.targetDate ?? null,
          g.walletId ?? null,
          g.icon,
          g.color,
          g.notes ?? null,
          g.isCompleted ? 1 : 0,
          g.createdAt,
          g.updatedAt,
        ]
      );
      if (res.changes > 0) restored.savingsGoals += 1;
      else skippedDuplicates.savingsGoals += 1;
    }

    if (mode === 'replace') {
      const s = payload.data.settings;
      await tx.runAsync(
        `UPDATE settings SET
          user_name = ?,
          avatar_uri = NULL,
          currency_code = ?,
          locale = ?,
          date_format = ?,
          theme = ?,
          week_start_day = ?,
          notifications_enabled = ?,
          budget_alerts_enabled = ?,
          spending_reminder_enabled = ?,
          spending_reminder_hour = ?,
          biometric_lock_enabled = ?,
          pin_lock_enabled = ?,
          onboarding_completed = 1,
          updated_at = ?
         WHERE id = 1`,
        [
          s.userName,
          s.currencyCode,
          s.locale,
          s.dateFormat,
          s.theme,
          s.weekStartDay,
          s.notificationsEnabled ? 1 : 0,
          s.budgetAlertsEnabled ? 1 : 0,
          s.spendingReminderEnabled ? 1 : 0,
          s.spendingReminderHour,
          0, // Keep biometric lock off until user explicitly re-enables on this device
          0, // Keep PIN lock off until user explicitly sets one on this device
          new Date().toISOString(),
        ]
      );
    }
  });

  return { mode, restored, skippedDuplicates };
}
