import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { useCards } from '@/hooks/queries/use-cards';
import { useExpenses } from '@/hooks/queries/use-expenses';
import {
  RefundFiltersBar,
  mapSearchParamsToRefundFilters,
} from './refund-filters-bar';
import type { CardRead, ExpenseRead } from '@/types/api.types';

vi.mock('next/navigation', () => ({
  useSearchParams: vi.fn(),
  useRouter: vi.fn(),
  usePathname: vi.fn(),
}));

vi.mock('@/hooks/queries/use-cards', () => ({
  useCards: vi.fn(),
}));

vi.mock('@/hooks/queries/use-expenses', () => ({
  useExpenses: vi.fn(),
}));

const cardClp: CardRead = {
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

const cardUsd: CardRead = {
  ...cardClp,
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Mastercard Black',
  last_four_digits: '9876',
  currency: 'USD',
};

const expenseClp: ExpenseRead = {
  id: '33333333-3333-4333-8333-333333333333',
  card_id: cardClp.id,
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

const expenseUsd: ExpenseRead = {
  ...expenseClp,
  id: '44444444-4444-4444-8444-444444444444',
  card_id: cardUsd.id,
  description: 'Kindle',
  total_amount: '120.00',
};

function mockParams(entries: Record<string, string> = {}) {
  vi.mocked(useSearchParams).mockReturnValue(
    new URLSearchParams(entries) as unknown as ReturnType<typeof useSearchParams>,
  );
}

describe('RefundFiltersBar', () => {
  const mockReplace = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useRouter).mockReturnValue({
      replace: mockReplace,
    } as unknown as ReturnType<typeof useRouter>);
    vi.mocked(usePathname).mockReturnValue('/refunds');
    vi.mocked(useCards).mockReturnValue({
      data: [cardClp, cardUsd],
      isLoading: false,
    } as unknown as ReturnType<typeof useCards>);
    vi.mocked(useExpenses).mockReturnValue({
      data: [expenseClp, expenseUsd],
      isLoading: false,
    } as unknown as ReturnType<typeof useExpenses>);
  });

  describe('mapSearchParamsToRefundFilters', () => {
    it('maps every supported URL param to the API filter contract', () => {
      const params = new URLSearchParams({
        card_id: cardClp.id,
        expense_id: expenseClp.id,
        destination: 'CARD',
        from: '2026-11-01',
        to: '2026-11-30',
      });

      expect(mapSearchParamsToRefundFilters(params)).toEqual({
        card_id: cardClp.id,
        expense_id: expenseClp.id,
        destination: 'CARD',
        date_from: '2026-11-01',
        date_to: '2026-11-30',
      });
    });

    it('ignores an invalid destination and empty params', () => {
      const params = new URLSearchParams({ destination: 'BANK', from: '', to: '' });

      expect(mapSearchParamsToRefundFilters(params)).toEqual({
        card_id: undefined,
        expense_id: undefined,
        destination: undefined,
        date_from: undefined,
        date_to: undefined,
      });
    });
  });

  it('renders every filter control and hides the clear action without filters', () => {
    mockParams();

    render(<RefundFiltersBar />);

    expect(screen.getByLabelText(/filtrar por tarjeta/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/filtrar por compra/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/filtrar por destino/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^desde$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^hasta$/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /limpiar filtros/i })).not.toBeInTheDocument();
  });

  it('writes the selected card to the URL and drops a stale expense filter', async () => {
    const user = userEvent.setup();
    mockParams({ expense_id: expenseUsd.id, card_id: cardClp.id });

    render(<RefundFiltersBar />);

    await user.selectOptions(screen.getByLabelText(/filtrar por tarjeta/i), cardUsd.id);

    expect(mockReplace).toHaveBeenCalledWith(`/refunds?card_id=${cardUsd.id}`, {
      scroll: false,
    });
  });

  it('writes the destination filter to the URL', async () => {
    const user = userEvent.setup();
    mockParams();

    render(<RefundFiltersBar />);

    await user.selectOptions(screen.getByLabelText(/filtrar por destino/i), 'EXTERNAL');

    expect(mockReplace).toHaveBeenCalledWith('/refunds?destination=EXTERNAL', {
      scroll: false,
    });
  });

  it('disables the expense filter until a card is selected and lists only its expenses', () => {
    mockParams();
    const { unmount } = render(<RefundFiltersBar />);

    expect(screen.getByLabelText(/filtrar por compra/i)).toBeDisabled();

    unmount();
    mockParams({ card_id: cardClp.id });
    render(<RefundFiltersBar />);

    const expenseFilter = screen.getByLabelText(/filtrar por compra/i);
    expect(expenseFilter).toBeEnabled();
    expect(screen.getByRole('option', { name: /mercado/i })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /kindle/i })).not.toBeInTheDocument();
  });

  it('clears every filter from the URL', async () => {
    const user = userEvent.setup();
    mockParams({
      card_id: cardClp.id,
      expense_id: expenseClp.id,
      destination: 'CARD',
      from: '2026-11-01',
      to: '2026-11-30',
    });

    render(<RefundFiltersBar />);

    await user.click(screen.getByRole('button', { name: /limpiar filtros/i }));

    expect(mockReplace).toHaveBeenCalledWith('/refunds', { scroll: false });
  });
});
