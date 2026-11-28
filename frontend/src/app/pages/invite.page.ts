import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiError, ApiService } from '../core/api.service';
import { SessionService } from '../core/session.service';

interface InviteInfo {
  householdName: string;
  expiresAt: string;
  usesLeft: number;
}

@Component({
  selector: 'app-invite',
  imports: [RouterLink],
  template: `
    <section class="card stack">
      @if (loading()) {
        <p class="muted" role="status">Verificando convite…</p>
      } @else if (error()) {
        <h1>Convite indisponível</h1>
        <p class="alert" role="alert">{{ error() }}</p>
        <a class="button" routerLink="/lista">Ir para a lista</a>
      } @else if (info(); as invite) {
        <h1>Entrar em {{ invite.householdName }}?</h1>
        <p class="muted">
          Convite válido por mais {{ invite.usesLeft }}
          {{ invite.usesLeft === 1 ? 'uso' : 'usos' }}.
        </p>

        @if (currentHousehold()) {
          <p class="alert" role="alert">
            Você está na família <strong>{{ currentHousehold() }}</strong>. Para entrar nesta,
            é preciso sair da atual. Se você for o único membro, a lista atual será apagada.
          </p>
        }

        <div class="row">
          <button class="primary" type="button" (click)="accept()" [disabled]="busy()">
            {{ currentHousehold() ? 'Sair e entrar' : 'Entrar na família' }}
          </button>
          <a class="button" routerLink="/lista">Cancelar</a>
        </div>
      }
    </section>
  `,
})
export class InvitePage {
  // Rota /convite/:token; withComponentInputBinding liga o parâmetro a este input.
  readonly token = input.required<string>();

  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);

  protected readonly info = signal<InviteInfo | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly currentHousehold = computed(
    () => this.session.profile()?.household?.name ?? null,
  );

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.info.set(
        await this.api.get<InviteInfo>(`/api/invites/${encodeURIComponent(this.token())}`),
      );
    } catch (error) {
      this.error.set(
        error instanceof ApiError ? error.message : 'Não foi possível verificar o convite.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  protected async accept(): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      if (this.currentHousehold()) {
        await this.api.post('/api/households/current/leave');
      }
      await this.api.post(`/api/invites/${encodeURIComponent(this.token())}/accept`);
      await this.session.load();
      await this.router.navigate(['/lista']);
    } catch (error) {
      this.error.set(
        error instanceof ApiError ? error.message : 'Não foi possível entrar na família.',
      );
    } finally {
      this.busy.set(false);
    }
  }
}
