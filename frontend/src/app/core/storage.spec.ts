import { afterEach, describe, expect, it, vi } from 'vitest';
import { readLocal, readSession, writeLocal, writeSession } from './storage';

describe('storage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('returns fallback when localStorage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked');
    });
    expect(readLocal('k')).toBeNull();
  });

  it('does not throw when writing to blocked storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked');
    });
    expect(() => writeLocal('k', 'v')).not.toThrow();
    expect(() => writeSession('k', 'v')).not.toThrow();
  });

  it('reads a stored value', () => {
    localStorage.setItem('sg-test', 'value');
    expect(readLocal('sg-test')).toBe('value');
    expect(readSession('missing')).toBeNull();
  });
});
