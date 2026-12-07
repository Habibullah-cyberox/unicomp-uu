import { Router } from 'express';
import {
  getCategories,
  getProducts,
  getProductBySlug,
  createProduct,
  updateProduct,
  toggleProductStatus,
} from '../controllers/products.js';
import { auth } from '../middleware/auth.js';
import { generalLimiter } from '../middleware/rateLimit.js';

const router = Router();

// Public routes
router.get('/categories', getCategories);
router.get('/products', generalLimiter, getProducts);
router.get('/products/:slug', generalLimiter, getProductBySlug);

// Seller routes - guard with auth
router.post('/seller/products', auth, generalLimiter, createProduct);
router.put('/seller/products/:productId', auth, generalLimiter, updateProduct);
router.patch('/seller/products/:productId/status', auth, generalLimiter, toggleProductStatus);

export default router;