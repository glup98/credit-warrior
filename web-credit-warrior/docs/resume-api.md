# Contexto del Backend (api-credit-warrior) para el Diseño del Frontend

> **Actualizado:** Spec 006 del backend — Devoluciones (`Refund`) e integración financiera.
> **Fuente de verdad técnica:** `api-credit-warrior/docs/constitution.md` y el contrato local [`openapi.json`](./openapi.json) (copia del backend).
> Este documento es la guía de integración para el equipo de frontend.

---

## 1. Qué hace el Backend (Reglas de Negocio Centrales)

1. **El Backend concentra el 100% de la lógica financiera:** El frontend no debe calcular fechas de corte, vencimientos, cuotas, mantenciones, devoluciones ni divisiones de centavos/pesos; solo consume y renderiza lo que devuelve la API.
2. **Sin Autenticación en el MVP:** No existe login ni cabeceras `Authorization` por ahora. Los participantes de gastos son entidades maestras llamadas `Person` (ej. "Anyi", "Augusto").
3. **Montos como string (Decimal):** En las respuestas JSON (y en los envíos), todos los valores monetarios viajan como strings numéricos (ej. `"100000"` para CLP sin decimales, `"33.34"` para USD con 2 decimales) para evitar pérdida de precisión en JavaScript. **Nunca convertir a `float` para sumar o comparar;** usar una librería decimal o enteros en la unidad mínima.
4. **Cálculo de Cuotas "Al Vuelo" (On-the-Fly):** Cuando el frontend registra una compra (`Expense`) en $N$ cuotas, se guarda un único registro maestro. El backend calcula dinámicamente en qué estado de cuenta cae cada cuota según el `closing_day` y `due_day` de la tarjeta, y absorbe cualquier residuo de redondeo en la cuota #1 (1/N) y en el último participante del split.
5. **Costos de Mantención Mensual y Reparto Dinámico:**
   - Cada tarjeta puede tener un costo de mantención mensual por defecto (`default_monthly_fee`).
   - Se puede fijar o sobreescribir la tarifa mes a mes para períodos específicos (`PUT /api/v1/cards/{card_id}/fees/{period}`).
   - **Regla de Inactividad:** Si en un mes de pago (`YYYY-MM`) una tarjeta no tiene cuotas de compras activas a pagar (`purchases_total == 0`), la comisión de mantención **no se cobra ($0)** y no aparece con costo ni suma al total del mes.
   - **Reparto entre participantes activos:** Si la tarjeta tuvo compras en el mes:
     - Si solo 1 persona participó en compras de esa tarjeta, asume el 100% de la mantención.
     - Si $M$ personas distintas participaron en compras de esa tarjeta, la mantención se divide en partes iguales ($1/M$), absorbiendo el residuo en la última persona ordenada por UUID ascendente.
6. **Devoluciones (`Refund`) con dos destinos:** El backend modela devoluciones totales o parciales de una compra, con o sin vínculo a la compra original:
   - **`CARD`:** nota de crédito/saldo a favor. Reduce la deuda de la tarjeta y, si sobra, se arrastra a los meses siguientes (`credit_balance_carried`).
   - **`EXTERNAL`:** dinero devuelto fuera de la tarjeta (cuenta bancaria/efectivo). **No reduce la deuda de la tarjeta**; si está vinculada a una compra, cubre sus cuotas y reduce el desembolso real (`out_of_pocket`). Si no está vinculada, queda como saldo no aplicado (`unapplied_refund_balance`).
   - El monto se guarda siempre **positivo** y normalizado al quantum de la moneda de la tarjeta. El signo negativo es solo de presentación en el dashboard.
7. **Validación Estricta (`extra="forbid"`):** Todos los payloads POST, PUT y PATCH rechazan con `422 Unprocessable Entity` cualquier propiedad extra que no pertenezca al esquema.

---

## 2. Configuración de Red, CORS y Manejo de Errores

