import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiError, ApiService } from './api.service';
import { AuthService } from './auth.service';
import { ConsentService } from './consent.service';
import { Profile, Theme } from './models';

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly consent = inject(ConsentService);
  private readonly router = inject(Router);

  readonly profile = signal<Profile | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');

  async load(): Promise<Profile | null> {
    // Pode trocar o uid antes da leitura: o backend não pode criar família nova cedo demais.
    await this.auth.ensureRecovered();
    // Família anterior conhecida e não recuperada: não cria outra sem o usuário decidir.
    if (this.auth.recoveryError()) {
      this.profile.set(null);
      return null;
    }
    if (!this.auth.user()) {
      this.profile.set(null);
      this.error.set(this.auth.error());
      return null;
    }
    this.loading.set(true);
    try {
      const profile = await this.api.get<Profile>('/api/me');
      this.profile.set(profile);
      this.error.set('');
      return profile;
    } catch (error) {
      this.profile.set(null);
      if (error instanceof ApiError && error.status === 410 && error.code === 'account_deleted') {
        // A exclusão começou mas não terminou. Repetir é idempotente e conclui.
        const finished = await this.finishDeletion();
        if (finished) {
          this.error.set('');
          await this.router.navigate(['/lista']);
        } else {
          this.error.set('A exclusão não terminou. Recarregue a página para tentar de novo.');
        }
        return null;
      }
      if (error instanceof ApiError && error.code === 'consent_required') {
        // O gate assume a tela; isso não é falha de sessão nem derruba o boot.
        this.error.set('');
        this.consent.requireAcceptance();
        return null;
      }
      if (error instanceof ApiError && error.isRetryable) {
        // Sem servidor o app segue com o retrato local; não é sessão inválida.
        this.error.set('');
        return null;
      }
      this.error.set(
        error instanceof ApiError ? error.message : 'Falha ao carregar o perfil da família.',
      );
      return null;
    } finally {
      this.loading.set(false);
    }
  }

  async setTheme(theme: Theme): Promise<void> {
    const profile = await this.api.patch<Profile>('/api/me', { theme });
    this.profile.set(profile);
  }

  async setDisplayName(displayName: string): Promise<void> {
    const profile = await this.api.patch<Profile>('/api/me', { displayName });
    this.profile.set(profile);
  }

  clear(): void {
    this.profile.set(null);
  }

  /** Completa uma exclusão interrompida; 401/403/404 significam que já não há o que apagar. */
  private async finishDeletion(): Promise<boolean> {
    try {
      await this.api.delete('/api/privacy/account');
    } catch (error) {
      const done =
        error instanceof ApiError &&
        (error.status === 401 || error.status === 403 || error.status === 404);
      if (!done) {
        return false;
      }
    }
    await this.auth.completeDeletion();
    return true;
  }
}
