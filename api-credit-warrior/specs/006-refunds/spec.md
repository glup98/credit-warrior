# Especificación 006: Devoluciones de Compras (Refunds) e Integración Financiera

- **Estado:** Implementada (T1–T11 en verde)
- **Fecha:** 2026-10-30
- **Módulo:** `refunds`, `billing_engine`, `expenses`, `dashboard` (`/api/v1/refunds`, `/api/v1/dashboard/summary`, `/api/v1/dashboard/projection`)

---

## 1. Resumen (QUÉ y POR QUÉ)

### QUÉ
Incorporar al sistema la capacidad de registrar devoluciones totales o parciales asociadas a una compra (`Expense`) o creadas de forma independiente para una tarjeta y fecha, distinguiendo dos destinos con efectos financieros distintos:

1. **`CARD` (saldo a favor / nota de crédito):** el emisor abona el monto a la tarjeta. Reduce la deuda del estado de cuenta y, si excede los cargos del período, se arrastra como saldo a favor a los períodos siguientes.
2. **`EXTERNAL` (cuenta bancaria / efectivo):** el dinero llega fuera de la tarjeta. La tarjeta sigue cobrando las cuotas; el monto devuelto queda etiquetado a la compra y financia sus cuotas futuras, reduciendo el desembolso real sin alterar la deuda de la tarjeta.

Además, el sistema debe:
- Mostrar las devoluciones como líneas negativas en el dashboard y en los listados de cuotas.
- Permitir crear devoluciones manualmente indicando tarjeta, fecha, monto y destino, con o sin `expense_id`.
- Repartir cada devolución entre las personas usando los mismos splits del gasto vinculado.
- Mantener la cuadratura exacta por moneda entre tarjetas, personas y totales.
- Conservar el cálculo de cuotas y mantención *on-the-fly*, sin persistir una fila por cuota.

### POR QUÉ
En compras con tarjeta de crédito es frecuente que un producto no llegue, se devuelva o se anule parcialmente. El reembolso puede llegar a la tarjeta (nota de crédito) o a una cuenta bancaria. Ambos casos afectan las finanzas personales de forma distinta: el primero reduce la deuda; el segundo entrega liquidez que el usuario destina a pagar las cuotas que la tarjeta sigue cobrando. Modelar ambos como un simple "gasto negativo" confunde deuda con flujo de caja, rompe las reglas de mantención y pierde la trazabilidad del reembolso. Se necesita una entidad explícita con destino, vínculo opcional a la compra y cálculo determinista de su efecto por período.

### Fuera de alcance
- **Trazabilidad por ítem:** no se modelan líneas de producto dentro de una compra. La devolución se identifica por monto y `notes`.
- **Conciliación de pagos reales:** el sistema no registra pagos efectuados; infiere "ya pagado" por fechas. La cobertura de una devolución externa es una proyección, no una conciliación bancaria.
- **Transferencias de deuda entre personas:** si una devolución externa llega a la cuenta de una persona y el gasto estaba dividido, el sistema reduce el neto de cada persona según el split original, pero no registra la transferencia de dinero entre ellas.
- **Devoluciones en moneda distinta a la de la tarjeta:** el monto se expresa siempre en la moneda de la tarjeta.

---

## 2. Supuestos y Definiciones de Dominio

1. **Monto positivo en persistencia, signo negativo en presentación.**
   `Refund.amount` se almacena siempre como `Decimal > 0`, normalizado al quantum de la moneda de la tarjeta (`CLP → 1`, `USD → 0.01`) con `ROUND_HALF_UP`. El signo negativo es una convención de presentación: los DTOs del dashboard exponen las devoluciones como líneas negativas para que la UI las sume directamente. Nunca se persisten montos negativos.

2. **Destino `CARD`.**
   La devolución es un crédito a nivel **tarjeta**, no a nivel compra. Entra en el estado de cuenta cuyo corte es mayor o igual a `refund_date` y se aplica a los cargos del período de pago correspondiente. Si excede los cargos, el excedente se arrastra como saldo a favor (`credit_balance_carried`) a los períodos siguientes. Puede offsetar compras de cualquier `Expense` de la misma tarjeta, incluyendo la mantención.