- **Base URL Local:** `http://127.0.0.1:8000`
- **Prefijo API:** `/api/v1` (más `GET /health` en la raíz)
- **Documentación Interactiva:** `http://127.0.0.1:8000/docs` (Swagger UI) y `http://127.0.0.1:8000/redoc` (ReDoc)
- **Contrato OpenAPI:** `http://127.0.0.1:8000/openapi.json` (generado desde `openapi.json` en el repo)
- **Orígenes CORS permitidos por defecto:** `http://localhost:3000`, `http://127.0.0.1:3000`, `http://localhost:5173`, `http://127.0.0.1:5173`
- **Formato estándar de errores HTTP:**
  - `400 Bad Request` / `404 Not Found` / `409 Conflict`:
    ```json
    { "detail": "Mensaje descriptivo del error de dominio" }
    ```
  - `422 Unprocessable Entity` (errores de validación Pydantic V2):
    ```json
    { "detail": [ { "loc": ["body", "campo"], "msg": "...", "type": "..." } ] }
    ```
  - El front debe mostrar `detail` cuando sea string y mapear el arreglo de `422` a mensajes por campo.

---

## 3. Contratos de Endpoints (`/api/v1`)

### 3.1 Tarjetas de Crédito (`/api/v1/cards`)

| Método | Ruta | Query Params | Respuesta | Descripción |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/cards` | `is_active?: bool`, `currency?: "CLP" \| "USD"` | `200 OK` (`CardRead[]`) | Lista tarjetas ordenadas alfabéticamente por `name`. |
| `POST` | `/api/v1/cards` | — | `201 Created` (`CardRead`) | Crea una tarjeta de crédito. |
| `GET` | `/api/v1/cards/{card_id}` | — | `200 OK` (`CardRead`) / `404` | Obtiene una tarjeta por UUID. |
| `PATCH` | `/api/v1/cards/{card_id}` | — | `200 OK` (`CardRead`) / `404` | Actualización parcial de campos enviados. |
| `DELETE` | `/api/v1/cards/{card_id}` | — | `204 No Content` / `404` / `409` | Elimina la tarjeta. Devuelve `409` si tiene compras **o devoluciones** asociadas. Desactivar con `is_active=false` sí está permitido. |

#### Payload `POST /api/v1/cards` (`CardCreate`):
```json
{
  "name": "Visa Santander",
  "last_four_digits": "1234",
  "currency": "CLP",
  "closing_day": 25,
  "due_day": 10,
  "default_monthly_fee": "4500",
  "is_active": true
}
```
*(Nota: `default_monthly_fee` es opcional, por defecto `"0"`. `last_four_digits` es opcional string nullable cumpliendo `^\d{4}$`. `closing_day` y `due_day` son enteros de 1 a 31).*

#### Payload `PATCH /api/v1/cards/{card_id}` (`CardUpdate`):
Todos los campos son opcionales (`name`, `last_four_digits`, `currency`, `closing_day`, `due_day`, `default_monthly_fee`, `is_active`).

#### Response (`CardRead`):
```json
{
  "id": "8f14e45f-ceea-467a-9a18-4b78c2d81e11",
  "name": "Visa Santander",
  "last_four_digits": "1234",
  "currency": "CLP",
  "closing_day": 25,
  "due_day": 10,
  "default_monthly_fee": "4500",
  "is_active": true,
  "created_at": "2026-10-16T15:00:00Z",
  "updated_at": "2026-10-22T15:00:00Z"
}
```

---

### 3.2 Tarifas de Mantención Mensual de Tarjeta (`/api/v1/cards/{card_id}/fees`)

| Método | Ruta | Query Params | Respuesta | Descripción |
| :--- | :--- | :--- | :--- | :--- |
| `PUT` | `/api/v1/cards/{card_id}/fees/{period}` | — | `200 OK` (`CardMonthlyFeeResponse`) / `404` / `422` | Registra o actualiza la sobreescritura de mantención para el mes `YYYY-MM`. |
| `GET` | `/api/v1/cards/{card_id}/fees` | — | `200 OK` (`CardMonthlyFeeResponse[]`) / `404` | Lista las sobreescrituras registradas ordenadas cronológicamente. |
| `GET` | `/api/v1/cards/{card_id}/fees/{period}` | — | `200 OK` (`CardMonthlyFeeResponse`) / `404` / `422` | Consulta la tarifa efectiva del mes indicando si es `OVERRIDE` o `CARD_DEFAULT`. |
| `DELETE` | `/api/v1/cards/{card_id}/fees/{period}` | — | `204 No Content` / `404` | Elimina la sobreescritura de ese mes, restaurando el cobro base por defecto. |

#### Payload `PUT /api/v1/cards/{card_id}/fees/{period}` (`CardMonthlyFeeCreateOrUpdate`):
```json
{
  "fee": "5200"
}
```

#### Response (`CardMonthlyFeeResponse`):
```json
{
  "card_id": "8f14e45f-ceea-467a-9a18-4b78c2d81e11",
  "period": "2026-11",
  "fee": "5200",
  "source": "OVERRIDE"
}
```
*(Nota: `source` puede ser `"OVERRIDE"` o `"CARD_DEFAULT"`).*

---

### 3.3 Personas / Participantes (`/api/v1/persons`)

| Método | Ruta | Query Params | Respuesta | Descripción |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/persons` | `is_active?: bool` | `200 OK` (`PersonRead[]`) | Lista personas ordenadas alfabéticamente por `name`. |
| `POST` | `/api/v1/persons` | — | `201 Created` / `409 Conflict` | Crea una persona. `name` es único (case-insensitive). |
| `GET` | `/api/v1/persons/{person_id}` | — | `200 OK` (`PersonRead`) / `404` | Obtiene una persona por UUID. |
| `PATCH` | `/api/v1/persons/{person_id}` | — | `200 OK` / `404` / `409` | Actualización parcial (`name`, `color_hex`, `is_active`). |
| `DELETE` | `/api/v1/persons/{person_id}` | — | `204 No Content` / `404` / `409` | Elimina la persona (`409` si participa en compras). |

