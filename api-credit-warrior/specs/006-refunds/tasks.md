# Tareas 006: Devoluciones de Compras (Refunds) e Integración Financiera

- **Spec:** [`specs/006-refunds/spec.md`](./spec.md)
- **Plan:** [`specs/006-refunds/plan.md`](./plan.md)
- **Metodología:** TDD estricto (rojo -> verde -> refactor) en cada tarea atómica.

---

## Lista de Tareas (Orden de Ejecución Secuencial TDD)

- [x] **T1 — Modelo de Datos, Enum y Migración Alembic (`Refund`)**
  - **Evidencia:** `tests/unit/test_models_refunds.py` (8 tests) en verde; `ruff check .` y `mypy app` limpios; migración `d4f1a9c2b7e3` aplicada, revertida y reaplicada sobre SQLite.
  - **RF cubiertos:** `RF-01`, `RF-05`, `RF-15`, `RF-16`.
  - **Archivos:** `app/models/base.py`, `app/models/refund.py`, `app/models/card.py`, `app/models/expense.py`, `app/models/__init__.py`, `alembic/versions/<rev>_add_refunds.py`, `tests/unit/test_models_refunds.py`.
  - **Hecho cuando:**
    1. Se escriben tests en `tests/unit/test_models_refunds.py` que comprueban: `amount > 0` rechaza cero/negativos; FK `card_id` y `expense_id` con `RESTRICT` impiden borrar padres con devoluciones; relaciones `Card.refunds` y `Expense.refunds`; índices declarados (rojo).
    2. Se implementan `RefundDestinationEnum`, `Refund`, las relaciones y la migración con `down_revision = "c7b8d2e4f01a"` (verde).
    3. `pytest tests/unit/test_models_refunds.py`, `ruff check .` y `mypy app` pasan al 100%.

- [x] **T2 — Esquemas Pydantic de Devoluciones (`app/schemas/refund.py`)**
  - **Evidencia:** `tests/unit/test_refund_schemas.py` (15 tests) en verde; `ruff check .` y `mypy app` limpios.
  - **RF cubiertos:** `RF-01`, `RF-03`, `RF-05`.
  - **Archivos:** `app/schemas/refund.py`, `app/schemas/__init__.py`, `tests/unit/test_refund_schemas.py`.
  - **Hecho cuando:**
    1. Se escriben tests en `tests/unit/test_refund_schemas.py` que verifican: `RefundCreate` válido con y sin `expense_id`; rechazo de `amount <= 0`, campos extra, `notes > 2000`, destino inválido; `RefundUpdate` exige al menos un campo y permite `expense_id=None` explícito (rojo).
    2. Se implementan `RefundCreate`, `RefundUpdate` y `RefundResponse` con `extra="forbid"` y `from_attributes` (verde).
    3. `pytest tests/unit/test_refund_schemas.py`, `ruff check .` y `mypy app` pasan al 100%.

- [x] **T3 — Funciones Puras del Motor Financiero (`billing_engine.py`)**
  - **Evidencia:** `tests/unit/test_billing_engine_refunds.py` (31 tests) en verde; suite completa (214 tests) en verde; `ruff check .` y `mypy app` limpios. Se añadió `ProportionalShare` en lugar de reutilizar `PersonShareResult` porque el reparto proporcional no conoce nombres de personas.
  - **RF cubiertos:** `RF-06`, `RF-07`, `RF-08`, `RF-09`, `RF-10`.
  - **Archivos:** `app/services/billing_engine.py`, `tests/unit/test_billing_engine_refunds.py`.
  - **Hecho cuando:**
    1. Se escriben tests en `tests/unit/test_billing_engine_refunds.py` que verifican: `resolve_card_credit_payment_period` (corte antes/después, `due_day > closing_day`, `due_day <= closing_day`, febrero); `apply_card_credits` (un crédito, múltiples, arrastre, sin cargos, crédito mayor al bruto, FIFO, suma exacta, CLP/USD); `compute_external_refund_coverage` (inicio en `due_date >= refund_date`, cobertura parcial/total, sin cuotas restantes, devolución mayor al remanente, suma exacta); `allocate_proportional_amount` (proporciones, residuo en el último, orden por UUID, sin participantes) (rojo).
    2. Se implementan las dataclasses y funciones puras descritas en el Plan, sin acceso a base de datos ni al reloj del sistema (verde).
    3. `pytest tests/unit/test_billing_engine_refunds.py`, `ruff check .` y `mypy app` pasan al 100%.

