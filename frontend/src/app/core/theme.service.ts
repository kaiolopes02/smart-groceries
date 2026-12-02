import { Injectable, effect, inject, signal } from '@angular/core';
import { SessionService } from './session.service';
import { readLocal, writeLocal } from './storage';
import { Theme } from './models';

const KEY = 'smart-groceries-theme';

/** Perfis antigos podem ter um tema que a interface não oferece mais. */
export function normalizeTheme(theme: string | null | undefined): Theme {
  return theme === 'ESCURO' ? 'ESCURO' : 'CLARO';
}

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly session = inject(SessionService);
  readonly current = signal<Theme>(normalizeTheme(readLocal(KEY) as Theme | null));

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
    writeLocal(KEY, visible);
    document.documentElement.dataset['theme'] = visible;
    // A barra do navegador acompanha o fundo do tema escolhido.
    const background = getComputedStyle(document.documentElement)
      .getPropertyValue('--paper')
      .trim();
    if (background) {
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
    }
  }

  async choose(theme: Theme): Promise<void> {
    this.apply(theme);
    await this.session.setTheme(theme);
  }
}