#### Payload `POST /api/v1/persons` (`PersonCreate`):
```json
{
  "name": "Anyi",
  "color_hex": "#FF5733",
  "is_active": true
}
```

---

### 3.4 Compras Maestras y Splits (`/api/v1/expenses`)

| Método | Ruta | Query Params | Respuesta | Descripción |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/expenses` | `card_id?: UUID`, `person_id?: UUID`, `date_from?: YYYY-MM-DD`, `date_to?: YYYY-MM-DD`, `active_in_period?: YYYY-MM` | `200 OK` (`ExpenseRead[]`) | Lista compras ordenadas por fecha descendente. `active_in_period` filtra al vuelo las que tienen cuota activa en ese mes. |
| `POST` | `/api/v1/expenses` | — | `201 Created` / `404` / `422` | Crea la compra y sus splits en una sola transacción. |
| `GET` | `/api/v1/expenses/{expense_id}` | — | `200 OK` (`ExpenseRead`) / `404` | Detalle de la compra maestra y sus splits. |
| `PUT` | `/api/v1/expenses/{expense_id}` | — | `200 OK` (`ExpenseRead`) / `404` / `422` | Actualiza la compra y reemplaza atómicamente sus splits. Devuelve `422` si el nuevo `total_amount` es menor que lo ya devuelto. |
| `DELETE` | `/api/v1/expenses/{expense_id}` | — | `204 No Content` / `404` / `409` | Elimina la compra y sus splits en cascada. Devuelve `409` si tiene devoluciones asociadas. |
| `GET` | `/api/v1/expenses/{expense_id}/schedule` | — | `200 OK` (`ExpenseScheduleResponse`) / `404` | **Tabla de Amortización:** Cronograma mes a mes de las $N$ cuotas con montos por persona y cobertura de devoluciones `EXTERNAL` por cuota. |

#### Reglas de splits al crear/editar (`ExpenseCreate` / `ExpenseUpdate`):
Todos los splits de una compra deben usar el mismo `split_type`:
1. `"EQUAL"`: No se envía `percentage` ni `fixed_amount` (se divide en partes iguales).
2. `"PERCENTAGE"`: Cada split lleva `"percentage": "70.00"` y la suma debe ser exactamente `100.00`.
3. `"FIXED_AMOUNT"`: Cada split lleva `"fixed_amount": "200000"` y la suma debe ser exactamente igual a `total_amount`.

#### Payload `POST /api/v1/expenses`:
```json
{
  "card_id": "8f14e45f-ceea-467a-9a18-4b78c2d81e11",
  "description": "Refrigerador",
  "total_amount": "100000",
  "purchase_date": "2026-10-16",
  "installments_count": 3,
  "first_billing_override": null,
  "notes": "Compra tienda online",
  "splits": [
    { "person_id": "11111111-2222-3333-4444-555555555551", "split_type": "EQUAL" },
    { "person_id": "11111111-2222-3333-4444-555555555552", "split_type": "EQUAL" }
  ]
}
```

#### Response `GET /api/v1/expenses/{expense_id}/schedule` (`ExpenseScheduleResponse`):
```json
{
  "expense_id": "9a8b7c6d-1234-5678-9abc-def012345678",
  "description": "Refrigerador",
  "card_id": "8f14e45f-ceea-467a-9a18-4b78c2d81e11",
  "card_name": "Visa Santander",
  "currency": "CLP",
  "total_amount": "40000",
  "installments_count": 3,
  "schedule": [
    {
      "installment_number": 1,
      "installments_count": 3,
      "installment_label": "1/3",
      "statement_period": "2026-10",
      "payment_period": "2026-11",
      "closing_date": "2026-10-25",
      "due_date": "2026-11-10",
      "installment_amount": "13334",
      "external_refund_applied": "-10000",
      "net_amount": "3334",
      "person_shares": [
        { "person_id": "11111111-2222-3333-4444-555555555551", "person_name": "Anyi", "amount": "13334" }
      ]
    },
    {
      "installment_number": 2,
      "installments_count": 3,
      "installment_label": "2/3",
      "statement_period": "2026-11",
      "payment_period": "2026-12",
      "closing_date": "2026-11-25",
      "due_date": "2026-12-10",
      "installment_amount": "13333",
      "external_refund_applied": "0",
      "net_amount": "13333",
      "person_shares": [
        { "person_id": "11111111-2222-3333-4444-555555555551", "person_name": "Anyi", "amount": "13333" }
      ]
    }
  ]
}
```

Reglas del cronograma con devoluciones:
- `installment_amount` y `person_shares` son **brutos**; no se les resta la devolución.
- `external_refund_applied` es la cobertura `EXTERNAL` de esa cuota (negativa o `0`). Considera **todas** las devoluciones `EXTERNAL` vinculadas a la compra, consumiendo secuencialmente las cuotas restantes.
- `net_amount = installment_amount + external_refund_applied`: es lo que realmente sale de caja para esa cuota.
- Las devoluciones `CARD` **no** se atribuyen a cuotas de una compra (son crédito a nivel tarjeta); para verlas usar `by_card.card_refunds_*` y `refund_items` del dashboard.
- Sin devoluciones, `external_refund_applied` llega en `"0"` y `net_amount == installment_amount`.

---

### 3.5 Devoluciones (`/api/v1/refunds`)

#### Concepto y reglas que el front debe conocer

- Una devolución se identifica por **monto + notas**; no hay trazabilidad por ítem.
- `amount` viaja **siempre positivo** en `RefundResponse`. El signo negativo aparece solo en los campos del dashboard.
- `destination`:
  - `"CARD"`: crédito a nivel tarjeta. Reduce la deuda (`total_due`) y el excedente se arrastra (`credit_balance_carried`).
  - `"EXTERNAL"`: cash fuera de la tarjeta. No reduce `total_due`; reduce `out_of_pocket` si cubre cuotas de la compra vinculada. Sin vínculo, queda como `unapplied_refund_balance`.
- `expense_id` es **opcional**:
  - Con vínculo: la compra debe existir, pertenecer a la misma tarjeta, `refund_date >= expense.purchase_date`, y la suma de devoluciones de esa compra no puede superar `expense.total_amount`. El reparto por persona usa los splits originales.
  - Sin vínculo: devolución de nivel tarjeta. `CARD` se reparte proporcionalmente al `amount_due` bruto del período; `EXTERNAL` no se reparte y queda como saldo no aplicado.
- El monto se normaliza al quantum de la moneda de la tarjeta: `CLP -> entero` (`1000.6 -> 1001`), `USD -> 2 decimales`. El payload acepta como máximo 2 decimales; valores que se anulan al normalizar (ej. `0.4` CLP) responden `422`.
- Si se cambia `card_id` por `PATCH` a una tarjeta de otra moneda, el backend **re-normaliza** el monto al quantum de la nueva moneda.

#### Endpoints

| Método | Ruta | Query Params | Respuesta | Descripción |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/refunds` | `card_id?: UUID`, `expense_id?: UUID`, `destination?: "CARD" \| "EXTERNAL"`, `date_from?: YYYY-MM-DD`, `date_to?: YYYY-MM-DD` | `200 OK` (`RefundResponse[]`) | Lista devoluciones ordenadas por `refund_date DESC, created_at DESC`. Sin filtros devuelve todas. |
| `POST` | `/api/v1/refunds` | — | `201 Created` (`RefundResponse`) / `404` / `422` | Crea una devolución. |
| `GET` | `/api/v1/refunds/{refund_id}` | — | `200 OK` (`RefundResponse`) / `404` | Detalle de una devolución. |
| `PATCH` | `/api/v1/refunds/{refund_id}` | — | `200 OK` (`RefundResponse`) / `404` / `422` | Actualización parcial; exige al menos un campo y revalida todas las reglas. |
| `DELETE` | `/api/v1/refunds/{refund_id}` | — | `204 No Content` / `404` | Eliminación física. Los saldos derivados se recalculan en la siguiente consulta. |

