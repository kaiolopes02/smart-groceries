import { Injectable, inject, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import { ApiError } from './api-error';
import { AuthService } from './auth.service';

export type RealtimeStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

/**
 * SSE via fetch: o token vai no header Authorization, nunca na URL.
 * Em plano gratuito o SSE é melhor esforço; há reconexão com backoff e
 * sondagem periódica como fallback (ADR-011).
 */
@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private readonly auth = inject(AuthService);
  readonly status = signal<RealtimeStatus>('connecting');
  readonly tick = signal(0);

  private controller: AbortController | null = null;
  private retry = 0;
  private stopped = true;
  private listenersBound = false;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  start(): void {
    if (!this.stopped && (this.controller || this.reconnectTimer)) {
      return;
    }
    this.stopped = false;
    this.bindWakeListeners();
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.controller?.abort();
    this.controller = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.clearPolling();
    this.status.set('offline');
  }

  /** Voltar de tela apagada precisa reabrir o fluxo na hora, não no próximo backoff. */
  private bindWakeListeners(): void {
    if (this.listenersBound || typeof window === 'undefined') {
      return;
    }
    this.listenersBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.wake();
      }
    });
    window.addEventListener('focus', () => this.wake());
    window.addEventListener('online', () => this.wake());
  }

  private wake(): void {
    if (this.stopped) {
      return;
    }
    if (this.status() === 'live') {
      // Já está ao vivo; o GET imediato cobre eventos perdidos enquanto a aba dormia.
      this.tick.update((n) => n + 1);
      return;
    }
    this.retry = 0;
    this.controller?.abort();
    this.controller = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.clearPolling();
    void this.connect();
    this.tick.update((n) => n + 1);
  }

  private clearPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private async connect(): Promise<void> {
    if (this.stopped || this.controller) {
      return;
    }
    const controller = new AbortController();
    this.controller = controller;
    this.status.set(this.retry === 0 ? 'connecting' : 'reconnecting');
    try {
      let token: string | null = null;
      try {
        token = await this.auth.token();
      } catch (error) {
        if (!(error instanceof ApiError) || error.isSessionInvalid) {
          this.status.set('offline');
          this.scheduleReconnect();
          return;
        }
      }
      if (!token) {
        this.status.set('offline');
        this.scheduleReconnect();
        return;
      }
      const response = await fetch(`${environment.apiBase}/api/events`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        throw new Error(`sse_${response.status}`);
      }
      this.status.set('live');
      this.retry = 0;
      this.clearPolling();
      await this.read(response.body);
      // Fluxo encerrado pelo servidor: trata como queda.
      throw new Error('sse_closed');
    } catch (error) {
      if (this.stopped || (error as Error)?.name === 'AbortError') {
        return;
      }
      this.status.set('reconnecting');
      this.scheduleReconnect();
    } finally {
      if (this.controller === controller) {
        this.controller = null;
      }
    }
  }

  private async read(body: ReadableStream<Uint8Array>): Promise<void> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        return;
      }
      buffer += decoder.decode(value, { stream: true });
      let index = buffer.indexOf('\n\n');
      while (index >= 0) {
        const chunk = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        // O Spring escreve "event:change", sem espaço depois dos dois-pontos.
        if (chunk.includes('event:change')) {
          this.tick.update((n) => n + 1);
        }
        index = buffer.indexOf('\n\n');
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.stopped) {
      return;
    }
    this.retry += 1;
    // Backoff exponencial limitado: 2s, 4s, 8s, 16s, 30s. O jitter evita reconexão em massa.
    const base = Math.min(30_000, 2_000 * 2 ** Math.min(this.retry - 1, 4));
    const delay = base + Math.floor(Math.random() * 1_000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delay);
    this.startPollingFallback();
  }

  private startPollingFallback(): void {
    if (this.pollTimer) {
      return;
    }
    // Sondagem de segurança: se o SSE não voltar, os dados ainda atualizam.
    this.pollTimer = setInterval(() => this.tick.update((n) => n + 1), 15_000);
  }
}
