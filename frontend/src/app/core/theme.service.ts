import { Injectable, effect, inject, signal } from '@angular/core';
import { SessionService } from './session.service';
import { Theme, VISIBLE_THEMES } from './models';

const KEY = 'smart-groceries-theme';

/** Perfis antigos podem ter um tema que a interface não oferece mais. */
export function normalizeTheme(theme: Theme | null | undefined): Theme {
  return theme && VISIBLE_THEMES.includes(theme) ? theme : 'VERDE';
}

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly session = inject(SessionService);
  readonly current = signal<Theme>(normalizeTheme(localStorage.getItem(KEY) as Theme | null));

  constructor() {
    effect(() => {
      const theme = this.session.profile()?.theme;
      if (theme) {
        this.apply(theme);
      } else {
        this.apply(this.current());
      }
    });
  }

  apply(theme: Theme): void {
    const visible = normalizeTheme(theme);
    this.current.set(visible);
    localStorage.setItem(KEY, visible);
    document.documentElement.dataset['theme'] = visible;
  }

  async choose(theme: Theme): Promise<void> {
    this.apply(theme);
    await this.session.setTheme(theme);
  }
}
