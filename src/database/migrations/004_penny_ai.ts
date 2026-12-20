import type { DatabaseAdapter } from '@/database/adapter';
import type { Migration } from './001_initial';

interface TableInfoRow {
  name: string;
}

async function addColumnIfMissing(
  db: DatabaseAdapter,
  tableName: string,
  columnName: string,
  definitionSql: string
): Promise<void> {
  const columns = await db.getAllAsync<TableInfoRow>(`PRAGMA table_info(${tableName})`);
  const exists = columns.some((c) => c.name === columnName);
  if (!exists) {
    await db.execAsync(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definitionSql};`);
  }
}

export const migration004PennyAi: Migration = {
  version: 4,
  name: 'penny_ai_receipts_and_settings',
  async up(db) {
    // 1. Create receipts table (local file path stored, never large image blobs)
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS receipts (
        id TEXT PRIMARY KEY NOT NULL,
        image_path TEXT,
        image_hash TEXT,
        merchant_name TEXT,
        document_type TEXT NOT NULL DEFAULT 'unknown',
        transaction_date TEXT,
        amount_minor INTEGER,
        currency_code TEXT NOT NULL DEFAULT 'PHP',
        ocr_text TEXT,
        confidence_score REAL,
        processing_status TEXT NOT NULL DEFAULT 'pending'
          CHECK (processing_status IN ('pending', 'processed', 'needs_review', 'saved', 'failed')),
        transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS receipt_items (
        id TEXT PRIMARY KEY NOT NULL,
        receipt_id TEXT NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        quantity REAL NOT NULL DEFAULT 1,
        unit_price_minor INTEGER,
        total_minor INTEGER NOT NULL,
        category_id TEXT REFERENCES categories(id) ON DELETE SET NULL
      );
    `);

    // 2. Extend transactions non-destructively (preserves all existing records)
    await addColumnIfMissing(
      db,
      'transactions',
      'source',
      "TEXT NOT NULL DEFAULT 'manual'"
    );
    await addColumnIfMissing(db, 'transactions', 'receipt_id', 'TEXT');
    await addColumnIfMissing(
      db,
      'transactions',
      'is_auto_created',
      'INTEGER NOT NULL DEFAULT 0'
    );
    await addColumnIfMissing(db, 'transactions', 'recognition_confidence', 'REAL');

    // 3. Extend settings non-destructively with safe privacy-first defaults
    await addColumnIfMissing(db, 'settings', 'ai_enabled', 'INTEGER NOT NULL DEFAULT 1');
    await addColumnIfMissing(
      db,
      'settings',
      'receipt_scanner_enabled',
      'INTEGER NOT NULL DEFAULT 1'
    );
    await addColumnIfMissing(
      db,
      'settings',
      'ai_auto_save_enabled',
      'INTEGER NOT NULL DEFAULT 0'
    );
    await addColumnIfMissing(
      db,
      'settings',
      'ai_default_scan_mode',
      "TEXT NOT NULL DEFAULT 'auto'"
    );
    await addColumnIfMissing(
      db,
      'settings',
      'ai_default_category_mode',
      "TEXT NOT NULL DEFAULT 'auto_suggest'"
    );
    await addColumnIfMissing(
      db,
      'settings',
      'ai_retain_receipt_images',
      'INTEGER NOT NULL DEFAULT 1'
    );
    await addColumnIfMissing(
      db,
      'settings',
      'ai_wifi_only_download',
      'INTEGER NOT NULL DEFAULT 1'
    );
    await addColumnIfMissing(db, 'settings', 'ai_active_model_id', 'TEXT');

    // 4. Indexes for fast duplicate lookup, receipt library & linked transactions
    await db.execAsync(`
      CREATE INDEX IF NOT EXISTS idx_receipts_image_hash ON receipts(image_hash);
      CREATE INDEX IF NOT EXISTS idx_receipts_transaction_id ON receipts(transaction_id);
      CREATE INDEX IF NOT EXISTS idx_receipts_date_amount ON receipts(transaction_date, amount_minor);
      CREATE INDEX IF NOT EXISTS idx_receipt_items_receipt_id ON receipt_items(receipt_id);
      CREATE INDEX IF NOT EXISTS idx_transactions_receipt_id ON transactions(receipt_id);
    `);
  },
};
