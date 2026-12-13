import { Injectable, inject } from '@angular/core';
import { environment } from '../../environments/environment';
import { OfflineService } from './offline.service';
import { readLocal, writeLocal } from './storage';

const KEY_LOCAL = 'sg.deviceKey';
const KEY_META = 'deviceKey';
const LAST_UID = 'sg.lastUid';
const COOKIE_OK = 'sg.cookieOk';
const TIMEOUT_MS = 75_000;

export type RecoveryResult =
  { token: string } | { error: 'not_found' | 'gone' | 'unavailable' | 'invalid' };

/**
 * Prova de posse da sessão anônima neste navegador. O servidor guarda só o hash.
 * O cookie HttpOnly é a prova principal; a chave local é fallback e some após
 * a primeira recuperação por cookie bem-sucedida.
 */
@Injectable({ providedIn: 'root' })
export class DeviceService {
  private readonly store = inject(OfflineService);
  private cached: string | null | undefined;

  async storedKey(): Promise<string | null> {
    if (this.cached !== undefined) {
      return this.cached;
    }
    let key = readLocal(KEY_LOCAL);
    if (!key) {
      key = await this.store.loadMeta<string>(KEY_META).catch(() => null);
      if (key) {
        writeLocal(KEY_LOCAL, key);
      }
    }
    this.cached = key;
    return key;
  }

  async ensureKey(): Promise<string> {
    const existing = await this.storedKey();
    if (existing) {
      return existing;
    }
    const key = randomKey();
    this.cached = key;
    writeLocal(KEY_LOCAL, key);
    await this.store.saveMeta(KEY_META, key).catch(() => undefined);
    return key;
  }

  lastUid(): string | null {
    return readLocal(LAST_UID);
  }

  setLastUid(uid: string): void {
    writeLocal(LAST_UID, uid);
  }

  /** Exclusão de conta: apaga a prova local para não tentar recuperar um uid apagado. */
  async clear(): Promise<void> {
    this.cached = null;
    try {
      localStorage.removeItem(KEY_LOCAL);
      localStorage.removeItem(LAST_UID);
      localStorage.removeItem(COOKIE_OK);
    } catch {
      // Storage bloqueado: a chave em memória já foi descartada.
    }
    await this.store.saveMeta(KEY_META, null).catch(() => undefined);
  }

  /** Troca a chave local, ou o cookie, pelo token da sessão antiga. */
  async recover(): Promise<RecoveryResult> {
    return this.postRecover(await this.storedKey());
  }

  /** Recupera usando só o cookie HttpOnly; não exige chave legível por JavaScript. */
  async recoverByCookie(): Promise<RecoveryResult> {
    return this.postRecover(null);
  }

  /**
   * Migração única: confirma que o cookie funciona antes de apagar a chave local.
   * Sem cookie (bloqueado), a chave continua como fallback.
   */
  async migrateToCookie(): Promise<void> {
    if (readLocal(COOKIE_OK)) {
      return;
    }
    const key = await this.storedKey();
    if (!key) {
      return;
    }
    const result = await this.postRecover(null);
    if (!('token' in result)) {
      return;
    }
    writeLocal(COOKIE_OK, '1');
    this.cached = null;
    try {
      localStorage.removeItem(KEY_LOCAL);
    } catch {
      // Storage bloqueado: sem chave local para remover.
    }
    await this.store.saveMeta(KEY_META, null).catch(() => undefined);
  }

  private async postRecover(key: string | null): Promise<RecoveryResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(`${environment.apiBase}/api/devices/recover`, {
        method: 'POST',
        credentials: 'include',
        ...(key
          ? {
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ deviceKey: key }),
            }
          : {}),
        signal: controller.signal,
      });
      if (response.ok) {
        const body = (await response.json()) as { token?: string };
        return body.token ? { token: body.token } : { error: 'invalid' };
      }
      if (response.status === 410) {
        return { error: 'gone' };
      }
      if (response.status === 404) {
        return { error: 'not_found' };
      }
      if (response.status === 400) {
        return { error: 'invalid' };
      }
      return { error: 'unavailable' };
    } catch {
      return { error: 'unavailable' };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Remove no servidor todos os vínculos deste uid; invalida tokens de refresh antigos. */
  async revoke(token: string): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(`${environment.apiBase}/api/devices`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      return response.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Apaga o vínculo no servidor usando a chave ou o cookie; revoga refresh tokens antigos. */
  async forget(): Promise<boolean> {
    const key = await this.storedKey();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(`${environment.apiBase}/api/devices/forget`, {
        method: 'POST',
        credentials: 'include',
        ...(key
          ? {
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ deviceKey: key }),
            }
          : {}),
        signal: controller.signal,
      });
      return response.ok || response.status === 404;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Vincula a chave ao uid atual. Precisa de consentimento vigente. */
  async register(token: string): Promise<boolean> {
    const key = await this.ensureKey();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(`${environment.apiBase}/api/devices`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ deviceKey: key }),
        signal: controller.signal,
      });
      return response.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
}

/** 32 bytes em base64url: 43 caracteres seguros para URL e log. */
export function randomKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = '';
  bytes.forEach((byte) => (binary += String.fromCharCode(byte)));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
