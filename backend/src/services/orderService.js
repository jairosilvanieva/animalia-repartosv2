import { pool, withTransaction } from '../config/db.js';
import { env } from '../config/env.js';
import { SYSTEM_ACTOR, diffFields, nowArgentina, recordEvent } from './auditService.js';
import { withProductCodes } from './productService.js';
import { webDeliveryDate } from './deliveryDate.js';

const AUTO_ENTRY_NAME = 'Automático (entró pago)';

// system_entered_at se guarda en hora de Argentina: se entrega con la zona explicita.
const ORDER_COLUMNS = `
  o.*, s.name AS store_name,
  DATE_FORMAT(o.system_entered_at, '%Y-%m-%dT%H:%i:%s-03:00') AS system_entered_at
`;

const ORDER_LIST_COLUMNS = `
  o.*, s.name AS store_name,
  COALESCE(item_summary.items_count, 0) AS items_count,
  item_summary.products_summary,
  current_route.route_id AS current_route_id,
  current_route.route_status AS current_route_status,
  current_route.stop_order AS current_route_stop_order,
  delivered_stop.delivered_at AS delivered_at
`;

export async function listOrders(filters = {}) {
  const where = [];
  const params = {};

  if (filters.month) {
    where.push("DATE_FORMAT(o.scheduled_delivery_date, '%Y-%m') = :month");
    params.month = filters.month;
  } else if (filters.date) {
    where.push('o.scheduled_delivery_date = :date');
    params.date = filters.date;
  }
  if (filters.status === 'todos') {
    // Sin filtro por estado.
  } else if (filters.status === 'finalizados') {
    where.push("o.status IN ('entregado', 'cancelado')");
  } else if (filters.status === 'pendiente_reparto') {
    where.push("o.status IN ('pendiente', 'no_entregado', 'faltan_productos')");
  } else if (filters.status) {
    where.push('o.status = :status');
    params.status = filters.status;
  } else {
    where.push("o.status NOT IN ('entregado', 'cancelado')");
  }
  if (filters.tipo) {
    where.push('o.tipo = :tipo');
    params.tipo = filters.tipo;
  } else {
    // Por defecto solo muestra repartos para no mezclar con retiros.
    where.push("o.tipo = 'reparto'");
  }
  if (filters.store_id) {
    where.push('o.store_id = :storeId');
    params.storeId = Number(filters.store_id);
  }
  if (filters.payment_method) {
    where.push('o.payment_method = :paymentMethod');
    params.paymentMethod = filters.payment_method;
  }
  if (filters.search) {
    where.push(`(
      o.customer_name LIKE :search
      OR o.phone LIKE :search
      OR o.address LIKE :search
      OR o.order_number LIKE :search
    )`);
    params.search = `%${filters.search}%`;
  }

  const sql = `
    SELECT ${ORDER_LIST_COLUMNS}
    FROM orders o
    LEFT JOIN stores s ON s.id = o.store_id
    LEFT JOIN (
      SELECT
        order_id,
        COUNT(*) AS items_count,
        GROUP_CONCAT(
          CONCAT(
            CASE WHEN quantity = FLOOR(quantity) THEN CAST(quantity AS UNSIGNED) ELSE quantity END,
            ' x ',
            IF(product_code IS NULL, '', CONCAT('[', product_code, '] ')),
            product_name
          )
          ORDER BY id SEPARATOR ' | '
        ) AS products_summary
      FROM order_items
      GROUP BY order_id
    ) item_summary ON item_summary.order_id = o.id
    LEFT JOIN (
      SELECT rs.order_id, rs.route_id, rs.stop_order, dr.status AS route_status
        FROM route_stops rs
        JOIN delivery_routes dr ON dr.id = rs.route_id
       WHERE dr.status IN ('borrador', 'activa')
         AND rs.status NOT IN ('entregado', 'no_entregado')
    ) current_route ON current_route.order_id = o.id
    LEFT JOIN (
      SELECT order_id, MAX(delivered_at) AS delivered_at
        FROM route_stops
       WHERE status = 'entregado' AND delivered_at IS NOT NULL
       GROUP BY order_id
    ) delivered_stop ON delivered_stop.order_id = o.id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY
      o.priority DESC,
      o.time_window_start IS NULL,
      o.time_window_start ASC,
      o.order_date ASC,
      o.id ASC
  `;

  const [rows] = await pool.execute(sql, params);
  return rows;
}

