import type { DatabaseAdapter } from '@/database/adapter';
import type { Migration } from './001_initial';

export const migration006DefaultLightTheme: Migration = {
  version: 6,
  name: '006_default_light_theme',
  async up(db: DatabaseAdapter): Promise<void> {
    await db.runAsync(
      `UPDATE settings SET theme = 'light' WHERE id = 1 AND theme = 'navy'`
    );
  },
};
