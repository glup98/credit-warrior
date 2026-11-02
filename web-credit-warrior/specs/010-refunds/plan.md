# Plan Técnico 010 — Devoluciones: Registro, Ciclo de Vida e Integración Financiera (`010-refunds`)

- **Estado:** borrador
- **Versión:** 1.0.0
- **Fecha:** 2026-10-30
- **Especificación Relacionada:** [`specs/010-refunds/spec.md`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/specs/010-refunds/spec.md) (v1.0.0, aprobado)
- **Documentos de Referencia:** [`docs/constitution.md`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/docs/constitution.md) (§1, §4.1, §5.1), [`docs/resume-api.md`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/docs/resume-api.md) (§3.4, §3.5, §3.6, §5), [`docs/openapi.json`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/docs/openapi.json), [`AGENTS.md`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/AGENTS.md), [`MEMORY.md`](file:///home/glup/src/learning/credit-warrior/web-credit-warrior/MEMORY.md)
- **Contrato backend:** `api-credit-warrior` rama `feat/006-refunds`, commit `0bb6d25`.

---

## 1. Arquitectura y Estructura Exhaustiva de Archivos

La arquitectura incorpora la entidad `Refund` como módulo de dominio propio bajo `src/features/refunds/`, con capa de servicios y hooks en TanStack Query para `/api/v1/refunds`, un formulario adaptativo compartido por dos puntos de entrada (compra y nivel tarjeta), una vista de listado con filtros, y la integración de los nuevos campos derivados en el cronograma de compras y en el Dashboard.

La regla transversal es que **el front no calcula cobertura, netos ni saldos**: consume `net_amount`, `external_refund_applied`, `net_card_due`, `net_out_of_pocket`, `credit_balance_carried` y `unapplied_refund_balance` tal como llegan. La única aritmética nueva es el restante informativo del formulario, autorizada en `docs/constitution.md` §5.1 regla 4.

```text
web-credit-warrior/
├── docs/
│   ├── openapi.json                             # Sincronizado con api-credit-warrior/openapi.json (InstallmentScheduleItem extendido)
│   └── resume-api.md                            # Sincronizado §3.4 (response del cronograma + reglas) y §5 checklist
├── src/
│   ├── app/
│   │   └── (main)/
│   │       └── refunds/
│   │           └── page.tsx                     # Ruta /refunds que monta RefundsView
│   ├── types/
│   │   └── api.types.ts                         # RefundDestinationEnum, RefundCreate/Update/Read/Filters, RefundItem; campos nuevos opcionales en dashboard y cronograma
│   ├── schemas/
│   │   ├── refund.schema.ts                     # refundCreateSchema y refundUpdateSchema estrictos (.strict()) con montos string
│   │   └── refund.schema.test.ts                # Pruebas unitarias de validación y normalización
│   ├── lib/
│   │   └── query-keys.ts                        # queryKeys.refunds (all, list, detail)
│   ├── services/
│   │   ├── refunds.service.ts                   # listRefunds, getRefund, createRefund, updateRefund, deleteRefund
│   │   └── refunds.service.test.ts              # Pruebas de contrato HTTP y query strings
│   ├── hooks/
│   │   └── queries/
│   │       ├── use-refunds.ts                   # useRefunds, useRefund, useCreateRefund, useUpdateRefund, useDeleteRefund con invalidación en cascada
│   │       └── use-refunds.test.tsx             # Pruebas de consultas, mutaciones e invalidación
│   └── features/
│       ├── refunds/
│       │   ├── refunds-view.tsx                 # Orquestador de la vista de devoluciones (filtros, formulario, eliminación)
│       │   ├── refunds-view.test.tsx
│       │   ├── refunds-integration.test.tsx     # Suite de integración de flujos completos
│       │   ├── utils/
│       │   │   ├── refund-amounts.ts            # Suma de devueltos y restante informativo con toCents()
│       │   │   └── refund-amounts.test.ts
│       │   └── components/
│       │       ├── refund-form-dialog.tsx       # Formulario adaptativo (Dialog escritorio / Drawer móvil)
│       │       ├── refund-form-dialog.test.tsx
│       │       ├── refund-destination-selector.tsx  # Selector CARD/EXTERNAL con consecuencia explícita
│       │       ├── refund-list.tsx              # Filas de devoluciones con acciones
│       │       ├── refund-list.test.tsx
│       │       ├── refund-filters-bar.tsx       # Filtros por tarjeta, compra, destino y rango de fechas
│       │       ├── refund-filters-bar.test.tsx
│       │       ├── refund-delete-dialog.tsx     # Confirmación de eliminación (AlertDialog)
│       │       ├── refund-delete-dialog.test.tsx
│       │       ├── refund-destination-badge.tsx # Insignia CARD / EXTERNAL
│       │       └── expense-refunds-block.tsx    # Bloque de devoluciones dentro del cronograma de la compra
│       │       └── expense-refunds-block.test.tsx
│       ├── expenses/
│       │   └── components/
│       │       ├── expense-schedule-drawer.tsx  # Integra cobertura EXTERNAL por cuota y ExpenseRefundsBlock
│       │       ├── expense-schedule-drawer.test.tsx
│       │       ├── expense-delete-dialog.tsx    # Manejo específico de 409 por devoluciones
│       │       └── expense-delete-dialog.test.tsx
│       ├── cards/
│       │   └── components/
│       │       ├── archive-card-alert-dialog.tsx # Copy de 409 ampliado a devoluciones
│       │       └── archive-card-alert-dialog.test.tsx
│       └── dashboard/
│           ├── dashboard-view.tsx               # Estado vacío ampliado con refund_items
│           ├── dashboard-view.test.tsx
│           └── components/
│               ├── currency-kpi-cards.tsx       # Dos KPI por moneda: deuda de tarjeta y caja real
│               ├── currency-kpi-cards.test.tsx
│               ├── card-breakdown-section.tsx   # Crédito CARD, saldo arrastrado, cobertura external y sin aplicar
│               ├── card-breakdown-section.test.tsx
│               ├── person-breakdown-section.tsx # net_card_due, net_out_of_pocket y refunds_by_currency
│               ├── person-breakdown-section.test.tsx
│               ├── active-installments-section.tsx # net_amount y cobertura por cuota
│               ├── active-installments-section.test.tsx
│               ├── refund-items-section.tsx     # Sección "Devoluciones del período"
│               ├── refund-items-section.test.tsx
│               ├── projection-chart.tsx         # Serie de caja real superpuesta cuando difiere de la deuda
│               └── projection-chart.test.tsx
└── src/components/layout/
    └── desktop-sidebar.tsx                      # Enlace "Devoluciones" solo en escritorio
```

---

## 2. Contratos de Datos, Mapeo de Endpoints y Estrategia de Caché

### 2.1 Mapeo de Endpoints OpenAPI Consumidos

| Endpoint | Uso en el front | Respuesta |
| :--- | :--- | :--- |
| `GET /api/v1/refunds` | Listado global y por compra (`card_id`, `expense_id`, `destination`, `date_from`, `date_to`) | `RefundRead[]` |
| `GET /api/v1/refunds/{refund_id}` | Detalle para edición | `RefundRead` |
| `POST /api/v1/refunds` | Registro vinculado o de nivel tarjeta | `201 RefundRead` |
| `PATCH /api/v1/refunds/{refund_id}` | Edición parcial (mínimo un campo) | `200 RefundRead` |
| `DELETE /api/v1/refunds/{refund_id}` | Eliminación física | `204` |
| `GET /api/v1/expenses/{expense_id}/schedule` | Cobertura `EXTERNAL` por cuota | `ExpenseScheduleResponse` con `external_refund_applied` y `net_amount` |
| `GET /api/v1/dashboard/summary` | Dos KPI, desglose por tarjeta y persona, cuotas y `refund_items` | `DashboardSummaryResponse` |
| `GET /api/v1/dashboard/projection` | Serie de deuda y de caja real | `DashboardProjectionResponse` |

### 2.2 Estrategia de Caché e Invalidación en Cascada

```ts
refunds: {
  all: ['refunds'] as const,
  list: (filters?: RefundFilters) => [...queryKeys.refunds.all, 'list', filters ?? {}] as const,
  detail: (id: string) => [...queryKeys.refunds.all, 'detail', id] as const,
}
```

| Mutación | Invalida |
| :--- | :--- |
| Crear devolución | `refunds.all`, `expenses.all`, `dashboard.all` |
| Editar devolución | `refunds.all`, `expenses.all`, `dashboard.all` |
| Eliminar devolución | `refunds.all`, `expenses.all`, `dashboard.all` |

**Por qué `expenses.all` y no `expenses.schedule(id)`:** un `PATCH` puede cambiar `expense_id` o `card_id`, por lo que se modifican dos cronogramas y la cobertura de cuotas de ambos. Invalidar la familia completa cubre lista, detalle y cronograma sin lógica condicional. `dashboard.all` cubre resumen y proyección, porque el crédito `CARD` arrastra y el remanente `EXTERNAL` también.

`staleTime: 30 * 1000` y `refetchOnWindowFocus: true`, alineados con `dashboard` y `expenses`.

### 2.3 Precondición de contrato local

La copia del front está desfasada respecto del backend en dos archivos:

- `docs/openapi.json`: falta `external_refund_applied` y `net_amount` en `InstallmentScheduleItem`.
- `docs/resume-api.md`: §3.4 describe el cronograma sin cobertura y el checklist §5 no menciona `net_amount`.

Se sincronizan antes de escribir tipos, respetando las rutas locales del documento (`./openapi.json`), para que los tipos no se generen desde un contrato viejo.

---

## 3. Esquemas de Validación Estrictos con Zod (`refund.schema.ts`)

```ts
const decimalStringRegex = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const refundDestinationSchema = z.enum(['CARD', 'EXTERNAL']);

export const refundCreateSchema = z.object({
  card_id: z.string().uuid('Selecciona una tarjeta válida'),
  expense_id: z.string().uuid().nullable().optional(),
  amount: z
    .string()
    .regex(decimalStringRegex, 'Ingresa un monto válido (máximo 2 decimales)')
    .refine((val) => toCents(val) > 0, 'El monto debe ser mayor a 0'),
  refund_date: z.string().regex(dateRegex, 'Formato de fecha requerido: YYYY-MM-DD'),
  destination: refundDestinationSchema,
  notes: z.string().max(2000, 'Máximo 2000 caracteres').nullable().optional(),
}).strict();

export const refundUpdateSchema = refundCreateSchema
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, 'Debes modificar al menos un campo');
```

Reglas adicionales:

1. **CLP no se rechaza por decimales**: el payload acepta hasta 2 decimales y el backend normaliza (`"1000.6" -> "1001"`); solo se rechaza lo que se anula al normalizar (`"0.4"`), y eso lo decide el servidor con `422`.
2. **Longitud de notas**: máximo 2000 caracteres, controlado en el campo y en el esquema.
3. **Validación de fecha ligada**: cuando hay compra seleccionada, la fecha mínima del selector es `purchase_date` (comparación de strings ISO) y el formulario muestra el error antes de la red. El servidor sigue siendo la autoridad.
4. **Payload de edición mínimo**: el formulario construye el `RefundUpdate` solo con campos sucios; `expense_id: null` desvincula y `notes: null` limpia.

---

## 4. Diseño de Componentes UI y Experiencia de Usuario

### 4.1 `RefundFormDialog` (punto de entrada compartido)

- **Adaptativo**: `Dialog` en `>= 768px`, `Drawer` inferior en móvil mediante `useMediaQuery`, igual que `ExpenseScheduleDrawer` y `CardFeesDialog`.
- **Dos preguntas en orden**: destino primero (selector de dos tarjetas con la consecuencia escrita), compra después (opcional y filtrada).
- **Destino sin default**: error "Selecciona a dónde volvió el dinero" hasta que el usuario elija. Alternativa descartada: preseleccionar `CARD`.
- **Contexto de compra**: tarjeta y compra bloqueadas, con leyenda *"Devolución de «{descripción}»"*.
- **Contexto tarjeta**: tarjeta obligatoria; selector de compras limitado a esa tarjeta y a `purchase_date <= refund_date`; al cambiar tarjeta se limpia la compra.
- **Restante informativo** (solo con compra): `Devuelto $X de $Y · Disponible $Z`, calculado en `refund-amounts.ts` con `toCents()`. Si queda en cero, se muestra *"Compra totalmente devuelta"* y se deshabilita el guardado, sin impedir la edición de una devolución existente.
- **Explicación por destino**: `CARD` reduce deuda y arrastra excedente; `EXTERNAL` no reduce deuda y cubre cuotas con vencimiento desde la fecha indicada.
- **Errores**: `422` por campo con `mapPydanticErrorsToForm`; `404` como toast y refresco; sin diálogos nativos.

### 4.2 `ExpenseRefundsBlock` dentro del cronograma

- Lista las devoluciones de la compra con insignia `CARD`/`EXTERNAL`, monto positivo, fecha y notas.
- Muestra el restante y la acción *"Registrar devolución"*.
- Cuando la compra tiene devoluciones `CARD` y ninguna `EXTERNAL`, muestra la nota: *"Los créditos a la tarjeta no se aplican a cuotas de una compra: se ven en el resumen de la tarjeta."*
- **Cronograma**: columna de cobertura y neto solo si alguna cuota tiene `external_refund_applied != 0`. `installment_amount` queda como bruto secundario; `net_amount` como cifra principal. `person_shares` se rotula "Reparto bruto". Fallback `net_amount ?? installment_amount` (nunca por comparación con `"0"`).

### 4.3 Vista `/refunds`

- Orquestador `RefundsView`: filtros en URL (`card_id`, `expense_id`, `destination`, `from`, `to`), listado y modales.
- `RefundFiltersBar`: tarjeta, compra, destino y rango de fechas; el filtro de compra se alimenta de la tarjeta seleccionada.
- `RefundList`: fecha, tarjeta, compra o *"Devolución de tarjeta"*, monto positivo, insignia de destino, notas; acciones editar y eliminar.
- `RefundDeleteDialog`: confirmación con tarjeta, monto y destino.
- **Navegación**: enlace "Devoluciones" en `desktop-sidebar` y accesos desde el Dashboard y desde Compras. Sin quinto ítem en `bottom-nav` (ergonomía táctil y FAB central). Alternativa descartada: agregar la pestaña a la navegación inferior.

### 4.4 Dashboard

1. **`CurrencyKpiCards`**: dos cifras por moneda, *"Deuda de tarjeta"* (`totals_by_currency`) y *"Caja real"* (`out_of_pocket_by_currency`). Cuando coinciden, subtítulo *"Sin devoluciones externas aplicadas"*. `out_of_pocket` negativo se rotula *"Saldo a favor"*.
2. **`CardBreakdownSection`**: líneas condicionales de devolución solo cuando el campo no es `"0"`:
   - `card_refunds_applied` y `external_refunds_applied` en negativo.
   - `credit_balance_carried` y `unapplied_refund_balance` como magnitudes positivas.
   - `total_due` y `out_of_pocket` como cierre del bloque.
   - En `by_person`: `amount_due` bruto, `card_refund_share`/`external_refund_share` negativos y `net_card_due`/`net_out_of_pocket` como netos.
3. **`PersonBreakdownSection`**: `totals_by_currency` (deuda neta), `out_of_pocket_by_currency` (caja) y `refunds_by_currency` como línea informativa negativa. `net_card_due` negativo se muestra como saldo a favor.
4. **`ActiveInstallmentsSection`**: `net_amount` como cifra principal cuando hay cobertura, badge de cuota cubierta y `person_shares` rotulado bruto.
5. **`RefundItemsSection`**: líneas negativas con tarjeta, compra o *"Devolución de tarjeta"*, fecha, destino y notas; enlace a la compra cuando exista vínculo. No se suma a los KPI.
6. **`ProjectionChart`**: mantiene las barras apiladas de deuda por persona y superpone una línea de caja real por período (`out_of_pocket_by_currency[currency]`) solo cuando algún período difiere. Alternativa descartada: segunda serie apilada por persona (duplica barras y ruido visual).
7. **Estado vacío**: `hasNoDebt` incorpora `refund_items.length === 0` para no ocultar un período con solo devoluciones.

### 4.5 Integridad referencial (`409`)

- `ExpenseDeleteDialog`: rama `409` específica con copy *"Esta compra tiene devoluciones registradas. Elimínalas primero."* y acción *"Ver devoluciones de esta compra"* que navega a `/refunds?expense_id={id}`.
- `ArchiveCardAlertDialog`: título y descripción pasan de "compras asociadas" a *"compras o devoluciones asociadas"*, manteniendo el archivado como salida.
- `422` al reducir el total de una compra por debajo de lo devuelto: mensaje junto al campo de monto en el formulario de edición.

---

## 5. Decisiones Técnicas y Alternativas Descartadas

| # | Decisión | Alternativa descartada | Motivo |
| :--- | :--- | :--- | :--- |
| 1 | Un solo `Refund` con dos ejes (`destination` + `expense_id`) | Dos entidades o dos formularios separados | El backend ya modela un único recurso; duplicar fragmenta la validación y el ciclo de vida |
| 2 | Destino obligatorio sin valor por defecto | Preseleccionar `CARD` | La consecuencia financiera es material y no reversible de forma obvia |
| 3 | Restante calculado con `toCents()` solo como dato informativo | No mostrarlo / pedir un campo nuevo al backend | Se autorizó la excepción; el backend valida el tope y su respuesta prevalece |
| 4 | Cobertura y netos renderizados desde el backend | Calcular `net_amount` en el cliente | Viola Zero Financial Math y duplicaría el motor de cobertura |
| 5 | Invalidar `expenses.all` en mutaciones de devolución | Invalidar solo `expenses.schedule(id)` | Un `PATCH` puede mover `expense_id`/`card_id` y afectar dos cronogramas |
| 6 | Vista `/refunds` sin ítem en `bottom-nav` | Quinto ítem en la navegación inferior | Rompe la ergonomía táctil y el FAB central; la entrada contextual ya existe |
| 7 | `refund_items` como líneas informativas | Sumarlo como KPI del período | Trae el monto completo, no la parte aplicada; sumarlo distorsiona |
| 8 | Dos cifras dentro de la misma tarjeta de moneda | Componente KPI separado | Duplica layout, color y tipografía sin aportar jerarquía |
| 9 | Línea de caja real superpuesta en la proyección | Segunda serie apilada por persona | Duplica barras y hace ilegible la lectura de deuda |
| 10 | `RefundUpdate` construido solo con campos sucios | Enviar el formulario completo | Evita `422` por revalidación de campos ajenos al cambio |
| 11 | Notas como texto plano (máx. 2000) | Editor enriquecido | El contrato es `string` libre; el editor añade riesgo XSS y dependencia |
| 12 | Sincronizar el contrato local antes de tipar | Generar tipos desde `docs/openapi.json` actual | La copia actual no incluye los campos nuevos del cronograma |

---

## 6. Estrategia de Pruebas y Verificación

### 6.1 Unitarias y de componente (Vitest + React Testing Library)

| Área | RF | Qué se prueba |
| :--- | :--- | :--- |
| `refund.schema.test.ts` | RF-01, RF-02, RF-03 | `.strict()`, monto > 0, máximo 2 decimales, notas 2000, `PATCH` con al menos un campo, fecha ISO |
| `refund-amounts.test.ts` | RF-13 | Suma de devueltos y restante en CLP y USD; restante nunca negativo; exclusión de la devolución en edición |
| `refunds.service.test.ts` | RF-05 | Rutas, query strings con filtros vacíos y `204` en `DELETE` |
| `use-refunds.test.tsx` | RF-01…RF-05, RF-10 | Consultas y mutaciones; invalidación de `refunds.all`, `expenses.all` y `dashboard.all` |
| `refund-form-dialog.test.tsx` | RF-01, RF-02, RF-03, RF-13 | Destino sin default, bloqueo de tarjeta/compra en contexto, limpieza al cambiar tarjeta, restante, cálculo de payload sucio, `422` por campo |
| `expense-refunds-block.test.tsx` | RF-01, RF-10, RF-13 | Listado, restante, nota de `CARD` |
| `expense-schedule-drawer.test.tsx` | RF-10 | Columna solo con cobertura, `net_amount` principal, cuota cubierta, shares brutas |
| `refunds-view.test.tsx` | RF-02…RF-05 | Filtros, apertura de formulario, edición y eliminación |
| `refund-filters-bar.test.tsx` | RF-05 | Filtro de compra dependiente de tarjeta |
| `refund-delete-dialog.test.tsx` | RF-04 | Confirmación con datos de la devolución |
| `currency-kpi-cards.test.tsx` | RF-06 | Dos cifras, coincidencia y saldo a favor |
| `card-breakdown-section.test.tsx` | RF-07 | Líneas condicionales, signos, mantención no reducida |
| `person-breakdown-section.test.tsx` | RF-11 | Netos y línea informativa |
| `active-installments-section.test.tsx` | RF-08 | Neto principal y badge |
| `refund-items-section.test.tsx` | RF-09 | Líneas negativas, enlace y ausencia con `[]` |
| `projection-chart.test.tsx` | RF-06 | Línea de caja solo cuando difiere |
| `dashboard-view.test.tsx` | RF-09, RF-14 | Estado vacío con solo devoluciones |
| `expense-delete-dialog.test.tsx` | RF-12 | `409` específico con salida |
| `archive-card-alert-dialog.test.tsx` | RF-12 | Copy de compras o devoluciones |

### 6.2 Integración

`refunds-integration.test.tsx` recorre:

1. Compra con devolución `EXTERNAL` vinculada: cobertura en el cronograma, netos en dashboard y `out_of_pocket` menor que `total_due`.
2. Devolución `CARD` vinculada: cronograma sin cambios, crédito en el dashboard y nota explicativa.
3. Devolución de nivel tarjeta `EXTERNAL`: `unapplied_refund_balance` visible.
4. Edición con desvinculación y eliminación: cobertura y netos vuelven al estado derivado.
5. `409` de compra y tarjeta con la copy nueva.

### 6.3 Verificación obligatoria

```bash
npx vitest run src/schemas/refund.schema.test.ts
npx vitest run src/hooks/queries/use-refunds.test.tsx
npx vitest run src/features/refunds
npm test
npm run lint
npx tsc --noEmit
```

Criterio de cierre: 0 tests fallidos, 0 errores de tipos y 0 warnings de lint, con la suite global en verde.
