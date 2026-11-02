'use client';

import * as React from 'react';
import {
  Receipt,
  CalendarRange,
  CreditCard,
  Filter,
  RotateCcw,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CurrencyBadge } from '@/components/shared/currency-badge';
import { ExpenseScheduleDrawer } from '@/features/expenses/components/expense-schedule-drawer';
import {
  formatCurrency,
  formatDate,
  formatMaskedCard,
  formatSignedCurrency,
  toSignedCents,
} from '@/lib/formatters';
import { cn } from '@/lib/utils';
import {
  filterAndSortInstallments,
  getInstallmentFilterOptions,
  type InstallmentSort,
} from '../utils/installment-filters';
import type {
  ActiveInstallmentItem,
  CardRead,
  PersonRead,
} from '@/types/api.types';

export interface ActiveInstallmentsSectionProps {
  activeInstallments: ActiveInstallmentItem[];
  cardsMap?: Map<string, CardRead>;
  personsMap?: Map<string, PersonRead>;
  currentPeriod: string;
  className?: string;
}

const FALLBACK_PERSON_COLOR = '#8A93A6';

/**
 * Sección que lista las compras puntuales y en cuotas que impactan el mes seleccionado.
 * Permite filtrar en memoria por persona y tarjeta, ordenar por fecha o monto,
 * y ofrece acceso rápido al cronograma de amortización oficial del backend mediante
 * el modal adaptativo ExpenseScheduleDrawer.
 */
