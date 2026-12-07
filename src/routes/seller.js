import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { query } from '../config/db.js';

const router = Router();

// Seller middleware - check if user is approved seller
const sellerGuard = (req, res, next) => {
  if (!req.user || req.user.role !== 'seller') {
    return res.status(403).json({ ok: false, error: { code: 'FORBIDDEN', message: 'Seller access required' } });
  }
  next();
};

// Check if seller is approved
const approvedSellerGuard = async (req, res, next) => {
  if (!req.user || req.user.role !== 'seller') {
    return res.status(403).json({ ok: false, error: { code: 'FORBIDDEN', message: 'Seller access required' } });
  }

  const [profiles] = await query(
    `SELECT verification_status FROM seller_profiles WHERE user_id = ?`,
    [req.user.id]
  );

  if (!profiles.length || profiles[0].verification_status !== 'approved') {
    return res.status(403).json({ ok: false, error: { code: 'NOT_APPROVED', message: 'Seller account not approved yet' } });
  }

  next();
};

// Seller dashboard overview
router.get('/seller/overview', sellerGuard, async (req, res) => {
  try {
    // Total sales
    const [sales] = await query(
      `SELECT COALESCE(SUM(oi.price_snapshot * oi.qty), 0) as total_sales
       FROM order_items oi
       JOIN orders o ON oi.order_id = o.id
       WHERE oi.seller_id = ? AND o.payment_status = 'paid'`,
      [req.user.id]
    );

    // Total orders
    const [orders] = await query(
      `SELECT COUNT(DISTINCT o.id) as total_orders
       FROM order_items oi
       JOIN orders o ON oi.order_id = o.id
       WHERE oi.seller_id = ?`,
      [req.user.id]
    );

    // Total listings
    const [listings] = await query(
      `SELECT COUNT(*) as total_listings FROM products WHERE seller_id = ?`,
      [req.user.id]
    );

    // Average rating
    const [rating] = await query(
      `SELECT COALESCE(AVG(r.rating), 0) as avg_rating
       FROM reviews r
       JOIN products p ON r.product_id = p.id
       WHERE p.seller_id = ? AND r.status = 'published'`,
      [req.user.id]
    );

    // Last 7 days sales
    const [dailySales] = await query(
      `SELECT DATE(o.placed_at) as date, SUM(oi.price_snapshot * oi.qty) as sales
       FROM order_items oi
       JOIN orders o ON oi.order_id = o.id
       WHERE oi.seller_id = ? AND o.placed_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
       GROUP BY DATE(o.placed_at)
       ORDER BY date`,
      [req.user.id]
    );

    res.json({
      ok: true,
      data: {
        totalSales: sales[0].total_sales,
        totalOrders: orders[0].total_orders,
        totalListings: listings[0].total_listings,
        avgRating: parseFloat(rating[0].avg_rating).toFixed(1),
        dailySales,
      },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get overview' },
    });
  }
});

