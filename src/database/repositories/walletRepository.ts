import type { DatabaseAdapter } from '@/database/adapter';
import type { AccountType, Wallet } from '@/types/models';
import { generateId } from '@/utils/id';

interface WalletRow {
  id: string;
  name: string;
  account_type: AccountType;
  opening_balance_minor: number;
  icon: string;
  color: string;
  is_archived: number;
  created_at: string;
  updated_at: string;
}

function mapWallet(row: WalletRow): Wallet {
  return {
    id: row.id,
    name: row.name,
    accountType: row.account_type,
    openingBalanceMinor: row.opening_balance_minor,
    icon: row.icon,
    color: row.color,
    isArchived: row.is_archived === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface CreateWalletInput {
  id?: string;
  name: string;
  accountType: AccountType;
  openingBalanceMinor: number;
  icon: string;
  color: string;
}

export interface UpdateWalletInput {
  name?: string;
  accountType?: AccountType;
  openingBalanceMinor?: number;
  icon?: string;
  color?: string;
  isArchived?: boolean;
}

export const walletRepository = {
  async getAll(db: DatabaseAdapter): Promise<Wallet[]> {
    const rows = await db.getAllAsync<WalletRow>(
      'SELECT * FROM wallets ORDER BY is_archived ASC, created_at ASC'
    );
    return rows.map(mapWallet);
  },

  async getActive(db: DatabaseAdapter): Promise<Wallet[]> {
    const rows = await db.getAllAsync<WalletRow>(
      'SELECT * FROM wallets WHERE is_archived = 0 ORDER BY created_at ASC'
    );
    return rows.map(mapWallet);
  },

  async getById(db: DatabaseAdapter, id: string): Promise<Wallet | null> {
    const row = await db.getFirstAsync<WalletRow>('SELECT * FROM wallets WHERE id = ?', [id]);
    return row ? mapWallet(row) : null;
  },

  async create(db: DatabaseAdapter, input: CreateWalletInput): Promise<Wallet> {
    const id = input.id ?? generateId('wal');
    const now = new Date().toISOString();
    await db.runAsync(
      `INSERT INTO wallets (id, name, account_type, opening_balance_minor, icon, color, is_archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [id, input.name.trim(), input.accountType, Math.round(input.openingBalanceMinor), input.icon, input.color, now, now]
    );
    return {
      id,
      name: input.name.trim(),
      accountType: input.accountType,
      openingBalanceMinor: Math.round(input.openingBalanceMinor),
      icon: input.icon,
      color: input.color,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    };
  },

  async update(db: DatabaseAdapter, id: string, input: UpdateWalletInput): Promise<Wallet | null> {
    const existing = await this.getById(db, id);
    if (!existing) return null;
    const now = new Date().toISOString();
    const updated: Wallet = {
      ...existing,
      name: input.name !== undefined ? input.name.trim() : existing.name,
      accountType: input.accountType ?? existing.accountType,
      openingBalanceMinor:
        input.openingBalanceMinor !== undefined
          ? Math.round(input.openingBalanceMinor)
          : existing.openingBalanceMinor,
      icon: input.icon ?? existing.icon,
      color: input.color ?? existing.color,
      isArchived: input.isArchived ?? existing.isArchived,
      updatedAt: now,
    };
    await db.runAsync(
      `UPDATE wallets
       SET name = ?, account_type = ?, opening_balance_minor = ?, icon = ?, color = ?, is_archived = ?, updated_at = ?
       WHERE id = ?`,
      [
        updated.name,
        updated.accountType,
        updated.openingBalanceMinor,
        updated.icon,
        updated.color,
        updated.isArchived ? 1 : 0,
        now,
        id,
      ]
    );
    return updated;
  },

  async archive(db: DatabaseAdapter, id: string): Promise<void> {
    await db.runAsync('UPDATE wallets SET is_archived = 1, updated_at = ? WHERE id = ?', [
      new Date().toISOString(),
      id,
    ]);
  },

  async unarchive(db: DatabaseAdapter, id: string): Promise<void> {
    await db.runAsync('UPDATE wallets SET is_archived = 0, updated_at = ? WHERE id = ?', [
      new Date().toISOString(),
      id,
    ]);
  },

  async countTransactions(db: DatabaseAdapter, id: string): Promise<number> {
    const row = await db.getFirstAsync<{ cnt: number }>(
      'SELECT COUNT(*) as cnt FROM transactions WHERE wallet_id = ?',
      [id]
    );
    return row?.cnt ?? 0;
  },

  async delete(db: DatabaseAdapter, id: string): Promise<void> {
    const count = await this.countTransactions(db, id);
    if (count > 0) {
      throw new Error('Cannot delete a wallet that still has transactions. Archive it or delete its transactions first.');
    }
    await db.runAsync('DELETE FROM wallets WHERE id = ?', [id]);
  },

  async deleteWithTransactions(db: DatabaseAdapter, id: string): Promise<void> {
    await db.withTransactionAsync(async (tx) => {
      await tx.runAsync('DELETE FROM recurring_rules WHERE wallet_id = ?', [id]);
      await tx.runAsync('DELETE FROM transfers WHERE from_wallet_id = ? OR to_wallet_id = ?', [id, id]);
      await tx.runAsync('DELETE FROM transactions WHERE wallet_id = ?', [id]);
      await tx.runAsync('DELETE FROM wallets WHERE id = ?', [id]);
    });
  },
};
