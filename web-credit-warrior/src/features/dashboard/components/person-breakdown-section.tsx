import * as React from 'react';
import { Users } from 'lucide-react';
import { formatSignedCurrency, toSignedCents } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { PersonMonthlySummary, PersonRead } from '@/types/api.types';

export interface PersonBreakdownSectionProps {
  byPerson: PersonMonthlySummary[];
  personsMap?: Map<string, PersonRead>;
  className?: string;
}

const FALLBACK_PERSON_COLOR = '#8A93A6';

type Currency = 'CLP' | 'USD';

interface SignedEntry {
  currency: Currency;
  value: string;
}

/** Non-zero signed entries for the two supported currencies. */
function signedEntries(record?: Record<string, string>): SignedEntry[] {
  if (!record) return [];
  return (['CLP', 'USD'] as Currency[])
    .map((currency) => ({ currency, value: record[currency] }))
    .filter(
      (entry): entry is SignedEntry =>
        typeof entry.value === 'string' && toSignedCents(entry.value) !== 0,
    );
}

/**
 * Sección que presenta la deuda neta de tarjeta por participante y, cuando existen
 * devoluciones, la caja real y el monto devuelto como líneas informativas.
 * No recalcula netos: renderiza `totals_by_currency`, `out_of_pocket_by_currency`
 * y `refunds_by_currency` tal como llegan del backend.
 */
export function PersonBreakdownSection({
  byPerson,
  personsMap,
  className,
}: PersonBreakdownSectionProps) {
  if (!byPerson || byPerson.length === 0) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center p-6 sm:p-8 rounded-xl bg-surface border border-border-subtle text-center',
          className,
        )}
      >
        <div className="w-10 h-10 rounded-full bg-elevated flex items-center justify-center text-text-muted mb-2.5">
          <Users className="w-5 h-5" />
        </div>
        <h3 className="text-sm sm:text-base font-semibold text-text-primary">
          No hay cobros a participantes
        </h3>
        <p className="text-xs sm:text-sm text-text-muted mt-1 max-w-sm">
          Ningún participante registra deudas pendientes en este período.
        </p>
      </div>
    );
  }

  return (
    <section className={cn('flex flex-col gap-2.5', className)}>
      <div className="flex flex-col gap-0.5 px-1">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-text-muted" />
          <h2 className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-text-muted">
            Cuánto paga cada uno
          </h2>
        </div>
        <span className="pl-6 text-[10px] text-text-muted">
          A pagar = deuda de tarjeta − devoluciones externas
        </span>
      </div>

      <div className="flex flex-col rounded-xl bg-surface border border-border-subtle p-2 sm:p-3 divide-y divide-border-subtle/40">
        {byPerson.map((personItem) => {
          const person = personsMap?.get(personItem.person_id);
          const colorHex = person?.color_hex?.trim() ? person.color_hex : FALLBACK_PERSON_COLOR;

          const primaryEntries = signedEntries(
            personItem.out_of_pocket_by_currency ?? personItem.totals_by_currency,
          );
          const debtEntries = signedEntries(personItem.totals_by_currency);
          const refundEntries = signedEntries(personItem.refunds_by_currency);

          const hasNegativePrimary = primaryEntries.some(
            (entry) => toSignedCents(entry.value) < 0,
          );
          const hasCashDifference = primaryEntries.some(
            (entry) =>
              toSignedCents(entry.value) !==
              toSignedCents(personItem.totals_by_currency?.[entry.currency] ?? '0'),
          );
          const hasRefundLines = refundEntries.length > 0;

          return (
            <div
              key={personItem.person_id}
              className="flex flex-col py-2.5 px-1.5 sm:px-2 first:pt-1 last:pb-1"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 pr-3">
                  <span
                    data-testid="person-color-badge"
                    style={{ backgroundColor: colorHex }}
                    className="w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-full shrink-0 ring-2 ring-border-subtle/30"
                    aria-hidden="true"
                  />
                  <span className="text-sm font-medium text-text-primary truncate">
                    {personItem.person_name}
                  </span>
                </div>

                <div className="flex items-center gap-3 sm:gap-4 shrink-0">
                  {primaryEntries.length > 0 ? (
                    primaryEntries.map((entry) => (
                      <span
                        key={entry.currency}
                        className={cn(
                          'font-mono tabular-nums text-sm sm:text-base font-semibold',
                          toSignedCents(entry.value) < 0
                            ? 'text-accent-warning'
                            : entry.currency === 'USD'
                              ? 'text-accent-usd'
                              : 'text-text-primary',
                        )}
                      >
                        {formatSignedCurrency(entry.value, entry.currency)}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-text-muted font-mono">$0</span>
                  )}
                </div>
              </div>

              {(hasNegativePrimary || hasCashDifference) && (
                <div className="mt-0.5 flex flex-col gap-0.5 pl-5.5 text-[11px] text-text-muted sm:pl-6.5">
                  {hasNegativePrimary && (
                    <span className="text-accent-warning">Saldo a favor</span>
                  )}

                  {hasCashDifference && (
                    <>
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span>Deuda de tarjeta</span>
                        {debtEntries.map((entry) => (
                          <span
                            key={entry.currency}
                            className="font-mono tabular-nums text-text-secondary"
                          >
                            {formatSignedCurrency(entry.value, entry.currency)}
                          </span>
                        ))}
                      </div>

                      {hasRefundLines && (
                        <div className="flex flex-wrap items-center gap-x-2">
                          <span>Devoluciones registradas</span>
                          {refundEntries.map((entry) => (
                            <span
                              key={entry.currency}
                              className="font-mono tabular-nums text-accent-clp"
                            >
                              {formatSignedCurrency(entry.value, entry.currency)}
                            </span>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
