import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiError, ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { dateLabel } from '../core/format';
import { Consent } from '../core/models';
import { SessionService } from '../core/session.service';

@Component({
  selector: 'app-privacy',
  imports: [FormsModule],
  template: `
    <h1>Privacidade e seus dados</h1>

    <section class="card stack legal">
      <h2>Política de privacidade</h2>
      <p class="small muted">Versão 1.1 · vigente desde 29 de novembro de 2026.</p>

      <h2>O que guardamos</h2>
      <ul>
        <li>Identificador da sessão (uid) e, se você informar, um apelido.</li>
        <li>Sua família, os membros, a lista de compras, os favoritos e o histórico.</li>
        <li>Registros de consentimento, com data e versão do texto aceito.</li>
        <li>Registros de auditoria pseudonimizados, sem e-mail e sem nome.</li>
      </ul>
      <p>
        A sessão é anônima. Não guardamos e-mail, senha nem nome completo. O Firebase
        Authentication mantém apenas o identificador da sessão no navegador.
      </p>
      <p>
        Os dados da família são compartilhados com os membros dela. Os dados ficam no Firestore em
        <strong>southamerica-east1 (São Paulo)</strong>. Provedores de infraestrutura, como Render e
        Google, podem processar dados fora do Brasil apenas para operar o serviço.
      </p>
      <p>
        A base legal é a execução do contrato (art. 7º, V, LGPD) para os dados necessários ao
        serviço, e o consentimento para comunicações opcionais.
      </p>
      <p>
        O histórico de compras e a auditoria ficam por cerca de 12 meses. Convites expirados são
        removidos automaticamente pelo TTL do Firestore.
      </p>
      <p>
        Você pode pedir acesso, correção, portabilidade e eliminação a qualquer momento nesta
        página. Dúvidas e pedidos devem ser dirigidos ao responsável pelo projeto.
      </p>
      <p>
        No navegador, guardamos a sessão do Firebase e o retrato da lista em IndexedDB, e o tema e
        a ordenação em localStorage. Não usamos anúncios, rastreamento nem cookies de terceiros.
      </p>
    </section>

    @if (signedIn()) {
      @if (error()) {
        <p class="alert" role="alert">{{ error() }}</p>
      }
      @if (notice()) {
        <p class="alert info" role="status">{{ notice() }}</p>
      }

      <section class="card stack">
        <h2>Seus consentimentos</h2>
        @if (consents().length === 0) {
          <p class="muted">Nenhum consentimento registrado.</p>
        } @else {
          <ul class="plain-list">
            @for (consent of consents(); track consent.id) {
              <li class="item">
                <div class="grow">
                  <div class="name">{{ consentLabel(consent.type) }}</div>
                  <div class="meta">
                    Versão {{ consent.version }} · {{ dateLabel(consent.at) }}
                    @if (consent.revokedAt) {
                      · revogado em {{ dateLabel(consent.revokedAt) }}
                    }
                  </div>
                </div>
                @if (!consent.revokedAt) {
                  <button type="button" (click)="revoke(consent)" [disabled]="busy()">
                    Revogar
                  </button>
                }
              </li>
            }
          </ul>
        }
        <button type="button" (click)="recordConsent()" [disabled]="busy()">
          Registrar consentimento para comunicações opcionais
        </button>
        <p class="small muted">
          As comunicações são opcionais e podem ser revogadas a qualquer momento sem prejuízo do
          serviço.
        </p>
      </section>

      <section class="card stack">
        <h2>Baixar meus dados</h2>
        <p class="small">
          Um arquivo JSON com perfil, família, lista, favoritos, histórico e consentimentos.
          Não inclui dados de outras pessoas.
        </p>
        <button class="primary" type="button" (click)="download()" [disabled]="busy()">
          Baixar meus dados
        </button>
      </section>

      <section class="card stack">
        <h2>Excluir minha conta</h2>
        <p class="small">
          Apaga sua conta, seu perfil, seus consentimentos e seu vínculo. Se você for o
          proprietário e houver outros membros, a propriedade é transferida. Se for o único
          membro, a família e todos os dados dela são apagados.
        </p>
        <div class="field">
          <label for="confirm-delete">Digite EXCLUIR para confirmar</label>
          <input id="confirm-delete" name="confirm" [(ngModel)]="confirmText" />
        </div>
        <button
          class="danger"
          type="button"
          (click)="deleteAccount()"
          [disabled]="busy() || confirmText() !== 'EXCLUIR'"
        >
          Excluir conta permanentemente
        </button>
      </section>
    } @else {
      <section class="card">
        <p class="muted">Iniciando a sessão. Recarregue a página se a mensagem continuar.</p>
      </section>
    }
  `,
})
export class PrivacyPage {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);

  protected readonly signedIn = computed(() => this.auth.user() !== null);
  protected readonly consents = signal<Consent[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly confirmText = signal('');
  protected readonly dateLabel = dateLabel;

  private static readonly LABELS: Record<string, string> = {
    TERMS_OF_USE: 'Termos de uso',
    PRIVACY_POLICY: 'Política de privacidade',
    OPTIONAL_COMMUNICATIONS: 'Comunicações opcionais',
  };

  constructor() {
    void this.auth.ready.then(() => {
      if (this.signedIn()) {
        void this.loadConsents();
      }
    });
  }

  protected consentLabel(type: string): string {
    return PrivacyPage.LABELS[type] ?? type;
  }

  protected async loadConsents(): Promise<void> {
    try {
      this.consents.set(await this.api.get<Consent[]>('/api/privacy/consents'));
    } catch (error) {
      if (error instanceof ApiError && error.status !== 401) {
        this.error.set(error.message);
      }
    }
  }

  protected async recordConsent(): Promise<void> {
    await this.run(async () => {
      await this.api.post('/api/privacy/consents', {
        type: 'OPTIONAL_COMMUNICATIONS',
        version: '1.0',
        accepted: true,
      });
      this.notice.set('Consentimento registrado.');
    });
  }

  protected async revoke(consent: Consent): Promise<void> {
    await this.run(async () => {
      await this.api.post(`/api/privacy/consents/${consent.id}/revoke`);
      this.notice.set('Consentimento revogado.');
    });
  }

  protected async download(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      const token = await this.auth.token();
      const response = await fetch(`${this.api.baseUrl}/api/privacy/export`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) {
        throw new Error('export_failed');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'meus-dados.json';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.notice.set('Download iniciado.');
    } catch {
      this.error.set('Não foi possível gerar o arquivo agora.');
    } finally {
      this.busy.set(false);
    }
  }

  protected async deleteAccount(): Promise<void> {
    if (
      !confirm(
        'Excluir a conta é permanente. Todos os seus dados serão apagados. Deseja continuar?',
      )
    ) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.delete('/api/privacy/account');
      this.session.clear();
      await this.auth.signOut();
      // Sessão anônima nova é criada automaticamente; a lista recomeça vazia.
      await this.router.navigate(['/lista']);
    } catch (error) {
      this.error.set(error instanceof ApiError ? error.message : 'Não foi possível excluir.');
    } finally {
      this.busy.set(false);
    }
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await action();
      await this.loadConsents();
    } catch (error) {
      this.error.set(error instanceof ApiError ? error.message : 'Não foi possível concluir.');
    } finally {
      this.busy.set(false);
    }
  }
}
