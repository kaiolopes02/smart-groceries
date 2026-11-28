import { Injectable, signal } from '@angular/core';
import {
  User,
  connectAuthEmulator,
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  signOut,
} from 'firebase/auth';
import { environment } from '../../environments/environment';

/** Sessão anônima: o usuário entra no site e já pode usar. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly auth = getAuth();
  readonly user = signal<User | null>(null);
  readonly error = signal('');
  readonly ready: Promise<void>;

  constructor() {
    if (environment.useEmulators) {
      connectAuthEmulator(this.auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    }
    this.ready = new Promise<void>((resolve) => {
      onAuthStateChanged(this.auth, (user) => {
        if (user) {
          this.user.set(user);
          resolve();
          return;
        }
        signInAnonymously(this.auth).catch(() => {
          this.error.set('Não foi possível iniciar a sessão. Verifique a conexão e recarregue.');
          resolve();
        });
      });
    });
  }

  async token(): Promise<string | null> {
    return this.user()?.getIdToken() ?? null;
  }

  signOut(): Promise<void> {
    return signOut(this.auth);
  }
}
