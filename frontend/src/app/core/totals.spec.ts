import { describe, expect, it } from 'vitest';
import { Item } from './models';
import { subtotalCents, summaryOf } from './totals';

function item(overrides: Partial<Item> = {}): Item {
  return {
    id: 'i1',
    name: 'Arroz',
    category: 'ALIMENTOS',
    quantityMilli: 1000,
    unit: 'UN',
    priceCents: 500,
    bought: false,
    includedInTotal: true,
    recurring: false,
    favoriteId: null,
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    updatedBy: 'u1',
    ...overrides,
  };
}

describe('subtotalCents', () => {
  it('arredonda meio centavo para cima', () => {
    expect(subtotalCents(999, 500)).toBe(500);
    expect(subtotalCents(1, 500)).toBe(1);
    expect(subtotalCents(333, 333)).toBe(111);
  });

  it('multiplica peso em gramas por preço do quilo', () => {
    expect(subtotalCents(599, 724)).toBe(434);
  });
});

describe('summaryOf', () => {
  it('soma só itens incluídos e agrupa por unidade', () => {
    const summary = summaryOf([
      item({ id: 'a', priceCents: 1000 }),
      item({ id: 'b', priceCents: 2000, includedInTotal: false, bought: true }),
      item({ id: 'c', unit: 'KG', quantityMilli: 1500, priceCents: 1000 }),
    ]);
    expect(summary.includedCents).toBe(2500);
    expect(summary.total).toBe(3);
    expect(summary.bought).toBe(1);
    expect(summary.quantityMilliByUnit).toEqual({ UN: 2000, KG: 1500 });
  });

  it('lista vazia zera tudo', () => {
    expect(summaryOf([])).toEqual({
      includedCents: 0,
      total: 0,
      bought: 0,
      quantityMilliByUnit: {},
    });
  });
});
