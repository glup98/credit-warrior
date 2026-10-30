# Plan Técnico 006: Devoluciones de Compras (Refunds) e Integración Financiera

- **Spec de referencia:** [`specs/006-refunds/spec.md`](./spec.md)
- **Estado:** Implementado
- **Módulo:** `refunds`, `billing_engine`, `expenses`, `dashboard`

---

## 1. Arquitectura y Archivos a Crear / Modificar

| Capa | Archivo | Acción | Responsabilidad | RF Cubiertos |
| :--- | :--- | :--- | :--- | :--- |
| **Domain Models** | `app/models/base.py` | Modificar | Registrar `RefundDestinationEnum` (`CARD`, `EXTERNAL`). | `RF-01` |
| **Domain Models** | `app/models/refund.py` | Crear | Entidad `Refund` (`id`, `card_id`, `expense_id`, `amount`, `refund_date`, `destination`, `notes`, timestamps, constraints e índices). | `RF-01`, `RF-05` |
| **Domain Models** | `app/models/card.py` | Modificar | Relación `refunds` con `passive_deletes=True` (sin cascade; FK `RESTRICT`). | `RF-16` |
| **Domain Models** | `app/models/expense.py` | Modificar | Relación `refunds` con `passive_deletes=True` (sin cascade; FK `RESTRICT`). | `RF-15` |
| **Domain Models** | `app/models/__init__.py` | Modificar | Exportar `Refund` y `RefundDestinationEnum`. | `RF-01` |
| **Migrations** | `alembic/versions/<rev>_add_refunds.py` | Crear | Migración DDL de la tabla `refunds`, enum e índices. `down_revision = "c7b8d2e4f01a"`. | `RF-01`, `RF-05` |
| **Schemas (DTO)** | `app/schemas/refund.py` | Crear | `RefundCreate`, `RefundUpdate`, `RefundResponse`. | `RF-01`–`RF-05` |
| **Schemas (DTO)** | `app/schemas/dashboard.py` | Modificar | Extender `CardMonthlySummary`, `CardPersonBreakdown`, `PersonMonthlySummary`, `ActiveInstallmentItem`, `DashboardSummaryResponse`; crear `RefundItem`. | `RF-11`, `RF-12`, `RF-14` |
| **Schemas (DTO)** | `app/schemas/__init__.py` | Modificar | Exportar los nuevos DTOs. | `RF-01`–`RF-05`, `RF-11` |
| **Pure Domain** | `app/services/billing_engine.py` | Modificar | Añadir `resolve_card_credit_payment_period`, `apply_card_credits`, `compute_external_refund_coverage`, `allocate_proportional_amount` y sus dataclasses. | `RF-06`–`RF-10` |
| **Repositories** | `app/repositories/refund_repo.py` | Crear | CRUD, filtros, `sum_amount_by_expense`, `list_for_dashboard`. | `RF-01`–`RF-05` |
| **Repositories** | `app/repositories/__init__.py` | Modificar | Exportar `RefundRepository`. | `RF-01`–`RF-05` |
| **Services** | `app/services/refund_service.py` | Crear | Validación de dominio, normalización de monto y orquestación CRUD. | `RF-01`–`RF-05` |
| **Services** | `app/services/expense_service.py` | Modificar | Bloquear `PUT` por debajo de lo devuelto (`422`) y `DELETE` con devoluciones (`409`). | `RF-15` |
| **Services** | `app/services/card_service.py` | Modificar | Mensaje de `ConflictError` incluye devoluciones; el `IntegrityError` ya se captura. | `RF-16` |
| **Services** | `app/services/dashboard_service.py` | Modificar | Cargar devoluciones, construir buckets brutos, waterfall de créditos, cobertura externa, reparto por persona y proyección con arrastre. | `RF-07`–`RF-13` |
| **API Endpoints** | `app/api/v1/endpoints/refunds.py` | Crear | CRUD REST de `/api/v1/refunds`. | `RF-01`–`RF-05` |
| **API Router** | `app/api/v1/router.py` | Modificar | Registrar el router de `refunds`. | `RF-01`–`RF-05` |
| **Tests Unitarios** | `tests/unit/test_models_refunds.py` | Crear | Constraints, FKs `RESTRICT`, relaciones e índices. | `RF-01`, `RF-05`, `RF-15`, `RF-16` |
| **Tests Unitarios** | `tests/unit/test_refund_schemas.py` | Crear | Validación de payloads, `extra="forbid"`, montos, notas y `PATCH` con al menos un campo. | `RF-01`, `RF-03`, `RF-05` |
| **Tests Unitarios** | `tests/unit/test_billing_engine_refunds.py` | Crear | Funciones puras de período efectivo, waterfall, cobertura externa y reparto proporcional. | `RF-06`–`RF-10` |
| **Tests Unitarios** | `tests/unit/test_refund_repo.py` | Crear | CRUD, filtros, suma por compra y ordenamiento. | `RF-02`–`RF-05` |
| **Tests Unitarios** | `tests/unit/test_refund_service.py` | Crear | Validaciones de tarjeta/compra, fecha, suma, normalización y actualización. | `RF-01`–`RF-05` |
| **Tests Unitarios** | `tests/unit/test_schemas_dashboard_refunds.py` | Crear | Defaults y serialización de los nuevos campos del dashboard. | `RF-11`, `RF-14` |
| **Tests Integración** | `tests/integration/test_refunds_api.py` | Crear | CRUD REST completo, filtros y errores `404`/`422`. | `RF-01`–`RF-05` |
| **Tests Integración** | `tests/integration/test_dashboard_refunds_summary.py` | Crear | Créditos `CARD`, cobertura `EXTERNAL`, reparto por persona, mantención e invariantes. | `RF-07`–`RF-11`, `RF-13` |
| **Tests Integración** | `tests/integration/test_dashboard_refunds_projection.py` | Crear | Arrastre entre períodos, saldo inicial, cota SQL y no doble conteo. | `RF-12` |
| **Tests Integración** | `tests/integration/test_expenses_api.py` | Modificar | `PUT` bajo lo devuelto (`422`) y `DELETE` con devoluciones (`409`). | `RF-15` |
| **Tests Integración** | `tests/integration/test_cards_api.py` | Modificar | `DELETE` físico con devoluciones (`409`). | `RF-16` |
| **Documentación** | `docs/constitution.md`, `MEMORY.md`, `openapi.json` | Modificar | Entidad, motor, contrato del dashboard y esquema OpenAPI. | `RF-14` |

