import * as React from 'react';
import { CurrencyBadge } from '@/components/shared/currency-badge';
import { formatSignedCurrency, toCents, toSignedCents } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { ActiveInstallmentItem, CurrencyEnum } from '@/types/api.types';

export interface CurrencyKpiCardsProps {
  totalsByCurrency: Record<string, string>;
  outOfPocketByCurrency?: Record<string, string>;
  activeInstallments: ActiveInstallmentItem[];
  className?: string;
}

interface SingleKpiCardProps {
  currency: CurrencyEnum;
  debtAmount: string;
  cashAmount: string;
  installmentsCount: number;
}

function SingleKpiCard({
  currency,
  debtAmount,
  cashAmount,
  installmentsCount,
}: SingleKpiCardProps) {
  const isClp = currency === 'CLP';
  const debtCents = toCents(debtAmount);
  const cashCents = toSignedCents(cashAmount);
  const isDebtZero = debtCents === 0;
  const isCashNegative = cashCents < 0;
  const isCashEqual = cashCents === debtCents;

  let statusText = '0 compromisos pendientes';
  if (installmentsCount === 1 && !isDebtZero) {
    statusText = '1 cuota activa';
  } else if (installmentsCount > 1 && !isDebtZero) {
    statusText = `${installmentsCount} cuotas activas`;
  }

  return (
    <div
      data-currency={currency}
      className={cn(
        'relative flex flex-col justify-between rounded-xl border border-border-subtle bg-surface p-4 shadow-xs transition-all duration-200 sm:p-5',
        isClp
          ? 'border-l-4 border-l-accent-clp hover:border-r-accent-clp/20 hover:border-y-accent-clp/20'
          : 'border-l-4 border-l-accent-usd hover:border-r-accent-usd/20 hover:border-y-accent-usd/20',
      )}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-text-muted sm:text-sm">
          Deuda de tarjeta {currency}
        </span>
        <CurrencyBadge currency={currency} />
      </div>

      <div className="flex flex-col gap-1.5">
        <span
          className={cn(
            'font-mono text-2xl font-bold tracking-tight tabular-nums sm:text-3xl',
            isDebtZero ? 'font-normal text-text-muted' : 'text-text-primary',
          )}
        >
          {formatSignedCurrency(debtAmount, currency)}
        </span>

        <p
          className={cn(
            'text-xs font-medium',
            isDebtZero
              ? 'text-text-muted/80'
              : isClp
                ? 'text-accent-clp/90'
                : 'text-accent-usd/90',
          )}
        >
          {statusText}
        </p>
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-2 border-t border-border-subtle/40 pt-2">
        <span className="text-[11px] text-text-muted">Caja real</span>
        <span
          className={cn(
            'font-mono text-sm font-semibold tabular-nums',
            isCashNegative ? 'text-accent-warning' : 'text-text-primary',
          )}
        >
          {formatSignedCurrency(cashAmount, currency)}
        </span>
      </div>

      {isCashNegative && (
        <p className="mt-1 text-[10px] text-accent-warning">Saldo a favor</p>
      )}
      {isCashEqual && (
        <p className="mt-1 text-[10px] text-text-muted/80">
          Sin devoluciones externas aplicadas
        </p>
      )}
    </div>
  );
}

/**
 * Two independent KPI books per currency: card debt (`total_due`) and real cash
 * (`out_of_pocket`). An EXTERNAL refund lowers cash without lowering debt, so they
 * must never be merged into a single figure.
 */
export function CurrencyKpiCards({
  totalsByCurrency,
  outOfPocketByCurrency,
  activeInstallments,
  className,
}: CurrencyKpiCardsProps) {
  const clpTotal = totalsByCurrency?.CLP ?? '0';
  const usdTotal = totalsByCurrency?.USD ?? '0.00';

  const clpCash = outOfPocketByCurrency?.CLP ?? clpTotal;
  const usdCash = outOfPocketByCurrency?.USD ?? usdTotal;

  const clpCount = (activeInstallments ?? []).filter(
    (item) => item.currency === 'CLP',
  ).length;

  const usdCount = (activeInstallments ?? []).filter(
    (item) => item.currency === 'USD',
  ).length;

  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4',
        className,
      )}
    >
      <SingleKpiCard
        currency="CLP"
        debtAmount={clpTotal}
        cashAmount={clpCash}
        installmentsCount={clpCount}
      />

      <SingleKpiCard
        currency="USD"
        debtAmount={usdTotal}
        cashAmount={usdCash}
        installmentsCount={usdCount}
      />
    </div>
  );
}
