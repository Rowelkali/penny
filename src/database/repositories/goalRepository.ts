import type { DatabaseAdapter } from '@/database/adapter';
import type { SavingsGoal } from '@/types/models';
import { generateId } from '@/utils/id';

interface GoalRow {
  id: string;
  name: string;
  target_amount_minor: number;
  current_amount_minor: number;
  target_date: string | null;
  wallet_id: string | null;
  icon: string;
  color: string;
  notes: string | null;
  is_completed: number;
  created_at: string;
  updated_at: string;
}

function mapGoal(row: GoalRow): SavingsGoal {
  return {
    id: row.id,
    name: row.name,
    targetAmountMinor: row.target_amount_minor,
    currentAmountMinor: row.current_amount_minor,
    targetDate: row.target_date,
    walletId: row.wallet_id,
    icon: row.icon,
    color: row.color,
    notes: row.notes,
    isCompleted: row.is_completed === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface CreateGoalInput {
  id?: string;
  name: string;
  targetAmountMinor: number;
  currentAmountMinor?: number;
  targetDate?: string | null;
  walletId?: string | null;
  icon?: string;
  color?: string;
  notes?: string | null;
}

export type UpdateGoalInput = Partial<Omit<CreateGoalInput, 'id'>> & {
  isCompleted?: boolean;
};

export const goalRepository = {
  async getAll(db: DatabaseAdapter): Promise<SavingsGoal[]> {
    const rows = await db.getAllAsync<GoalRow>(
      'SELECT * FROM savings_goals ORDER BY is_completed ASC, created_at DESC'
    );
    return rows.map(mapGoal);
  },

  async getById(db: DatabaseAdapter, id: string): Promise<SavingsGoal | null> {
    const row = await db.getFirstAsync<GoalRow>('SELECT * FROM savings_goals WHERE id = ?', [id]);
    return row ? mapGoal(row) : null;
  },

  async create(db: DatabaseAdapter, input: CreateGoalInput): Promise<SavingsGoal> {
    const name = input.name.trim();
    if (!name) throw new Error('Enter a goal name.');
    const targetAmountMinor = Math.round(input.targetAmountMinor);
    const currentAmountMinor = Math.max(0, Math.round(input.currentAmountMinor ?? 0));
    if (!Number.isSafeInteger(targetAmountMinor) || targetAmountMinor <= 0) {
      throw new Error('Target amount must be greater than zero.');
    }

    const id = input.id ?? generateId('goal');
    const now = new Date().toISOString();
    const targetDate = input.targetDate?.trim() ? input.targetDate.trim() : null;
    const walletId = input.walletId ?? null;
    const icon = input.icon ?? 'piggy-bank';
    const color = input.color ?? '#64D891';
    const notes = input.notes?.trim() ? input.notes.trim() : null;
    const isCompleted = currentAmountMinor >= targetAmountMinor;

    await db.runAsync(
      `INSERT INTO savings_goals (
        id, name, target_amount_minor, current_amount_minor, target_date,
        wallet_id, icon, color, notes, is_completed, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        name,
        targetAmountMinor,
        currentAmountMinor,
        targetDate,
        walletId,
        icon,
        color,
        notes,
        isCompleted ? 1 : 0,
        now,
        now,
      ]
    );

    return {
      id,
      name,
      targetAmountMinor,
      currentAmountMinor,
      targetDate,
      walletId,
      icon,
      color,
      notes,
      isCompleted,
      createdAt: now,
      updatedAt: now,
    };
  },

  async update(
    db: DatabaseAdapter,
    id: string,
    input: UpdateGoalInput
  ): Promise<SavingsGoal | null> {
    const existing = await this.getById(db, id);
    if (!existing) return null;

    const targetAmountMinor =
      input.targetAmountMinor !== undefined
        ? Math.round(input.targetAmountMinor)
        : existing.targetAmountMinor;
    if (!Number.isSafeInteger(targetAmountMinor) || targetAmountMinor <= 0) {
      throw new Error('Target amount must be greater than zero.');
    }
    const currentAmountMinor =
      input.currentAmountMinor !== undefined
        ? Math.max(0, Math.round(input.currentAmountMinor))
        : existing.currentAmountMinor;

    const now = new Date().toISOString();
    const isCompleted =
      input.isCompleted !== undefined
        ? input.isCompleted
        : currentAmountMinor >= targetAmountMinor;

    const next: SavingsGoal = {
      ...existing,
      name: input.name !== undefined ? input.name.trim() || existing.name : existing.name,
      targetAmountMinor,
      currentAmountMinor,
      targetDate:
        input.targetDate !== undefined
          ? input.targetDate?.trim()
            ? input.targetDate.trim()
            : null
          : existing.targetDate,
      walletId: input.walletId !== undefined ? input.walletId : existing.walletId,
      icon: input.icon ?? existing.icon,
      color: input.color ?? existing.color,
      notes:
        input.notes !== undefined
          ? input.notes?.trim()
            ? input.notes.trim()
            : null
          : existing.notes,
      isCompleted,
      updatedAt: now,
    };

    await db.runAsync(
      `UPDATE savings_goals SET
         name = ?,
         target_amount_minor = ?,
         current_amount_minor = ?,
         target_date = ?,
         wallet_id = ?,
         icon = ?,
         color = ?,
         notes = ?,
         is_completed = ?,
         updated_at = ?
       WHERE id = ?`,
      [
        next.name,
        next.targetAmountMinor,
        next.currentAmountMinor,
        next.targetDate,
        next.walletId,
        next.icon,
        next.color,
        next.notes,
        next.isCompleted ? 1 : 0,
        now,
        id,
      ]
    );

    return next;
  },

  async adjustAmount(
    db: DatabaseAdapter,
    id: string,
    deltaMinor: number
  ): Promise<SavingsGoal | null> {
    const existing = await this.getById(db, id);
    if (!existing) return null;
    const nextAmount = Math.max(0, existing.currentAmountMinor + Math.round(deltaMinor));
    return this.update(db, id, {
      currentAmountMinor: nextAmount,
      isCompleted: nextAmount >= existing.targetAmountMinor,
    });
  },

  async delete(db: DatabaseAdapter, id: string): Promise<boolean> {
    const res = await db.runAsync('DELETE FROM savings_goals WHERE id = ?', [id]);
    return res.changes > 0;
  },
};
