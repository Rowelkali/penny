import type { DatabaseAdapter } from '@/database/adapter';
import type { Migration } from './001_initial';

export const migration002ProfileAvatar: Migration = {
  version: 2,
  name: '002_add_settings_avatar_uri',
  async up(db: DatabaseAdapter): Promise<void> {
    const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(settings)');
    const hasAvatarUri = columns.some((c) => c.name === 'avatar_uri');
    if (!hasAvatarUri) {
      await db.execAsync('ALTER TABLE settings ADD COLUMN avatar_uri TEXT;');
    }
  },
};
