import type { DatabaseAdapter } from '@/database/adapter';
import type { Category, CategoryType } from '@/types/models';
import { generateId } from '@/utils/id';

interface CategoryRow {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  is_default: number;
  is_archived: number;
  created_at: string;
}

function mapCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
    isDefault: row.is_default === 1,
    isArchived: row.is_archived === 1,
    createdAt: row.created_at,
  };
}

export interface CreateCategoryInput {
  id?: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  isDefault?: boolean;
}

export interface UpdateCategoryInput {
  name?: string;
  icon?: string;
  color?: string;
  isArchived?: boolean;
}

export const categoryRepository = {
  async getAll(db: DatabaseAdapter, includeArchived = false): Promise<Category[]> {
    const sql = includeArchived
      ? 'SELECT * FROM categories ORDER BY type ASC, is_default DESC, name ASC'
      : 'SELECT * FROM categories WHERE is_archived = 0 ORDER BY type ASC, is_default DESC, name ASC';
    const rows = await db.getAllAsync<CategoryRow>(sql);
    return rows.map(mapCategory);
  },

  async getByType(db: DatabaseAdapter, type: CategoryType, includeArchived = false): Promise<Category[]> {
    const sql = includeArchived
      ? 'SELECT * FROM categories WHERE type = ? ORDER BY is_default DESC, name ASC'
      : 'SELECT * FROM categories WHERE type = ? AND is_archived = 0 ORDER BY is_default DESC, name ASC';
    const rows = await db.getAllAsync<CategoryRow>(sql, [type]);
    return rows.map(mapCategory);
  },

  async getById(db: DatabaseAdapter, id: string): Promise<Category | null> {
    const row = await db.getFirstAsync<CategoryRow>('SELECT * FROM categories WHERE id = ?', [id]);
    return row ? mapCategory(row) : null;
  },

  async create(db: DatabaseAdapter, input: CreateCategoryInput): Promise<Category> {
    const id = input.id ?? generateId('cat');
    const now = new Date().toISOString();
    const isDefault = input.isDefault ? 1 : 0;
    await db.runAsync(
      `INSERT INTO categories (id, name, type, icon, color, is_default, is_archived, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
      [id, input.name.trim(), input.type, input.icon, input.color, isDefault, now]
    );
    return {
      id,
      name: input.name.trim(),
      type: input.type,
      icon: input.icon,
      color: input.color,
      isDefault: isDefault === 1,
      isArchived: false,
      createdAt: now,
    };
  },

  async update(db: DatabaseAdapter, id: string, input: UpdateCategoryInput): Promise<Category | null> {
    const existing = await this.getById(db, id);
    if (!existing) return null;
    const updated: Category = {
      ...existing,
      name: input.name !== undefined ? input.name.trim() : existing.name,
      icon: input.icon ?? existing.icon,
      color: input.color ?? existing.color,
      isArchived: input.isArchived ?? existing.isArchived,
    };
    await db.runAsync(
      'UPDATE categories SET name = ?, icon = ?, color = ?, is_archived = ? WHERE id = ?',
      [updated.name, updated.icon, updated.color, updated.isArchived ? 1 : 0, id]
    );
    return updated;
  },

  async archive(db: DatabaseAdapter, id: string): Promise<void> {
    await db.runAsync('UPDATE categories SET is_archived = 1 WHERE id = ?', [id]);
  },

  async unarchive(db: DatabaseAdapter, id: string): Promise<void> {
    await db.runAsync('UPDATE categories SET is_archived = 0 WHERE id = ?', [id]);
  },

  async countTransactions(db: DatabaseAdapter, id: string): Promise<number> {
    const row = await db.getFirstAsync<{ cnt: number }>(
      'SELECT COUNT(*) as cnt FROM transactions WHERE category_id = ?',
      [id]
    );
    return row?.cnt ?? 0;
  },
};