- [x] **T4 — Repositorio de Devoluciones (`RefundRepository`)**
  - **Evidencia:** `tests/unit/test_refund_repo.py` (16 tests) en verde; `ruff check .` y `mypy app` limpios.
  - **RF cubiertos:** `RF-02`, `RF-03`, `RF-04`, `RF-05`.
  - **Archivos:** `app/repositories/refund_repo.py`, `app/repositories/__init__.py`, `tests/unit/test_refund_repo.py`.
  - **Hecho cuando:**
    1. Se escriben tests en `tests/unit/test_refund_repo.py` que verifican: `create`, `get_by_id`, `list_refunds` con filtros (`card_id`, `expense_id`, `destination`, rango de fechas) y orden `refund_date DESC, created_at DESC`; `sum_amount_by_expense` con exclusión opcional de una devolución; `update` y `delete` (rojo).
    2. Se implementa `RefundRepository` con consultas parametrizadas de SQLAlchemy 2.0 (verde).
    3. `pytest tests/unit/test_refund_repo.py`, `ruff check .` y `mypy app` pasan al 100%.

- [x] **T5 — Servicio de Dominio de Devoluciones (`RefundService`)**
  - **Evidencia:** `tests/unit/test_refund_service.py` (21 tests) en verde; `ruff check .` y `mypy app` limpios.
  - **RF cubiertos:** `RF-01`, `RF-02`, `RF-03`, `RF-04`, `RF-05`.
  - **Archivos:** `app/services/refund_service.py`, `tests/unit/test_refund_service.py`.
  - **Hecho cuando:**
    1. Se escriben tests en `tests/unit/test_refund_service.py` que verifican: `404` tarjeta/compra inexistente; `422` compra de otra tarjeta; `422` fecha anterior a la compra; `422` suma de devoluciones mayor al total; normalización CLP/USD; `PATCH` revalida el estado fusionado; `DELETE` de devolución inexistente lanza `EntityNotFoundError` (rojo).
    2. Se implementa `RefundService` orquestando `CardRepository`, `ExpenseRepository` y `RefundRepository`, con normalización de monto y `DomainError(status_code=422)` para reglas de negocio (verde).
    3. `pytest tests/unit/test_refund_service.py`, `ruff check .` y `mypy app` pasan al 100%.

- [x] **T6 — Endpoints REST de Devoluciones (`/api/v1/refunds`)**
  - **Evidencia:** `tests/integration/test_refunds_api.py` (10 tests) en verde; suite completa en verde; `ruff check .` y `mypy app` limpios.
  - **RF cubiertos:** `RF-01`, `RF-02`, `RF-03`, `RF-04`, `RF-05`.
  - **Archivos:** `app/api/v1/endpoints/refunds.py`, `app/api/v1/router.py`, `tests/integration/test_refunds_api.py`.
  - **Hecho cuando:**
    1. Se escriben tests de integración en `tests/integration/test_refunds_api.py` que verifican: `POST` `201`; `GET` lista con filtros y orden; `GET` detalle `200`/`404`; `PATCH` `200`/`404`/`422`; `DELETE` `204`/`404`; validaciones de `422` (rojo).
    2. Se implementan los endpoints y se registran en `app/api/v1/router.py` (verde).
    3. `pytest tests/integration/test_refunds_api.py`, `ruff check .` y `mypy app` pasan al 100%.

