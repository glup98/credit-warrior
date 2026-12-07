import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RefundFormDialog } from './refund-form-dialog';
import { useCards } from '@/hooks/queries/use-cards';
import { useExpenses } from '@/hooks/queries/use-expenses';
import {
  useRefunds,
  useCreateRefund,
  useUpdateRefund,
} from '@/hooks/queries/use-refunds';
import { useMediaQuery } from '@/hooks/use-media-query';
import { toast } from 'sonner';
import { ApiError } from '@/services/api-client';
import type { CardRead, ExpenseRead, RefundRead } from '@/types/api.types';

vi.mock('@/hooks/queries/use-cards', () => ({
  useCards: vi.fn(),
}));

vi.mock('@/hooks/queries/use-expenses', () => ({
  useExpenses: vi.fn(),
}));

vi.mock('@/hooks/queries/use-refunds', () => ({
  useRefunds: vi.fn(),
  useCreateRefund: vi.fn(),
  useUpdateRefund: vi.fn(),
}));

vi.mock('@/hooks/use-media-query', () => ({
  useMediaQuery: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

const clpCard: CardRead = {
  id: '99999999-9999-4999-a999-999999999991',
  name: 'Visa Santander',
  last_four_digits: '1234',
  currency: 'CLP',
  closing_day: 25,
  due_day: 10,
  default_monthly_fee: '0',
  is_active: true,
  created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z',
};

const usdCard: CardRead = {
  id: '99999999-9999-4999-a999-999999999992',
  name: 'Visa Internacional',
  last_four_digits: '5678',
  currency: 'USD',
  closing_day: 20,
  due_day: 5,
  default_monthly_fee: '0',
  is_active: true,
  created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z',
};

const expense: ExpenseRead = {
  id: '88888888-8888-4888-a888-888888888881',
  card_id: '99999999-9999-4999-a999-999999999991',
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

const usdExpense: ExpenseRead = {
  ...expense,
  id: '88888888-8888-4888-a888-888888888882',
  card_id: '99999999-9999-4999-a999-999999999992',
  description: 'Kindle',
  total_amount: '120.00',
};

function makeRefund(overrides: Partial<RefundRead> = {}): RefundRead {
  return {
    id: '77777777-7777-4777-a777-777777777771',
    card_id: '99999999-9999-4999-a999-999999999991',
    expense_id: '88888888-8888-4888-a888-888888888881',
    amount: '30000',
    refund_date: '2026-11-05',
    destination: 'CARD',
    notes: 'Devolución parcial',
    created_at: '2026-11-05T10:00:00Z',
    updated_at: '2026-11-05T10:00:00Z',
    ...overrides,
  };
}

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe('RefundFormDialog', () => {
  let queryClient: QueryClient;
  let createMutate: ReturnType<typeof vi.fn>;
  let updateMutate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

    createMutate = vi.fn().mockResolvedValue(makeRefund());
    updateMutate = vi.fn().mockResolvedValue(makeRefund());

    vi.mocked(useMediaQuery).mockReturnValue(true);
    vi.mocked(useCards).mockReturnValue({
      data: [clpCard, usdCard],
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useCards>);
    vi.mocked(useExpenses).mockReturnValue({
      data: [expense, usdExpense],
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useExpenses>);
    vi.mocked(useRefunds).mockReturnValue({
      data: [],
      isLoading: false,
    } as unknown as ReturnType<typeof useRefunds>);
    vi.mocked(useCreateRefund).mockReturnValue({
      mutateAsync: createMutate,
      isPending: false,
    } as unknown as ReturnType<typeof useCreateRefund>);
    vi.mocked(useUpdateRefund).mockReturnValue({
      mutateAsync: updateMutate,
      isPending: false,
    } as unknown as ReturnType<typeof useUpdateRefund>);
  });

  it('does not render when closed', () => {
    render(<RefundFormDialog open={false} onOpenChange={vi.fn()} />, {
      wrapper: createWrapper(queryClient),
    });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('scrolls the form body inside the capped drawer panel on mobile', () => {
    vi.mocked(useMediaQuery).mockReturnValue(false);

    render(<RefundFormDialog open={true} onOpenChange={vi.fn()} />, {
      wrapper: createWrapper(queryClient),
    });

    // The panel is height-capped but never scrolls itself: Vaul treats any
    // touch on its Content as a drag-to-close gesture, not a scroll.
    const panel = screen.getByRole('dialog');
    expect(panel).toHaveClass('max-h-[92dvh]');
    expect(panel).not.toHaveClass('overflow-y-auto');

    // The form lives inside an internal scrollable region.
    const scrollRegion = panel.querySelector<HTMLElement>('div.overflow-y-auto');
    expect(scrollRegion).not.toBeNull();
    expect(scrollRegion?.querySelector('form')).not.toBeNull();
  });

  it('shows both destinations with their consequence and no default selection', () => {
    render(<RefundFormDialog open onOpenChange={vi.fn()} />, {
      wrapper: createWrapper(queryClient),
    });

    expect(
      screen.getByRole('radio', { name: /saldo a favor en la tarjeta.*reduce la deuda de la tarjeta/i }),
    ).not.toBeChecked();
    expect(
      screen.getByRole('radio', { name: /a mi cuenta o efectivo.*no reduce la deuda de la tarjeta/i }),
    ).not.toBeChecked();
  });

  it('locks card and expense when opened from an expense', () => {
    render(<RefundFormDialog open onOpenChange={vi.fn()} expense={expense} />, {
      wrapper: createWrapper(queryClient),
    });

    expect(screen.getByLabelText(/^tarjeta/i)).toBeDisabled();
    const expenseSelect = screen.getByLabelText(/^compra/i);
    expect(expenseSelect).toBeDisabled();
    expect(expenseSelect).toHaveValue('88888888-8888-4888-a888-888888888881');
    expect(screen.getByRole('option', { name: /mercado/i })).toBeInTheDocument();
  });

  it('shows the informative balance in CLP and flags a fully refunded expense', () => {
    vi.mocked(useRefunds).mockReturnValue({
      data: [makeRefund()],
      isLoading: false,
    } as unknown as ReturnType<typeof useRefunds>);

    const { unmount } = render(
      <RefundFormDialog open onOpenChange={vi.fn()} expense={expense} />,
      { wrapper: createWrapper(queryClient) },
    );

    expect(screen.getByTestId('refund-balance')).toHaveTextContent(
      'Devuelto $30.000 de $100.000 · Disponible $70.000',
    );

    unmount();

    vi.mocked(useRefunds).mockReturnValue({
      data: [makeRefund({ amount: '100000' })],
      isLoading: false,
    } as unknown as ReturnType<typeof useRefunds>);

    render(<RefundFormDialog open onOpenChange={vi.fn()} expense={expense} />, {
      wrapper: createWrapper(queryClient),
    });

    expect(screen.getByText(/compra totalmente devuelta/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /registrar devolución/i })).toBeDisabled();
  });

  it('shows the balance in USD with two decimals', () => {
    vi.mocked(useRefunds).mockReturnValue({
      data: [
        makeRefund({
          id: '77777777-7777-4777-a777-777777777772',
          card_id: '99999999-9999-4999-a999-999999999992',
          expense_id: '88888888-8888-4888-a888-888888888882',
          amount: '20.00',
        }),
      ],
      isLoading: false,
    } as unknown as ReturnType<typeof useRefunds>);

    render(<RefundFormDialog open onOpenChange={vi.fn()} expense={usdExpense} />, {
      wrapper: createWrapper(queryClient),
    });

    expect(screen.getByTestId('refund-balance')).toHaveTextContent(
      'Devuelto US$20.00 de US$120.00 · Disponible US$100.00',
    );
  });

  it('clears the selected expense when the card changes', async () => {
    const user = userEvent.setup();

    render(<RefundFormDialog open onOpenChange={vi.fn()} />, {
      wrapper: createWrapper(queryClient),
    });

    await user.selectOptions(screen.getByLabelText(/^tarjeta/i), '99999999-9999-4999-a999-999999999991');
    await user.selectOptions(screen.getByLabelText(/^compra/i), '88888888-8888-4888-a888-888888888881');
    expect(screen.getByLabelText(/^compra/i)).toHaveValue('88888888-8888-4888-a888-888888888881');

    await user.selectOptions(screen.getByLabelText(/^tarjeta/i), '99999999-9999-4999-a999-999999999992');

    expect(screen.getByLabelText(/^compra/i)).toHaveValue('');
    expect(screen.getByRole('option', { name: /kindle/i })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /mercado/i })).not.toBeInTheDocument();
  });

  it('creates a card-level EXTERNAL refund and closes on success', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onSuccess = vi.fn();

    render(
      <RefundFormDialog open onOpenChange={onOpenChange} onSuccess={onSuccess} />,
      { wrapper: createWrapper(queryClient) },
    );

    await user.selectOptions(screen.getByLabelText(/^tarjeta/i), '99999999-9999-4999-a999-999999999991');
    await user.click(screen.getByRole('radio', { name: /a mi cuenta o efectivo/i }));
    await user.type(screen.getByLabelText(/monto devuelto/i), '10000');
    fireEvent.change(screen.getByLabelText(/fecha en que volvió el dinero/i), {
      target: { value: '2026-11-05' },
    });
    await user.click(screen.getByRole('button', { name: /registrar devolución/i }));

    await waitFor(() =>
      expect(createMutate).toHaveBeenCalledWith({
        card_id: '99999999-9999-4999-a999-999999999991',
        expense_id: null,
        amount: '10000',
        refund_date: '2026-11-05',
        destination: 'EXTERNAL',
        notes: null,
      }),
    );
    expect(toast.success).toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('sends only dirty fields when editing', async () => {
    const user = userEvent.setup();
    const refund = makeRefund();

    render(
      <RefundFormDialog open onOpenChange={vi.fn()} refund={refund} />,
      { wrapper: createWrapper(queryClient) },
    );

    const amountInput = screen.getByLabelText(/monto devuelto/i);
    await user.clear(amountInput);
    await user.type(amountInput, '7500');
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }));

    await waitFor(() =>
      expect(updateMutate).toHaveBeenCalledWith({
        id: '77777777-7777-4777-a777-777777777771',
        data: { amount: '7500' },
      }),
    );
  });

  it('maps a 422 validation error to the amount field', async () => {
    const user = userEvent.setup();
    createMutate.mockRejectedValueOnce(
      new ApiError(422, [
        { loc: ['body', 'amount'], msg: 'El monto debe ser mayor a 0', type: 'value_error' },
      ]),
    );

    render(<RefundFormDialog open onOpenChange={vi.fn()} />, {
      wrapper: createWrapper(queryClient),
    });

    await user.selectOptions(screen.getByLabelText(/^tarjeta/i), '99999999-9999-4999-a999-999999999991');
    await user.click(screen.getByRole('radio', { name: /saldo a favor/i }));
    await user.type(screen.getByLabelText(/monto devuelto/i), '1000');
    fireEvent.change(screen.getByLabelText(/fecha en que volvió el dinero/i), {
      target: { value: '2026-11-05' },
    });
    await user.click(screen.getByRole('button', { name: /registrar devolución/i }));

    expect(await screen.findByText('El monto debe ser mayor a 0')).toBeInTheDocument();
  });

  it('closes and notifies when the refund no longer exists (404)', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    updateMutate.mockRejectedValueOnce(new ApiError(404, 'Refund not found'));

    render(
      <RefundFormDialog open onOpenChange={onOpenChange} refund={makeRefund()} />,
      { wrapper: createWrapper(queryClient) },
    );

    const amountInput = screen.getByLabelText(/monto devuelto/i);
    await user.clear(amountInput);
    await user.type(amountInput, '7500');
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }));

    await waitFor(() => expect(toast.info).toHaveBeenCalled());
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
