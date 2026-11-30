import { Injectable } from '@angular/core';

const DB_NAME = 'smart-groceries';
const DB_VERSION = 2;
const QUEUE = 'queue';

export type WriteMethod = 'POST' | 'PATCH' | 'DELETE';

export interface QueuedWrite {
  id: string;
  method: WriteMethod;
  path: string;
  body?: unknown;
  at: number;
  /** Ordem de enfileiramento dentro do mesmo milissegundo. */
  seq?: number;
  /** Item afetado, para marcar a linha como pendente. */
  itemId?: string;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('snapshot')) {
        db.createObjectStore('snapshot');
      }
      if (!db.objectStoreNames.contains(QUEUE)) {
        db.createObjectStore(QUEUE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Último retrato da lista e fila de escrita offline, em IndexedDB. */
@Injectable({ providedIn: 'root' })
export class OfflineService {
  async saveSnapshot(value: unknown): Promise<void> {
    const db = await open();
    await tx(db, 'snapshot', 'readwrite', (store) => store.put(value, 'list'));
  }

  async loadSnapshot<T>(): Promise<T | null> {
    const db = await open();
    const value = await tx(db, 'snapshot', 'readonly', (store) => store.get('list'));
    return (value as T) ?? null;
  }

  async enqueue(write: QueuedWrite): Promise<void> {
    const db = await open();
    await tx(db, QUEUE, 'readwrite', (store) => store.put(write));
  }

  async listQueue(): Promise<QueuedWrite[]> {
    const db = await open();
    const value = await tx(db, QUEUE, 'readonly', (store) => store.getAll());
    return ((value as QueuedWrite[]) ?? []).sort(
      (a, b) => (a.seq ?? a.at * 1000) - (b.seq ?? b.at * 1000),
    );
  }

  async removeFromQueue(ids: string[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    const db = await open();
    await tx(db, QUEUE, 'readwrite', (store) => {
      ids.forEach((id) => store.delete(id));
      return store.get(ids[0]);
    });
  }
}

function tx(
  db: IDBDatabase,
  storeName: string,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const request = action(transaction.objectStore(storeName));
    transaction.oncomplete = () => {
      db.close();
      resolve(request.result);
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error ?? request.error);
    };
  });
}
