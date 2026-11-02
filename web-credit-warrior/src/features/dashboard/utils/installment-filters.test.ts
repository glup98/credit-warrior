import { describe, expect, it } from 'vitest';
import {
  filterAndSortInstallments,
  getInstallmentFilterOptions,
} from './installment-filters';
import type { ActiveInstallmentItem } from '@/types/api.types';

const SUPERMARKET: ActiveInstallmentItem = {
  expense_id: 'exp-1',
  description: 'Supermercado',
  card_id: 'card-1',
  card_name: 'Banco Santander',
  currency: 'CLP',
  purchase_date: '2026-10-15',
  installment_number: 1,
  installments_count: 3,
  installment_label: '1/3',
  installment_amount: '50000',
  person_shares: [
    { person_id: 'p-1', person_name: 'Glup', amount: '25000' },
    { person_id: 'p-2', person_name: 'Ada Lovelace', amount: '25000' },
  ],
};

const CLOUD: ActiveInstallmentItem = {
  expense_id: 'exp-2',
  description: 'Servidor Cloud',
  card_id: 'card-2',
  card_name: 'Bci Visa USD',
  currency: 'USD',
  purchase_date: '2026-10-10',
  installment_number: 2,
  installments_count: 6,
  installment_label: '2/6',
  installment_amount: '45.50',
  person_shares: [{ person_id: 'p-1', person_name: 'Glup', amount: '45.50' }],
};

const COFFEE: ActiveInstallmentItem = {
  expense_id: 'exp-3',
  description: 'Cafetería',
  card_id: 'card-1',
  card_name: 'Banco Santander',
  currency: 'CLP',
  purchase_date: '2026-10-20',
  installment_number: 1,
  installments_count: 1,
  installment_label: '1/1',
  installment_amount: '9000',
  person_shares: [
    { person_id: 'p-2', person_name: 'Ada Lovelace', amount: '9000' },
  ],
};

const INSTALLMENTS = [SUPERMARKET, CLOUD, COFFEE];

const ids = (items: ActiveInstallmentItem[]) => items.map((item) => item.expense_id);

describe('filterAndSortInstallments', () => {
  it('keeps the original order when no filters or sort are provided', () => {
    expect(ids(filterAndSortInstallments(INSTALLMENTS))).toEqual([
      'exp-1',
      'exp-2',
      'exp-3',
    ]);
  });

  it('filters by a person participating in the installment shares', () => {
    expect(
      ids(filterAndSortInstallments(INSTALLMENTS, { personId: 'p-2' })),
    ).toEqual(['exp-1', 'exp-3']);
  });

  it('filters by card and combines it with the person filter', () => {
    expect(
      ids(filterAndSortInstallments(INSTALLMENTS, { cardId: 'card-2' })),
    ).toEqual(['exp-2']);

    expect(
      ids(
        filterAndSortInstallments(INSTALLMENTS, {
          personId: 'p-2',
          cardId: 'card-2',
        }),
      ),
    ).toEqual([]);
  });

  it('sorts by purchase date ascending and descending', () => {
    expect(
      ids(filterAndSortInstallments(INSTALLMENTS, { sort: 'date-asc' })),
    ).toEqual(['exp-2', 'exp-1', 'exp-3']);

    expect(
      ids(filterAndSortInstallments(INSTALLMENTS, { sort: 'date-desc' })),
    ).toEqual(['exp-3', 'exp-1', 'exp-2']);
  });

  it('sorts monetary strings numerically by installment amount', () => {
    expect(
      ids(filterAndSortInstallments(INSTALLMENTS, { sort: 'amount-asc' })),
    ).toEqual(['exp-2', 'exp-3', 'exp-1']);

    expect(
      ids(filterAndSortInstallments(INSTALLMENTS, { sort: 'amount-desc' })),
    ).toEqual(['exp-1', 'exp-3', 'exp-2']);
  });

  it('does not mutate the input array when sorting', () => {
    const input = [...INSTALLMENTS];
    filterAndSortInstallments(input, { sort: 'amount-asc' });

    expect(ids(input)).toEqual(['exp-1', 'exp-2', 'exp-3']);
  });
});

describe('getInstallmentFilterOptions', () => {
  it('deduplicates persons and cards from the installments and sorts them by name', () => {
    const options = getInstallmentFilterOptions(INSTALLMENTS);

    expect(options.persons).toEqual([
      { id: 'p-2', name: 'Ada Lovelace' },
      { id: 'p-1', name: 'Glup' },
    ]);
    expect(options.cards).toEqual([
      { id: 'card-1', name: 'Banco Santander' },
      { id: 'card-2', name: 'Bci Visa USD' },
    ]);
  });
});
