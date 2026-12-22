import type { DatabaseAdapter } from '@/database/adapter';
import type { Budget } from '@/types/models';
import { generateId } from '@/utils/id';

interface BudgetRow {
  id: string;
  category_id: string;
  amount_minor: number;
  month: number;
  year: number;
  rollover_enabled?: number;
  alert_80_sent: number;
  alert_100_sent: number;
  created_at: string;
  updated_at: string;
}

function mapBudget(row: BudgetRow): Budget {
  return {
    id: row.id,
    categoryId: row.category_id,
    amountMinor: row.amount_minor,
    month: row.month,
    year: row.year,
    rolloverEnabled: row.rollover_enabled === 1,
    alert80Sent: row.alert_80_sent === 1,
    alert100Sent: row.alert_100_sent === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface UpsertBudgetInput {
  id?: string;
  categoryId: string;
  amountMinor: number;
  month: number;
  year: number;
  rolloverEnabled?: boolean;
}

export const budgetRepository = {
  async getAll(db: DatabaseAdapter): Promise<Budget[]> {
    const rows = await db.getAllAsync<BudgetRow>(
      'SELECT * FROM budgets ORDER BY year DESC, month DESC, created_at ASC'
    );
    return rows.map(mapBudget);
  },

  async getByPeriod(db: DatabaseAdapter, month: number, year: number): Promise<Budget[]> {
    const rows = await db.getAllAsync<BudgetRow>(
      'SELECT * FROM budgets WHERE month = ? AND year = ? ORDER BY created_at ASC',
      [month, year]
    );
    return rows.map(mapBudget);
  },

  async getById(db: DatabaseAdapter, id: string): Promise<Budget | null> {
    const row = await db.getFirstAsync<BudgetRow>('SELECT * FROM budgets WHERE id = ?', [id]);
    return row ? mapBudget(row) : null;
  },

  async getByCategoryPeriod(
    db: DatabaseAdapter,
    categoryId: string,
    month: number,
    year: number
  ): Promise<Budget | null> {
    const row = await db.getFirstAsync<BudgetRow>(
      'SELECT * FROM budgets WHERE category_id = ? AND month = ? AND year = ?',
      [categoryId, month, year]
    );
    return row ? mapBudget(row) : null;
  },

  async upsert(db: DatabaseAdapter, input: UpsertBudgetInput): Promise<Budget> {
    const amountMinor = Math.round(input.amountMinor);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      throw new Error('Budget amount must be greater than zero.');
    }

    const existing = await this.getByCategoryPeriod(db, input.categoryId, input.month, input.year);
    const now = new Date().toISOString();

    if (existing) {
      const rolloverEnabled =
        input.rolloverEnabled !== undefined ? input.rolloverEnabled : existing.rolloverEnabled;
      await db.runAsync(
        `UPDATE budgets
         SET amount_minor = ?, rollover_enabled = ?, alert_80_sent = 0, alert_100_sent = 0, updated_at = ?
         WHERE id = ?`,
        [amountMinor, rolloverEnabled ? 1 : 0, now, existing.id]
      );
      return {
        ...existing,
        amountMinor,
        rolloverEnabled,
        alert80Sent: false,
        alert100Sent: false,
        updatedAt: now,
      };
    }

    const id = input.id ?? generateId('bud');
    const rolloverEnabled = input.rolloverEnabled ?? false;
    await db.runAsync(
      `INSERT INTO budgets (id, category_id, amount_minor, month, year, rollover_enabled, alert_80_sent, alert_100_sent, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
      [id, input.categoryId, amountMinor, input.month, input.year, rolloverEnabled ? 1 : 0, now, now]
    );
    return {
      id,
      categoryId: input.categoryId,
      amountMinor,
      month: input.month,
      year: input.year,
      rolloverEnabled,
      alert80Sent: false,
      alert100Sent: false,
      createdAt: now,
      updatedAt: now,
    };
  },

  async updateAlertFlags(
    db: DatabaseAdapter,
    id: string,
    alert80Sent: boolean,
    alert100Sent: boolean
  ): Promise<void> {
    await db.runAsync(
      'UPDATE budgets SET alert_80_sent = ?, alert_100_sent = ?, updated_at = ? WHERE id = ?',
      [alert80Sent ? 1 : 0, alert100Sent ? 1 : 0, new Date().toISOString(), id]
    );
  },

  async delete(db: DatabaseAdapter, id: string): Promise<boolean> {
    const res = await db.runAsync('DELETE FROM budgets WHERE id = ?', [id]);
    return res.changes > 0;
  },
};
