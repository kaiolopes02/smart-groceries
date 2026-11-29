import { Component, computed, effect, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ApiService } from './core/api.service';
import { AuthService } from './core/auth.service';
import { BootScreenService } from './core/boot-screen.service';
import { RealtimeService } from './core/realtime.service';
import { SessionService } from './core/session.service';
import { ThemeService } from './core/theme.service';
import { IconComponent, IconName } from './shared/icon';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly auth = inject(AuthService);
  private readonly session = inject(SessionService);
  private readonly realtime = inject(RealtimeService);
  protected readonly theme = inject(ThemeService);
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
    effect(() => {
      // Só abre o SSE quando há usuário e família; fecha ao sair.
      if (this.signedIn() && this.hasHousehold()) {
        this.realtime.start();
      } else {
        this.realtime.stop();
      }
    });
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
        return 'Offline';
    }
  });
}
