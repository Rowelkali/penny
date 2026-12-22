import type { DatabaseAdapter } from '@/database/adapter';
import type { Migration } from './001_initial';

interface TableInfoRow {
  name: string;
}

export const migration005UserGuide: Migration = {
  version: 5,
  name: 'user_guide_settings',
  async up(db: DatabaseAdapter) {
    const columns = await db.getAllAsync<TableInfoRow>('PRAGMA table_info(settings)');
    const exists = columns.some((c) => c.name === 'guide_completed');
    if (!exists) {
      await db.execAsync(
        'ALTER TABLE settings ADD COLUMN guide_completed INTEGER NOT NULL DEFAULT 0;'
      );
    }
  },
};