#### Payload `POST /api/v1/refunds` (`RefundCreate`) — vinculada a una compra:
```json
{
  "card_id": "8f14e45f-ceea-467a-9a18-4b78c2d81e11",
  "expense_id": "9a8b7c6d-1234-5678-9abc-def012345678",
  "amount": "10000",
  "refund_date": "2026-11-05",
  "destination": "EXTERNAL",
  "notes": "Producto no llegó"
}
```

#### Payload `POST /api/v1/refunds` — devolución de nivel tarjeta (sin compra):
```json
{
  "card_id": "8f14e45f-ceea-467a-9a18-4b78c2d81e11",
  "amount": "5000",
  "refund_date": "2026-11-01",
  "destination": "CARD",
  "notes": "Bonificación del emisor"
}
```

#### Payload `PATCH /api/v1/refunds/{refund_id}` (`RefundUpdate`):
Todos los campos son opcionales (`card_id`, `expense_id`, `amount`, `refund_date`, `destination`, `notes`), pero debe enviarse **al menos uno**. `expense_id: null` desvincula la devolución. `notes: null` limpia las notas.
```json
{
  "amount": "7500",
  "notes": "Devolución parcial"
}
```

#### Response (`RefundResponse`):
```json
{
  "id": "44444444-4444-4444-4444-444444444444",
  "card_id": "8f14e45f-ceea-467a-9a18-4b78c2d81e11",
  "expense_id": "9a8b7c6d-1234-5678-9abc-def012345678",
  "amount": "10000",
  "refund_date": "2026-11-05",
  "destination": "EXTERNAL",
  "notes": "Producto no llegó",
  "created_at": "2026-11-05T10:00:00Z",
  "updated_at": "2026-11-05T10:00:00Z"
}
```

