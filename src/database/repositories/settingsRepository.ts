import type { DatabaseAdapter } from '@/database/adapter';
import { DEFAULT_CATEGORIES } from '@/constants/categories';
import { DEFAULT_CURRENCY_CODE, DEFAULT_LOCALE } from '@/constants/currencies';
import type {
  AiCategoryMode,
  DateFormatOption,
  ScanMode,
  Settings,
  ThemeOption,
  WeekStartDay,
} from '@/types/models';

interface SettingsRow {
  id: number;
  user_name: string;
  avatar_uri: string | null;
  currency_code: string;
  locale: string;
  date_format: DateFormatOption;
  theme: ThemeOption;
  week_start_day: WeekStartDay;
  notifications_enabled: number;
  budget_alerts_enabled: number;
  spending_reminder_enabled: number;
  spending_reminder_hour: number;
  biometric_lock_enabled: number;
  pin_lock_enabled?: number;
  onboarding_completed: number;
  guide_completed?: number;
  ai_enabled?: number;
  receipt_scanner_enabled?: number;
  ai_auto_save_enabled?: number;
  ai_default_scan_mode?: ScanMode;
  ai_default_category_mode?: AiCategoryMode;
  ai_retain_receipt_images?: number;
  ai_wifi_only_download?: number;
  ai_active_model_id?: string | null;
  updated_at: string;
}

function mapSettings(row: SettingsRow): Settings {
  return {
    id: row.id,
    userName: row.user_name,
    avatarUri: row.avatar_uri ?? null,
    currencyCode: row.currency_code,
    locale: row.locale,
    dateFormat: row.date_format,
    theme: row.theme,
    weekStartDay: row.week_start_day,
    notificationsEnabled: row.notifications_enabled === 1,
    budgetAlertsEnabled: row.budget_alerts_enabled === 1,
    spendingReminderEnabled: row.spending_reminder_enabled === 1,
    spendingReminderHour: row.spending_reminder_hour,
    biometricLockEnabled: row.biometric_lock_enabled === 1,
    pinLockEnabled: row.pin_lock_enabled === 1,
    onboardingCompleted: row.onboarding_completed === 1,
    guideCompleted: row.guide_completed === 1,
    aiEnabled: row.ai_enabled !== 0,
    receiptScannerEnabled: row.receipt_scanner_enabled !== 0,
    aiAutoSaveEnabled: row.ai_auto_save_enabled === 1,
    aiDefaultScanMode: row.ai_default_scan_mode ?? 'auto',
    aiDefaultCategoryMode: row.ai_default_category_mode ?? 'auto_suggest',
    aiRetainReceiptImages: row.ai_retain_receipt_images !== 0,
    aiWifiOnlyDownload: row.ai_wifi_only_download !== 0,
    aiActiveModelId: row.ai_active_model_id ?? null,
    updatedAt: row.updated_at,
  };
}

export type UpdateSettingsInput = Partial<Omit<Settings, 'id' | 'updatedAt'>>;

export const DEFAULT_SETTINGS: Settings = {
  id: 1,
  userName: 'Alex',
  avatarUri: null,
  currencyCode: DEFAULT_CURRENCY_CODE,
  locale: DEFAULT_LOCALE,
  dateFormat: 'MMM D, YYYY',
  theme: 'light',
  weekStartDay: 1,
  notificationsEnabled: false,
  budgetAlertsEnabled: true,
  spendingReminderEnabled: false,
  spendingReminderHour: 20,
  biometricLockEnabled: false,
  pinLockEnabled: false,
  onboardingCompleted: false,
  guideCompleted: false,
  aiEnabled: true,
  receiptScannerEnabled: true,
  aiAutoSaveEnabled: false,
  aiDefaultScanMode: 'auto',
  aiDefaultCategoryMode: 'auto_suggest',
  aiRetainReceiptImages: true,
  aiWifiOnlyDownload: true,
  aiActiveModelId: null,
  updatedAt: new Date(0).toISOString(),
};

