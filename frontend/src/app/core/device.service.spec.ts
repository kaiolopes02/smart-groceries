import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceService, randomKey } from './device.service';
import { OfflineService } from './offline.service';

const KEY_LOCAL = 'sg.deviceKey';

describe('DeviceService cookie HttpOnly', () => {
  let service: DeviceService;
  let saveMeta: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    saveMeta = vi.fn(async () => undefined);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        DeviceService,
        {
          provide: OfflineService,
          useValue: {
            saveMeta,
            loadMeta: async () => null,
          },
        },
      ],
    });
    service = TestBed.inject(DeviceService);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('recupera pelo cookie sem enviar chave no corpo', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ token: 't' })),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await service.recoverByCookie();

    expect(result).toEqual({ token: 't' });
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.credentials).toBe('include');
    expect(init.body).toBeUndefined();
  });

  it('envia a chave local quando ela ainda existe', async () => {
    localStorage.setItem(KEY_LOCAL, randomKey());
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ token: 't' })),
    );
    vi.stubGlobal('fetch', fetchMock);

    await service.recover();

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(String(init.body)).toContain('deviceKey');
  });

  it('apaga a chave local só depois de o cookie devolver um token', async () => {
    localStorage.setItem(KEY_LOCAL, randomKey());
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ token: 't' }))),
    );

    await service.migrateToCookie();

    expect(localStorage.getItem(KEY_LOCAL)).toBeNull();
    expect(localStorage.getItem('sg.cookieOk')).toBe('1');
    expect(saveMeta).toHaveBeenCalledWith('deviceKey', null);
  });

  it('mantém a chave local quando o cookie não funciona', async () => {
    const key = randomKey();
    localStorage.setItem(KEY_LOCAL, key);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 404 })),
    );

    await service.migrateToCookie();

    expect(localStorage.getItem(KEY_LOCAL)).toBe(key);
    expect(localStorage.getItem('sg.cookieOk')).toBeNull();
  });
});
