export interface SqlRunResult {
  changes: number;
  lastInsertRowId: number;
}

export type SqlBindValue = string | number | null | Uint8Array;

export interface DatabaseAdapter {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params?: SqlBindValue[]): Promise<SqlRunResult>;
  getFirstAsync<T>(source: string, params?: SqlBindValue[]): Promise<T | null>;
  getAllAsync<T>(source: string, params?: SqlBindValue[]): Promise<T[]>;
  withTransactionAsync<T>(task: (tx: DatabaseAdapter) => Promise<T>): Promise<T>;
}
