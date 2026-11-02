# Tareas de Implementación 010 — Devoluciones: Registro, Ciclo de Vida e Integración Financiera (`010-refunds`)

- **Estado:** borrador
- **Versión:** 1.0.0
- **Fecha:** 2026-10-30
- **Plan Técnico:** [`specs/010-refunds/plan.md`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/specs/010-refunds/plan.md)
- **Especificación Relacionada:** [`specs/010-refunds/spec.md`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/specs/010-refunds/spec.md) (v1.0.0, aprobado)

---

## Tareas Secuenciales Atómicas (T1 a T10)

### [x] T1: Sincronización del Contrato Local, Tipos TypeScript y Esquemas Zod (TDD)
- **Tipo:** Contrato + TDD
- **RFs cubiertos:** RF-01, RF-02, RF-03, RF-10, RF-14
- **Archivos involucrados:**
  - [`docs/openapi.json`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/docs/openapi.json) (modificado)
  - [`docs/resume-api.md`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/docs/resume-api.md) (modificado)
  - [`src/types/api.types.ts`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/types/api.types.ts) (modificado)
  - [`src/schemas/refund.schema.ts`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/schemas/refund.schema.ts) (nuevo)
  - [`src/schemas/refund.schema.test.ts`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/schemas/refund.schema.test.ts) (nuevo)
- **Descripción:**
  1. Sincronizar el contrato local con `api-credit-warrior` (commit `0bb6d25`):
     - En `docs/openapi.json`, incorporar `external_refund_applied` y `net_amount` en `InstallmentScheduleItem`.
     - En `docs/resume-api.md` §3.4, actualizar la fila del cronograma, agregar el response de ejemplo y las reglas de cobertura; en §5, agregar la cláusula de `net_amount` al checklist.
  2. En `src/types/api.types.ts`:
     - Definir `RefundDestinationEnum = 'CARD' | 'EXTERNAL'`, `RefundCreate`, `RefundUpdate`, `RefundRead` y `RefundFilters`.
     - Definir `RefundItem` para `refund_items`.
     - Extender opcionalmente, sin romper compatibilidad: `DashboardSummaryResponse.out_of_pocket_by_currency` y `refund_items`; `CardMonthlySummary.card_refunds_generated`, `card_refunds_applied`, `credit_balance_carried`, `external_refunds_applied`, `unapplied_refund_balance`, `out_of_pocket`; `CardPersonBreakdown.card_refund_share`, `external_refund_share`, `net_card_due`, `net_out_of_pocket`; `PersonMonthlySummary.out_of_pocket_by_currency`, `refunds_by_currency`; `ActiveInstallmentItem.external_refund_applied`, `net_amount`; `InstallmentScheduleItem.external_refund_applied`, `net_amount`.
  3. En `src/schemas/refund.schema.ts`:
     - `refundCreateSchema` estricto con `card_id` UUID, `expense_id` UUID nullable opcional, `amount` string con máximo 2 decimales y mayor a 0, `refund_date` ISO, `destination` enum y `notes` máximo 2000 nullable.
     - `refundUpdateSchema` parcial, estricto, con al menos un campo.
     - Validación de fecha mínima contra `purchase_date` cuando hay compra (comparación de strings ISO).
  4. En `refund.schema.test.ts`: monto `"0"` y `"0.001"` rechazados; `"1000.6"` aceptado; `.strict()` rechaza llaves extra; `PATCH` vacío rechazado; notas de 2001 rechazadas; fecha anterior a la compra rechazada.
- **Hecho cuando:**
  `npx vitest run src/schemas/refund.schema.test.ts` pasa al 100% en verde y `npx tsc --noEmit` compila sin errores.

---

