import * as SQLite from 'expo-sqlite';
import type { DatabaseAdapter, SqlBindValue, SqlRunResult } from './adapter';
import { runMigrations } from './migrations';

const DB_NAME = 'penny.db';

function wrapExpoDatabase(db: SQLite.SQLiteDatabase): DatabaseAdapter {
  const adapter: DatabaseAdapter = {
    async execAsync(source: string): Promise<void> {
      await db.execAsync(source);
    },
    async runAsync(source: string, params: SqlBindValue[] = []): Promise<SqlRunResult> {
      const result = await db.runAsync(source, params);
      return {
        changes: result.changes,
        lastInsertRowId: result.lastInsertRowId,
      };
    },
    async getFirstAsync<T>(source: string, params: SqlBindValue[] = []): Promise<T | null> {
      return await db.getFirstAsync<T>(source, params);
    },
    async getAllAsync<T>(source: string, params: SqlBindValue[] = []): Promise<T[]> {
      return await db.getAllAsync<T>(source, params);
    },
    async withTransactionAsync<T>(task: (tx: DatabaseAdapter) => Promise<T>): Promise<T> {
      let result!: T;
      let capturedError: unknown;
      let hasError = false;

      if (typeof db.withExclusiveTransactionAsync === 'function') {
        await db.withExclusiveTransactionAsync(async (txn) => {
          const txAdapter = wrapExpoDatabase(txn);
          try {
            result = await task(txAdapter);
          } catch (err) {
            capturedError = err;
            hasError = true;
            throw err;
          }
        });
      } else {
        await db.withTransactionAsync(async () => {
          try {
            result = await task(adapter);
          } catch (err) {
            capturedError = err;
            hasError = true;
            throw err;
          }
        });
      }

      if (hasError) throw capturedError;
      return result;
    },
  };
  return adapter;
}

let dbPromise: Promise<DatabaseAdapter> | null = null;

export async function getDatabase(): Promise<DatabaseAdapter> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const raw = await SQLite.openDatabaseAsync(DB_NAME);
      await raw.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
      const adapter = wrapExpoDatabase(raw);
      await runMigrations(adapter);
      return adapter;
    })().catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

export async function closeDatabase(): Promise<void> {
  dbPromise = null;
}
