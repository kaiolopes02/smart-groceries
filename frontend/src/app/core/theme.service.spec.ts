import { describe, expect, it } from 'vitest';
import { normalizeTheme } from './theme.service';

describe('normalizeTheme', () => {
  it('mantém os temas oferecidos', () => {
    expect(normalizeTheme('CLARO')).toBe('CLARO');
    expect(normalizeTheme('ESCURO')).toBe('ESCURO');
  });

  it('converge temas antigos ou ausentes para claro', () => {
    expect(normalizeTheme('VERDE')).toBe('CLARO');
    expect(normalizeTheme('AZUL')).toBe('CLARO');
    expect(normalizeTheme(null)).toBe('CLARO');
  });
});