### [x] T2: Servicio HTTP, Query Keys y Hooks TanStack Query con Invalidación en Cascada (TDD)
- **Tipo:** TDD
- **RFs cubiertos:** RF-01, RF-02, RF-03, RF-04, RF-05, RF-10
- **Archivos involucrados:**
  - [`src/lib/query-keys.ts`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/lib/query-keys.ts) (modificado)
  - [`src/services/refunds.service.ts`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/services/refunds.service.ts) (nuevo)
  - [`src/services/refunds.service.test.ts`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/services/refunds.service.test.ts) (nuevo)
  - [`src/hooks/queries/use-refunds.ts`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/hooks/queries/use-refunds.ts) (nuevo)
  - [`src/hooks/queries/use-refunds.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/hooks/queries/use-refunds.test.tsx) (nuevo)
- **Descripción:**
  1. En `queryKeys`, agregar la fábrica `refunds` con `all`, `list(filters)` y `detail(id)`.
  2. En `refunds.service.ts`, implementar `listRefunds`, `getRefund`, `createRefund`, `updateRefund` y `deleteRefund` sobre `apiClient`, con filtros serializados y soporte de `204`.
  3. En `use-refunds.ts`, implementar `useRefunds(filters)`, `useRefund(id)`, `useCreateRefund`, `useUpdateRefund` y `useDeleteRefund`. Toda mutación invalida `refunds.all`, `expenses.all` y `dashboard.all`.
  4. En las pruebas: consulta con y sin filtros, creación/edición/eliminación e invalidación de las tres familias. Verificar explícitamente que el cronograma se invalida vía `expenses.all`.
- **Hecho cuando:**
  `npx vitest run src/services/refunds.service.test.ts src/hooks/queries/use-refunds.test.tsx` pasa al 100% en verde y `npx tsc --noEmit` compila sin errores.

---

### [x] T3: Utilidades del Restante y Formulario Adaptativo `RefundFormDialog` (TDD)
- **Tipo:** TDD
- **RFs cubiertos:** RF-01, RF-02, RF-03, RF-13
- **Archivos involucrados:**
  - [`src/features/refunds/utils/refund-amounts.ts`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/utils/refund-amounts.ts) (nuevo)
  - [`src/features/refunds/utils/refund-amounts.test.ts`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/utils/refund-amounts.test.ts) (nuevo)
  - [`src/features/refunds/components/refund-form-dialog.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/components/refund-form-dialog.tsx) (nuevo)
  - [`src/features/refunds/components/refund-form-dialog.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/components/refund-form-dialog.test.tsx) (nuevo)
  - [`src/features/refunds/components/refund-destination-selector.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/components/refund-destination-selector.tsx) (nuevo)
- **Descripción:**
  1. Implementar `refund-amounts.ts` con funciones puras: suma de `amount` ya devueltos (excluyendo la devolución en edición cuando corresponda) y restante contra `total_amount`, todo con `toCents()`; restante nunca negativo para presentación.
  2. Implementar `RefundFormDialog` adaptativo (`Dialog` en escritorio, `Drawer` en móvil) con React Hook Form + `zodResolver`:
     - Destino sin default, con explicación de consecuencia por opción.
     - Tarjeta y compra bloqueadas en contexto de compra; compra opcional y filtrada en contexto tarjeta.
     - Al cambiar tarjeta se limpia la compra y se refresca el listado de compras disponibles.
     - Fecha mínima igual a `purchase_date` cuando hay compra.
     - Restante informativo y estado *"Compra totalmente devuelta"*.
     - En edición, construir el `PATCH` solo con campos sucios y permitir `expense_id: null` y `notes: null`.
     - Mapear `422` por campo con `mapPydanticErrorsToForm`; `404` con toast y refresco.
  3. Pruebas: destino sin default, bloqueo de contexto, limpieza al cambiar tarjeta, restante en CLP y USD, payload sucio, `422` y `404`.
- **Hecho cuando:**
  `npx vitest run src/features/refunds/utils/refund-amounts.test.ts src/features/refunds/components/refund-form-dialog.test.tsx` pasa al 100% en verde y `npx tsc --noEmit` compila sin errores.

---

### [x] T4: Bloque de Devoluciones de la Compra y Cobertura por Cuota en el Cronograma (TDD)
- **Tipo:** TDD
- **RFs cubiertos:** RF-01, RF-10, RF-13
- **Archivos involucrados:**
  - [`src/features/refunds/components/expense-refunds-block.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/components/expense-refunds-block.tsx) (nuevo)
  - [`src/features/refunds/components/expense-refunds-block.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/components/expense-refunds-block.test.tsx) (nuevo)
  - [`src/features/expenses/components/expense-schedule-drawer.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/expenses/components/expense-schedule-drawer.tsx) (modificado)
  - [`src/features/expenses/components/expense-schedule-drawer.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/expenses/components/expense-schedule-drawer.test.tsx) (modificado)