export async function getOrder(id) {
  const [orders] = await pool.execute(
    `SELECT ${ORDER_COLUMNS} FROM orders o LEFT JOIN stores s ON s.id = o.store_id WHERE o.id = :id`,
    { id }
  );
  if (!orders.length) return null;

  const [items] = await pool.execute('SELECT * FROM order_items WHERE order_id = :id ORDER BY id', { id });
  return { ...orders[0], items };
}

export async function createManualOrder(payload, actor = SYSTEM_ACTOR) {
  const paymentMethod = normalizePaymentMethod(payload.forma_pago);
  const total = Number(payload.total ?? payload.importe_a_cobrar ?? 0);
  const paymentStatus = payload.pagado ? 'cobrado' : 'a_cobrar';
  const tipo = payload.tipo === 'retiro' ? 'retiro' : 'reparto';

  return createOrder({
    origin: 'manual',
    tipo,
    order_date: new Date(),
    scheduled_delivery_date: payload.fecha_reparto || payload.fecha || today(),
    customer_name: payload.cliente,
    phone: payload.telefono,
    address: payload.domicilio || (tipo === 'retiro' ? 'Retiro en local' : ''),
    between_streets: payload.entre_calles,
    internal_notes: payload.observaciones,
    payment_method: paymentMethod,
    payment_status: paymentStatus,
    amount_to_collect: paymentStatus === 'a_cobrar' ? total : 0,
    total,
    time_condition: null,
    time_window_start: payload.rango_horario_desde || null,
    time_window_end: payload.rango_horario_hasta || null,
    store_id: payload.store_id ? Number(payload.store_id) : (tipo === 'reparto' ? 2 : null),
    latitude: payload.latitude || null,
    longitude: payload.longitude || null,
    status: payload.estado || 'pendiente',
    items: normalizeManualItems(payload.productos)
  }, actor);
}

export async function createWooCommerceOrder(payload) {
  const [existing] = await pool.execute(
    'SELECT id FROM orders WHERE woocommerce_order_id = :woocommerceOrderId',
    { woocommerceOrderId: payload.order_id }
  );
  if (existing.length) {
    return getOrder(existing[0].id);
  }

  // Si WooCommerce manda el título vacío, el identificador del gateway resuelve MODO simple.
  const metodoPago = payload.metodo_pago || (payload.metodo_pago_id === 'wc_modo' ? 'MODO' : '');
  const paymentMethod = normalizePaymentMethod(metodoPago, payload.fecha);
  const total = Number(payload.total || 0);

  // Clasificación robusta basada en el método de pago, no en el flag del cliente.
  const paymentStatus = classifyPayment(metodoPago);
  // Solo "cobrado" queda en 0. "corroborar_pago" también conserva el total
  // (igual que al guardar desde el front), así el chofer/ticket muestra el monto pendiente.
  const amountToCollect = paymentStatus === 'cobrado' ? 0 : total;

  const tipo = payload.tipo === 'retiro' ? 'retiro' : 'reparto';
  const storeId = tipo === 'retiro'
    ? resolveStoreFromShipping(payload.modalidad_envio)
    : null;

  // Franja horaria elegida en el checkout -> ventana de entrega (time_window_*).
  // "mismo_dia" (o sin franja) queda sin ventana: entrega en el transcurso del día.
  const FRANJA_WINDOWS = {
    manana: { start: '10:00:00', end: '13:00:00' },
    mediodia: { start: '12:00:00', end: '16:00:00' },
    tarde: { start: '15:00:00', end: '19:00:00' }
  };
  const win = FRANJA_WINDOWS[payload.franja_entrega_key] || { start: null, end: null };

  return createOrder({
    origin: 'woocommerce',
    tipo,
    woocommerce_order_id: payload.order_id,
    order_number: payload.order_number,
    order_date: payload.fecha || new Date(),
    scheduled_delivery_date: tipo === 'reparto' ? webDeliveryDate(payload.fecha_reparto) : payload.fecha_reparto || today(),
    customer_name: payload.nombre_cliente,
    phone: payload.telefono,
    dni: payload.dni,
    address: payload.direccion_envio,
    city: payload.ciudad || 'Mar del Plata',
    postal_code: payload.codigo_postal,
    customer_note: payload.nota,
    payment_method: paymentMethod,
    payment_status: paymentStatus,
    amount_to_collect: amountToCollect,
    subtotal: Number(payload.subtotal || 0),
    discounts: Number(payload.descuentos || 0),
    total,
    delivery_mode: payload.modalidad_envio,
    time_window_start: win.start,
    time_window_end: win.end,
    latitude: payload.latitude || null,
    longitude: payload.longitude || null,
    status: 'pendiente',
    woocommerce_status: payload.estado_woocommerce,
    store_id: storeId,
    items: normalizeWooItems(payload.productos)
  }, SYSTEM_ACTOR);
}

