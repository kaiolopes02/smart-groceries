import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { Profile, Theme } from './models';

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  readonly profile = signal<Profile | null>(null);
  readonly loading = signal(false);

  async load(): Promise<Profile | null> {
    if (!this.auth.user()) {
      this.profile.set(null);
      return null;
    }
    this.loading.set(true);
    try {
      const profile = await this.api.get<Profile>('/api/me');
      this.profile.set(profile);
      return profile;
    } catch {
      this.profile.set(null);
      return null;
    } finally {
      this.loading.set(false);
    }
  }

  async setTheme(theme: Theme): Promise<void> {
    const profile = await this.api.patch<Profile>('/api/me', { theme });
    this.profile.set(profile);
  }

  async setDisplayName(displayName: string): Promise<void> {
    const profile = await this.api.patch<Profile>('/api/me', { displayName });
    this.profile.set(profile);
  }

  clear(): void {
    this.profile.set(null);
  }
}
