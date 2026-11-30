import { Injectable, inject, signal } from '@angular/core';
import { ApiError, ApiService } from './api.service';
import { NoticeService } from './notice.service';
import { OfflineService, QueuedWrite, WriteMethod } from './offline.service';

/** Fila de escrita offline: envia em ordem quando a conexão volta. */
@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly api = inject(ApiService);
  private readonly store = inject(OfflineService);
  private readonly notices = inject(NoticeService);

  readonly pendingItems = signal<ReadonlySet<string>>(new Set());
  readonly pendingCount = signal(0);
  /** Muda quando a fila é enviada; páginas recarregam os dados. */
  readonly revision = signal(0);
  readonly online = signal(typeof navigator === 'undefined' ? true : navigator.onLine);

  private flushing = false;
  private started = false;
  private seq = 0;

  /** Chamado uma vez pelo shell do app. */
  start(): void {
    if (this.started) {
      return;
    }
    this.started = true;
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.online.set(true);
        void this.flush();
      });
      window.addEventListener('offline', () => this.online.set(false));
    }
    void this.refresh();
    if (this.online()) {
      void this.flush();
    }
  }

  async enqueue(write: Omit<QueuedWrite, 'id' | 'at' | 'seq'>): Promise<void> {
    await this.store.enqueue({
      ...write,
      id: crypto.randomUUID(),
      at: Date.now(),
      seq: Date.now() * 1000 + (this.seq++ % 1000),
    });
    await this.refresh();
  }

  /** Corrige o corpo de uma escrita ainda na fila, preservando a idempotência. */
  async updateItemWrite(itemId: string, changes: Record<string, unknown>): Promise<void> {
    const writes = await this.store.listQueue();
    const target = writes.find((write) => write.itemId === itemId && write.method === 'POST');
    if (!target) {
      return;
    }
    await this.store.enqueue({
      ...target,
      body: { ...(target.body as Record<string, unknown>), ...changes },
    });
    await this.refresh();
  }

  /** Item criado offline que foi editado ou removido antes de sincronizar. */
  async cancelItem(itemId: string): Promise<void> {
    const writes = await this.store.listQueue();
    const ids = writes.filter((write) => write.itemId === itemId).map((write) => write.id);
    if (ids.length === 0) {
      return;
    }
    await this.store.removeFromQueue(ids);
    await this.refresh();
  }

  async flush(): Promise<void> {
    if (this.flushing || !this.online()) {
      return;
    }
    this.flushing = true;
    try {
      const writes = await this.store.listQueue();
      if (writes.length === 0) {
        this.pendingCount.set(0);
        return;
      }
      const done: string[] = [];
      let dropped = 0;
      for (const write of writes) {
        try {
          await this.api.request(write.method as WriteMethod, write.path, write.body);
          done.push(write.id);
        } catch (error) {
          if (!(error instanceof ApiError) || !this.isTerminal(error.status)) {
            // Rede, 401 (recupera sessão), 408, 429 e 5xx podem passar: mantém a fila.
            break;
          }
          // Erro de validação ou autorização não melhora repetindo: descarta este item.
          done.push(write.id);
          dropped += 1;
        }
      }
      if (done.length > 0) {
        await this.store.removeFromQueue(done);
      }
      await this.refresh();
      if (done.length > 0) {
        this.revision.update((n) => n + 1);
      }
      if (dropped > 0) {
        this.notices.error(
          dropped === 1
            ? 'Uma alteração salva offline não pôde ser enviada.'
            : `${dropped} alterações salvas offline não puderam ser enviadas.`,
        );
      }
    } finally {
      this.flushing = false;
    }
  }

  private isTerminal(status: number): boolean {
    return status === 400 || status === 403 || status === 404 || status === 409 || status === 422;
  }

  private async refresh(): Promise<void> {
    const writes = await this.store.listQueue();
    this.pendingCount.set(writes.length);
    this.pendingItems.set(
      new Set(writes.map((write) => write.itemId).filter((id): id is string => Boolean(id))),
    );
  }
}
