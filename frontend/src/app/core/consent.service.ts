import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiError, ApiService } from './api.service';
import { AuthService } from './auth.service';
import { PRIVACY_VERSION, TERMS_VERSION } from './legal';
import { Consent } from './models';

export type LegalDoc = 'TERMS_OF_USE' | 'PRIVACY_POLICY';
export type ConsentStatus = 'idle' | 'checking' | 'required' | 'ok';

export function missingConsents(consents: Consent[]): LegalDoc[] {
  const required: Array<{ type: LegalDoc; version: string }> = [
    { type: 'TERMS_OF_USE', version: TERMS_VERSION },
    { type: 'PRIVACY_POLICY', version: PRIVACY_VERSION },
  ];
  return required
    .filter(
      ({ type, version }) =>
        !consents.some(
          (consent) =>
            consent.type === type &&
            consent.accepted &&
            !consent.revokedAt &&
            consent.version === version,
        ),
    )
    .map(({ type }) => type);
}

/** Verifica o aceite dos documentos legais antes de liberar o app. */
@Injectable({ providedIn: 'root' })
export class ConsentService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  private readonly status = signal<ConsentStatus>('idle');
  private readonly missing = signal<LegalDoc[]>([]);
  private pending: Promise<void> | null = null;
  private uid: string | null = null;

  readonly required = computed(() => this.status() === 'required');
  readonly ready = computed(() => this.status() === 'ok');
  readonly documents = this.missing.asReadonly();

  /** Idempotente: uma verificação por sessão. Recomeça quando o uid muda. */
  check(): Promise<void> {
    const uid = this.auth.user()?.uid ?? null;
    if (uid !== this.uid) {
      this.uid = uid;
      this.pending = null;
      this.status.set('idle');
    }
    if (!this.pending) {
      this.pending = this.run();
    }
    return this.pending;
  }

  /** Registra o aceite dos documentos que faltam na versão vigente. */
  async accept(): Promise<void> {
    for (const type of [...this.missing()]) {
      await this.api.post('/api/privacy/consents', {
        type,
        version: type === 'TERMS_OF_USE' ? TERMS_VERSION : PRIVACY_VERSION,
        accepted: true,
      });
      this.missing.update((documents) => documents.filter((document) => document !== type));
    }
  }

  /** Libera o app só depois de registrar o aceite e carregar o perfil. */
  markReady(): void {
    this.status.set('ok');
  }

  /**
   * Reabre o gate quando o servidor responde `consent_required`.
   * Evita que a falha de sessão esconda os documentos que o titular precisa aceitar.
   */
  requireAcceptance(): void {
    this.missing.set(['TERMS_OF_USE', 'PRIVACY_POLICY']);
    this.status.set('required');
  }

  private async run(): Promise<void> {
    this.status.set('checking');
    await this.auth.ready;
    const uid = this.auth.user()?.uid ?? null;
    this.uid = uid;
    if (!uid) {
      this.status.set('ok');
      return;
    }
    try {
      const consents = await this.api.get<Consent[]>('/api/privacy/consents');
      const missing = missingConsents(consents);
      this.missing.set(missing);
      this.status.set(missing.length > 0 ? 'required' : 'ok');
    } catch (error) {
      if (error instanceof ApiError && error.code === 'consent_required') {
        this.requireAcceptance();
        return;
      }
      // Sem servidor não há tratamento de dados; o app segue e o gate reaparece
      // na próxima abertura. Falhar fechado aqui deixaria o app inutilizável offline.
      this.status.set('ok');
    }
  }
}
