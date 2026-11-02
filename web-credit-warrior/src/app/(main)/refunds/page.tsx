import React, { Suspense } from 'react';
import { RefundsView } from '@/features/refunds/refunds-view';

/**
 * Fallback estructurado que mantiene la geometría de la barra de filtros
 * y las filas mientras se resuelven los parámetros de búsqueda de la URL.
 */
function RefundsLoadingFallback() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Cargando devoluciones">
      <div className="h-16 w-full animate-pulse rounded-xl border border-border-subtle bg-surface/50" />
      <div className="space-y-3">
        <div className="h-24 animate-pulse rounded-xl border border-border-subtle bg-surface" />
        <div className="h-24 animate-pulse rounded-xl border border-border-subtle bg-surface" />
        <div className="h-24 animate-pulse rounded-xl border border-border-subtle bg-surface" />
      </div>
    </div>
  );
}

/**
 * Página de Devoluciones (/refunds).
 * Envuelve RefundsView en <Suspense> para compatibilidad con useSearchParams()
 * en Next.js 15 App Router.
 */
export default function RefundsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-text-primary">
          Devoluciones
        </h2>
        <p className="mt-1 text-sm text-text-muted">
          Audita el dinero que volvió de tus compras y a dónde llegó: saldo a favor en la
          tarjeta o reembolso a tu cuenta.
        </p>
      </div>

      <Suspense fallback={<RefundsLoadingFallback />}>
        <RefundsView />
      </Suspense>
    </div>
  );
}
