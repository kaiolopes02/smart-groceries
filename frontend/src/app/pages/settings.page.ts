import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiError } from '../core/api.service';
import { VISIBLE_THEMES, Theme } from '../core/models';
import { SessionService } from '../core/session.service';
import { ThemeService } from '../core/theme.service';

const THEME_LABEL: Record<Theme, string> = {
  AZUL: 'Azul',
  VERDE: 'Verde',
  VIOLETA: 'Violeta',
  VERMELHO: 'Vermelho',
  LARANJA: 'Laranja',
  AMARELO: 'Amarelo',
  ANIL: 'Anil',
  ROSA: 'Rosa',
  ESCURO: 'Escuro',
};

@Component({
  selector: 'app-settings',
  imports: [FormsModule, RouterLink],
  template: `
    <h1>Configurações</h1>

    @if (error()) {
      <p class="alert" role="alert">{{ error() }}</p>
    }
    @if (notice()) {
      <p class="alert info" role="status">{{ notice() }}</p>
    }

    <section class="section stack">
      <h2>Perfil</h2>
      <div class="field">
        <label for="display-name">Como você quer ser chamado</label>
        <input
          id="display-name"
          name="displayName"
          maxlength="80"
          [ngModel]="displayName()"
          (ngModelChange)="displayName.set($event)"
        />
        <p class="small muted">Não guardamos seu nome completo nem seu e-mail no banco de dados.</p>
      </div>
      <div class="row">
        <button class="primary" type="button" (click)="saveName()" [disabled]="busy()">
          Salvar nome
        </button>
      </div>
    </section>

    <section class="section">
      <h2>Tema</h2>
      <div class="chips" role="group" aria-label="Escolher tema">
        @for (theme of themes; track theme) {
          <button
            class="chip"
            type="button"
            [attr.aria-pressed]="currentTheme() === theme"
            (click)="choose(theme)"
          >
            {{ labels[theme] }}
          </button>
        }
      </div>
    </section>

    <section class="section stack">
      <h2>Sessão</h2>
      <p class="small">
        Você usa o app em uma sessão anônima neste navegador. Não pedimos e-mail nem senha.
      </p>
      <p class="small muted">
        Limpar os dados do navegador apaga a sessão e a lista. Baixe seus dados antes, na página de
        privacidade.
      </p>
    </section>

    <section class="section stack">
      <h2>Termos e privacidade</h2>
      <p class="small">
        Leia os termos de uso e a política de privacidade. Seus dados, consentimentos e opções de
        exclusão ficam na página de privacidade.
      </p>
      <div class="row">
        <a class="button" routerLink="/termos">Termos de uso</a>
        <a class="button" routerLink="/privacidade">Política de privacidade</a>
      </div>
    </section>
  `,
})
export class SettingsPage {
  private readonly session = inject(SessionService);
  private readonly theme = inject(ThemeService);

  protected readonly themes = VISIBLE_THEMES;
  protected readonly labels = THEME_LABEL;
  protected readonly displayName = signal(this.session.profile()?.displayName ?? '');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly currentTheme = this.theme.current;

  protected async saveName(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await this.session.setDisplayName(this.displayName().trim());
      this.notice.set('Nome salvo.');
    } catch (error) {
      this.error.set(error instanceof ApiError ? error.message : 'Não foi possível salvar.');
    } finally {
      this.busy.set(false);
    }
  }

  protected async choose(theme: Theme): Promise<void> {
    this.error.set('');
    try {
      await this.theme.choose(theme);
    } catch (error) {
      this.error.set(error instanceof ApiError ? error.message : 'Não foi possível salvar o tema.');
    }
  }
}