- **Descripción:**
  1. Implementar `ExpenseRefundsBlock`:
     - Consume `useRefunds({ expense_id })` y lista devoluciones con insignia `CARD`/`EXTERNAL`, monto positivo, fecha y notas.
     - Muestra el restante informativo y la acción *"Registrar devolución"* que abre `RefundFormDialog` en contexto de compra.
     - Cuando hay devoluciones `CARD` y ninguna `EXTERNAL`, muestra la nota explicativa de crédito a nivel tarjeta.
  2. En `ExpenseScheduleDrawer`:
     - Renderizar cobertura y neto solo si alguna cuota trae `external_refund_applied != "0"`.
     - `net_amount` como cifra principal, `installment_amount` como bruta secundaria y badge de cuota cubierta cuando `net_amount` es `"0"`.
     - Rotular `person_shares` como reparto bruto y usar `net_amount ?? installment_amount`.
     - Integrar `ExpenseRefundsBlock` al pie del cronograma.
  3. Pruebas: cronograma sin devoluciones idéntico al actual, con cobertura, cuota totalmente cubierta, shares brutas, nota de `CARD` y apertura del formulario precargado.
- **Hecho cuando:**
  `npx vitest run src/features/refunds/components/expense-refunds-block.test.tsx src/features/expenses/components/expense-schedule-drawer.test.tsx` pasa al 100% en verde y `npx tsc --noEmit` compila sin errores.

---

### [x] T5: Vista de Devoluciones `/refunds` con Filtros, Edición y Eliminación (TDD)
- **Tipo:** TDD
- **RFs cubiertos:** RF-02, RF-03, RF-04, RF-05
- **Archivos involucrados:**
  - [`src/app/(main)/refunds/page.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/app/(main)/refunds/page.tsx) (nuevo)
  - [`src/features/refunds/refunds-view.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/refunds-view.tsx) (nuevo)
  - [`src/features/refunds/refunds-view.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/refunds-view.test.tsx) (nuevo)
  - [`src/features/refunds/components/refund-list.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/components/refund-list.tsx) (nuevo)
  - [`src/features/refunds/components/refund-list.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/components/refund-list.test.tsx) (nuevo)
  - [`src/features/refunds/components/refund-filters-bar.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/components/refund-filters-bar.tsx) (nuevo)
  - [`src/features/refunds/components/refund-filters-bar.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/components/refund-filters-bar.test.tsx) (nuevo)
  - [`src/features/refunds/components/refund-delete-dialog.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/components/refund-delete-dialog.tsx) (nuevo)
  - [`src/features/refunds/components/refund-delete-dialog.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/components/refund-delete-dialog.test.tsx) (nuevo)
  - [`src/features/refunds/components/refund-destination-badge.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/components/refund-destination-badge.tsx) (nuevo)
- **Descripción:**
  1. Implementar `RefundsView`: filtros sincronizados en URL (`card_id`, `expense_id`, `destination`, `from`, `to`), listado, apertura de formulario en modo creación y edición, y eliminación con confirmación.
  2. Implementar `RefundFiltersBar`: tarjeta, compra dependiente de la tarjeta, destino y rango de fechas; opción de limpiar filtros.
  3. Implementar `RefundList` y `RefundDestinationBadge`: fecha, tarjeta, compra o *"Devolución de tarjeta"*, monto positivo, insignia, notas y acciones con `aria-label` específico.
  4. Implementar `RefundDeleteDialog` con tarjeta, monto y destino, y sin diálogos nativos.
  5. Crear la ruta `/refunds` que monta la vista bajo el layout principal.
  6. Pruebas: listado, estado vacío, filtros combinados, apertura del formulario desde la cabecera, edición y eliminación.
- **Hecho cuando:**
  `npx vitest run src/features/refunds/refunds-view.test.tsx src/features/refunds/components/refund-list.test.tsx src/features/refunds/components/refund-filters-bar.test.tsx src/features/refunds/components/refund-delete-dialog.test.tsx` pasa al 100% en verde y `npx tsc --noEmit` compila sin errores.

---

