import Link from 'next/link';
import { ExternalLink, Undo2 } from 'lucide-react';
import { formatDate, formatSignedCurrency } from '@/lib/formatters';
import { RefundDestinationBadge } from '@/features/refunds/components/refund-destination-badge';
import { cn } from '@/lib/utils';
import type { CardRead, RefundItem } from '@/types/api.types';

export interface RefundItemsSectionProps {
  refundItems: RefundItem[];
  cardsMap?: Map<string, CardRead>;
  className?: string;
}

/**
 * Refunds effective in the selected period, rendered as informational negative lines.
 *
 * `refund_items[].amount` is the full refund, not the applied portion: these lines are
 * never summed into the KPIs because `total_due` and `out_of_pocket` already include
 * the applied amounts. A linked refund points to the filtered expense list.
 */
export function RefundItemsSection({
  refundItems,
  cardsMap,
  className,
}: RefundItemsSectionProps) {
  if (!refundItems || refundItems.length === 0) {
    return null;
  }

  return (
    <section className={cn('flex flex-col gap-2.5', className)}>
      <div className="flex items-center gap-2 px-1">
        <Undo2 className="w-4 h-4 text-text-muted" />
        <h2 className="text-xs sm:text-sm font-semibold uppercase tracking-wider text-text-muted">
          Devoluciones del período
        </h2>
      </div>

      <div className="flex flex-col divide-y divide-border-subtle/40 rounded-xl border border-border-subtle bg-surface p-2 sm:p-3">
        {refundItems.map((item) => {
          const card = cardsMap?.get(item.card_id);
          const currency = card?.currency ?? 'CLP';
          const isLinked = Boolean(item.expense_id);
          const href = isLinked
            ? `/expenses?card_id=${item.card_id}&q=${encodeURIComponent(item.description)}`
            : null;

          return (
            <div
              key={item.refund_id}
              className="flex items-start justify-between gap-3 py-2.5 first:pt-1 last:pb-1"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <RefundDestinationBadge destination={item.destination} />
                  <span className="text-[11px] text-text-muted">
                    {formatDate(item.refund_date)}
                  </span>
                  <span className="text-[11px] text-text-muted">· {item.card_name}</span>
                </div>

                {href ? (
                  <Link
                    href={href}
                    className="inline-flex max-w-full items-center gap-1 rounded text-sm font-medium text-text-primary transition-colors hover:text-accent-clp focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-clp"
                  >
                    <span className="truncate">{item.description}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </Link>
                ) : (
                  <p className="truncate text-sm font-medium text-text-primary">
                    Devolución de tarjeta
                    {item.description ? (
                      <span className="text-text-muted"> · {item.description}</span>
                    ) : null}
                  </p>
                )}

                {item.notes && (
                  <p className="truncate text-[11px] text-text-muted">{item.notes}</p>
                )}
              </div>

              <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-accent-clp">
                {formatSignedCurrency(item.amount, currency)}
              </span>
            </div>
          );
        })}
      </div>

      <p className="px-1 text-[11px] text-text-muted">
        Cada línea muestra el monto completo de la devolución; los netos ya están
        incluidos en los totales del período.
      </p>
    </section>
  );
}
