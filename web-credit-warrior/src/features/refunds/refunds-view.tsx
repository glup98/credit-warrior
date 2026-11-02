'use client';

import * as React from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { AlertCircle, Plus, RefreshCw } from 'lucide-react';
import { useRefunds } from '@/hooks/queries/use-refunds';
import { useCards } from '@/hooks/queries/use-cards';
import { useExpenses } from '@/hooks/queries/use-expenses';
import { cn } from '@/lib/utils';
import {
  RefundFiltersBar,
  mapSearchParamsToRefundFilters,
} from './components/refund-filters-bar';
import { RefundList } from './components/refund-list';
import { RefundFormDialog } from './components/refund-form-dialog';
import { RefundDeleteDialog } from './components/refund-delete-dialog';
import { Button } from '@/components/ui/button';
import type { RefundRead } from '@/types/api.types';

export interface RefundsViewProps {
  className?: string;
}

/**
 * Coordinator of the refunds view (/refunds).
 *
 * - Syncs URL filters (`card_id`, `expense_id`, `destination`, `from`, `to`) with the API.
 * - Orchestrates creation, edition and deletion without leaving the list.
 * - Never recalculates balances: the list renders persisted refund records only.
 */
export function RefundsView({ className }: RefundsViewProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const filters = React.useMemo(
    () => mapSearchParamsToRefundFilters(searchParams),
    [searchParams],
  );

  const {
    data: refunds = [],
    isLoading: isRefundsLoading,
    isError,
    refetch,
  } = useRefunds(filters);

  const { data: cards = [], isLoading: isCardsLoading } = useCards();
  const { data: expenses = [], isLoading: isExpensesLoading } = useExpenses();

  const cardsMap = React.useMemo(
    () => new Map(cards.map((card) => [card.id, card])),
    [cards],
  );
  const expensesMap = React.useMemo(
    () => new Map(expenses.map((expense) => [expense.id, expense])),
    [expenses],
  );

  const isFiltered = Boolean(
    filters.card_id ||
      filters.expense_id ||
      filters.destination ||
      filters.date_from ||
      filters.date_to,
  );

  const [isFormOpen, setIsFormOpen] = React.useState(false);
  const [editingRefund, setEditingRefund] = React.useState<RefundRead | null>(null);
  const [deletingRefund, setDeletingRefund] = React.useState<RefundRead | null>(null);

  const handleClearFilters = React.useCallback(() => {
    router.replace(pathname, { scroll: false });
  }, [router, pathname]);

  const isFormMounted = isFormOpen || Boolean(editingRefund);
  const isLoading = isRefundsLoading || isCardsLoading || isExpensesLoading;

  return (
    <div className={cn('space-y-4', className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <RefundFiltersBar className="flex-1" />
        <Button
          type="button"
          onClick={() => setIsFormOpen(true)}
          className="min-h-[44px] shrink-0 gap-2 bg-accent-clp font-medium text-bg-canvas shadow-xs hover:bg-accent-clp/90 sm:min-h-[36px]"
        >
          <Plus className="h-4 w-4" />
          <span>Nueva devolución</span>
        </Button>
      </div>

      {isError ? (
        <div
          role="alert"
          className="space-y-3 rounded-xl border border-accent-danger/30 bg-accent-danger/10 p-6 text-center"
        >
          <div className="flex justify-center text-accent-danger">
            <AlertCircle className="h-8 w-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-text-primary">
              Error al cargar las devoluciones
            </h3>
            <p className="text-sm text-text-muted">
              No pudimos conectar con el servidor para obtener tus devoluciones. Verifica
              tu conexión.
            </p>
          </div>
          <div>
            <Button
              type="button"
              variant="outline"
              onClick={() => refetch()}
              className="inline-flex items-center gap-2"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Reintentar</span>
            </Button>
          </div>
        </div>
      ) : (
        <RefundList
          refunds={refunds}
          isLoading={isLoading}
          isFiltered={isFiltered}
          cardsMap={cardsMap}
          expensesMap={expensesMap}
          onEdit={(refund) => setEditingRefund(refund)}
          onDelete={(refund) => setDeletingRefund(refund)}
          onClearFilters={handleClearFilters}
          onCreate={() => setIsFormOpen(true)}
        />
      )}

      {isFormMounted && (
        <RefundFormDialog
          open
          refund={editingRefund}
          onOpenChange={(open) => {
            if (!open) {
              setIsFormOpen(false);
              setEditingRefund(null);
            }
          }}
        />
      )}

      <RefundDeleteDialog
        refund={deletingRefund}
        card={deletingRefund ? (cardsMap.get(deletingRefund.card_id) ?? null) : null}
        open={Boolean(deletingRefund)}
        onOpenChange={(open) => {
          if (!open) setDeletingRefund(null);
        }}
      />
    </div>
  );
}
