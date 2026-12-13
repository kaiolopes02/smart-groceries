import { Injectable } from '@angular/core';
import { readLocal } from './storage';

const DB_NAME = 'smart-groceries';
const DB_VERSION = 3;
const QUEUE = 'queue';
const SNAPSHOT = 'snapshot';
const META = 'meta';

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
  /** Dono da escrita; entradas antigas sem uid pertencem à sessão atual. */
  uid?: string;
  /** Campos que o usuário mudou, para mesclar sobre a versão fresca do servidor. */
  changes?: Record<string, unknown>;
  /** Versão conhecida quando a intenção foi criada. */
  baseVersion?: number;
  attempts?: number;
  /** Erro definitivo: fica na fila para correção, mas não é reenviado sozinho. */
  blocked?: boolean;
  /** Código do erro que bloqueou; só conflitos condicionais voltam sozinhos. */
  blockedCode?: string;
  /** Quantas vezes o envio automático já foi tentado. */
  blockedRetries?: number;
  /** Próximo instante permitido para o retry automático. */
  blockedNextAt?: number;
}

/** Entradas legadas (sem uid) ficam disponíveis para a sessão que está migrando. */
export function writesForUid(writes: QueuedWrite[], uid: string | null): QueuedWrite[] {
  if (!uid) {
    return [];
  }
  return writes.filter((write) => !write.uid || write.uid === uid);
}

export function snapshotKey(uid: string | null): string {
  return uid ? `list:${uid}` : 'list';
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SNAPSHOT)) {
        db.createObjectStore(SNAPSHOT);
      }
      if (!db.objectStoreNames.contains(QUEUE)) {
        db.createObjectStore(QUEUE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(META)) {
        db.createObjectStore(META);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Último retrato da lista, fila de escrita e metadados locais, em IndexedDB. */
@Injectable({ providedIn: 'root' })
export class OfflineService {
  async saveSnapshot(uid: string | null, value: unknown): Promise<void> {
    const db = await open();
    await tx(db, SNAPSHOT, 'readwrite', (store) => store.put(value, snapshotKey(uid)));
  }

  async loadSnapshot<T>(uid: string | null): Promise<T | null> {
    const db = await open();
    const keyed = await tx(db, SNAPSHOT, 'readonly', (store) => store.get(snapshotKey(uid)));
    if (keyed !== undefined) {
      return keyed as T;
    }
    if (!uid) {
      return null;
    }
    // Se o uid mudou sem recuperação, o retrato antigo é de outra sessão.
    const lastUid = readLocal('sg.lastUid');
    if (lastUid && lastUid !== uid) {
      return null;
    }
    // Migração silenciosa do retrato global usado até a versão 2.
    return (await tx(db, SNAPSHOT, 'readonly', (store) => store.get('list'))) as T | null;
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

  async saveMeta(key: string, value: unknown): Promise<void> {
    const db = await open();
    await tx(db, META, 'readwrite', (store) => store.put(value, key));
  }

  async loadMeta<T>(key: string): Promise<T | null> {
    const db = await open();
    const value = await tx(db, META, 'readonly', (store) => store.get(key));
    return (value as T) ?? null;
  }

  /** Exclusão de conta ou família nova: nenhum dado da sessão antiga fica no navegador. */
  async clearAll(): Promise<void> {
    const db = await open();
    await tx(db, QUEUE, 'readwrite', (store) => store.clear());
    await tx(db, SNAPSHOT, 'readwrite', (store) => store.clear());
    await tx(db, META, 'readwrite', (store) => store.clear());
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
