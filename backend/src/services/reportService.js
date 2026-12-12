import { pool } from '../config/db.js';

// Consultas de solo lectura para la pantalla de Informes y los CSV.
// Las fechas de auditoria se devuelven como texto en hora de Argentina (no dependen de la zona del servidor).
const FMT = "'%Y-%m-%d %H:%i'";
const MAX_ROWS = 5000;

const STATUS_GROUPS = {
  pendiente_reparto: ['pendiente', 'no_entregado', 'faltan_productos'],
  finalizados: ['entregado', 'cancelado']
};

const ACTION_LABELS = {
  creado: 'Creado',
  editado: 'Editado',
  cancelado: 'Cancelado',
  agregado_a_ruta: 'Agregado a ruta',
  quitado_de_ruta: 'Quitado de ruta',
  salio_en_ruta: 'Salio en ruta',
  ruta_tomada: 'Ruta tomada por chofer',
  entregado: 'Entregado',
  no_entregado: 'No entregado',
  faltan_productos: 'Faltan productos',
  estado_parada: 'Cambio de estado en ruta',
  ruta_finalizada: 'Ruta finalizada',
  ruta_cerrada: 'Ruta cerrada (caja)',
  ruta_eliminada: 'Ruta eliminada',
  pasado_a_sistema: 'Pasado a sistema',
  pasado_a_sistema_revertido: 'Desmarcado de sistema'
};

const STORE_PREFIX = { 1: 'MC', 2: 'MS', 3: 'MG' };

function orderNumber(o) {
  if (o.origin === 'woocommerce' && o.order_number) return `W-${o.order_number}`;
  return `${STORE_PREFIX[o.store_id] || 'M'}-${o.id}`;
}

const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || '');

// Los informes son de repartos salvo que se pidan los de retiros.
const reportType = (filters) => (filters.tipo === 'retiro' ? 'retiro' : 'reparto');

function buildWhere(filters) {
  const where = ['o.tipo = ?'];
  const params = [reportType(filters)];

  if (isDate(filters.from)) { where.push('o.scheduled_delivery_date >= ?'); params.push(filters.from); }
  if (isDate(filters.to)) { where.push('o.scheduled_delivery_date <= ?'); params.push(filters.to); }
  if (filters.status) {
    const group = STATUS_GROUPS[filters.status] || [filters.status];
    where.push('o.status IN (?)'); params.push(group);
  }
  if (filters.payment_status) { where.push('o.payment_status = ?'); params.push(filters.payment_status); }
  if (filters.payment_method) { where.push('o.payment_method = ?'); params.push(filters.payment_method); }
  if (filters.store_id) { where.push('o.store_id = ?'); params.push(Number(filters.store_id)); }
  if (filters.min_total !== undefined) { where.push('o.total >= ?'); params.push(filters.min_total); }
  if (filters.max_total !== undefined) { where.push('o.total <= ?'); params.push(filters.max_total); }
  if (filters.order_id !== undefined) { where.push('o.id = ?'); params.push(filters.order_id); }
  if (filters.driver_id) { where.push('dr.driver_id = ?'); params.push(Number(filters.driver_id)); }
  if (filters.control === 'pending_system') {
    where.push("o.status = 'entregado' AND o.requires_system_entry = 1 AND o.facturado = 0");
  } else if (filters.control === 'pending_close') {
    where.push("dr.status = 'finalizada' AND dr.closed_at IS NULL");
  } else if (filters.control === 'not_registered') {
    where.push("o.status <> 'cancelado' AND o.facturado = 0");
  }
  if (filters.search) {
    const like = `%${filters.search}%`;
    where.push('(o.customer_name LIKE ? OR o.phone LIKE ? OR o.address LIKE ? OR o.order_number LIKE ? OR o.id = ?)');
    params.push(like, like, like, like, Number(String(filters.search).replace(/\D/g, '')) || 0);
  }

  return { sql: where.join(' AND '), params };
}

