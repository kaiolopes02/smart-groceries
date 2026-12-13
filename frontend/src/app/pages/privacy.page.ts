import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiError, ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { ConfirmService } from '../core/confirm.service';
import { dateLabel } from '../core/format';
import {
  COMMUNICATIONS_VERSION,
  LEGAL_CONTACT,
  LEGAL_CONTROLLER,
  LEGAL_UPDATED_AT,
  PRIVACY_VERSION,
} from '../core/legal';
import { Consent } from '../core/models';
import { NoticeService } from '../core/notice.service';
import { SessionService } from '../core/session.service';

@Component({
  selector: 'app-privacy',
  imports: [FormsModule],
  template: `
    <h1>Privacidade e seus dados</h1>

    <section class="section legal">
      <h2>Política de privacidade</h2>
      <p class="small muted">
        Versão {{ privacyVersion }} · vigente desde {{ updatedAt }}.
      </p>

      <h2>Quem trata seus dados</h2>
      <p>
        Controlador: <strong>{{ controller }}</strong>. Encarregado de dados: {{ controller }}.
        Contato para privacidade e pedidos LGPD:
        <a href="mailto:{{ contact }}">{{ contact }}</a>. Respondemos em até 15 dias.
      </p>

      <h2>O que guardamos</h2>
      <ul>
        <li>Identificador da sessão (uid) e, se você informar, um apelido.</li>
        <li>Sua família, os membros, a lista de compras, os favoritos e o histórico.</li>
        <li>Registros de consentimento, com data e versão do texto aceito.</li>
        <li>Registros de auditoria pseudonimizados, sem e-mail e sem nome.</li>
      </ul>
      <p>
        A sessão é anônima. Não guardamos e-mail, senha nem nome completo. O Firebase Authentication
        mantém apenas o identificador da sessão no navegador.
      </p>

      <h2>Para que usamos e base legal</h2>
      <ul>
        <li>
          <strong>Execução do contrato (art. 7º, V):</strong> sessão, família, lista, favoritos,
          histórico e convites, porque sem esses dados o serviço não funciona.
        </li>
        <li>
          <strong>Obrigação legal (art. 7º, II):</strong> registros de consentimento, para provar o
          aceite e a revogação.
        </li>
        <li>
          <strong>Legítimo interesse (art. 7º, IX):</strong> auditoria de segurança pseudonimizada.
          O teste de balanceamento está documentado no repositório.
        </li>
        <li>
          <strong>Consentimento (art. 7º, I):</strong> comunicações opcionais. Você pode revogar a
          qualquer momento sem perder o serviço.
        </li>
      </ul>

      <h2>Compartilhamento</h2>
      <p>
        Os dados da família são compartilhados com os membros dela. O Firestore fica em
        <strong>southamerica-east1 (São Paulo)</strong>. Google (Firestore e Authentication) e
        Render (hospedagem) atuam como operadores. Não vendemos dados e não há publicidade.
      </p>

      <h2>Transferência internacional</h2>
      <p>
        A hospedagem pode estar fora do Brasil e o Firebase Authentication é global. A transferência
        é necessária para executar o contrato (art. 33, II) e segue as cláusulas contratuais dos
        provedores. Os documentos de aplicação ficam na região de São Paulo.
      </p>

      <h2>Retenção</h2>
      <p>
        Perfil, família, lista e favoritos ficam enquanto a conta existir. Compras ficam por 12
        meses. Auditoria pseudonimizada fica por 12 meses. Convites expiram em 24 horas ou após 5
        usos. Consentimentos ficam enquanto a conta existir; a exclusão da conta remove os registros.
      </p>

      <h2>Seus direitos</h2>
      <p>Você pode pedir, a qualquer momento:</p>
      <ul>
        <li>confirmação de que tratamos seus dados e acesso a eles;</li>
        <li>correção de dados incompletos ou desatualizados;</li>
        <li>anonimização, bloqueio ou eliminação de dados desnecessários ou excessivos;</li>
        <li>portabilidade em formato legível por máquina;</li>
        <li>eliminação dos dados tratados com consentimento;</li>
        <li>informação sobre compartilhamento e sobre a possibilidade de não consentir;</li>
        <li>revogação do consentimento, sem prejuízo do serviço.</li>
      </ul>
      <p>
        Acesso, correção, portabilidade e eliminação estão nesta página. Para os demais pedidos, use
        o contato acima. Você também pode reclamar à ANPD.
      </p>

      <h2>Segurança e incidentes</h2>
      <p>
        Usamos HTTPS, sessão sem cookies de autenticação, autorização no servidor, regras de banco
        que negam acesso do cliente, limite de requisições e auditoria pseudonimizada. Em incidente
        relevante, comunicamos a ANPD e os titulares afetados conforme o art. 48 da LGPD.
      </p>

      <h2>Cookies e armazenamento local</h2>
      <p>
        No navegador, guardamos a sessão do Firebase e o retrato da lista em IndexedDB, e o tema e a
        ordenação em localStorage. Esses recursos são necessários para autenticação, preferência e
        uso offline. Não usamos anúncios, rastreamento nem cookies de terceiros.
      </p>

      <h2>Menores e decisões automatizadas</h2>
      <p>
        O serviço não é dirigido a menores de 18 anos. Não há perfilamento, decisão automatizada
        com efeitos jurídicos nem tratamento de dados sensíveis.
      </p>

      <h2>Alterações</h2>
      <p>
        Mudanças materiais geram nova versão e novo aceite no próximo acesso. A versão vigente fica
        publicada nesta página.
      </p>
    </section>

    @if (signedIn()) {
      <section class="section stack">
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
                @if (!consent.revokedAt && consent.type === 'OPTIONAL_COMMUNICATIONS') {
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

      <section class="section stack">
        <h2>Baixar meus dados</h2>
        <p class="small">
          Um arquivo JSON com perfil, família, lista, favoritos, histórico e consentimentos. Não
          inclui dados de outras pessoas.
        </p>
        <button class="primary" type="button" (click)="download()" [disabled]="busy()">
          Baixar meus dados
        </button>
      </section>

      <section class="section stack">
        <h2>Excluir minha conta</h2>
        <p class="small">
          Apaga sua conta, seu perfil, seus consentimentos e seu vínculo. Se você for o proprietário
          e houver outros membros, a propriedade é transferida. Se for o único membro, a família e
          todos os dados dela são apagados.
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
      <section class="section">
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
  private readonly notices = inject(NoticeService);
  private readonly confirms = inject(ConfirmService);

  protected readonly signedIn = computed(() => this.auth.user() !== null);
  protected readonly consents = signal<Consent[]>([]);
  protected readonly busy = signal(false);
  protected readonly confirmText = signal('');
  protected readonly dateLabel = dateLabel;
  protected readonly privacyVersion = PRIVACY_VERSION;
  protected readonly updatedAt = LEGAL_UPDATED_AT;
  protected readonly controller = LEGAL_CONTROLLER;
  protected readonly contact = LEGAL_CONTACT;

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
        this.notices.error(error.message);
      }
    }
  }

  protected async recordConsent(): Promise<void> {
    await this.run(async () => {
      await this.api.post('/api/privacy/consents', {
        type: 'OPTIONAL_COMMUNICATIONS',
        version: COMMUNICATIONS_VERSION,
        accepted: true,
      });
      this.notices.info('Consentimento registrado.');
    });
  }

  protected async revoke(consent: Consent): Promise<void> {
    await this.run(async () => {
      await this.api.post(`/api/privacy/consents/${consent.id}/revoke`);
      this.notices.info('Consentimento revogado.');
    });
  }

  protected async download(): Promise<void> {
    this.busy.set(true);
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
      this.notices.info('Download iniciado.');
    } catch {
      this.notices.error('Não foi possível gerar o arquivo agora.');
    } finally {
      this.busy.set(false);
    }
  }

  protected async deleteAccount(): Promise<void> {
    const confirmed = await this.confirms.ask({
      title: 'Excluir a conta?',
      body: 'A ação é permanente. Todos os seus dados serão apagados.',
      confirmLabel: 'Excluir conta',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.busy.set(true);
    try {
      await this.api.delete('/api/privacy/account');
      this.session.clear();
      await this.auth.forgetDevice();
      await this.auth.signOut();
      // Sessão anônima nova é criada automaticamente; a lista recomeça vazia.
      await this.router.navigate(['/lista']);
    } catch (error) {
      this.notices.error(error instanceof ApiError ? error.message : 'Não foi possível excluir.');
    } finally {
      this.busy.set(false);
    }
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await action();
      await this.loadConsents();
    } catch (error) {
      this.notices.error(error instanceof ApiError ? error.message : 'Não foi possível concluir.');
    } finally {
      this.busy.set(false);
    }
  }
}