export function ActiveInstallmentsSection({
  activeInstallments,
  cardsMap,
  personsMap,
  currentPeriod,
  className,
}: ActiveInstallmentsSectionProps) {
  const [selectedExpenseId, setSelectedExpenseId] = React.useState<string | null>(null);
  const [personId, setPersonId] = React.useState('');
  const [cardId, setCardId] = React.useState('');
  const [sort, setSort] = React.useState<InstallmentSort>('original');

  const filterOptions = React.useMemo(
    () => getInstallmentFilterOptions(activeInstallments ?? []),
    [activeInstallments],
  );

  const visibleInstallments = React.useMemo(
    () =>
      filterAndSortInstallments(activeInstallments ?? [], {
        personId,
        cardId,
        sort,
      }),
    [activeInstallments, personId, cardId, sort],
  );

  // Al cambiar de período, los filtros de entidades del mes anterior dejan de
  // aplicar para no mostrar una lista vacía sin explicación.
  React.useEffect(() => {
    setPersonId('');
    setCardId('');
  }, [currentPeriod]);

  const totalCount = activeInstallments?.length ?? 0;
  const visibleCount = visibleInstallments.length;
  const hasActiveFilters = Boolean(personId || cardId);

  const handleClearFilters = () => {
    setPersonId('');
    setCardId('');
  };

  if (!activeInstallments || activeInstallments.length === 0) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center p-6 sm:p-8 rounded-xl bg-surface border border-border-subtle text-center',
          className,
        )}
      >
        <div className="w-10 h-10 rounded-full bg-elevated flex items-center justify-center text-text-muted mb-2.5">
          <Receipt className="w-5 h-5" />
        </div>
        <h3 className="text-sm sm:text-base font-semibold text-text-primary">
          No hay cuotas activas este mes
        </h3>
        <p className="text-xs sm:text-sm text-text-muted mt-1 max-w-sm">
          No se registran compras ni cuotas pendientes para el período seleccionado.
        </p>
      </div>
    );
  }

  return (
    <section className={cn('flex flex-col gap-2.5', className)}>
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <Receipt className="w-4 h-4 text-text-muted shrink-0" />
          <h2 className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-text-muted">
            Cuotas activas del período
          </h2>
        </div>
        <span
          aria-live="polite"
          className="text-[11px] sm:text-xs font-mono tabular-nums text-text-muted shrink-0"
        >
          {visibleCount} de {totalCount} cuotas
        </span>
      </div>

      {/* Barra de filtros y orden en memoria */}
      <div className="rounded-xl border border-border-subtle bg-surface/70 p-3 sm:p-4 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto] gap-2.5 sm:items-end">
          <label className="flex flex-col gap-1 min-w-0">
            <span className="text-[11px] font-medium text-text-muted">
              Persona
            </span>
            <select
              aria-label="Filtrar cuotas por persona"
              value={personId}
              onChange={(event) => setPersonId(event.target.value)}
              className="h-9 w-full rounded-lg border border-border-subtle bg-elevated px-2.5 text-xs text-text-primary focus:border-accent-clp focus:outline-none focus:ring-1 focus:ring-accent-clp transition-colors"
            >
              <option value="">Todas las personas</option>
              {filterOptions.persons.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 min-w-0">
            <span className="text-[11px] font-medium text-text-muted">
              Tarjeta
            </span>
            <select
              aria-label="Filtrar cuotas por tarjeta"
              value={cardId}
              onChange={(event) => setCardId(event.target.value)}
              className="h-9 w-full rounded-lg border border-border-subtle bg-elevated px-2.5 text-xs text-text-primary focus:border-accent-clp focus:outline-none focus:ring-1 focus:ring-accent-clp transition-colors"
            >
              <option value="">Todas las tarjetas</option>
              {filterOptions.cards.map((card) => (
                <option key={card.id} value={card.id}>
                  {card.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 min-w-0">
            <span className="text-[11px] font-medium text-text-muted">
              Ordenar por
            </span>
            <select
              aria-label="Ordenar cuotas"
              value={sort}
              onChange={(event) =>
                setSort(event.target.value as InstallmentSort)
              }
              className="h-9 w-full rounded-lg border border-border-subtle bg-elevated px-2.5 text-xs text-text-primary focus:border-accent-clp focus:outline-none focus:ring-1 focus:ring-accent-clp transition-colors"
            >
              <option value="original">Orden original</option>
              <option value="date-desc">Fecha: más recientes</option>
              <option value="date-asc">Fecha: más antiguas</option>
              <option value="amount-desc">Monto: mayor a menor</option>
              <option value="amount-asc">Monto: menor a mayor</option>
            </select>
          </label>

          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleClearFilters}
              className="h-9 w-full sm:w-auto gap-1.5 text-xs text-text-muted hover:text-text-primary border-border-subtle hover:bg-elevated"
            >
              <X className="w-3.5 h-3.5" />
              <span>Limpiar filtros</span>
            </Button>
          )}
        </div>
      </div>

      {visibleInstallments.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-6 sm:p-8 rounded-xl bg-surface border border-border-subtle text-center">
          <div className="w-10 h-10 rounded-full bg-elevated flex items-center justify-center text-text-muted mb-2.5">
            <Filter className="w-5 h-5" />
          </div>
          <h3 className="text-sm sm:text-base font-semibold text-text-primary">
            No hay cuotas con estos filtros
          </h3>
          <p className="text-xs sm:text-sm text-text-muted mt-1 max-w-sm">
            Prueba con otra persona o tarjeta para ver más resultados.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClearFilters}
            className="mt-3 gap-1.5 text-xs border-border-subtle hover:bg-elevated"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restablecer filtros</span>
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {visibleInstallments.map((item) => {
            const card = cardsMap?.get(item.card_id);
            const maskedCard = card?.last_four_digits
              ? formatMaskedCard(card.last_four_digits)
              : null;

            const formattedDate = formatDate(item.purchase_date);
            const coverage = toSignedCents(item.external_refund_applied ?? '0');
            const netAmount = item.net_amount ?? item.installment_amount;
            const isCovered = coverage !== 0 && toSignedCents(netAmount) === 0;

            return (
              <div
                key={`${item.expense_id}-${item.installment_number}`}
                data-testid="active-installment-item"
                className="flex flex-col gap-3 p-3.5 sm:p-4 rounded-xl bg-surface border border-border-subtle shadow-xs hover:border-border-subtle/80 transition-colors"
              >
                {/* Fila superior: Concepto, tarjeta y badges */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm sm:text-base font-semibold text-text-primary break-words">
                        {item.description}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[11px] font-mono font-medium border border-border-subtle bg-elevated text-text-secondary shrink-0">
                        {item.installment_label}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-text-muted flex-wrap">
                      <CreditCard className="w-3.5 h-3.5 shrink-0" />
                      <span>{item.card_name}</span>
                      {maskedCard && (
                        <span className="font-mono text-xs text-text-muted">
                          {maskedCard}
                        </span>
                      )}
                      <span>•</span>
                      <span>{formattedDate}</span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-0.5 self-start sm:self-auto shrink-0">
                    <div className="flex items-center gap-2">
                      <CurrencyBadge currency={item.currency} />
                      <span
                        className={cn(
                          'text-base sm:text-lg font-mono tabular-nums font-bold',
                          isCovered ? 'text-accent-clp' : 'text-text-primary',
                        )}
                      >
                        {formatCurrency(netAmount, item.currency)}
                      </span>
                    </div>
                    {coverage !== 0 && (
                      <>
                        <span className="font-mono text-[10px] tabular-nums text-accent-clp">
                          {formatSignedCurrency(
                            item.external_refund_applied,
                            item.currency,
                          )}{' '}
                          devolución
                        </span>
                        <span className="font-mono text-[10px] tabular-nums text-text-muted">
                          Bruto {formatCurrency(item.installment_amount, item.currency)}
                        </span>
                      </>
                    )}
                    {isCovered && (
                      <Badge className="border-accent-clp/40 bg-accent-clp/20 px-1.5 py-0 text-[10px] text-accent-clp">
                        Cubierta
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Fila inferior: Desglose por persona y botón Ver cronograma */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2.5 border-t border-border-subtle/40">
                  {/* Chips de participantes */}
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    {coverage !== 0 && (
                      <span className="text-[10px] font-medium uppercase tracking-wider text-text-muted">
                        Reparto bruto
                      </span>
                    )}
                    {item.person_shares.map((share) => {
                      const person = personsMap?.get(share.person_id);
                      const colorHex = person?.color_hex?.trim()
                        ? person.color_hex
                        : FALLBACK_PERSON_COLOR;

                      return (
                        <div
                          key={share.person_id}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-border-subtle/60 bg-elevated/50 text-xs"
                        >
                          <span
                            style={{ backgroundColor: colorHex }}
                            className="w-2 h-2 rounded-full shrink-0"
                            aria-hidden="true"
                          />
                          <span className="font-medium text-text-primary truncate max-w-[100px]">
                            {share.person_name}
                          </span>
                          <span className="font-mono tabular-nums text-text-muted font-medium">
                            {formatCurrency(share.amount, item.currency)}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Botón Ver cronograma accesible e independiente */}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedExpenseId(item.expense_id)}
                    aria-label={`Ver cronograma de amortización de ${item.description}`}
                    className="h-10 sm:h-8 px-3 gap-1.5 text-xs text-text-primary border-border-subtle hover:bg-elevated hover:border-accent-usd/40 transition-colors w-full sm:w-auto shrink-0"
                  >
                    <CalendarRange className="w-3.5 h-3.5 text-accent-usd" />
                    <span>Ver cronograma</span>
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Drawer adaptativo reutilizado */}
      <ExpenseScheduleDrawer
        expenseId={selectedExpenseId}
        open={Boolean(selectedExpenseId)}
        onOpenChange={(open) => {
          if (!open) setSelectedExpenseId(null);
        }}
        activePeriod={currentPeriod}
      />
    </section>
  );
}
