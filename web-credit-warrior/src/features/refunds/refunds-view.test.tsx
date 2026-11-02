import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { RefundsView } from './refunds-view';
import { useRefunds } from '@/hooks/queries/use-refunds';
import { useCards } from '@/hooks/queries/use-cards';
import { useExpenses } from '@/hooks/queries/use-expenses';
import type { CardRead, ExpenseRead, RefundRead } from '@/types/api.types';

vi.mock('next/navigation', () => ({
  useSearchParams: vi.fn(),
  useRouter: vi.fn(),
  usePathname: vi.fn(),
}));

vi.mock('@/hooks/queries/use-refunds', () => ({
  useRefunds: vi.fn(),
}));

vi.mock('@/hooks/queries/use-cards', () => ({
  useCards: vi.fn(),
}));

vi.mock('@/hooks/queries/use-expenses', () => ({
  useExpenses: vi.fn(),
}));

vi.mock('@/features/refunds/components/refund-form-dialog', () => ({
  RefundFormDialog: ({
    refund,
    onOpenChange,
  }: {
    refund?: { id: string } | null;
    onOpenChange?: (open: boolean) => void;
  }) => (
    <div data-testid="refund-form-dialog" data-refund-id={refund?.id ?? ''}>
      <button type="button" onClick={() => onOpenChange?.(false)}>
        cerrar formulario
      </button>
    </div>
  ),
}));

vi.mock('@/features/refunds/components/refund-delete-dialog', () => ({
  RefundDeleteDialog: ({
    refund,
    open,
  }: {
    refund?: { id: string } | null;
    open?: boolean;
  }) =>
    open && refund ? (
      <div data-testid="refund-delete-dialog" data-refund-id={refund.id} />
    ) : null,
}));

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

const refund: RefundRead = {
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

function mockParams(entries: Record<string, string> = {}) {
  vi.mocked(useSearchParams).mockReturnValue(
    new URLSearchParams(entries) as unknown as ReturnType<typeof useSearchParams>,
  );
}

describe('RefundsView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useRouter).mockReturnValue({
      replace: vi.fn(),
    } as unknown as ReturnType<typeof useRouter>);
    vi.mocked(usePathname).mockReturnValue('/refunds');
    vi.mocked(useCards).mockReturnValue({
      data: [card],
      isLoading: false,
    } as unknown as ReturnType<typeof useCards>);
    vi.mocked(useExpenses).mockReturnValue({
      data: [expense],
      isLoading: false,
    } as unknown as ReturnType<typeof useExpenses>);
    vi.mocked(useRefunds).mockReturnValue({
      data: [refund],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useRefunds>);
    mockParams();
  });

  it('requests refunds with the filters mapped from the URL', () => {
    mockParams({ card_id: card.id, destination: 'CARD', from: '2026-11-01' });

    render(<RefundsView />);

    expect(useRefunds).toHaveBeenCalledWith({
      card_id: card.id,
      expense_id: undefined,
      destination: 'CARD',
      date_from: '2026-11-01',
      date_to: undefined,
    });
  });

  it('renders the refund list with card and expense names', () => {
    render(<RefundsView />);

    expect(screen.getByText('MercadoLibre')).toBeInTheDocument();
    expect(screen.getAllByText(/visa santander/i).length).toBeGreaterThan(0);
    expect(screen.getByText('$30.000')).toBeInTheDocument();
  });

  it('renders skeletons while refunds are loading', () => {
    vi.mocked(useRefunds).mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useRefunds>);

    render(<RefundsView />);

    expect(screen.getAllByTestId('refund-skeleton')).toHaveLength(3);
  });

  it('shows the error state and retries the query', async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    vi.mocked(useRefunds).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    } as unknown as ReturnType<typeof useRefunds>);

    render(<RefundsView />);

    expect(screen.getByText(/error al cargar las devoluciones/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /reintentar/i }));

    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('opens the create form without a refund', async () => {
    const user = userEvent.setup();

    render(<RefundsView />);

    await user.click(screen.getByRole('button', { name: /nueva devolución/i }));

    expect(screen.getByTestId('refund-form-dialog')).toHaveAttribute(
      'data-refund-id',
      '',
    );
  });

  it('opens the edit form with the selected refund', async () => {
    const user = userEvent.setup();

    render(<RefundsView />);

    await user.click(screen.getByRole('button', { name: /editar devolución/i }));

    expect(screen.getByTestId('refund-form-dialog')).toHaveAttribute(
      'data-refund-id',
      refund.id,
    );
  });

  it('opens the delete dialog with the selected refund', async () => {
    const user = userEvent.setup();

    render(<RefundsView />);

    await user.click(screen.getByRole('button', { name: /eliminar devolución/i }));

    expect(screen.getByTestId('refund-delete-dialog')).toHaveAttribute(
      'data-refund-id',
      refund.id,
    );
  });

  it('closes the create form after it reports a change', async () => {
    const user = userEvent.setup();

    render(<RefundsView />);

    await user.click(screen.getByRole('button', { name: /nueva devolución/i }));
    expect(screen.getByTestId('refund-form-dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /cerrar formulario/i }));

    await waitFor(() =>
      expect(screen.queryByTestId('refund-form-dialog')).not.toBeInTheDocument(),
    );
  });
});
