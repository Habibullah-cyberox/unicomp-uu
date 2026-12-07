import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { query } from '../config/db.js';

const router = Router();

// Get all addresses
router.get('/addresses', auth, async (req, res) => {
  try {
    const [addresses] = await query(
      `SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC`,
      [req.user.id]
    );

    res.json({ ok: true, data: { addresses } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get addresses' },
    });
  }
});

// Get single address
router.get('/addresses/:id', auth, async (req, res) => {
  try {
    const { id } = req.params;

    const [addresses] = await query(
      `SELECT * FROM addresses WHERE id = ? AND user_id = ?`,
      [id, req.user.id]
    );

    if (!addresses.length) {
      throw { code: 404, message: 'Address not found' };
    }

    res.json({ ok: true, data: { address: addresses[0] } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get address' },
    });
  }
});

// Create address
router.post('/addresses', auth, async (req, res) => {
  try {
    const { label, full_name, phone, line1, campus_point, city, is_default } = req.body;

    // If setting as default, unset other defaults
    if (is_default) {
      await query(
        `UPDATE addresses SET is_default = 0 WHERE user_id = ?`,
        [req.user.id]
      );
    }

    const [result] = await query(
      `INSERT INTO addresses (user_id, label, full_name, phone, line1, campus_point, city, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.user.id, label, full_name, phone, line1, campus_point, city || 'Dhaka', is_default ? 1 : 0]
    );

    res.json({
      ok: true,
      data: { message: 'Address created', addressId: result.insertId },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to create address' },
    });
  }
});

// Update address
router.put('/addresses/:id', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const { label, full_name, phone, line1, campus_point, city, is_default } = req.body;

    // Verify ownership
    const [addresses] = await query(
      `SELECT id FROM addresses WHERE id = ? AND user_id = ?`,
      [id, req.user.id]
    );

    if (!addresses.length) {
      throw { code: 404, message: 'Address not found' };
    }

    // If setting as default, unset other defaults
    if (is_default) {
      await query(
        `UPDATE addresses SET is_default = 0 WHERE user_id = ?`,
        [req.user.id]
      );
    }

    await query(
      `UPDATE addresses SET
         label = COALESCE(?, label),
         full_name = COALESCE(?, full_name),
         phone = COALESCE(?, phone),
         line1 = COALESCE(?, line1),
         campus_point = COALESCE(?, campus_point),
         city = COALESCE(?, city),
         is_default = COALESCE(?, is_default),
         updated_at = NOW()
       WHERE id = ?`,
      [label, full_name, phone, line1, campus_point, city, is_default ? 1 : 0, id]
    );

    res.json({ ok: true, data: { message: 'Address updated' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to update address' },
    });
  }
});

// Delete address
router.delete('/addresses/:id', auth, async (req, res) => {
  try {
    const { id } = req.params;

    const [addresses] = await query(
      `SELECT id FROM addresses WHERE id = ? AND user_id = ?`,
      [id, req.user.id]
    );

    if (!addresses.length) {
      throw { code: 404, message: 'Address not found' };
    }

    await query(`DELETE FROM addresses WHERE id = ?`, [id]);

    res.json({ ok: true, data: { message: 'Address deleted' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to delete address' },
    });
  }
});

// Set default address
router.patch('/addresses/:id/default', auth, async (req, res) => {
  try {
    const { id } = req.params;

    const [addresses] = await query(
      `SELECT id FROM addresses WHERE id = ? AND user_id = ?`,
      [id, req.user.id]
    );

    if (!addresses.length) {
      throw { code: 404, message: 'Address not found' };
    }

    await query(
      `UPDATE addresses SET is_default = 0 WHERE user_id = ?`,
      [req.user.id]
    );

    await query(
      `UPDATE addresses SET is_default = 1, updated_at = NOW() WHERE id = ?`,
      [id]
    );

    res.json({ ok: true, data: { message: 'Default address set' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to set default address' },
    });
  }
});

export default router;