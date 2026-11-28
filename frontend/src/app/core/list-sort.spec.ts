import { describe, expect, it } from 'vitest';
import { sortItems } from './list-sort';
import { Item } from './models';

function item(name: string, createdAt: string): Item {
  return {
    id: name,
    name,
    category: 'ALIMENTOS',
    quantityMilli: 1000,
    unit: 'UN',
    priceCents: 0,
    bought: false,
    includedInTotal: true,
    recurring: false,
    favoriteId: null,
    version: 0,
    createdAt,
    updatedAt: createdAt,
    updatedBy: 'test',
  };
}

describe('ordenação da lista', () => {
  const items = [
    item('Arroz', '2026-01-02T10:00:00Z'),
    item('água', '2026-01-03T10:00:00Z'),
    item('Leite', '2026-01-01T10:00:00Z'),
  ];

  it('ordena alfabeticamente ignorando acento e caixa', () => {
    expect(sortItems(items, 'ALFABETICO').map((i) => i.name)).toEqual(['água', 'Arroz', 'Leite']);
  });

  it('mostra o mais recente primeiro, desempatando pelo nome', () => {
    const sameTime = [
      item('Leite', '2026-01-02T10:00:00Z'),
      item('Arroz', '2026-01-02T10:00:00Z'),
      item('água', '2026-01-03T10:00:00Z'),
    ];
    expect(sortItems(sameTime, 'RECENTE').map((i) => i.name)).toEqual(['água', 'Arroz', 'Leite']);
  });

  it('não altera a lista recebida', () => {
    const original = [...items];
    sortItems(items, 'ALFABETICO');
    expect(items).toEqual(original);
  });
});
