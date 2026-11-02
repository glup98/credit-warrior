# Especificación 010 — Devoluciones: Registro, Ciclo de Vida e Integración Financiera (`010-refunds`)

- **Estado:** aprobado
- **Versión:** 1.0.0
- **Fecha:** 2026-10-30
- **Contrato de referencia:** Spec 006 de `api-credit-warrior` (rama `feat/006-refunds`, commit `0bb6d25`). El cronograma de compras expone cobertura externa por cuota desde ese commit.

---

## 1. Propósito y Contexto Funcional (QUÉ y POR QUÉ)

### 1.1 Qué se construye

Esta especificación define la experiencia funcional completa de **registro, administración y transparencia de devoluciones** en **Credit Warrior Web**, integrando la entidad `Refund` del backend en las compras, en el panel financiero y en la proyección de desendeudamiento.

El alcance funcional abarca:

1. **Registro de devoluciones desde una compra**:
   - Acción *"Registrar devolución"* dentro del detalle de la compra, con tarjeta y compra precargadas.
   - Monto, fecha en que volvió el dinero, destino (`CARD` o `EXTERNAL`) y notas opcionales.
   - Indicación informativa del monto ya devuelto y del restante disponible para esa compra.

2. **Registro de devoluciones de nivel tarjeta**:
   - Formulario accesible fuera del contexto de una compra, donde la compra es opcional.
   - Selección de tarjeta obligatoria y, si se elige una compra, solo se ofrecen compras de esa tarjeta anteriores o iguales a la fecha de la devolución.

3. **Ciclo de vida completo**:
   - Listado con filtros por tarjeta, compra, destino y rango de fechas.
   - Edición parcial revalidada por el servidor (incluye desvincular la compra y limpiar notas).
   - Eliminación con confirmación explícita y refresco derivado de saldos.

4. **Integración en el Dashboard como dos libros separados**:
   - **Deuda de tarjeta** (`total_due`) y **caja real** (`out_of_pocket`) por moneda, sin tratarlos como intercambiables.
   - Desglose por tarjeta con créditos `CARD` aplicados, saldo arrastrado, cobertura `EXTERNAL` aplicada y efectivo devuelto sin aplicar.
   - Cuotas activas del período con cobertura externa y monto neto.
   - Sección de devoluciones vigentes en el período como líneas negativas informativas.

5. **Integración en el cronograma de la compra**:
   - Cobertura `EXTERNAL` aplicada por cuota y monto neto de cada cuota, con el reparto por persona siempre bruto.
   - Explicación visible de por qué los créditos `CARD` no alteran el cronograma de la compra.

6. **Integridad referencial**:
   - Mensajes claros cuando una tarjeta o una compra no pueden eliminarse porque tienen devoluciones asociadas, con camino de salida hacia el listado o el archivado.

### 1.2 Por qué es necesario

En la operativa real de compras compartidas con tarjeta de crédito, una devolución tiene **dos destinos posibles con efectos contables distintos** y hoy no existe forma de registrarla sin distorsionar el panel:

- **Nota de crédito en la tarjeta (`CARD`)**: reduce la deuda del período o de meses posteriores, y el excedente queda como saldo a favor arrastrado.
- **Reembolso a una cuenta o efectivo (`EXTERNAL`)**: el dinero llega fuera de la tarjeta, la deuda **no** baja, pero ese dinero cubre las cuotas de la compra y reduce lo que realmente sale del bolsillo.

El caso típico es una compra en cuotas en una tienda online que luego se devuelve: el usuario elige reembolso a su cuenta bancaria para recibir el dinero rápido, y usa ese dinero para seguir pagando las cuotas en la tarjeta. Si el frontend solo mostrara la deuda bruta, ese dinero desaparecería de la vista y el usuario no sabría cuánto de su caja real ya está cubierto. Si, en cambio, restara las devoluciones de los montos brutos, duplicaría el descuento y rompería la cuadratura del panel.

