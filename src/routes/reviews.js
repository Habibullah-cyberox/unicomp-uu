import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { query } from '../config/db.js';

const router = Router();

// Get reviews for a product
router.get('/products/:productId/reviews', async (req, res) => {
  try {
    const { productId } = req.params;
    const { page = 1, limit = 20, sort = 'newest' } = req.query;
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(50, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    let orderBy = 'r.created_at DESC';
    if (sort === 'rating_high') orderBy = 'r.rating DESC';
    else if (sort === 'rating_low') orderBy = 'r.rating ASC';
    else if (sort === 'helpful') orderBy = 'r.helpful_count DESC';

    const [countRows] = await query(
      `SELECT COUNT(*) as total FROM reviews WHERE product_id = ? AND status = 'published'`,
      [productId]
    );
    const total = countRows[0].total;

    const [reviews] = await query(
      `SELECT r.*, u.name as buyer_name, u.avatar_url as buyer_avatar
       FROM reviews r
       JOIN users u ON r.buyer_id = u.id
       WHERE r.product_id = ? AND r.status = 'published'
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [productId, limitNum, offset]
    );

    res.json({
      ok: true,
      data: {
        reviews,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          pages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get reviews' },
    });
  }
});

// Create review (buyer only, for delivered orders)
router.post('/reviews', auth, async (req, res) => {
  try {
    if (req.user.role !== 'buyer') {
      throw { code: 403, message: 'Only buyers can write reviews' };
    }

    const { product_id, order_id, rating, title, body } = req.body;

    // Verify order exists, belongs to user, and is delivered
    const [orders] = await query(
      `SELECT * FROM orders WHERE id = ? AND buyer_id = ? AND status = 'delivered'`,
      [order_id, req.user.id]
    );

    if (!orders.length) {
      throw { code: 400, message: 'Order not found or not delivered' };
    }

    // Verify order contains this product
    const [orderItems] = await query(
      `SELECT * FROM order_items WHERE order_id = ? AND product_id = ?`,
      [order_id, product_id]
    );

    if (!orderItems.length) {
      throw { code: 400, message: 'Product not in this order' };
    }

    // Check if already reviewed
    const [existing] = await query(
      `SELECT id FROM reviews WHERE product_id = ? AND buyer_id = ? AND order_id = ?`,
      [product_id, req.user.id, order_id]
    );

    if (existing.length) {
      throw { code: 409, message: 'Already reviewed this product for this order' };
    }

    // Validate rating
    if (rating < 1 || rating > 5) {
      throw { code: 400, message: 'Rating must be between 1 and 5' };
    }

    // Insert review
    const [result] = await query(
      `INSERT INTO reviews (product_id, buyer_id, order_id, rating, title, body, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      [product_id, req.user.id, order_id, rating, title, body]
    );

    // Update product rating
    await query(
      `UPDATE products SET
         rating_avg = (SELECT AVG(rating) FROM reviews WHERE product_id = ? AND status = 'published'),
         review_count = (SELECT COUNT(*) FROM reviews WHERE product_id = ? AND status = 'published')
       WHERE id = ?`,
      [product_id, product_id, product_id]
    );

    res.json({
      ok: true,
      data: { message: 'Review submitted for moderation', reviewId: result.insertId },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to create review' },
    });
  }
});

// Seller reply to review
router.post('/reviews/:reviewId/reply', auth, async (req, res) => {
  try {
    if (req.user.role !== 'seller') {
      throw { code: 403, message: 'Only sellers can reply to reviews' };
    }

    const { reviewId } = req.params;
    const { body } = req.body;

    // Verify seller owns the product
    const [reviews] = await query(
      `SELECT r.*, p.seller_id FROM reviews r
       JOIN products p ON r.product_id = p.id
       WHERE r.id = ?`,
      [reviewId]
    );

    if (!reviews.length) {
      throw { code: 404, message: 'Review not found' };
    }

    if (reviews[0].seller_id !== req.user.id) {
      throw { code: 403, message: 'Not your product' };
    }

    // In a real app, you'd add a reply column or separate table
    // For now, just return success
    res.json({
      ok: true,
      data: { message: 'Reply feature coming soon' },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to reply' },
    });
  }
});

export default router;