3. **Destino `EXTERNAL`.**
   La devolución es dinero fuera de la tarjeta. **No reduce la deuda de la tarjeta.** Si está vinculada a un `Expense`, se etiqueta a esa compra y cubre sus cuotas en orden cronológico, comenzando por la primera cuota cuya fecha de vencimiento sea mayor o igual a `refund_date`. Si no está vinculada, queda como saldo no aplicado (`unapplied_refund_balance`) y no cubre cuotas automáticamente.

4. **Vínculo opcional a `Expense`.**
   `Refund.expense_id` es nullable. Si está presente:
   - La compra debe existir y pertenecer a la tarjeta indicada.
   - `refund_date` debe ser mayor o igual a `expense.purchase_date`.
   - La suma de todas las devoluciones de esa compra (ambos destinos) no puede exceder `expense.total_amount`.
   - El reparto por persona usa los splits de esa compra.
   Si está ausente, la devolución es de nivel tarjeta; para `CARD` se reparte proporcionalmente entre los participantes del período en que se aplica, y para `EXTERNAL` queda como saldo no aplicado.

5. **Período efectivo de una devolución `CARD`.**
   Dada `refund_date`, el período de pago en que el crédito entra se calcula con las funciones puras existentes:
   $$\text{statement} = \text{compute\_first\_statement\_period}(\text{refund\_date}, \text{closing\_day})$$
   $$\text{payment} = \text{statement\_to\_payment\_period}(\text{statement}, \text{closing\_day}, \text{due\_day})$$
   El crédito no puede aplicarse a un período anterior a su período efectivo.

6. **Cobertura de una devolución `EXTERNAL`.**
   Para una compra con $N$ cuotas, la cuota $k$ tiene período de pago $P_k$ y fecha de vencimiento:
   $$\text{due\_date}(P_k) = \text{effective\_day\_of\_month}(P_k.\text{year}, P_k.\text{month}, \text{due\_day})$$
   La cobertura comienza en la primera cuota con $\text{due\_date}(P_k) \ge \text{refund\_date}$ y avanza cronológicamente. Una cuota cuya fecha de vencimiento ya pasó se considera pagada y no se cubre.

7. **Reparto por persona.**
   - Devolución vinculada a una compra: se reutiliza `compute_person_shares` con `installment_amount = monto_aplicado` y `total_amount = expense.total_amount`, preservando la proporción exacta de los splits y el residuo en el último participante.
   - Devolución `CARD` sin vínculo: se reparte el monto aplicado en el período proporcionalmente al `amount_due` bruto de cada participante, ordenado ascendentemente por `person_id`; el residuo lo absorbe el último participante. Si no hay participantes, no se reparte y el crédito permanece arrastrado.
   - Devolución `EXTERNAL` sin vínculo: no se reparte; queda como saldo no aplicado.
   - Los valores por persona pueden ser negativos (`net_card_due < 0`), lo que representa un crédito a favor de esa persona. No se prohíbe.

8. **Saldos.**
   - `credit_balance_carried` (saldo a favor de tarjeta): magnitud positiva, siempre $\ge 0$.
   - `unapplied_refund_balance` (cash devuelto no aplicado): magnitud positiva, siempre $\ge 0$.
   Ambos son derivados; no se persisten ni se mutan. Se recalculan en cada consulta a partir de las devoluciones y los cargos.

9. **Mantención sobre bruto.**
   La condición de activación de la mantención (`resolve_card_monthly_fee`) se evalúa sobre `purchases_total` **bruto**, antes de devoluciones. Una devolución no desactiva la mantención. Un crédito `CARD` sí puede offsetar la mantención dentro del `total_due`, porque se aplica al estado de cuenta completo.

10. **Moneda y quantum.**
    Todo monto de devolución se expresa en la moneda de la tarjeta (`CLP` o `USD`) y se normaliza a su quantum. Las comparaciones y sumas usan `Decimal`; nunca `float`.

11. **Sin ledger de pagos.**
    El sistema no registra pagos efectuados. La cobertura externa y el arrastre de créditos son proyecciones deterministas basadas en fechas y montos. Si en el futuro se requiere conciliación real, se añadirá una entidad de pagos en otra especificación.

---

