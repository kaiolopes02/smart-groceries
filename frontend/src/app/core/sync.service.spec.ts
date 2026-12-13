import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api-error';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { NoticeService } from './notice.service';
import { OfflineService, QueuedWrite } from './offline.service';
import { SyncService } from './sync.service';

function fakeStore(initial: QueuedWrite[] = []) {
  const writes = [...initial];
  return {
    writes,
    enqueue: vi.fn(async (write: QueuedWrite) => {
      const index = writes.findIndex((entry) => entry.id === write.id);
      if (index >= 0) {
        writes[index] = write;
      } else {
        writes.push(write);
      }
    }),
    listQueue: vi.fn(async () => [...writes]),
    removeFromQueue: vi.fn(async (ids: string[]) => {
      for (const id of ids) {
        const index = writes.findIndex((entry) => entry.id === id);
        if (index >= 0) {
          writes.splice(index, 1);
        }
      }
    }),
  };
}

function write(overrides: Partial<QueuedWrite> = {}): QueuedWrite {
  return {
    id: 'w1',
    method: 'PATCH',
    path: '/api/items/1',
    body: { name: 'Leite', version: 0 },
    changes: { bought: true },
    at: 1,
    itemId: '1',
    ...overrides,
  };
}

const item = {
  id: '1',
  name: 'Leite',
  category: 'ALIMENTOS' as const,
  quantityMilli: 1000,
  unit: 'UN' as const,
  priceCents: 500,
  bought: false,
  includedInTotal: true,
  recurring: false,
  favoriteId: null,
  version: 5,
  createdAt: '',
  updatedAt: '',
  updatedBy: 'other',
};

