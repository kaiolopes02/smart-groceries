import { Unit } from './models';

const brlFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const decimalFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });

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
