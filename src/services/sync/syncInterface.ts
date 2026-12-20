/**
 * Clean service boundary prepared for optional future cloud synchronization.
 * Penny is 100% offline-first; no network service or account is required.
 */

export type SyncState = 'offline-only' | 'idle' | 'syncing' | 'error';

export interface SyncStatus {
  state: SyncState;
  lastSyncedAt: string | null;
  pendingChanges: number;
  message: string;
}

export interface SyncProvider {
  readonly id: string;
  readonly isRemote: boolean;
  getStatus(): Promise<SyncStatus>;
  pushLocalChanges(): Promise<SyncStatus>;
  pullRemoteChanges(): Promise<SyncStatus>;
}

export class LocalOnlySyncProvider implements SyncProvider {
  readonly id = 'local-only';
  readonly isRemote = false;

  async getStatus(): Promise<SyncStatus> {
    return {
      state: 'offline-only',
      lastSyncedAt: null,
      pendingChanges: 0,
      message: 'All data is stored privately on this device.',
    };
  }

  async pushLocalChanges(): Promise<SyncStatus> {
    return this.getStatus();
  }

  async pullRemoteChanges(): Promise<SyncStatus> {
    return this.getStatus();
  }
}

export const defaultSyncProvider: SyncProvider = new LocalOnlySyncProvider();
