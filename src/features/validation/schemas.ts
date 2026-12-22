import { z } from 'zod';
import { parseAmountToMinor } from '@/utils/currency';
import { isValidDateString } from '@/utils/dates';

export const transactionFormSchema = z.object({
  type: z.enum(['expense', 'income']),
  amount: z
    .string()
    .trim()
    .min(1, 'Enter an amount')
    .refine(
      (val) => parseAmountToMinor(val, { allowZero: false, allowNegative: false }) !== null,
      'Enter a valid positive amount (up to 2 decimal places)'
    ),
  title: z
    .string()
    .trim()
    .min(1, 'Enter a title')
    .max(80, 'Title must be 80 characters or fewer'),
  categoryId: z.string().trim().min(1, 'Select a category'),
  walletId: z.string().trim().min(1, 'Select a wallet'),
  transactionDate: z
    .string()
    .trim()
    .refine((val) => isValidDateString(val), 'Select a valid date'),
  notes: z.string().max(500, 'Notes must be 500 characters or fewer').optional().default(''),
});

export type TransactionFormValues = z.input<typeof transactionFormSchema>;

export const walletFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter a wallet name')
    .max(40, 'Wallet name must be 40 characters or fewer'),
  accountType: z.enum(['cash', 'bank', 'ewallet', 'savings', 'other']),
  openingBalance: z
    .string()
    .trim()
    .refine(
      (val) =>
        val === '' ||
        parseAmountToMinor(val, { allowZero: true, allowNegative: true }) !== null,
      'Enter a valid balance amount'
    ),
  icon: z.string().trim().min(1),
  color: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/, 'Invalid color'),
});

export type WalletFormValues = z.input<typeof walletFormSchema>;

export const categoryFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter a category name')
    .max(32, 'Category name must be 32 characters or fewer'),
  type: z.enum(['expense', 'income']),
  icon: z.string().trim().min(1),
  color: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/, 'Invalid color'),
});

export type CategoryFormValues = z.input<typeof categoryFormSchema>;

export const budgetFormSchema = z.object({
  categoryId: z.string().trim().min(1, 'Select a category'),
  amount: z
    .string()
    .trim()
    .min(1, 'Enter a budget limit')
    .refine(
      (val) => parseAmountToMinor(val, { allowZero: false, allowNegative: false }) !== null,
      'Enter a valid positive budget limit'
    ),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
});

export type BudgetFormValues = z.input<typeof budgetFormSchema>;

const backupWalletSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  accountType: z.enum(['cash', 'bank', 'ewallet', 'savings', 'other']),
  openingBalanceMinor: z.number().int().finite(),
  icon: z.string().min(1),
  color: z.string().min(1),
  isArchived: z.boolean(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

const backupCategorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(['expense', 'income']),
  icon: z.string().min(1),
  color: z.string().min(1),
  isDefault: z.boolean(),
  isArchived: z.boolean(),
  createdAt: z.string().min(1),
});

const backupTransactionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  amountMinor: z.number().int().positive(),
  type: z.enum(['expense', 'income']),
  categoryId: z.string().min(1),
  walletId: z.string().min(1),
  transactionDate: z.string().refine(isValidDateString, 'Invalid transactionDate'),
  notes: z.string().nullable(),
  source: z.enum(['manual', 'receipt_scan', 'receipt_auto']).optional().default('manual'),
  receiptId: z.string().nullable().optional().default(null),
  isAutoCreated: z.boolean().optional().default(false),
  recognitionConfidence: z.number().nullable().optional().default(null),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

const backupBudgetSchema = z.object({
  id: z.string().min(1),
  categoryId: z.string().min(1),
  amountMinor: z.number().int().positive(),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000),
  rolloverEnabled: z.boolean().optional().default(false),
  alert80Sent: z.boolean(),
  alert100Sent: z.boolean(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

const backupTransferSchema = z.object({
  id: z.string().min(1),
  fromWalletId: z.string().min(1),
  toWalletId: z.string().min(1),
  amountMinor: z.number().int().positive(),
  feeMinor: z.number().int().min(0).optional().default(0),
  transferDate: z.string().refine(isValidDateString, 'Invalid transferDate'),
  notes: z.string().nullable().optional().default(null),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

const backupRecurringRuleSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  amountMinor: z.number().int().positive(),
  type: z.enum(['expense', 'income']),
  categoryId: z.string().min(1),
  walletId: z.string().min(1),
  frequency: z.enum(['daily', 'weekly', 'biweekly', 'monthly', 'yearly']),
  nextDueDate: z.string().refine(isValidDateString, 'Invalid nextDueDate'),
  lastLoggedDate: z.string().nullable().optional().default(null),
  reminderEnabled: z.boolean().optional().default(true),
  notes: z.string().nullable().optional().default(null),
  isActive: z.boolean().optional().default(true),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

const backupSavingsGoalSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  targetAmountMinor: z.number().int().positive(),
  currentAmountMinor: z.number().int().min(0).optional().default(0),
  targetDate: z.string().nullable().optional().default(null),
  walletId: z.string().nullable().optional().default(null),
  icon: z.string().min(1).optional().default('piggy-bank'),
  color: z.string().min(1).optional().default('#64D891'),
  notes: z.string().nullable().optional().default(null),
  isCompleted: z.boolean().optional().default(false),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

const backupSettingsSchema = z.object({
  id: z.literal(1),
  userName: z.string().min(1),
  avatarUri: z.string().nullable().optional().default(null),
  currencyCode: z.string().min(3).max(5),
  locale: z.string().min(2),
  dateFormat: z.enum(['YYYY-MM-DD', 'MM/DD/YYYY', 'DD/MM/YYYY', 'MMM D, YYYY']),
  theme: z.enum(['navy', 'oled', 'light']),
  weekStartDay: z.union([z.literal(0), z.literal(1)]),
  notificationsEnabled: z.boolean(),
  budgetAlertsEnabled: z.boolean(),
  spendingReminderEnabled: z.boolean(),
  spendingReminderHour: z.number().int().min(0).max(23),
  biometricLockEnabled: z.boolean(),
  pinLockEnabled: z.boolean().optional().default(false),
  onboardingCompleted: z.boolean(),
  guideCompleted: z.boolean().optional().default(false),
  aiEnabled: z.boolean().optional().default(true),
  receiptScannerEnabled: z.boolean().optional().default(true),
  aiAutoSaveEnabled: z.boolean().optional().default(false),
  aiDefaultScanMode: z.enum(['auto', 'expense', 'income']).optional().default('auto'),
  aiDefaultCategoryMode: z
    .enum(['auto_suggest', 'always_ask'])
    .optional()
    .default('auto_suggest'),
  aiRetainReceiptImages: z.boolean().optional().default(true),
  aiWifiOnlyDownload: z.boolean().optional().default(true),
  aiActiveModelId: z.string().nullable().optional().default(null),
  updatedAt: z.string().min(1),
});

export const backupPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  app: z.literal('penny'),
  exportedAt: z.string().min(1),
  data: z.object({
    wallets: z.array(backupWalletSchema),
    categories: z.array(backupCategorySchema),
    transactions: z.array(backupTransactionSchema),
    budgets: z.array(backupBudgetSchema),
    transfers: z.array(backupTransferSchema).optional().default([]),
    recurringRules: z.array(backupRecurringRuleSchema).optional().default([]),
    savingsGoals: z.array(backupSavingsGoalSchema).optional().default([]),
    settings: backupSettingsSchema,
  }),
});
