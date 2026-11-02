import { describe, it, expect } from 'vitest';
import {
  refundCreateSchema,
  refundUpdateSchema,
  refundDestinationSchema,
  isRefundDateValidForExpense,
} from './refund.schema';

describe('Refund Schemas', () => {
  const validCard = '99999999-9999-4999-a999-999999999999';
  const validExpense = '88888888-8888-4888-a888-888888888888';

  const validCreate = {
    card_id: validCard,
    expense_id: validExpense,
    amount: '10000',
    refund_date: '2026-11-05',
    destination: 'EXTERNAL' as const,
    notes: 'Producto no llegó',
  };

  describe('refundDestinationSchema', () => {
    it('accepts CARD and EXTERNAL', () => {
      expect(refundDestinationSchema.parse('CARD')).toBe('CARD');
      expect(refundDestinationSchema.parse('EXTERNAL')).toBe('EXTERNAL');
    });

    it('rejects any other destination', () => {
      expect(() => refundDestinationSchema.parse('BANK')).toThrow();
    });
  });

  describe('refundCreateSchema', () => {
    it('accepts a fully specified refund', () => {
      const parsed = refundCreateSchema.parse(validCreate);
      expect(parsed.amount).toBe('10000');
      expect(parsed.destination).toBe('EXTERNAL');
      expect(parsed.notes).toBe('Producto no llegó');
    });

    it('accepts a card-level refund without expense or notes', () => {
      const parsed = refundCreateSchema.parse({
        card_id: validCard,
        amount: '5000',
        refund_date: '2026-11-01',
        destination: 'CARD',
      });
      expect(parsed.expense_id).toBeUndefined();
      expect(parsed.notes).toBeUndefined();
    });

    it('accepts a null expense_id as an explicit unlink', () => {
      const parsed = refundCreateSchema.parse({ ...validCreate, expense_id: null });
      expect(parsed.expense_id).toBeNull();
    });

    it('accepts a null notes value', () => {
      const parsed = refundCreateSchema.parse({ ...validCreate, notes: null });
      expect(parsed.notes).toBeNull();
    });

    it('rejects a missing card_id', () => {
      const rest: Record<string, unknown> = { ...validCreate };
      delete rest.card_id;
      expect(() => refundCreateSchema.parse(rest)).toThrow();
    });

    it('rejects a non-uuid card_id', () => {
      expect(() => refundCreateSchema.parse({ ...validCreate, card_id: 'not-a-uuid' })).toThrow();
    });

    it('rejects a non-uuid expense_id', () => {
      expect(() =>
        refundCreateSchema.parse({ ...validCreate, expense_id: 'not-a-uuid' }),
      ).toThrow();
    });

    it('rejects a missing destination', () => {
      const rest: Record<string, unknown> = { ...validCreate };
      delete rest.destination;
      expect(() => refundCreateSchema.parse(rest)).toThrow();
    });

    it('rejects amount "0"', () => {
      expect(() => refundCreateSchema.parse({ ...validCreate, amount: '0' })).toThrow();
    });

    it('rejects negative amounts', () => {
      expect(() => refundCreateSchema.parse({ ...validCreate, amount: '-100' })).toThrow();
    });

    it('rejects more than two decimals', () => {
      expect(() => refundCreateSchema.parse({ ...validCreate, amount: '1000.001' })).toThrow();
    });

    it('rejects comma decimal separators', () => {
      expect(() => refundCreateSchema.parse({ ...validCreate, amount: '1000,50' })).toThrow();
    });

    it('accepts two decimals and one decimal', () => {
      expect(refundCreateSchema.parse({ ...validCreate, amount: '1000.60' }).amount).toBe('1000.60');
      expect(refundCreateSchema.parse({ ...validCreate, amount: '1000.6' }).amount).toBe('1000.6');
    });

    it('accepts "0.4" and lets the server normalize the CLP quantum', () => {
      const parsed = refundCreateSchema.parse({ ...validCreate, amount: '0.4' });
      expect(parsed.amount).toBe('0.4');
    });

    it('rejects an invalid refund_date format', () => {
      expect(() =>
        refundCreateSchema.parse({ ...validCreate, refund_date: '05-11-2026' }),
      ).toThrow();
    });

    it('rejects notes longer than 2000 characters', () => {
      expect(() =>
        refundCreateSchema.parse({ ...validCreate, notes: 'a'.repeat(2001) }),
      ).toThrow();
    });

    it('accepts notes with exactly 2000 characters', () => {
      const parsed = refundCreateSchema.parse({ ...validCreate, notes: 'a'.repeat(2000) });
      expect(parsed.notes).toHaveLength(2000);
    });

    it('rejects unknown properties (extra="forbid")', () => {
      expect(() =>
        refundCreateSchema.parse({ ...validCreate, is_active: true }),
      ).toThrow();
    });
  });

  describe('refundUpdateSchema', () => {
    it('accepts a single modified field', () => {
      const parsed = refundUpdateSchema.parse({ amount: '7500' });
      expect(parsed.amount).toBe('7500');
    });

    it('accepts expense_id null to unlink', () => {
      const parsed = refundUpdateSchema.parse({ expense_id: null });
      expect(parsed.expense_id).toBeNull();
    });

    it('accepts notes null to clear them', () => {
      const parsed = refundUpdateSchema.parse({ notes: null });
      expect(parsed.notes).toBeNull();
    });

    it('rejects an empty payload', () => {
      expect(() => refundUpdateSchema.parse({})).toThrow();
    });

    it('rejects unknown properties', () => {
      expect(() => refundUpdateSchema.parse({ amount: '7500', foo: 'bar' })).toThrow();
    });

    it('rejects an invalid amount when present', () => {
      expect(() => refundUpdateSchema.parse({ amount: '0' })).toThrow();
    });
  });

  describe('isRefundDateValidForExpense', () => {
    it('accepts the same day as the purchase', () => {
      expect(isRefundDateValidForExpense('2026-10-16', '2026-10-16')).toBe(true);
    });

    it('accepts a later date', () => {
      expect(isRefundDateValidForExpense('2026-11-05', '2026-10-16')).toBe(true);
    });

    it('rejects an earlier date', () => {
      expect(isRefundDateValidForExpense('2026-10-15', '2026-10-16')).toBe(false);
    });

    it('accepts any date when there is no linked expense', () => {
      expect(isRefundDateValidForExpense('2026-10-15', null)).toBe(true);
      expect(isRefundDateValidForExpense('2026-10-15', undefined)).toBe(true);
    });
  });
});
