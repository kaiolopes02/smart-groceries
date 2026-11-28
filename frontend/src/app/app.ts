import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth.service';
import { RealtimeService } from './core/realtime.service';
import { SessionService } from './core/session.service';
import { ThemeService } from './core/theme.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly auth = inject(AuthService);
  private readonly session = inject(SessionService);
  private readonly realtime = inject(RealtimeService);
  protected readonly theme = inject(ThemeService);
  protected readonly authError = this.auth.error;

  constructor() {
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
  protected readonly menuOpen = signal(false);

  protected readonly nav = [
    { path: '/lista', label: 'Lista' },
    { path: '/favoritos', label: 'Favoritos' },
    { path: '/historico', label: 'Histórico' },
    { path: '/familia', label: 'Família' },
    { path: '/configuracoes', label: 'Configurações' },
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

  protected toggleMenu(): void {
    this.menuOpen.update((v) => !v);
  }

  protected closeMenu(): void {
    this.menuOpen.set(false);
  }
}