## 3. Requisitos Funcionales (Sintaxis EARS)

### 3.1 Gestión de Devoluciones (`/api/v1/refunds`)

- **RF-01 (Creación de Devolución — Event-Driven):**
  - CUANDO un cliente envía `POST /api/v1/refunds` con un payload válido, el sistema DEBE crear la devolución en una única transacción atómica y responder con código **`201 Created`** devolviendo el DTO `RefundResponse`.
  - El payload `RefundCreate` DEBE contener:
    - `card_id: UUID` (requerido).
    - `expense_id: UUID | None` (opcional).
    - `amount: Decimal` (requerido, $> 0$).
    - `refund_date: date` (requerido).
    - `destination: RefundDestinationEnum` (requerido, `"CARD"` o `"EXTERNAL"`).
    - `notes: str | None` (opcional, máximo 2000 caracteres).
    - `model_config = ConfigDict(extra="forbid")`.
  - El DTO `RefundResponse` DEBE incluir: `id`, `card_id`, `expense_id`, `amount`, `refund_date`, `destination`, `notes`, `created_at`, `updated_at`.
  - El servicio DEBE normalizar `amount` al quantum de la moneda de la tarjeta antes de persistir y devolver el valor normalizado.

- **RF-02 (Consulta de Devoluciones — Event-Driven / Optional):**
  - CUANDO un cliente envía `GET /api/v1/refunds`, el sistema DEBE responder **`200 OK`** con una lista de `RefundResponse` ordenada por `refund_date DESC, created_at DESC`.
  - El endpoint DEBE aceptar los filtros opcionales `card_id`, `expense_id`, `destination`, `date_from` y `date_to`. SI no se envía ningún filtro, DEBE devolver todas las devoluciones.
  - CUANDO un cliente envía `GET /api/v1/refunds/{refund_id}`, el sistema DEBE responder **`200 OK`** con el `RefundResponse` correspondiente. SI el `refund_id` no existe, ENTONCES DEBE responder **`404 Not Found`**.

- **RF-03 (Actualización de Devolución — Event-Driven):**
  - CUANDO un cliente envía `PATCH /api/v1/refunds/{refund_id}` con al menos un campo válido del payload `RefundUpdate`, el sistema DEBE actualizar la devolución, revalidar todas las reglas de dominio y responder **`200 OK`** con el `RefundResponse` actualizado.
  - `RefundUpdate` DEBE permitir modificar `card_id`, `expense_id`, `amount`, `refund_date`, `destination` y `notes`, todos opcionales, con `extra="forbid"` y al menos un campo presente.
  - SI el `refund_id` no existe, ENTONCES DEBE responder **`404 Not Found`**. SI la actualización viola una regla de dominio, ENTONCES DEBE responder **`422 Unprocessable Entity`**.

- **RF-04 (Eliminación de Devolución — Event-Driven):**
  - CUANDO un cliente envía `DELETE /api/v1/refunds/{refund_id}` para una devolución existente, el sistema DEBE eliminarla y responder **`204 No Content`**.
  - SI la devolución no existe, ENTONCES DEBE responder **`404 Not Found`**.
  - La eliminación DEBE ser física. Los saldos derivados se recalculan automáticamente en la siguiente consulta; no existen saldos persistidos que actualizar.

- **RF-05 (Validaciones de Dominio e Integridad Referencial — Unwanted Behavior):**
  - SI el `card_id` no existe, ENTONCES DEBE responder **`404 Not Found`**.
  - SI `expense_id` está presente y no existe, ENTONCES DEBE responder **`404 Not Found`**.
  - SI `expense_id` está presente y `expense.card_id != card_id`, ENTONCES DEBE responder **`422 Unprocessable Entity`**.
  - SI `expense_id` está presente y `refund_date < expense.purchase_date`, ENTONCES DEBE responder **`422 Unprocessable Entity`**.
  - SI al crear o actualizar una devolución la suma de todas las devoluciones de la compra (excluyendo la devolución actual en caso de `PATCH`) más `amount` excede `expense.total_amount`, ENTONCES DEBE responder **`422 Unprocessable Entity`**.
  - SI `amount <= 0`, `notes` excede 2000 caracteres, `destination` no es un valor permitido, el payload contiene campos adicionales (`extra="forbid"`) o el formato de fecha es inválido, ENTONCES DEBE responder **`422 Unprocessable Entity`**.
  - SI `card_id` o `expense_id` no son UUID válidos, FastAPI DEBE responder **`422 Unprocessable Entity`**.

