import { Injectable } from '@angular/core';

const DB_NAME = 'smart-groceries';
const DB_VERSION = 1;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('snapshot')) {
        db.createObjectStore('snapshot');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Último retrato da lista, em IndexedDB (nunca localStorage). */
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
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
  });
}
