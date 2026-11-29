import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { environment } from '../../environments/environment';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';

const url = (path: string) => `${environment.apiBase}${path}`;

describe('retry de servidor dormindo', () => {
  let api: ApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { token: async () => 'token' } },
      ],
    });
    api = TestBed.inject(ApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  it('repete GET em 504 e desliga o aviso quando responde', async () => {
    const result = api.get<{ ok: boolean }>('/api/me');
    await vi.advanceTimersByTimeAsync(0);

    http.expectOne(url('/api/me')).flush(null, { status: 504, statusText: 'Gateway Timeout' });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(api.waking()).toBe(true);

    http.expectOne(url('/api/me')).flush({ ok: true });
    await expect(result).resolves.toEqual({ ok: true });
    expect(api.waking()).toBe(false);
  });

  it('não repete POST, porque a escrita pode ter chegado ao servidor', async () => {
    const result = expect(api.post('/api/items', { name: 'Arroz' })).rejects.toMatchObject({
      status: 504,
    });
    await vi.advanceTimersByTimeAsync(0);

    http.expectOne(url('/api/items')).flush(null, { status: 504, statusText: 'Gateway Timeout' });
    await result;
    http.expectNone(url('/api/items'));
  });

  it('desiste depois da última tentativa', async () => {
    const result = expect(api.get('/api/items')).rejects.toMatchObject({ status: 503 });
    await vi.advanceTimersByTimeAsync(0);
    for (const delay of [3_000, 6_000, 12_000, 24_000, 30_000]) {
      http
        .expectOne(url('/api/items'))
        .flush(null, { status: 503, statusText: 'Service Unavailable' });
      await vi.advanceTimersByTimeAsync(delay);
    }
    http
      .expectOne(url('/api/items'))
      .flush(null, { status: 503, statusText: 'Service Unavailable' });
    await result;
    expect(api.waking()).toBe(false);
  });
});