---

### 3.2 Reglas del Motor Financiero (`billing_engine`)

- **RF-06 (Período Efectivo del Crédito `CARD` — Ubiquitous):**
  - El sistema DEBE calcular el período de pago en que entra un crédito `CARD` mediante una función pura:
    $$\text{resolve\_card\_credit\_payment\_period}(\text{refund\_date}, \text{closing\_day}, \text{due\_day}) \rightarrow \text{YearMonth}$$
  - La función DEBE reutilizar `compute_first_statement_period` y `statement_to_payment_period`, sin acceso a base de datos ni al reloj del sistema.
  - El crédito DEBE quedar asociado a ese período de pago y no puede aplicarse a períodos anteriores.

- **RF-07 (Waterfall de Créditos `CARD` con Saldo a Favor — Ubiquitous):**
  - Para cada tarjeta y período de pago $P$, en orden cronológico, el sistema DEBE calcular:
    $$\text{gross\_due}(P) = \text{purchases\_total}(P) + \text{maintenance\_fee}(P)$$
    $$\text{available}(P) = \text{credit\_balance\_opening}(P) + \text{card\_refunds\_generated}(P)$$
    $$\text{applied}(P) = \min(\text{available}(P), \text{gross\_due}(P))$$
    $$\text{total\_due}(P) = \text{gross\_due}(P) - \text{applied}(P)$$
    $$\text{credit\_balance\_carried}(P) = \text{available}(P) - \text{applied}(P)$$
  - `purchases_total` y `maintenance_fee` DEBEN calcularse sobre montos brutos, antes de devoluciones.
  - SI $\text{gross\_due}(P) = 0$, ENTONCES $\text{applied}(P) = 0$ y todo el saldo disponible se arrastra.
  - El crédito generado en un período no puede aplicarse a períodos anteriores. El arrastre es siempre hacia adelante.
  - Todos los valores DEBEN estar normalizados al quantum de la moneda de la tarjeta y DEBEN cumplir $\text{applied}(P) \le \text{gross\_due}(P)$, $\text{total\_due}(P) \ge 0$ y $\text{credit\_balance\_carried}(P) \ge 0$.

- **RF-08 (Cobertura de Devolución `EXTERNAL` por Cuota — Ubiquitous):**
  - Para una devolución `EXTERNAL` vinculada a una compra, el sistema DEBE calcular la cobertura cuota por cuota con una función pura:
    1. Construir el calendario de $N$ cuotas con `resolve_first_payment_period` y `compute_installment_amount`.
    2. Ordenar las cuotas cronológicamente por período de pago.
    3. Comenzar en la primera cuota cuya fecha de vencimiento sea $\ge \text{refund\_date}$.
    4. Para cada cuota en orden: $\text{coverage}_k = \min(\text{installment\_amount}_k, \text{remaining})$; $\text{remaining} \mathrel{-}= \text{coverage}_k$.
    5. Detenerse cuando $\text{remaining} = 0$ o no queden cuotas.
  - SI la devolución no está vinculada a una compra, ENTONCES no DEBE cubrir cuotas y todo el monto DEBE quedar como `unapplied_refund_balance`.
  - SI la compra no tiene cuotas con vencimiento $\ge \text{refund\_date}$, ENTONCES todo el monto DEBE quedar como `unapplied_refund_balance`.
  - La cobertura DEBE aplicarse únicamente a las cuotas de la compra vinculada; nunca a la mantención ni a otras compras.
  - Invariante: $\sum_k \text{coverage}_k + \text{remaining} \equiv \text{refund.amount}$ y $0 \le \text{coverage}_k \le \text{installment\_amount}_k$.

