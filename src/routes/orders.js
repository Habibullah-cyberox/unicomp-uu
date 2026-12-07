import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { query, transaction } from '../config/db.js';
import crypto from 'crypto';

const router = Router();

// Generate order number (UC + 5 digits)
function generateOrderNo() {
  const random = Math.floor(10000 + Math.random() * 90000);
  return `UC${random}`;
}

// Create order from cart
router.post('/orders', auth, async (req, res) => {
  try {
    const {
      addressId,
      deliveryMethod,
      paymentMethod,
      notes,
    } = req.body;

    // Get cart items
    const [cartItems] = await query(
      `SELECT ci.*, p.price, p.stock, p.seller_id, p.name
       FROM cart_items ci
       JOIN products p ON ci.product_id = p.id
       WHERE ci.user_id = ?`,
      [req.user.id]
    );

    if (!cartItems.length) {
      throw { code: 400, message: 'Cart is empty' };
    }

    // Get address
    const [addresses] = await query(
      `SELECT * FROM addresses WHERE id = ? AND user_id = ?`,
      [addressId, req.user.id]
    );

    if (!addresses.length) {
      throw { code: 400, message: 'Invalid address' };
    }

    const address = addresses[0];

    // Use transaction for order creation
    const order = await transaction(async (conn) => {
      // Lock product rows and check stock
      for (const item of cartItems) {
        const [product] = await conn.query(
          `SELECT stock FROM products WHERE id = ? FOR UPDATE`,
          [item.product_id]
        );
        if (!product.length || product[0].stock < item.qty) {
          throw { code: 400, message: `Insufficient stock for ${item.name}` };
        }
      }

      // Calculate totals
      const subtotal = cartItems.reduce((sum, item) => sum + item.price * item.qty, 0);
      const deliveryFee = subtotal > 0 && subtotal >= 5000 ? 0 : (subtotal > 0 ? 60 : 0);
      const total = subtotal + deliveryFee;

      // Generate order number
      let orderNo;
      let isUnique = false;
      while (!isUnique) {
        orderNo = generateOrderNo();
        const [existing] = await conn.query(`SELECT id FROM orders WHERE order_no = ?`, [orderNo]);
        if (!existing.length) isUnique = true;
      }

      // Address snapshot
      const addressSnapshot = {
        full_name: address.full_name,
        phone: address.phone,
        line1: address.line1,
        campus_point: address.campus_point,
        city: address.city,
      };

      // Create order
      const [orderResult] = await conn.query(
        `INSERT INTO orders (order_no, buyer_id, address_snapshot, delivery_method, payment_method, payment_status, status, subtotal, delivery_fee, total)
         VALUES (?, ?, ?, ?, ?, 'unpaid', 'pending', ?, ?, ?)`,
        [orderNo, req.user.id, JSON.stringify(addressSnapshot), deliveryMethod, paymentMethod, subtotal, deliveryFee, total]
      );

      const orderId = orderResult.insertId;

      // Create order items and decrement stock
      for (const item of cartItems) {
        await conn.query(
          `INSERT INTO order_items (order_id, product_id, seller_id, name_snapshot, price_snapshot, qty, item_status)
           VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
          [orderId, item.product_id, item.seller_id, item.name, item.price, item.qty]
        );

        // Decrement stock
        await conn.query(
          `UPDATE products SET stock = stock - ?, updated_at = NOW() WHERE id = ?`,
          [item.qty, item.product_id]
        );

        // Create notification for seller
        await conn.query(
          `INSERT INTO notifications (user_id, type, title, body, link)
           VALUES (?, 'new_order', 'New Order', ?, ?)`,
          [item.seller_id, `You have a new order for ${item.name}`, `/seller/orders/${orderNo}`]
        );
      }

      // Clear cart
      await conn.query(`DELETE FROM cart_items WHERE user_id = ?`, [req.user.id]);

      return { orderId, orderNo, subtotal, deliveryFee, total };
    });

    res.json({
      ok: true,
      data: {
        message: 'Order placed successfully',
        orderNo: order.orderNo,
        orderId: order.orderId,
        total: order.total,
      },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to create order' },
    });
  }
});

// Get user orders
router.get('/orders', auth, async (req, res) => {
  try {
    const { page = 1, limit = 10, status } = req.query;
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(50, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    let where = `WHERE o.buyer_id = ?`;
    const params = [req.user.id];

    if (status) {
      where += ` AND o.status = ?`;
      params.push(status);
    }

    const [countRows] = await query(
      `SELECT COUNT(*) as total FROM orders o ${where}`,
      params
    );
    const total = countRows[0].total;

    const [orders] = await query(
      `SELECT o.*,
              (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                'id', oi.id,
                'product_id', oi.product_id,
                'name', oi.name_snapshot,
                'price', oi.price_snapshot,
                'qty', oi.qty,
                'item_status', oi.item_status
              )) FROM order_items oi WHERE oi.order_id = o.id) as items
       FROM orders o
       ${where}
       ORDER BY o.placed_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.json({
      ok: true,
      data: {
        orders,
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
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get orders' },
    });
  }
});

// Get single order
router.get('/orders/:id', auth, async (req, res) => {
  try {
    const { id } = req.params;

    const [orders] = await query(
      `SELECT o.*,
              (SELECT JSON_ARRAYAGG(JSON_OBJECT(
                'id', oi.id,
                'product_id', oi.product_id,
                'name', oi.name_snapshot,
                'price', oi.price_snapshot,
                'qty', oi.qty,
                'item_status', oi.item_status
              )) FROM order_items oi WHERE oi.order_id = o.id) as items
       FROM orders o
       WHERE o.id = ? AND o.buyer_id = ?`,
      [id, req.user.id]
    );

    if (!orders.length) {
      throw { code: 404, message: 'Order not found' };
    }

    res.json({ ok: true, data: { order: orders[0] } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get order' },
    });
  }
});

// Cancel order
router.post('/orders/:id/cancel', auth, async (req, res) => {
  try {
    const { id } = req.params;

    const [orders] = await query(
      `SELECT * FROM orders WHERE id = ? AND buyer_id = ?`,
      [id, req.user.id]
    );

    if (!orders.length) {
      throw { code: 404, message: 'Order not found' };
    }

    const order = orders[0];

    if (!['pending', 'confirmed'].includes(order.status)) {
      throw { code: 400, message: 'Order cannot be cancelled at this stage' };
    }

    await transaction(async (conn) => {
      // Restore stock
      const [items] = await conn.query(
        `SELECT product_id, qty FROM order_items WHERE order_id = ?`,
        [id]
      );

      for (const item of items) {
        await conn.query(
          `UPDATE products SET stock = stock + ?, updated_at = NOW() WHERE id = ?`,
          [item.qty, item.product_id]
        );
      }

      // Update order status
      await conn.query(
        `UPDATE orders SET status = 'cancelled', updated_at = NOW() WHERE id = ?`,
        [id]
      );

      await conn.query(
        `UPDATE order_items SET item_status = 'cancelled', updated_at = NOW() WHERE order_id = ?`,
        [id]
      );
    });

    res.json({ ok: true, data: { message: 'Order cancelled successfully' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to cancel order' },
    });
  }
});

export default router;