Mostrar ambos libros por separado, y una tercera magnitud (efectivo devuelto todavía no aplicado), es lo que permite responder con honestidad tres preguntas distintas: cuánto debo a la tarjeta, cuánto sale realmente de mi bolsillo y cuánto dinero devuelto todavía no está imputado.

---

## 2. Reglas Innegociables del Dominio

1. **`RefundResponse.amount` es siempre positivo**:
   - El monto se guarda y se transmite positivo y normalizado al quantum de la moneda de la tarjeta (`CLP` entero, `USD` dos decimales).
   - El signo negativo es **exclusivo de presentación** en los campos del dashboard (`card_refunds_generated`, `card_refunds_applied`, `external_refunds_applied`, `card_refund_share`, `external_refund_share`, `refund_items[].amount`, `active_installments[].external_refund_applied` y `schedule[].external_refund_applied`).
   - La interfaz **nunca** invierte el monto al guardarlo ni lo compara como texto contra `"0"`.

2. **Dos libros que no se mezclan**:
   - `total_due` = deuda de la tarjeta = `purchases_total + maintenance_fee + card_refunds_applied`.
   - `out_of_pocket` = caja real = `total_due + external_refunds_applied`.
   - Una devolución `EXTERNAL` baja `out_of_pocket` y **no** baja `total_due`. Una devolución `CARD` reduce `total_due` y, si corresponde, también `out_of_pocket`.
   - La mantención se calcula sobre compras brutas y nunca se reduce por devoluciones.

3. **`expense_id` no es decorativo**:
   - Con vínculo, la devolución se atribuye con los **splits originales** de la compra.
   - `CARD` sin vínculo se reparte **proporcionalmente al `amount_due` bruto** del período.
   - `EXTERNAL` sin vínculo **no se reparte**: queda como `unapplied_refund_balance`.

4. **La cobertura es derivada, no se aplica a mano**:
   - Una devolución `EXTERNAL` vinculada cubre las cuotas de esa compra con vencimiento **desde `refund_date` en adelante**, en orden cronológico.
   - No existe (ni debe existir) una acción de "aplicar efectivo a una cuota". El vínculo y la fecha hacen el trabajo; la interfaz solo explica la consecuencia.
   - Una devolución creada después del vencimiento de una cuota no la cubre retroactivamente.

5. **`refund_items` muestra la devolución completa, no la parte aplicada**:
   - Una devolución `CARD` de `$100.000` que en el período aplica `$40.000` aparece como `-100000` en `refund_items`, mientras `card_refunds_applied` indica `-40000`.
   - Por eso `refund_items` se renderiza como **líneas informativas de eventos**, nunca como KPI ni como suma del período.

6. **Montos y porcentajes estrictamente `string`**:
   - Todo monto viaja como cadena numérica y se formatea solo en el renderizado.
   - Prohibido `parseFloat` para sumar, comparar o decidir signos.

7. **Aritmética permitida en el cliente (lista cerrada)**:
   - Validación del formulario de gasto (porcentajes y montos fijos).
   - Agregado informativo del formulario de devoluciones: suma de `amount` ya devueltos de una compra y restante (`total_amount - devuelto`), en unidades enteras con `toCents()`.
   - Ese restante es de apoyo visual: no bloquea el envío ni decide validez; el backend rechaza con `422` y su respuesta es la que manda.
   - Cualquier otro cálculo (coberturas, netos, saldos arrastrados, prorrateos) se renderiza tal como lo entrega la API.

8. **Esquemas estrictos y payload mínimo**:
   - Todo esquema de entrada es `.strict()` para cumplir `extra="forbid"`.
   - En edición se envía **solo lo modificado**: `PATCH` exige al menos un campo y revalida todas las reglas.
   - `expense_id: null` desvincula; `notes: null` limpia las notas.

9. **Invalidación en cascada**:
   - Toda mutación de devolución invalida el listado de devoluciones, las compras (incluido el cronograma) y el dashboard (resumen y proyección).
   - El cronograma es sensible a devoluciones desde el commit `0bb6d25`; no invalidarlo deja cuotas con cobertura desactualizada.

