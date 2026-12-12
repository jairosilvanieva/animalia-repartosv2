import { pool, withTransaction } from '../config/db.js';
import { env } from '../config/env.js';
import { actorFromUser, nowArgentina, recordEvent } from './auditService.js';
import { PICKUP_SEDES, getCashierNow } from './cajaService.js';
import { getOrder } from './orderService.js';
import { getRoute } from './routeService.js';

function httpError(status, message, extra = {}) {
  const error = new Error(message);
  error.status = status;
  Object.assign(error, extra);
  return error;
}

// Marca un pedido como "pasado a sistema". Idempotente: si ya estaba marcado no hace nada.
export async function markSystemEntry(orderId, user) {
  const actor = actorFromUser(user);
  const [rows] = await pool.execute('SELECT id, facturado, tipo, store_id FROM orders WHERE id = :id', { id: orderId });
  if (!rows.length) return null;
  if (rows[0].facturado) return getOrder(orderId);

  const cashier = await getCashierNow(rows[0].tipo === 'retiro' ? PICKUP_SEDES[rows[0].store_id] : undefined);
  const now = nowArgentina();

  await withTransaction(async (connection) => {
    await connection.execute(
      `UPDATE orders
          SET facturado = 1, system_entered_at = :now, system_entered_by = :userId,
              system_entered_by_name = :userName, system_cashier_name = :cashierName
        WHERE id = :id`,
      { now, userId: actor.id, userName: actor.name, cashierName: cashier.name, id: orderId }
    );
    await recordEvent({
      orderId,
      type: 'pasado_a_sistema',
      actor,
      after: { facturado: true, cashier_status: cashier.status }
    }, connection);
  });

  return getOrder(orderId);
}

// Desmarca un pedido. Si su ruta ya fue cerrada, solo un administrador puede hacerlo.
export async function unmarkSystemEntry(orderId, user) {
  const actor = actorFromUser(user);
  const [rows] = await pool.execute('SELECT id, facturado, tipo, status FROM orders WHERE id = :id', { id: orderId });
  if (!rows.length) return null;
  if (!rows[0].facturado) return getOrder(orderId);
  if (env.pickupRequiresSystemEntry && rows[0].tipo === 'retiro' && rows[0].status === 'entregado') {
    throw httpError(409, 'El pedido ya figura como retirado. Primero deshacé el retiro.');
  }

  const [closed] = await pool.execute(
    `SELECT dr.id FROM route_stops rs JOIN delivery_routes dr ON dr.id = rs.route_id
      WHERE rs.order_id = :id AND dr.closed_at IS NOT NULL LIMIT 1`,
    { id: orderId }
  );
  if (closed.length && user?.role !== 'administrador') {
    throw httpError(403, 'El pedido pertenece a una ruta ya cerrada. Solo un administrador puede desmarcarlo.');
  }

  await withTransaction(async (connection) => {
    await connection.execute(
      `UPDATE orders
          SET facturado = 0, system_entered_at = NULL, system_entered_by = NULL,
              system_entered_by_name = NULL, system_cashier_name = NULL
        WHERE id = :id`,
      { id: orderId }
    );
    await recordEvent({
      orderId,
      type: 'pasado_a_sistema_revertido',
      actor,
      before: { facturado: true },
      after: { facturado: false }
    }, connection);
  });

  return getOrder(orderId);
}

// Cierre final de una ruta ya finalizada por el chofer.
// Exige que todo pedido ENTREGADO que salio sin cobrar este pasado a sistema.
export async function closeRoute(routeId, user) {
  const actor = actorFromUser(user);
  const route = await getRoute(routeId);
  if (!route) return null;
  if (route.status !== 'finalizada') {
    throw httpError(400, 'Solo se puede cerrar una ruta que el chofer ya finalizo.');
  }
  if (route.closed_at) {
    throw httpError(409, 'Esta ruta ya fue cerrada.');
  }

  const pending = route.stops.filter(
    (stop) => stop.status === 'entregado' && stop.requires_system_entry && !stop.facturado
  );
  if (pending.length) {
    throw httpError(
      409,
      `Faltan ${pending.length} pedido(s) por pasar a sistema antes de cerrar la ruta.`,
      { pendingOrderIds: pending.map((stop) => stop.order_id) }
    );
  }

  const cashier = await getCashierNow();
  await withTransaction(async (connection) => {
    await connection.execute(
      `UPDATE delivery_routes
          SET closed_at = :now, closed_by = :userId, closed_by_name = :userName, closed_cashier_name = :cashierName
        WHERE id = :id`,
      { now: nowArgentina(), userId: actor.id, userName: actor.name, cashierName: cashier.name, id: routeId }
    );
    await recordEvent({
      routeId,
      type: 'ruta_cerrada',
      actor,
      after: { route_name: route.name, cashier_status: cashier.status }
    }, connection);
  });

  return getRoute(routeId);
}