- **RF-09 (Reparto por Persona — Ubiquitous):**
  - Para una devolución vinculada a una compra, el sistema DEBE repartir el monto aplicado (cobertura externa o crédito aplicado) usando `compute_person_shares` con los splits de esa compra.
  - Para una devolución `CARD` sin vínculo, el sistema DEBE repartir el monto aplicado en el período proporcionalmente al `amount_due` bruto de cada participante, ordenado ascendentemente por `person_id`; el residuo lo absorbe el último participante.
  - SI no hay participantes en el período, ENTONCES el crédito no se reparte y permanece en `credit_balance_carried`.
  - Para una devolución `EXTERNAL` sin vínculo, no DEBE existir reparto por persona.
  - Los DTOs por persona DEBEN incluir `card_refund_share` (negativo), `external_refund_share` (negativo), `net_card_due = amount_due + card_refund_share` y `net_out_of_pocket = net_card_due + external_refund_share`.
  - Invariantes: $\sum \text{card\_refund\_share} \equiv \text{card\_refunds\_applied}$ y $\sum \text{external\_refund\_share} \equiv \text{external\_refunds\_applied}$, ambos negativos o cero.

- **RF-10 (Invariantes de Conservación y No Negatividad — Ubiquitous):**
  - Para cada devolución: $\text{cobertura} + \text{saldo\_no\_aplicado} \equiv \text{amount}$.
  - Para cada tarjeta y período: $\text{saldo\_inicial} + \text{créditos\_generados} \equiv \text{créditos\_aplicados} + \text{saldo\_arrastrado}$.
  - Para cada compra: $\sum \text{devoluciones} \le \text{expense.total\_amount}$.
  - Para cada moneda y período:
    $$\text{totals\_by\_currency} \equiv \sum \text{by\_card.total\_due} \equiv \sum \text{by\_person.net\_card\_due}$$
    $$\text{out\_of\_pocket\_by\_currency} \equiv \sum \text{by\_card.out\_of\_pocket} \equiv \sum \text{by\_person.net\_out\_of\_pocket}$$
  - Ningún monto derivado puede ser negativo salvo los campos de devolución explícitamente definidos como negativos (`card_refunds_generated`, `card_refunds_applied`, `external_refunds_applied`, `card_refund_share`, `external_refund_share`, `refund_items[].amount`, `active_installments[].external_refund_applied`).

---

### 3.3 Integración en Dashboard (`/api/v1/dashboard`)

- **RF-11 (Resumen Mensual `GET /api/v1/dashboard/summary` — Event-Driven / Ubiquitous):**
  - CUANDO un cliente consulta el resumen mensual (`?period=YYYY-MM`), el sistema DEBE incorporar las devoluciones con la siguiente estructura:
    1. En cada `CardMonthlySummary`:
       - `card_refunds_generated: Decimal` (negativo): créditos `CARD` cuyo período efectivo es el período consultado.
       - `card_refunds_applied: Decimal` (negativo): crédito aplicado al `gross_due` del período.
       - `credit_balance_carried: Decimal` (positivo): saldo a favor remanente después del período.
       - `external_refunds_applied: Decimal` (negativo): cobertura externa aplicada a cuotas del período.
       - `unapplied_refund_balance: Decimal` (positivo): cash devuelto no aplicado al cierre del período.
       - `total_due: Decimal` (positivo): `purchases_total + maintenance_fee + card_refunds_applied`.
       - `out_of_pocket: Decimal` (positivo): `total_due + external_refunds_applied`.
    2. En cada `CardPersonBreakdown`:
       - `amount_due` DEBE permanecer bruto (`purchases_amount + fee_share`).
       - `card_refund_share`, `external_refund_share`, `net_card_due` y `net_out_of_pocket` según RF-09.
    3. En `PersonMonthlySummary`:
       - `totals_by_currency` DEBE representar el neto de tarjeta por persona (`amount_due + card_refund_share`), idéntico al comportamiento actual cuando no hay devoluciones.
       - DEBE incluir `out_of_pocket_by_currency` y `refunds_by_currency` (negativo).
    4. En `DashboardSummaryResponse`:
       - `totals_by_currency` DEBE representar el neto de tarjeta después de créditos; idéntico al comportamiento actual cuando no hay devoluciones.
       - DEBE incluir `out_of_pocket_by_currency`.
       - DEBE incluir `refund_items: list[RefundItem]` con las devoluciones efectivas del período, en monto negativo. Para `CARD`, el período efectivo es el calculado en RF-06; para `EXTERNAL`, el mes calendario de `refund_date`.
    5. En `ActiveInstallmentItem`:
       - `installment_amount` DEBE permanecer bruto.
       - DEBE incluir `external_refund_applied` (negativo) y `net_amount = installment_amount + external_refund_applied`.
       - `person_shares` DEBE permanecer bruto; el neto por persona se expone en `by_person`.
    6. En `InstallmentScheduleItem` (`GET /api/v1/expenses/{expense_id}/schedule`):
       - `installment_amount` DEBE permanecer bruto.
       - DEBE incluir `external_refund_applied` (negativo) y `net_amount = installment_amount + external_refund_applied`, considerando todas las devoluciones `EXTERNAL` vinculadas a la compra y consumiendo secuencialmente las cuotas restantes.
       - `person_shares` DEBE permanecer bruto.
       - Los créditos `CARD` son de nivel tarjeta y NO se atribuyen a las cuotas de una compra.
  - Los campos nuevos DEBEN tener valores por defecto (`0` o lista vacía) para preservar la compatibilidad del contrato.

  > **Adenda 2026-10-30:** `InstallmentScheduleItem` incorpora cobertura externa tras feedback de integración del frontend. El cronograma de una compra debe poder mostrar qué cuota cubrió una devolución `EXTERNAL`, no solo el listado de devoluciones de la compra.

