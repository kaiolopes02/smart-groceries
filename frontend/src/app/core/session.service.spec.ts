import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { ConsentService } from './consent.service';
import { SessionService } from './session.service';

const url = (path: string) => `${environment.apiBase}${path}`;

describe('SessionService com consentimento pendente', () => {
  let session: SessionService;
  let http: HttpTestingController;
  let requireAcceptance: ReturnType<typeof vi.fn>;
  let completeDeletion: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    TestBed.resetTestingModule();
    vi.useFakeTimers();
    requireAcceptance = vi.fn();
    completeDeletion = vi.fn(async () => undefined);
    navigate = vi.fn(async () => true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            user: () => ({ uid: 'u1' }),
            token: async () => 't',
            ensureRecovered: async () => undefined,
            recoveryError: () => '',
            completeDeletion,
          },
        },
        { provide: ConsentService, useValue: { requireAcceptance } },
        { provide: Router, useValue: { navigate } },
      ],
    });
    session = TestBed.inject(SessionService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('403 consent_required reabre o gate em vez de virar erro fatal', async () => {
    const result = session.load();
    await vi.advanceTimersByTimeAsync(0);
    http
      .expectOne(url('/api/me'))
      .flush(
        { title: 'consent_required', status: 403, detail: 'Aceite os termos de uso.' },
        { status: 403, statusText: 'Forbidden' },
      );

    await expect(result).resolves.toBeNull();
    expect(session.error()).toBe('');
    expect(session.profile()).toBeNull();
    expect(requireAcceptance).toHaveBeenCalledOnce();
  });

  it('outra falha continua sendo erro de sessão', async () => {
    const result = session.load();
    await vi.advanceTimersByTimeAsync(0);
    http
      .expectOne(url('/api/me'))
      .flush(
        { title: 'bad_request', detail: 'Sessão inválida.' },
        { status: 400, statusText: 'Bad Request' },
      );

    await expect(result).resolves.toBeNull();
    expect(session.error()).toBe('Sessão inválida.');
    expect(requireAcceptance).not.toHaveBeenCalled();
  });

  it('conclui uma exclusão interrompida ao receber 410', async () => {
    const result = session.load();
    await vi.advanceTimersByTimeAsync(0);
    http
      .expectOne(url('/api/me'))
      .flush(
        { title: 'account_deleted', status: 410, detail: 'Esta conta foi excluída.' },
        { status: 410, statusText: 'Gone' },
      );
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne(url('/api/privacy/account')).flush(null, { status: 200, statusText: 'OK' });
    await vi.advanceTimersByTimeAsync(0);

    await expect(result).resolves.toBeNull();
    expect(completeDeletion).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(['/lista']);
    expect(session.error()).toBe('');
  });

  it('carrega o perfil quando a sessão está liberada', async () => {
    const result = session.load();
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne(url('/api/me')).flush({ household: null } as never);

    await expect(result).resolves.toEqual({ household: null });
    expect(session.error()).toBe('');
    expect(requireAcceptance).not.toHaveBeenCalled();
  });
});
