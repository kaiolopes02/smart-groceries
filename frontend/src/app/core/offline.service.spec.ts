import { describe, expect, it } from 'vitest';
import { QueuedWrite, snapshotKey, writesForUid } from './offline.service';
import { randomKey } from './device.service';

function write(overrides: Partial<QueuedWrite> = {}): QueuedWrite {
  return { id: 'w1', method: 'PATCH', path: '/api/items/1', at: 1, ...overrides };
}

describe('fila offline por sessão', () => {
  it('separa escritas por uid e aceita as legadas', () => {
    const writes = [write({ uid: 'u1' }), write({ id: 'w2', uid: 'u2' }), write({ id: 'w3' })];

    expect(writesForUid(writes, 'u1').map((entry) => entry.id)).toEqual(['w1', 'w3']);
    expect(writesForUid(writes, 'u2').map((entry) => entry.id)).toEqual(['w2', 'w3']);
    expect(writesForUid(writes, null)).toEqual([]);
  });

  it('usa chave de snapshot por uid, com fallback legado', () => {
    expect(snapshotKey('u1')).toBe('list:u1');
    expect(snapshotKey(null)).toBe('list');
  });
});

describe('chave do aparelho', () => {
  it('tem 43 caracteres seguros para URL e entropia nova a cada chamada', () => {
    const first = randomKey();
    const second = randomKey();
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first).not.toBe(second);
  });
});
