import { Injectable, effect, inject, signal } from '@angular/core';
import { SessionService } from './session.service';
import { Theme } from './models';

const KEY = 'smart-groceries-theme';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly session = inject(SessionService);
  readonly current = signal<Theme>((localStorage.getItem(KEY) as Theme) ?? 'VERDE');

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
    this.current.set(theme);
    localStorage.setItem(KEY, theme);
    document.documentElement.dataset['theme'] = theme;
  }

  async choose(theme: Theme): Promise<void> {
    this.apply(theme);
    await this.session.setTheme(theme);
  }
}
