import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ExpenseRefundsBlock } from './expense-refunds-block';
import { useRefunds } from '@/hooks/queries/use-refunds';
import type { ExpenseRead, RefundRead } from '@/types/api.types';

vi.mock('@/hooks/queries/use-refunds', () => ({
  useRefunds: vi.fn(),
}));

const expense: ExpenseRead = {
  id: '11111111-1111-4111-8111-111111111111',
  card_id: '22222222-2222-4222-8222-222222222222',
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

function makeRefund(overrides: Partial<RefundRead> = {}): RefundRead {
  return {
    id: '77777777-7777-4777-a777-777777777771',
    card_id: expense.card_id,
    expense_id: expense.id,
    amount: '30000',
    refund_date: '2026-11-05',
    destination: 'CARD',
    notes: 'Devolución parcial',
    created_at: '2026-11-05T10:00:00Z',
    updated_at: '2026-11-05T10:00:00Z',
    ...overrides,
  };
}

function mockRefunds(overrides: Record<string, unknown>) {
  vi.mocked(useRefunds).mockReturnValue({
    data: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    ...overrides,
  } as unknown as ReturnType<typeof useRefunds>);
}

describe('ExpenseRefundsBlock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a loading status while refunds are being fetched', () => {
    mockRefunds({ data: undefined, isLoading: true });

    render(
      <ExpenseRefundsBlock expense={expense} currency="CLP" onRegister={vi.fn()} />,
    );

    expect(screen.getByRole('status')).toHaveTextContent(/cargando devoluciones/i);
  });

  it('shows an error state and retries the query', async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mockRefunds({ isError: true, refetch });

    render(
      <ExpenseRefundsBlock expense={expense} currency="CLP" onRegister={vi.fn()} />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      /no se pudieron cargar las devoluciones/i,
    );

    await user.click(screen.getByRole('button', { name: /reintentar/i }));

    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('shows the empty state and the full available balance', () => {
    mockRefunds({ data: [] });

    render(
      <ExpenseRefundsBlock expense={expense} currency="CLP" onRegister={vi.fn()} />,
    );

    expect(screen.getByText(/sin devoluciones registradas/i)).toBeInTheDocument();
    expect(screen.getByTestId('expense-refund-balance')).toHaveTextContent(
      'Devuelto $0 de $100.000 · Disponible $100.000',
    );
    expect(screen.getByRole('button', { name: /registrar devolución/i })).toBeEnabled();
  });

  it('lists each refund with destination, date, notes and positive amount', () => {
    mockRefunds({
      data: [
        makeRefund(),
        makeRefund({
          id: '77777777-7777-4777-a777-777777777772',
          amount: '20000',
          destination: 'EXTERNAL',
          refund_date: '2026-11-10',
          notes: null,
        }),
      ],
    });

    render(
      <ExpenseRefundsBlock expense={expense} currency="CLP" onRegister={vi.fn()} />,
    );

    expect(screen.getByText('Tarjeta')).toBeInTheDocument();
    expect(screen.getByText('Externo')).toBeInTheDocument();
    expect(screen.getByText('$30.000')).toBeInTheDocument();
    expect(screen.getByText('$20.000')).toBeInTheDocument();
    expect(screen.getByText('5 nov 2026')).toBeInTheDocument();
    expect(screen.getByText('Devolución parcial')).toBeInTheDocument();
    expect(screen.getByTestId('expense-refund-balance')).toHaveTextContent(
      'Devuelto $50.000 de $100.000 · Disponible $50.000',
    );
    expect(screen.queryByText(/no se aplican a las cuotas/i)).not.toBeInTheDocument();
  });

  it('explains that CARD credits are card-level when only CARD refunds exist', () => {
    mockRefunds({ data: [makeRefund()] });

    render(
      <ExpenseRefundsBlock expense={expense} currency="CLP" onRegister={vi.fn()} />,
    );

    expect(screen.getByText(/no se aplican a las cuotas de esta compra/i)).toBeInTheDocument();
  });

  it('flags a fully refunded expense and disables the action', () => {
    mockRefunds({ data: [makeRefund({ amount: '100000' })] });

    render(
      <ExpenseRefundsBlock expense={expense} currency="CLP" onRegister={vi.fn()} />,
    );

    expect(screen.getByText(/compra totalmente devuelta/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /registrar devolución/i })).toBeDisabled();
  });

  it('forwards the expense when the user chooses to register a refund', async () => {
    const user = userEvent.setup();
    const onRegister = vi.fn();
    mockRefunds({ data: [] });

    render(
      <ExpenseRefundsBlock expense={expense} currency="CLP" onRegister={onRegister} />,
    );

    await user.click(screen.getByRole('button', { name: /registrar devolución/i }));

    expect(onRegister).toHaveBeenCalledWith(expense);
  });
});