export async function reportOrders(filters = {}) {
  const { sql, params } = buildWhere(filters);
  const [rows] = await pool.query(
    `SELECT o.id, o.origin, o.tipo, o.order_number, o.store_id, st.name AS store_name, o.customer_name, o.phone, o.address,
            DATE_FORMAT(o.scheduled_delivery_date, '%Y-%m-%d') AS delivery_date,
            o.total, o.amount_to_collect, o.payment_method, o.payment_status, o.status,
            o.facturado, o.requires_system_entry,
            COALESCE(ev.created_at, DATE_FORMAT(o.created_at, ${FMT})) AS created_at,
            ev.created_by,
            ev.departed_at,
            COALESCE(ev.delivered_at, DATE_FORMAT(rs.delivered_at, ${FMT})) AS delivered_at,
            ev.failed_at,
            DATE_FORMAT(o.system_entered_at, ${FMT}) AS system_entered_at,
            o.system_entered_by_name, o.system_cashier_name,
            dr.id AS route_id, dr.name AS route_name, dr.status AS route_status, u.name AS driver_name,
            DATE_FORMAT(dr.closed_at, ${FMT}) AS closed_at, dr.closed_by_name, dr.closed_cashier_name
       FROM orders o
       LEFT JOIN stores st ON st.id = o.store_id
       LEFT JOIN route_stops rs ON rs.id = (SELECT MAX(x.id) FROM route_stops x WHERE x.order_id = o.id)
       LEFT JOIN delivery_routes dr ON dr.id = rs.route_id
       LEFT JOIN users u ON u.id = dr.driver_id
       LEFT JOIN (
         SELECT order_id,
                DATE_FORMAT(MIN(CASE WHEN event_type = 'creado' THEN occurred_at END), ${FMT}) AS created_at,
                MAX(CASE WHEN event_type = 'creado' THEN actor_name END) AS created_by,
                DATE_FORMAT(MAX(CASE WHEN event_type = 'salio_en_ruta' THEN occurred_at END), ${FMT}) AS departed_at,
                DATE_FORMAT(MAX(CASE WHEN event_type = 'entregado' THEN occurred_at END), ${FMT}) AS delivered_at,
                DATE_FORMAT(MAX(CASE WHEN event_type = 'no_entregado' THEN occurred_at END), ${FMT}) AS failed_at
           FROM order_events
          WHERE order_id IS NOT NULL
          GROUP BY order_id
       ) ev ON ev.order_id = o.id
      WHERE ${sql}
      ORDER BY o.scheduled_delivery_date DESC, o.id DESC
      LIMIT ${MAX_ROWS}`,
    params
  );

  const items = new Map();
  if (rows.length) {
    const [itemRows] = await pool.query(
      'SELECT order_id, product_code, product_name, quantity, unit_price FROM order_items WHERE order_id IN (?) ORDER BY id',
      [rows.map((row) => row.id)]
    );
    for (const item of itemRows) {
      if (!items.has(item.order_id)) items.set(item.order_id, []);
      items.get(item.order_id).push({
        product_code: item.product_code,
        product_name: item.product_name,
        quantity: Number(item.quantity),
        unit_price: Number(item.unit_price)
      });
    }
  }

  return rows.map((row) => ({ ...row, number: orderNumber(row), items: items.get(row.id) || [] }));
}

// Listas para los desplegables de filtros.
export async function reportFilterOptions(filters = {}) {
  const [drivers] = await pool.query("SELECT id, name FROM users WHERE role = 'chofer' ORDER BY name");
  const [methods] = await pool.query(
    "SELECT DISTINCT payment_method FROM orders WHERE tipo = ? AND payment_method <> '' ORDER BY payment_method",
    [reportType(filters)]
  );
  return { drivers, paymentMethods: methods.map((m) => m.payment_method) };
}

const EVENT_COLUMNS = `
  e.id, e.order_id, e.route_id, e.event_type, e.actor_name, e.actor_role,
  DATE_FORMAT(e.occurred_at, '%Y-%m-%d %H:%i:%s') AS occurred_at,
  e.cashier_name, e.cashier_status, e.data_before, e.data_after, e.note
`;

const withLabel = (event) => ({ ...event, action: ACTION_LABELS[event.event_type] || event.event_type });