10. **Compatibilidad sin devoluciones**:
    - Sin devoluciones, los campos nuevos llegan en `"0"` o `[]` y la interfaz debe verse exactamente igual que antes de esta especificación.

11. **Sin autenticación en el MVP** y sin diálogos nativos del navegador.

---

## 3. Requisitos Funcionales (Formato EARS) y Criterios de Aceptación

### RF-01: Registrar devolución vinculada desde el detalle de compra

- **CUANDO** el usuario abra el detalle de una compra, **EL SISTEMA DEBERÁ** ofrecer la acción *"Registrar devolución"*.
- **CUANDO** el usuario inicie el registro desde una compra, **EL SISTEMA DEBERÁ** precargar y bloquear visualmente la tarjeta y la compra de origen.
- **MIENTRAS** el formulario esté abierto, **EL SISTEMA DEBERÁ** solicitar, en este orden: destino, monto, fecha y notas opcionales.
- **CUANDO** el usuario elija el destino, **EL SISTEMA DEBERÁ** mostrar la consecuencia de cada opción:
  - `CARD`: *"Saldo a favor en la tarjeta. Reduce la deuda; si sobra, se arrastra al mes siguiente."*
  - `EXTERNAL`: *"Llega a tu cuenta o efectivo. No reduce la deuda de la tarjeta; cubre las cuotas que vencen desde la fecha de la devolución."*
- **CUANDO** el usuario confirme, **EL SISTEMA DEBERÁ** crear la devolución y refrescar la compra, su cronograma y el dashboard.

**Criterios de Aceptación:**
- [ ] La acción aparece en el detalle de la compra, en escritorio y en móvil.
- [ ] Tarjeta y compra no son editables cuando el formulario se abre desde una compra.
- [ ] El destino no tiene valor preseleccionado silencioso: el usuario debe elegirlo.
- [ ] Tras guardar, el cronograma de la compra refleja la cobertura si el destino es `EXTERNAL`.
- [ ] Tras guardar, el dashboard refleja los netos actualizados sin recargar la página.

### RF-02: Registrar devolución de nivel tarjeta (sin compra)

- **CUANDO** el usuario abra la vista de devoluciones y elija *"Nueva devolución"*, **EL SISTEMA DEBERÁ** presentar el formulario sin compra precargada.
- **MIENTRAS** el usuario no elija compra, **EL SISTEMA DEBERÁ** tratar la devolución como de nivel tarjeta.
- **CUANDO** el usuario seleccione una tarjeta, **EL SISTEMA DEBERÁ** ofrecer únicamente compras de esa tarjeta con `purchase_date` menor o igual a la fecha de la devolución.
- **CUANDO** el usuario cambie la tarjeta seleccionada, **EL SISTEMA DEBERÁ** limpiar la compra elegida.

**Criterios de Aceptación:**
- [ ] La tarjeta es obligatoria; la compra es opcional.
- [ ] El selector de compras no muestra compras de otras tarjetas.
- [ ] Al cambiar de tarjeta, una compra seleccionada previamente se descarta y se informa en el formulario.
- [ ] Sin compra, la devolución se guarda y el dashboard la refleja en `unapplied_refund_balance` (`EXTERNAL`) o en el crédito de la tarjeta (`CARD`).

### RF-03: Editar una devolución

- **CUANDO** el usuario elija editar una devolución, **EL SISTEMA DEBERÁ** cargar sus valores actuales y permitir modificar tarjeta, compra, monto, fecha, destino y notas.
- **CUANDO** el usuario cambie la tarjeta por una de distinta moneda, **EL SISTEMA DEBERÁ** advertir que el monto se re-normaliza y mostrar el valor devuelto por el servidor tras guardar.
- **CUANDO** el usuario desvincule la compra, **EL SISTEMA DEBERÁ** enviar `expense_id: null`.
- **CUANDO** el usuario borre las notas, **EL SISTEMA DEBERÁ** enviar `notes: null`.