- [x] **T7 — Extensión de Esquemas del Dashboard (`app/schemas/dashboard.py`)**
  - **Evidencia:** `tests/unit/test_schemas_dashboard_refunds.py` (8 tests) en verde; `ruff check .` y `mypy app` limpios.
  - **RF cubiertos:** `RF-11`, `RF-14`.
  - **Archivos:** `app/schemas/dashboard.py`, `app/schemas/__init__.py`, `tests/unit/test_schemas_dashboard_refunds.py`.
  - **Hecho cuando:**
    1. Se escriben tests en `tests/unit/test_schemas_dashboard_refunds.py` que verifican: `RefundItem`; campos nuevos de `CardMonthlySummary`, `CardPersonBreakdown`, `PersonMonthlySummary`, `ActiveInstallmentItem` y `DashboardSummaryResponse`; defaults `0`/`[]` y serialización de montos negativos (rojo).
    2. Se extienden los modelos Pydantic preservando los campos existentes (verde).
    3. `pytest tests/unit/test_schemas_dashboard_refunds.py`, `ruff check .` y `mypy app` pasan al 100%.

- [x] **T8 — Integración en Resumen Mensual (`DashboardService.get_monthly_summary`)**
  - **Evidencia:** `tests/integration/test_dashboard_refunds_summary.py` (10 tests) en verde; suite de integración completa en verde; `ruff check .` y `mypy app` limpios. El contexto de dashboard precarga devoluciones y calcula el waterfall una sola vez. Decisión: la cobertura de varias devoluciones `EXTERNAL` de una misma compra se consume secuencialmente por `(refund_date, id)` sobre las cuotas restantes, para evitar doble cobertura de una misma cuota.
  - **RF cubiertos:** `RF-07`, `RF-08`, `RF-09`, `RF-10`, `RF-11`, `RF-13`.
  - **Archivos:** `app/services/dashboard_service.py`, `tests/integration/test_dashboard_refunds_summary.py`.
  - **Hecho cuando:**
    1. Se escriben tests de integración en `tests/integration/test_dashboard_refunds_summary.py` que verifican: devolución `CARD` total antes de la primera cuota (`total_due = 0`, `credit_balance_carried` correcto); devolución `EXTERNAL` total (`total_due` intacto, `out_of_pocket = 0`, `unapplied_refund_balance` correcto); devolución parcial de 10k sobre compra de 40k en 3 cuotas; devolución `CARD` sin `expense_id` con reparto proporcional; devolución `EXTERNAL` sin `expense_id` como saldo no aplicado; mantención sobre bruto y offset por crédito; invariantes de cuadratura por moneda; `refund_items` con montos negativos (rojo).
    2. Se implementan el contexto de carga, el bucket bruto, el waterfall FIFO, la cobertura externa y el reparto por persona descritos en el Plan (verde).
    3. `pytest tests/integration/test_dashboard_refunds_summary.py tests/integration/test_dashboard_api.py tests/integration/test_dashboard_fees_summary.py`, `ruff check .` y `mypy app` pasan al 100%.

- [x] **T9 — Integración en Proyección Multi-Mes (`DashboardService.get_projection`)**
  - **Evidencia:** `tests/integration/test_dashboard_refunds_projection.py` (5 tests) en verde; se corrigió `tests/integration/test_dashboard_query_count.py` para escuchar el engine real de la sesión (antes el listener apuntaba a otro objeto `Engine` y la cota era vacua) y se actualizó a ≤ 6 consultas; medición real: 6 consultas constantes con 1, 6, 12 y 24 meses.
  - **RF cubiertos:** `RF-12`.
  - **Archivos:** `app/services/dashboard_service.py`, `tests/integration/test_dashboard_refunds_projection.py`.
  - **Hecho cuando:**
    1. Se escriben tests de integración en `tests/integration/test_dashboard_refunds_projection.py` que verifican: arrastre de crédito `CARD` a través de varios meses; saldo inicial antes de `start_period`; remanente externo entre períodos; no doble conteo de la misma devolución; cota de consultas SQL ≤ 6 (rojo).
    2. Se implementa la construcción de un único contexto para el horizonte completo y el arrastre de saldos entre períodos (verde).
    3. `pytest tests/integration/test_dashboard_refunds_projection.py tests/integration/test_dashboard_fees_projection.py`, `ruff check .` y `mypy app` pasan al 100%.

