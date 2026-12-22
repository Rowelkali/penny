import type { DatabaseAdapter } from '@/database/adapter';
import type { Migration } from './001_initial';

export const migration007PowerFeatures: Migration = {
  version: 7,
  name: '007_power_features',
  async up(db: DatabaseAdapter): Promise<void> {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS transfers (
        id TEXT PRIMARY KEY NOT NULL,
        from_wallet_id TEXT NOT NULL,
        to_wallet_id TEXT NOT NULL,
        amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
        fee_minor INTEGER NOT NULL DEFAULT 0 CHECK (fee_minor >= 0),
        transfer_date TEXT NOT NULL,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (from_wallet_id <> to_wallet_id),
        FOREIGN KEY (from_wallet_id) REFERENCES wallets(id) ON DELETE CASCADE,
        FOREIGN KEY (to_wallet_id) REFERENCES wallets(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_transfers_date ON transfers(transfer_date DESC);
      CREATE INDEX IF NOT EXISTS idx_transfers_from_wallet ON transfers(from_wallet_id);
      CREATE INDEX IF NOT EXISTS idx_transfers_to_wallet ON transfers(to_wallet_id);

      CREATE TABLE IF NOT EXISTS recurring_rules (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
        type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
        category_id TEXT NOT NULL,
        wallet_id TEXT NOT NULL,
        frequency TEXT NOT NULL CHECK (frequency IN ('daily', 'weekly', 'biweekly', 'monthly', 'yearly')),
        next_due_date TEXT NOT NULL,
        last_logged_date TEXT,
        reminder_enabled INTEGER NOT NULL DEFAULT 1 CHECK (reminder_enabled IN (0, 1)),
        notes TEXT,
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
        FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE RESTRICT
      );

      CREATE INDEX IF NOT EXISTS idx_recurring_active_due ON recurring_rules(is_active, next_due_date ASC);

      CREATE TABLE IF NOT EXISTS savings_goals (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        target_amount_minor INTEGER NOT NULL CHECK (target_amount_minor > 0),
        current_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK (current_amount_minor >= 0),
        target_date TEXT,
        wallet_id TEXT,
        icon TEXT NOT NULL DEFAULT 'piggy-bank',
        color TEXT NOT NULL DEFAULT '#64D891',
        notes TEXT,
        is_completed INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_savings_goals_status ON savings_goals(is_completed, created_at DESC);
    `);

    const budgetCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(budgets)');
    if (!budgetCols.some((c) => c.name === 'rollover_enabled')) {
      await db.execAsync(
        'ALTER TABLE budgets ADD COLUMN rollover_enabled INTEGER NOT NULL DEFAULT 0 CHECK (rollover_enabled IN (0, 1))'
      );
    }

    const settingsCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(settings)');
    if (!settingsCols.some((c) => c.name === 'pin_lock_enabled')) {
      await db.execAsync(
        'ALTER TABLE settings ADD COLUMN pin_lock_enabled INTEGER NOT NULL DEFAULT 0 CHECK (pin_lock_enabled IN (0, 1))'
      );
    }
  },
};
