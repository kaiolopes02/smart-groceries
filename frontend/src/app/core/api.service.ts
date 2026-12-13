import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { ApiError } from './api-error';
import { AuthService } from './auth.service';

/** Espera entre tentativas quando o servidor está acordando. Total: ~75 s. */
const COLD_START_DELAYS = [3_000, 6_000, 12_000, 24_000, 30_000];

export { ApiError } from './api-error';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  readonly baseUrl = environment.apiBase;

  /** Verdadeiro enquanto o primeiro acesso espera o servidor sair do repouso. */
  readonly waking = signal(false);

  /** Requisições em voo; a tela de carregamento espera zerar antes de sair. */
  readonly pending = signal(0);

  async get<T>(path: string): Promise<T> {
    return this.request<T>('GET', path);
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('POST', path, body);
  }

  async patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('PATCH', path, body);
  }

  async delete<T>(path: string): Promise<T> {
    return this.request<T>('DELETE', path);
  }

  /** Usado também pela fila offline, que reenvia a requisição já montada. */
  async request<T>(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    try {
      const token = await this.auth.token();
      try {
        return await this.send<T>(method, path, body, token);
      } catch (error) {
        // Token expirado no meio do voo: renova uma vez e repete a mesma requisição.
        if (!(error instanceof HttpErrorResponse) || error.status !== 401) {
          throw error;
        }
        const fresh = await this.auth.token(true);
        return await this.send<T>(method, path, body, fresh);
      }
    } catch (error) {
      throw this.toApiError(error);
    }
  }

  /** Plano gratuito do provedor dorme por inatividade: o primeiro GET leva ~1 min. */
  private async send<T>(
    method: string,
    path: string,
    body: unknown,
    token: string | null,
  ): Promise<T> {
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    // Só GET repete: um 504 em escrita pode ter chegado ao servidor e duplicaria o dado.
    const delays = method === 'GET' ? COLD_START_DELAYS : [];
    this.pending.update((count) => count + 1);
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          const result = await firstValueFrom(
            this.http.request<T>(method, `${environment.apiBase}${path}`, { body, headers }),
          );
          this.waking.set(false);
          return result;
        } catch (error) {
          if (attempt >= delays.length || !this.isColdStart(error)) {
            this.waking.set(false);
            throw error;
          }
          this.waking.set(true);
          await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
        }
      }
    } finally {
      this.pending.update((count) => count - 1);
    }
  }

  private isColdStart(error: unknown): boolean {
    return (
      error instanceof HttpErrorResponse &&
      (error.status === 502 || error.status === 503 || error.status === 504)
    );
  }

  private toApiError(error: unknown): ApiError {
    if (error instanceof ApiError) {
      return error;
    }
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return new ApiError(0, 'network_error', 'Sem conexão com o servidor.');
      }
      const problem = error.error as { title?: string; detail?: string } | null;
      const code = problem?.title ?? `http_${error.status}`;
      const detail =
        problem?.detail ??
        (error.status === 401
          ? 'Sua sessão precisa ser renovada. Tente de novo.'
          : 'Não foi possível concluir a operação.');
      return new ApiError(error.status, code, detail);
    }
    // Falha antes da requisição: token anônimo não pôde ser obtido.
    return new ApiError(401, 'token_error', 'Sessão expirada. Tente de novo.');
  }
}
