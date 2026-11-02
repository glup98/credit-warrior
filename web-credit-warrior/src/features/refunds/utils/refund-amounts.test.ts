import { describe, it, expect } from 'vitest';
import { computeRefundBalance } from './refund-amounts';
import type { RefundRead } from '@/types/api.types';

function makeRefund(id: string, amount: string): RefundRead {
  return {
    id,
    card_id: 'card-1',
    expense_id: 'expense-1',
    amount,
    refund_date: '2026-11-05',
    destination: 'CARD',
    notes: null,
    created_at: '2026-11-05T10:00:00Z',
    updated_at: '2026-11-05T10:00:00Z',
  };
}

describe('computeRefundBalance', () => {
  it('computes the balance for CLP amounts', () => {
    const result = computeRefundBalance('100000', [
      makeRefund('r1', '30000'),
      makeRefund('r2', '20000'),
    ]);

    expect(result.totalCents).toBe(10_000_000);
    expect(result.refundedCents).toBe(5_000_000);
    expect(result.remainingCents).toBe(5_000_000);
    expect(result.isFullyRefunded).toBe(false);
  });

  it('computes the balance for USD amounts', () => {
    const result = computeRefundBalance('120.00', [makeRefund('r1', '20.00')]);

    expect(result.totalCents).toBe(12_000);
    expect(result.refundedCents).toBe(2_000);
    expect(result.remainingCents).toBe(10_000);
  });

  it('returns the full total when there are no refunds', () => {
    const result = computeRefundBalance('100000', []);

    expect(result.refundedCents).toBe(0);
    expect(result.remainingCents).toBe(10_000_000);
    expect(result.isFullyRefunded).toBe(false);
  });

  it('excludes the refund being edited from the sum', () => {
    const result = computeRefundBalance(
      '100000',
      [makeRefund('r1', '30000'), makeRefund('r2', '20000')],
      'r1',
    );

    expect(result.refundedCents).toBe(2_000_000);
    expect(result.remainingCents).toBe(8_000_000);
  });

  it('never returns a negative remaining when refunds exceed the total', () => {
    const result = computeRefundBalance('10000', [makeRefund('r1', '12000')]);

    expect(result.remainingCents).toBe(0);
    expect(result.refundedCents).toBe(1_200_000);
    expect(result.isFullyRefunded).toBe(true);
  });

  it('flags a fully refunded expense', () => {
    const result = computeRefundBalance('50000', [makeRefund('r1', '50000')]);

    expect(result.remainingCents).toBe(0);
    expect(result.isFullyRefunded).toBe(true);
  });

  it('ignores invalid refund amounts defensively', () => {
    const result = computeRefundBalance('100000', [makeRefund('r1', 'not-a-number')]);

    expect(result.refundedCents).toBe(0);
    expect(result.remainingCents).toBe(10_000_000);
  });
});
