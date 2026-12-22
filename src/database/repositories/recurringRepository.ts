import type { DatabaseAdapter } from '@/database/adapter';
import type {
  RecurringFrequency,
  RecurringRule,
  RecurringRuleWithDetails,
  TransactionType,
} from '@/types/models';
import { generateId } from '@/utils/id';

interface RecurringRow {
  id: string;
  title: string;
  amount_minor: number;
  type: TransactionType;
  category_id: string;
  wallet_id: string;
  frequency: RecurringFrequency;
  next_due_date: string;
  last_logged_date: string | null;
  reminder_enabled: number;
  notes: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
}

interface RecurringDetailRow extends RecurringRow {
  category_name: string;
  category_icon: string;
  category_color: string;
  wallet_name: string;
  wallet_icon: string;
  wallet_color: string;
}

function mapRecurring(row: RecurringRow): RecurringRule {
  return {
    id: row.id,
    title: row.title,
    amountMinor: row.amount_minor,
    type: row.type,
    categoryId: row.category_id,
    walletId: row.wallet_id,
    frequency: row.frequency,
    nextDueDate: row.next_due_date,
    lastLoggedDate: row.last_logged_date,
    reminderEnabled: row.reminder_enabled === 1,
    notes: row.notes,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRecurringWithDetails(row: RecurringDetailRow): RecurringRuleWithDetails {
  return {
    ...mapRecurring(row),
    categoryName: row.category_name,
    categoryIcon: row.category_icon,
    categoryColor: row.category_color,
    walletName: row.wallet_name,
    walletIcon: row.wallet_icon,
    walletColor: row.wallet_color,
  };
}

export interface CreateRecurringInput {
  id?: string;
  title: string;
  amountMinor: number;
  type: TransactionType;
  categoryId: string;
  walletId: string;
  frequency: RecurringFrequency;
  nextDueDate: string;
  reminderEnabled?: boolean;
  notes?: string | null;
  isActive?: boolean;
}

export type UpdateRecurringInput = Partial<Omit<CreateRecurringInput, 'id'>> & {
  lastLoggedDate?: string | null;
};

export const recurringRepository = {
  async getAll(db: DatabaseAdapter): Promise<RecurringRule[]> {
    const rows = await db.getAllAsync<RecurringRow>(
      'SELECT * FROM recurring_rules ORDER BY is_active DESC, next_due_date ASC, created_at ASC'
    );
    return rows.map(mapRecurring);
  },

  async getAllWithDetails(db: DatabaseAdapter): Promise<RecurringRuleWithDetails[]> {
    const rows = await db.getAllAsync<RecurringDetailRow>(
      `SELECT
         r.*,
         c.name AS category_name,
         c.icon AS category_icon,
         c.color AS category_color,
         w.name AS wallet_name,
         w.icon AS wallet_icon,
         w.color AS wallet_color
       FROM recurring_rules r
       INNER JOIN categories c ON c.id = r.category_id
       INNER JOIN wallets w ON w.id = r.wallet_id
       ORDER BY r.is_active DESC, r.next_due_date ASC, r.created_at ASC`
    );
    return rows.map(mapRecurringWithDetails);
  },

  async getById(db: DatabaseAdapter, id: string): Promise<RecurringRule | null> {
    const row = await db.getFirstAsync<RecurringRow>(
      'SELECT * FROM recurring_rules WHERE id = ?',
      [id]
    );
    return row ? mapRecurring(row) : null;
  },

  async create(db: DatabaseAdapter, input: CreateRecurringInput): Promise<RecurringRule> {
    const title = input.title.trim();
    if (!title) throw new Error('Enter a title for the recurring item.');
    const amountMinor = Math.round(input.amountMinor);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      throw new Error('Recurring amount must be greater than zero.');
    }

    const id = input.id ?? generateId('rec');
    const now = new Date().toISOString();
    const notes = input.notes?.trim() ? input.notes.trim() : null;
    const reminderEnabled = input.reminderEnabled !== false;
    const isActive = input.isActive !== false;

    await db.runAsync(
      `INSERT INTO recurring_rules (
        id, title, amount_minor, type, category_id, wallet_id, frequency,
        next_due_date, last_logged_date, reminder_enabled, notes, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
      [
        id,
        title,
        amountMinor,
        input.type,
        input.categoryId,
        input.walletId,
        input.frequency,
        input.nextDueDate,
        reminderEnabled ? 1 : 0,
        notes,
        isActive ? 1 : 0,
        now,
        now,
      ]
    );

    return {
      id,
      title,
      amountMinor,
      type: input.type,
      categoryId: input.categoryId,
      walletId: input.walletId,
      frequency: input.frequency,
      nextDueDate: input.nextDueDate,
      lastLoggedDate: null,
      reminderEnabled,
      notes,
      isActive,
      createdAt: now,
      updatedAt: now,
    };
  },

  async update(
    db: DatabaseAdapter,
    id: string,
    input: UpdateRecurringInput
  ): Promise<RecurringRule | null> {
    const existing = await this.getById(db, id);
    if (!existing) return null;

    const amountMinor =
      input.amountMinor !== undefined ? Math.round(input.amountMinor) : existing.amountMinor;
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      throw new Error('Recurring amount must be greater than zero.');
    }

    const now = new Date().toISOString();
    const next: RecurringRule = {
      ...existing,
      title: input.title !== undefined ? input.title.trim() || existing.title : existing.title,
      amountMinor,
      type: input.type ?? existing.type,
      categoryId: input.categoryId ?? existing.categoryId,
      walletId: input.walletId ?? existing.walletId,
      frequency: input.frequency ?? existing.frequency,
      nextDueDate: input.nextDueDate ?? existing.nextDueDate,
      lastLoggedDate:
        input.lastLoggedDate !== undefined ? input.lastLoggedDate : existing.lastLoggedDate,
      reminderEnabled:
        input.reminderEnabled !== undefined ? input.reminderEnabled : existing.reminderEnabled,
      notes:
        input.notes !== undefined
          ? input.notes?.trim()
            ? input.notes.trim()
            : null
          : existing.notes,
      isActive: input.isActive !== undefined ? input.isActive : existing.isActive,
      updatedAt: now,
    };

    await db.runAsync(
      `UPDATE recurring_rules SET
         title = ?,
         amount_minor = ?,
         type = ?,
         category_id = ?,
         wallet_id = ?,
         frequency = ?,
         next_due_date = ?,
         last_logged_date = ?,
         reminder_enabled = ?,
         notes = ?,
         is_active = ?,
         updated_at = ?
       WHERE id = ?`,
      [
        next.title,
        next.amountMinor,
        next.type,
        next.categoryId,
        next.walletId,
        next.frequency,
        next.nextDueDate,
        next.lastLoggedDate,
        next.reminderEnabled ? 1 : 0,
        next.notes,
        next.isActive ? 1 : 0,
        now,
        id,
      ]
    );
    return next;
  },

  async markLogged(
    db: DatabaseAdapter,
    id: string,
    loggedDate: string,
    nextDueDate: string
  ): Promise<RecurringRule | null> {
    return this.update(db, id, { lastLoggedDate: loggedDate, nextDueDate });
  },

  async delete(db: DatabaseAdapter, id: string): Promise<boolean> {
    const res = await db.runAsync('DELETE FROM recurring_rules WHERE id = ?', [id]);
    return res.changes > 0;
  },
};