- **RF-12 (Proyección Multi-Mes `GET /api/v1/dashboard/projection` — Event-Driven / Ubiquitous):**
  - CUANDO un cliente consulta la proyección multi-mes, el sistema DEBE iterar los períodos en orden cronológico y arrastrar entre ellos:
    - El saldo a favor de tarjeta (`credit_balance_carried`).
    - El saldo no aplicado de cada devolución externa.
  - El saldo inicial del primer período proyectado DEBE calcularse a partir de todas las devoluciones y cargos anteriores a `start_period`, no asumirse en cero.
  - Una misma devolución no puede contarse dos veces en el horizonte.
  - La proyección DEBE mantener un número constante de consultas SQL independiente de la cantidad de meses. La precarga de devoluciones DEBE añadir como máximo una consulta adicional, actualizando la cota de la Spec 005 de $\le 5$ a $\le 6$ consultas físicas.
  - SI una devolución está fuera del horizonte, ENTONCES no DEBE aparecer en `refund_items` ni afectar períodos fuera de su vigencia, salvo su saldo arrastrado cuando corresponda.

- **RF-13 (Mantención sobre Montos Brutos — Ubiquitous):**
  - MIENTRAS existan devoluciones en una tarjeta, la condición de activación de la mantención DEBE seguir evaluándose sobre `purchases_total` bruto.
  - Un crédito `CARD` PUEDE reducir el `total_due` del período hasta cubrir la mantención, pero no DEBE alterar el valor calculado de `maintenance_fee` ni el reparto de la mantención entre personas.
  - Una devolución no DEBE reactivar ni desactivar la mantención por sí sola.

- **RF-14 (Compatibilidad Retroactiva y Documentación — Ubiquitous):**
  - CUANDO no existen devoluciones registradas, todos los campos existentes del dashboard DEBEN conservar exactamente sus valores y semántica previos.
  - Los campos nuevos DEBEN aparecer con valores por defecto (`0` o `[]`) y no deben romper clientes existentes.
  - El esquema OpenAPI (`openapi.json`) DEBE actualizarse con los nuevos endpoints y campos.
  - El documento `docs/constitution.md` DEBE actualizarse con la entidad `Refund`, las reglas del motor y el contrato extendido del dashboard.

---

### 3.4 Integración con Compras y Tarjetas

- **RF-15 (Edición y Eliminación de `Expense` con Devoluciones — Unwanted Behavior):**
  - CUANDO un cliente envía `PUT /api/v1/expenses/{expense_id}` y el nuevo `total_amount` es menor que la suma de devoluciones existentes de esa compra, ENTONCES el sistema DEBE responder **`422 Unprocessable Entity`** y no modificar la compra.
  - CUANDO un cliente envía `DELETE /api/v1/expenses/{expense_id}` y existen devoluciones asociadas, ENTONCES el sistema DEBE responder **`409 Conflict`** y preservar la compra y sus devoluciones.
  - El sistema DEBE capturar la violación de integridad referencial (`ondelete="RESTRICT"`) y traducirla a un `ConflictError` sin exponer trazas SQL.

