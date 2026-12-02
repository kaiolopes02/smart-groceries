import { Injectable, signal } from '@angular/core';
import {
  User,
  connectAuthEmulator,
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { environment } from '../../environments/environment';
import { readSession, writeSession } from './storage';

/** Sessão anônima: o usuário entra no site e já pode usar. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly auth = getAuth();
  readonly user = signal<User | null>(null);
  readonly error = signal('');
  readonly ready: Promise<void>;
  private recovering = false;

  constructor() {
    if (environment.useEmulators) {
      connectAuthEmulator(this.auth, `http://${location.hostname}:9099`, { disableWarnings: true });
    }
    this.ready = new Promise<void>((resolve) => {
      onAuthStateChanged(this.auth, (user) => {
        if (user) {
          this.user.set(user);
          resolve();
          return;
        }
        // Durante a recuperação o signIn é feito por restart(); evita duplicar.
        if (!this.recovering) {
          void this.signIn().then(resolve);
        }
      });
    });
  }

  async token(): Promise<string | null> {
    const user = this.user();
    if (!user) {
      return null;
    }
    try {
      return await user.getIdToken();
    } catch {
      // Sessão órfã (ex.: emulador reiniciado sem a conta). Recomeça anônima uma vez.
      await this.restart();
      return (await this.user()?.getIdToken()) ?? null;
    }
  }

  /** Descarta a sessão local e recria. Chamado pelo banner e pelo 401. */
  async reset(): Promise<void> {
    // Com token órfão o signOut pode ficar pendurado na rede; 2 s é o teto.
    await Promise.race([
      firebaseSignOut(this.auth).catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
    await this.clearPersistedUser();
    location.reload();
  }

  /** Recomeça a sessão no máximo uma vez a cada 15 s, para não entrar em laço. */
  recoverOnce(): void {
    const key = 'smart-groceries-recover';
    const last = Number(readSession(key) ?? 0);
    if (Date.now() - last < 15_000) {
      return;
    }
    writeSession(key, String(Date.now()));
    void this.reset();
  }

  /** Sai da sessão atual; o listener cria uma anônima nova em seguida. */
  async signOut(): Promise<void> {
    await this.dropUser();
  }

  private async signIn(): Promise<void> {
    try {
      const credential = await signInAnonymously(this.auth);
      this.user.set(credential.user);
      this.error.set('');
    } catch {
      this.error.set('Não foi possível iniciar a sessão. Verifique a conexão e recarregue.');
    }
  }

  private async restart(): Promise<void> {
    if (this.recovering) {
      return;
    }
    this.recovering = true;
    try {
      await this.dropUser();
      await this.signIn();
    } catch {
      this.error.set('Sessão expirada. Use "Recomeçar sessão" para continuar.');
    } finally {
      this.recovering = false;
    }
  }

  private async dropUser(): Promise<void> {
    await firebaseSignOut(this.auth);
    this.user.set(null);
  }

  /**
   * Remove o usuário persistido do IndexedDB do SDK.
   * shortcut: usa o schema interno do Firebase JS (DB e store abaixo); revisar ao subir de major.
   */
  private async clearPersistedUser(): Promise<void> {
    await new Promise<void>((resolve) => {
      const open = indexedDB.open('firebaseLocalStorageDb');
      const done = () => resolve();
      open.onerror = done;
      open.onsuccess = () => {
        const db = open.result;
        try {
          const tx = db.transaction('firebaseLocalStorage', 'readwrite');
          tx.objectStore('firebaseLocalStorage').clear();
          tx.oncomplete = () => {
            db.close();
            done();
          };
          tx.onerror = () => {
            db.close();
            done();
          };
        } catch {
          db.close();
          done();
        }
      };
    });
  }
}
