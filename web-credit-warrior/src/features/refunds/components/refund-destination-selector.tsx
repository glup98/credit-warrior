'use client';

import * as React from 'react';
import { CreditCard, Wallet } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { RefundDestinationEnum } from '@/types/api.types';

interface DestinationOption {
  value: RefundDestinationEnum;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

const DESTINATION_OPTIONS: DestinationOption[] = [
  {
    value: 'CARD',
    title: 'Saldo a favor en la tarjeta',
    description: 'Reduce la deuda de la tarjeta. Si sobra, se arrastra al mes siguiente.',
    icon: CreditCard,
  },
  {
    value: 'EXTERNAL',
    title: 'A mi cuenta o efectivo',
    description:
      'No reduce la deuda de la tarjeta. Cubre las cuotas que vencen desde la fecha de la devolución.',
    icon: Wallet,
  },
];

export interface RefundDestinationSelectorProps {
  value?: RefundDestinationEnum;
  onChange: (value: RefundDestinationEnum) => void;
  disabled?: boolean;
  error?: boolean;
  className?: string;
}

/**
 * Two-choice destination selector. No silent default: the consequence of each
 * option is written in place because the financial effect is materially different.
 */
export function RefundDestinationSelector({
  value,
  onChange,
  disabled = false,
  error = false,
  className,
}: RefundDestinationSelectorProps) {
  return (
    <fieldset
      className={cn('space-y-2 text-left', className)}
      aria-invalid={error || undefined}
    >
      <legend className="text-xs font-medium text-text-primary">
        ¿A dónde volvió el dinero? <span className="text-accent-danger">*</span>
      </legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {DESTINATION_OPTIONS.map((option) => {
          const Icon = option.icon;
          const isSelected = value === option.value;
          return (
            <label
              key={option.value}
              className={cn(
                'relative flex cursor-pointer gap-2.5 rounded-xl border p-3 transition-colors focus-within:ring-1 focus-within:ring-accent-clp',
                isSelected
                  ? 'border-accent-clp bg-accent-clp/10'
                  : 'border-border-subtle bg-elevated/40 hover:border-border-subtle/80',
                error && !value && 'border-accent-danger/60',
                disabled && 'cursor-not-allowed opacity-60',
              )}
            >
              <input
                type="radio"
                name="refund-destination"
                value={option.value}
                checked={isSelected}
                onChange={() => onChange(option.value)}
                disabled={disabled}
                className="sr-only"
              />
              <span
                className={cn(
                  'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                  isSelected ? 'bg-accent-clp/15 text-accent-clp' : 'bg-elevated text-text-muted',
                )}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className="space-y-0.5 min-w-0">
                <span className="block text-xs font-semibold text-text-primary">
                  {option.title}
                </span>
                <span className="block text-[11px] leading-snug text-text-muted">
                  {option.description}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