> **Importante:** `amount` es positivo en `RefundResponse`. No lo inviertas al guardarlo en el estado del front; la negatividad es exclusiva de los DTOs del dashboard (`refund_items[].amount`, `card_refunds_*`, shares). Si el backend devuelve `"1001.00"` en un GET, es el mismo valor que `"1001"`; parsea como decimal, no compares strings.

#### Errores esperados

| Situación | HTTP |
| :--- | :--- |
| `card_id` o `expense_id` inexistente | `404 Not Found` |
| `expense_id` pertenece a otra tarjeta | `422 Unprocessable Entity` |
| `refund_date < expense.purchase_date` | `422 Unprocessable Entity` |
| Suma de devoluciones de la compra + nueva > `expense.total_amount` | `422 Unprocessable Entity` |
| `amount <= 0`, más de 2 decimales, `notes > 2000`, campo extra, UUID inválido | `422 Unprocessable Entity` |
| `PATCH` sin campos | `422 Unprocessable Entity` |
| Devolución inexistente | `404 Not Found` |

---

### 3.6 Dashboard y Proyecciones (`/api/v1/dashboard`)

| Método | Ruta | Query Params | Respuesta | Descripción |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/dashboard/summary` | `period?: YYYY-MM` | `200 OK` (`DashboardSummaryResponse`) / `400` / `422` | Resumen completo del mes de pago. Si se omite `period`, calcula por defecto el próximo mes calendario. |
| `GET` | `/api/v1/dashboard/projection` | `start_period?: YYYY-MM`, `months?: int (1..24, default 6)` | `200 OK` (`DashboardProjectionResponse`) / `400` / `422` | Proyección mensual de desendeudamiento para los próximos `months` meses consecutivos. |

#### Reglas de signos y semántica (crítico para la UI)

- **Montos brutos (siempre positivos):** `purchases_total`, `maintenance_fee`, `purchases_amount`, `fee_share`, `amount_due`, `installment_amount`, `person_shares[].amount`.
- **Montos de devolución negativos o cero:** `card_refunds_generated`, `card_refunds_applied`, `external_refunds_applied`, `card_refund_share`, `external_refund_share`, `refund_items[].amount`, `active_installments[].external_refund_applied`.
- **Magnitudes positivas:** `credit_balance_carried`, `unapplied_refund_balance`.
- **Netos:** `net_card_due` puede ser negativo (saldo a favor de la persona); `net_out_of_pocket` es el desembolso real.
- **`total_due` vs `out_of_pocket`:**
  - `total_due` = deuda de la tarjeta = `purchases_total + maintenance_fee + card_refunds_applied`.
  - `out_of_pocket` = caja real = `total_due + external_refunds_applied`.
  - Mostrar ambos KPI por separado: una devolución `EXTERNAL` baja `out_of_pocket` pero **no** `total_due`.
- **`amount_due` se mantiene bruto.** No le restes devoluciones: usa `net_card_due` y `net_out_of_pocket`.
- En casos extremos de sobre-cobertura combinada `CARD` + `EXTERNAL`, `out_of_pocket`/`net_out_of_pocket` pueden quedar negativos (excedente de caja). La UI debe mostrarlo como saldo a favor, no truncarlo a cero.

#### Response `GET /api/v1/dashboard/summary?period=2026-11` (`DashboardSummaryResponse`):
```json
{
  "period": "2026-11",
  "totals_by_currency": {
    "CLP": "54500",
    "USD": "30.00"
  },
  "out_of_pocket_by_currency": {
    "CLP": "44500",
    "USD": "30.00"
  },
  "by_card": [
    {
      "card_id": "8f14e45f-ceea-467a-9a18-4b78c2d81e11",
      "card_name": "Visa Santander",
      "currency": "CLP",
      "closing_date": "2026-10-25",
      "due_date": "2026-11-10",
      "purchases_total": "50000",
      "maintenance_fee": "4500",
      "card_refunds_generated": "0",
      "card_refunds_applied": "-10000",
      "credit_balance_carried": "0",
      "external_refunds_applied": "0",
      "unapplied_refund_balance": "0",
      "total_due": "44500",
      "out_of_pocket": "44500",
      "by_person": [
        {
          "person_id": "11111111-2222-3333-4444-555555555551",
          "person_name": "Anyi",
          "purchases_amount": "25000",
          "fee_share": "2250",
          "amount_due": "27250",
          "card_refund_share": "-5000",
          "external_refund_share": "0",
          "net_card_due": "22250",
          "net_out_of_pocket": "22250"
        },
        {
          "person_id": "11111111-2222-3333-4444-555555555552",
          "person_name": "Augusto",
          "purchases_amount": "25000",
          "fee_share": "2250",
          "amount_due": "27250",
          "card_refund_share": "-5000",
          "external_refund_share": "0",
          "net_card_due": "22250",
          "net_out_of_pocket": "22250"
        }
      ]
    }
  ],
  "by_person": [
    {
      "person_id": "11111111-2222-3333-4444-555555555551",
      "person_name": "Anyi",
      "totals_by_currency": { "CLP": "22250", "USD": "21.00" },
      "out_of_pocket_by_currency": { "CLP": "22250", "USD": "21.00" },
      "refunds_by_currency": { "CLP": "-5000", "USD": "0.00" }
    },
    {
      "person_id": "11111111-2222-3333-4444-555555555552",
      "person_name": "Augusto",
      "totals_by_currency": { "CLP": "22250", "USD": "9.00" },
      "out_of_pocket_by_currency": { "CLP": "22250", "USD": "9.00" },
      "refunds_by_currency": { "CLP": "-5000", "USD": "0.00" }
    }
  ],
  "active_installments": [
    {
      "expense_id": "9a8b7c6d-1234-5678-9abc-def012345678",
      "description": "Refrigerador",
      "card_id": "8f14e45f-ceea-467a-9a18-4b78c2d81e11",
      "card_name": "Visa Santander",
      "currency": "CLP",
      "purchase_date": "2026-10-15",
      "installment_number": 1,
      "installments_count": 2,
      "installment_label": "1/2",
      "installment_amount": "50000",
      "external_refund_applied": "0",
      "net_amount": "50000",
      "person_shares": [
        { "person_id": "11111111-2222-3333-4444-555555555551", "person_name": "Anyi", "amount": "25000" },
        { "person_id": "11111111-2222-3333-4444-555555555552", "person_name": "Augusto", "amount": "25000" }
      ]
    }
  ],
  "refund_items": [
    {
      "refund_id": "44444444-4444-4444-4444-444444444444",
      "card_id": "8f14e45f-ceea-467a-9a18-4b78c2d81e11",
      "card_name": "Visa Santander",
      "expense_id": "9a8b7c6d-1234-5678-9abc-def012345678",
      "description": "Refrigerador",
      "amount": "-10000",
      "destination": "CARD",
      "refund_date": "2026-10-20",
      "notes": "Devolución parcial"
    }
  ]
}
```

#### Semántica de los campos nuevos

| Campo | Signo | Significado |
| :--- | :--- | :--- |
| `card_refunds_generated` | ≤ 0 | Créditos `CARD` cuyo período efectivo es el mes. Incluye el excedente que no se aplicó. |
| `card_refunds_applied` | ≤ 0 | Crédito `CARD` efectivamente aplicado al `gross_due` del mes. |
| `credit_balance_carried` | ≥ 0 | Saldo a favor de tarjeta que pasa al mes siguiente. |
| `external_refunds_applied` | ≤ 0 | Cobertura `EXTERNAL` aplicada a cuotas del mes. No baja `total_due`. |
| `unapplied_refund_balance` | ≥ 0 | Cash `EXTERNAL` todavía no aplicado al cierre del mes. |
| `out_of_pocket` | normalmente ≥ 0 | `total_due + external_refunds_applied`. |
| `card_refund_share` | ≤ 0 | Parte del crédito `CARD` aplicada a la persona. |
| `external_refund_share` | ≤ 0 | Parte de la cobertura `EXTERNAL` aplicada a la persona. |
| `net_card_due` | puede ser < 0 | `amount_due + card_refund_share`. |
| `net_out_of_pocket` | normalmente ≥ 0 | `net_card_due + external_refund_share`. |
| `external_refund_applied` (cuota) | ≤ 0 | Cobertura externa aplicada a esa cuota. |
| `net_amount` (cuota) | ≥ 0 | `installment_amount + external_refund_applied`. |
| `refund_items[].amount` | < 0 | Devolución completa del período, para sumar directo en la UI. |

- `refund_items` de una devolución `CARD` aparece en su **período efectivo de pago** (según corte/vencimiento), no en el mes de `refund_date`.
- `refund_items` de una devolución `EXTERNAL` aparece en el **mes calendario de `refund_date`**.
- La mantención (`maintenance_fee`) se calcula sobre compras brutas y **no** se reduce por devoluciones; un crédito `CARD` sí puede dejar `total_due = 0`.

#### Invariantes de cuadratura (para validar la integración)

Para cada moneda (`CLP`, `USD`) y cada período:

```text
totals_by_currency[c]              == sum(by_card.total_due)              == sum(by_person.totals_by_currency[c])
out_of_pocket_by_currency[c]       == sum(by_card.out_of_pocket)         == sum(by_person.out_of_pocket_by_currency[c])
sum(by_card.by_person.card_refund_share)     == by_card.card_refunds_applied
sum(by_card.by_person.external_refund_share) == by_card.external_refunds_applied
```

La proyección (`periods[]`) mantiene la misma estructura y arrastra:
- `credit_balance_carried` entre meses.
- El remanente de cada devolución `EXTERNAL` (`unapplied_refund_balance`).
- El saldo inicial del primer período incluye devoluciones y cargos **anteriores** a `start_period`.

> **Invariante de compatibilidad:** si no existe ninguna devolución, todos los campos previos conservan exactamente su valor y semántica, y los campos nuevos aparecen en `0` o `[]`.

---

## 4. Vistas Sugeridas para el Frontend

1. **Vista Principal — Dashboard Mensual y Proyección:**
   - **Selector de período:** `YYYY-MM` (por defecto `GET /api/v1/dashboard/summary` sin parámetros muestra el mes entrante).
   - **KPIs superiores:** mostrar `totals_by_currency` (deuda de tarjeta) y `out_of_pocket_by_currency` (caja real) por moneda. No sumar `refund_items` aparte: ya están incluidos en los netos.
   - **Tarjetas de crédito (`by_card`):**
     - Fechas de corte (`closing_date`) y vencimiento (`due_date`).
     - `purchases_total` bruto, `maintenance_fee`, `card_refunds_applied` (negativo), `credit_balance_carried`, `external_refunds_applied` (negativo), `unapplied_refund_balance`, `total_due` y `out_of_pocket`.
     - Desglose por persona: `amount_due` bruto, shares de devolución (negativos) y `net_card_due`/`net_out_of_pocket`.
   - **Resumen por Persona (`by_person`):**
     - `totals_by_currency` = deuda neta de tarjeta.
     - `out_of_pocket_by_currency` = caja real.
     - `refunds_by_currency` = devoluciones (negativas) para mostrar como línea informativa.
   - **Cuotas activas del mes (`active_installments`):**
     - Badge `k/N`, cuota bruta (`installment_amount`), cobertura externa (`external_refund_applied`, negativa) y `net_amount`.
     - `person_shares` sigue siendo bruto.
   - **Devoluciones del período (`refund_items`):**
     - Renderizar como líneas negativas/rojas, con badge `CARD` o `EXTERNAL`, fecha y descripción.
     - Si `expense_id` no es null, enlazar a la compra; si es null, mostrar como devolución de tarjeta.
   - **Gráfico de desendeudamiento a futuro:**
     - Consumir `GET /api/v1/dashboard/projection?months=6` (o 12) para graficar barras apiladas con la evolución de `total_due` y, si se desea, una línea separada de `out_of_pocket`.

2. **Vista de Compras (Expenses):**
   - Formulario de nueva compra cargando tarjetas (`GET /api/v1/cards?is_active=true`) y personas (`GET /api/v1/persons?is_active=true`), con selector de modo de división (Partes Iguales, Porcentaje % o Monto Fijo $).
   - Al hacer clic en una compra, abrir un Drawer/Modal que consuma `GET /api/v1/expenses/{id}/schedule` para mostrar la tabla de amortización cuota a cuota.
   - Acción **"Registrar devolución"** dentro del detalle de la compra:
     - Precargar `card_id` y `expense_id`.
     - `refund_date` mínima = `purchase_date` de la compra.
     - Mostrar el monto ya devuelto (sumar `GET /api/v1/refunds?expense_id={id}`) y el restante (`total_amount - devuelto`).
     - Selector de destino `CARD`/`EXTERNAL` con texto explicativo:
       - `CARD`: "Reduce la deuda de la tarjeta; si sobra, queda como saldo a favor."
       - `EXTERNAL`: "El dinero llega a tu cuenta; no reduce la deuda de la tarjeta, pero cubre las cuotas de esta compra."
     - Al guardar, refrescar el detalle de la compra y el dashboard.

3. **Vista de Devoluciones (`/refunds`):**
   - Listado con filtros por tarjeta, compra, destino y rango de fechas.
   - Cada fila: fecha, tarjeta, compra (o "Devolución de tarjeta"), monto positivo, destino y notas.
   - Acciones: editar (`PATCH`) y eliminar (`DELETE`). Tras mutar, refrescar dashboard y proyección.

4. **Vista de Configuración de Tarjetas y Personas:**
   - **Tarjetas:** Gestión de nombre, últimos 4 dígitos, moneda, días de corte/vencimiento y mantención base (`default_monthly_fee`).
   - **Mantenciones mensuales:** Opción para ver y sobreescribir la tarifa de un mes puntual mediante `PUT /api/v1/cards/{card_id}/fees/{period}` o eliminar la sobreescritura (`DELETE`).
   - **Personas:** Creación y edición de nombres y colores (`color_hex`).

---

## 5. Checklist de Integración para el Frontend

1. **Tipos:** generar los tipos desde `openapi.json` o copiar los esquemas `RefundCreate`, `RefundUpdate`, `RefundResponse`, `RefundItem`, `CardMonthlySummary`, `CardPersonBreakdown`, `PersonMonthlySummary`, `ActiveInstallmentItem` y `DashboardSummaryResponse`.
2. **Montos:** parsear strings a decimal (o a enteros en la unidad mínima). Prohibido `parseFloat` para sumas o comparaciones financieras.
3. **Signos:** no invertir `RefundResponse.amount`; sí renderizar negativos los campos de dashboard que ya vienen negativos. No volver a restar devoluciones de `amount_due` (usar `net_card_due`) ni de `installment_amount` en el cronograma (usar `net_amount`).
4. **Dos KPIs:** `total_due` (deuda de tarjeta) y `out_of_pocket` (caja real) no son intercambiables.
5. **Formulario de devolución:** tarjeta obligatoria, compra opcional, monto > 0 con máximo 2 decimales, fecha >= fecha de compra cuando hay vínculo, destino obligatorio, notas <= 2000.
6. **Errores:** `404` = recurso inexistente; `422` = regla de negocio o payload inválido (mapear `detail` si es arreglo); `409` = no se puede borrar compra/tarjeta con devoluciones.
7. **Refresco:** después de crear/editar/eliminar una devolución, volver a pedir `dashboard/summary` y `dashboard/projection`; los saldos son derivados y no se persisten.
8. **Compatibilidad:** si no hay devoluciones, los campos nuevos llegan en `0`/`[]`; la UI puede ocultar las secciones de devoluciones sin romper nada.
