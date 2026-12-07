import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { query } from '../config/db.js';
import crypto from 'crypto';

const router = Router();

// Admin middleware
const adminGuard = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ ok: false, error: { code: 'FORBIDDEN', message: 'Admin access required' } });
  }
  next();
};

// Log admin action
async function logAdminAction(adminId, action, entity, entityId, meta, ip) {
  try {
    await query(
      `INSERT INTO audit_logs (actor_id, action, entity, entity_id, meta, ip) VALUES (?, ?, ?, ?, ?, ?)`,
      [adminId, action, entity, entityId, JSON.stringify(meta), ip]
    );
  } catch (e) {
    console.error('Failed to log admin action:', e);
  }
}

// Admin overview
router.get('/admin/overview', adminGuard, async (req, res) => {
  try {
    const [users] = await query(`SELECT COUNT(*) as total FROM users`);
    const [products] = await query(`SELECT COUNT(*) as total FROM products`);
    const [orders] = await query(`SELECT COUNT(*) as total FROM orders`);
    const [revenue] = await query(`SELECT COALESCE(SUM(total), 0) as total FROM orders WHERE payment_status = 'paid'`);
    const [pendingSellers] = await query(`SELECT COUNT(*) as total FROM seller_profiles WHERE verification_status = 'pending'`);

    res.json({
      ok: true,
      data: {
        totalUsers: users[0].total,
        totalProducts: products[0].total,
        totalOrders: orders[0].total,
        totalRevenue: revenue[0].total,
        pendingSellers: pendingSellers[0].total,
      },
    });
  } catch (error) {
    res.status(500).json({ ok: false, error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to get overview' } });
  }
});

// User management
router.get('/admin/users', adminGuard, async (req, res) => {
  try {
    const { page = 1, limit = 20, role, status, q } = req.query;
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(50, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    let where = 'WHERE 1=1';
    const params = [];

    if (role) { where += ' AND role = ?'; params.push(role); }
    if (status) { where += ' AND status = ?'; params.push(status); }
    if (q) { where += ' AND (name LIKE ? OR email LIKE ?)'; params.push(`%${q}%`, `%${q}%`); }

    const [countRows] = await query(`SELECT COUNT(*) as total FROM users ${where}`, params);
    const total = countRows[0].total;

    const [users] = await query(
      `SELECT id, name, email, role, status, university_id, department, phone, email_verified, created_at FROM users ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.json({ ok: true, data: { users, pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) } } });
  } catch (error) {
    res.status(500).json({ ok: false, error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to get users' } });
  }
});

// Update user (approve seller, suspend, change role, etc)
router.patch('/admin/users/:id', adminGuard, async (req, res) => {
  try {
    const { id } = req.params;
    const { status, role } = req.body;

    const [users] = await query(`SELECT * FROM users WHERE id = ?`, [id]);
    if (!users.length) throw { code: 404, message: 'User not found' };

    const updates = [];
    const params = [];

    if (status !== undefined) { updates.push('status = ?'); params.push(status); }
    if (role !== undefined) { updates.push('role = ?'); params.push(role); }

    if (updates.length === 0) throw { code: 400, message: 'No fields to update' };

    params.push(id);
    await query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);

    await logAdminAction(req.user.id, 'update_user', 'user', id, { status, role }, req.ip);

    res.json({ ok: true, data: { message: 'User updated' } });
  } catch (error) {
    res.status(error.code || 500).json({ ok: false, error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to update user' } });
  }
});

// Product moderation
router.get('/admin/products', adminGuard, async (req, res) => {
  try {
    const { page = 1, limit = 20, status, category, q } = req.query;
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(50, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    let where = 'WHERE 1=1';
    const params = [];

    if (status) { where += ' AND p.status = ?'; params.push(status); }
    if (category) { where += ' AND p.category_id = ?'; params.push(category); }
    if (q) { where += ' AND (p.name LIKE ? OR p.description LIKE ?)'; params.push(`%${q}%`, `%${q}%`); }

    const [countRows] = await query(`SELECT COUNT(*) as total FROM products p ${where}`, params);
    const total = countRows[0].total;

    const [products] = await query(
      `SELECT p.*, s.store_name as seller_store FROM products p LEFT JOIN seller_profiles sp ON p.seller_id = sp.user_id LEFT JOIN users s ON p.seller_id = s.id ${where} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.json({ ok: true, data: { products, pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) } } });
  } catch (error) {
    res.status(500).json({ ok: false, error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to get products' } });
  }
});

// Moderate product (approve/reject/archive)
router.patch('/admin/products/:id', adminGuard, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const validStatuses = ['pending', 'active', 'rejected', 'archived'];
    if (!validStatuses.includes(status)) throw { code: 400, message: 'Invalid status' };

    const [products] = await query(`SELECT * FROM products WHERE id = ?`, [id]);
    if (!products.length) throw { code: 404, message: 'Product not found' };

    await query(`UPDATE products SET status = ?, updated_at = NOW() WHERE id = ?`, [status, id]);
    await logAdminAction(req.user.id, 'moderate_product', 'product', id, { status }, req.ip);

    res.json({ ok: true, data: { message: `Product ${status}` } });
  } catch (error) {
    res.status(error.code || 500).json({ ok: false, error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to moderate product' } });
  }
});

// Order management
router.get('/admin/orders', adminGuard, async (req, res) => {
  try {
    const { page = 1, limit = 20, status, paymentStatus, q } = req.query;
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(50, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    let where = 'WHERE 1=1';
    const params = [];

    if (status) { where += ' AND o.status = ?'; params.push(status); }
    if (paymentStatus) { where += ' AND o.payment_status = ?'; params.push(paymentStatus); }
    if (q) { where += ' AND (o.order_no LIKE ? OR u.name LIKE ?)'; params.push(`%${q}%`, `%${q}%`); }

    const [countRows] = await query(`SELECT COUNT(*) as total FROM orders o JOIN users u ON o.buyer_id = u.id ${where}`, params);
    const total = countRows[0].total;

    const [orders] = await query(
      `SELECT o.*, u.name as buyer_name FROM orders o JOIN users u ON o.buyer_id = u.id ${where} ORDER BY o.placed_at DESC LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.json({ ok: true, data: { orders, pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) } } });
  } catch (error) {
    res.status(500).json({ ok: false, error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to get orders' } });
  }
});

// Override order status
router.patch('/admin/orders/:id', adminGuard, async (req, res) => {
  try {
    const { id } = req.params;
    const { status, payment_status } = req.body;

    const [orders] = await query(`SELECT * FROM orders WHERE id = ?`, [id]);
    if (!orders.length) throw { code: 404, message: 'Order not found' };

    const updates = [];
    const params = [];

    if (status !== undefined) { updates.push('status = ?'); params.push(status); }
    if (payment_status !== undefined) { updates.push('payment_status = ?'); params.push(payment_status); }

    if (updates.length === 0) throw { code: 400, message: 'No fields to update' };

    params.push(id);
    await query(`UPDATE orders SET ${updates.join(', ')} WHERE id = ?`, params);
    await logAdminAction(req.user.id, 'update_order', 'order', id, { status, payment_status }, req.ip);

    res.json({ ok: true, data: { message: 'Order updated' } });
  } catch (error) {
    res.status(error.code || 500).json({ ok: false, error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to update order' } });
  }
});

// Categories CRUD
router.get('/admin/categories', adminGuard, async (req, res) => {
  try {
    const [categories] = await query(`SELECT * FROM categories ORDER BY sort_order, name`);
    res.json({ ok: true, data: { categories } });
  } catch (error) {
    res.status(500).json({ ok: false, error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to get categories' } });
  }
});

router.post('/admin/categories', adminGuard, async (req, res) => {
  try {
    const { name, slug, image, parent_id, is_active, sort_order } = req.body;

    if (!name || !slug) throw { code: 400, message: 'Name and slug required' };

    const [result] = await query(
      `INSERT INTO categories (name, slug, image, parent_id, is_active, sort_order) VALUES (?, ?, ?, ?, ?, ?)`,
      [name, slug, image, parent_id, is_active ? 1 : 0, sort_order || 0]
    );

    await logAdminAction(req.user.id, 'create_category', 'category', result.insertId, { name, slug }, req.ip);
    res.json({ ok: true, data: { message: 'Category created', categoryId: result.insertId } });
  } catch (error) {
    res.status(error.code || 500).json({ ok: false, error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to create category' } });
  }
});

router.put('/admin/categories/:id', adminGuard, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, slug, image, parent_id, is_active, sort_order } = req.body;

    await query(
      `UPDATE categories SET name = COALESCE(?, name), slug = COALESCE(?, slug), image = COALESCE(?, image), parent_id = COALESCE(?, parent_id), is_active = COALESCE(?, is_active), sort_order = COALESCE(?, sort_order) WHERE id = ?`,
      [name, slug, image, parent_id, is_active ? 1 : 0, sort_order, id]
    );

    await logAdminAction(req.user.id, 'update_category', 'category', id, { name, slug }, req.ip);
    res.json({ ok: true, data: { message: 'Category updated' } });
  } catch (error) {
    res.status(error.code || 500).json({ ok: false, error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to update category' } });
  }
});

router.delete('/admin/categories/:id', adminGuard, async (req, res) => {
  try {
    const { id } = req.params;
    await query(`DELETE FROM categories WHERE id = ?`, [id]);
    await logAdminAction(req.user.id, 'delete_category', 'category', id, {}, req.ip);
    res.json({ ok: true, data: { message: 'Category deleted' } });
  } catch (error) {
    res.status(error.code || 500).json({ ok: false, error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to delete category' } });
  }
});

// Reviews moderation
router.get('/admin/reviews', adminGuard, async (req, res) => {
  try {
    const { page = 1, limit = 20, status, q } = req.query;
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(50, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    let where = 'WHERE 1=1';
    const params = [];

    if (status) { where += ' AND r.status = ?'; params.push(status); }
    if (q) { where += ' AND (r.title LIKE ? OR r.body LIKE ?)'; params.push(`%${q}%`, `%${q}%`); }

    const [countRows] = await query(`SELECT COUNT(*) as total FROM reviews r ${where}`, params);
    const total = countRows[0].total;

    const [reviews] = await query(
      `SELECT r.*, p.name as product_name, u.name as buyer_name FROM reviews r JOIN products p ON r.product_id = p.id JOIN users u ON r.buyer_id = u.id ${where} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.json({ ok: true, data: { reviews, pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) } } });
  } catch (error) {
    res.status(500).json({ ok: false, error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to get reviews' } });
  }
});

router.patch('/admin/reviews/:id', adminGuard, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const validStatuses = ['pending', 'published', 'hidden'];
    if (!validStatuses.includes(status)) throw { code: 400, message: 'Invalid status' };

    await query(`UPDATE reviews SET status = ?, updated_at = NOW() WHERE id = ?`, [status, id]);
    await logAdminAction(req.user.id, 'moderate_review', 'review', id, { status }, req.ip);

    // Update product rating
    const [reviews] = await query(`SELECT product_id FROM reviews WHERE id = ?`, [id]);
    if (reviews.length) {
      await query(
        `UPDATE products SET rating_avg = (SELECT AVG(rating) FROM reviews WHERE product_id = ? AND status = 'published'), review_count = (SELECT COUNT(*) FROM reviews WHERE product_id = ? AND status = 'published') WHERE id = ?`,
        [reviews[0].product_id, reviews[0].product_id, reviews[0].product_id]
      );
    }

    res.json({ ok: true, data: { message: `Review ${status}` } });
  } catch (error) {
    res.status(error.code || 500).json({ ok: false, error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to moderate review' } });
  }
});

// Support tickets
router.get('/admin/tickets', adminGuard, async (req, res) => {
  try {
    const { page = 1, limit = 20, status, priority, q } = req.query;
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(50, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    let where = 'WHERE 1=1';
    const params = [];

    if (status) { where += ' AND t.status = ?'; params.push(status); }
    if (priority) { where += ' AND t.priority = ?'; params.push(priority); }
    if (q) { where += ' AND (t.subject LIKE ? OR u.name LIKE ?)'; params.push(`%${q}%`, `%${q}%`); }

    const [countRows] = await query(`SELECT COUNT(*) as total FROM support_tickets t JOIN users u ON t.user_id = u.id ${where}`, params);
    const total = countRows[0].total;

    const [tickets] = await query(
      `SELECT t.*, u.name as user_name, u.email as user_email, a.name as admin_name FROM support_tickets t JOIN users u ON t.user_id = u.id LEFT JOIN users a ON t.assigned_admin_id = a.id ${where} ORDER BY t.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.json({ ok: true, data: { tickets, pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) } } });
  } catch (error) {
    res.status(500).json({ ok: false, error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to get tickets' } });
  }
});

router.post('/admin/tickets/:id/replies', adminGuard, async (req, res) => {
  try {
    const { id } = req.params;
    const { body } = req.body;

    if (!body || !body.trim()) throw { code: 400, message: 'Reply cannot be empty' };

    const [tickets] = await query(`SELECT * FROM support_tickets WHERE id = ?`, [id]);
    if (!tickets.length) throw { code: 404, message: 'Ticket not found' };

    await query(`INSERT INTO ticket_replies (ticket_id, sender_id, body) VALUES (?, ?, ?)`, [id, req.user.id, body.trim()]);
    await query(`UPDATE support_tickets SET status = 'in_progress', assigned_admin_id = ?, updated_at = NOW() WHERE id = ?`, [req.user.id, id]);
    await logAdminAction(req.user.id, 'reply_ticket', 'ticket', id, { body }, req.ip);

    res.json({ ok: true, data: { message: 'Reply sent' } });
  } catch (error) {
    res.status(error.code || 500).json({ ok: false, error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to reply' } });
  }
});

router.patch('/admin/tickets/:id/status', adminGuard, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const validStatuses = ['open', 'in_progress', 'resolved', 'closed'];
    if (!validStatuses.includes(status)) throw { code: 400, message: 'Invalid status' };

    await query(`UPDATE support_tickets SET status = ?, updated_at = NOW() WHERE id = ?`, [status, id]);
    await logAdminAction(req.user.id, 'update_ticket_status', 'ticket', id, { status }, req.ip);

    res.json({ ok: true, data: { message: `Ticket ${status}` } });
  } catch (error) {
    res.status(error.code || 500).json({ ok: false, error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to update ticket' } });
  }
});

// Reports
router.get('/admin/reports', adminGuard, async (req, res) => {
  try {
    const { type, startDate, endDate } = req.query;

    // Sales over time
    const [sales] = await query(
      `SELECT DATE(o.placed_at) as date, SUM(o.total) as revenue, COUNT(*) as orders
       FROM orders o
       WHERE o.placed_at >= COALESCE(?, DATE_SUB(NOW(), INTERVAL 30 DAY)) AND o.placed_at <= COALESCE(?, NOW())
       GROUP BY DATE(o.placed_at)
       ORDER BY date`,
      [startDate, endDate]
    );

    // Top categories
    const [categories] = await query(
      `SELECT c.name as category, SUM(oi.price_snapshot * oi.qty) as revenue, COUNT(*) as orders
       FROM order_items oi
       JOIN products p ON oi.product_id = p.id
       JOIN categories c ON p.category_id = c.id
       JOIN orders o ON oi.order_id = o.id
       WHERE o.placed_at >= COALESCE(?, DATE_SUB(NOW(), INTERVAL 30 DAY)) AND o.placed_at <= COALESCE(?, NOW())
       GROUP BY c.id, c.name
       ORDER BY revenue DESC`,
      [startDate, endDate]
    );

    // Top sellers
    const [sellers] = await query(
      `SELECT s.store_name as seller, SUM(oi.price_snapshot * oi.qty) as revenue, COUNT(DISTINCT o.id) as orders
       FROM order_items oi
       JOIN seller_profiles s ON oi.seller_id = s.user_id
       JOIN orders o ON oi.order_id = o.id
       WHERE o.placed_at >= COALESCE(?, DATE_SUB(NOW(), INTERVAL 30 DAY)) AND o.placed_at <= COALESCE(?, NOW())
       GROUP BY s.user_id, s.store_name
       ORDER BY revenue DESC
       LIMIT 10`,
      [startDate, endDate]
    );

    res.json({ ok: true, data: { sales, categories, sellers } });
  } catch (error) {
    res.status(500).json({ ok: false, error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to get reports' } });
  }
});

// Settings
router.get('/admin/settings', adminGuard, async (req, res) => {
  try {
    const [settings] = await query(`SELECT * FROM settings`);
    res.json({ ok: true, data: { settings } });
  } catch (error) {
    res.status(500).json({ ok: false, error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to get settings' } });
  }
});

router.put('/admin/settings', adminGuard, async (req, res) => {
  try {
    const { key, value } = req.body;

    if (!key || value === undefined) throw { code: 400, message: 'Key and value required' };

    await query(`INSERT INTO settings (\`key\`, \`value\`) VALUES (?, ?) ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`)`, [key, JSON.stringify(value)]);
    await logAdminAction(req.user.id, 'update_settings', 'setting', 0, { key, value }, req.ip);

    res.json({ ok: true, data: { message: 'Setting updated' } });
  } catch (error) {
    res.status(error.code || 500).json({ ok: false, error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to update setting' } });
  }
});

// Audit logs
router.get('/admin/audit-logs', adminGuard, async (req, res) => {
  try {
    const { page = 1, limit = 50, action, entity, q } = req.query;
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    let where = 'WHERE 1=1';
    const params = [];

    if (action) { where += ' AND al.action = ?'; params.push(action); }
    if (entity) { where += ' AND al.entity = ?'; params.push(entity); }
    if (q) { where += ' AND (al.action LIKE ? OR al.entity LIKE ?)'; params.push(`%${q}%`, `%${q}%`); }

    const [countRows] = await query(`SELECT COUNT(*) as total FROM audit_logs al ${where}`, params);
    const total = countRows[0].total;

    const [logs] = await query(
      `SELECT al.*, u.name as actor_name FROM audit_logs al LEFT JOIN users u ON al.actor_id = u.id ${where} ORDER BY al.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.json({ ok: true, data: { logs, pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) } } });
  } catch (error) {
    res.status(500).json({ ok: false, error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to get audit logs' } });
  }
});

export default router;