describe('SyncService', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  function setup(
    store: ReturnType<typeof fakeStore>,
    request: (method: string) => Promise<unknown>,
    extras: {
      get?: () => Promise<unknown>;
      patch?: (path: string, body: unknown) => Promise<unknown>;
    } = {},
  ) {
    const api = {
      request: vi.fn(request),
      get: vi.fn(extras.get ?? (async () => ({ items: [item] }))),
      patch: vi.fn(extras.patch ?? (async (_path: string, _body: unknown) => item)),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: api },
        { provide: AuthService, useValue: { user: () => ({ uid: 'u1' }) } },
        { provide: OfflineService, useValue: store },
      ],
    });
    const service = TestBed.inject(SyncService);
    return { service, api };
  }

  it('envia a fila em ordem e limpa o que passou', async () => {
    const store = fakeStore([write(), write({ id: 'w2', method: 'DELETE', itemId: undefined })]);
    const { service, api } = setup(store, async () => ({}));

    await service.flush();

    expect(api.request).toHaveBeenCalledTimes(2);
    expect(store.writes).toHaveLength(0);
    expect(service.pendingCount()).toBe(0);
    expect(service.pendingItems().size).toBe(0);
    expect(service.revision()).toBe(1);
  });

  it('para na primeira falha de rede e mantém o resto', async () => {
    const store = fakeStore([write(), write({ id: 'w2' })]);
    const { service, api } = setup(store, async () => {
      throw new ApiError(0, 'network_error', 'Sem conexão com o servidor.');
    });

    await service.flush();

    expect(api.request).toHaveBeenCalledTimes(1);
    expect(store.writes).toHaveLength(2);
    expect(service.pendingCount()).toBe(2);
  });

  it('remove erro de validação da fila e deixa o aviso visível', async () => {
    const store = fakeStore([write(), write({ id: 'w2' })]);
    const { service } = setup(store, async () => {
      throw new ApiError(422, 'invalid_item', 'Item inválido.');
    });

    await service.flush();

    expect(store.writes).toHaveLength(0);
    expect(service.failedItems().size).toBe(1);
    expect(service.failures().length).toBe(1);
  });

  it('mantém a fila em erro de servidor ou de sessão', async () => {
    const store = fakeStore([write(), write({ id: 'w2' })]);
    const { service, api } = setup(store, async () => {
      throw new ApiError(503, 'unavailable', 'Servidor indisponível.');
    });

    await service.flush();

    expect(api.request).toHaveBeenCalledTimes(1);
    expect(store.writes).toHaveLength(2);
    expect(service.pendingCount()).toBe(2);
  });

  it('mantém a fila quando a sessão expira', async () => {
    const store = fakeStore([write()]);
    const { service } = setup(store, async () => {
      throw new ApiError(401, 'unauthorized', 'Sessão não iniciada.');
    });

    await service.flush();

    expect(store.writes).toHaveLength(1);
    expect(service.pendingCount()).toBe(1);
  });

  it('reenvia conflito de versão mesclando só os campos alterados', async () => {
    const store = fakeStore([write()]);
    const { service, api } = setup(
      store,
      async () => {
        throw new ApiError(409, 'version_conflict', 'Outra pessoa alterou.');
      },
      { get: async () => ({ items: [item] }) },
    );

    await service.flush();

    expect(api.patch).toHaveBeenCalledOnce();
    const body = api.patch.mock.calls[0][1] as Record<string, unknown>;
    expect(body['version']).toBe(5);
    expect(body['bought']).toBe(true);
    // Campos não tocados pelo usuário vêm da versão fresca do servidor.
    expect(body['name']).toBe('Leite');
    expect(store.writes).toHaveLength(0);
  });

  it('descarta criação recusada por nome duplicado e avisa com o nome do corpo', async () => {
    const store = fakeStore([write({ method: 'POST', path: '/api/items', changes: undefined })]);
    const { service } = setup(store, async () => {
      throw new ApiError(409, 'duplicate_name', 'Já existe.');
    });

    await service.flush();

    expect(store.writes).toHaveLength(0);
    expect(service.pendingCount()).toBe(0);
    expect(service.failures()).toContain('"Leite" já está na lista.');
    expect(service.revision()).toBeGreaterThan(0);
  });

  it('descarta criação recusada por lista cheia e avisa sobre o limite', async () => {
    const store = fakeStore([write({ method: 'POST', path: '/api/items', changes: undefined })]);
    const { service } = setup(store, async () => {
      throw new ApiError(409, 'list_full', 'A lista atingiu o limite.');
    });

    await service.flush();

    expect(store.writes).toHaveLength(0);
    expect(service.pendingCount()).toBe(0);
    expect(service.failures().join(' ')).toContain('limite');
    expect(service.revision()).toBeGreaterThan(0);
  });

  it('purga entrada legada bloqueada sem enviar nada', async () => {
    const legacy = {
      ...write({ method: 'POST', path: '/api/items', changes: undefined }),
      blocked: true,
      blockedCode: 'duplicate_name',
    } as QueuedWrite;
    const store = fakeStore([legacy]);
    const { service, api } = setup(store, async () => ({}));

    await service.flush();

    expect(api.request).not.toHaveBeenCalled();
    expect(store.writes).toHaveLength(0);
    expect(service.pendingCount()).toBe(0);
    expect(service.revision()).toBeGreaterThan(0);
  });

  it('reenvia criação corrigida depois de erro definitivo', async () => {
    let failing = true;
    const store = fakeStore([]);
    const { service, api } = setup(store, async () => {
      if (failing) {
        throw new ApiError(422, 'invalid_item', 'Item inválido.');
      }
      return { ...item, id: 'srv-1', version: 0 };
    });

    await service.enqueue({
      method: 'POST',
      path: '/api/items',
      itemId: 'local-1',
      body: { name: 'Leite' },
    });
    await service.flush();
    expect(store.writes).toHaveLength(0);

    failing = false;
    await service.enqueue({
      method: 'POST',
      path: '/api/items',
      itemId: 'local-1',
      body: { name: 'Leite integral' },
    });
    await service.flush();

    expect(api.request).toHaveBeenCalledTimes(2);
    expect(store.writes).toHaveLength(0);
    expect(service.failures()).toHaveLength(0);
    expect(service.failedItems().size).toBe(0);
  });

  it('enfileirar já dispara o envio quando está online', async () => {
    const store = fakeStore();
    const { service, api } = setup(store, async () => ({}));

    await service.enqueue({
      method: 'PATCH',
      path: '/api/items/1',
      itemId: '1',
      body: { name: 'Leite', version: 0 },
      changes: { bought: true },
    });
    await service.flush();

    expect(api.request).toHaveBeenCalledOnce();
    expect(store.writes).toHaveLength(0);
  });

  it('duas edições no mesmo item viram uma só escrita', async () => {
    const store = fakeStore([write()]);
    const { service } = setup(store, async () => ({}));
    service.online.set(false);

    await service.enqueue({
      method: 'PATCH',
      path: '/api/items/1',
      itemId: '1',
      changes: { includedInTotal: false },
    });

    const merged = store.writes.find((entry) => entry.id === 'w1');
    expect(merged?.changes).toEqual({ bought: true, includedInTotal: false });
  });

  it('corrige o corpo da criação pendente sem trocar o id de requisição', async () => {
    const store = fakeStore([
      write({
        id: 'w1',
        method: 'POST',
        path: '/api/items',
        itemId: 'local-1',
        body: { name: 'Leite', clientRequestId: 'abc' },
        changes: undefined,
      }),
    ]);
    const { service } = setup(store, async () => ({}));

    await service.updateItemWrite('local-1', { bought: true });

    const creation = store.writes.find((entry) => entry.id === 'w1');
    expect(creation?.body).toEqual({ name: 'Leite', clientRequestId: 'abc', bought: true });
  });

  it('depois do POST, as escritas seguintes usam o id do servidor', async () => {
    const store = fakeStore([
      write({
        id: 'w1',
        method: 'POST',
        path: '/api/items',
        itemId: 'local-1',
        changes: undefined,
      }),
      write({ id: 'w2', path: '/api/items/local-1', itemId: 'local-1' }),
    ]);
    const { service, api } = setup(store, async (method) =>
      method === 'POST' ? { ...item, id: 'srv-1', version: 0 } : item,
    );

    await service.flush();

    expect(api.request).toHaveBeenNthCalledWith(2, 'PATCH', '/api/items/srv-1', expect.anything());
    expect(store.writes).toHaveLength(0);
  });

  it('cancela as escritas pendentes de um item removido offline', async () => {
    const store = fakeStore([
      write({ id: 'w1', method: 'POST', itemId: 'local-1', changes: undefined }),
      write({ id: 'w2', itemId: 'other' }),
    ]);
    const { service } = setup(store, async () => ({}));

    await service.cancelItem('local-1');

    expect(store.writes.map((entry) => entry.id)).toEqual(['w2']);
    expect(service.pendingItems().has('local-1')).toBe(false);
  });

  it('cancela item cuja criação está em voo sem deixar a escrita na fila', async () => {
    let resolveRequest!: (value: unknown) => void;
    const pending = new Promise<unknown>((resolve) => {
      resolveRequest = resolve;
    });
    let notifyRequest!: () => void;
    const requested = new Promise<void>((resolve) => {
      notifyRequest = resolve;
    });
    const store = fakeStore([
      write({ method: 'POST', path: '/api/items', itemId: 'local-1', changes: undefined }),
      write({ id: 'w2', itemId: 'other' }),
    ]);
    const { service } = setup(store, async () => {
      notifyRequest();
      return pending;
    });

    const flushing = service.flush();
    await requested;
    await service.cancelItem('local-1');

    expect(store.writes.map((entry) => entry.id)).toEqual(['w2']);
    expect(service.pendingItems().has('local-1')).toBe(false);

    resolveRequest({});
    await flushing;
  });

  it('remove no servidor quando a criação já voltou e o id real é conhecido', async () => {
    const store = fakeStore([]);
    const { service, api } = setup(store, async (method) =>
      method === 'POST' ? { ...item, id: 'srv-1', version: 0 } : {},
    );

    await service.enqueue({
      method: 'POST',
      path: '/api/items',
      itemId: 'local-1',
      body: { name: 'Leite' },
    });
    await service.flush();
    expect(service.pendingCount()).toBe(0);

    await service.cancelItem('local-1');
    await service.flush();

    expect(api.request).toHaveBeenLastCalledWith('DELETE', '/api/items/srv-1', undefined);
  });

  it('corrige criação legada bloqueada sem deixá-la ser purgada', async () => {
    const legacy = {
      ...write({
        id: 'w1',
        method: 'POST',
        path: '/api/items',
        itemId: 'local-1',
        body: { name: 'Leite', clientRequestId: 'abc' },
        changes: undefined,
      }),
      blocked: true,
      blockedCode: 'duplicate_name',
    } as QueuedWrite;
    const store = fakeStore([legacy]);
    const { service, api } = setup(store, async () => ({ ...item, id: 'srv-1', version: 0 }));

    await service.updateItemWrite('local-1', { name: 'Leite integral' });
    await service.flush();

    expect(api.request).toHaveBeenCalledOnce();
    expect(store.writes).toHaveLength(0);
  });

  it('aceita fila legada sem uid', async () => {
    const store = fakeStore([write({ uid: undefined })]);
    const { service, api } = setup(store, async () => ({}));

    await service.flush();

    expect(api.request).toHaveBeenCalledOnce();
    expect(store.writes).toHaveLength(0);
  });
});