**Criterios de Aceptación:**
- [ ] El formulario envía solo los campos modificados.
- [ ] Desvincular la compra queda reflejado tras el guardado.
- [ ] Un cambio de tarjeta entre monedas muestra el monto re-normalizado por el servidor.
- [ ] Los errores `422` se muestran junto al campo correspondiente.

### RF-04: Eliminar una devolución

- **CUANDO** el usuario elija eliminar una devolución, **EL SISTEMA DEBERÁ** pedir confirmación en un diálogo de la aplicación, indicando tarjeta, monto y destino.
- **CUANDO** la eliminación se confirme, **EL SISTEMA DEBERÁ** eliminarla y refrescar la compra, su cronograma y el dashboard.

**Criterios de Aceptación:**
- [ ] No se usan `alert()`, `confirm()` ni `prompt()`.
- [ ] La confirmación identifica la devolución concreta.
- [ ] Tras eliminar, la cobertura de las cuotas y los netos del dashboard vuelven a su estado derivado correcto.

### RF-05: Listado de devoluciones con filtros

- **CUANDO** el usuario abra la vista de devoluciones, **EL SISTEMA DEBERÁ** listar las devoluciones ordenadas por fecha descendente y, en empate, por creación descendente.
- **MIENTRAS** el usuario aplique filtros, **EL SISTEMA DEBERÁ** permitir filtrar por tarjeta, compra, destino y rango de fechas.
- **CUANDO** exista una devolución, **EL SISTEMA DEBERÁ** mostrar fecha, tarjeta, compra (o *"Devolución de tarjeta"*), monto positivo, destino y notas.

**Criterios de Aceptación:**
- [ ] El monto se muestra positivo en el listado, con insignia `CARD` o `EXTERNAL`.
- [ ] Los filtros se combinan entre sí.
- [ ] Una devolución sin compra se rotula como devolución de tarjeta.
- [ ] La vista es accesible desde el dashboard y desde compras, sin ocupar un ítem de la navegación inferior.

### RF-06: Dashboard — KPIs separados de deuda y caja

- **CUANDO** el dashboard cargue un período, **EL SISTEMA DEBERÁ** mostrar por moneda dos KPI distintos: *"Deuda de tarjeta"* (`total_due` agregado) y *"Caja real"* (`out_of_pocket` agregado).
- **MIENTRAS** ambos valores coincidan, **EL SISTEMA DEBERÁ** indicar que no hay devoluciones externas aplicadas en el período.

**Criterios de Aceptación:**
- [ ] Nunca se presenta un único total cuando ambos libros difieren.
- [ ] Una devolución `EXTERNAL` reduce *"Caja real"* sin alterar *"Deuda de tarjeta"*.
- [ ] Un `out_of_pocket` negativo se muestra como saldo a favor, sin truncarlo a cero.

### RF-07: Dashboard — desglose por tarjeta con devoluciones

- **CUANDO** una tarjeta tenga movimientos de devolución en el período, **EL SISTEMA DEBERÁ** mostrar su desglose: compras brutas, mantención, crédito `CARD` aplicado, saldo arrastrado, cobertura `EXTERNAL` aplicada, efectivo sin aplicar, deuda total y caja real.
- **MIENTRAS** una tarjeta no registre devoluciones, **EL SISTEMA DEBERÁ** mantener su presentación actual sin líneas vacías.

**Criterios de Aceptación:**
- [ ] Las líneas de devolución se rotulan como negativas cuando corresponda.
- [ ] `credit_balance_carried` y `unapplied_refund_balance` se muestran como magnitudes positivas.
- [ ] `maintenance_fee` no aparece reducida por devoluciones.
- [ ] El desglose por persona muestra `amount_due` bruto, shares negativas y `net_card_due`/`net_out_of_pocket`.

### RF-08: Dashboard — cuotas activas con cobertura externa

