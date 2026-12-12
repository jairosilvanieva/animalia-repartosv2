// Productos del sistema de ventas: se guarda una copia local para que la app no dependa de la API.
// SKU de WooCommerce = id_producto del sistema. El codigo que se muestra es el codigo manual.
import { pool, withTransaction } from '../config/db.js';
import { env } from '../config/env.js';
import { nowArgentina } from './auditService.js';

const STALE_HOURS = 20;
let running = null;
let lastError = null;

export const syncConfigured = () => Boolean(env.systemApi.user && env.systemApi.password);

async function fetchJson(path, options = {}) {
  const response = await fetch(env.systemApi.baseUrl + path, { ...options, signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`La API del sistema respondio ${response.status}.`);
  return response.json();
}

async function download() {
  const { token } = await fetchJson('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nombre: env.systemApi.user, password: env.systemApi.password })
  });
  // Sin "limit" la API devuelve todos los productos activos.
  const { data } = await fetchJson('/api/productos', { headers: { Authorization: `Bearer ${token}` } });
  if (!Array.isArray(data) || !data.length) throw new Error('La API del sistema no devolvio productos.');
  return data;
}

async function doSync() {
  const products = await download();
  const syncedAt = nowArgentina().slice(0, 19);
  await withTransaction(async (connection) => {
    // Lo que no venga en esta descarga queda inactivo (dado de baja en el sistema).
    await connection.query('UPDATE system_products SET active = 0');
    for (let start = 0; start < products.length; start += 500) {
      const rows = products.slice(start, start + 500).map((p) => [
        p.id_producto,
        String(p.codigo || '').trim() || null,
        (p.codigo_barra || []).map((c) => String(c).trim()).filter(Boolean).join(' ') || null,
        String(p.nombre || p.descripcion || '').slice(0, 255),
        Number(p.precio_venta || 0),
        1,
        syncedAt
      ]);
      await connection.query(
        `INSERT INTO system_products (id_producto, codigo, barcodes, nombre, precio_venta, active, synced_at)
         VALUES ?
         ON DUPLICATE KEY UPDATE codigo = VALUES(codigo), barcodes = VALUES(barcodes), nombre = VALUES(nombre),
           precio_venta = VALUES(precio_venta), active = 1, synced_at = VALUES(synced_at)`,
        [rows]
      );
    }
  });
  return products.length;
}

export function syncProducts() {
  if (!syncConfigured()) {
    return Promise.reject(Object.assign(new Error('Falta configurar el usuario de la API del sistema.'), { status: 503 }));
  }
  if (!running) {
    running = doSync()
      .then((count) => { lastError = null; return count; })
      .catch((error) => { lastError = error.message; throw Object.assign(error, { status: 502 }); })
      .finally(() => { running = null; });
  }
  return running;
}

export async function productsStatus() {
  const [[row]] = await pool.query(
    "SELECT COUNT(*) AS total, DATE_FORMAT(MAX(synced_at), '%Y-%m-%d %H:%i') AS synced_at FROM system_products WHERE active = 1"
  );
  return { total: Number(row.total), synced_at: row.synced_at, configured: syncConfigured(), error: lastError };
}

// Actualiza sola: al arrancar y cada hora revisa si la copia quedo vieja.
export function scheduleProductSync() {
  if (!syncConfigured()) return;
  const check = async () => {
    try {
      const [[row]] = await pool.query(
        'SELECT MAX(synced_at) >= DATE_SUB(?, INTERVAL ? HOUR) AS fresh FROM system_products WHERE active = 1',
        [nowArgentina().slice(0, 19), STALE_HOURS]
      );
      if (!row.fresh) console.log(`[productos] actualizados: ${await syncProducts()}`);
    } catch (error) {
      console.error('[productos] no se pudo actualizar:', error.message);
    }
  };
  check();
  setInterval(check, 60 * 60 * 1000).unref();
}

// Busca por codigo manual (con o sin ceros adelante), codigo de barras o palabras del nombre.
export async function searchProducts(query) {
  const text = String(query || '').trim().slice(0, 80);
  if (text.length < 2) return [];

  const where = [];
  const params = [];
  if (/^\d+$/.test(text)) {
    where.push("(TRIM(LEADING '0' FROM codigo) LIKE ? OR CONCAT(' ', barcodes, ' ') LIKE ?)");
    params.push(`${text.replace(/^0+/, '')}%`, `% ${text} %`);
  } else {
    for (const word of text.split(/\s+/)) {
      where.push('nombre LIKE ?');
      params.push(`%${word.replace(/[%_\\]/g, '\\$&')}%`);
    }
  }

  const [rows] = await pool.query(
    `SELECT id_producto, codigo, barcodes, nombre, precio_venta
       FROM system_products
      WHERE active = 1 AND ${where.join(' AND ')}
      ORDER BY (TRIM(LEADING '0' FROM codigo) = ?) DESC, nombre
      LIMIT 15`,
    [...params, text.replace(/^0+/, '')]
  );
  return rows.map((row) => ({
    product_id: row.id_producto,
    product_code: row.codigo,
    product_name: row.nombre,
    unit_price: Number(row.precio_venta),
    exact: String(row.codigo || '').replace(/^0+/, '') === text.replace(/^0+/, '')
      || String(row.barcodes || '').split(' ').includes(text)
  }));
}

// Completa el codigo de cada item a partir de su id de producto. Nunca frena la carga del pedido.
export async function withProductCodes(items = []) {
  const ids = [...new Set(items.map((item) => item.product_id).filter(Boolean))];
  if (!ids.length) return items;
  try {
    const [rows] = await pool.query('SELECT id_producto, codigo FROM system_products WHERE id_producto IN (?)', [ids]);
    const codes = new Map(rows.map((row) => [row.id_producto, row.codigo]));
    return items.map((item) => ({ ...item, product_code: codes.get(item.product_id) || null }));
  } catch (error) {
    console.error('[productos] no se pudo buscar el codigo:', error.message);
    return items;
  }
}