- **RF-16 (Eliminación de `Card` con Devoluciones — Unwanted Behavior):**
  - CUANDO un cliente envía `DELETE /api/v1/cards/{card_id}` y existen devoluciones asociadas que impiden la eliminación física, ENTONCES el sistema DEBE responder **`409 Conflict`**.
  - La desactivación lógica (`is_active = false`) DEBE seguir permitida sin restricciones por devoluciones.

---

## 4. Casos Límite (Edge Cases)

1. **Devolución total `CARD` antes de la primera cuota:**
   - Compra de 300.000 CLP en 3 cuotas, devolución de 300.000 a la tarjeta antes del primer vencimiento.
   - Noviembre: `gross_due = 100.000`, `card_refunds_generated = -300.000`, `card_refunds_applied = -100.000`, `total_due = 0`, `credit_balance_carried = 200.000`.
   - Diciembre: `gross_due = 100.000`, `applied = -100.000`, `carried = 100.000`.
   - Enero: `gross_due = 100.000`, `applied = -100.000`, `carried = 0`.

2. **Devolución total `EXTERNAL` antes de la primera cuota:**
   - Misma compra, devolución de 300.000 a cuenta bancaria.
   - Noviembre: `gross_due = 100.000`, `total_due = 100.000`, `external_refunds_applied = -100.000`, `out_of_pocket = 0`, `unapplied_refund_balance = 200.000`.
   - Diciembre: cobertura 100.000, `out_of_pocket = 0`, saldo 100.000.
   - Enero: cobertura 100.000, `out_of_pocket = 0`, saldo 0.

3. **Devolución parcial de una compra en cuotas:**
   - Compra de 40.000 CLP en 3 cuotas (13.334 + 13.333 + 13.333), devolución de 10.000 externa.
   - Noviembre: cuota 13.334, cobertura 10.000, `net_amount = 3.334`, `out_of_pocket = 3.334`.
   - Diciembre y enero: cobertura 0, `out_of_pocket = 13.333` cada uno.
   - Total desembolsado: 30.000 CLP.

4. **Devolución `CARD` después de pagar todas las cuotas:**
   - La compra no tiene cuotas vigentes. El crédito no se aplica en el período y queda íntegro en `credit_balance_carried`, disponible para futuras compras de la misma tarjeta.

5. **Devolución `EXTERNAL` después de pagar todas las cuotas:**
   - No hay cuotas que cubrir. El monto completo queda en `unapplied_refund_balance` como cash no aplicado.

6. **Devolución externa mayor que las cuotas restantes:**
   - Compra de 100.000 en 1 cuota ya pagada, devolución de 100.000 externa. Cobertura 0, `unapplied_refund_balance = 100.000`.
   - Si la cuota aún no vence, cobertura 100.000 y saldo 0.

7. **Crédito `CARD` mayor que el estado de cuenta:**
   - `gross_due = 50.000`, crédito disponible 80.000. `applied = 50.000`, `total_due = 0`, `carried = 30.000`.

8. **Devolución `CARD` sin `expense_id`:**
   - Se aplica como crédito de tarjeta. Si hay cargos en el período, se reparte proporcionalmente al `amount_due` bruto de los participantes. Si no hay cargos, queda arrastrado y no se reparte.

9. **Devolución `EXTERNAL` sin `expense_id`:**
   - No cubre cuotas automáticamente. Queda como `unapplied_refund_balance`.

10. **Devolución vinculada a una compra de otra tarjeta:**
    - `expense.card_id != card_id`. Respuesta `422 Unprocessable Entity`.

11. **Suma de devoluciones mayor que el total de la compra:**
    - Compra de 40.000, devoluciones de 30.000 y 15.000. La segunda rechaza con `422 Unprocessable Entity`.

12. **Devolución anterior a la fecha de compra:**
    - `refund_date < expense.purchase_date`. Respuesta `422 Unprocessable Entity`.

