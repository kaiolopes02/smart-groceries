import { Item } from './models';

/** Mesma chave de unicidade do backend (Text.key): sem acento, caixa ou espaços ASCII extras. */
export function itemNameKey(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[\p{Cc}]/gu, ' ')
    .replace(/^ +| +$/g, '')
    .replace(/ {2,}/g, ' ')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase();
}

/** Mensagem quando o nome já existe na lista; null quando pode adicionar. */
export function duplicateNameError(items: Item[], name: string, exceptId?: string): string | null {
  const key = itemNameKey(name);
  const clash = items.find((item) => item.id !== exceptId && itemNameKey(item.name) === key);
  return clash ? `"${clash.name}" já está na lista.` : null;
}
