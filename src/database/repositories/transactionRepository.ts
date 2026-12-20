import type { DatabaseAdapter, SqlBindValue } from '@/database/adapter';
import type {
  Transaction,
  TransactionFilter,
  TransactionSource,
  TransactionType,
  TransactionWithDetails,
} from '@/types/models';
import { generateId } from '@/utils/id';

interface TransactionRow {
  id: string;
  title: string;
  amount_minor: number;
  type: TransactionType;
  category_id: string;
  wallet_id: string;
  transaction_date: string;
  notes: string | null;
  source?: TransactionSource;
  receipt_id?: string | null;
  is_auto_created?: number;
  recognition_confidence?: number | null;
  created_at: string;
  updated_at: string;
}

interface TransactionDetailRow extends TransactionRow {
  category_name: string;
  category_icon: string;
  category_color: string;
  wallet_name: string;
  wallet_icon: string;
  wallet_color: string;
}

function mapTransaction(row: TransactionRow): Transaction {
  return {
    id: row.id,
    title: row.title,
    amountMinor: row.amount_minor,
    type: row.type,
    categoryId: row.category_id,
    walletId: row.wallet_id,
    transactionDate: row.transaction_date,
    notes: row.notes,
    source: row.source ?? 'manual',
    receiptId: row.receipt_id ?? null,
    isAutoCreated: row.is_auto_created === 1,
    recognitionConfidence: row.recognition_confidence ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTransactionDetail(row: TransactionDetailRow): TransactionWithDetails {
  return {
    ...mapTransaction(row),
    categoryName: row.category_name,
    categoryIcon: row.category_icon,
    categoryColor: row.category_color,
    walletName: row.wallet_name,
    walletIcon: row.wallet_icon,
    walletColor: row.wallet_color,
  };
}

export interface CreateTransactionInput {
  id?: string;
  title: string;
  amountMinor: number;
  type: TransactionType;
  categoryId: string;
  walletId: string;
  transactionDate: string;
  notes?: string | null;
  source?: TransactionSource;
  receiptId?: string | null;
  isAutoCreated?: boolean;
  recognitionConfidence?: number | null;
}

export interface UpdateTransactionInput {
  title?: string;
  amountMinor?: number;
  type?: TransactionType;
  categoryId?: string;
  walletId?: string;
  transactionDate?: string;
  notes?: string | null;
  source?: TransactionSource;
  receiptId?: string | null;
  isAutoCreated?: boolean;
  recognitionConfidence?: number | null;
}

export const transactionRepository = {
  async getAll(db: DatabaseAdapter): Promise<Transaction[]> {
    const rows = await db.getAllAsync<TransactionRow>(
      'SELECT * FROM transactions ORDER BY transaction_date DESC, created_at DESC'
    );
    return rows.map(mapTransaction);
  },

  async getAllWithDetails(db: DatabaseAdapter): Promise<TransactionWithDetails[]> {
    const rows = await db.getAllAsync<TransactionDetailRow>(
      `SELECT t.*,
              c.name AS category_name, c.icon AS category_icon, c.color AS category_color,
              w.name AS wallet_name, w.icon AS wallet_icon, w.color AS wallet_color
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
       JOIN wallets w ON w.id = t.wallet_id
       ORDER BY t.transaction_date DESC, t.created_at DESC`
    );
    return rows.map(mapTransactionDetail);
  },

  async getFiltered(db: DatabaseAdapter, filter: TransactionFilter = {}): Promise<TransactionWithDetails[]> {
    const clauses: string[] = [];
    const params: SqlBindValue[] = [];

    if (filter.type && filter.type !== 'all') {
      clauses.push('t.type = ?');
      params.push(filter.type);
    }
    if (filter.categoryId) {
      clauses.push('t.category_id = ?');
      params.push(filter.categoryId);
    }
    if (filter.walletId) {
      clauses.push('t.wallet_id = ?');
      params.push(filter.walletId);
    }
    if (filter.startDate) {
      clauses.push('t.transaction_date >= ?');
      params.push(filter.startDate);
    }
    if (filter.endDate) {
      clauses.push('t.transaction_date <= ?');
      params.push(filter.endDate);
    }
    if (filter.search && filter.search.trim().length > 0) {
      clauses.push('(t.title LIKE ? OR COALESCE(t.notes, \'\') LIKE ? OR c.name LIKE ?)');
      const term = `%${filter.search.trim()}%`;
      params.push(term, term, term);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    let orderSql = 'ORDER BY t.transaction_date DESC, t.created_at DESC';
    switch (filter.sortBy) {
      case 'oldest':
        orderSql = 'ORDER BY t.transaction_date ASC, t.created_at ASC';
        break;
      case 'highest':
        orderSql = 'ORDER BY t.amount_minor DESC, t.transaction_date DESC';
        break;
      case 'lowest':
        orderSql = 'ORDER BY t.amount_minor ASC, t.transaction_date DESC';
        break;
      case 'newest':
      default:
        orderSql = 'ORDER BY t.transaction_date DESC, t.created_at DESC';
        break;
    }

    let limitSql = '';
    if (filter.limit !== undefined && filter.limit > 0) {
      limitSql = 'LIMIT ?';
      params.push(Math.floor(filter.limit));
      if (filter.offset !== undefined && filter.offset >= 0) {
        limitSql += ' OFFSET ?';
        params.push(Math.floor(filter.offset));
      }
    }

    const rows = await db.getAllAsync<TransactionDetailRow>(
      `SELECT t.*,
              c.name AS category_name, c.icon AS category_icon, c.color AS category_color,
              w.name AS wallet_name, w.icon AS wallet_icon, w.color AS wallet_color
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
       JOIN wallets w ON w.id = t.wallet_id
       ${whereSql}
       ${orderSql}
       ${limitSql}`,
      params
    );
    return rows.map(mapTransactionDetail);
  },

  async getByDateRange(db: DatabaseAdapter, startDate: string, endDate: string): Promise<Transaction[]> {
    const rows = await db.getAllAsync<TransactionRow>(
      `SELECT * FROM transactions
       WHERE transaction_date >= ? AND transaction_date <= ?
       ORDER BY transaction_date DESC, created_at DESC`,
      [startDate, endDate]
    );
    return rows.map(mapTransaction);
  },

  async getById(db: DatabaseAdapter, id: string): Promise<Transaction | null> {
    const row = await db.getFirstAsync<TransactionRow>('SELECT * FROM transactions WHERE id = ?', [id]);
    return row ? mapTransaction(row) : null;
  },

  async create(db: DatabaseAdapter, input: CreateTransactionInput): Promise<Transaction> {
    const amountMinor = Math.round(input.amountMinor);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      throw new Error('Transaction amount must be a positive integer in minor units.');
    }
    const id = input.id ?? generateId('txn');
    const now = new Date().toISOString();
    const notes = input.notes && input.notes.trim().length > 0 ? input.notes.trim() : null;

    const source: TransactionSource = input.source ?? 'manual';
    const receiptId = input.receiptId ?? null;
    const isAutoCreated = input.isAutoCreated ?? false;
    const recognitionConfidence =
      input.recognitionConfidence !== undefined && input.recognitionConfidence !== null
        ? Math.round(input.recognitionConfidence * 100) / 100
        : null;

    await db.runAsync(
      `INSERT INTO transactions (
        id, title, amount_minor, type, category_id, wallet_id, transaction_date, notes,
        source, receipt_id, is_auto_created, recognition_confidence, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.title.trim(),
        amountMinor,
        input.type,
        input.categoryId,
        input.walletId,
        input.transactionDate,
        notes,
        source,
        receiptId,
        isAutoCreated ? 1 : 0,
        recognitionConfidence,
        now,
        now,
      ]
    );

    return {
      id,
      title: input.title.trim(),
      amountMinor,
      type: input.type,
      categoryId: input.categoryId,
      walletId: input.walletId,
      transactionDate: input.transactionDate,
      notes,
      source,
      receiptId,
      isAutoCreated,
      recognitionConfidence,
      createdAt: now,
      updatedAt: now,
    };
  },

  async update(db: DatabaseAdapter, id: string, input: UpdateTransactionInput): Promise<Transaction | null> {
    const existing = await this.getById(db, id);
    if (!existing) return null;

    const amountMinor =
      input.amountMinor !== undefined ? Math.round(input.amountMinor) : existing.amountMinor;
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      throw new Error('Transaction amount must be a positive integer in minor units.');
    }

    const now = new Date().toISOString();
    const notes =
      input.notes !== undefined
        ? input.notes && input.notes.trim().length > 0
          ? input.notes.trim()
          : null
        : existing.notes;

    const updated: Transaction = {
      ...existing,
      title: input.title !== undefined ? input.title.trim() : existing.title,
      amountMinor,
      type: input.type ?? existing.type,
      categoryId: input.categoryId ?? existing.categoryId,
      walletId: input.walletId ?? existing.walletId,
      transactionDate: input.transactionDate ?? existing.transactionDate,
      notes,
      source: input.source ?? existing.source,
      receiptId: input.receiptId !== undefined ? input.receiptId : existing.receiptId,
      isAutoCreated:
        input.isAutoCreated !== undefined ? input.isAutoCreated : existing.isAutoCreated,
      recognitionConfidence:
        input.recognitionConfidence !== undefined
          ? input.recognitionConfidence
          : existing.recognitionConfidence,
      updatedAt: now,
    };

    await db.runAsync(
      `UPDATE transactions
       SET title = ?, amount_minor = ?, type = ?, category_id = ?, wallet_id = ?, transaction_date = ?, notes = ?,
           source = ?, receipt_id = ?, is_auto_created = ?, recognition_confidence = ?, updated_at = ?
       WHERE id = ?`,
      [
        updated.title,
        updated.amountMinor,
        updated.type,
        updated.categoryId,
        updated.walletId,
        updated.transactionDate,
        updated.notes,
        updated.source,
        updated.receiptId,
        updated.isAutoCreated ? 1 : 0,
        updated.recognitionConfidence,
        now,
        id,
      ]
    );

    return updated;
  },

  async delete(db: DatabaseAdapter, id: string): Promise<boolean> {
    const res = await db.runAsync('DELETE FROM transactions WHERE id = ?', [id]);
    return res.changes > 0;
  },
};
