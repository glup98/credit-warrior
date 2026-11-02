import { toCents } from '@/lib/formatters';
import type { RefundRead } from '@/types/api.types';

export interface RefundBalance {
  totalCents: number;
  refundedCents: number;
  remainingCents: number;
  isFullyRefunded: boolean;
}

/**
 * Informational balance for the refund form.
 *
 * This is the only client-side arithmetic authorized for refunds
 * (docs/constitution.md §5.1 rule 4): it aggregates already-persisted
 * refund records and subtracts them from the expense total using integer
 * cents. It never gates submission and never overrides the backend, which
 * remains the authority for the refundable cap.
 */
export function computeRefundBalance(
  totalAmount: string,
  refunds: readonly Pick<RefundRead, 'id' | 'amount'>[],
  excludeRefundId?: string,
): RefundBalance {
  const totalCents = toCents(totalAmount);
  const refundedCents = refunds.reduce((acc, refund) => {
    if (excludeRefundId && refund.id === excludeRefundId) {
      return acc;
    }
    return acc + toCents(refund.amount);
  }, 0);

  const remainingCents = Math.max(0, totalCents - refundedCents);

  return {
    totalCents,
    refundedCents,
    remainingCents,
    isFullyRefunded: remainingCents === 0,
  };
}
