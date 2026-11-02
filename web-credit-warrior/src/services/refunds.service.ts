import { apiClient } from './api-client';
import type {
  RefundCreate,
  RefundUpdate,
  RefundRead,
  RefundFilters,
} from '@/types/api.types';

/**
 * Lists refunds ordered by refund_date DESC and created_at DESC.
 * All filters are optional; the backend returns every refund when none is provided.
 */
export async function listRefunds(filters?: RefundFilters): Promise<RefundRead[]> {
  return apiClient.get<RefundRead[]>('/api/v1/refunds', filters as Record<string, unknown>);
}

/**
 * Retrieves a single refund by unique identifier.
 */
export async function getRefund(id: string): Promise<RefundRead> {
  return apiClient.get<RefundRead>(`/api/v1/refunds/${id}`);
}

/**
 * Creates a refund, optionally linked to an expense.
 */
export async function createRefund(data: RefundCreate): Promise<RefundRead> {
  return apiClient.post<RefundRead>('/api/v1/refunds', data);
}

/**
 * Partially updates a refund. The backend revalidates every rule.
 */
export async function updateRefund(id: string, data: RefundUpdate): Promise<RefundRead> {
  return apiClient.patch<RefundRead>(`/api/v1/refunds/${id}`, data);
}

/**
 * Deletes a refund. Returns 204 No Content.
 */
export async function deleteRefund(id: string): Promise<void> {
  return apiClient.delete<void>(`/api/v1/refunds/${id}`);
}

export const refundsService = {
  list: listRefunds,
  getById: getRefund,
  create: createRefund,
  update: updateRefund,
  remove: deleteRefund,
};
