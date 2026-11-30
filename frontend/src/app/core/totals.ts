import { Item, Summary } from './models';

/** Mesmo arredondamento do servidor: meio para cima no centavo, sem float. */
export function subtotalCents(priceCents: number, quantityMilli: number): number {
  return Math.floor((priceCents * quantityMilli + 500) / 1000);
}

/** Resumo local, para a lista continuar correta enquanto offline. */
export function summaryOf(items: Item[]): Summary {
  const quantityMilliByUnit: Record<string, number> = {};
  let includedCents = 0;
  let bought = 0;
  for (const item of items) {
    if (item.includedInTotal) {
      includedCents += subtotalCents(item.priceCents, item.quantityMilli);
    }
    if (item.bought) {
      bought += 1;
    }
    quantityMilliByUnit[item.unit] = (quantityMilliByUnit[item.unit] ?? 0) + item.quantityMilli;
  }
  return { includedCents, total: items.length, bought, quantityMilliByUnit };
}