export async function updateOrder(id, payload, actor = SYSTEM_ACTOR) {
  const allowed = [
    'customer_name',
    'scheduled_delivery_date',
    'phone',
    'dni',
    'address',
    'between_streets',
    'city',
    'postal_code',
    'customer_note',
    'internal_notes',
    'payment_method',
    'payment_status',
    'amount_to_collect',
    'total',
    'delivery_mode',
    'time_condition',
    'time_window_start',
    'time_window_end',
    'priority',
    'status',
    'store_id',
    'latitude',
    'longitude'
  ];

  const existing = await getOrder(id);
  if (!existing) return null;

  // Una hora vacia es "sin horario": sin esto MySQL la guardaba como 00:00.
  for (const field of ['time_window_start', 'time_window_end']) {
    if (payload[field] === '') payload = { ...payload, [field]: null };
  }
  const shouldUpdateItems = Object.prototype.hasOwnProperty.call(payload, 'items');

  const fields = allowed.filter((field) => Object.prototype.hasOwnProperty.call(payload, field));
  if (!fields.length && !shouldUpdateItems) return getOrder(id);

  const newItems = shouldUpdateItems
    ? await withProductCodes(keepPrices(existing.items, normalizeManualItems(payload.items)))
    : null;

  const isPickup = existing.tipo === 'retiro';
  const nextStatus = payload.status ?? existing.status;
  const nextPayment = payload.payment_status ?? existing.payment_status;
  const willRevertEntry = nextPayment !== 'cobrado' && existing.system_entered_by_name === AUTO_ENTRY_NAME;
  const entered = Boolean(existing.facturado) && !willRevertEntry;
  const retiring = isPickup && nextStatus === 'entregado' && existing.status !== 'entregado';
  // No puede quedar retirado algo sin pasar a sistema: ni al retirarlo ni al quitarle el pago despues.
  if (env.pickupRequiresSystemEntry && isPickup && nextStatus === 'entregado' && (retiring || willRevertEntry)
      && !entered && nextPayment !== 'cobrado') {
    throw systemEntryRequired();
  }
  // Retiro ya pago que todavia no estaba marcado: se marca solo.
  const autoEnterNow = isPickup && nextPayment === 'cobrado' && !existing.facturado;

  await withTransaction(async (connection) => {
    // Auditoria: que cambio exactamente (antes/despues), calculado contra lo que habia guardado.
    const changes = diffFields(existing, payload, fields) || { before: {}, after: {} };
    if (shouldUpdateItems) {
      const beforeItems = summarizeItems(existing.items);
      const afterItems = summarizeItems(newItems);
      if (JSON.stringify(beforeItems) !== JSON.stringify(afterItems)) {
        changes.before.items = beforeItems;
        changes.after.items = afterItems;
      }
    }
    // Si se habia marcado solo por entrar pago y ahora deja de estar cobrado, se quita la marca.
    const revertAutoEntry = changes.after.payment_status
      && changes.after.payment_status !== 'cobrado'
      && existing.system_entered_by_name === AUTO_ENTRY_NAME;
    if (revertAutoEntry) {
      await connection.execute(
        'UPDATE orders SET facturado = 0, system_entered_at = NULL, system_entered_by_name = NULL WHERE id = :id',
        { id }
      );
      changes.before.facturado = true;
      changes.after.facturado = false;
    }

    if (autoEnterNow) {
      await connection.execute(
        'UPDATE orders SET facturado = 1, system_entered_at = :now, system_entered_by_name = :name WHERE id = :id',
        { now: nowArgentina(), name: AUTO_ENTRY_NAME, id }
      );
      changes.before.facturado = false;
      changes.after.facturado = true;
    }

    if (Object.keys(changes.after).length) {
      await recordEvent({
        orderId: id,
        type: changes.after.status === 'cancelado' ? 'cancelado' : retiring ? 'entregado' : 'editado',
        actor,
        before: changes.before,
        after: changes.after
      }, connection);
    }

    if (fields.length) {
      const setSql = fields.map((field) => `${field} = :${field}`).join(', ');
      await connection.execute(`UPDATE orders SET ${setSql} WHERE id = :id`, cleanParams({ ...payload, id }));
    }

    if (shouldUpdateItems) {
      const items = newItems;
      await connection.execute('DELETE FROM order_items WHERE order_id = :id', { id });

      for (const item of items) {
        await connection.execute(
          `INSERT INTO order_items (order_id, product_id, product_code, product_name, quantity, unit_price, total)
           VALUES (:orderId, :productId, :productCode, :productName, :quantity, :unitPrice, :total)`,
          {
            orderId: id,
            productId: item.product_id || null,
            productCode: item.product_code || null,
            productName: item.product_name,
            quantity: Number(item.quantity || 1),
            unitPrice: Number(item.unit_price || 0),
            total: Number(item.total || 0)
          }
        );
      }
    }
  });

  return getOrder(id);
}

