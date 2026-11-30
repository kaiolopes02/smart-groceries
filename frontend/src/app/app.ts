import { Component, computed, effect, inject } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ApiService } from './core/api.service';
import { AuthService } from './core/auth.service';
import { BootScreenService } from './core/boot-screen.service';
import { RealtimeService } from './core/realtime.service';
import { SessionService } from './core/session.service';
import { SyncService } from './core/sync.service';
import { ThemeService } from './core/theme.service';
import { ConfirmDialogComponent } from './shared/confirm-dialog';
import { IconComponent, IconName } from './shared/icon';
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
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly auth = inject(AuthService);
  private readonly session = inject(SessionService);
  private readonly realtime = inject(RealtimeService);
  private readonly router = inject(Router);
  protected readonly theme = inject(ThemeService);
  private lastFocusUrl = '';
  protected readonly authError = this.auth.error;
  protected readonly sessionError = this.session.error;
  protected readonly waking = inject(ApiService).waking;

  /** Combina as duas fontes: erro de login e erro ao carregar o perfil. */
  protected readonly fatalError = computed(() => this.authError() || this.sessionError());

  protected resetSession(): void {
    void this.auth.reset();
  }

  constructor() {
    inject(BootScreenService).start();
    inject(SyncService).start();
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
      .subscribe(() => this.focusContent());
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
