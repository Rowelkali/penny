import type { DatabaseAdapter } from '@/database/adapter';
import type {
  ReceiptDocumentType,
  ReceiptItemRecord,
  ReceiptProcessingStatus,
  ReceiptRecord,
  ReceiptWithItems,
} from '@/types/models';
import { generateId } from '@/utils/id';

interface ReceiptRow {
  id: string;
  image_path: string | null;
  image_hash: string | null;
  merchant_name: string | null;
  document_type: ReceiptDocumentType;
  transaction_date: string | null;
  amount_minor: number | null;
  currency_code: string;
  ocr_text: string | null;
  confidence_score: number | null;
  processing_status: ReceiptProcessingStatus;
  transaction_id: string | null;
  created_at: string;
  updated_at: string;
}

interface ReceiptItemRow {
  id: string;
  receipt_id: string;
  name: string;
  quantity: number;
  unit_price_minor: number | null;
  total_minor: number;
  category_id: string | null;
}

function mapReceipt(row: ReceiptRow): ReceiptRecord {
  return {
    id: row.id,
    imagePath: row.image_path ?? null,
    imageHash: row.image_hash ?? null,
    merchantName: row.merchant_name ?? null,
    documentType: row.document_type ?? 'unknown',
    transactionDate: row.transaction_date ?? null,
    amountMinor: row.amount_minor ?? null,
    currencyCode: row.currency_code ?? 'PHP',
    ocrText: row.ocr_text ?? null,
    confidenceScore: row.confidence_score ?? null,
    processingStatus: row.processing_status ?? 'pending',
    transactionId: row.transaction_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapReceiptItem(row: ReceiptItemRow): ReceiptItemRecord {
  return {
    id: row.id,
    receiptId: row.receipt_id,
    name: row.name,
    quantity: row.quantity,
    unitPriceMinor: row.unit_price_minor ?? null,
    totalMinor: row.total_minor,
    categoryId: row.category_id ?? null,
  };
}

export interface CreateReceiptItemInput {
  id?: string;
  name: string;
  quantity: number;
  unitPriceMinor?: number | null;
  totalMinor: number;
  categoryId?: string | null;
}

export interface CreateReceiptInput {
  id?: string;
  imagePath?: string | null;
  imageHash?: string | null;
  merchantName?: string | null;
  documentType?: ReceiptDocumentType;
  transactionDate?: string | null;
  amountMinor?: number | null;
  currencyCode?: string;
  ocrText?: string | null;
  confidenceScore?: number | null;
  processingStatus?: ReceiptProcessingStatus;
  transactionId?: string | null;
  items?: CreateReceiptItemInput[];
}

export interface UpdateReceiptInput {
  imagePath?: string | null;
  imageHash?: string | null;
  merchantName?: string | null;
  documentType?: ReceiptDocumentType;
  transactionDate?: string | null;
  amountMinor?: number | null;
  currencyCode?: string;
  ocrText?: string | null;
  confidenceScore?: number | null;
  processingStatus?: ReceiptProcessingStatus;
  transactionId?: string | null;
  items?: CreateReceiptItemInput[];
}

export const receiptRepository = {
  async getAll(db: DatabaseAdapter): Promise<ReceiptRecord[]> {
    const rows = await db.getAllAsync<ReceiptRow>(
      'SELECT * FROM receipts ORDER BY created_at DESC'
    );
    return rows.map(mapReceipt);
  },

  async getAllWithItems(db: DatabaseAdapter): Promise<ReceiptWithItems[]> {
    const [receiptRows, itemRows] = await Promise.all([
      db.getAllAsync<ReceiptRow>('SELECT * FROM receipts ORDER BY created_at DESC'),
      db.getAllAsync<ReceiptItemRow>('SELECT * FROM receipt_items ORDER BY rowid ASC'),
    ]);

    const itemsByReceipt = new Map<string, ReceiptItemRecord[]>();
    for (const row of itemRows) {
      const mapped = mapReceiptItem(row);
      const list = itemsByReceipt.get(mapped.receiptId);
      if (list) list.push(mapped);
      else itemsByReceipt.set(mapped.receiptId, [mapped]);
    }

    return receiptRows.map((row) => {
      const receipt = mapReceipt(row);
      return {
        ...receipt,
        items: itemsByReceipt.get(receipt.id) ?? [],
      };
    });
  },

  async getById(db: DatabaseAdapter, id: string): Promise<ReceiptWithItems | null> {
    const row = await db.getFirstAsync<ReceiptRow>('SELECT * FROM receipts WHERE id = ?', [id]);
    if (!row) return null;
    const itemRows = await db.getAllAsync<ReceiptItemRow>(
      'SELECT * FROM receipt_items WHERE receipt_id = ? ORDER BY rowid ASC',
      [id]
    );
    return {
      ...mapReceipt(row),
      items: itemRows.map(mapReceiptItem),
    };
  },

  async getByTransactionId(
    db: DatabaseAdapter,
    transactionId: string
  ): Promise<ReceiptWithItems | null> {
    const row = await db.getFirstAsync<ReceiptRow>(
      'SELECT * FROM receipts WHERE transaction_id = ? ORDER BY created_at DESC LIMIT 1',
      [transactionId]
    );
    if (!row) return null;
    const itemRows = await db.getAllAsync<ReceiptItemRow>(
      'SELECT * FROM receipt_items WHERE receipt_id = ? ORDER BY rowid ASC',
      [row.id]
    );
    return {
      ...mapReceipt(row),
      items: itemRows.map(mapReceiptItem),
    };
  },

  async findByImageHash(db: DatabaseAdapter, imageHash: string): Promise<ReceiptRecord[]> {
    const rows = await db.getAllAsync<ReceiptRow>(
      'SELECT * FROM receipts WHERE image_hash = ? ORDER BY created_at DESC',
      [imageHash]
    );
    return rows.map(mapReceipt);
  },

  async create(db: DatabaseAdapter, input: CreateReceiptInput): Promise<ReceiptWithItems> {
    const id = input.id ?? generateId('rcpt');
    const now = new Date().toISOString();
    const record: ReceiptRecord = {
      id,
      imagePath: input.imagePath ?? null,
      imageHash: input.imageHash ?? null,
      merchantName: input.merchantName?.trim() || null,
      documentType: input.documentType ?? 'unknown',
      transactionDate: input.transactionDate ?? null,
      amountMinor:
        input.amountMinor !== undefined && input.amountMinor !== null
          ? Math.round(input.amountMinor)
          : null,
      currencyCode: (input.currencyCode ?? 'PHP').toUpperCase(),
      ocrText: input.ocrText ?? null,
      confidenceScore:
        input.confidenceScore !== undefined && input.confidenceScore !== null
          ? Math.round(input.confidenceScore * 100) / 100
          : null,
      processingStatus: input.processingStatus ?? 'processed',
      transactionId: input.transactionId ?? null,
      createdAt: now,
      updatedAt: now,
    };

    const createdItems: ReceiptItemRecord[] = [];

    await db.withTransactionAsync(async (tx) => {
      await tx.runAsync(
        `INSERT INTO receipts (
          id, image_path, image_hash, merchant_name, document_type,
          transaction_date, amount_minor, currency_code, ocr_text,
          confidence_score, processing_status, transaction_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          record.id,
          record.imagePath,
          record.imageHash,
          record.merchantName,
          record.documentType,
          record.transactionDate,
          record.amountMinor,
          record.currencyCode,
          record.ocrText,
          record.confidenceScore,
          record.processingStatus,
          record.transactionId,
          record.createdAt,
          record.updatedAt,
        ]
      );

      for (const item of input.items ?? []) {
        const itemId = item.id ?? generateId('ritem');
        const mapped: ReceiptItemRecord = {
          id: itemId,
          receiptId: record.id,
          name: item.name.trim(),
          quantity: Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 1,
          unitPriceMinor:
            item.unitPriceMinor !== undefined && item.unitPriceMinor !== null
              ? Math.round(item.unitPriceMinor)
              : null,
          totalMinor: Math.round(item.totalMinor),
          categoryId: item.categoryId ?? null,
        };
        await tx.runAsync(
          `INSERT INTO receipt_items (id, receipt_id, name, quantity, unit_price_minor, total_minor, category_id)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            mapped.id,
            mapped.receiptId,
            mapped.name,
            mapped.quantity,
            mapped.unitPriceMinor,
            mapped.totalMinor,
            mapped.categoryId,
          ]
        );
        createdItems.push(mapped);
      }
    });

    return { ...record, items: createdItems };
  },

  async update(
    db: DatabaseAdapter,
    id: string,
    input: UpdateReceiptInput
  ): Promise<ReceiptWithItems | null> {
    const existing = await this.getById(db, id);
    if (!existing) return null;

    const now = new Date().toISOString();
    const next: ReceiptRecord = {
      id: existing.id,
      imagePath: input.imagePath !== undefined ? input.imagePath : existing.imagePath,
      imageHash: input.imageHash !== undefined ? input.imageHash : existing.imageHash,
      merchantName:
        input.merchantName !== undefined
          ? input.merchantName?.trim() || null
          : existing.merchantName,
      documentType: input.documentType ?? existing.documentType,
      transactionDate:
        input.transactionDate !== undefined ? input.transactionDate : existing.transactionDate,
      amountMinor:
        input.amountMinor !== undefined
          ? input.amountMinor !== null
            ? Math.round(input.amountMinor)
            : null
          : existing.amountMinor,
      currencyCode: input.currencyCode ? input.currencyCode.toUpperCase() : existing.currencyCode,
      ocrText: input.ocrText !== undefined ? input.ocrText : existing.ocrText,
      confidenceScore:
        input.confidenceScore !== undefined
          ? input.confidenceScore !== null
            ? Math.round(input.confidenceScore * 100) / 100
            : null
          : existing.confidenceScore,
      processingStatus: input.processingStatus ?? existing.processingStatus,
      transactionId:
        input.transactionId !== undefined ? input.transactionId : existing.transactionId,
      createdAt: existing.createdAt,
      updatedAt: now,
    };

    let nextItems = existing.items;

    await db.withTransactionAsync(async (tx) => {
      await tx.runAsync(
        `UPDATE receipts SET
          image_path = ?,
          image_hash = ?,
          merchant_name = ?,
          document_type = ?,
          transaction_date = ?,
          amount_minor = ?,
          currency_code = ?,
          ocr_text = ?,
          confidence_score = ?,
          processing_status = ?,
          transaction_id = ?,
          updated_at = ?
         WHERE id = ?`,
        [
          next.imagePath,
          next.imageHash,
          next.merchantName,
          next.documentType,
          next.transactionDate,
          next.amountMinor,
          next.currencyCode,
          next.ocrText,
          next.confidenceScore,
          next.processingStatus,
          next.transactionId,
          now,
          id,
        ]
      );

      if (input.items !== undefined) {
        await tx.runAsync('DELETE FROM receipt_items WHERE receipt_id = ?', [id]);
        nextItems = [];
        for (const item of input.items) {
          const itemId = item.id ?? generateId('ritem');
          const mapped: ReceiptItemRecord = {
            id: itemId,
            receiptId: id,
            name: item.name.trim(),
            quantity: Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 1,
            unitPriceMinor:
              item.unitPriceMinor !== undefined && item.unitPriceMinor !== null
                ? Math.round(item.unitPriceMinor)
                : null,
            totalMinor: Math.round(item.totalMinor),
            categoryId: item.categoryId ?? null,
          };
          await tx.runAsync(
            `INSERT INTO receipt_items (id, receipt_id, name, quantity, unit_price_minor, total_minor, category_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
              mapped.id,
              mapped.receiptId,
              mapped.name,
              mapped.quantity,
              mapped.unitPriceMinor,
              mapped.totalMinor,
              mapped.categoryId,
            ]
          );
          nextItems.push(mapped);
        }
      }
    });

    return { ...next, items: nextItems };
  },

  async linkTransaction(
    db: DatabaseAdapter,
    receiptId: string,
    transactionId: string
  ): Promise<void> {
    const now = new Date().toISOString();
    await db.withTransactionAsync(async (tx) => {
      await tx.runAsync(
        "UPDATE receipts SET transaction_id = ?, processing_status = 'saved', updated_at = ? WHERE id = ?",
        [transactionId, now, receiptId]
      );
      await tx.runAsync('UPDATE transactions SET receipt_id = ?, updated_at = ? WHERE id = ?', [
        receiptId,
        now,
        transactionId,
      ]);
    });
  },

  /**
   * Removes the stored receipt image path & hash while preserving
   * the receipt metadata and any linked financial transaction.
   */
  async removeImageOnly(db: DatabaseAdapter, id: string): Promise<string | null> {
    const existing = await this.getById(db, id);
    if (!existing) return null;
    const oldPath = existing.imagePath;
    await db.runAsync(
      'UPDATE receipts SET image_path = NULL, image_hash = NULL, updated_at = ? WHERE id = ?',
      [new Date().toISOString(), id]
    );
    return oldPath;
  },

  /**
   * Deletes a receipt record and its items.
   * NEVER deletes the linked transaction unless `deleteLinkedTransaction` is explicitly true.
   */
  async delete(
    db: DatabaseAdapter,
    id: string,
    deleteLinkedTransaction = false
  ): Promise<{ deleted: boolean; imagePath: string | null; deletedTransactionId: string | null }> {
    const existing = await this.getById(db, id);
    if (!existing) {
      return { deleted: false, imagePath: null, deletedTransactionId: null };
    }

    let deletedTransactionId: string | null = null;

    await db.withTransactionAsync(async (tx) => {
      if (existing.transactionId) {
        if (deleteLinkedTransaction) {
          await tx.runAsync('DELETE FROM transactions WHERE id = ?', [existing.transactionId]);
          deletedTransactionId = existing.transactionId;
        } else {
          await tx.runAsync('UPDATE transactions SET receipt_id = NULL WHERE id = ?', [
            existing.transactionId,
          ]);
        }
      }
      await tx.runAsync('DELETE FROM receipt_items WHERE receipt_id = ?', [id]);
      await tx.runAsync('DELETE FROM receipts WHERE id = ?', [id]);
    });

    return { deleted: true, imagePath: existing.imagePath, deletedTransactionId };
  },
};
