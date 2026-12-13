import { describe, expect, it } from 'vitest';
import { duplicateNameError, itemNameKey } from './item-name';
import { Item } from './models';

function item(id: string, name: string): Item {
  return {
    id,
    name,
    category: 'ALIMENTOS',
    quantityMilli: 1000,
    unit: 'UN',
    priceCents: 500,
    bought: false,
    includedInTotal: true,
    recurring: false,
    favoriteId: null,
    version: 0,
    createdAt: '',
    updatedAt: '',
    updatedBy: 'u1',
  };
}

describe('itemNameKey', () => {
  it('remove acento, caixa e espaços extras', () => {
    expect(itemNameKey('Açúcar')).toBe('acucar');
    expect(itemNameKey('Acucar')).toBe('acucar');
    expect(itemNameKey('  ARROZ   integral ')).toBe('arroz integral');
  });

  it('troca caracteres de controle por espaço antes de colapsar', () => {
    expect(itemNameKey('Leite\u0000\u0001integral')).toBe('leite integral');
  });

  it('devolve chave vazia para nome vazio ou só espaços', () => {
    expect(itemNameKey('')).toBe('');
    expect(itemNameKey('   \t  ')).toBe('');
  });

  it('trata Açucar e Açúcar como a mesma chave', () => {
    expect(itemNameKey('Açucar')).toBe(itemNameKey('Açúcar'));
  });
});

describe('duplicateNameError', () => {
  it('aponta o nome existente quando a variante muda só acento e caixa', () => {
    expect(duplicateNameError([item('1', 'Açúcar')], 'Acucar')).toBe('"Açúcar" já está na lista.');
  });

  it('detecta a colisão nos dois sentidos entre Açucar e Açúcar', () => {
    const names = [item('1', 'Açucar')];
    expect(duplicateNameError(names, 'Açúcar')).toBe('"Açucar" já está na lista.');
    expect(duplicateNameError([item('2', 'Açúcar')], 'Açucar')).toBe('"Açúcar" já está na lista.');
  });

  it('ignora o próprio item quando exceptId é informado', () => {
    expect(duplicateNameError([item('1', 'Açúcar')], 'Acucar', '1')).toBeNull();
    expect(duplicateNameError([item('1', 'Açúcar'), item('2', 'Arroz')], 'Acucar', '2')).toBe(
      '"Açúcar" já está na lista.',
    );
  });

  it('devolve null para lista vazia', () => {
    expect(duplicateNameError([], 'Leite')).toBeNull();
  });

  it('devolve null quando nenhum nome bate', () => {
    expect(duplicateNameError([item('1', 'Arroz')], 'Feijão')).toBeNull();
  });
});