### [x] T6: Dashboard — Doble KPI por Moneda y Caja Real en la Proyección (TDD)
- **Tipo:** TDD
- **RFs cubiertos:** RF-06, RF-11, RF-14
- **Archivos involucrados:**
  - [`src/features/dashboard/components/currency-kpi-cards.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/dashboard/components/currency-kpi-cards.tsx) (modificado)
  - [`src/features/dashboard/components/currency-kpi-cards.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/dashboard/components/currency-kpi-cards.test.tsx) (modificado)
  - [`src/features/dashboard/components/projection-chart.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/dashboard/components/projection-chart.tsx) (modificado)
  - [`src/features/dashboard/components/projection-chart.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/dashboard/components/projection-chart.test.tsx) (modificado)
  - [`src/features/dashboard/dashboard-view.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/dashboard/dashboard-view.tsx) (modificado)
- **Descripción:**
  1. `CurrencyKpiCards`: recibir `outOfPocketByCurrency` y mostrar dos cifras por moneda (*"Deuda de tarjeta"* y *"Caja real"*), con subtítulo cuando coinciden y tratamiento de saldo a favor cuando la caja es negativa.
  2. `ProjectionChart`: superponer una línea de caja real por período (`out_of_pocket_by_currency[currency]`) solo cuando algún período difiere de la deuda; mantener las barras apiladas por persona.
  3. `DashboardView`: pasar el nuevo dato y mantener el resto de la composición.
  4. Pruebas: dos cifras, coincidencia, caja negativa, línea presente/ausente y compatibilidad sin campos nuevos.
- **Hecho cuando:**
  `npx vitest run src/features/dashboard/components/currency-kpi-cards.test.tsx src/features/dashboard/components/projection-chart.test.tsx` pasa al 100% en verde y `npx tsc --noEmit` compila sin errores.

---

### [x] T7: Dashboard — Desglose por Tarjeta y por Persona con Devoluciones (TDD)
- **Tipo:** TDD
- **RFs cubiertos:** RF-07, RF-11
- **Archivos involucrados:**
  - [`src/features/dashboard/components/card-breakdown-section.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/dashboard/components/card-breakdown-section.tsx) (modificado)
  - [`src/features/dashboard/components/card-breakdown-section.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/dashboard/components/card-breakdown-section.test.tsx) (modificado)
  - [`src/features/dashboard/components/person-breakdown-section.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/dashboard/components/person-breakdown-section.tsx) (modificado)
  - [`src/features/dashboard/components/person-breakdown-section.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/dashboard/components/person-breakdown-section.test.tsx) (modificado)
- **Descripción:**
  1. `CardBreakdownSection`: mostrar condicionalmente `card_refunds_applied`, `external_refunds_applied` (negativos), `credit_balance_carried` y `unapplied_refund_balance` (positivos), y cerrar con `total_due` y `out_of_pocket`. En `by_person`, mostrar `amount_due` bruto, shares negativas y `net_card_due`/`net_out_of_pocket` como netos.
  2. `PersonBreakdownSection`: mostrar deuda neta, caja real y `refunds_by_currency` como línea informativa; `net_card_due` negativo como saldo a favor.
  3. Pruebas: líneas ausentes en `"0"`, signos correctos, mantención no reducida, netos por persona y saldo a favor.
- **Hecho cuando:**
  `npx vitest run src/features/dashboard/components/card-breakdown-section.test.tsx src/features/dashboard/components/person-breakdown-section.test.tsx` pasa al 100% en verde y `npx tsc --noEmit` compila sin errores.

---

### [x] T8: Dashboard — Cuotas con Cobertura, Devoluciones del Período y Estado Vacío (TDD)
- **Tipo:** TDD
- **RFs cubiertos:** RF-08, RF-09, RF-14
- **Archivos involucrados:**
  - [`src/features/dashboard/components/active-installments-section.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/dashboard/components/active-installments-section.tsx) (modificado)
  - [`src/features/dashboard/components/active-installments-section.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/dashboard/components/active-installments-section.test.tsx) (modificado)
  - [`src/features/dashboard/components/refund-items-section.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/dashboard/components/refund-items-section.tsx) (nuevo)
  - [`src/features/dashboard/components/refund-items-section.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/dashboard/components/refund-items-section.test.tsx) (nuevo)
  - [`src/features/dashboard/dashboard-view.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/dashboard/dashboard-view.tsx) (modificado)
  - [`src/features/dashboard/dashboard-view.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/dashboard/dashboard-view.test.tsx) (modificado)
- **Descripción:**
  1. `ActiveInstallmentsSection`: `net_amount` como cifra principal cuando hay `external_refund_applied`, badge de cuota cubierta y `person_shares` rotulado bruto.
  2. `RefundItemsSection`: líneas negativas con tarjeta, compra o *"Devolución de tarjeta"*, fecha, destino y notas; enlace a la compra cuando exista; oculta si `refund_items` está vacío.
  3. `DashboardView`: montar la sección y ampliar `hasNoDebt` con `refund_items.length === 0`.
  4. Pruebas: cuota cubierta, cobertura negativa, sección con y sin devoluciones, período con solo devoluciones que no muestra el estado vacío.
- **Hecho cuando:**
  `npx vitest run src/features/dashboard/components/active-installments-section.test.tsx src/features/dashboard/components/refund-items-section.test.tsx src/features/dashboard/dashboard-view.test.tsx` pasa al 100% en verde y `npx tsc --noEmit` compila sin errores.

---

### [x] T9: Integridad Referencial `409` en Compras y Tarjetas (TDD)
- **Tipo:** TDD
- **RFs cubiertos:** RF-12
- **Archivos involucrados:**
  - [`src/features/expenses/components/expense-delete-dialog.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/expenses/components/expense-delete-dialog.tsx) (modificado)
  - [`src/features/expenses/components/expense-delete-dialog.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/expenses/components/expense-delete-dialog.test.tsx) (modificado)
  - [`src/features/cards/components/archive-card-alert-dialog.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/cards/components/archive-card-alert-dialog.tsx) (modificado)
  - [`src/features/cards/components/archive-card-alert-dialog.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/cards/components/archive-card-alert-dialog.test.tsx) (modificado)
- **Descripción:**
  1. `ExpenseDeleteDialog`: agregar rama `409` específica con copy *"Esta compra tiene devoluciones registradas. Elimínalas primero."* y acción *"Ver devoluciones de esta compra"* que navega a `/refunds?expense_id={id}`.
  2. `ArchiveCardAlertDialog`: ampliar título y descripción a *"compras o devoluciones asociadas"*, manteniendo el archivado como salida.
  3. Pruebas: `409` de compra con copy y navegación, `409` de tarjeta con copy ampliado, `404` sin cambios.
- **Hecho cuando:**
  `npx vitest run src/features/expenses/components/expense-delete-dialog.test.tsx src/features/cards/components/archive-card-alert-dialog.test.tsx` pasa al 100% en verde y `npx tsc --noEmit` compila sin errores.

---

### [ ] T10: Suite de Integración y Verificación Completa de Regresión (TDD)
- **Tipo:** TDD
- **RFs cubiertos:** RF-01 a RF-14
- **Archivos involucrados:**
  - [`src/features/refunds/refunds-integration.test.tsx`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/src/features/refunds/refunds-integration.test.tsx) (nuevo)
- **Descripción:**
  1. Implementar la suite de integración:
     - **Flujo 1 (`EXTERNAL` vinculada)**: crear devolución -> cobertura en el cronograma -> `out_of_pocket` menor que `total_due` en el dashboard.
     - **Flujo 2 (`CARD` vinculada)**: crear devolución -> cronograma sin cambios -> crédito en el dashboard y nota explicativa.
     - **Flujo 3 (`EXTERNAL` de nivel tarjeta)**: crear sin compra -> `unapplied_refund_balance` visible.
     - **Flujo 4 (edición y eliminación)**: desvincular y eliminar -> cobertura y netos vuelven al estado derivado.
     - **Flujo 5 (`409`)**: compra y tarjeta con la copy nueva y salida accionable.
  2. Ejecutar la suite global y el chequeo estático completo.
- **Hecho cuando:**
  `npx vitest run src/features/refunds/refunds-integration.test.tsx` pasa al 100% en verde, y `npm test`, `npm run lint` y `npx tsc --noEmit` completan con 0 errores y código de salida 0.
