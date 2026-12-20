import { DatabaseSync } from 'node:sqlite';
import type { DatabaseAdapter, SqlBindValue, SqlRunResult } from '@/database/adapter';

export interface TestDatabaseHandle {
  adapter: DatabaseAdapter;
  close(): void;
}

export function createNodeSqliteAdapter(filename = ':memory:'): TestDatabaseHandle {
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys = ON;');

  const adapter: DatabaseAdapter = {
    async execAsync(source: string): Promise<void> {
      db.exec(source);
    },
    async runAsync(source: string, params: SqlBindValue[] = []): Promise<SqlRunResult> {
      const stmt = db.prepare(source);
      const res = stmt.run(...params);
      return {
        changes: Number(res.changes),
        lastInsertRowId: Number(res.lastInsertRowid),
      };
    },
    async getFirstAsync<T>(source: string, params: SqlBindValue[] = []): Promise<T | null> {
      const stmt = db.prepare(source);
      const row = stmt.get(...params);
      return row ? (row as T) : null;
    },
    async getAllAsync<T>(source: string, params: SqlBindValue[] = []): Promise<T[]> {
      const stmt = db.prepare(source);
      const rows = stmt.all(...params);
      return rows as T[];
    },
    async withTransactionAsync<T>(task: (tx: DatabaseAdapter) => Promise<T>): Promise<T> {
      db.exec('BEGIN IMMEDIATE;');
      try {
        const result = await task(adapter);
        db.exec('COMMIT;');
        return result;
      } catch (err) {
        try {
          db.exec('ROLLBACK;');
        } catch {
          // Ignore rollback errors if transaction already rolled back
        }
        throw err;
      }
    },
  };

  return {
    adapter,
    close: () => db.close(),
  };
}
