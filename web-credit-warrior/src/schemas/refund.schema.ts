import { z } from 'zod';
import { toCents } from '@/lib/formatters';

/**
 * Strict decimal string: no sign, no exponent, no thousands separators,
 * and at most two decimals to match the backend payload contract.
 */
export const refundDecimalStringRegex = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Refund destination. CARD reduces card debt; EXTERNAL is cash received outside the card.
 */
export const refundDestinationSchema = z.enum(['CARD', 'EXTERNAL'], {
  errorMap: () => ({ message: 'Selecciona a dónde volvió el dinero' }),
});

const amountSchema = z
  .string({
    required_error: 'Ingresa el monto de la devolución',
    invalid_type_error: 'El monto debe ser texto',
  })
  .regex(refundDecimalStringRegex, 'Ingresa un monto válido (máximo 2 decimales)')
  .refine((value) => toCents(value) > 0, 'El monto debe ser mayor a 0');

const refundDateSchema = z
  .string({ required_error: 'Ingresa la fecha de la devolución' })
  .regex(ISO_DATE_REGEX, 'Formato de fecha requerido: YYYY-MM-DD');

/**
 * Refund creation payload. Mirrors RefundCreate with `extra="forbid"`.
 * Amount remains a positive decimal string; the backend normalizes it to the currency quantum.
 */
export const refundCreateSchema = z
  .object({
    card_id: z.string().uuid('Selecciona una tarjeta válida'),
    expense_id: z.string().uuid('Identificador de compra inválido').nullable().optional(),
    amount: amountSchema,
    refund_date: refundDateSchema,
    destination: refundDestinationSchema,
    notes: z
      .string()
      .max(2000, 'Máximo 2000 caracteres')
      .nullable()
      .optional(),
  })
  .strict();

/**
 * Partial refund update payload. Mirrors RefundUpdate: every field is optional,
 * but at least one must be present. `expense_id: null` unlinks, `notes: null` clears.
 */
export const refundUpdateSchema = refundCreateSchema
  .partial()
  .strict()
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'Debes modificar al menos un campo',
  });

export type RefundCreateInput = z.infer<typeof refundCreateSchema>;
export type RefundUpdateInput = z.infer<typeof refundUpdateSchema>;
export type RefundDestinationInput = z.infer<typeof refundDestinationSchema>;

/**
 * Client-side convenience check for the linked-expense rule.
 * ISO `YYYY-MM-DD` strings compare lexicographically, so no date math is required.
 * The backend remains the authority and still rejects invalid dates with `422`.
 */
export function isRefundDateValidForExpense(
  refundDate: string,
  purchaseDate: string | null | undefined,
): boolean {
  if (!purchaseDate) return true;
  return refundDate >= purchaseDate;
}