// Recorrido completo de los pedidos: sus eventos mas los de las rutas en las que estuvieron.
async function eventsForOrders(orderIds) {
  if (!orderIds.length) return [];
  const [events] = await pool.query(
    `SELECT ${EVENT_COLUMNS}
       FROM order_events e
      WHERE e.order_id IN (?)
         OR (e.order_id IS NULL AND e.route_id IN (
              SELECT DISTINCT route_id FROM order_events WHERE order_id IN (?) AND route_id IS NOT NULL))
      ORDER BY e.id`,
    [orderIds, orderIds]
  );
  return events.map(withLabel);
}

export async function orderHistory(orderId) {
  return eventsForOrders([orderId]);
}

export async function orderDetail(orderId) {
  if (!Number.isInteger(orderId) || orderId <= 0) return null;
  const [order] = await reportOrders({ order_id: orderId });
  if (!order) return null;
  return { pedido: order, historial: await eventsForOrders([orderId]) };
}

// Todas las acciones registradas entre dos fechas (inclusive), de pedidos y de rutas de reparto.
export async function eventsByDate(from, to) {
  const [events] = await pool.query(
    `SELECT ${EVENT_COLUMNS}
       FROM order_events e
       LEFT JOIN orders o ON o.id = e.order_id
      WHERE e.occurred_at >= ? AND e.occurred_at < DATE_ADD(?, INTERVAL 1 DAY)
        AND (e.order_id IS NULL OR o.tipo = 'reparto')
      ORDER BY e.id
      LIMIT 10000`,
    [from, to]
  );
  return events.map(withLabel);
}

// ---- CSV ---------------------------------------------------------------------

// Separador ';' y BOM para que Excel en castellano lo abra bien.
function toCsv(headers, rows) {
  const cell = (value) => {
    let text = value === null || value === undefined ? '' : String(value);
    // Evita que Excel ejecute como formula un texto que viene de un cliente.
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  return '﻿' + [headers, ...rows].map((row) => row.map(cell).join(';')).join('\r\n');
}

const money = (value) => (value === null || value === undefined ? '' : String(Number(value)).replace('.', ','));

export async function ordersCsv(filters) {
  const orders = await reportOrders(filters);
  const pickup = reportType(filters) === 'retiro';
  const headers = [
    'Pedido', 'ID', 'Origen', 'Creado', 'Creado por', pickup ? 'Fecha de retiro' : 'Fecha de reparto', 'Cliente', 'Telefono', pickup ? 'Local' : 'Domicilio',
    'Productos', 'Total', 'Medio de pago', 'Condicion de cobro', 'A cobrar', 'Estado', 'Ruta', 'Chofer',
    'Salida', 'Entregado', 'Intento fallido', 'Pasado a sistema', 'Pasado por', 'Cajero al pasar',
    'Ruta cerrada', 'Cerrada por', 'Cajero al cerrar'
  ];
  return toCsv(headers, orders.map((o) => [
    o.number, o.id, o.origin, o.created_at, o.created_by, o.delivery_date, o.customer_name, o.phone, pickup ? o.store_name : o.address,
    o.items.map((i) => `${i.quantity} x ${i.product_name}${i.product_code ? ` [${i.product_code}]` : ''}`).join(' | '),
    money(o.total), o.payment_method, o.payment_status, money(o.amount_to_collect), o.status, o.route_name,
    o.driver_name, o.departed_at, o.delivered_at, o.failed_at, o.system_entered_at, o.system_entered_by_name,
    o.system_cashier_name, o.closed_at, o.closed_by_name, o.closed_cashier_name
  ]));
}

export async function eventsCsv(filters) {
  const orders = await reportOrders(filters);
  const numbers = new Map(orders.map((o) => [o.id, o.number]));
  const events = await eventsForOrders(orders.map((o) => o.id));
  const json = (value) => (value ? JSON.stringify(value) : '');
  return toCsv(
    ['Fecha y hora', 'Pedido', 'ID pedido', 'Ruta', 'Accion', 'Usuario', 'Rol', 'Cajero', 'Estado cajero', 'Antes', 'Despues', 'Nota'],
    events.map((e) => [
      e.occurred_at, numbers.get(e.order_id) || '', e.order_id, e.route_id, e.action, e.actor_name, e.actor_role,
      e.cashier_name, e.cashier_status, json(e.data_before), json(e.data_after), e.note
    ])
  );
}