function systemEntryRequired() {
  const error = new Error('Primero pasalo a sistema: después se puede marcar como retirado.');
  error.status = 409;
  return error;
}

async function createOrder(input, actor = SYSTEM_ACTOR) {
  const order = { ...input, items: await withProductCodes(input.items || []) };
  const orderId = await withTransaction(async (connection) => {
    const params = cleanParams({
      woocommerce_order_id: null,
      tipo: 'reparto',
      order_number: null,
      scheduled_delivery_date: today(),
      dni: null,
      between_streets: null,
      city: 'Mar del Plata',
      postal_code: null,
      customer_note: null,
      internal_notes: null,
      payment_method: null,
      payment_status: 'a_cobrar',
      amount_to_collect: 0,
      subtotal: 0,
      discounts: 0,
      total: 0,
      delivery_mode: null,
      time_condition: null,
      time_window_start: null,
      time_window_end: null,
      priority: false,
      status: 'pendiente',
      woocommerce_status: null,
      store_id: null,
      latitude: null,
      longitude: null,
      ...order
    });

    if (env.pickupRequiresSystemEntry && params.tipo === 'retiro' && params.status === 'entregado' && params.payment_status !== 'cobrado') {
      throw systemEntryRequired();
    }

    const [result] = await connection.execute(
      `INSERT INTO orders (
        origin, tipo, woocommerce_order_id, order_number, order_date, scheduled_delivery_date, customer_name, phone, dni,
        address, between_streets, city, postal_code, customer_note, internal_notes,
        payment_method, payment_status, amount_to_collect, subtotal, discounts, total,
        delivery_mode, time_condition, time_window_start, time_window_end, priority, status, woocommerce_status,
        store_id, latitude, longitude
      ) VALUES (
        :origin, :tipo, :woocommerce_order_id, :order_number, :order_date, :scheduled_delivery_date, :customer_name, :phone, :dni,
        :address, :between_streets, :city, :postal_code, :customer_note, :internal_notes,
        :payment_method, :payment_status, :amount_to_collect, :subtotal, :discounts, :total,
        :delivery_mode, :time_condition, :time_window_start, :time_window_end, :priority, :status, :woocommerce_status,
        :store_id, :latitude, :longitude
      )`,
      params
    );

    const orderId = result.insertId;

    // Los pedidos que entran ya pagos (repartos y retiros) quedan marcados como pasados a sistema.
    const autoEntered = params.payment_status === 'cobrado';
    if (autoEntered) {
      await connection.execute(
        `UPDATE orders SET facturado = 1, system_entered_at = :now, system_entered_by_name = :name WHERE id = :orderId`,
        { now: nowArgentina(), name: AUTO_ENTRY_NAME, orderId }
      );
    }

    for (const item of order.items || []) {
      await connection.execute(
        `INSERT INTO order_items (order_id, product_id, product_code, product_name, quantity, unit_price, total)
         VALUES (:orderId, :productId, :productCode, :productName, :quantity, :unitPrice, :total)`,
        {
          orderId,
          productId: item.product_id || null,
          productCode: item.product_code || null,
          productName: item.product_name,
          quantity: Number(item.quantity || 1),
          unitPrice: Number(item.unit_price || 0),
          total: Number(item.total || 0)
        }
      );
    }

    await recordEvent({
      orderId,
      type: 'creado',
      actor,
      after: {
        origin: order.origin,
        tipo: order.tipo,
        order_number: order.order_number || null,
        customer_name: order.customer_name,
        address: order.address,
        total: order.total,
        payment_method: order.payment_method,
        payment_status: order.payment_status,
        status: order.status,
        facturado: autoEntered,
        scheduled_delivery_date: order.scheduled_delivery_date,
        items: summarizeItems(order.items)
      }
    }, connection);

    return orderId;
  });

  return getOrder(orderId);
}

