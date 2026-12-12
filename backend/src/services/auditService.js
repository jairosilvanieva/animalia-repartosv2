import { pool } from '../config/db.js';
import { PICKUP_SEDES, getCashierNow } from './cajaService.js';

// Tipos de evento validos. Si se agrega uno nuevo, sumarlo aca.
export const EVENT_TYPES = [
  'creado',
  'editado',
  'agregado_a_ruta',
  'quitado_de_ruta',
  'salio_en_ruta',
  'ruta_tomada',
  'entregado',
  'no_entregado',
  'faltan_productos',
  'cancelado',
  'estado_parada', // vuelta a pendiente/en camino de una parada
  'ruta_finalizada',
  'ruta_cerrada', // cierre final de local
  'ruta_eliminada',
  'pasado_a_sistema',
  'pasado_a_sistema_revertido'
];

// Eventos en los que se registra quien esta de cajero en Sarmiento (segun el Panel de horarios).
const CASHIER_EVENTS = new Set([
  'agregado_a_ruta', 'salio_en_ruta', 'ruta_finalizada', 'ruta_cerrada', 'pasado_a_sistema'
]);

// Actor para acciones sin usuario logueado (ej. pedido que llega de WooCommerce).
export const SYSTEM_ACTOR = { id: null, name: 'Sistema (WooCommerce)', role: 'sistema' };

// Fecha y hora actual de Argentina como 'YYYY-MM-DD HH:mm:ss.SSS', sin depender de la zona del servidor.
export function nowArgentina(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date).reduce((acc, p) => ({ ...acc, [p.type]: p.value }), {});
  const ms = String(date.getMilliseconds()).padStart(3, '0');
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}.${ms}`;
}

// Convierte el usuario del JWT (req.user) en el actor del evento.
export function actorFromUser(user) {
  if (!user) return SYSTEM_ACTOR;
  return { id: user.id ?? null, name: user.name || user.email || `Usuario ${user.id}`, role: user.role || null };
}

// Devuelve solo los campos que cambiaron: { before: {...}, after: {...} }, o null si no hubo cambios.
export function diffFields(existing, payload, fields) {
  const before = {};
  const after = {};
  for (const field of fields) {
    if (!Object.prototype.hasOwnProperty.call(payload, field)) continue;
    let oldRaw = existing[field];
    // MySQL devuelve DATE como Date y el formulario manda 'YYYY-MM-DD': comparar solo el dia.
    if (oldRaw instanceof Date && /^\d{4}-\d{2}-\d{2}$/.test(String(payload[field]))) {
      oldRaw = localDay(oldRaw);
    }
    const oldValue = normalize(oldRaw);
    const newValue = normalize(payload[field]);
    if (oldValue !== newValue) {
      before[field] = oldRaw ?? null;
      after[field] = payload[field] ?? null;
    }
  }
  return Object.keys(after).length ? { before, after } : null;
}

// Dia calendario de un DATE de MySQL (mysql2 lo entrega como medianoche local).
function localDay(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function normalize(value) {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date) return value.toISOString();
  // '10.00' (MySQL DECIMAL) y 10 (payload) son el mismo valor: no es un cambio.
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (/^-?\d+(\.\d+)?$/.test(String(value))) return String(Number(value));
  return String(value);
}

// Registra un evento. Pasar `connection` para hacerlo dentro de la misma transaccion que el cambio.
export async function recordEvent(
  { orderId = null, routeId = null, type, actor = SYSTEM_ACTOR, before = null, after = null, note = null },
  connection = pool
) {
  if (!EVENT_TYPES.includes(type)) {
    throw new Error(`Tipo de evento de auditoria desconocido: ${type}`);
  }
  let cashier = { employeeId: null, name: null, status: 'no_aplica' };
  if (CASHIER_EVENTS.has(type)) {
    // En un retiro, el cajero es el del local donde se retira.
    let sede;
    if (orderId) {
      const [rows] = await connection.execute('SELECT tipo, store_id FROM orders WHERE id = :id', { id: orderId });
      if (rows[0]?.tipo === 'retiro') sede = PICKUP_SEDES[rows[0].store_id];
    }
    cashier = await getCashierNow(sede);
  }

  await connection.execute(
    `INSERT INTO order_events
       (order_id, route_id, event_type, actor_user_id, actor_name, actor_role, occurred_at,
        cashier_employee_id, cashier_name, cashier_status, data_before, data_after, note)
     VALUES
       (:orderId, :routeId, :type, :actorId, :actorName, :actorRole, :occurredAt,
        :cashierId, :cashierName, :cashierStatus, :before, :after, :note)`,
    {
      orderId,
      routeId,
      type,
      actorId: actor.id ?? null,
      actorName: actor.name,
      actorRole: actor.role ?? null,
      occurredAt: nowArgentina(),
      cashierId: cashier.employeeId,
      cashierName: cashier.name,
      cashierStatus: cashier.status,
      before: before ? JSON.stringify(before) : null,
      after: after ? JSON.stringify(after) : null,
      note
    }
  );
}
