import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { RefundList } from './refund-list';
import type { CardRead, ExpenseRead, RefundRead } from '@/types/api.types';

const card: CardRead = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Visa Santander',
  last_four_digits: '1234',
  currency: 'CLP',
  is_active: true,
  closing_day: 25,
  due_day: 10,
  created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z',
};

const expense: ExpenseRead = {
  id: '33333333-3333-4333-8333-333333333333',
  card_id: card.id,
  description: 'MercadoLibre',
  total_amount: '100000',
  purchase_date: '2026-10-16',
  installments_count: 3,
  first_billing_override: null,
  notes: null,
  splits: [],
  created_at: '2026-10-16T12:00:00Z',
  updated_at: '2026-10-16T12:00:00Z',
};

const linkedRefund: RefundRead = {
  id: '77777777-7777-4777-a777-777777777771',
  card_id: card.id,
  expense_id: expense.id,
  amount: '30000',
  refund_date: '2026-11-05',
  destination: 'EXTERNAL',
  notes: 'Producto no llegó',
  created_at: '2026-11-05T10:00:00Z',
  updated_at: '2026-11-05T10:00:00Z',
};

const cardLevelRefund: RefundRead = {
  ...linkedRefund,
  id: '77777777-7777-4777-a777-777777777772',
  expense_id: null,
  amount: '5000',
  destination: 'CARD',
  notes: null,
};

const cardsMap = new Map([[card.id, card]]);
const expensesMap = new Map([[expense.id, expense]]);

describe('RefundList', () => {
  it('renders structured skeletons while loading', () => {
    render(<RefundList refunds={[]} isLoading cardsMap={cardsMap} expensesMap={expensesMap} />);

    expect(screen.getAllByTestId('refund-skeleton')).toHaveLength(3);
  });

  it('renders the global empty state and forwards the create action', async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn();

    render(
      <RefundList refunds={[]} cardsMap={cardsMap} expensesMap={expensesMap} onCreate={onCreate} />,
    );

    expect(screen.getByText(/sin devoluciones registradas/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /registrar devolución/i }));

    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it('renders the filtered empty state and forwards clear filters', async () => {
    const user = userEvent.setup();
    const onClearFilters = vi.fn();

    render(
      <RefundList
        refunds={[]}
        isFiltered
        cardsMap={cardsMap}
        expensesMap={expensesMap}
        onClearFilters={onClearFilters}
      />,
    );

    expect(screen.getByText(/no hay devoluciones con estos filtros/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /limpiar filtros/i }));

    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });

  it('renders linked and card-level refunds with destination, card, date, notes and positive amount', () => {
    render(
      <RefundList
        refunds={[linkedRefund, cardLevelRefund]}
        cardsMap={cardsMap}
        expensesMap={expensesMap}
      />,
    );

    expect(screen.getByText('MercadoLibre')).toBeInTheDocument();
    expect(screen.getByText(/devolución de tarjeta/i)).toBeInTheDocument();
    expect(screen.getByText('Externo')).toBeInTheDocument();
    expect(screen.getByText('Tarjeta')).toBeInTheDocument();
    expect(screen.getAllByText(/visa santander/i)).toHaveLength(2);
    expect(screen.getAllByText('5 nov 2026')).toHaveLength(2);
    expect(screen.getByText(/producto no llegó/i)).toBeInTheDocument();
    expect(screen.getByText('$30.000')).toBeInTheDocument();
    expect(screen.getByText('$5.000')).toBeInTheDocument();
  });

  it('forwards edit and delete actions with the selected refund', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onDelete = vi.fn();

    render(
      <RefundList
        refunds={[linkedRefund]}
        cardsMap={cardsMap}
        expensesMap={expensesMap}
        onEdit={onEdit}
        onDelete={onDelete}
      />,
    );

    await user.click(screen.getByRole('button', { name: /editar devolución/i }));
    expect(onEdit).toHaveBeenCalledWith(linkedRefund);

    await user.click(screen.getByRole('button', { name: /eliminar devolución/i }));
    expect(onDelete).toHaveBeenCalledWith(linkedRefund);
  });
});
