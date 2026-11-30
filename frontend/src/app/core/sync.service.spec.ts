import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, ApiService } from './api.service';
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
        const index = writes.findIndex((write) => write.id === id);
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
    body: { bought: true },
    at: 1,
    itemId: '1',
    ...overrides,
  };
}

describe('SyncService', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  function setup(
    store: ReturnType<typeof fakeStore>,
    request: (method: string) => Promise<unknown>,
  ) {
    const api = { request: vi.fn(request) };
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: api },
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

  it('descarta erro de validação em vez de travar a fila', async () => {
    const store = fakeStore([write(), write({ id: 'w2' })]);
    const requested: string[] = [];
    const { service } = setup(store, async (method: string) => {
      requested.push(method);
      throw new ApiError(422, 'invalid_item', 'Item inválido.');
    });
    const errors = vi.spyOn(TestBed.inject(NoticeService), 'error');

    await service.flush();

    expect(requested).toHaveLength(2);
    expect(store.writes).toHaveLength(0);
    expect(errors).toHaveBeenCalledTimes(1);
  });

  it('mantém a fila em erro de servidor ou de sessão', async () => {
    const store = fakeStore([write(), write({ id: 'w2' })]);
    const requested: string[] = [];
    const { service } = setup(store, async (method: string) => {
      requested.push(method);
      throw new ApiError(503, 'unavailable', 'Servidor indisponível.');
    });

    await service.flush();

    expect(requested).toHaveLength(1);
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

  it('corrige o corpo da criação pendente sem trocar o id de requisição', async () => {
    const store = fakeStore([
      write({ id: 'w1', method: 'POST', path: '/api/items', itemId: 'local-1', body: { name: 'Leite', clientRequestId: 'abc' } }),
    ]);
    const { service } = setup(store, async () => ({}));

    await service.updateItemWrite('local-1', { bought: true });

    expect(store.writes).toHaveLength(1);
    expect(store.writes[0].body).toEqual({ name: 'Leite', clientRequestId: 'abc', bought: true });
  });

  it('cancela as escritas pendentes de um item removido offline', async () => {
    const store = fakeStore([
      write({ id: 'w1', method: 'POST', itemId: 'local-1' }),
      write({ id: 'w2', method: 'PATCH', itemId: 'other' }),
    ]);
    const { service } = setup(store, async () => ({}));

    await service.cancelItem('local-1');

    expect(store.writes.map((entry) => entry.id)).toEqual(['w2']);
    expect(service.pendingCount()).toBe(1);
    expect(service.pendingItems().has('local-1')).toBe(false);
  });
});