---

## 2. Modelo de Datos y Migración Alembic

### 2.1 Nuevo Enum de Dominio (`app/models/base.py`)

```python
class RefundDestinationEnum(enum.StrEnum):
    CARD = "CARD"          # saldo a favor / nota de crédito
    EXTERNAL = "EXTERNAL"  # cuenta bancaria / efectivo
```

### 2.2 Nueva Entidad `Refund` (`app/models/refund.py`)

```python
class Refund(Base, TimestampMixin):
    __tablename__ = "refunds"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_refunds_amount_positive"),
        Index("ix_refunds_card_id_refund_date", "card_id", "refund_date"),
        Index("ix_refunds_expense_id_refund_date", "expense_id", "refund_date"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    card_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("cards.id", ondelete="RESTRICT"),
        nullable=False,
    )
    expense_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("expenses.id", ondelete="RESTRICT"),
        nullable=True,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    refund_date: Mapped[date] = mapped_column(Date, nullable=False)
    destination: Mapped[RefundDestinationEnum] = mapped_column(
        Enum(RefundDestinationEnum, name="refund_destination_enum"),
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    card: Mapped["Card"] = relationship("Card", back_populates="refunds")
    expense: Mapped["Expense | None"] = relationship(
        "Expense", back_populates="refunds"
    )
```

