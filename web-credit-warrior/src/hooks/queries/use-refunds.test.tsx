import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query-keys';
import {
  useRefunds,
  useRefund,
  useCreateRefund,
  useUpdateRefund,
  useDeleteRefund,
} from './use-refunds';
import { refundsService } from '@/services/refunds.service';
import type { RefundCreate, RefundRead, RefundUpdate } from '@/types/api.types';

vi.mock('@/services/refunds.service', () => ({
  listRefunds: vi.fn(),
  getRefund: vi.fn(),
  createRefund: vi.fn(),
  updateRefund: vi.fn(),
  deleteRefund: vi.fn(),
  refundsService: {
    list: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
}));

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: Infinity,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

function createWrapper(queryClient: QueryClient) {
  return function QueryWrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe('use-refunds query hooks and mutations', () => {
  let queryClient: QueryClient;

  const mockRefund: RefundRead = {
    id: 'refund-1',
    card_id: 'card-1',
    expense_id: 'expense-1',
    amount: '10000',
    refund_date: '2026-11-05',
    destination: 'EXTERNAL',
    notes: 'Producto no llegó',
    created_at: '2026-11-05T10:00:00Z',
    updated_at: '2026-11-05T10:00:00Z',
  };

  beforeEach(() => {
    queryClient = createTestQueryClient();
    vi.clearAllMocks();
  });

  describe('Query keys', () => {
    it('generates hierarchical refund keys', () => {
      expect(queryKeys.refunds.all).toEqual(['refunds']);
      expect(queryKeys.refunds.list({ card_id: 'card-1' })).toEqual([
        'refunds',
        'list',
        { card_id: 'card-1' },
      ]);
      expect(queryKeys.refunds.detail('refund-1')).toEqual(['refunds', 'detail', 'refund-1']);
    });

    it('uses an empty filter object when no filters are provided', () => {
      expect(queryKeys.refunds.list()).toEqual(['refunds', 'list', {}]);
    });
  });

  describe('useRefunds', () => {
    it('fetches the refund list with filters', async () => {
      vi.mocked(refundsService.list).mockResolvedValueOnce([mockRefund]);

      const { result } = renderHook(() => useRefunds({ expense_id: 'expense-1' }), {
        wrapper: createWrapper(queryClient),
      });

      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      expect(refundsService.list).toHaveBeenCalledWith({ expense_id: 'expense-1' });
      expect(result.current.data).toEqual([mockRefund]);
    });

    it('fetches the refund list without filters', async () => {
      vi.mocked(refundsService.list).mockResolvedValueOnce([mockRefund]);

      const { result } = renderHook(() => useRefunds(), {
        wrapper: createWrapper(queryClient),
      });

      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      expect(refundsService.list).toHaveBeenCalledWith(undefined);
    });
  });

  describe('useRefund', () => {
    it('fetches a single refund by id', async () => {
      vi.mocked(refundsService.getById).mockResolvedValueOnce(mockRefund);

      const { result } = renderHook(() => useRefund('refund-1'), {
        wrapper: createWrapper(queryClient),
      });

      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      expect(refundsService.getById).toHaveBeenCalledWith('refund-1');
      expect(result.current.data).toEqual(mockRefund);
    });

    it('does not execute the query with an empty id', () => {
      renderHook(() => useRefund(''), {
        wrapper: createWrapper(queryClient),
      });

      expect(refundsService.getById).not.toHaveBeenCalled();
    });
  });

  describe('useCreateRefund', () => {
    it('creates a refund and invalidates refunds, expenses and dashboard', async () => {
      vi.mocked(refundsService.create).mockResolvedValueOnce(mockRefund);
      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
      const payload: RefundCreate = {
        card_id: 'card-1',
        expense_id: 'expense-1',
        amount: '10000',
        refund_date: '2026-11-05',
        destination: 'EXTERNAL',
      };

      const { result } = renderHook(() => useCreateRefund(), {
        wrapper: createWrapper(queryClient),
      });

      await result.current.mutateAsync(payload);

      expect(refundsService.create).toHaveBeenCalledWith(payload);
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.refunds.all });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.expenses.all });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.dashboard.all });
    });
  });

  describe('useUpdateRefund', () => {
    it('patches a refund and invalidates refunds, expenses and dashboard', async () => {
      vi.mocked(refundsService.update).mockResolvedValueOnce(mockRefund);
      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
      const data: RefundUpdate = { amount: '7500', expense_id: null };

      const { result } = renderHook(() => useUpdateRefund(), {
        wrapper: createWrapper(queryClient),
      });

      await result.current.mutateAsync({ id: 'refund-1', data });

      expect(refundsService.update).toHaveBeenCalledWith('refund-1', data);
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.refunds.all });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.expenses.all });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.dashboard.all });
    });
  });

  describe('useDeleteRefund', () => {
    it('deletes a refund and invalidates refunds, expenses and dashboard', async () => {
      vi.mocked(refundsService.remove).mockResolvedValueOnce(undefined);
      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

      const { result } = renderHook(() => useDeleteRefund(), {
        wrapper: createWrapper(queryClient),
      });

      await result.current.mutateAsync('refund-1');

      expect(refundsService.remove).toHaveBeenCalledWith('refund-1');
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.refunds.all });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.expenses.all });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.dashboard.all });
    });
  });
});
