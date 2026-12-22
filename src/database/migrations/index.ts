import type { DatabaseAdapter } from '@/database/adapter';
import { migration001Initial, type Migration } from './001_initial';
import { migration002ProfileAvatar } from './002_profile_avatar';
import { migration003LightTheme } from './003_light_theme';
import { migration004PennyAi } from './004_penny_ai';
import { migration005UserGuide } from './005_user_guide';
import { migration006DefaultLightTheme } from './006_default_light_theme';
import { migration007PowerFeatures } from './007_power_features';

export const MIGRATIONS: readonly Migration[] = [
  migration001Initial,
  migration002ProfileAvatar,
  migration003LightTheme,
  migration004PennyAi,
  migration005UserGuide,
  migration006DefaultLightTheme,
  migration007PowerFeatures,
];

export async function runMigrations(db: DatabaseAdapter): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = await db.getAllAsync<{ version: number }>(
    'SELECT version FROM schema_migrations ORDER BY version ASC'
  );
  const applied = new Set(appliedRows.map((r) => r.version));

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;

    await db.withTransactionAsync(async (tx) => {
      await migration.up(tx);
      await tx.runAsync(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        [migration.version, migration.name, new Date().toISOString()]
      );
    });
  }
}