- `amount` se persiste positivo; la normalización al quantum se hace en el servicio.
- `ondelete="RESTRICT"` en `card_id` y `expense_id` para preservar el historial.
- Sin `cascade="all, delete-orphan"`: eliminar una compra o tarjeta con devoluciones debe fallar en la base de datos y traducirse a `409`.

### 2.3 Relaciones

En `Card`:
```python
refunds: Mapped[list["Refund"]] = relationship(
    "Refund", back_populates="card", passive_deletes=True
)
```

En `Expense`:
```python
refunds: Mapped[list["Refund"]] = relationship(
    "Refund", back_populates="expense", passive_deletes=True
)
```

### 2.4 Migración Alembic

Archivo: `alembic/versions/<rev>_add_refunds.py`, `down_revision = "c7b8d2e4f01a"`.

- `upgrade`:
  1. Crear el tipo enum `refund_destination_enum` (PostgreSQL).
  2. Crear la tabla `refunds` con PK, FKs `RESTRICT`, `amount NUMERIC(14,2) NOT NULL`, `refund_date DATE NOT NULL`, `destination`, `notes`, timestamps.
  3. Crear `ck_refunds_amount_positive`.
  4. Crear índices `ix_refunds_card_id_refund_date` e `ix_refunds_expense_id_refund_date`.
- `downgrade`:
  1. Eliminar índices y tabla.
  2. Eliminar el enum.
- En SQLite (tests), el enum se materializa como `VARCHAR`; no se requiere lógica especial.

---

## 3. Funciones Puras en `billing_engine.py`

Todas las funciones respetan la regla 4.3 de `AGENTS.md`: sin base de datos, sin reloj del sistema, con `reference_date`/`refund_date` explícitos y `Decimal` exclusivamente.

### 3.1 Dataclasses

```python
@dataclass(frozen=True)
class InstallmentRef:
    period: YearMonth
    amount: Decimal
    due_date: date


@dataclass(frozen=True)
class RefundCoverage:
    period: YearMonth
    amount: Decimal


@dataclass(frozen=True)
class ExternalRefundCoverageResult:
    coverage: list[RefundCoverage]
    remaining: Decimal


@dataclass(frozen=True)
class CreditLotInput:
    refund_id: uuid.UUID
    refund_date: date
    effective_period: YearMonth
    amount: Decimal
    expense_id: uuid.UUID | None


@dataclass(frozen=True)
class CreditApplication:
    refund_id: uuid.UUID
    expense_id: uuid.UUID | None
    amount: Decimal


@dataclass(frozen=True)
class CardCreditPeriodResult:
    period: YearMonth
    generated: Decimal
    opening_balance: Decimal
    applied: Decimal
    carried: Decimal
    applications: tuple[CreditApplication, ...]
```

### 3.2 `resolve_card_credit_payment_period`

```python
def resolve_card_credit_payment_period(
    refund_date: date,
    closing_day: int,
    due_day: int,
) -> YearMonth:
    """Return the payment period in which a CARD credit enters the statement."""
    statement = compute_first_statement_period(refund_date, closing_day)
    return statement_to_payment_period(statement, closing_day, due_day)
```

### 3.3 `apply_card_credits`

```python
def apply_card_credits(
    periods: Sequence[YearMonth],
    gross_due_by_period: Mapping[YearMonth, Decimal],
    credit_lots: Sequence[CreditLotInput],
    currency: CurrencyEnum,
) -> list[CardCreditPeriodResult]:
    """Apply CARD credit lots FIFO over chronological periods.

    Invariants:
    - generated + opening_balance == applied + carried for every period.
    - applied <= gross_due for every period.
    - sum(applications) == applied.
    """
```