export const settingsRepository = {
  async get(db: DatabaseAdapter): Promise<Settings> {
    const row = await db.getFirstAsync<SettingsRow>('SELECT * FROM settings WHERE id = 1');
    if (row) return mapSettings(row);

    const now = new Date().toISOString();
    await db.runAsync(
      `INSERT OR IGNORE INTO settings (
        id, user_name, currency_code, locale, date_format, theme, week_start_day,
        notifications_enabled, budget_alerts_enabled, spending_reminder_enabled,
        spending_reminder_hour, biometric_lock_enabled, onboarding_completed, updated_at
      ) VALUES (1, 'Alex', ?, ?, 'MMM D, YYYY', 'light', 1, 0, 1, 0, 20, 0, 0, ?)`,
      [DEFAULT_CURRENCY_CODE, DEFAULT_LOCALE, now]
    );
    return { ...DEFAULT_SETTINGS, updatedAt: now };
  },

  async update(db: DatabaseAdapter, input: UpdateSettingsInput): Promise<Settings> {
    const current = await this.get(db);
    const now = new Date().toISOString();
    const next: Settings = {
      ...current,
      ...input,
      userName: (input.userName ?? current.userName).trim() || 'Alex',
      updatedAt: now,
    };

    await db.runAsync(
      `UPDATE settings SET
        user_name = ?,
        avatar_uri = ?,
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
        onboarding_completed = ?,
        guide_completed = ?,
        ai_enabled = ?,
        receipt_scanner_enabled = ?,
        ai_auto_save_enabled = ?,
        ai_default_scan_mode = ?,
        ai_default_category_mode = ?,
        ai_retain_receipt_images = ?,
        ai_wifi_only_download = ?,
        ai_active_model_id = ?,
        updated_at = ?
       WHERE id = 1`,
      [
        next.userName,
        next.avatarUri ?? null,
        next.currencyCode,
        next.locale,
        next.dateFormat,
        next.theme,
        next.weekStartDay,
        next.notificationsEnabled ? 1 : 0,
        next.budgetAlertsEnabled ? 1 : 0,
        next.spendingReminderEnabled ? 1 : 0,
        next.spendingReminderHour,
        next.biometricLockEnabled ? 1 : 0,
        next.pinLockEnabled ? 1 : 0,
        next.onboardingCompleted ? 1 : 0,
        next.guideCompleted ? 1 : 0,
        next.aiEnabled ? 1 : 0,
        next.receiptScannerEnabled ? 1 : 0,
        next.aiAutoSaveEnabled ? 1 : 0,
        next.aiDefaultScanMode,
        next.aiDefaultCategoryMode,
        next.aiRetainReceiptImages ? 1 : 0,
        next.aiWifiOnlyDownload ? 1 : 0,
        next.aiActiveModelId ?? null,
        now,
      ]
    );
    return next;
  },

  async resetAllUserData(db: DatabaseAdapter, preserveOnboarding = false): Promise<Settings> {
    const now = new Date().toISOString();
    await db.withTransactionAsync(async (tx) => {
      await tx.runAsync('DELETE FROM receipt_items');
      await tx.runAsync('DELETE FROM receipts');
      await tx.runAsync('DELETE FROM recurring_rules');
      await tx.runAsync('DELETE FROM savings_goals');
      await tx.runAsync('DELETE FROM transfers');
      await tx.runAsync('DELETE FROM transactions');
      await tx.runAsync('DELETE FROM budgets');
      await tx.runAsync('DELETE FROM wallets');
      await tx.runAsync('DELETE FROM categories');

      for (const cat of DEFAULT_CATEGORIES) {
        await tx.runAsync(
          `INSERT INTO categories (id, name, type, icon, color, is_default, is_archived, created_at)
           VALUES (?, ?, ?, ?, ?, 1, 0, ?)`,
          [cat.id, cat.name, cat.type, cat.icon, cat.color, now]
        );
      }

      await tx.runAsync(
        `UPDATE settings SET
          avatar_uri = NULL,
          notifications_enabled = 0,
          spending_reminder_enabled = 0,
          biometric_lock_enabled = 0,
          pin_lock_enabled = 0,
          ai_auto_save_enabled = 0,
          ai_active_model_id = NULL,
          theme = CASE WHEN ? = 1 THEN theme ELSE 'light' END,
          onboarding_completed = ?,
          guide_completed = ?,
          updated_at = ?
         WHERE id = 1`,
        [preserveOnboarding ? 1 : 0, preserveOnboarding ? 1 : 0, preserveOnboarding ? 1 : 0, now]
      );
    });
    return this.get(db);
  },
};
