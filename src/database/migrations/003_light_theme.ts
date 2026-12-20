import type { DatabaseAdapter } from '@/database/adapter';
import { DEFAULT_CURRENCY_CODE, DEFAULT_LOCALE } from '@/constants/currencies';
import type { Migration } from './001_initial';

export const migration003LightTheme: Migration = {
  version: 3,
  name: '003_allow_light_theme_in_settings',
  async up(db: DatabaseAdapter): Promise<void> {
    await db.execAsync(`
      CREATE TABLE settings_v3 (
        id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
        user_name TEXT NOT NULL DEFAULT 'Alex',
        avatar_uri TEXT,
        currency_code TEXT NOT NULL DEFAULT '${DEFAULT_CURRENCY_CODE}',
        locale TEXT NOT NULL DEFAULT '${DEFAULT_LOCALE}',
        date_format TEXT NOT NULL DEFAULT 'MMM D, YYYY',
        theme TEXT NOT NULL DEFAULT 'navy' CHECK (theme IN ('navy', 'oled', 'light')),
        week_start_day INTEGER NOT NULL DEFAULT 1 CHECK (week_start_day IN (0, 1)),
        notifications_enabled INTEGER NOT NULL DEFAULT 0 CHECK (notifications_enabled IN (0, 1)),
        budget_alerts_enabled INTEGER NOT NULL DEFAULT 1 CHECK (budget_alerts_enabled IN (0, 1)),
        spending_reminder_enabled INTEGER NOT NULL DEFAULT 0 CHECK (spending_reminder_enabled IN (0, 1)),
        spending_reminder_hour INTEGER NOT NULL DEFAULT 20 CHECK (spending_reminder_hour BETWEEN 0 AND 23),
        biometric_lock_enabled INTEGER NOT NULL DEFAULT 0 CHECK (biometric_lock_enabled IN (0, 1)),
        onboarding_completed INTEGER NOT NULL DEFAULT 0 CHECK (onboarding_completed IN (0, 1)),
        updated_at TEXT NOT NULL
      );

      INSERT INTO settings_v3 (
        id, user_name, avatar_uri, currency_code, locale, date_format, theme, week_start_day,
        notifications_enabled, budget_alerts_enabled, spending_reminder_enabled,
        spending_reminder_hour, biometric_lock_enabled, onboarding_completed, updated_at
      )
      SELECT
        id, user_name, avatar_uri, currency_code, locale, date_format, theme, week_start_day,
        notifications_enabled, budget_alerts_enabled, spending_reminder_enabled,
        spending_reminder_hour, biometric_lock_enabled, onboarding_completed, updated_at
      FROM settings;

      DROP TABLE settings;
      ALTER TABLE settings_v3 RENAME TO settings;
    `);
  },
};