// Seller products - CRUD
router.get('/seller/products', sellerGuard, async (req, res) => {
  try {
    const { page = 1, limit = 20, status, q } = req.query;
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(50, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    let where = 'WHERE p.seller_id = ?';
    const params = [req.user.id];

    if (status) {
      where += ' AND p.status = ?';
      params.push(status);
    }

    if (q) {
      where += ' AND (p.name LIKE ? OR p.description LIKE ?)';
      params.push(`%${q}%`, `%${q}%`);
    }

    const [countRows] = await query(
      `SELECT COUNT(*) as total FROM products p ${where}`,
      params
    );
    const total = countRows[0].total;

    const [products] = await query(
      `SELECT p.* FROM products p ${where} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.json({
      ok: true,
      data: {
        products,
        pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
      },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get products' },
    });
  }
});

// Get single product (seller's own)
router.get('/seller/products/:id', sellerGuard, async (req, res) => {
  try {
    const { id } = req.params;

    const [products] = await query(
      `SELECT p.* FROM products p WHERE p.id = ? AND p.seller_id = ?`,
      [id, req.user.id]
    );

    if (!products.length) {
      throw { code: 404, message: 'Product not found' };
    }

    // Get images, specs, features
    const [images] = await query(`SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order`, [id]);
    const [specs] = await query(`SELECT * FROM product_specs WHERE product_id = ?`, [id]);
    const [features] = await query(`SELECT * FROM product_features WHERE product_id = ? ORDER BY sort_order`, [id]);

    res.json({
      ok: true,
      data: { product: { ...products[0], images, specs, features } },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get product' },
    });
  }
});

// Update product (seller's own)
router.put('/seller/products/:id', approvedSellerGuard, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, category_id, price, old_price, stock, condition, badge, status } = req.body;

    // Verify ownership
    const [products] = await query(
      `SELECT * FROM products WHERE id = ? AND seller_id = ?`,
      [id, req.user.id]
    );

    if (!products.length) {
      throw { code: 404, message: 'Product not found' };
    }

    // Only allow status change to 'active' if seller is approved
    // Admins can change to other statuses

    const updates = [];
    const params = [];

    if (name !== undefined) { updates.push('name = ?'); params.push(name); }
    if (description !== undefined) { updates.push('description = ?'); params.push(description); }
    if (category_id !== undefined) { updates.push('category_id = ?'); params.push(category_id); }
    if (price !== undefined) { updates.push('price = ?'); params.push(price); }
    if (old_price !== undefined) { updates.push('old_price = ?'); params.push(old_price); }
    if (stock !== undefined) { updates.push('stock = ?'); params.push(stock); }
    if (condition !== undefined) { updates.push('condition = ?'); params.push(condition); }
    if (badge !== undefined) { updates.push('badge = ?'); params.push(badge); }
    if (status !== undefined) { updates.push('status = ?'); params.push(status); }

    if (updates.length === 0) {
      throw { code: 400, message: 'No fields to update' };
    }

    params.push(id);
    updates.push('updated_at = NOW()');

    await query(`UPDATE products SET ${updates.join(', ')} WHERE id = ?`, params);

    res.json({ ok: true, data: { message: 'Product updated' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to update product' },
    });
  }
});

// Seller orders
router.get('/seller/orders', sellerGuard, async (req, res) => {
  try {
    const { page = 1, limit = 20, status } = req.query;
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(50, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    let where = 'WHERE oi.seller_id = ?';
    const params = [req.user.id];

    if (status) {
      where += ' AND oi.item_status = ?';
      params.push(status);
    }

    const [countRows] = await query(
      `SELECT COUNT(DISTINCT o.id) as total FROM order_items oi JOIN orders o ON oi.order_id = o.id ${where}`,
      params
    );
    const total = countRows[0].total;

    const [orders] = await query(
      `SELECT DISTINCT o.*,
              (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                'id', oi.id,
                'product_id', oi.product_id,
                'name', oi.name_snapshot,
                'price', oi.price_snapshot,
                'qty', oi.qty,
                'item_status', oi.item_status
              )) FROM order_items oi WHERE oi.order_id = o.id AND oi.seller_id = ?) as items
       FROM order_items oi
       JOIN orders o ON oi.order_id = o.id
       ${where}
       ORDER BY o.placed_at DESC
       LIMIT ? OFFSET ?`,
      [...params, req.user.id, limitNum, offset]
    );

    res.json({
      ok: true,
      data: {
        orders,
        pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
      },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get orders' },
    });
  }
});

// Update order item status (confirm/ship/deliver)
router.patch('/seller/orders/:orderId/items/:itemId', sellerGuard, async (req, res) => {
  try {
    const { orderId, itemId } = req.params;
    const { item_status } = req.body;

    const validStatuses = ['confirmed', 'shipped', 'delivered', 'cancelled'];
    if (!validStatuses.includes(item_status)) {
      throw { code: 400, message: 'Invalid status' };
    }

    // Verify ownership
    const [items] = await query(
      `SELECT oi.* FROM order_items oi JOIN orders o ON oi.order_id = o.id WHERE oi.id = ? AND oi.order_id = ? AND oi.seller_id = ?`,
      [itemId, orderId, req.user.id]
    );

    if (!items.length) {
      throw { code: 404, message: 'Order item not found' };
    }

    await query(
      `UPDATE order_items SET item_status = ?, updated_at = NOW() WHERE id = ?`,
      [item_status, itemId]
    );

    // Update order status if all items have same status
    const [allItems] = await query(`SELECT item_status FROM order_items WHERE order_id = ?`, [orderId]);
    const allSame = allItems.every(i => i.item_status === item_status);

    if (allSame) {
      await query(`UPDATE orders SET status = ?, updated_at = NOW() WHERE id = ?`, [item_status, orderId]);
    }

    // Create notification for buyer
    const [orders] = await query(`SELECT buyer_id FROM orders WHERE id = ?`, [orderId]);
    if (orders.length) {
      const statusMessages = {
        confirmed: 'Your order has been confirmed',
        shipped: 'Your order has been shipped',
        delivered: 'Your order has been delivered',
        cancelled: 'Your order has been cancelled',
      };
      await query(
        `INSERT INTO notifications (user_id, type, title, body, link)
         VALUES (?, 'order_update', ?, ?, ?)`,
        [orders[0].buyer_id, statusMessages[item_status] || 'Order status updated', `Order status: ${item_status}`, `/buyer/orders/${orderId}`]
      );
    }

    res.json({ ok: true, data: { message: 'Order item status updated' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to update order item' },
    });
  }
});

// Seller analytics
router.get('/seller/analytics', sellerGuard, async (req, res) => {
  try {
    // Sales by day (last 30 days)
    const [dailySales] = await query(
      `SELECT DATE(o.placed_at) as date, SUM(oi.price_snapshot * oi.qty) as sales, COUNT(DISTINCT o.id) as orders
       FROM order_items oi
       JOIN orders o ON oi.order_id = o.id
       WHERE oi.seller_id = ? AND o.placed_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
       GROUP BY DATE(o.placed_at)
       ORDER BY date`,
      [req.user.id]
    );

    // Sales by category
    const [categorySales] = await query(
      `SELECT c.name as category, SUM(oi.price_snapshot * oi.qty) as sales, COUNT(*) as count
       FROM order_items oi
       JOIN products p ON oi.product_id = p.id
       JOIN categories c ON p.category_id = c.id
       JOIN orders o ON oi.order_id = o.id
       WHERE oi.seller_id = ? AND o.payment_status = 'paid'
       GROUP BY c.id, c.name
       ORDER BY sales DESC`,
      [req.user.id]
    );

    // Top products
    const [topProducts] = await query(
      `SELECT p.id, p.name, p.image, SUM(oi.qty) as units_sold, SUM(oi.price_snapshot * oi.qty) as revenue
       FROM order_items oi
       JOIN products p ON oi.product_id = p.id
       JOIN orders o ON oi.order_id = o.id
       WHERE oi.seller_id = ? AND o.payment_status = 'paid'
       GROUP BY p.id, p.name, p.image
       ORDER BY revenue DESC
       LIMIT 10`,
      [req.user.id]
    );

    res.json({
      ok: true,
      data: { dailySales, categorySales, topProducts },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get analytics' },
    });
  }
});

// Seller profile
router.get('/seller/profile', sellerGuard, async (req, res) => {
  try {
    const [profiles] = await query(
      `SELECT sp.*, u.name, u.email, u.phone, u.avatar_url
       FROM seller_profiles sp
       JOIN users u ON sp.user_id = u.id
       WHERE sp.user_id = ?`,
      [req.user.id]
    );

    if (!profiles.length) {
      throw { code: 404, message: 'Seller profile not found' };
    }

    res.json({ ok: true, data: { profile: profiles[0] } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get profile' },
    });
  }
});

router.put('/seller/profile', sellerGuard, async (req, res) => {
  try {
    const { store_name, bio } = req.body;

    await query(
      `UPDATE seller_profiles SET store_name = COALESCE(?, store_name), bio = COALESCE(?, bio), updated_at = NOW() WHERE user_id = ?`,
      [store_name, bio, req.user.id]
    );

    res.json({ ok: true, data: { message: 'Profile updated' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to update profile' },
    });
  }
});

// Seller reviews
router.get('/seller/reviews', sellerGuard, async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(50, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    const [countRows] = await query(
      `SELECT COUNT(*) as total FROM reviews r JOIN products p ON r.product_id = p.id WHERE p.seller_id = ?`,
      [req.user.id]
    );
    const total = countRows[0].total;

    const [reviews] = await query(
      `SELECT r.*, p.name as product_name, u.name as buyer_name
       FROM reviews r
       JOIN products p ON r.product_id = p.id
       JOIN users u ON r.buyer_id = u.id
       WHERE p.seller_id = ?
       ORDER BY r.created_at DESC
       LIMIT ? OFFSET ?`,
      [req.user.id, limitNum, offset]
    );

    res.json({
      ok: true,
      data: {
        reviews,
        pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
      },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get reviews' },
    });
  }
});

export default router;