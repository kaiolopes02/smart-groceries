import { describe, expect, it } from 'vitest';
import { brl, quantityInput, quantityLabel } from './format';

describe('formatação', () => {
  it('formata centavos como moeda brasileira', () => {
    expect(brl(2590)).toContain('25,90');
    expect(brl(0)).toContain('0,00');
  });

  it('mostra gramas quando o peso é menor que um quilo', () => {
    expect(quantityLabel(500, 'KG')).toBe('500 g');
  });

  it('mostra quilos e unidades', () => {
    expect(quantityLabel(1500, 'KG')).toBe('1,5 kg');
    expect(quantityLabel(3000, 'UN')).toBe('3 un');
  });

  it('converte milésimos de volta para o campo numérico', () => {
    expect(quantityInput(1500)).toBe('1.5');
  });
});
