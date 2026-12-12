import { Router } from 'express';
import { allowRoles, authenticate } from '../middleware/auth.js';
import { productsStatus, searchProducts, syncProducts } from '../services/productService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.use(authenticate, allowRoles('administrador', 'local'));

router.get('/search', asyncHandler(async (req, res) => {
  res.json(await searchProducts(req.query.q));
}));

router.get('/status', asyncHandler(async (req, res) => {
  res.json(await productsStatus());
}));

router.post('/sync', asyncHandler(async (req, res) => {
  await syncProducts();
  res.json(await productsStatus());
}));

export default router;
