// API de SOLO LECTURA para analisis externo (controles de caja). Guia: docs/api-lectura.md
// Se autentica con una clave propia (READ_API_KEY): no usa usuarios ni da acceso al resto del sistema.
// Solo expone GET: cualquier otro metodo se rechaza antes de llegar a ninguna logica.
import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { eventsByDate, orderDetail, reportOrders } from '../services/reportService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

function requireReadKey(req, res, next) {
  if (!env.readApiKey) return res.status(503).json({ error: 'API de lectura deshabilitada.' });
  const header = req.get('authorization') || '';
  const given = Buffer.from(header.startsWith('Bearer ') ? header.slice(7) : req.get('x-api-key') || '');
  const expected = Buffer.from(env.readApiKey);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return res.status(401).json({ error: 'Clave invalida.' });
  }
  return next();
}

router.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  res.set('Allow', 'GET, HEAD');
  return res.status(405).json({ error: 'Esta API es de solo lectura.' });
});
router.use(requireReadKey);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

// Hoy en Argentina (UTC-3 fijo), corrido `offsetDays`.
const argentinaDay = (offsetDays = 0) =>
  new Date(Date.now() - 3 * 3600000 + offsetDays * 86400000).toISOString().slice(0, 10);

function dateRange(query) {
  const desde = query.desde || argentinaDay(-30);
  const hasta = query.hasta || argentinaDay(1);
  for (const value of [desde, hasta]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw badRequest('Las fechas van como AAAA-MM-DD.');
  }
  if (desde > hasta) throw badRequest('"desde" no puede ser posterior a "hasta".');
  return { desde, hasta };
}

function amount(value, name) {
  if (value === undefined || value === '') return undefined;
  const number = Number(value);
  if (!Number.isFinite(number)) throw badRequest(`${name} tiene que ser un numero.`);
  return number;
}

router.get('/pedidos', asyncHandler(async (req, res) => {
  const { desde, hasta } = dateRange(req.query);
  const pedidos = await reportOrders({
    from: desde,
    to: hasta,
    status: req.query.estado,
    payment_status: req.query.cobro,
    payment_method: req.query.medio_pago,
    min_total: amount(req.query.importe_min, 'importe_min'),
    max_total: amount(req.query.importe_max, 'importe_max'),
    control: req.query.control,
    search: req.query.buscar
  });
  res.json({ desde, hasta, cantidad: pedidos.length, truncado: pedidos.length >= 5000, pedidos });
}));

router.get('/pedidos/:id', asyncHandler(async (req, res) => {
  const detail = await orderDetail(Number(req.params.id));
  if (!detail) return res.status(404).json({ error: 'Pedido no encontrado.' });
  return res.json(detail);
}));

router.get('/historial', asyncHandler(async (req, res) => {
  const { desde, hasta } = dateRange(req.query);
  const acciones = await eventsByDate(desde, hasta);
  res.json({ desde, hasta, cantidad: acciones.length, truncado: acciones.length >= 10000, acciones });
}));

export default router;