// El formulario de edicion manda los productos sin precio: conservar el que ya tenian.
function keepPrices(previous = [], next = []) {
  const pool = [...(previous || [])];
  const key = (item) => String(item.product_name || '').trim().toLowerCase();
  return next.map((entry) => {
    let item = entry;
    const index = pool.findIndex((old) => key(old) === key(item));
    if (index === -1) return item;
    const [old] = pool.splice(index, 1);
    // Mismo producto: conserva tambien su codigo del sistema.
    if (!item.product_id && old.product_id) item = { ...item, product_id: old.product_id };
    if (Number(item.unit_price || 0) || !Number(old.unit_price || 0)) return item;
    const unitPrice = Number(old.unit_price);
    return { ...item, unit_price: unitPrice, total: unitPrice * Number(item.quantity || 1) };
  });
}

// Version resumida de los productos para guardar en auditoria.
function summarizeItems(items = []) {
  return (items || []).map((item) => ({
    ...(item.product_code ? { product_code: item.product_code } : {}),
    product_name: item.product_name,
    quantity: Number(item.quantity || 1),
    unit_price: Number(item.unit_price || 0)
  }));
}

// Mapea el nombre del método de envío de WooCommerce al store_id correspondiente.
// Los nombres exactos deben coincidir con los configurados en WooCommerce.
function resolveStoreFromShipping(shippingMethod = '') {
  const m = String(shippingMethod || '').toLowerCase();
  if (m.includes('sarmiento') || m.includes('garay')) return 2;
  if (m.includes('constitucion') || m.includes('constitución')) return 1;
  if (m.includes('guemes') || m.includes('güemes') || m.includes('roca')) return 3;
  return null;
}

function toProductId(value) {
  const text = String(value ?? '').trim();
  return /^[1-9]\d{0,8}$/.test(text) ? Number(text) : null;
}