Algoritmo:
1. Ordenar `periods` ascendentemente y las lots por `(effective_period, refund_date, refund_id)`.
2. Mantener una cola FIFO de lots con su remanente y un `carry` inicial `0`.
3. Para cada período:
   - `generated = sum(lot.amount for lot in lots with effective_period == period)`.
   - `available = carry + generated`.
   - `gross = gross_due_by_period.get(period, Decimal("0"))`.
   - `applied = min(available, gross)`.
   - Consumir lots FIFO hasta agotar `applied`; registrar `CreditApplication` por lot consumido.
   - `carry = available - applied`.
   - Normalizar con `currency_quantum` y `ROUND_HALF_UP`.
4. Los lotes de un período no pueden aplicarse a períodos anteriores.

### 3.4 `compute_external_refund_coverage`

```python
def compute_external_refund_coverage(
    refund_amount: Decimal,
    refund_date: date,
    installments: Sequence[InstallmentRef],
    currency: CurrencyEnum,
) -> ExternalRefundCoverageResult:
    """Cover linked installments from the first due_date >= refund_date."""
```

Algoritmo:
1. Ordenar `installments` por período.
2. Filtrar las cuotas con `due_date >= refund_date`.
3. Recorrer en orden: `coverage_k = min(installment.amount, remaining)`; `remaining -= coverage_k`.
4. Retornar `coverage` y `remaining`.
5. Invariante: `sum(coverage) + remaining == refund_amount`.

### 3.5 `allocate_proportional_amount`

```python
def allocate_proportional_amount(
    amount: Decimal,
    person_amounts: Mapping[uuid.UUID, Decimal],
    currency: CurrencyEnum,
) -> list[PersonShareResult]:
    """Allocate a standalone CARD credit proportionally to gross amount_due."""
```

Algoritmo:
1. Filtrar personas con `person_amounts > 0`; ordenar por `person_id` ascendente.
2. `total = sum(person_amounts)`.
3. Para cada persona excepto la última: `share = (amount * person_amount / total).quantize(quantum, ROUND_FLOOR)`.
4. La última absorbe `amount - sum(previous)`.
5. Invariante: `sum(shares) == amount`; shares $\ge 0$.

### 3.6 Reutilización de `compute_person_shares`

Para devoluciones vinculadas, el servicio llama directamente:
```python
compute_person_shares(
    installment_amount=applied_amount,
    total_amount=expense.total_amount,
    splits=split_specs,
    currency=card.currency,
)
```
No se duplica la lógica de splits ni el reparto del residuo.

---

## 4. Esquemas DTO

### 4.1 `app/schemas/refund.py`

```python
class RefundCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    card_id: uuid.UUID
    expense_id: uuid.UUID | None = None
    amount: Decimal = Field(..., gt=Decimal("0"), max_digits=14, decimal_places=2)
    refund_date: date
    destination: RefundDestinationEnum
    notes: str | None = Field(default=None, max_length=2000)


class RefundUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    card_id: uuid.UUID | None = None
    expense_id: uuid.UUID | None = None
    amount: Decimal | None = Field(default=None, gt=Decimal("0"), max_digits=14, decimal_places=2)
    refund_date: date | None = None
    destination: RefundDestinationEnum | None = None
    notes: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> "RefundUpdate":
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided.")
        return self


class RefundResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    card_id: uuid.UUID
    expense_id: uuid.UUID | None
    amount: Decimal
    refund_date: date
    destination: RefundDestinationEnum
    notes: str | None
    created_at: datetime
    updated_at: datetime
```

### 4.2 `app/schemas/dashboard.py`

