import { Injectable, inject, signal } from '@angular/core';
import {
  User,
  connectAuthEmulator,
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  signInWithCustomToken,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { environment } from '../../environments/environment';
import { ApiError } from './api-error';
import { DeviceService } from './device.service';
import { OfflineService } from './offline.service';

/** Erros em que o Firebase diz que o usuário não existe mais, não que a rede falhou. */
const SESSION_CODES = new Set([
  'auth/user-token-expired',
  'auth/invalid-user-token',
  'auth/user-not-found',
  'auth/user-disabled',
  'auth/user-token-revoked',
]);

const BOOT_TIMEOUT_MS = 12_000;

function timeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

/** Sessão anônima: o usuário entra no site e já pode usar. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly auth = getAuth();
  private readonly devices = inject(DeviceService);
  private readonly offline = inject(OfflineService);
  readonly user = signal<User | null>(null);
  readonly error = signal('');
  /** Falhou ao recuperar a família antiga; a tela mostra como resolver. */
  readonly recoveryError = signal('');
  /** Só permite "começar de novo" quando a recuperação não é apenas transitória. */
  readonly recoveryPermanent = signal(false);
  readonly ready: Promise<void>;

  private tokenPromise: Promise<string | null> | null = null;
  private recoveryPromise: Promise<void> | null = null;
  private recovered = false;
  /** Recuperou pelo cookie HttpOnly: não precisa registrar uma chave nova. */
  private recoveredByDevice = false;

  constructor() {
    if (environment.useEmulators) {
      connectAuthEmulator(this.auth, `http://${location.hostname}:9099`, { disableWarnings: true });
    }
    this.ready = this.boot();
    onAuthStateChanged(this.auth, (user) => {
      if (user) {
        this.user.set(user);
      }
    });
  }

  /** Nunca troca o uid por falha de rede: devolve erro para o chamador decidir. */
  async token(forceRefresh = false): Promise<string | null> {
    await this.ready;
    const user = this.user();
    if (!user) {
      throw new ApiError(401, 'session_invalid', 'Sessão não iniciada. Recarregue a página.');
    }
    if (!forceRefresh && this.tokenPromise) {
      return this.tokenPromise;
    }
    const promise = this.readToken(user, forceRefresh).finally(() => {
      if (this.tokenPromise === promise) {
        this.tokenPromise = null;
      }
    });
    if (!forceRefresh) {
      this.tokenPromise = promise;
    }
    return promise;
  }

  /** Descarta a sessão local e recria. Chamado apenas pelo botão explícito. */
  async reset(): Promise<void> {
    // Com token órfão o signOut pode ficar pendurado na rede; 2 s é o teto.
    await Promise.race([
      firebaseSignOut(this.auth).catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
    await this.clearPersistedUser();
    location.reload();
  }

  /** Sai da sessão atual e cria uma anônima nova. */
  async signOut(): Promise<void> {
    this.recovered = false;
    this.recoveredByDevice = false;
    await firebaseSignOut(this.auth);
    this.user.set(null);
    try {
      const credential = await signInAnonymously(this.auth);
      this.user.set(credential.user);
    } catch {
      this.error.set('Não foi possível iniciar uma sessão nova.');
    }
  }

  /** Exclusão de conta: o vínculo deste aparelho não deve ressuscitar o uid apagado. */
  async forgetDevice(): Promise<void> {
    await this.devices.clear();
    await this.offline.clearAll().catch(() => undefined);
  }

  /** Depois de excluir (ou terminar uma exclusão interrompida), recomeça anônimo. */
  async completeDeletion(): Promise<void> {
    await this.forgetDevice();
    this.recovered = false;
    this.recoveredByDevice = false;
    await this.signOut();
  }

  /** Falha de recuperação: o usuário escolhe começar uma família nova de propósito. */
  async startFresh(): Promise<void> {
    const forgotten = await this.devices.forget();
    if (!forgotten) {
      this.recoveryError.set(
        'Sem conexão para desvincular este aparelho. Tente de novo quando a rede voltar.',
      );
      return;
    }
    await this.devices.clear();
    await this.offline.clearAll().catch(() => undefined);
    this.recoveryError.set('');
    this.recoveryPermanent.set(false);
    this.recovered = true;
    this.recoveredByDevice = false;
    await this.reset();
  }

  /**
   * Recupera o uid antigo quando o Firebase perdeu a sessão local.
   * Chamado no boot e antes de qualquer leitura de perfil.
   */
  async ensureRecovered(): Promise<void> {
    await this.ready;
    const user = this.user();
    if (!user || this.recovered) {
      return;
    }
    if (this.recoveryPromise) {
      return this.recoveryPromise;
    }
    this.recoveryPermanent.set(false);
    this.recoveryPromise = this.recoverIfNeeded(user).finally(() => {
      this.recoveryPromise = null;
    });
    return this.recoveryPromise;
  }

  /** Vincula a chave do aparelho ao uid atual; roda depois do aceite legal. */
  async ensureDeviceRegistered(): Promise<void> {
    const user = this.user();
    if (!user || this.recoveryError() || this.recoveredByDevice) {
      return;
    }
    const key = await this.devices.storedKey();
    // Sem chave e com a mesma sessão de antes: o vínculo já existe, nada a refazer.
    if (!key && this.devices.lastUid() === user.uid) {
      return;
    }
    try {
      const token = await this.token();
      if (!token) {
        return;
      }
      const ok = await this.devices.register(token);
      if (ok) {
        this.devices.setLastUid(user.uid);
        this.recovered = true;
        this.recoveryError.set('');
        this.recoveryPermanent.set(false);
        // Só apaga a chave local depois de o cookie devolver um token.
        await this.devices.migrateToCookie();
      }
    } catch {
      // Sem rede: a chave fica guardada e o vínculo é tentado no próximo boot.
    }
  }

  private async boot(): Promise<void> {
    try {
      await timeout(this.initialState(), BOOT_TIMEOUT_MS);
      let user = this.auth.currentUser;
      if (!user) {
        user = (await signInAnonymously(this.auth)).user;
      }
      this.user.set(user);
      await this.recoverIfNeeded(user);
      this.error.set('');
    } catch {
      this.error.set('Não foi possível iniciar a sessão. Verifique a conexão e recarregue.');
    }
  }

  /** Espera o Firebase restaurar (ou não) a sessão persistida. */
  private initialState(): Promise<void> {
    return new Promise((resolve) => {
      const unsubscribe = onAuthStateChanged(
        this.auth,
        () => {
          unsubscribe();
          resolve();
        },
        () => {
          unsubscribe();
          resolve();
        },
      );
    });
  }

  private async recoverIfNeeded(user: User): Promise<void> {
    const key = await this.devices.storedKey();
    const lastUid = this.devices.lastUid();

    // Mesma sessão de antes: o Firebase não perdeu o uid, não há o que recuperar.
    if (lastUid === user.uid) {
      this.recovered = true;
      return;
    }

    if (!key) {
      // Sem chave local, o cookie HttpOnly pode guardar a família (dados locais limpos).
      const byCookie = await this.devices.recoverByCookie();
      if ('token' in byCookie) {
        await this.useRecoveredToken(byCookie.token, true);
        return;
      }
      if (!lastUid) {
        // Nada conhecido para recuperar: primeira visita ou cookie também limpo.
        this.recovered = true;
        return;
      }
      if (byCookie.error === 'unavailable') {
        this.recoveryError.set(
          'Sem conexão para restaurar sua família. Vamos tentar de novo assim que a rede voltar.',
        );
        return;
      }
      this.recoveryPermanent.set(true);
      this.recoveryError.set(
        'A chave deste aparelho foi apagada. Peça um convite a um membro da família.',
      );
      return;
    }

    const result = await this.devices.recover();
    if ('token' in result) {
      await this.useRecoveredToken(result.token, false);
      return;
    }
    // A chave existe mas o vínculo no servidor não: primeira subida antes do registro.
    if (!lastUid && result.error === 'not_found') {
      return;
    }
    this.recoveryPermanent.set(result.error !== 'unavailable');
    this.recoveryError.set(
      result.error === 'gone'
        ? 'A sessão deste aparelho não existe mais. Peça um convite a um membro da família.'
        : result.error === 'unavailable'
          ? 'Sem conexão para restaurar sua família. Vamos tentar de novo assim que a rede voltar.'
          : 'Não foi possível restaurar sua família neste aparelho. Peça um convite a um membro.',
    );
  }

  private async useRecoveredToken(token: string, byCookie: boolean): Promise<void> {
    try {
      const credential = await signInWithCustomToken(this.auth, token);
      this.user.set(credential.user);
      this.devices.setLastUid(credential.user.uid);
      this.recovered = true;
      this.recoveredByDevice = byCookie;
      this.recoveryError.set('');
      this.recoveryPermanent.set(false);
    } catch {
      this.recoveryError.set(
        'Não foi possível restaurar sua família agora. Tente de novo em instantes.',
      );
    }
  }

  private async readToken(user: User, forceRefresh: boolean): Promise<string> {
    try {
      return await user.getIdToken(forceRefresh);
    } catch (error) {
      const code = String((error as { code?: string })?.code ?? '');
      if (SESSION_CODES.has(code)) {
        try {
          // Uma última tentativa forçada antes de declarar a sessão perdida.
          return await user.getIdToken(true);
        } catch {
          this.error.set('Sua sessão expirou. Use "Recomeçar sessão" para continuar.');
          throw new ApiError(
            401,
            'session_invalid',
            'Sua sessão expirou. Use "Recomeçar sessão" para continuar.',
          );
        }
      }
      if (!forceRefresh) {
        try {
          return await user.getIdToken(true);
        } catch {
          throw new ApiError(0, 'network_error', 'Sem conexão com o servidor.');
        }
      }
      throw new ApiError(0, 'network_error', 'Sem conexão com o servidor.');
    }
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