- **CUANDO** una cuota activa tenga `external_refund_applied` distinto de cero, **EL SISTEMA DEBERÁ** mostrar la cuota bruta, la cobertura negativa y el `net_amount`.
- **MIENTRAS** una cuota no tenga cobertura, **EL SISTEMA DEBERÁ** mostrarla como hoy.

**Criterios de Aceptación:**
- [ ] `net_amount` es la cifra principal cuando existe cobertura.
- [ ] `person_shares` se identifica como reparto bruto y no se presenta como neto.
- [ ] Una cuota totalmente cubierta se distingue visualmente.

### RF-09: Dashboard — devoluciones vigentes en el período

- **CUANDO** existan devoluciones vigentes en el período, **EL SISTEMA DEBERÁ** listarlas como líneas negativas con tarjeta, compra o *"Devolución de tarjeta"*, fecha, destino y notas.
- **MIENTRAS** el período no tenga devoluciones, **EL SISTEMA DEBERÁ** ocultar la sección completa.

**Criterios de Aceptación:**
- [ ] La sección no se suma a los KPI: es informativa.
- [ ] Cada línea enlaza a la compra cuando existe vínculo.
- [ ] La sección se actualiza tras cualquier mutación de devolución.

### RF-10: Cronograma de compra con cobertura externa por cuota

- **CUANDO** el usuario abra el cronograma de una compra con devoluciones `EXTERNAL` vinculadas, **EL SISTEMA DEBERÁ** mostrar por cuota el monto bruto, la cobertura aplicada (negativa o `0`) y el monto neto.
- **MIENTRAS** la compra no tenga devoluciones `EXTERNAL`, **EL SISTEMA DEBERÁ** mantener el cronograma actual sin columna adicional.
- **CUANDO** la compra tenga únicamente devoluciones `CARD`, **EL SISTEMA DEBERÁ** explicar que el crédito es de nivel tarjeta y se refleja en el dashboard, no en el cronograma.

**Criterios de Aceptación:**
- [ ] El cronograma usa `net_amount` como cifra neta y `installment_amount` como bruta.
- [ ] Una cuota con `net_amount = "0"` se muestra como totalmente cubierta, no como dato faltante.
- [ ] El reparto por persona se rotula como bruto.
- [ ] La explicación de `CARD` aparece cuando la compra tiene devoluciones `CARD` y ninguna `EXTERNAL`.

### RF-11: Resumen por persona con netos

- **CUANDO** el dashboard muestre el resumen por persona, **EL SISTEMA DEBERÁ** presentar `totals_by_currency` como deuda neta de tarjeta, `out_of_pocket_by_currency` como caja real y `refunds_by_currency` como línea informativa negativa.
- **MIENTRAS** una persona tenga `net_card_due` negativo, **EL SISTEMA DEBERÁ** mostrarlo como saldo a favor.

**Criterios de Aceptación:**
- [ ] No se suma `refunds_by_currency` a los totales.
- [ ] Los valores negativos se distinguen por color y etiqueta, no se ocultan.
- [ ] Los totales por moneda nunca se suman entre sí.

### RF-12: Integridad referencial en tarjetas y compras

- **CUANDO** el usuario intente eliminar una compra con devoluciones, **EL SISTEMA DEBERÁ** explicar que existen devoluciones asociadas y ofrecer acceso a ellas.
- **CUANDO** el usuario intente eliminar una tarjeta con devoluciones, **EL SISTEMA DEBERÁ** explicar la restricción y mantener disponible el archivado.
- **CUANDO** el usuario intente reducir el monto de una compra por debajo de lo ya devuelto, **EL SISTEMA DEBERÁ** mostrar el rechazo del servidor junto al campo de monto.

**Criterios de Aceptación:**
- [ ] Un `409` nunca se muestra como error genérico.
- [ ] El diálogo de archivado de tarjeta menciona las devoluciones como causa posible.
- [ ] El `422` por monto menor a lo devuelto es comprensible para el usuario.