```python
class RefundItem(BaseModel):
    refund_id: uuid.UUID
    card_id: uuid.UUID
    card_name: str
    expense_id: uuid.UUID | None
    description: str
    amount: Decimal          # negativo
    destination: RefundDestinationEnum
    refund_date: date
    notes: str | None


class CardPersonBreakdown(BaseModel):
    person_id: uuid.UUID
    person_name: str
    purchases_amount: Decimal = Decimal("0")
    fee_share: Decimal = Decimal("0")
    amount_due: Decimal
    card_refund_share: Decimal = Decimal("0")       # negativo
    external_refund_share: Decimal = Decimal("0")   # negativo
    net_card_due: Decimal = Decimal("0")
    net_out_of_pocket: Decimal = Decimal("0")


class CardMonthlySummary(BaseModel):
    card_id: uuid.UUID
    card_name: str
    currency: CurrencyEnum
    closing_date: date
    due_date: date
    purchases_total: Decimal = Decimal("0")
    maintenance_fee: Decimal = Decimal("0")
    card_refunds_generated: Decimal = Decimal("0")   # negativo
    card_refunds_applied: Decimal = Decimal("0")     # negativo
    credit_balance_carried: Decimal = Decimal("0")   # positivo
    external_refunds_applied: Decimal = Decimal("0") # negativo
    unapplied_refund_balance: Decimal = Decimal("0") # positivo
    total_due: Decimal
    out_of_pocket: Decimal
    by_person: list[CardPersonBreakdown]


class PersonMonthlySummary(BaseModel):
    person_id: uuid.UUID
    person_name: str
    totals_by_currency: dict[CurrencyEnum, Decimal]          # neto tarjeta
    out_of_pocket_by_currency: dict[CurrencyEnum, Decimal]
    refunds_by_currency: dict[CurrencyEnum, Decimal]         # negativo


class ActiveInstallmentItem(BaseModel):
    # campos existentes...
    external_refund_applied: Decimal = Decimal("0")  # negativo
    net_amount: Decimal = Decimal("0")


class DashboardSummaryResponse(BaseModel):
    period: str
    totals_by_currency: dict[CurrencyEnum, Decimal]
    out_of_pocket_by_currency: dict[CurrencyEnum, Decimal]
    by_card: list[CardMonthlySummary]
    by_person: list[PersonMonthlySummary]
    active_installments: list[ActiveInstallmentItem]
    refund_items: list[RefundItem] = Field(default_factory=list)
```

---

## 5. Estrategia de Integración en el Dashboard

Esta es la parte de mayor riesgo. El objetivo es calcular créditos y coberturas **una sola vez por request**, sin N+1 y sin persistir saldos.

### 5.1 Contexto de carga

`DashboardService` construye un `DashboardContext` con:
- `expenses`: lista de `Expense` con `card`, `splits.person` y `refunds` precargados.
- `refunds_by_card`: `dict[UUID, list[Refund]]` desde `RefundRepository.list_for_dashboard(card_ids)`.
- `fee_overrides`: overrides de mantención para el rango de períodos.
- `gross_due_by_card_period`: bucket bruto por tarjeta y período.

Consultas SQL: expenses (1), cards (1), splits (1), persons (1), fee overrides (1), refunds (1) = **≤ 6**. La cota de la Spec 005 se actualiza de 5 a 6.

### 5.2 Bucket bruto por período

Método privado `_build_gross_due_by_period`:
1. Para cada `Expense`, resolver `first_payment` con `resolve_first_payment_period`.
2. Para $k = 1 \dots N$, calcular `period = first_payment.add_months(k - 1)` y `amount = compute_installment_amount(...)`.
3. Acumular en `purchases_by_card_period[(card_id, period)]`.
4. Para cada tarjeta y período del rango:
   - `maintenance = resolve_card_monthly_fee(card.is_active, purchases, default_fee, override, currency)`.
   - `gross_due = purchases + maintenance`.
5. El rango comienza en `history_start` (mínimo entre el período efectivo del crédito `CARD` más antiguo y el mes calendario de la devolución `EXTERNAL` más antigua) y termina en el último período solicitado.

Este método no consulta la base de datos y es determinista.

### 5.3 Waterfall de créditos `CARD`

1. Construir `CreditLotInput` por cada devolución `CARD`:
   - `effective_period = resolve_card_credit_payment_period(refund_date, closing_day, due_day)`.
