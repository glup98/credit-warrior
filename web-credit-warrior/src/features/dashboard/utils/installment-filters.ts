import { toCents } from '@/lib/formatters';
import type { ActiveInstallmentItem } from '@/types/api.types';

export type InstallmentSort =
  | 'original'
  | 'date-desc'
  | 'date-asc'
  | 'amount-desc'
  | 'amount-asc';

export interface InstallmentFilterState {
  personId?: string;
  cardId?: string;
  sort?: InstallmentSort;
}

export interface InstallmentFilterOption {
  id: string;
  name: string;
}

export interface InstallmentFilterOptions {
  persons: InstallmentFilterOption[];
  cards: InstallmentFilterOption[];
}

export const DEFAULT_INSTALLMENT_SORT: InstallmentSort = 'original';

const collator = new Intl.Collator('es', { sensitivity: 'base' });

function compareDescriptions(
  a: ActiveInstallmentItem,
  b: ActiveInstallmentItem,
): number {
  return collator.compare(a.description, b.description);
}

/**
 * Builds the selectable person and card options from the installments that are
 * actually visible in the period. Using the installments themselves (instead of
 * the global catalogs) keeps archived persons and cards selectable.
 */
export function getInstallmentFilterOptions(
  installments: ActiveInstallmentItem[],
): InstallmentFilterOptions {
  const persons = new Map<string, string>();
  const cards = new Map<string, string>();

  for (const installment of installments) {
    cards.set(installment.card_id, installment.card_name);
    for (const share of installment.person_shares) {
      persons.set(share.person_id, share.person_name);
    }
  }

  const toOptions = (entries: Map<string, string>) =>
    Array.from(entries, ([id, name]) => ({ id, name })).sort((a, b) =>
      collator.compare(a.name, b.name),
    );

  return {
    persons: toOptions(persons),
    cards: toOptions(cards),
  };
}

/**
 * Filters and orders the authoritative installments returned by the backend.
 * Monetary strings are compared in integer cents to avoid floating point drift;
 * the original API order is preserved when no sort is selected.
 */
export function filterAndSortInstallments(
  installments: ActiveInstallmentItem[],
  {
    personId,
    cardId,
    sort = DEFAULT_INSTALLMENT_SORT,
  }: InstallmentFilterState = {},
): ActiveInstallmentItem[] {
  const filtered = installments.filter((installment) => {
    if (cardId && installment.card_id !== cardId) return false;
    if (
      personId &&
      !installment.person_shares.some((share) => share.person_id === personId)
    ) {
      return false;
    }
    return true;
  });

  if (sort === DEFAULT_INSTALLMENT_SORT) {
    return filtered;
  }

  return [...filtered].sort((a, b) => {
    if (sort === 'date-asc' || sort === 'date-desc') {
      const byDate = a.purchase_date.localeCompare(b.purchase_date);
      if (byDate !== 0) {
        return sort === 'date-asc' ? byDate : -byDate;
      }
      return compareDescriptions(a, b);
    }

    const byAmount =
      toCents(a.installment_amount) - toCents(b.installment_amount);
    if (byAmount !== 0) {
      return sort === 'amount-asc' ? byAmount : -byAmount;
    }

    const byDateDesc = b.purchase_date.localeCompare(a.purchase_date);
    if (byDateDesc !== 0) {
      return byDateDesc;
    }
    return compareDescriptions(a, b);
  });
}
