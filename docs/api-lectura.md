# API de lectura de Repartos

Acceso **solo de consulta** a los pedidos de reparto y a su historial. No permite crear, editar ni borrar nada.

- Base: `https://reparto.animalia.com.ar/api/lectura`
- Autenticación: encabezado `Authorization: Bearer <CLAVE>` (la clave se entrega por separado).
- Fechas y horas en hora de Argentina. Formato `AAAA-MM-DD`.
- Contiene datos personales de clientes: no compartir la clave ni las respuestas fuera de administración.

## Pedidos

`GET /pedidos?desde=2026-12-01&hasta=2026-12-12`

`desde` y `hasta` son la **fecha de reparto** (por defecto: últimos 30 días y mañana).

| Filtro | Valores |
|---|---|
| `estado` | `pendiente`, `en_camino`, `entregado`, `no_entregado`, `faltan_productos`, `cancelado`, `pendiente_reparto`, `finalizados` |
| `cobro` | `cobrado`, `a_cobrar`, `corroborar_pago` |
| `medio_pago` | texto exacto, por ejemplo `Efectivo` |
| `importe_min`, `importe_max` | números |
| `control` | `pending_system` (entregado sin pasar a sistema), `pending_close` (ruta sin cierre), `not_registered` (no cancelado y sin registrar) |
| `buscar` | cliente, teléfono, domicilio o número de pedido |

Campos principales de cada pedido:

| Campo | Significado |
|---|---|
| `id`, `number` | identificador y número visible (MS-35, W-1234) |
| `delivery_date`, `created_at`, `created_by` | fecha de reparto y creación |
| `customer_name`, `phone`, `address` | cliente |
| `items` | productos, cantidad, precio unitario (0 = sin precio cargado) y `product_code`: código manual del sistema (puede venir vacío) |
| `total`, `amount_to_collect` | importe total y a cobrar |
| `payment_method`, `payment_status` | medio y condición de pago |
| `status` | estado del reparto |
| `departed_at`, `delivered_at`, `failed_at` | salida, entrega e intento fallido |
| `route_id`, `route_name`, `route_status`, `driver_name` | ruta y chofer |
| `facturado` | 1 = pasado al sistema de ventas |
| `system_entered_at`, `system_entered_by_name`, `system_cashier_name` | cuándo, quién y cajero en turno |
| `closed_at`, `closed_by_name`, `closed_cashier_name` | cierre de caja de la ruta |

## Un pedido con su historial

`GET /pedidos/35`

## Historial de acciones

`GET /historial?desde=2026-12-12&hasta=2026-12-12`

Aquí las fechas son las de **la acción**. Cada una trae `occurred_at`, `action`, `order_id`, `route_id`, `actor_name`, `cashier_name`, `data_before`, `data_after` y `note`.

## Para tener en cuenta al analizar

- `facturado = 1` indica que alguien marcó el pedido como pasado al sistema (o que entró ya pago). **No** está comprobado contra el informe de ventas.
- Coincidir en horario o importe con una venta no prueba que sea la misma operación: marcar esos casos para revisión manual.
- Los pedidos anteriores a la puesta en marcha del registro no tienen historial.
- `cashier_name` sale de la grilla de horarios: indica quién estaba asignado a caja.