### RF-13: Restante informativo en el formulario

- **CUANDO** el formulario se abra vinculado a una compra, **EL SISTEMA DEBERÁ** mostrar el monto ya devuelto y el restante disponible, calculados con `toCents()`.
- **MIENTRAS** el restante sea cero, **EL SISTEMA DEBERÁ** indicar que la compra está totalmente devuelta y deshabilitar la acción de registrar.

**Criterios de Aceptación:**
- [ ] El restante es informativo y no impide enviar un monto mayor si el servidor lo aceptara.
- [ ] Si el servidor rechaza por exceso, su mensaje prevalece y el formulario no queda bloqueado.
- [ ] La compra sin devoluciones muestra el monto total disponible.

### RF-14: Compatibilidad sin devoluciones

- **CUANDO** no exista ninguna devolución, **EL SISTEMA DEBERÁ** mostrar los valores y vistas previos sin ruido visual adicional.

**Criterios de Aceptación:**
- [ ] Los KPI de caja coinciden con la deuda y no se duplican innecesariamente.
- [ ] La sección de devoluciones del período no aparece.
- [ ] El cronograma no incorpora columnas nuevas.
- [ ] Los campos nuevos llegan en `"0"` o `[]` y no rompen la vista.

---

## 4. Flujos de Usuario Principales

### 4.1 Compra devuelta con reembolso a cuenta (`EXTERNAL`)

1. El usuario abre la compra y entra a *"Registrar devolución"*.
2. Elige `EXTERNAL`, ingresa el monto y la fecha en que el dinero llegó a su cuenta.
3. La interfaz muestra la consecuencia: la deuda de la tarjeta no baja; ese dinero cubrirá las cuotas que vencen desde la fecha indicada.
4. Al guardar, el cronograma de la compra muestra la cobertura por cuota y el neto.
5. El dashboard mantiene la deuda de la tarjeta y reduce la caja real del período.
6. Si el dinero es mayor que las cuotas restantes, el excedente aparece como efectivo sin aplicar de la tarjeta.

### 4.2 Compra devuelta como nota de crédito (`CARD`)

1. El usuario registra la devolución con destino `CARD`.
2. La interfaz advierte que el crédito es de nivel tarjeta.
3. El dashboard reduce la deuda de la tarjeta en el período efectivo del crédito.
4. Si el crédito excede los cargos del período, el excedente se muestra como saldo arrastrado.
5. El cronograma de la compra no cambia y la interfaz explica por qué.

### 4.3 Devolución de nivel tarjeta

1. El usuario entra a la vista de devoluciones y elige *"Nueva devolución"*.
2. Selecciona la tarjeta y deja la compra vacía.
3. Registra monto, fecha y destino.
4. Con `CARD`, el crédito se reparte proporcionalmente al `amount_due` del período.
5. Con `EXTERNAL`, el monto queda como efectivo sin aplicar de la tarjeta.

### 4.4 Corrección y eliminación

1. El usuario abre el listado de devoluciones.
2. Edita el monto, la fecha o el destino; el servidor revalida todas las reglas.
3. O elimina la devolución tras confirmar en un diálogo de la aplicación.
4. En ambos casos, el cronograma y el dashboard se refrescan.

---

## 5. Matriz de Estados de la Interfaz de Usuario

| Vista | Carga | Vacío | Error |
| :--- | :--- | :--- | :--- |
| Listado de devoluciones | Esqueletos de fila | Estado vacío con CTA *"Registrar devolución"* | Mensaje con reintento |
| Formulario de devolución | Botón en estado de guardado | No aplica | `404` recurso inexistente; `422` por campo; mensaje del servidor cuando es texto |
| Detalle de compra | Esqueleto del cronograma | *"Esta compra no tiene devoluciones"* | Mensaje con reintento |
| Cronograma con cobertura | Esqueleto | No aplica | Mensaje con reintento |
| Dashboard | Esqueletos actuales | Sin movimientos, considerando devoluciones | Mensaje con reintento |
| Desglose por tarjeta | Esqueleto | Sin tarjetas | Mensaje con reintento |
| Proyección | Esqueleto | Sin períodos | Mensaje con reintento |

