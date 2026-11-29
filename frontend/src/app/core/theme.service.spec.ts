import { describe, expect, it } from 'vitest';
import { normalizeTheme } from './theme.service';

describe('normalizeTheme', () => {
  it('mantém os temas oferecidos', () => {
    expect(normalizeTheme('VERDE')).toBe('VERDE');
    expect(normalizeTheme('AZUL')).toBe('AZUL');
    expect(normalizeTheme('ESCURO')).toBe('ESCURO');
  });

  it('converge temas antigos ou ausentes para verde', () => {
    expect(normalizeTheme('ROSA')).toBe('VERDE');
    expect(normalizeTheme(null)).toBe('VERDE');
  });
});
