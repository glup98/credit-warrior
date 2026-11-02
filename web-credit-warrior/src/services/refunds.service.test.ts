import { describe, it, expect, vi, beforeEach } from 'vitest';
import { apiClient } from './api-client';
import {
  listRefunds,
  getRefund,
  createRefund,
  updateRefund,
  deleteRefund,
  refundsService,
} from './refunds.service';
import type { RefundCreate, RefundRead, RefundUpdate } from '@/types/api.types';

vi.mock('./api-client', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

describe('refunds.service', () => {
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
    vi.clearAllMocks();
  });

  it('lists refunds without filters', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce([mockRefund]);

    const result = await listRefunds();

    expect(apiClient.get).toHaveBeenCalledWith('/api/v1/refunds', undefined);
    expect(result).toEqual([mockRefund]);
  });

  it('lists refunds with every supported filter', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce([mockRefund]);

    await listRefunds({
      card_id: 'card-1',
      expense_id: 'expense-1',
      destination: 'CARD',
      date_from: '2026-11-01',
      date_to: '2026-11-30',
    });

    expect(apiClient.get).toHaveBeenCalledWith('/api/v1/refunds', {
      card_id: 'card-1',
      expense_id: 'expense-1',
      destination: 'CARD',
      date_from: '2026-11-01',
      date_to: '2026-11-30',
    });
  });

  it('gets a refund by id', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce(mockRefund);

    const result = await getRefund('refund-1');

    expect(apiClient.get).toHaveBeenCalledWith('/api/v1/refunds/refund-1');
    expect(result).toEqual(mockRefund);
  });

  it('creates a linked refund', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce(mockRefund);
    const payload: RefundCreate = {
      card_id: 'card-1',
      expense_id: 'expense-1',
      amount: '10000',
      refund_date: '2026-11-05',
      destination: 'EXTERNAL',
      notes: 'Producto no llegó',
    };

    const result = await createRefund(payload);

    expect(apiClient.post).toHaveBeenCalledWith('/api/v1/refunds', payload);
    expect(result).toEqual(mockRefund);
  });

  it('creates a card-level refund without expense', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce(mockRefund);
    const payload: RefundCreate = {
      card_id: 'card-1',
      amount: '5000',
      refund_date: '2026-11-01',
      destination: 'CARD',
    };

    await createRefund(payload);

    expect(apiClient.post).toHaveBeenCalledWith('/api/v1/refunds', payload);
  });

  it('patches only the provided fields', async () => {
    vi.mocked(apiClient.patch).mockResolvedValueOnce(mockRefund);
    const payload: RefundUpdate = { amount: '7500', notes: null };

    await updateRefund('refund-1', payload);

    expect(apiClient.patch).toHaveBeenCalledWith('/api/v1/refunds/refund-1', payload);
  });

  it('unlinks the expense with a null expense_id', async () => {
    vi.mocked(apiClient.patch).mockResolvedValueOnce(mockRefund);

    await updateRefund('refund-1', { expense_id: null });

    expect(apiClient.patch).toHaveBeenCalledWith('/api/v1/refunds/refund-1', {
      expense_id: null,
    });
  });

  it('deletes a refund and resolves undefined for 204', async () => {
    vi.mocked(apiClient.delete).mockResolvedValueOnce(undefined);

    const result = await deleteRefund('refund-1');

    expect(apiClient.delete).toHaveBeenCalledWith('/api/v1/refunds/refund-1');
    expect(result).toBeUndefined();
  });

  it('exposes the service object with the expected operations', () => {
    expect(refundsService.list).toBe(listRefunds);
    expect(refundsService.getById).toBe(getRefund);
    expect(refundsService.create).toBe(createRefund);
    expect(refundsService.update).toBe(updateRefund);
    expect(refundsService.remove).toBe(deleteRefund);
  });
});
