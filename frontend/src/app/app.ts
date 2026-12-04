import { Component, computed, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ApiService } from './core/api.service';
import { AuthService } from './core/auth.service';
import { BootScreenService } from './core/boot-screen.service';
import { ConsentService } from './core/consent.service';
import { RealtimeService } from './core/realtime.service';
import { SessionService } from './core/session.service';
import { SyncService } from './core/sync.service';
import { ThemeService } from './core/theme.service';
import { ConfirmDialogComponent } from './shared/confirm-dialog';
import { IconComponent, IconName } from './shared/icon';
import { LegalGateComponent } from './shared/legal-gate';
import { ToastComponent } from './shared/toast';

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    IconComponent,
    ToastComponent,
    ConfirmDialogComponent,
    LegalGateComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly auth = inject(AuthService);
  private readonly session = inject(SessionService);
  private readonly realtime = inject(RealtimeService);
  private readonly sync = inject(SyncService);
  private readonly consent = inject(ConsentService);
  private readonly router = inject(Router);
  protected readonly theme = inject(ThemeService);
  private lastFocusUrl = '';
  protected readonly authError = this.auth.error;
  protected readonly sessionError = this.session.error;
  protected readonly waking = inject(ApiService).waking;
  protected readonly legalRoute = signal(this.isLegalUrl(this.router.url));

  /** Combina as duas fontes: erro de login e erro ao carregar o perfil. */
  protected readonly fatalError = computed(() => this.authError() || this.sessionError());

  protected resetSession(): void {
    void this.auth.reset();
  }

  constructor() {
    inject(BootScreenService).start();
    effect(() => {
      if (this.signedIn()) {
        void this.consent.check();
      }
    });
    effect(() => {
      // A fila offline só roda depois do aceite e com sessão ativa.
      if (this.signedIn() && this.consent.ready()) {
        this.sync.start();
      }
    });
    effect(() => {
      // Só abre o SSE quando há usuário e família; fecha ao sair.
      if (this.signedIn() && this.hasHousehold()) {
        this.realtime.start();
      } else {
        this.realtime.stop();
      }
    });
    // SPA não move o foco sozinha: leitor de tela continua no link anterior.
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => {
        this.legalRoute.set(this.isLegalUrl(this.router.url));
        this.focusContent();
      });
  }

  private isLegalUrl(url: string): boolean {
    return url.startsWith('/termos') || url.startsWith('/privacidade');
  }

  private focusContent(): void {
    const url = this.router.url;
    if (url === this.lastFocusUrl) {
      return;
    }
    this.lastFocusUrl = url;
    const attempt = (retries: number): void => {
      const heading = document.querySelector<HTMLElement>('main h1');
      if (!heading && retries > 0) {
        setTimeout(() => attempt(retries - 1), 50);
        return;
      }
      const target = heading ?? document.querySelector<HTMLElement>('main');
      if (!target) {
        return;
      }
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    };
    setTimeout(() => attempt(2), 0);
  }

  protected readonly signedIn = computed(() => this.auth.user() !== null);
  protected readonly hasHousehold = computed(() => this.session.profile()?.household != null);
  /** Bloqueia o app até o aceite, exceto nas próprias páginas legais. */
  protected readonly gateVisible = computed(
    () => this.signedIn() && !this.consent.ready() && !this.legalRoute(),
  );
  protected readonly realtimeStatus = this.realtime.status;

  protected readonly nav: { path: string; label: string; short: string; icon: IconName }[] = [
    { path: '/lista', label: 'Lista', short: 'Lista', icon: 'list' },
    { path: '/favoritos', label: 'Favoritos', short: 'Favoritos', icon: 'star' },
    { path: '/historico', label: 'Histórico', short: 'Histórico', icon: 'clock' },
    { path: '/familia', label: 'Família', short: 'Família', icon: 'users' },
    { path: '/configuracoes', label: 'Configurações', short: 'Ajustes', icon: 'settings' },
  ];

  protected readonly statusLabel = computed(() => {
    switch (this.realtimeStatus()) {
      case 'live':
        return 'Ao vivo';
      case 'reconnecting':
        return 'Reconectando…';
      case 'connecting':
        return 'Conectando…';
      default:
        return 'Sem tempo real';
    }
  });
}
