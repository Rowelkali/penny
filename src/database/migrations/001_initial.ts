import type { DatabaseAdapter } from '@/database/adapter';
import { DEFAULT_CATEGORIES } from '@/constants/categories';
import { DEFAULT_CURRENCY_CODE, DEFAULT_LOCALE } from '@/constants/currencies';

export interface Migration {
  version: number;
  name: string;
  up(db: DatabaseAdapter): Promise<void>;
}

export const migration001Initial: Migration = {
  version: 1,
  name: '001_initial_schema_and_seed_categories',
  async up(db: DatabaseAdapter): Promise<void> {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS wallets (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        account_type TEXT NOT NULL CHECK (account_type IN ('cash', 'bank', 'ewallet', 'savings', 'other')),
        opening_balance_minor INTEGER NOT NULL DEFAULT 0,
        icon TEXT NOT NULL,
        color TEXT NOT NULL,
        is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
        icon TEXT NOT NULL,
        color TEXT NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
        is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
        type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
        category_id TEXT NOT NULL,
        wallet_id TEXT NOT NULL,
        transaction_date TEXT NOT NULL,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
        FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE RESTRICT
      );

      CREATE TABLE IF NOT EXISTS budgets (
        id TEXT PRIMARY KEY NOT NULL,
        category_id TEXT NOT NULL,
        amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
        month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
        year INTEGER NOT NULL CHECK (year >= 2000),
        alert_80_sent INTEGER NOT NULL DEFAULT 0 CHECK (alert_80_sent IN (0, 1)),
        alert_100_sent INTEGER NOT NULL DEFAULT 0 CHECK (alert_100_sent IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (category_id, month, year),
        FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
        user_name TEXT NOT NULL DEFAULT 'Alex',
        currency_code TEXT NOT NULL DEFAULT '${DEFAULT_CURRENCY_CODE}',
        locale TEXT NOT NULL DEFAULT '${DEFAULT_LOCALE}',
        date_format TEXT NOT NULL DEFAULT 'MMM D, YYYY',
        theme TEXT NOT NULL DEFAULT 'navy' CHECK (theme IN ('navy', 'oled')),
        week_start_day INTEGER NOT NULL DEFAULT 1 CHECK (week_start_day IN (0, 1)),
        notifications_enabled INTEGER NOT NULL DEFAULT 0 CHECK (notifications_enabled IN (0, 1)),
        budget_alerts_enabled INTEGER NOT NULL DEFAULT 1 CHECK (budget_alerts_enabled IN (0, 1)),
        spending_reminder_enabled INTEGER NOT NULL DEFAULT 0 CHECK (spending_reminder_enabled IN (0, 1)),
        spending_reminder_hour INTEGER NOT NULL DEFAULT 20 CHECK (spending_reminder_hour BETWEEN 0 AND 23),
        biometric_lock_enabled INTEGER NOT NULL DEFAULT 0 CHECK (biometric_lock_enabled IN (0, 1)),
        onboarding_completed INTEGER NOT NULL DEFAULT 0 CHECK (onboarding_completed IN (0, 1)),
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(transaction_date DESC);
      CREATE INDEX IF NOT EXISTS idx_transactions_type_date ON transactions(type, transaction_date DESC);
      CREATE INDEX IF NOT EXISTS idx_transactions_category ON transactions(category_id);
      CREATE INDEX IF NOT EXISTS idx_transactions_wallet ON transactions(wallet_id);
      CREATE INDEX IF NOT EXISTS idx_transactions_title ON transactions(title);
      CREATE INDEX IF NOT EXISTS idx_budgets_period ON budgets(year, month);
      CREATE INDEX IF NOT EXISTS idx_wallets_archived ON wallets(is_archived);
      CREATE INDEX IF NOT EXISTS idx_categories_type_archived ON categories(type, is_archived);
    `);

    const now = new Date().toISOString();

    await db.runAsync(
      `INSERT OR IGNORE INTO settings (
        id, user_name, currency_code, locale, date_format, theme, week_start_day,
        notifications_enabled, budget_alerts_enabled, spending_reminder_enabled,
        spending_reminder_hour, biometric_lock_enabled, onboarding_completed, updated_at
      ) VALUES (1, ?, ?, ?, 'MMM D, YYYY', 'navy', 1, 0, 1, 0, 20, 0, 0, ?)`,
      ['Alex', DEFAULT_CURRENCY_CODE, DEFAULT_LOCALE, now]
    );

    // Seed default categories only. Never seed fake demo transactions.
    for (const cat of DEFAULT_CATEGORIES) {
      await db.runAsync(
        `INSERT OR IGNORE INTO categories (id, name, type, icon, color, is_default, is_archived, created_at)
         VALUES (?, ?, ?, ?, ?, 1, 0, ?)`,
        [cat.id, cat.name, cat.type, cat.icon, cat.color, now]
      );
    }
  },
};
