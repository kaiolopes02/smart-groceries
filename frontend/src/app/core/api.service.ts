import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }

  get isConflict(): boolean {
    return this.status === 409;
  }

  get isOffline(): boolean {
    return this.status === 0;
  }
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  readonly baseUrl = environment.apiBase;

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

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    try {
      const token = await this.auth.token();
      return await firstValueFrom(
        this.http.request<T>(method, `${environment.apiBase}${path}`, {
          body,
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }),
      );
    } catch (error) {
      throw this.toApiError(error);
    }
  }

  private toApiError(error: unknown): ApiError {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return new ApiError(0, 'network_error', 'Sem conexão com o servidor.');
      }
      const problem = error.error as { title?: string; detail?: string } | null;
      const code = problem?.title ?? `http_${error.status}`;
      if (error.status === 401) {
        // Sem sessão válida nada mais funciona: recomeça uma vez e recarrega.
        this.auth.recoverOnce();
      }
      const detail =
        problem?.detail ??
        (error.status === 401
          ? 'Sessão não iniciada. Recarregue a página.'
          : 'Não foi possível concluir a operação.');
      return new ApiError(error.status, code, detail);
    }
    // Falha antes da requisição: token anônimo não pôde ser obtido.
    return new ApiError(401, 'token_error', 'Sessão expirada. Use "Recomeçar sessão".');
  }
}