2. Por tarjeta, invocar `apply_card_credits(periods, gross_due_by_card_period[card_id], lots, currency)`.
3. Guardar `dict[(card_id, period), CardCreditPeriodResult]`.
4. Para un resumen puntual, el rango es `[history_start .. target]`; para la proyección, `[history_start .. last_period]`.
5. Si no hay devoluciones `CARD`, el resultado es todo cero; se omite el cálculo.

### 5.4 Cobertura de devoluciones `EXTERNAL`

1. Por cada devolución `EXTERNAL` vinculada a una compra:
   - Construir `InstallmentRef` para $k = 1 \dots N$ con período, monto y `due_date`.
   - Invocar `compute_external_refund_coverage(amount, refund_date, installments, currency)`.
   - Guardar `coverage_by_period[(refund_id, period)]` y `remaining_by_refund[refund_id]`.
2. Devoluciones `EXTERNAL` sin vínculo: `remaining = amount`, sin cobertura.
3. La cobertura se calcula una vez por request y se reutiliza en todos los períodos de la proyección.

### 5.5 Construcción del resumen

`_build_summary_from_context(context, target_ym)`:
1. Ejecutar la agregación bruta existente (compras, mantención, `active_installments`, totales por tarjeta y persona).
2. Para cada tarjeta:
   - `credit = credit_results[(card_id, target_ym)]`.
   - `card_refunds_generated = -sum(lot.amount for lot in lots with effective_period == target_ym)`.
   - `card_refunds_applied = -credit.applied`.
   - `credit_balance_carried = credit.carried`.
   - `external_applied = -sum(coverage for refunds of the card in target_ym)`.
   - `unapplied_refund_balance = sum(remaining_after_target for refunds of the card)`.
   - `total_due = purchases_total + maintenance_fee + card_refunds_applied`.
   - `out_of_pocket = total_due + external_refunds_applied`.
3. Reparto por persona:
   - **Créditos `CARD` vinculados:** por cada `CreditApplication`, reutilizar `compute_person_shares` con los splits de la compra y restar el share.
   - **Créditos `CARD` sin vínculo:** `allocate_proportional_amount` sobre el `amount_due` bruto del período.
   - **Cobertura `EXTERNAL`:** por cada cobertura del período, reutilizar `compute_person_shares` con los splits de la compra.
   - `net_card_due = amount_due + card_refund_share`.
   - `net_out_of_pocket = net_card_due + external_refund_share`.
   - Incluir personas que solo tengan refund shares (aunque su `amount_due` bruto sea 0).
4. `refund_items`:
   - `CARD`: período efectivo del crédito.
   - `EXTERNAL`: mes calendario de `refund_date`.
   - `amount` negativo; `description = expense.description` si hay vínculo, si no `notes` o `"Devolución"`.
5. `active_installments`: agregar `external_refund_applied` (negativo) y `net_amount` por cuota.

### 5.6 Proyección

`get_projection`:
1. Calcular `history_start` y construir un único contexto para `[history_start .. last_period]`.
2. Calcular el waterfall de créditos y la cobertura externa una sola vez.
3. Para cada período del horizonte, invocar `_build_summary_from_context` con los estados precalculados.
4. El saldo inicial del primer período refleja el arrastre de créditos y el remanente externo de períodos anteriores; no se asume cero.
5. No se ejecutan consultas dentro del loop de meses.

### 5.7 Mantención

- `resolve_card_monthly_fee` sigue recibiendo `purchases_total` bruto.
- El crédito `CARD` reduce `total_due`, pero no altera `maintenance_fee` ni su reparto.
- La cobertura `EXTERNAL` nunca cubre mantención.

### 5.8 Compatibilidad retroactiva

