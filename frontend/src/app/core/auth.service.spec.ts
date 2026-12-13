import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const state = { currentUser: null as unknown };
  return {
    state,
    signOut: vi.fn(async () => undefined),
    signInAnonymously: vi.fn(),
    signInWithCustomToken: vi.fn(),
    connectAuthEmulator: vi.fn(),
    getAuth: vi.fn(() => state),
    onAuthStateChanged: vi.fn((_auth: unknown, next: (user: unknown) => void) => {
      queueMicrotask(() => next(state.currentUser));
      return () => undefined;
    }),
  };
});

vi.mock('firebase/auth', () => ({
  getAuth: mocks.getAuth,
  onAuthStateChanged: mocks.onAuthStateChanged,
  connectAuthEmulator: mocks.connectAuthEmulator,
  signInAnonymously: mocks.signInAnonymously,
  signInWithCustomToken: mocks.signInWithCustomToken,
  signOut: mocks.signOut,
}));

import { AuthService } from './auth.service';
import { DeviceService } from './device.service';

function user(uid: string, getIdToken: (force?: boolean) => Promise<string>) {
  return { uid, getIdToken };
}

function devices(overrides: Partial<Record<keyof DeviceService, unknown>> = {}) {
  return {
    storedKey: async () => null,
    lastUid: () => null,
    setLastUid: vi.fn(),
    recover: async () => ({ error: 'not_found' }),
    recoverByCookie: async () => ({ error: 'not_found' }),
    migrateToCookie: async () => undefined,
    register: async () => true,
    revoke: async () => true,
    forget: async () => true,
    ensureKey: async () => 'k'.repeat(43),
    clear: async () => undefined,
    ...overrides,
  };
}

describe('AuthService identidade', () => {
  beforeEach(() => {
    mocks.state.currentUser = null;
    mocks.signOut.mockClear();
    mocks.signInAnonymously.mockReset();
    mocks.signInWithCustomToken.mockReset();
  });

  function setup(device: ReturnType<typeof devices>) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [AuthService, { provide: DeviceService, useValue: device }],
    });
    return TestBed.inject(AuthService);
  }

  it('falha de rede em getIdToken não troca o uid nem faz signOut', async () => {
    const anon = user('u1', async () => {
      throw { code: 'auth/network-request-failed' };
    });
    mocks.signInAnonymously.mockResolvedValue({ user: anon });
    const auth = setup(devices());
    await auth.ready;

    await expect(auth.token()).rejects.toMatchObject({ status: 0 });

    expect(auth.user()?.uid).toBe('u1');
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(mocks.signInAnonymously).toHaveBeenCalledOnce();
  });

  it('token inválido falha com 401 e mantém o uid para o usuário decidir', async () => {
    const anon = user('u1', async () => {
      throw { code: 'auth/user-token-expired' };
    });
    mocks.signInAnonymously.mockResolvedValue({ user: anon });
    const auth = setup(devices());
    await auth.ready;

    await expect(auth.token()).rejects.toMatchObject({ status: 401 });

    expect(auth.user()?.uid).toBe('u1');
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it('recupera o uid antigo com a chave do aparelho', async () => {
    const anon = user('anon-new', async () => 'token');
    const old = user('old-uid', async () => 'token');
    mocks.state.currentUser = anon;
    mocks.signInWithCustomToken.mockResolvedValue({ user: old });
    const device = devices({
      storedKey: async () => 'k'.repeat(43),
      lastUid: () => 'old-uid',
      recover: async () => ({ token: 'custom-token' }),
    });
    const auth = setup(device);
    await auth.ready;

    expect(auth.user()?.uid).toBe('old-uid');
    expect(device.setLastUid).toHaveBeenCalledWith('old-uid');
    expect(auth.recoveryError()).toBe('');
  });

  it('recupera a família pelo cookie quando o storage local foi limpo', async () => {
    const anon = user('anon-new', async () => 'token');
    const old = user('old-uid', async () => 'token');
    mocks.state.currentUser = anon;
    mocks.signInWithCustomToken.mockResolvedValue({ user: old });
    const device = devices({
      storedKey: async () => null,
      lastUid: () => null,
      recoverByCookie: async () => ({ token: 'custom-token' }),
    });
    const auth = setup(device);
    await auth.ready;

    expect(auth.user()?.uid).toBe('old-uid');
    expect(device.setLastUid).toHaveBeenCalledWith('old-uid');
    expect(auth.recoveryError()).toBe('');
  });

  it('não cria chave nova quando a sessão e o vínculo continuam válidos', async () => {
    mocks.state.currentUser = user('u1', async () => 'token');
    const device = devices({
      storedKey: async () => null,
      lastUid: () => 'u1',
      register: vi.fn(async () => true),
    });
    const auth = setup(device);
    await auth.ready;
    await auth.ensureDeviceRegistered();

    expect(device.register).not.toHaveBeenCalled();
    expect(auth.recoveryError()).toBe('');
  });

  it('não registra uma chave nova por cima de uma recuperação que falhou', async () => {
    const anon = user('anon-new', async () => 'token');
    mocks.state.currentUser = anon;
    const device = devices({
      storedKey: async () => 'k'.repeat(43),
      lastUid: () => 'old-uid',
      recover: async () => ({ error: 'unavailable' }),
    });
    const auth = setup(device);
    await auth.ready;

    expect(auth.recoveryError()).not.toBe('');
    expect(auth.user()?.uid).toBe('anon-new');
  });

  it('bloqueia quando havia família mas a chave do aparelho sumiu', async () => {
    const anon = user('anon-new', async () => 'token');
    mocks.state.currentUser = anon;
    const auth = setup(
      devices({
        storedKey: async () => null,
        lastUid: () => 'old-uid',
      }),
    );
    await auth.ready;

    expect(auth.recoveryError()).not.toBe('');
    expect(auth.user()?.uid).toBe('anon-new');
  });
});
