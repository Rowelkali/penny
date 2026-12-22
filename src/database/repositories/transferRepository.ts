import type { DatabaseAdapter } from '@/database/adapter';
import type { WalletTransfer, WalletTransferWithDetails } from '@/types/models';
import { generateId } from '@/utils/id';

interface TransferRow {
  id: string;
  from_wallet_id: string;
  to_wallet_id: string;
  amount_minor: number;
  fee_minor: number;
  transfer_date: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface TransferDetailRow extends TransferRow {
  from_wallet_name: string;
  from_wallet_icon: string;
  from_wallet_color: string;
  to_wallet_name: string;
  to_wallet_icon: string;
  to_wallet_color: string;
}

function mapTransfer(row: TransferRow): WalletTransfer {
  return {
    id: row.id,
    fromWalletId: row.from_wallet_id,
    toWalletId: row.to_wallet_id,
    amountMinor: row.amount_minor,
    feeMinor: row.fee_minor,
    transferDate: row.transfer_date,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTransferWithDetails(row: TransferDetailRow): WalletTransferWithDetails {
  return {
    ...mapTransfer(row),
    fromWalletName: row.from_wallet_name,
    fromWalletIcon: row.from_wallet_icon,
    fromWalletColor: row.from_wallet_color,
    toWalletName: row.to_wallet_name,
    toWalletIcon: row.to_wallet_icon,
    toWalletColor: row.to_wallet_color,
  };
}

export interface CreateTransferInput {
  id?: string;
  fromWalletId: string;
  toWalletId: string;
  amountMinor: number;
  feeMinor?: number;
  transferDate: string;
  notes?: string | null;
}

export const transferRepository = {
  async getAll(db: DatabaseAdapter): Promise<WalletTransfer[]> {
    const rows = await db.getAllAsync<TransferRow>(
      'SELECT * FROM transfers ORDER BY transfer_date DESC, created_at DESC'
    );
    return rows.map(mapTransfer);
  },

  async getAllWithDetails(db: DatabaseAdapter): Promise<WalletTransferWithDetails[]> {
    const rows = await db.getAllAsync<TransferDetailRow>(
      `SELECT
         t.*,
         fw.name AS from_wallet_name,
         fw.icon AS from_wallet_icon,
         fw.color AS from_wallet_color,
         tw.name AS to_wallet_name,
         tw.icon AS to_wallet_icon,
         tw.color AS to_wallet_color
       FROM transfers t
       INNER JOIN wallets fw ON fw.id = t.from_wallet_id
       INNER JOIN wallets tw ON tw.id = t.to_wallet_id
       ORDER BY t.transfer_date DESC, t.created_at DESC`
    );
    return rows.map(mapTransferWithDetails);
  },

  async getById(db: DatabaseAdapter, id: string): Promise<WalletTransfer | null> {
    const row = await db.getFirstAsync<TransferRow>('SELECT * FROM transfers WHERE id = ?', [id]);
    return row ? mapTransfer(row) : null;
  },

  async create(db: DatabaseAdapter, input: CreateTransferInput): Promise<WalletTransfer> {
    if (input.fromWalletId === input.toWalletId) {
      throw new Error('Source and destination wallets must be different.');
    }
    const amountMinor = Math.round(input.amountMinor);
    const feeMinor = Math.round(input.feeMinor ?? 0);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      throw new Error('Transfer amount must be greater than zero.');
    }
    if (!Number.isSafeInteger(feeMinor) || feeMinor < 0) {
      throw new Error('Transfer fee cannot be negative.');
    }

    const id = input.id ?? generateId('trf');
    const now = new Date().toISOString();
    const notes = input.notes?.trim() ? input.notes.trim() : null;

    await db.runAsync(
      `INSERT INTO transfers (
        id, from_wallet_id, to_wallet_id, amount_minor, fee_minor, transfer_date, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, input.fromWalletId, input.toWalletId, amountMinor, feeMinor, input.transferDate, notes, now, now]
    );

    return {
      id,
      fromWalletId: input.fromWalletId,
      toWalletId: input.toWalletId,
      amountMinor,
      feeMinor,
      transferDate: input.transferDate,
      notes,
      createdAt: now,
      updatedAt: now,
    };
  },

  async delete(db: DatabaseAdapter, id: string): Promise<boolean> {
    const res = await db.runAsync('DELETE FROM transfers WHERE id = ?', [id]);
    return res.changes > 0;
  },
};
