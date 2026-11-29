export type Category = 'ALIMENTOS' | 'LIMPEZA' | 'HIGIENE' | 'OUTROS';
export type Unit = 'UN' | 'KG';
export type Role = 'OWNER' | 'MEMBER';
export type Theme =
  'AZUL' | 'VERDE' | 'VIOLETA' | 'VERMELHO' | 'LARANJA' | 'AMARELO' | 'ANIL' | 'ROSA' | 'ESCURO';

export const CATEGORIES: Category[] = ['ALIMENTOS', 'LIMPEZA', 'HIGIENE', 'OUTROS'];
export const UNITS: Unit[] = ['UN', 'KG'];
/** Temas oferecidos na interface. O backend ainda aceita os antigos; ThemeService converge para cá. */
export const VISIBLE_THEMES: Theme[] = ['VERDE', 'AZUL', 'ESCURO'];

export const CATEGORY_LABEL: Record<Category, string> = {
  ALIMENTOS: 'Alimentos',
  LIMPEZA: 'Limpeza',
  HIGIENE: 'Higiene',
  OUTROS: 'Outros',
};

export interface Item {
  id: string;
  name: string;
  category: Category;
  quantityMilli: number;
  unit: Unit;
  priceCents: number;
  bought: boolean;
  includedInTotal: boolean;
  recurring: boolean;
  favoriteId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
}

export interface Summary {
  includedCents: number;
  total: number;
  bought: number;
  quantityMilliByUnit: Record<string, number>;
}

export interface Favorite {
  id: string;
  name: string;
  category: Category;
  quantityMilli: number;
  unit: Unit;
  priceCents: number;
}

export interface PurchaseItem {
  name: string;
  category: Category;
  quantityMilli: number;
  unit: Unit;
  priceCents: number;
  subtotalCents: number;
  bought: boolean;
  includedInTotal: boolean;
}

export interface Purchase {
  id: string;
  createdAt: string;
  totalCents: number;
  itemCount: number;
  boughtCount: number;
  items: PurchaseItem[];
}

export interface Member {
  uid: string;
  role: Role;
  joinedAt: string;
}

export interface Household {
  id: string;
  name: string;
  ownerUid: string;
  role: Role;
  members: Member[];
}

export interface Profile {
  uid: string;
  displayName: string | null;
  theme: Theme;
  householdId: string | null;
  household: { id: string; name: string; role: Role } | null;
}

export interface Consent {
  id: string;
  type: string;
  version: string;
  accepted: boolean;
  at: string;
  revokedAt: string | null;
}

export interface ItemInput {
  name: string;
  category: Category;
  quantity: number;
  unit: Unit;
  priceCents: number;
  bought?: boolean;
  includedInTotal?: boolean;
  recurring?: boolean;
  version?: number;
  clientRequestId?: string;
}
