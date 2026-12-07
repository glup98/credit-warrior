'use client';

import * as React from 'react';
import { Controller, useForm, type DefaultValues } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, Loader2, Receipt, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { useCards } from '@/hooks/queries/use-cards';
import { useExpenses } from '@/hooks/queries/use-expenses';
import {
  useRefunds,
  useCreateRefund,
  useUpdateRefund,
} from '@/hooks/queries/use-refunds';
import { useMediaQuery } from '@/hooks/use-media-query';
import { queryKeys } from '@/lib/query-keys';
import {
  formatCurrency,
  formatDate,
  formatLocalDate,
  formatMaskedCard,
  toCents,
  type Currency,
} from '@/lib/formatters';
import { cn, mapPydanticErrorsToForm } from '@/lib/utils';
import { ApiError } from '@/services/api-client';
import {
  isRefundDateValidForExpense,
  refundDecimalStringRegex,
} from '@/schemas/refund.schema';
import { computeRefundBalance } from '../utils/refund-amounts';
import { RefundDestinationSelector } from './refund-destination-selector';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
} from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { CurrencyBadge } from '@/components/shared/currency-badge';
import type {
  ExpenseRead,
  RefundCreate,
  RefundDestinationEnum,
  RefundRead,
  RefundUpdate,
} from '@/types/api.types';

const refundFormSchema = z
  .object({
    card_id: z.string().uuid('Selecciona una tarjeta válida'),
    expense_id: z.string().uuid('Identificador de compra inválido').nullable().optional(),
    amount: z
      .string({ required_error: 'Ingresa el monto de la devolución' })
      .regex(refundDecimalStringRegex, 'Ingresa un monto válido (máximo 2 decimales)')
      .refine((value) => toCents(value) > 0, 'El monto debe ser mayor a 0'),
    refund_date: z
      .string({ required_error: 'Ingresa la fecha de la devolución' })
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de fecha requerido: YYYY-MM-DD'),
    destination: z.enum(['CARD', 'EXTERNAL'], {
      required_error: 'Selecciona a dónde volvió el dinero',
      invalid_type_error: 'Selecciona a dónde volvió el dinero',
    }),
    notes: z.string().max(2000, 'Máximo 2000 caracteres').optional(),
  })
  .strict();

type RefundFormValues = z.infer<typeof refundFormSchema>;

function buildDefaults(
  expense?: ExpenseRead | null,
  refund?: RefundRead | null,
): DefaultValues<RefundFormValues> {
  if (refund) {
    return {
      card_id: refund.card_id,
      expense_id: refund.expense_id,
      amount: refund.amount,
      refund_date: refund.refund_date,
      destination: refund.destination,
      notes: refund.notes ?? '',
    };
  }

  if (expense) {
    return {
      card_id: expense.card_id,
      expense_id: expense.id,
      amount: '',
      refund_date: formatLocalDate(),
      destination: undefined,
      notes: '',
    };
  }

  return {
    card_id: '',
    expense_id: null,
    amount: '',
    refund_date: formatLocalDate(),
    destination: undefined,
    notes: '',
  };
}

/** Formats integer cents for display; never re-rounds a backend financial value. */
function formatCents(cents: number, currency: Currency): string {
  return formatCurrency((cents / 100).toFixed(2), currency);
}

const selectClassName = cn(
  'h-10 w-full rounded-md border border-border-subtle bg-elevated px-3 text-sm text-text-primary transition-colors',
  'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-clp',
  'disabled:cursor-not-allowed disabled:opacity-50',
);

export interface RefundFormDialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Preloaded expense context: card and expense become read-only. */
  expense?: ExpenseRead | null;
  /** Existing refund for edit mode. */
  refund?: RefundRead | null;
  onSuccess?: () => void;
  className?: string;
}

/**
 * Adaptive refund form (Dialog on desktop, Drawer on mobile).
 *
 * Asks two questions in order: destination (no silent default) and the optional
 * expense link. Coverage, net amounts and saldos are never computed here; the
 * only arithmetic is the informational "already refunded / remaining" panel
 * authorized in docs/constitution.md §5.1 rule 4.
 */