- Sin devoluciones, `totals_by_currency` y `PersonMonthlySummary.totals_by_currency` conservan exactamente los valores actuales (neto = bruto).
- Los campos nuevos tienen default `0` o lista vacía.
- Los tests existentes que comparan respuestas exactas deben actualizarse solo si el nuevo campo aparece en el JSON; la semántica de los campos existentes no cambia.

---

## 6. Decisiones Técnicas y Alternativas Descartadas

1. **Entidad `Refund` separada vs. `Expense` negativo.**
   - *Decisión:* entidad propia con `destination`, `expense_id` opcional y `amount` positivo.
   - *Descartado:* reutilizar `Expense` con monto negativo. Rompe `CHECK total_amount > 0`, la semántica de cuotas, los splits y la activación de mantención; además impide distinguir destino tarjeta vs. banco.

2. **Monto positivo en BD, negativo en DTO.**
   - *Decisión:* persistir `amount > 0`; el signo negativo es presentación.
   - *Descartado:* persistir montos negativos. Genera ambigüedad contable y rompe constraints.

3. **Saldos derivados vs. columna de saldo.**
   - *Decisión:* calcular `credit_balance_carried` y `unapplied_refund_balance` en cada consulta.
   - *Descartado:* persistir un saldo mutable. Se desincroniza al editar o eliminar devoluciones y compras.

4. **Waterfall FIFO por lotes vs. neteo simple por período.**
   - *Decisión:* lotes FIFO ordenados por período efectivo, fecha y UUID. Permite repartir cada porción consumida a los splits de su compra de origen y manejar múltiples créditos.
   - *Descartado:* aplicar todos los créditos al período actual sin arrastre. Pierde el saldo a favor y el vínculo con la compra.

5. **Cobertura externa desde `due_date >= refund_date` vs. período de estado de cuenta.**
   - *Decisión:* usar la fecha de vencimiento de cada cuota. El cash puede pagar una cuota que vence después del reembolso aunque el corte ya haya cerrado.
   - *Descartado:* usar `resolve_first_payment_period(refund_date)`. Puede saltarse la cuota que vence en el mismo mes del reembolso.

6. **Mantención sobre bruto vs. neto.**
   - *Decisión:* calcularla sobre `purchases_total` bruto.
   - *Descartado:* netear devoluciones antes de resolver la mantención. Una devolución total apagaría la mantención por error.

7. **Reparto por persona: splits del gasto vs. proporción global de la tarjeta.**
   - *Decisión:* devoluciones vinculadas usan los splits del gasto; `CARD` sin vínculo usa proporción al `amount_due` del período.
   - *Descartado:* repartir todo proporcionalmente a la tarjeta. Contradice el requisito confirmado de reducir el neto según el split original.

8. **Trazabilidad por ítem vs. monto + notas.**
   - *Decisión:* monto + `notes`, sin `ExpenseItem`.
   - *Descartado:* líneas de producto y devoluciones por ítem. Fuera de alcance por decisión del usuario; añadiría complejidad a splits y al modelo.

9. **Una consulta adicional para devoluciones vs. N+1.**
   - *Decisión:* precargar todas las devoluciones relevantes en una consulta y actualizar la cota a ≤ 6.
   - *Descartado:* consultar devoluciones por compra dentro del loop. Rompe la cota de rendimiento de la Spec 005.

---

## 7. Estrategia de Tests (`pytest`) y Trazabilidad de RF

### 7.1 Tests Unitarios

- `tests/unit/test_models_refunds.py`:
  - `amount > 0` rechaza cero y negativos (`RF-01`, `RF-05`).
  - FK `card_id` y `expense_id` con `RESTRICT` impiden borrar padres con devoluciones (`RF-15`, `RF-16`).
  - Relaciones `Card.refunds` y `Expense.refunds` (`RF-01`).
  - Índices declarados en `__table_args__` (`RF-02`).
- `tests/unit/test_refund_schemas.py`:
  - `RefundCreate` válido con y sin `expense_id` (`RF-01`).
  - Rechazo de `amount <= 0`, campos extra, `notes > 2000`, destino inválido (`RF-05`).
  - `RefundUpdate` exige al menos un campo y permite `expense_id=None` explícito (`RF-03`).
