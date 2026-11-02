import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query-keys';
import { refundsService } from '@/services/refunds.service';
import type {
  RefundCreate,
  RefundUpdate,
  RefundRead,
  RefundFilters,
} from '@/types/api.types';

const REFUNDS_STALE_TIME = 30 * 1000; // 30 seconds

/**
 * Invalidates every server-derived view affected by a refund mutation.
 * `expenses.all` covers list, detail and schedule: a PATCH can move the link
 * between expenses or cards, so two schedules may change at once.
 */
function useInvalidateRefundDependents() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.refunds.all });
    queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
  };
}

/**
 * Retrieves the filtered refund list.
 */
export function useRefunds(filters?: RefundFilters, options?: { enabled?: boolean }) {
  return useQuery<RefundRead[]>({
    queryKey: queryKeys.refunds.list(filters),
    queryFn: () => refundsService.list(filters),
    enabled: options?.enabled ?? true,
    staleTime: REFUNDS_STALE_TIME,
    refetchOnWindowFocus: true,
  });
}

/**
 * Retrieves a single refund by id.
 */
export function useRefund(id: string) {
  return useQuery<RefundRead>({
    queryKey: queryKeys.refunds.detail(id),
    queryFn: () => refundsService.getById(id),
    enabled: Boolean(id),
    staleTime: REFUNDS_STALE_TIME,
    refetchOnWindowFocus: true,
  });
}

/**
 * Creates a refund and refreshes refunds, expenses and dashboard.
 */
export function useCreateRefund() {
  const invalidate = useInvalidateRefundDependents();
  return useMutation({
    mutationFn: (data: RefundCreate) => refundsService.create(data),
    onSuccess: invalidate,
  });
}

/**
 * Partially updates a refund and refreshes refunds, expenses and dashboard.
 */
export function useUpdateRefund() {
  const invalidate = useInvalidateRefundDependents();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: RefundUpdate }) =>
      refundsService.update(id, data),
    onSuccess: invalidate,
  });
}

/**
 * Deletes a refund and refreshes refunds, expenses and dashboard.
 */
export function useDeleteRefund() {
  const invalidate = useInvalidateRefundDependents();
  return useMutation({
    mutationFn: (id: string) => refundsService.remove(id),
    onSuccess: invalidate,
  });
}
