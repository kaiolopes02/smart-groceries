import { Injectable, Injector, effect, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';

const MIN_VISIBLE_MS = 400;
/** Espera sem requisições em voo antes de revelar o app; cobre o GET que a página dispara ao abrir. */
const SETTLE_MS = 250;
const FADE_MS = 200;
const MAX_WAIT_MS = 120_000;
const TICK_MS = 250;

declare global {
  interface Window {
    __sgBootStart?: number;
  }
}

interface BootState {
  waking: boolean;
  signedIn: boolean;
  navigated: boolean;
}

/** Texto da etapa atual. Exportada para teste unitário. */
export function bootStage(state: BootState): string {
  if (state.waking) {
    return 'Acordando o servidor…';
  }
  if (!state.signedIn) {
    return 'Iniciando sessão…';
  }
  return state.navigated ? 'Carregando sua lista…' : 'Carregando a sessão…';
}

/** Etapa ativa do registro; 3 significa que todas terminaram. */
export function bootStepIndex(state: BootState, pending: number): number {
  if (!state.signedIn) {
    return 0;
  }
  if (state.waking) {
    return 1;
  }
  // A lista só fecha quando a última requisição em voo termina.
  return state.navigated && pending === 0 ? 3 : 2;
}

/** Controla a tela de carregamento estática do index.html até o app ter dados. */
@Injectable({ providedIn: 'root' })
export class BootScreenService {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly session = inject(SessionService);
  private readonly api = inject(ApiService);
  private readonly injector = inject(Injector);

  private readonly root = document.getElementById('boot-screen');
  private readonly stage = document.getElementById('boot-stage');
  private readonly hint = document.getElementById('boot-hint');
  private readonly elapsed = document.getElementById('boot-elapsed');
  private readonly retry = document.getElementById('boot-retry');
  private readonly steps = document.querySelectorAll<HTMLElement>('[data-boot-step]');
  private readonly startedAt = window.__sgBootStart ?? Date.now();

  private navigated = false;
  private readySince: number | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private maxTimer: ReturnType<typeof setTimeout> | null = null;
  private finished = false;

  start(): void {
    if (!this.root) {
      return;
    }
    this.setAppInert(true);

    if (this.retry) {
      this.retry.addEventListener('click', () => location.reload());
    }

    this.timer = setInterval(() => this.tick(), TICK_MS);
    // A navegação inicial pode terminar antes desta assinatura em build de produção.
    this.navigated = this.router.navigated;
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.navigated = true;
      }
    });

    effect(
      () => {
        const error = this.auth.error() || this.session.error();
        if (error) {
          this.fail(error);
        }
      },
      { injector: this.injector },
    );

    this.maxTimer = setTimeout(
      () => this.fail('O servidor demorou demais para responder.'),
      MAX_WAIT_MS,
    );
    this.tick();
  }

  private tick(): void {
    if (this.finished || !this.stage) {
      return;
    }
    const elapsedMs = Date.now() - this.startedAt;
    const waking = this.api.waking();
    const state: BootState = {
      waking,
      signedIn: this.auth.user() !== null,
      navigated: this.navigated,
    };

    const active = bootStepIndex(state, this.api.pending());
    this.stage.textContent = active === 3 ? 'Tudo pronto.' : bootStage(state);
    this.steps.forEach((step, index) => {
      const value = index < active ? 'done' : index === active ? 'active' : 'pending';
      step.dataset['state'] = value;
      if (value === 'active') {
        step.setAttribute('aria-current', 'step');
      } else {
        step.removeAttribute('aria-current');
      }
    });
    if (this.hint) {
      this.hint.textContent = waking
        ? 'O primeiro acesso depois de um tempo parado leva até 1 minuto.'
        : this.navigated
          ? 'Só um instante.'
          : 'Preparando sua lista.';
    }
    if (this.elapsed) {
      this.elapsed.textContent = `${Math.floor(elapsedMs / 1000)} s`;
    }

    if (this.navigated && this.api.pending() === 0) {
      this.readySince ??= Date.now();
      if (Date.now() - this.readySince >= SETTLE_MS) {
        this.finish();
      }
    } else {
      this.readySince = null;
    }
  }

  private finish(): void {
    this.finished = true;
    this.clearTimers();
    const wait = Math.max(0, MIN_VISIBLE_MS - (Date.now() - this.startedAt));
    setTimeout(() => {
      this.root?.classList.add('boot-leaving');
      setTimeout(() => {
        this.root?.remove();
        this.setAppInert(false);
      }, FADE_MS);
    }, wait);
  }

  private fail(message: string): void {
    if (this.finished) {
      return;
    }
    this.finished = true;
    this.clearTimers();
    this.root?.classList.add('boot-failed');
    // Uma falha precisa ser anunciada na hora; role=status esperaria a vez.
    this.root?.setAttribute('role', 'alert');
    this.root?.setAttribute('aria-label', 'Falha ao carregar o app');
    this.root?.removeAttribute('aria-live');
    if (this.stage) {
      this.stage.textContent = 'Não foi possível abrir o app';
    }
    if (this.hint) {
      this.hint.textContent = message;
    }
    if (this.elapsed) {
      this.elapsed.textContent = '';
    }
    if (this.retry) {
      this.retry.hidden = false;
      this.retry.focus();
    }
  }

  private clearTimers(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.maxTimer) {
      clearTimeout(this.maxTimer);
      this.maxTimer = null;
    }
  }

  private setAppInert(inert: boolean): void {
    const appRoot = document.querySelector('app-root');
    if (appRoot instanceof HTMLElement) {
      appRoot.toggleAttribute('inert', inert);
    }
  }
}