function normalizeManualItems(productos) {
  if (Array.isArray(productos)) {
    return productos
      .map((item) => ({
        product_id: toProductId(item.product_id),
        product_name: item.product_name || item.nombre || item.name || '',
        quantity: Number(item.quantity || item.cantidad || 1),
        unit_price: Number(item.unit_price || 0),
        total: Number(item.total || 0)
      }))
      .filter((item) => item.product_name);
  }
  return String(productos || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((product_name) => ({ product_name, quantity: 1, unit_price: 0, total: 0 }));
}

function normalizeWooItems(productos) {
  if (!Array.isArray(productos)) return [];
  return productos.map((item) => ({
    // El SKU de la tienda es el numero de producto del sistema.
    product_id: toProductId(item.sku),
    product_name: item.nombre || item.name || item.product_name,
    quantity: item.cantidad || item.quantity || 1,
    unit_price: item.precio_unitario || item.unit_price || 0,
    total: item.total || 0
  }));
}

function normalizePaymentMethod(method = '', orderDate = null) {
  const value = String(method || '').trim();
  const lower = value.toLowerCase();

  if (!value) return null;
  if (lower.includes('modo') && lower.includes('bbva')) return 'BBVA + MODO';

  if (lower.includes('promo bbva')) {
    // Martes (2) y Jueves (4) → 40%. Viernes (5) y Sábado (6) → 10% + 3 cuotas.
    const date = orderDate ? new Date(orderDate) : new Date();
    const dow = date.getDay(); // 0=Dom, 1=Lun, 2=Mar, 3=Mié, 4=Jue, 5=Vie, 6=Sáb
    if (dow === 5 || dow === 6) return 'BBVA 10% + 3 cuotas';
    return 'BBVA tarjeta - 40%';
  }

  if (lower.includes('bbva') && lower.includes('martes')) return 'BBVA tarjeta - 40%';
  if (lower.includes('bbva') && lower.includes('10%')) return 'BBVA 10% + 3 cuotas';
  if (lower.includes('galicia') && lower.includes('modo')) return 'Galicia + MODO';
  if (lower.includes('galicia')) return 'Galicia tarjeta fisica';
  if (lower.includes('cuenta dni')) return 'Cuenta DNI';
  if (lower.includes('modo')) return 'MODO - 15%';
  if (lower.includes('mercado pago') || lower.includes('transferencia')) return 'Mercado Pago / Transf.';
  if (lower.includes('1 pago') || lower.includes('débito') || lower.includes('debito')) return 'Tarjeta 1 pago';
  if (lower.includes('tarjeta') && lower.includes('3')) return 'Tarjeta 3 cuotas';
  if (lower.includes('efectivo')) return 'Efectivo';
  if (lower.includes('local')) return 'Pago en local';

  return value;
}

// Clasifica el método de pago crudo de Woo en una de las 3 categorías de la app.
// Comparación case-insensitive sobre payment_method_title.
// Default = corroborar_pago (conservador: si no lo conocemos, que lo revise el admin).
const PAYMENT_RULES = {
  cobrado: [
    'tarjeta de débito o crédito en 1 pago',
    'tarjeta de debito o credito en 1 pago',
    'modo'
  ],
  corroborar_pago: [
    'dinero disponible en mercado pago o transferencia bancaria',
    'mercado pago',
    'transferencia',
    'modo + bbva',
    'galicia + modo',
    'modo + galicia'
  ],
  a_cobrar: [
    'efectivo',
    'cuenta dni',
    'plan z naranja x',
    'pago presencial', // 3 cuotas sin interés, Promo BBVA (viernes/sábado y martes/jueves), etc.
    'promo bbva'
  ]
};

export function classifyPayment(methodTitle = '') {
  const t = String(methodTitle || '').toLowerCase().trim();
  if (!t) return 'corroborar_pago';
  // Promo BBVA online ya está pagada (Openpay), por eso va antes que la regla "promo bbva" de a_cobrar.
  if (t === 'promo bbva - martes y jueves (pago online)') return 'cobrado';
  // Orden importa: a_cobrar tiene reglas con "presencial" que ganan sobre "modo" o "bbva" genéricas.
  if (PAYMENT_RULES.a_cobrar.some((k) => t.includes(k))) return 'a_cobrar';
  if (PAYMENT_RULES.corroborar_pago.some((k) => t.includes(k))) return 'corroborar_pago';
  if (PAYMENT_RULES.cobrado.some((k) => t.includes(k))) return 'cobrado';
  return 'corroborar_pago'; // default conservador
}

function cleanParams(params) {
  return Object.fromEntries(
    Object.entries(params).map(([key, value]) => [key, value === undefined ? null : value])
  );
}

function today() {
  return new Date().toISOString().slice(0, 10);
}
