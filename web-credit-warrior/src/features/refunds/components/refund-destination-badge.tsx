import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { RefundDestinationEnum } from '@/types/api.types';

export interface RefundDestinationBadgeProps {
  destination: RefundDestinationEnum;
  className?: string;
}

/**
 * Visual identifier for a refund destination.
 * CARD reduces card debt; EXTERNAL is cash received outside the card.
 */
export function RefundDestinationBadge({
  destination,
  className,
}: RefundDestinationBadgeProps) {
  const isCard = destination === 'CARD';

  return (
    <Badge
      variant="outline"
      className={cn(
        'px-1.5 py-0 text-[10px] font-medium',
        isCard
          ? 'border-accent-clp/40 bg-accent-clp/10 text-accent-clp'
          : 'border-accent-usd/40 bg-accent-usd/10 text-accent-usd',
        className,
      )}
    >
      {isCard ? 'Tarjeta' : 'Externo'}
    </Badge>
  );
}