13. **Eliminación de compra con devoluciones:**
    - `DELETE /api/v1/expenses/{id}` responde `409 Conflict`; la compra y sus devoluciones permanecen.

14. **Edición de compra por debajo de lo devuelto:**
    - Compra de 40.000 con devolución de 10.000. `PUT` con `total_amount = 5.000` responde `422 Unprocessable Entity`.

15. **Eliminación física de tarjeta con devoluciones:**
    - `DELETE /api/v1/cards/{id}` responde `409 Conflict`. La desactivación lógica sigue permitida.

16. **Moneda USD con centavos:**
    - Devolución de 10.50 USD: se normaliza a `10.50` (quantum `0.01`). Una devolución CLP de `1000.50` se normaliza a `1001` (quantum `1`).

17. **Crédito generado antes del inicio de la proyección:**
    - Proyección que comienza en `2026-12` con un crédito `CARD` generado en `2026-10`. El saldo inicial de diciembre DEBE incluir el remanente del crédito, calculado desde octubre.

18. **Dos devoluciones de la misma compra con destinos distintos:**
    - Compra de 40.000, devolución `CARD` de 10.000 y devolución `EXTERNAL` de 10.000. Ambas se aplican de forma independiente; la suma (20.000) no excede el total y no hay doble conteo.

19. **Crédito `CARD` que cubre la mantención:**
    - `gross_due = compras 50.000 + mantención 5.000 = 55.000`; crédito disponible 55.000. `maintenance_fee` sigue siendo 5.000 y su reparto por persona no cambia; `total_due = 0` y `carried = 0`.

20. **Persona con neto negativo por devolución vinculada:**
    - Devolución `CARD` de una compra 100% de Anyi, aplicada en un período donde Anyi no tiene cuotas brutas y Augusto sí. Anyi aparece con `net_card_due` negativo (crédito a favor) y Augusto con su deuda bruta; la suma cuadra con el total de la tarjeta.

---

## 4.1 Adenda de Integración Frontend

- El cronograma de compra (`GET /api/v1/expenses/{expense_id}/schedule`) expone `external_refund_applied` y `net_amount` por cuota, con la misma semántica que `ActiveInstallmentItem`.
- Los campos tienen default `0` para compatibilidad con clientes existentes; cuando no hay devoluciones `EXTERNAL`, `net_amount == installment_amount`.

---

## 5. Criterios de Aceptación

- [ ] La especificación define con precisión el QUÉ y el POR QUÉ sin incluir código de implementación interna.
- [ ] `Refund.amount` se persiste siempre positivo y se normaliza al quantum de la moneda de la tarjeta.
- [ ] El destino `CARD` reduce la deuda del estado de cuenta y arrastra el excedente como saldo a favor.
- [ ] El destino `EXTERNAL` no reduce la deuda de la tarjeta y cubre únicamente las cuotas de la compra vinculada desde `refund_date`.
- [ ] Una devolución sin `expense_id` se puede crear para una tarjeta y fecha; `CARD` se aplica como crédito de tarjeta y `EXTERNAL` queda como saldo no aplicado.
- [ ] Las devoluciones vinculadas se reparten entre las personas usando los splits de la compra; las no vinculadas `CARD` se reparten proporcionalmente al `amount_due` del período.
- [ ] El dashboard expone las devoluciones como líneas negativas y distingue `total_due` (deuda de tarjeta) de `out_of_pocket` (desembolso real).
- [ ] La proyección multi-mes arrastra saldos a favor y saldos no aplicados entre períodos, incluyendo el saldo inicial anterior a `start_period`.
- [ ] La mantención se calcula sobre montos brutos y no se altera por devoluciones.
- [ ] Se preservan los invariantes de cuadratura por moneda entre `by_card`, `by_person` y los totales.
- [ ] Sin devoluciones registradas, todos los campos existentes del dashboard conservan sus valores y semántica previos.
- [ ] Editar una compra por debajo de lo devuelto responde `422`; eliminar una compra o tarjeta con devoluciones responde `409`.
- [ ] Todos los requisitos funcionales (`RF-01` a `RF-16`) están redactados en sintaxis EARS.
- [ ] `openapi.json` y `docs/constitution.md` quedan actualizados al cierre de la implementación.
