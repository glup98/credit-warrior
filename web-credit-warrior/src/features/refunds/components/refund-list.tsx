'use client';

import { FilterX, Pencil, Trash2, Undo2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { EmptyState } from '@/components/shared/empty-state';
import { RefundDestinationBadge } from './refund-destination-badge';
import type { CardRead, ExpenseRead, RefundRead } from '@/types/api.types';

export interface RefundListProps {
  refunds: RefundRead[];
  isLoading?: boolean;
  isFiltered?: boolean;
  cardsMap?: Map<string, CardRead>;
  expensesMap?: Map<string, ExpenseRead>;
  onEdit?: (refund: RefundRead) => void;
  onDelete?: (refund: RefundRead) => void;
  onClearFilters?: () => void;
  onCreate?: () => void;
  className?: string;
}

function RefundRowSkeleton() {
  return (
    <div
      data-testid="refund-skeleton"
      role="status"
      aria-label="Cargando devolución"
      className="animate-pulse rounded-xl border border-border-subtle bg-surface p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 space-y-2">
          <div className="h-4 w-24 rounded bg-elevated" />
          <div className="h-5 w-40 rounded bg-elevated" />
          <div className="h-3 w-32 rounded bg-elevated/70" />
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="h-6 w-24 rounded bg-elevated" />
          <div className="h-7 w-16 rounded bg-elevated/70" />
        </div>
      </div>
    </div>
  );
}

/**
 * Refund list with loading skeletons, global empty state and filtered empty state.
 * Amounts are rendered positive: RefundResponse.amount is always positive and the
 * negative sign belongs only to dashboard presentation fields.
 */
export function RefundList({
  refunds,
  isLoading = false,
  isFiltered = false,
  cardsMap,
  expensesMap,
  onEdit,
  onDelete,
  onClearFilters,
  onCreate,
  className,
}: RefundListProps) {
  if (isLoading) {
    return (
      <div className={cn('space-y-3', className)} aria-busy="true" aria-label="Cargando devoluciones">
        <RefundRowSkeleton />
        <RefundRowSkeleton />
        <RefundRowSkeleton />
      </div>
    );
  }

  if (refunds.length === 0) {
    return isFiltered ? (
      <EmptyState
        icon={FilterX}
        title="No hay devoluciones con estos filtros"
        description="Prueba con otra tarjeta, compra, destino o rango de fechas."
        actionLabel="Limpiar filtros"
        onAction={onClearFilters}
        className={className}
      />
    ) : (
      <EmptyState
        icon={Undo2}
        title="Sin devoluciones registradas"
        description="Registra el dinero que volvió de una compra: como saldo a favor en la tarjeta o como reembolso a tu cuenta."
        actionLabel="Registrar devolución"
        onAction={onCreate}
        className={className}
      />
    );
  }

  return (
    <ul className={cn('space-y-3', className)} aria-label="Listado de devoluciones">
      {refunds.map((refund) => {
        const card = cardsMap?.get(refund.card_id);
        const currency = card?.currency ?? 'CLP';
        const expense = refund.expense_id ? expensesMap?.get(refund.expense_id) : undefined;
        const description = expense?.description ?? 'Devolución de tarjeta';
        const cardLabel = card
          ? `${card.name}${card.last_four_digits ? ` · •••• ${card.last_four_digits}` : ''}`
          : 'Tarjeta';
        const dateLabel = formatDate(refund.refund_date);

        return (
          <li
            key={refund.id}
            className="rounded-xl border border-border-subtle bg-surface p-4 shadow-xs transition-colors hover:border-border-subtle/80"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <RefundDestinationBadge destination={refund.destination} />
                  <span className="text-xs text-text-muted">{dateLabel}</span>
                </div>
                <p className="truncate text-sm font-semibold text-text-primary">
                  {description}
                </p>
                <p className="truncate text-[11px] text-text-muted">
                  {cardLabel}
                  {refund.notes ? ` · ${refund.notes}` : ''}
                </p>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <span className="font-mono text-base font-bold tabular-nums text-text-primary">
                  {formatCurrency(refund.amount, currency)}
                </span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    aria-label={`Editar devolución de ${dateLabel}`}
                    onClick={() => onEdit?.(refund)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-elevated hover:text-accent-clp focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-clp"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Eliminar devolución de ${dateLabel}`}
                    onClick={() => onDelete?.(refund)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-elevated hover:text-accent-danger focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