- `tests/unit/test_billing_engine_refunds.py`:
  - `resolve_card_credit_payment_period`: corte antes/después, `due_day > closing_day`, `due_day <= closing_day`, febrero (`RF-06`).
  - `apply_card_credits`: un crédito, múltiples créditos, arrastre, sin cargos, crédito mayor al bruto, consumo FIFO, suma exacta, CLP/USD (`RF-07`, `RF-10`).
  - `compute_external_refund_coverage`: inicio en `due_date >= refund_date`, cobertura parcial/total, sin cuotas restantes, devolución mayor al remanente, suma exacta (`RF-08`, `RF-10`).
  - `allocate_proportional_amount`: proporciones, residuo en el último, orden por UUID, sin participantes (`RF-09`).
- `tests/unit/test_refund_repo.py`:
  - `create`, `get_by_id`, `list_refunds` con filtros, `sum_amount_by_expense`, `update`, `delete` (`RF-02`–`RF-05`).
- `tests/unit/test_refund_service.py`:
  - `404` tarjeta/compra inexistente, `422` tarjeta distinta, fecha anterior a la compra, suma mayor al total (`RF-05`).
  - Normalización CLP (entero) y USD (centavos) (`RF-01`, `RF-05`).
  - `PATCH` revalida el estado fusionado (`RF-03`).
- `tests/unit/test_schemas_dashboard_refunds.py`:
  - Defaults de los campos nuevos y serialización de `RefundItem` (`RF-11`, `RF-14`).

### 7.2 Tests de Integración

- `tests/integration/test_refunds_api.py`:
  - `POST` `201`, `GET` lista con filtros, `GET` detalle, `PATCH` `200`, `DELETE` `204` (`RF-01`–`RF-04`).
  - `404` y `422` de todas las validaciones (`RF-05`).
- `tests/integration/test_dashboard_refunds_summary.py`:
  - Devolución `CARD` total antes de la primera cuota: `total_due = 0`, `credit_balance_carried` correcto (`RF-07`, `RF-11`).
  - Devolución `EXTERNAL` total: `total_due` intacto, `out_of_pocket = 0`, `unapplied_refund_balance` correcto (`RF-08`, `RF-11`).
  - Devolución parcial de 10k sobre compra de 40k en 3 cuotas (`RF-08`, `RF-11`).
  - Devolución `CARD` sin `expense_id`: reparto proporcional (`RF-09`).
  - Devolución `EXTERNAL` sin `expense_id`: saldo no aplicado (`RF-08`).
  - Mantención sobre bruto y offset por crédito (`RF-13`).
  - Invariantes de cuadratura por moneda (`RF-10`, `RF-11`).
  - `refund_items` con montos negativos (`RF-11`).
- `tests/integration/test_dashboard_refunds_projection.py`:
  - Arrastre de crédito `CARD` a través de varios meses (`RF-12`).
  - Saldo inicial antes de `start_period` (`RF-12`).
  - Remanente externo entre períodos (`RF-12`).
  - No doble conteo de la misma devolución (`RF-12`).
  - Cota de consultas SQL ≤ 6 (`RF-12`).
- `tests/integration/test_expenses_api.py`:
  - `PUT` con `total_amount` menor a lo devuelto → `422` (`RF-15`).
  - `DELETE` con devoluciones → `409` (`RF-15`).
- `tests/integration/test_cards_api.py`:
  - `DELETE` físico con devoluciones → `409`; desactivación lógica permitida (`RF-16`).

### 7.3 Cierre

- `pytest` completo en verde.
- `ruff check .` y `mypy app` sin errores.
- `python scripts/dump_openapi.py` actualiza `openapi.json`.
- `docs/constitution.md` y `MEMORY.md` sincronizados.