export function RefundFormDialog({
  open = false,
  onOpenChange,
  expense,
  refund,
  onSuccess,
  className,
}: RefundFormDialogProps) {
  const isDesktop = useMediaQuery('(min-width: 768px)', true);
  const queryClient = useQueryClient();
  const createMutation = useCreateRefund();
  const updateMutation = useUpdateRefund();
  const { data: cards = [] } = useCards();
  const { data: expenses = [] } = useExpenses();

  const isExpenseContext = Boolean(expense) && !refund;
  const defaults = React.useMemo(() => buildDefaults(expense, refund), [expense, refund]);

  const {
    control,
    register,
    handleSubmit,
    reset,
    setValue,
    setError,
    watch,
    formState: { errors, isSubmitting, isDirty, dirtyFields },
  } = useForm<RefundFormValues>({
    resolver: zodResolver(refundFormSchema),
    defaultValues: defaults,
  });

  React.useEffect(() => {
    if (open) {
      reset(defaults);
    }
  }, [open, defaults, reset]);

  const cardId = watch('card_id');
  const refundDate = watch('refund_date');
  const destination = watch('destination');
  const amount = watch('amount');
  const expenseId = watch('expense_id');

  const selectedCard = cards.find((card) => card.id === cardId);
  const currency = (selectedCard?.currency ?? 'CLP') as Currency;

  const selectedExpense = React.useMemo(() => {
    if (expense && !refund) return expense;
    if (!expenseId) return null;
    return expenses.find((item) => item.id === expenseId) ?? null;
  }, [expense, refund, expenseId, expenses]);

  const availableExpenses = React.useMemo(() => {
    if (!cardId) return [];
    return expenses
      .filter((item) => item.card_id === cardId)
      .filter((item) => !refundDate || item.purchase_date <= refundDate)
      .slice()
      .sort((a, b) => (a.purchase_date < b.purchase_date ? 1 : -1));
  }, [expenses, cardId, refundDate]);

  const { data: expenseRefunds = [] } = useRefunds(
    selectedExpense ? { expense_id: selectedExpense.id } : undefined,
    { enabled: Boolean(selectedExpense) },
  );

  const balance = selectedExpense
    ? computeRefundBalance(selectedExpense.total_amount, expenseRefunds, refund?.id)
    : null;

  const isSaving = isSubmitting || createMutation.isPending || updateMutation.isPending;
  const isFullyRefunded = Boolean(balance?.isFullyRefunded) && !refund;
  const submitDisabled = isSaving || isFullyRefunded || (Boolean(refund) && !isDirty);

  const selectableCards = React.useMemo(
    () => cards.filter((card) => card.is_active || card.id === cardId),
    [cards, cardId],
  );

  const handleCardChange = (nextCardId: string, rhfOnChange: (value: string) => void) => {
    const previousCard = cards.find((card) => card.id === cardId);
    const nextCard = cards.find((card) => card.id === nextCardId);

    rhfOnChange(nextCardId);
    setValue('expense_id', null, { shouldDirty: true });

    if (
      previousCard &&
      nextCard &&
      previousCard.currency !== nextCard.currency &&
      amount.trim()
    ) {
      setValue('amount', '', { shouldDirty: true });
      toast.info(
        `Moneda cambiada a ${nextCard.currency}: se restableció el monto para evitar discrepancias de escala`,
      );
    }
  };

  const onSubmit = async (values: RefundFormValues) => {
    if (
      selectedExpense &&
      !isRefundDateValidForExpense(values.refund_date, selectedExpense.purchase_date)
    ) {
      setError('refund_date', {
        type: 'manual',
        message: `La fecha no puede ser anterior a la compra (${selectedExpense.purchase_date})`,
      });
      return;
    }

    try {
      if (refund) {
        const data: RefundUpdate = {};
        if (dirtyFields.card_id) data.card_id = values.card_id;
        if (dirtyFields.expense_id) data.expense_id = values.expense_id || null;
        if (dirtyFields.amount) data.amount = values.amount.trim();
        if (dirtyFields.refund_date) data.refund_date = values.refund_date;
        if (dirtyFields.destination) data.destination = values.destination;
        if (dirtyFields.notes) data.notes = values.notes?.trim() ? values.notes.trim() : null;

        await updateMutation.mutateAsync({ id: refund.id, data });
        toast.success('Devolución actualizada');
      } else {
        const data: RefundCreate = {
          card_id: values.card_id,
          expense_id: values.expense_id || null,
          amount: values.amount.trim(),
          refund_date: values.refund_date,
          destination: values.destination,
          notes: values.notes?.trim() ? values.notes.trim() : null,
        };

        await createMutation.mutateAsync(data);
        toast.success('Devolución registrada');
      }

      onSuccess?.();
      onOpenChange?.(false);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        if (err.status === 404) {
          toast.info('La devolución ya no existe');
          queryClient.invalidateQueries({ queryKey: queryKeys.refunds.all });
          queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
          queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
          onOpenChange?.(false);
          return;
        }

        if (err.isValidationError && mapPydanticErrorsToForm(err, setError)) {
          return;
        }
      }

      toast.error(err instanceof Error ? err.message : 'No se pudo guardar la devolución');
    }
  };

  if (!open) {
    return null;
  }

  const title = refund
    ? 'Editar devolución'
    : isExpenseContext
      ? 'Registrar devolución'
      : 'Nueva devolución';

  const headerContent = (
    <div className="space-y-1 text-left">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-clp/15 text-accent-clp">
          <Undo2 className="h-4 w-4" />
        </span>
        <h2 className="text-lg font-bold text-text-primary">{title}</h2>
      </div>
      <p className="text-xs text-text-muted">
        {isExpenseContext && expense
          ? `Devolución de «${expense.description}».`
          : 'Registra el dinero que volvió y a dónde llegó.'}
      </p>
    </div>
  );

  const formContent = (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-1">
      <Controller
        control={control}
        name="destination"
        render={({ field }) => (
          <RefundDestinationSelector
            value={field.value as RefundDestinationEnum | undefined}
            onChange={field.onChange}
            disabled={isSaving}
            error={Boolean(errors.destination)}
          />
        )}
      />
      {errors.destination && (
        <p role="alert" className="flex items-center gap-1 text-xs text-accent-danger">
          <AlertCircle className="h-3 w-3 shrink-0" />
          <span>{errors.destination.message}</span>
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 text-left">
          <Label htmlFor="refund-card" className="text-xs">
            Tarjeta <span className="text-accent-danger">*</span>
          </Label>
          <Controller
            control={control}
            name="card_id"
            render={({ field }) => (
              <select
                id="refund-card"
                value={field.value ?? ''}
                onChange={(event) => handleCardChange(event.target.value, field.onChange)}
                disabled={isSaving || isExpenseContext}
                aria-invalid={Boolean(errors.card_id)}
                aria-describedby={errors.card_id ? 'refund-card-error' : undefined}
                className={selectClassName}
              >
                <option value="" disabled>
                  Selecciona una tarjeta
                </option>
                {selectableCards.map((card) => (
                  <option key={card.id} value={card.id}>
                    {card.name}
                    {card.last_four_digits
                      ? ` · ${formatMaskedCard(card.last_four_digits)}`
                      : ''}{' '}
                    ({card.currency})
                  </option>
                ))}
              </select>
            )}
          />
          {errors.card_id && (
            <p
              id="refund-card-error"
              role="alert"
              className="flex items-center gap-1 text-xs text-accent-danger"
            >
              <AlertCircle className="h-3 w-3 shrink-0" />
              <span>{errors.card_id.message}</span>
            </p>
          )}
        </div>

        <div className="space-y-1.5 text-left">
          <Label htmlFor="refund-expense" className="text-xs">
            Compra (opcional)
          </Label>
          <Controller
            control={control}
            name="expense_id"
            render={({ field }) => (
              <select
                id="refund-expense"
                value={field.value ?? ''}
                onChange={(event) => field.onChange(event.target.value || null)}
                disabled={isSaving || isExpenseContext || !cardId}
                aria-describedby="refund-expense-hint"
                className={selectClassName}
              >
                <option value="">Devolución de tarjeta (sin compra)</option>
                {availableExpenses.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.description} · {formatDate(item.purchase_date)}
                  </option>
                ))}
              </select>
            )}
          />
          <p id="refund-expense-hint" className="text-[11px] text-text-muted">
            {cardId && availableExpenses.length === 0
              ? 'No hay compras de esta tarjeta en o después de esa fecha.'
              : 'Vincula la devolución para atribuirla con los splits originales.'}
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 text-left">
          <Label htmlFor="refund-amount" className="text-xs">
            Monto devuelto <span className="text-accent-danger">*</span>
          </Label>
          <div className="flex items-center gap-2">
            <Input
              id="refund-amount"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder={currency === 'CLP' ? '10000' : '33.34'}
              error={Boolean(errors.amount)}
              aria-describedby={errors.amount ? 'refund-amount-error' : 'refund-amount-hint'}
              className="font-mono tabular-nums"
              disabled={isSaving}
              {...register('amount')}
            />
            <CurrencyBadge currency={currency} />
          </div>
          {errors.amount ? (
            <p
              id="refund-amount-error"
              role="alert"
              className="flex items-center gap-1 text-xs text-accent-danger"
            >
              <AlertCircle className="h-3 w-3 shrink-0" />
              <span>{errors.amount.message}</span>
            </p>
          ) : (
            <p id="refund-amount-hint" className="text-[11px] text-text-muted">
              Se normaliza a la moneda de la tarjeta (CLP entero, USD 2 decimales).
            </p>
          )}
        </div>

        <div className="space-y-1.5 text-left">
          <Label htmlFor="refund-date" className="text-xs">
            Fecha en que volvió el dinero <span className="text-accent-danger">*</span>
          </Label>
          <Input
            id="refund-date"
            type="date"
            min={selectedExpense?.purchase_date}
            error={Boolean(errors.refund_date)}
            aria-describedby={errors.refund_date ? 'refund-date-error' : 'refund-date-hint'}
            className="font-mono [color-scheme:dark]"
            disabled={isSaving}
            {...register('refund_date', {
              onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
                const value = event.target.value;
                if (selectedExpense && value && value < selectedExpense.purchase_date) {
                  setValue('expense_id', null, { shouldDirty: true });
                }
              },
            })}
          />
          {errors.refund_date ? (
            <p
              id="refund-date-error"
              role="alert"
              className="flex items-center gap-1 text-xs text-accent-danger"
            >
              <AlertCircle className="h-3 w-3 shrink-0" />
              <span>{errors.refund_date.message}</span>
            </p>
          ) : (
            <p id="refund-date-hint" className="text-[11px] text-text-muted">
              La cobertura empieza en las cuotas que vencen desde esta fecha.
            </p>
          )}
        </div>
      </div>

      {balance && (
        <section
          aria-label="Saldo informativo de la compra"
          className="space-y-1 rounded-xl border border-border-subtle bg-elevated/50 p-3"
        >
          <p data-testid="refund-balance" className="text-xs text-text-muted">
            Devuelto{' '}
            <span className="font-mono tabular-nums text-text-primary">
              {formatCents(balance.refundedCents, currency)}
            </span>{' '}
            de{' '}
            <span className="font-mono tabular-nums text-text-primary">
              {formatCents(balance.totalCents, currency)}
            </span>{' '}
            · Disponible{' '}
            <span className="font-mono tabular-nums text-text-primary">
              {formatCents(balance.remainingCents, currency)}
            </span>
          </p>
          {isFullyRefunded && (
            <p className="flex items-center gap-1 text-xs text-accent-warning">
              <AlertCircle className="h-3 w-3 shrink-0" />
              <span>Compra totalmente devuelta</span>
            </p>
          )}
          {destination === 'CARD' && (
            <p className="text-[11px] text-text-muted">
              Los créditos a la tarjeta no se aplican a las cuotas de esta compra: se ven
              en el resumen de la tarjeta.
            </p>
          )}
        </section>
      )}

      <div className="space-y-1.5 text-left">
        <Label htmlFor="refund-notes" className="text-xs">
          Notas (opcional)
        </Label>
        <Textarea
          id="refund-notes"
          rows={3}
          maxLength={2000}
          disabled={isSaving}
          error={Boolean(errors.notes)}
          placeholder="Ej. Producto no llegó, devolución parcial..."
          className="text-sm placeholder:text-text-muted/60"
          {...register('notes')}
        />
        {errors.notes && (
          <p role="alert" className="flex items-center gap-1 text-xs text-accent-danger">
            <AlertCircle className="h-3 w-3 shrink-0" />
            <span>{errors.notes.message}</span>
          </p>
        )}
      </div>

      <div className="flex items-center justify-end gap-2.5 border-t border-border-subtle pt-3">
        <Button
          type="button"
          variant="outline"
          disabled={isSaving}
          onClick={() => onOpenChange?.(false)}
          className="min-h-[44px] sm:min-h-[36px]"
        >
          Cancelar
        </Button>
        <Button
          type="submit"
          disabled={submitDisabled}
          className="min-h-[44px] gap-2 bg-accent-clp font-medium text-bg-canvas shadow-xs hover:bg-accent-clp/90 sm:min-h-[36px]"
        >
          {isSaving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Guardando...</span>
            </>
          ) : refund ? (
            <>
              <Receipt className="h-4 w-4" />
              <span>Guardar cambios</span>
            </>
          ) : (
            <>
              <Undo2 className="h-4 w-4" />
              <span>Registrar devolución</span>
            </>
          )}
        </Button>
      </div>
    </form>
  );

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          onPointerDownOutside={(event) => {
            if (isDirty) event.preventDefault();
          }}
          onEscapeKeyDown={(event) => {
            if (isDirty) event.preventDefault();
          }}
          className={cn(
            'max-h-[90dvh] max-w-lg overflow-y-auto border border-border-subtle bg-surface p-6 shadow-2xl sm:rounded-2xl',
            className,
          )}
        >
          <DialogHeader className="pb-1">
            <DialogTitle asChild>{headerContent}</DialogTitle>
            <DialogDescription className="sr-only">
              Formulario de devolución
            </DialogDescription>
          </DialogHeader>
          {formContent}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange} dismissible={!isDirty}>
      <DrawerContent
        className={cn(
          'px-4 pb-6 border-t border-border-subtle bg-surface',
          className,
        )}
      >
        <DrawerHeader className="px-0 pt-2 pb-2">
          <DrawerTitle asChild>{headerContent}</DrawerTitle>
          <DrawerDescription className="sr-only">
            Formulario de devolución
          </DrawerDescription>
        </DrawerHeader>
        {/* El cuerpo scrollea en un div interno (patrón oficial de Vaul). */}
        <div className="min-h-0 overflow-y-auto">{formContent}</div>
      </DrawerContent>
    </Drawer>
  );
}