> El estado vacío del dashboard debe considerar la existencia de devoluciones: un período con solo devoluciones no es un período sin movimientos.

---

## 6. Casos Límite y Reglas de Negocio Específicas

1. **Monto que se anula al normalizar**: `"0.4"` en CLP responde `422`. La interfaz lo muestra junto al campo de monto.
2. **Más de dos decimales o monto cero/negativo**: rechazado antes de la red.
3. **Fecha anterior a la compra**: rechazada por el servidor con `422`; la fecha mínima del selector es `purchase_date`.
4. **Compra de otra tarjeta**: `422`; la interfaz impide la combinación y limpia la compra al cambiar de tarjeta.
5. **Suma de devoluciones mayor a `total_amount`**: `422`; el restante informativo ayuda, pero la decisión es del servidor.
6. **Cambio de tarjeta entre monedas**: el servidor re-normaliza el monto; la interfaz muestra el valor resultante y no lo recalcula.
7. **Compra con devoluciones al eliminar**: `409`; se explica y se ofrece el listado de devoluciones.
8. **Tarjeta con devoluciones al eliminar**: `409`; se mantiene disponible el archivado.
9. **Edición del total de una compra por debajo de lo devuelto**: `422` junto al monto.
10. **Devolución `EXTERNAL` mayor que las cuotas restantes**: el excedente queda como efectivo sin aplicar.
11. **Devolución creada después del vencimiento de una cuota**: no la cubre retroactivamente; la interfaz lo advierte en la explicación del destino.
12. **Crédito `CARD` que deja `total_due` en cero**: no se muestra como error ni como deuda negativa; el saldo restante aparece como arrastrado.
13. **`net_card_due` negativo**: se muestra como saldo a favor de la persona.
14. **`out_of_pocket` negativo por sobre-cobertura combinada**: se muestra como saldo a favor, sin truncar.
15. **Devolución `CARD` y `EXTERNAL` en la misma compra**: el cronograma solo refleja la cobertura `EXTERNAL`; el bloque de devoluciones distingue ambas.
16. **Tarjeta inactiva**: sus devoluciones siguen siendo consultables; el formulario no permite crear nuevas sobre tarjetas inactivas salvo que ya estén seleccionadas en edición.

---

## 7. Requisitos No Funcionales, Accesibilidad y Ergonomía PWA

1. **Mobile-First**: formulario en drawer inferior en móvil y diálogo en escritorio, con acciones primarias en la zona del pulgar.
2. **Accesibilidad WAI-ARIA**: etiquetas explícitas, `aria-describedby` para la explicación del destino, foco atrapado en el diálogo y devuelto al disparador al cerrar.
3. **Teclado**: navegación completa, `focus-visible` visible y `Escape` para cerrar.
4. **Montos**: tipografía monoespaciada con `tabular-nums`; nunca truncar cifras; `truncate` solo en descripciones y notas.
5. **Errores**: `422` mapeado por campo; `404` con mensaje de recurso inexistente y refresco; `409` con explicación y salida accionable.
6. **Refresco**: tras cada mutación se refrescan listado de devoluciones, compras (cronograma incluido) y dashboard; la proyección también se invalida.
7. **Sin cálculos prohibidos**: la única aritmética es la del formulario de gasto y el restante informativo del formulario de devoluciones.
8. **Higiene**: sin `console.log` de payloads financieros, sin `dangerouslySetInnerHTML`, sin diálogos nativos.
9. **TDD**: cada requisito funcional se cubre con pruebas en rojo antes de la implementación, incluyendo los estados de error `404`, `409` y `422`.
10. **Rendimiento**: una mutación no debe disparar consultas duplicadas; la invalidación es por familia de claves, no por vista montada.
