import { create } from 'zustand';
import {
  budgetRepository,
  categoryRepository,
  getDatabase,
  receiptRepository,
  settingsRepository,
  transactionRepository,
  walletRepository,
  DEFAULT_SETTINGS,
} from '@/database';
import type { CreateWalletInput, UpdateWalletInput } from '@/database/repositories/walletRepository';
import type { CreateCategoryInput, UpdateCategoryInput } from '@/database/repositories/categoryRepository';
import type { CreateTransactionInput, UpdateTransactionInput } from '@/database/repositories/transactionRepository';
import type { CreateReceiptInput, UpdateReceiptInput } from '@/database/repositories/receiptRepository';
import type { UpsertBudgetInput } from '@/database/repositories/budgetRepository';
import type { UpdateSettingsInput } from '@/database/repositories/settingsRepository';
import { evaluateAndDispatchBudgetAlerts, syncSpendingReminderSchedule } from '@/services/notifications/notificationService';
import { persistBiometricLockFlag } from '@/services/security/biometricService';
import { restoreBackup } from '@/services/dataPortability/jsonBackup';
import { deleteAvatarFile } from '@/services/profile/avatarService';
import { deleteAllReceiptImages, deleteReceiptImageFile } from '@/services/ai/receiptImageService';
import type {
  BackupPayloadV1,
  Budget,
  Category,
  ReceiptWithItems,
  RestoreResult,
  Settings,
  ToastMessage,
  Transaction,
  TransactionWithDetails,
  Wallet,
} from '@/types/models';
import { generateId } from '@/utils/id';

const nowDate = new Date();

interface PennyState {
  initialized: boolean;
  loading: boolean;
  error: string | null;
  settings: Settings;
  wallets: Wallet[];
  categories: Category[];
  transactions: Transaction[];
  transactionsWithDetails: TransactionWithDetails[];
  receipts: ReceiptWithItems[];
  budgets: Budget[];
  selectedMonth: number;
  selectedYear: number;
  toasts: ToastMessage[];
  isUnlocked: boolean;

