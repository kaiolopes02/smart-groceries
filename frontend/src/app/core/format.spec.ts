import { describe, expect, it } from 'vitest';
import {
  brl,
  centsFromReais,
  parseDecimal,
  quantityField,
  quantityInput,
  quantityLabel,
  reaisInput,
  reaisText,
} from './format';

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

  it('converte reais digitados em centavos sem erro de float', () => {
    expect(centsFromReais(1.005)).toBe(101);
    expect(centsFromReais('1,50')).toBe(150);
    expect(centsFromReais('')).toBe(0);
    expect(centsFromReais(null)).toBe(0);
  });

  it('devolve o valor do input com duas casas', () => {
    expect(reaisInput(150)).toBe(1.5);
    expect(reaisInput(0)).toBe(0);
  });

  it('lê decimal com vírgula ou ponto', () => {
    expect(parseDecimal('0,724')).toBe(0.724);
    expect(parseDecimal('0.724')).toBe(0.724);
    expect(parseDecimal(1.5)).toBe(1.5);
    expect(parseDecimal('1.234,56')).toBe(1234.56);
  });

  it('distingue campo vazio de valor inválido', () => {
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('   ')).toBeNull();
    expect(Number.isNaN(parseDecimal('abc'))).toBe(true);
  });

  it('formata peso e preço para os campos de texto', () => {
    expect(quantityField(724)).toBe('0,724');
    expect(quantityField(1500)).toBe('1,5');
    expect(quantityField(1234000)).toBe('1234');
    expect(reaisText(599)).toBe('5,99');
    expect(reaisText(0)).toBe('0,00');
  });
});
