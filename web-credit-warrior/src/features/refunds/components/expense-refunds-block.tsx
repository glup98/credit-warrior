'use client';

import * as React from 'react';
import { AlertCircle, RefreshCw, Undo2 } from 'lucide-react';
import { useRefunds } from '@/hooks/queries/use-refunds';
import { formatCurrency, formatDate, type Currency } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { computeRefundBalance } from '../utils/refund-amounts';
import { RefundDestinationBadge } from './refund-destination-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { ExpenseRead } from '@/types/api.types';

export interface ExpenseRefundsBlockProps {
  expense: ExpenseRead;
  currency: Currency;
  onRegister?: (expense: ExpenseRead) => void;
  className?: string;
}

/**
 * Refund panel for a single purchase inside the amortization schedule.
 *
 * Lists created refunds, shows the informational balance and the CTA to register
 * a new one. Amounts are always positive here (RefundResponse contract); the
 * negative sign belongs only to dashboard presentation fields.
 */
export function ExpenseRefundsBlock({
  expense,
  currency,
  onRegister,
  className,
}: ExpenseRefundsBlockProps) {
  const {
    data: refunds = [],
    isLoading,
    isError,
    refetch,
  } = useRefunds({ expense_id: expense.id });

  const balance = computeRefundBalance(expense.total_amount, refunds);
  const hasCardRefunds = refunds.some((refund) => refund.destination === 'CARD');
  const hasExternalRefunds = refunds.some((refund) => refund.destination === 'EXTERNAL');

  return (
    <section
      aria-label="Devoluciones de la compra"
      className={cn(
        'space-y-3 rounded-xl border border-border-subtle bg-surface/50 p-3.5',
        className,
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-clp/15 text-accent-clp">
            <Undo2 className="h-3.5 w-3.5" />
          </span>
          <h4 className="text-sm font-semibold text-text-primary">Devoluciones</h4>
          {!isLoading && !isError && refunds.length > 0 && (
            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
              {refunds.length}
            </Badge>
          )}
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={balance.isFullyRefunded && refunds.length > 0}
          onClick={() => onRegister?.(expense)}
          className="gap-1.5"
        >
          <Undo2 className="h-3.5 w-3.5" />
          <span>Registrar devolución</span>
        </Button>
      </header>

      {isLoading && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-lg border border-border-subtle bg-elevated/40 p-3 text-xs text-text-muted"
        >
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          <span>Cargando devoluciones...</span>
        </div>
      )}

      {isError && !isLoading && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-lg border border-accent-danger/30 bg-accent-danger/10 p-3 text-xs text-accent-danger sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>No se pudieron cargar las devoluciones de esta compra.</span>
          </div>
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-accent-danger/40 bg-surface px-2.5 py-1 text-[11px] font-medium text-accent-danger transition-colors hover:bg-elevated focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-danger sm:self-center"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Reintentar</span>
          </button>
        </div>
      )}

      {!isLoading && !isError && (
        <>
          <p data-testid="expense-refund-balance" className="text-xs text-text-muted">
            Devuelto{' '}
            <span className="font-mono tabular-nums text-text-primary">
              {formatCurrency(
                (balance.refundedCents / 100).toFixed(2),
                currency,
              )}
            </span>{' '}
            de{' '}
            <span className="font-mono tabular-nums text-text-primary">
              {formatCurrency((balance.totalCents / 100).toFixed(2), currency)}
            </span>{' '}
            · Disponible{' '}
            <span className="font-mono tabular-nums text-text-primary">
              {formatCurrency((balance.remainingCents / 100).toFixed(2), currency)}
            </span>
          </p>

          {refunds.length === 0 ? (
            <p className="text-[11px] text-text-muted">
              Sin devoluciones registradas para esta compra.
            </p>
          ) : (
            <ul className="divide-y divide-border-subtle/40">
              {refunds.map((refund) => (
                <li
                  key={refund.id}
                  className="flex items-start justify-between gap-3 py-2 first:pt-0"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <RefundDestinationBadge destination={refund.destination} />
                      <span className="text-[11px] text-text-muted">
                        {formatDate(refund.refund_date)}
                      </span>
                    </div>
                    {refund.notes && (
                      <p className="truncate text-[11px] text-text-muted">{refund.notes}</p>
                    )}
                  </div>
                  <span className="font-mono text-sm font-semibold text-text-primary tabular-nums">
                    {formatCurrency(refund.amount, currency)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {balance.isFullyRefunded && refunds.length > 0 && (
            <p className="flex items-center gap-1 text-[11px] text-accent-warning">
              <AlertCircle className="h-3 w-3 shrink-0" />
              <span>Compra totalmente devuelta</span>
            </p>
          )}

          {hasCardRefunds && !hasExternalRefunds && (
            <p className="text-[11px] text-text-muted">
              Los créditos a la tarjeta no se aplican a las cuotas de esta compra: se ven
              en el resumen de la tarjeta.
            </p>
          )}
        </>
      )}
    </section>
  );
}
