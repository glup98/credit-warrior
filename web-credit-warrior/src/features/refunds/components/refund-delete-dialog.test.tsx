import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RefundDeleteDialog } from './refund-delete-dialog';
import { useDeleteRefund } from '@/hooks/queries/use-refunds';
import { toast } from 'sonner';
import { ApiError } from '@/services/api-client';
import type { CardRead, RefundRead } from '@/types/api.types';

vi.mock('@/hooks/queries/use-refunds', () => ({
  useDeleteRefund: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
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

const refund: RefundRead = {
  id: '77777777-7777-4777-a777-777777777771',
  card_id: card.id,
  expense_id: '33333333-3333-4333-8333-333333333333',
  amount: '30000',
  refund_date: '2026-11-05',
  destination: 'EXTERNAL',
  notes: 'Producto no llegó',
  created_at: '2026-11-05T10:00:00Z',
  updated_at: '2026-11-05T10:00:00Z',
};

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe('RefundDeleteDialog', () => {
  let queryClient: QueryClient;
  let mutateAsync: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    mutateAsync = vi.fn().mockResolvedValue(undefined);
    vi.mocked(useDeleteRefund).mockReturnValue({
      mutateAsync,
      isPending: false,
    } as unknown as ReturnType<typeof useDeleteRefund>);
  });

  it('identifies the refund before deleting', () => {
    render(
      <RefundDeleteDialog refund={refund} card={card} open onOpenChange={vi.fn()} />,
      { wrapper: createWrapper(queryClient) },
    );

    expect(screen.getByText(/\$30\.000/)).toBeInTheDocument();
    expect(screen.getByText(/visa santander/i)).toBeInTheDocument();
    expect(screen.getByText(/5 nov 2026/i)).toBeInTheDocument();
    expect(screen.getByText(/externo/i)).toBeInTheDocument();
  });

  it('deletes the refund and closes on success', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onSuccess = vi.fn();

    render(
      <RefundDeleteDialog
        refund={refund}
        card={card}
        open
        onOpenChange={onOpenChange}
        onSuccess={onSuccess}
      />,
      { wrapper: createWrapper(queryClient) },
    );

    await user.click(screen.getByRole('button', { name: /eliminar devolución/i }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith(refund.id));
    expect(toast.success).toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('notifies and closes when the refund no longer exists', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    mutateAsync.mockRejectedValueOnce(new ApiError(404, 'Refund not found'));

    render(
      <RefundDeleteDialog refund={refund} card={card} open onOpenChange={onOpenChange} />,
      { wrapper: createWrapper(queryClient) },
    );

    await user.click(screen.getByRole('button', { name: /eliminar devolución/i }));

    await waitFor(() => expect(toast.info).toHaveBeenCalled());
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('shows an error toast on unexpected failures', async () => {
    const user = userEvent.setup();
    mutateAsync.mockRejectedValueOnce(new Error('network down'));

    render(
      <RefundDeleteDialog refund={refund} card={card} open onOpenChange={vi.fn()} />,
      { wrapper: createWrapper(queryClient) },
    );

    await user.click(screen.getByRole('button', { name: /eliminar devolución/i }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });
});