  // Lifecycle
  initialize: () => Promise<void>;
  refreshAll: () => Promise<void>;
  setSelectedPeriod: (year: number, month: number) => void;
  setUnlocked: (unlocked: boolean) => void;
  showToast: (message: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
  clearError: () => void;

  // Transactions
  addTransaction: (input: CreateTransactionInput) => Promise<Transaction>;
  updateTransaction: (id: string, input: UpdateTransactionInput) => Promise<Transaction | null>;
  deleteTransaction: (id: string) => Promise<boolean>;

  // Wallets
  addWallet: (input: CreateWalletInput) => Promise<Wallet>;
  updateWallet: (id: string, input: UpdateWalletInput) => Promise<Wallet | null>;
  archiveWallet: (id: string) => Promise<void>;
  unarchiveWallet: (id: string) => Promise<void>;
  deleteWallet: (id: string, deleteTransactions?: boolean) => Promise<void>;

  // Categories
  addCategory: (input: CreateCategoryInput) => Promise<Category>;
  updateCategory: (id: string, input: UpdateCategoryInput) => Promise<Category | null>;
  archiveCategory: (id: string) => Promise<void>;
  unarchiveCategory: (id: string) => Promise<void>;

  // Budgets
  upsertBudget: (input: UpsertBudgetInput) => Promise<Budget>;
  deleteBudget: (id: string) => Promise<boolean>;

  // Receipts & Penny AI
  saveReceiptAndTransaction: (opts: {
    transaction: CreateTransactionInput;
    receipt: CreateReceiptInput;
    existingReceiptId?: string | null;
    isAutoSaved?: boolean;
  }) => Promise<{ transaction: Transaction; receipt: ReceiptWithItems }>;
  updateReceiptRecord: (id: string, input: UpdateReceiptInput) => Promise<ReceiptWithItems | null>;
  removeReceiptImage: (id: string) => Promise<void>;
  deleteReceipt: (id: string, deleteLinkedTransaction?: boolean) => Promise<boolean>;

  // Settings & Data
  updateSettings: (input: UpdateSettingsInput) => Promise<Settings>;
  completeOnboarding: (opts: {
    userName?: string;
    avatarUri?: string | null;
    currencyCode: string;
    locale: string;
    firstWallet?: Omit<CreateWalletInput, 'id'> | null;
    firstBudget?: { categoryId: string; amountMinor: number } | null;
  }) => Promise<void>;
  restoreFromBackup: (payload: BackupPayloadV1, mode: 'merge' | 'replace') => Promise<RestoreResult>;
  clearAllData: () => Promise<void>;
}

export const usePennyStore = create<PennyState>((set, get) => ({
  initialized: false,
  loading: false,
  error: null,
  settings: DEFAULT_SETTINGS,
  wallets: [],
  categories: [],
  transactions: [],
  transactionsWithDetails: [],
  receipts: [],
  budgets: [],
  selectedMonth: nowDate.getMonth() + 1,
  selectedYear: nowDate.getFullYear(),
  toasts: [],
  isUnlocked: true,

  showToast(message, type = 'success') {
    const id = generateId('toast');
    set((state) => ({ toasts: [...state.toasts, { id, message, type }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 3200);
  },

  dismissToast(id) {
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },

  clearError() {
    set({ error: null });
  },

  setUnlocked(unlocked) {
    set({ isUnlocked: unlocked });
  },

  setSelectedPeriod(year, month) {
    set({ selectedYear: year, selectedMonth: month });
  },

  async initialize() {
    if (get().initialized || get().loading) return;
    set({ loading: true, error: null });
    try {
      const db = await getDatabase();
      const [settings, wallets, categories, transactions, transactionsWithDetails, receipts, budgets] =
        await Promise.all([
          settingsRepository.get(db),
          walletRepository.getAll(db),
          categoryRepository.getAll(db, true),
          transactionRepository.getAll(db),
          transactionRepository.getAllWithDetails(db),
          receiptRepository.getAllWithItems(db),
          budgetRepository.getAll(db),
        ]);

      set({
        settings,
        wallets,
        categories,
        transactions,
        transactionsWithDetails,
        receipts,
        budgets,
        initialized: true,
        loading: false,
        isUnlocked: !settings.biometricLockEnabled,
      });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to initialize local database.',
        loading: false,
      });
    }
  },

  async refreshAll() {
    const db = await getDatabase();
    const [settings, wallets, categories, transactions, transactionsWithDetails, receipts, budgets] =
      await Promise.all([
        settingsRepository.get(db),
        walletRepository.getAll(db),
        categoryRepository.getAll(db, true),
        transactionRepository.getAll(db),
        transactionRepository.getAllWithDetails(db),
        receiptRepository.getAllWithItems(db),
        budgetRepository.getAll(db),
      ]);
    set({
      settings,
      wallets,
      categories,
      transactions,
      transactionsWithDetails,
      receipts,
      budgets,
    });
  },

  async addTransaction(input) {
    const db = await getDatabase();
    const created = await transactionRepository.create(db, input);
    const alert =
      created.type === 'expense'
        ? await evaluateAndDispatchBudgetAlerts(db, created.categoryId, created.transactionDate, get().settings)
        : null;
    await get().refreshAll();
    if (alert) {
      get().showToast(
        `${alert.categoryName} budget reached ${Math.round(alert.utilizationPercent)}%`,
        alert.threshold === 100 ? 'error' : 'warning'
      );
    } else {
      get().showToast(created.type === 'income' ? 'Income saved' : 'Expense saved', 'success');
    }
    return created;
  },

  async updateTransaction(id, input) {
    const db = await getDatabase();
    const previous = await transactionRepository.getById(db, id);
    const updated = await transactionRepository.update(db, id, input);
    if (updated) {
      if (previous && previous.type === 'expense') {
        await evaluateAndDispatchBudgetAlerts(db, previous.categoryId, previous.transactionDate, get().settings);
      }
      if (updated.type === 'expense') {
        await evaluateAndDispatchBudgetAlerts(db, updated.categoryId, updated.transactionDate, get().settings);
      }
      await get().refreshAll();
      get().showToast('Transaction updated', 'success');
    }
    return updated;
  },

  async deleteTransaction(id) {
    const db = await getDatabase();
    const existing = await transactionRepository.getById(db, id);
    const deleted = await transactionRepository.delete(db, id);
    if (deleted) {
      if (existing && existing.type === 'expense') {
        await evaluateAndDispatchBudgetAlerts(db, existing.categoryId, existing.transactionDate, get().settings);
      }
      await get().refreshAll();
      get().showToast('Transaction deleted', 'info');
    }
    return deleted;
  },

  async addWallet(input) {
    const db = await getDatabase();
    const created = await walletRepository.create(db, input);
    await get().refreshAll();
    get().showToast(`Wallet "${created.name}" added`, 'success');
    return created;
  },

  async updateWallet(id, input) {
    const db = await getDatabase();
    const updated = await walletRepository.update(db, id, input);
    if (updated) {
      await get().refreshAll();
      get().showToast('Wallet updated', 'success');
    }
    return updated;
  },

  async archiveWallet(id) {
    const db = await getDatabase();
    await walletRepository.archive(db, id);
    await get().refreshAll();
    get().showToast('Wallet archived', 'info');
  },

  async unarchiveWallet(id) {
    const db = await getDatabase();
    await walletRepository.unarchive(db, id);
    await get().refreshAll();
    get().showToast('Wallet restored', 'success');
  },

  async deleteWallet(id, deleteTransactions = false) {
    const db = await getDatabase();
    if (deleteTransactions) {
      await walletRepository.deleteWithTransactions(db, id);
    } else {
      await walletRepository.delete(db, id);
    }
    await get().refreshAll();
    get().showToast('Wallet deleted', 'info');
  },

  async addCategory(input) {
    const db = await getDatabase();
    const created = await categoryRepository.create(db, input);
    await get().refreshAll();
    get().showToast(`Category "${created.name}" added`, 'success');
    return created;
  },

  async updateCategory(id, input) {
    const db = await getDatabase();
    const updated = await categoryRepository.update(db, id, input);
    if (updated) {
      await get().refreshAll();
      get().showToast('Category updated', 'success');
    }
    return updated;
  },

  async archiveCategory(id) {
    const db = await getDatabase();
    await categoryRepository.archive(db, id);
    await get().refreshAll();
    get().showToast('Category archived', 'info');
  },

  async unarchiveCategory(id) {
    const db = await getDatabase();
    await categoryRepository.unarchive(db, id);
    await get().refreshAll();
    get().showToast('Category restored', 'success');
  },

  async upsertBudget(input) {
    const db = await getDatabase();
    const budget = await budgetRepository.upsert(db, input);
    await get().refreshAll();
    get().showToast('Budget saved', 'success');
    return budget;
  },

  async deleteBudget(id) {
    const db = await getDatabase();
    const ok = await budgetRepository.delete(db, id);
    if (ok) {
      await get().refreshAll();
      get().showToast('Budget deleted', 'info');
    }
    return ok;
  },

  async saveReceiptAndTransaction({ transaction, receipt, existingReceiptId, isAutoSaved }) {
    const db = await getDatabase();
    const savedTx = await transactionRepository.create(db, {
      ...transaction,
      source: isAutoSaved ? 'receipt_auto' : 'receipt_scan',
      isAutoCreated: Boolean(isAutoSaved),
    });

    let savedReceipt: ReceiptWithItems;
    if (existingReceiptId) {
      const updated = await receiptRepository.update(db, existingReceiptId, {
        ...receipt,
        transactionId: savedTx.id,
        processingStatus: 'saved',
      });
      savedReceipt =
        updated ??
        (await receiptRepository.create(db, {
          ...receipt,
          transactionId: savedTx.id,
          processingStatus: 'saved',
        }));
    } else {
      savedReceipt = await receiptRepository.create(db, {
        ...receipt,
        transactionId: savedTx.id,
        processingStatus: 'saved',
      });
    }

    await transactionRepository.update(db, savedTx.id, { receiptId: savedReceipt.id });

    const alert =
      savedTx.type === 'expense'
        ? await evaluateAndDispatchBudgetAlerts(
            db,
            savedTx.categoryId,
            savedTx.transactionDate,
            get().settings
          )
        : null;

    await get().refreshAll();

    if (alert) {
      get().showToast(
        `${alert.categoryName} budget reached ${Math.round(alert.utilizationPercent)}%`,
        alert.threshold === 100 ? 'error' : 'warning'
      );
    } else {
      get().showToast(
        isAutoSaved ? 'Receipt auto-saved by Penny AI' : 'Receipt & transaction saved',
        'success'
      );
    }

    return { transaction: { ...savedTx, receiptId: savedReceipt.id }, receipt: savedReceipt };
  },

  async updateReceiptRecord(id, input) {
    const db = await getDatabase();
    const updated = await receiptRepository.update(db, id, input);
    if (updated) {
      await get().refreshAll();
    }
    return updated;
  },

  async removeReceiptImage(id) {
    const db = await getDatabase();
    const oldPath = await receiptRepository.removeImageOnly(db, id);
    if (oldPath) {
      deleteReceiptImageFile(oldPath);
    }
    await get().refreshAll();
    get().showToast('Receipt image removed; transaction kept', 'info');
  },

  async deleteReceipt(id, deleteLinkedTransaction = false) {
    const db = await getDatabase();
    const res = await receiptRepository.delete(db, id, deleteLinkedTransaction);
    if (res.deleted) {
      deleteReceiptImageFile(res.imagePath);
      await get().refreshAll();
      get().showToast(
        res.deletedTransactionId
          ? 'Receipt and linked transaction deleted'
          : 'Receipt deleted; transaction kept',
        'info'
      );
    }
    return res.deleted;
  },

  async updateSettings(input) {
    const db = await getDatabase();
    const next = await settingsRepository.update(db, input);
    if (input.biometricLockEnabled !== undefined) {
      await persistBiometricLockFlag(next.biometricLockEnabled);
    }
    if (
      input.spendingReminderEnabled !== undefined ||
      input.spendingReminderHour !== undefined ||
      input.notificationsEnabled !== undefined
    ) {
      await syncSpendingReminderSchedule(
        next.notificationsEnabled && next.spendingReminderEnabled,
        next.spendingReminderHour
      );
    }
    set({ settings: next });
    return next;
  },

  async completeOnboarding({ userName, avatarUri, currencyCode, locale, firstWallet, firstBudget }) {
    const db = await getDatabase();
    if (firstWallet) {
      await walletRepository.create(db, firstWallet);
    }
    if (firstBudget && firstBudget.amountMinor > 0) {
      const now = new Date();
      await budgetRepository.upsert(db, {
        categoryId: firstBudget.categoryId,
        amountMinor: firstBudget.amountMinor,
        month: now.getMonth() + 1,
        year: now.getFullYear(),
      });
    }
    await settingsRepository.update(db, {
      userName: userName?.trim() || 'Alex',
      avatarUri: avatarUri ?? null,
      currencyCode,
      locale,
      onboardingCompleted: true,
    });
    await get().refreshAll();
  },

  async restoreFromBackup(payload, mode) {
    const db = await getDatabase();
    const res = await restoreBackup(payload, db, mode);
    await get().refreshAll();
    get().showToast(
      `Restored ${res.restored.transactions} transactions & ${res.restored.wallets} wallets`,
      'success'
    );
    return res;
  },

  async clearAllData() {
    const db = await getDatabase();
    deleteAvatarFile(get().settings.avatarUri);
    deleteAllReceiptImages();
    await settingsRepository.resetAllUserData(db, true);
    await persistBiometricLockFlag(false);
    await syncSpendingReminderSchedule(false, 20);
    await get().refreshAll();
    get().showToast('All local data cleared', 'info');
  },
}));
