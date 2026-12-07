import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { query } from '../config/db.js';

const router = Router();

// Get wishlist
router.get('/wishlist', auth, async (req, res) => {
  try {
    const [items] = await query(
      `SELECT wi.*, p.name, p.price, p.old_price, p.image, p.stock, p.slug,
              c.name as category_name
       FROM wishlist_items wi
       JOIN products p ON wi.product_id = p.id
       LEFT JOIN categories c ON p.category_id = c.id
       WHERE wi.user_id = ?
       ORDER BY wi.created_at DESC`,
      [req.user.id]
    );

    res.json({ ok: true, data: { items } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get wishlist' },
    });
  }
});

// Add to wishlist
router.post('/wishlist/:productId', auth, async (req, res) => {
  try {
    const { productId } = req.params;

    const [products] = await query(`SELECT id FROM products WHERE id = ?`, [productId]);
    if (!products.length) {
      throw { code: 404, message: 'Product not found' };
    }

    await query(
      `INSERT IGNORE INTO wishlist_items (user_id, product_id) VALUES (?, ?)`,
      [req.user.id, productId]
    );

    res.json({ ok: true, data: { message: 'Added to wishlist' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to add to wishlist' },
    });
  }
});

// Remove from wishlist
router.delete('/wishlist/:productId', auth, async (req, res) => {
  try {
    const { productId } = req.params;

    await query(
      `DELETE FROM wishlist_items WHERE user_id = ? AND product_id = ?`,
      [req.user.id, productId]
    );

    res.json({ ok: true, data: { message: 'Removed from wishlist' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to remove from wishlist' },
    });
  }
});

export default router;