- [x] **T10 — Guardas en Compras y Tarjetas**
  - **Evidencia:** tests `test_expense_with_refunds_cannot_be_shrunk_or_deleted_rf15` y `test_delete_card_with_refunds_returns_409_and_deactivation_allowed_rf16` en verde; `ExpenseService` traduce `IntegrityError` a `ConflictError` y bloquea `PUT` bajo lo devuelto con `422`; suite completa en verde.
  - **RF cubiertos:** `RF-15`, `RF-16`.
  - **Archivos:** `app/services/expense_service.py`, `app/services/card_service.py`, `tests/integration/test_expenses_api.py`, `tests/integration/test_cards_api.py`.
  - **Hecho cuando:**
    1. Se escriben tests de integración en `tests/integration/test_expenses_api.py` y `tests/integration/test_cards_api.py` que verifican: `PUT /expenses/{id}` con `total_amount` menor a lo devuelto responde `422`; `DELETE /expenses/{id}` con devoluciones responde `409`; `DELETE /cards/{id}` físico con devoluciones responde `409`; desactivación lógica permitida (rojo).
    2. Se implementan las validaciones y la traducción de `IntegrityError` a `ConflictError` (verde).
    3. `pytest tests/integration/test_expenses_api.py tests/integration/test_cards_api.py`, `ruff check .` y `mypy app` pasan al 100%.

- [x] **T11 — Validación E2E, Documentación y OpenAPI**
  - **Evidencia:** suite completa `303 passed`; `ruff check .` y `mypy app` limpios; `openapi.json` regenerado con `/api/v1/refunds` y los campos extendidos del dashboard; `docs/constitution.md` documenta `Refund`, el motor de devoluciones y el contrato del dashboard; `MEMORY.md` registra la Spec 006 completada y la cota SQL de ≤ 6 consultas. Verificación independiente: RF-01 a RF-16 aprobados; un blocker detectado (PATCH de `card_id` entre monedas no re-normalizaba `amount`) fue corregido y cubierto por `test_patch_card_change_renormalizes_amount_to_new_quantum_rf03`.
  - **RF cubiertos:** `RF-01` a `RF-16`.
  - **Archivos:** suite completa (`tests/`), `docs/constitution.md`, `MEMORY.md`, `openapi.json`.
  - **Hecho cuando:**
    1. Toda la suite existente y nueva (`pytest`) pasa al 100% sin regresiones.
    2. `ruff check .` pasa sin advertencias ni errores de formato.
    3. `mypy app` pasa sin errores de tipado estricto.
    4. `python scripts/dump_openapi.py` actualiza `openapi.json` con `/api/v1/refunds` y los campos nuevos del dashboard.
    5. `docs/constitution.md` documenta la entidad `Refund`, el motor de devoluciones y el contrato extendido del dashboard.
    6. `MEMORY.md` registra la Spec 006 como completada, sus decisiones clave y la cota SQL actualizada a ≤ 6.

- [x] **T12 — Cobertura de Devoluciones en el Cronograma de Compra (adenda frontend)**
  - **RF cubiertos:** `RF-11` (punto 6), `RF-14`.
  - **Archivos:** `app/services/billing_engine.py`, `app/services/expense_service.py`, `app/schemas/expense.py`, `app/services/dashboard_service.py`, `tests/unit/test_billing_engine_refunds.py`, `tests/integration/test_expenses_api.py`, `docs/resume-api.md`, `openapi.json`.
  - **Hecho cuando:**
    1. `InstallmentScheduleItem` incluye `external_refund_applied` y `net_amount` con default `0`.
    2. `build_schedule` reutiliza `compute_external_refund_coverages` (misma lógica secuencial que el dashboard) y solo considera devoluciones `EXTERNAL`.
    3. `pytest`, `ruff check .` y `mypy app` pasan.
  - **Evidencia:** 5 tests unitarios nuevos del motor y 3 tests de integración del cronograma; suite completa `311 passed`; campos verificados en OpenAPI.
