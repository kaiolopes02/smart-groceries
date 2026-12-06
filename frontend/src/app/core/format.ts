import { Unit } from './models';

const brlFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const decimalFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
const fieldDecimalFormatter = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 3,
  useGrouping: false,
});
const moneyFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function brl(cents: number): string {
  return brlFormatter.format((cents ?? 0) / 100);
}

/** 1500 milli + KG => "1,5 kg"; 500 milli + KG => "500 g"; 3000 milli + UN => "3 un". */
export function quantityLabel(quantityMilli: number, unit: Unit): string {
  if (unit === 'KG' && quantityMilli < 1000) {
    return `${quantityMilli} g`;
  }
  const value = decimalFormatter.format(quantityMilli / 1000);
  return `${value} ${unit === 'KG' ? 'kg' : 'un'}`;
}

/** Valor para input[type=number]: 1500 -> "1.5". */
export function quantityInput(quantityMilli: number): string {
  return String(quantityMilli / 1000);
}

/** Valor para campo de texto, com vírgula: 724 -> "0,724". */
export function quantityField(quantityMilli: number): string {
  return fieldDecimalFormatter.format(quantityMilli / 1000);
}

/** Centavos -> texto no campo de preço: 599 -> "5,99". */
export function reaisText(cents: number): string {
  return moneyFormatter.format((cents ?? 0) / 100);
}

/**
 * Lê texto decimal com vírgula ou ponto.
 * Branco -> null; inválido -> NaN; válido -> número.
 */
export function parseDecimal(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : Number.NaN;
  }
  const text = value.trim();
  if (text === '') {
    return null;
  }
  // "1.234,56" tem ponto de milhar e vírgula decimal.
  const normalized =
    text.includes(',') && text.includes('.')
      ? text.replaceAll('.', '').replace(',', '.')
      : text.replace(',', '.');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

/** Converte reais digitados (1,50 ou 1.50) em centavos, sem erro de float. */
export function centsFromReais(value: string | number | null | undefined): number {
  const parsed = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.round((parsed + Number.EPSILON) * 100) : 0;
}

/** Centavos -> valor mostrado no input, com duas casas. */
export function reaisInput(cents: number): number {
  return Math.round(cents) / 100;
}

export function dateLabel(iso: string | null | undefined): string {
  if (!iso) {
    return '—';
  }
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('pt-BR');
}
