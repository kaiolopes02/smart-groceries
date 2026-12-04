import { Component, inject, signal } from '@angular/core';
import { ApiError } from '../core/api.service';
import { ConsentService } from '../core/consent.service';
import { LEGAL_CONTACT, LEGAL_CONTROLLER, PRIVACY_VERSION, TERMS_VERSION } from '../core/legal';
import { SessionService } from '../core/session.service';

/** Bloqueia o app até o titular aceitar os termos e a política vigentes. */
@Component({
  selector: 'app-legal-gate',
  template: `
    <section class="section legal-gate" aria-labelledby="legal-gate-title">
      @if (!consent.required()) {
        <p class="muted" role="status">Verificando seus consentimentos…</p>
      } @else {
        <p class="small muted">Antes de começar</p>
        <h1 id="legal-gate-title">Leia e aceite para usar o Smart Groceries</h1>
        <p>
          O app usa uma sessão anônima e guarda sua lista, favoritos, histórico e os registros de
          consentimento para operar o serviço. Não pedimos e-mail, senha nem nome completo.
        </p>
        <ul>
          <li>Os dados da família são compartilhados com os membros dela.</li>
          <li>Você pode baixar, corrigir e excluir seus dados na página de privacidade.</li>
          <li>Comunicações opcionais dependem de consentimento e podem ser revogadas.</li>
        </ul>
        <p>
          Leia os
          <a href="/termos" target="_blank" rel="noopener">Termos de uso (v{{ termsVersion }})</a>
          e a
          <a href="/privacidade" target="_blank" rel="noopener">
            Política de privacidade (v{{ privacyVersion }})
          </a>
          antes de continuar.
        </p>
        <p class="small muted">
          Controlador: {{ controller }} · Encarregado de dados: {{ controller }} ·
          <a href="mailto:{{ contact }}">{{ contact }}</a>
        </p>
        <label class="check-consent">
          <input type="checkbox" [checked]="agreed()" (change)="toggle($event)" />
          <span>Li e aceito os Termos de uso e a Política de privacidade.</span>
        </label>
        @if (error()) {
          <p class="alert" role="alert">{{ error() }}</p>
        }
        <div class="row">
          <button class="primary" type="button" [disabled]="!agreed() || busy()" (click)="accept()">
            {{ busy() ? 'Registrando…' : 'Aceitar e continuar' }}
          </button>
        </div>
      }
    </section>
  `,
  styles: `
    .legal-gate {
      /* E-mail e links longos não podem estourar a largura no celular. */
      overflow-wrap: anywhere;
    }

    .legal-gate .check-consent {
      display: flex;
      align-items: flex-start;
      gap: 0.6rem;
      width: 100%;
      min-height: 44px;
      margin: 1rem 0;
      /* O label global é mono em caixa alta; aqui o texto precisa ser legível. */
      font-family: var(--font-body);
      font-size: 0.9375rem;
      font-weight: 400;
      letter-spacing: 0;
      text-transform: none;
      color: var(--ink);
      line-height: 1.45;
      cursor: pointer;
    }

    .legal-gate .check-consent input[type='checkbox'] {
      width: 24px;
      height: 24px;
      min-height: 24px;
      margin: 0.1rem 0 0;
      flex: none;
    }

    .legal-gate .alert {
      margin: 0 0 0.75rem;
    }
  `,
})
export class LegalGateComponent {
  protected readonly consent = inject(ConsentService);
  private readonly session = inject(SessionService);

  protected readonly termsVersion = TERMS_VERSION;
  protected readonly privacyVersion = PRIVACY_VERSION;
  protected readonly controller = LEGAL_CONTROLLER;
  protected readonly contact = LEGAL_CONTACT;

  protected readonly agreed = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected toggle(event: Event): void {
    this.agreed.set((event.target as HTMLInputElement).checked);
  }

  protected async accept(): Promise<void> {
    if (!this.agreed() || this.busy() || !this.consent.required()) {
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.consent.accept();
      const profile = await this.session.load();
      if (!profile) {
        // Sem perfil o app abriria vazio; mantém o gate com uma saída clara.
        this.error.set(
          'Aceite registrado, mas não foi possível carregar sua lista. Tente de novo.',
        );
        return;
      }
      this.consent.markReady();
    } catch (error) {
      this.error.set(
        error instanceof ApiError
          ? error.message
          : 'Não foi possível registrar o aceite. Tente novamente.',
      );
    } finally {
      this.busy.set(false);
    }
  }
}
