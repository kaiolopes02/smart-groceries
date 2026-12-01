import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { BootScreenService, bootStage, bootStepIndex } from './boot-screen.service';
import { SessionService } from './session.service';

describe('bootStage', () => {
  it('mostra a sessão antes de qualquer outra etapa', () => {
    expect(bootStage({ waking: false, signedIn: false, navigated: false })).toBe(
      'Iniciando sessão…',
    );
  });

  it('prioriza o servidor acordando sobre a navegação', () => {
    expect(bootStage({ waking: true, signedIn: true, navigated: true })).toBe(
      'Acordando o servidor…',
    );
  });

  it('usa a etapa de dados depois da navegação', () => {
    expect(bootStage({ waking: false, signedIn: true, navigated: false })).toBe(
      'Carregando a sessão…',
    );
    expect(bootStage({ waking: false, signedIn: true, navigated: true })).toBe(
      'Carregando sua lista…',
    );
  });
});

describe('bootStepIndex', () => {
  it('começa na sessão', () => {
    expect(bootStepIndex({ waking: false, signedIn: false, navigated: false }, 0)).toBe(0);
  });

  it('para no servidor enquanto ele acorda', () => {
    expect(bootStepIndex({ waking: true, signedIn: true, navigated: true }, 0)).toBe(1);
  });

  it('avança para a lista depois da sessão', () => {
    expect(bootStepIndex({ waking: false, signedIn: true, navigated: false }, 0)).toBe(2);
  });

  it('mantém a lista aberta enquanto há requisição em voo', () => {
    expect(bootStepIndex({ waking: false, signedIn: true, navigated: true }, 1)).toBe(2);
  });

  it('fecha o registro quando a navegação termina e nada está em voo', () => {
    expect(bootStepIndex({ waking: false, signedIn: true, navigated: true }, 0)).toBe(3);
  });
});

describe('BootScreenService', () => {
  const events = new Subject<unknown>();
  const user = signal<unknown>(null);
  const authError = signal('');
  const sessionError = signal('');
  const pending = signal(0);
  const waking = signal(false);

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
    user.set(null);
    authError.set('');
    sessionError.set('');
    pending.set(0);
    waking.set(false);
    TestBed.resetTestingModule();
  });

  it('sai da tela depois da navegação sem requisições em voo', async () => {
    document.body.innerHTML = `
      <div id="boot-screen">
        <p id="boot-stage"></p>
        <p id="boot-hint"></p>
        <p id="boot-elapsed"></p>
        <button id="boot-retry" hidden></button>
        <ol>
          <li data-boot-step="session"></li>
          <li data-boot-step="server"></li>
          <li data-boot-step="list"></li>
        </ol>
      </div>
      <app-root></app-root>
    `;
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { events } },
        { provide: AuthService, useValue: { user, error: authError } },
        { provide: SessionService, useValue: { error: sessionError, profile: () => null } },
        { provide: ApiService, useValue: { pending, waking } },
      ],
    });

    vi.useFakeTimers();
    const service = TestBed.inject(BootScreenService);
    service.start();

    const stage = document.getElementById('boot-stage');
    expect(document.querySelector('app-root')?.hasAttribute('inert')).toBe(true);

    await vi.advanceTimersByTimeAsync(250);
    expect(stage?.textContent).toBe('Iniciando sessão…');

    user.set({ uid: 'u1' });
    await vi.advanceTimersByTimeAsync(250);
    expect(stage?.textContent).toBe('Carregando a sessão…');
    expect(
      document.querySelector('[data-boot-step="session"]')?.getAttribute('data-state'),
    ).toBe('done');
    expect(
      document.querySelector('[data-boot-step="list"]')?.getAttribute('data-state'),
    ).toBe('active');

    events.next(new NavigationEnd(1, '/lista', '/lista'));
    await vi.advanceTimersByTimeAsync(250);
    expect(document.getElementById('boot-stage')?.textContent).toBe('Tudo pronto.');
    expect(
      [...document.querySelectorAll('[data-boot-step]')].map((el) =>
        el.getAttribute('data-state'),
      ),
    ).toEqual(['done', 'done', 'done']);

    await vi.advanceTimersByTimeAsync(750);
    expect(document.getElementById('boot-screen')).toBeNull();
    expect(document.querySelector('app-root')?.hasAttribute('inert')).toBe(false);
  });

  it('sai da tela quando a navegação inicial já terminou antes do start', async () => {
    document.body.innerHTML = `
      <div id="boot-screen">
        <p id="boot-stage"></p>
        <p id="boot-hint"></p>
        <p id="boot-elapsed"></p>
        <button id="boot-retry" hidden></button>
      </div>
      <app-root></app-root>
    `;
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { events, navigated: true } },
        { provide: AuthService, useValue: { user, error: authError } },
        { provide: SessionService, useValue: { error: sessionError, profile: () => null } },
        { provide: ApiService, useValue: { pending, waking } },
      ],
    });

    vi.useFakeTimers();
    user.set({ uid: 'u1' });
    const service = TestBed.inject(BootScreenService);
    service.start();

    await vi.advanceTimersByTimeAsync(1000);

    expect(document.getElementById('boot-screen')).toBeNull();
  });

  it('mostra erro e botão de recarregar quando a sessão falha', async () => {
    document.body.innerHTML = `
      <div id="boot-screen">
        <p id="boot-stage"></p>
        <p id="boot-hint"></p>
        <p id="boot-elapsed"></p>
        <button id="boot-retry" hidden></button>
      </div>
      <app-root></app-root>
    `;
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { events } },
        { provide: AuthService, useValue: { user, error: authError } },
        { provide: SessionService, useValue: { error: sessionError, profile: () => null } },
        { provide: ApiService, useValue: { pending, waking } },
      ],
    });

    vi.useFakeTimers();
    const service = TestBed.inject(BootScreenService);
    service.start();

    authError.set('Falha de sessão.');
    TestBed.tick();

    const root = document.getElementById('boot-screen');
    expect(root?.className).toContain('boot-failed');
    expect(root?.getAttribute('role')).toBe('alert');
    expect(root?.getAttribute('aria-label')).toBe('Falha ao carregar o app');
    expect(document.getElementById('boot-stage')?.textContent).toBe('Não foi possível abrir o app');
    expect(document.getElementById('boot-hint')?.textContent).toBe('Falha de sessão.');
    expect(document.getElementById('boot-retry')?.hidden).toBe(false);
  });
});
