'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useDeleteRefund } from '@/hooks/queries/use-refunds';
import { queryKeys } from '@/lib/query-keys';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { ApiError } from '@/services/api-client';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import type { CardRead, RefundRead } from '@/types/api.types';

export interface RefundDeleteDialogProps {
  refund: RefundRead | null;
  card?: CardRead | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSuccess?: () => void;
}

/**
 * Destructive confirmation for a refund. Identifies the exact record
 * (amount, date, card, destination) and refreshes every derived balance.
 */
export function RefundDeleteDialog({
  refund,
  card,
  open = false,
  onOpenChange,
  onSuccess,
}: RefundDeleteDialogProps) {
  const [isDeleting, setIsDeleting] = React.useState(false);
  const deleteMutation = useDeleteRefund();
  const queryClient = useQueryClient();

  if (!refund) {
    return null;
  }

  const currency = card?.currency ?? 'CLP';
  const destinationLabel = refund.destination === 'CARD' ? 'Tarjeta' : 'Externo';

  const handleConfirm = async (event: React.MouseEvent) => {
    event.preventDefault();
    if (isDeleting) return;

    setIsDeleting(true);
    try {
      await deleteMutation.mutateAsync(refund.id);
      toast.success('Devolución eliminada');
      onSuccess?.();
      onOpenChange?.(false);
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 404) {
        toast.info('La devolución seleccionada ya no existe');
        queryClient.invalidateQueries({ queryKey: queryKeys.refunds.all });
        queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
        onSuccess?.();
        onOpenChange?.(false);
      } else {
        toast.error('No se pudo eliminar la devolución');
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Eliminar esta devolución?</AlertDialogTitle>
          <AlertDialogDescription>
            Se eliminará la devolución de{' '}
            <span className="font-mono font-semibold text-text-primary">
              {formatCurrency(refund.amount, currency)}
            </span>{' '}
            del{' '}
            <span className="font-semibold text-text-primary">
              {formatDate(refund.refund_date)}
            </span>{' '}
            en la tarjeta{' '}
            <span className="font-semibold text-text-primary">
              {card?.name ?? 'seleccionada'}
            </span>{' '}
            con destino{' '}
            <span className="font-semibold text-text-primary">{destinationLabel}</span>. Los
            saldos derivados se recalculan automáticamente.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isDeleting}
            onClick={handleConfirm}
          >
            {isDeleting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                <span>Eliminando...</span>
              </>
            ) : (
              'Eliminar devolución'
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
