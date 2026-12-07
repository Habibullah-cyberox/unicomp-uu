import { Router } from 'express';
import { auth, optionalAuth } from '../middleware/auth.js';
import { query } from '../config/db.js';
import { errorHandler } from '../middleware/error.js';
import { env } from '../config/env.js';

const router = Router();

// Get cart
router.get('/cart', optionalAuth, async (req, res) => {
  try {
    if (!req.user) {
      // Guest cart - handled client-side with localStorage
      return res.json({ ok: true, data: { items: [], subtotal: 0, deliveryFee: 0, total: 0 } });
    }

    const [items] = await query(
      `SELECT ci.*, p.name, p.price, p.old_price, p.image, p.stock, p.slug,
              c.name as category_name
       FROM cart_items ci
       JOIN products p ON ci.product_id = p.id
       LEFT JOIN categories c ON p.category_id = c.id
       WHERE ci.user_id = ?
       ORDER BY ci.created_at DESC`,
      [req.user.id]
    );

    const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
    const deliveryFee = subtotal > 0 && subtotal >= 5000 ? 0 : (subtotal > 0 ? 60 : 0);
    const total = subtotal + deliveryFee;

    res.json({
      ok: true,
      data: {
        items,
        subtotal,
        deliveryFee,
        total,
      },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get cart' },
    });
  }
});

// Add to cart
router.post('/cart', auth, async (req, res) => {
  try {
    const { productId, qty = 1 } = req.body;

    // Check product exists and in stock
    const [products] = await query(
      `SELECT id, stock, status FROM products WHERE id = ?`,
      [productId]
    );

    if (!products.length) {
      throw { code: 404, message: 'Product not found' };
    }

    if (products[0].status !== 'active') {
      throw { code: 400, message: 'Product not available' };
    }

    if (products[0].stock < qty) {
      throw { code: 400, message: 'Insufficient stock' };
    }

    // Add or update cart item
    await query(
      `INSERT INTO cart_items (user_id, product_id, qty) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE qty = qty + VALUES(qty)`,
      [req.user.id, productId, qty]
    );

    res.json({ ok: true, data: { message: 'Added to cart' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to add to cart' },
    });
  }
});

// Update cart item quantity
router.patch('/cart/:productId', auth, async (req, res) => {
  try {
    const { productId } = req.params;
    const { qty } = req.body;

    if (qty < 1) {
      throw { code: 400, message: 'Quantity must be at least 1' };
    }

    // Check stock
    const [products] = await query(`SELECT stock FROM products WHERE id = ?`, [productId]);
    if (!products.length) {
      throw { code: 404, message: 'Product not found' };
    }

    if (products[0].stock < qty) {
      throw { code: 400, message: 'Insufficient stock' };
    }

    await query(
      `UPDATE cart_items SET qty = ?, updated_at = NOW() WHERE user_id = ? AND product_id = ?`,
      [qty, req.user.id, productId]
    );

    res.json({ ok: true, data: { message: 'Cart updated' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to update cart' },
    });
  }
});

// Remove from cart
router.delete('/cart/:productId', auth, async (req, res) => {
  try {
    const { productId } = req.params;

    await query(
      `DELETE FROM cart_items WHERE user_id = ? AND product_id = ?`,
      [req.user.id, productId]
    );

    res.json({ ok: true, data: { message: 'Removed from cart' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to remove from cart' },
    });
  }
});

// Clear cart
router.delete('/cart', auth, async (req, res) => {
  try {
    await query(`DELETE FROM cart_items WHERE user_id = ?`, [req.user.id]);
    res.json({ ok: true, data: { message: 'Cart cleared' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to clear cart' },
    });
  }
});

// Merge guest cart (called on login)
router.post('/cart/merge', auth, async (req, res) => {
  try {
    const { items } = req.body; // Array of { productId, qty }

    if (!Array.isArray(items) || items.length === 0) {
      return res.json({ ok: true, data: { message: 'Nothing to merge' } });
    }

    for (const item of items) {
      const [products] = await query(`SELECT stock FROM products WHERE id = ?`, [item.productId]);
      if (!products.length || products[0].stock < item.qty) {
        continue; // Skip invalid items
      }

      await query(
        `INSERT INTO cart_items (user_id, product_id, qty) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE qty = GREATEST(qty, VALUES(qty))`,
        [req.user.id, item.productId, item.qty]
      );
    }

    res.json({ ok: true, data: { message: 'Cart merged successfully' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to merge cart' },
    });
  }
});

export default router;