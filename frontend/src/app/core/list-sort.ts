import { Item } from './models';

export type ListSort = 'RECENTE' | 'ALFABETICO';

/** Devolve uma cópia ordenada; nunca altera a lista recebida. */
export function sortItems(items: Item[], order: ListSort): Item[] {
  const byName = (a: Item, b: Item) =>
    a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
  const sorted = [...items];
  sorted.sort(
    order === 'ALFABETICO'
      ? byName
      : (a, b) => b.createdAt.localeCompare(a.createdAt) || byName(a, b),
  );
  return sorted;
}
