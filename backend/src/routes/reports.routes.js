import { Router } from 'express';
import { allowRoles, authenticate } from '../middleware/auth.js';
import { eventsCsv, orderHistory, ordersCsv, reportFilterOptions, reportOrders } from '../services/reportService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

// Solo lectura, para administradores y locales.
router.use(authenticate, allowRoles('administrador', 'local'));

router.get('/orders', asyncHandler(async (req, res) => {
  res.json(await reportOrders(req.query));
}));

router.get('/options', asyncHandler(async (req, res) => {
  res.json(await reportFilterOptions(req.query));
}));

router.get('/orders/:id/history', asyncHandler(async (req, res) => {
  res.json(await orderHistory(Number(req.params.id)));
}));

function sendCsv(res, name, csv) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(csv);
}

router.get('/orders.csv', asyncHandler(async (req, res) => {
  sendCsv(res, 'pedidos.csv', await ordersCsv(req.query));
}));

router.get('/history.csv', asyncHandler(async (req, res) => {
  sendCsv(res, 'historial.csv', await eventsCsv(req.query));
}));

export default router;
