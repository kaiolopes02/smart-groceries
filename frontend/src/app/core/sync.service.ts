import { Injectable, inject, signal } from '@angular/core';
import { ApiError, ApiService } from './api.service';
import { AuthService } from './auth.service';
import { Item } from './models';
import { NoticeService } from './notice.service';
import { OfflineService, QueuedWrite, WriteMethod, writesForUid } from './offline.service';

const MAX_ATTEMPTS = 2;
const MAX_FAILURES = 5;

/** Entrada com o código do erro definitivo que a tirou da fila. */
type FailedWrite = QueuedWrite & { blockedCode?: string };
/** Entrada antiga, de quando erros definitivos ficavam bloqueados no IndexedDB. */
type LegacyWrite = FailedWrite & {
  blocked?: boolean;
  blockedRetries?: number;
  blockedNextAt?: number;
};

/**
 * Outbox de escrita: toda intenção entra na fila e a UI é otimista.
 * O envio ao servidor é sempre sequencial e nunca mantém na fila um erro definitivo.
 */
@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly store = inject(OfflineService);
  private readonly notices = inject(NoticeService);

  readonly pendingItems = signal<ReadonlySet<string>>(new Set());
  readonly pendingCount = signal(0);
  readonly failedItems = signal<ReadonlySet<string>>(new Set());
  readonly failures = signal<ReadonlyArray<string>>([]);
  /** Muda quando a fila é enviada; páginas recarregam os dados. */
  readonly revision = signal(0);
  readonly online = signal(typeof navigator === 'undefined' ? true : navigator.onLine);

  private flushing: Promise<void> | null = null;
  private flushAgain = false;
  private started = false;
  private seq = 0;
  private inFlightId: string | null = null;
  private inFlightItemId: string | null = null;
  private readonly cancelled = new Set<string>();
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDelay = 2_000;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private readonly serverIds = new Map<string, { id: string; version: number }>();

  /** Chamado uma vez pelo shell do app. */
  start(): void {
    if (this.started) {
      return;
    }
    this.started = true;
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.online.set(true);
        this.retryDelay = 2_000;
        void this.flush();
      });
      window.addEventListener('offline', () => this.online.set(false));
      window.addEventListener('focus', () => void this.flush());
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void this.flush();
        }
      });
    }
    // Rede de segurança: o evento online não dispara quando só o servidor volta.
    this.pollTimer = setInterval(() => void this.flush(), 30_000);
    void this.refresh();
    if (this.online()) {
      void this.flush();
    }
  }

  /** Enfileira a intenção e tenta enviar imediatamente. */
  async enqueue(write: Omit<QueuedWrite, 'id' | 'at' | 'seq' | 'uid' | 'attempts'>): Promise<void> {
    const uid = this.auth.user()?.uid ?? null;
    const queue = await this.store.listQueue().catch(() => [] as QueuedWrite[]);
    if (write.method === 'PATCH' && write.itemId) {
      // Duas edições no mesmo item viram uma: evita a segunda versão obsoleta.
      const mergeable = writesForUid(queue, uid).find(
        (entry) =>
          entry.id !== this.inFlightId && entry.method === 'PATCH' && entry.itemId === write.itemId,
      );
      if (mergeable) {
        await this.store.enqueue({
          ...mergeable,
          changes: { ...(mergeable.changes ?? {}), ...(write.changes ?? {}) },
          body: {
            ...((mergeable.body as Record<string, unknown> | undefined) ?? {}),
            ...((write.body as Record<string, unknown> | undefined) ?? {}),
          },
        });
        await this.refresh();
        this.scheduleFlush();
        return;
      }
    }
    await this.store.enqueue({
      ...write,
      id: crypto.randomUUID(),
      at: Date.now(),
      seq: Date.now() * 1000 + (this.seq++ % 1000),
      uid: uid ?? undefined,
      attempts: 0,
    });
    await this.refresh();
    this.scheduleFlush();
  }

  /** Corrige a criação pendente, ou enfileira um PATCH se ela já saiu. */
  async updateItemWrite(itemId: string, changes: Record<string, unknown>): Promise<void> {
    const uid = this.auth.user()?.uid ?? null;
    const queue = writesForUid(await this.store.listQueue(), uid);
    const creation = queue.find((write) => write.itemId === itemId && write.method === 'POST');
    if (creation && creation.id !== this.inFlightId) {
      // Entrada legada pode carregar `blocked`: limpa para a correção não ser purgada.
      const fixed = { ...creation } as LegacyWrite;
      delete fixed.blocked;
      delete fixed.blockedCode;
      delete fixed.blockedRetries;
      delete fixed.blockedNextAt;
      await this.store.enqueue({
        ...fixed,
        body: { ...(creation.body as Record<string, unknown>), ...changes },
        changes: { ...(creation.changes ?? {}), ...changes },
      });
      const failed = new Set(this.failedItems());
      failed.delete(itemId);
      this.failedItems.set(failed);
      await this.refresh();
      this.scheduleFlush();
      return;
    }
    // Criação já em voo: a correção vira PATCH e é reescrita para o id real quando o POST volta.
    const mapped = this.serverIds.get(itemId);
    await this.enqueue({
      method: 'PATCH',
      path: `/api/items/${mapped?.id ?? itemId}`,
      itemId: mapped?.id ?? itemId,
      changes,
      baseVersion: mapped?.version,
    });
  }

  /** Item criado offline que foi removido antes de sincronizar. */
  async cancelItem(itemId: string): Promise<void> {
    // A criação já voltou do servidor: o DELETE precisa do id real, que não está na fila.
    const mapped = this.serverIds.get(itemId);
    if (mapped) {
      this.serverIds.delete(itemId);
      await this.enqueue({
        method: 'DELETE',
        path: `/api/items/${mapped.id}`,
        itemId: mapped.id,
      });
      return;
    }
    if (this.inFlightItemId === itemId) {
      // O envio já saiu; quando ele voltar, um DELETE real remove o item do servidor.
      this.cancelled.add(itemId);
    }
    const writes = await this.store.listQueue();
    const ids = writes.filter((write) => write.itemId === itemId).map((write) => write.id);
    if (ids.length === 0) {
      return;
    }
    await this.store.removeFromQueue(ids);
    await this.refresh();
  }

  async flush(): Promise<void> {
    if (this.flushing) {
      this.flushAgain = true;
      return this.flushing;
    }
    if (!this.online()) {
      return;
    }
    const run = () => this.doFlush();
    // Duas abas não podem drenar a mesma fila ao mesmo tempo.
    const locked =
      typeof navigator !== 'undefined' && navigator.locks
        ? navigator.locks.request('smart-groceries-sync', run)
        : run();
    this.flushing = Promise.resolve(locked).finally(() => {
      this.flushing = null;
      if (this.flushAgain) {
        this.flushAgain = false;
        void this.flush();
      }
    });
    return this.flushing;
  }

  private async doFlush(): Promise<void> {
    const uid = this.auth.user()?.uid ?? null;
    if (!uid) {
      return;
    }
    await this.adoptLegacy(uid);
    const queued = writesForUid(await this.store.listQueue(), uid);
    await this.dropLegacyBlocked(queued);
    const writes = queued.filter((write) => !(write as LegacyWrite).blocked);
    if (writes.length === 0) {
      await this.refresh();
      return;
    }
    const done: string[] = [];
    const failed: FailedWrite[] = [];
    try {
      for (const write of writes) {
        // Recuperação/troca de uid no meio do flush: não cruza a fronteira da família.
        if (this.auth.user()?.uid !== uid) {
          break;
        }
        const fresh = { ...write };
        const index = this.serverIds.get(fresh.itemId ?? '');
        if (index) {
          fresh.path = fresh.path.replace(fresh.itemId ?? '', index.id);
          fresh.itemId = index.id;
        }
        this.inFlightId = fresh.id;
        this.inFlightItemId = fresh.itemId ?? null;
        try {
          const sent = await this.sendWrite(fresh);
          if (sent) {
            // Remove já: o item não pode ficar elegível para merge enquanto está em voo.
            await this.store.removeFromQueue([fresh.id]);
            done.push(fresh.id);
            this.retryDelay = 2_000;
          } else {
            failed.push(fresh);
          }
        } catch (error) {
          if (!(error instanceof ApiError)) {
            this.scheduleRetry();
            break;
          }
          if (error.status === 409 && error.code === 'version_conflict') {
            let rebased = false;
            try {
              rebased = await this.rebase(fresh);
            } catch {
              this.scheduleRetry();
              break;
            }
            if (rebased) {
              await this.store.removeFromQueue([fresh.id]);
              done.push(fresh.id);
              this.retryDelay = 2_000;
            } else {
              failed.push({ ...fresh, blockedCode: error.code });
              this.notices.error('Uma alteração conflitou com outra pessoa. Tente de novo.');
            }
            continue;
          }
          if (error.status === 401) {
            // Token renova no ApiService; a fila fica intacta até a sessão voltar.
            break;
          }
          if (error.isRetryable) {
            // Rede, 429 ou servidor acordando: mantém a fila e tenta de novo depois.
            this.scheduleRetry();
            break;
          }
          if (error.status === 403) {
            this.notices.error(
              error.code === 'consent_required'
                ? 'Aceite os termos para sincronizar suas alterações.'
                : 'Sua sessão não tem acesso a esta família. Nada foi descartado.',
            );
            break;
          }
          if (error.status === 404 && fresh.method === 'DELETE') {
            await this.store.removeFromQueue([fresh.id]);
            done.push(fresh.id);
            continue;
          }
          failed.push({ ...fresh, blockedCode: error.code });
        } finally {
          this.inFlightId = null;
          this.inFlightItemId = null;
        }
      }
    } finally {
      await this.refresh();
      if (failed.length > 0) {
        await this.recordFailures(failed);
      }
      // Depois de remover as escritas falhas: a lista recarrega com o contador já zerado.
      if (done.length > 0 || failed.length > 0) {
        this.revision.update((n) => n + 1);
      }
      if (failed.length === 0 && done.length === writes.length) {
        this.failures.set([]);
        this.failedItems.set(new Set());
      }
    }
  }

  /** Entradas da versão anterior não tinham uid; a primeira sessão após o upgrade as adota. */
  private async adoptLegacy(uid: string): Promise<void> {
    const queue = await this.store.listQueue();
    for (const entry of queue) {
      if (!entry.uid) {
        await this.store.enqueue({ ...entry, uid });
      }
    }
  }

  /**
   * Erro definitivo antigo ficava na fila como `blocked` e nunca saía, inflando o contador.
   * A condição não existe mais: remove e avisa uma vez.
   */
  private async dropLegacyBlocked(queued: QueuedWrite[]): Promise<void> {
    const stale = queued.filter((write) => (write as LegacyWrite).blocked);
    if (stale.length === 0) {
      return;
    }
    await this.store.removeFromQueue(stale.map((write) => write.id));
    const messages = stale.map((write) => this.failureMessage(write));
    this.failures.set([...new Set(messages)].slice(-MAX_FAILURES));
    await this.refresh();
    this.revision.update((n) => n + 1);
  }

  /** Envia uma entrada; devolve false quando é um erro definitivo que deve virar aviso. */
  private async sendWrite(write: QueuedWrite): Promise<boolean> {
    if (write.method === 'PATCH' && write.changes && !write.body) {
      return this.rebase(write);
    }
    const result = await this.api.request(write.method as WriteMethod, write.path, write.body);
    if (write.method === 'POST' && result && typeof result === 'object' && 'id' in result) {
      const item = result as Item;
      if (write.itemId) {
        this.serverIds.set(write.itemId, { id: item.id, version: item.version });
        await this.rewriteLocalId(write.itemId, item.id);
        if (this.cancelled.delete(write.itemId)) {
          await this.enqueue({
            method: 'DELETE',
            path: `/api/items/${item.id}`,
            itemId: item.id,
          });
        }
      }
    } else if (write.itemId && this.cancelled.delete(write.itemId) && write.method !== 'DELETE') {
      // A remoção chegou durante o PATCH: o DELETE vai atrás, na ordem certa.
      await this.enqueue({
        method: 'DELETE',
        path: `/api/items/${write.itemId}`,
        itemId: write.itemId,
      });
    }
    return true;
  }

  /**
   * Busca a versão atual e reaplica só os campos que o usuário mudou.
   * Assim uma renomeação feita por outra pessoa em outro campo não é apagada.
   */
  private async rebase(write: QueuedWrite): Promise<boolean> {
    if ((write.attempts ?? 0) >= MAX_ATTEMPTS) {
      return false;
    }
    let items: Item[];
    try {
      const data = await this.api.get<{ items: Item[] }>('/api/items');
      items = data.items;
    } catch (error) {
      if (error instanceof ApiError && error.isRetryable) {
        throw error;
      }
      return false;
    }
    const id = write.itemId ?? write.path.split('/').pop() ?? '';
    const item = items.find((candidate) => candidate.id === id);
    if (!item) {
      return false;
    }
    const changes = write.changes ?? (write.body as Record<string, unknown> | undefined) ?? {};
    const body = {
      name: item.name,
      category: item.category,
      quantity: item.quantityMilli / 1000,
      unit: item.unit,
      priceCents: item.priceCents,
      bought: item.bought,
      includedInTotal: item.includedInTotal,
      recurring: item.recurring,
      ...changes,
      // A versão fresca manda; um corpo legado não pode trazê-la de volta no tempo.
      version: item.version,
    };
    const fixed: QueuedWrite = {
      ...write,
      path: `/api/items/${item.id}`,
      itemId: item.id,
      body,
      baseVersion: item.version,
      attempts: (write.attempts ?? 0) + 1,
    };
    await this.store.enqueue(fixed);
    await this.api.patch(fixed.path, body);
    this.serverIds.set(item.id, { id: item.id, version: item.version + 1 });
    return true;
  }

  /** Reescreve PATCH/DELETE pendentes do id local para o id real do servidor. */
  private async rewriteLocalId(localId: string, serverId: string): Promise<void> {
    const queue = await this.store.listQueue();
    for (const entry of queue) {
      if (entry.id === this.inFlightId || entry.itemId !== localId) {
        continue;
      }
      await this.store.enqueue({
        ...entry,
        itemId: serverId,
        path: entry.path.replace(localId, serverId),
      });
    }
  }

  private scheduleFlush(): void {
    if (this.online()) {
      void this.flush();
    }
  }

  private scheduleRetry(): void {
    if (this.retryTimer || !this.online()) {
      return;
    }
    const delay = this.retryDelay + Math.floor(Math.random() * 500);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.flush();
    }, delay);
    this.retryDelay = Math.min(30_000, this.retryDelay * 2);
  }

  private async refresh(): Promise<void> {
    const uid = this.auth.user()?.uid ?? null;
    const writes = writesForUid(await this.store.listQueue(), uid);
    this.pendingCount.set(writes.length);
    this.pendingItems.set(
      new Set(writes.map((write) => write.itemId).filter((id): id is string => Boolean(id))),
    );
  }

  /** Erro definitivo não se conserta sozinho: sai da fila com a causa específica. */
  private async recordFailures(failed: FailedWrite[]): Promise<void> {
    const ids = new Set(this.failedItems());
    failed.forEach((write) => write.itemId && ids.add(write.itemId));
    this.failedItems.set(ids);
    const messages = failed.map((write) => this.failureMessage(write));
    this.failures.set([...new Set(messages)].slice(-MAX_FAILURES));
    await this.store.removeFromQueue(failed.map((write) => write.id));
    // Criação local recusada: os PATCHes do mesmo id local perderam o destino.
    const localIds = new Set(
      failed
        .filter((write) => write.method === 'POST' && write.itemId?.startsWith('local-'))
        .map((write) => write.itemId as string),
    );
    if (localIds.size > 0) {
      const queue = await this.store.listQueue();
      await this.store.removeFromQueue(
        queue
          .filter((write) => write.itemId && localIds.has(write.itemId))
          .map((write) => write.id),
      );
    }
    await this.refresh();
  }

  private failureMessage(write: FailedWrite): string {
    const body = (write.body ?? {}) as { name?: unknown };
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const suffix = write.method === 'POST' ? ' Nada foi adicionado.' : '';
    switch (write.blockedCode) {
      case 'duplicate_name':
        return name ? `"${name}" já está na lista.` : 'Já existe um item com esse nome na lista.';
      case 'list_full':
        return 'A lista atingiu o limite de itens.' + suffix;
      case 'invalid_name':
        return 'O nome do item não foi aceito pelo servidor.' + suffix;
      case 'invalid_quantity':
        return 'A quantidade do item não foi aceita pelo servidor.' + suffix;
      case 'invalid_item':
      case 'invalid_body':
      case 'validation_failed':
        return 'O servidor recusou os dados do item.' + suffix;
      default:
        return write.method === 'POST'
          ? 'Um item novo não pôde ser salvo no servidor.'
          : write.method === 'DELETE'
            ? 'Uma remoção não pôde ser confirmada.'
            : 'Uma edição não pôde ser salva no servidor.';
    }
  }
}
