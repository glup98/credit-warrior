'use client';

import * as React from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { Filter, X } from 'lucide-react';
import { useCards } from '@/hooks/queries/use-cards';
import { useExpenses } from '@/hooks/queries/use-expenses';
import { formatMaskedCard } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
  RefundDestinationEnum,
  RefundFilters,
} from '@/types/api.types';

export interface RefundFiltersBarProps {
  className?: string;
}

/**
 * Maps the URL search params to the refund API filter contract.
 * The URL uses short `from`/`to`; the API expects `date_from`/`date_to`.
 */
export function mapSearchParamsToRefundFilters(
  searchParams: URLSearchParams | { get: (key: string) => string | null },
): RefundFilters {
  const cardId = searchParams.get('card_id') || undefined;
  const expenseId = searchParams.get('expense_id') || undefined;
  const rawDestination = searchParams.get('destination');
  const destination: RefundDestinationEnum | undefined =
    rawDestination === 'CARD' || rawDestination === 'EXTERNAL' ? rawDestination : undefined;

  return {
    card_id: cardId,
    expense_id: expenseId,
    destination,
    date_from: searchParams.get('from') || undefined,
    date_to: searchParams.get('to') || undefined,
  };
}

const selectClassName =
  'h-9 rounded-lg border border-border-subtle bg-elevated px-2.5 text-xs text-text-primary transition-colors focus:border-accent-clp focus:outline-none focus:ring-1 focus:ring-accent-clp disabled:cursor-not-allowed disabled:opacity-50';

/**
 * Refund filters synchronized bidirectionally with the URL.
 * The expense filter stays disabled until a card narrows the option list.
 */
export function RefundFiltersBar({ className }: RefundFiltersBarProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const { data: cards = [] } = useCards();
  const { data: expenses = [] } = useExpenses();

  const currentCardId = searchParams.get('card_id') ?? '';
  const currentExpenseId = searchParams.get('expense_id') ?? '';
  const currentDestination = searchParams.get('destination') ?? '';
  const currentFrom = searchParams.get('from') ?? '';
  const currentTo = searchParams.get('to') ?? '';

  const availableExpenses = React.useMemo(() => {
    if (!currentCardId) return [];
    return expenses.filter((expense) => expense.card_id === currentCardId);
  }, [expenses, currentCardId]);

  const hasActiveFilters = Boolean(
    currentCardId || currentExpenseId || currentDestination || currentFrom || currentTo,
  );

  const commit = (nextParams: URLSearchParams) => {
    const queryString = nextParams.toString();
    router.replace(queryString ? `${pathname}?${queryString}` : pathname, {
      scroll: false,
    });
  };

  const handleParamChange = (key: string, value: string) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    if (value.trim()) {
      nextParams.set(key, value.trim());
    } else {
      nextParams.delete(key);
    }
    commit(nextParams);
  };

  const handleCardChange = (value: string) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    if (value) {
      nextParams.set('card_id', value);
    } else {
      nextParams.delete('card_id');
    }
    nextParams.delete('expense_id');
    commit(nextParams);
  };

  const handleClearFilters = () => {
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.delete('card_id');
    nextParams.delete('expense_id');
    nextParams.delete('destination');
    nextParams.delete('from');
    nextParams.delete('to');
    commit(nextParams);
  };

  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-xl border border-border-subtle bg-surface/80 p-3 shadow-xs backdrop-blur-xs sm:p-4',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="mr-1 hidden shrink-0 items-center gap-1.5 text-xs font-medium text-text-muted sm:flex">
          <Filter className="h-3.5 w-3.5 text-text-muted/80" />
          <span>Filtros:</span>
        </div>

        <select
          aria-label="Filtrar por tarjeta"
          value={currentCardId}
          onChange={(event) => handleCardChange(event.target.value)}
          className={cn(selectClassName, 'min-w-[160px]')}
        >
          <option value="">Todas las tarjetas</option>
          {cards.map((card) => (
            <option key={card.id} value={card.id}>
              {card.name}
              {card.last_four_digits ? ` ${formatMaskedCard(card.last_four_digits)}` : ''} (
              {card.currency})
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrar por compra"
          value={currentExpenseId}
          onChange={(event) => handleParamChange('expense_id', event.target.value)}
          disabled={!currentCardId}
          className={cn(selectClassName, 'min-w-[180px] max-w-[260px]')}
        >
          <option value="">Todas las compras</option>
          {availableExpenses.map((expense) => (
            <option key={expense.id} value={expense.id}>
              {expense.description}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrar por destino"
          value={currentDestination}
          onChange={(event) => handleParamChange('destination', event.target.value)}
          className={cn(selectClassName, 'min-w-[140px]')}
        >
          <option value="">Todos los destinos</option>
          <option value="CARD">Tarjeta</option>
          <option value="EXTERNAL">Externo</option>
        </select>

        <input
          type="date"
          aria-label="Desde"
          value={currentFrom}
          onChange={(event) => handleParamChange('from', event.target.value)}
          className={cn(selectClassName, 'font-mono [color-scheme:dark]')}
        />

        <input
          type="date"
          aria-label="Hasta"
          value={currentTo}
          onChange={(event) => handleParamChange('to', event.target.value)}
          className={cn(selectClassName, 'font-mono [color-scheme:dark]')}
        />

        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleClearFilters}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle bg-elevated px-2.5 text-xs font-medium text-text-muted transition-colors hover:text-accent-danger focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-danger"
          >
            <X className="h-3.5 w-3.5" />
            <span>Limpiar filtros</span>
          </button>
        )}
      </div>
    </div>
  );
}
