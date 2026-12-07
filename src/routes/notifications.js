import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { query } from '../config/db.js';

const router = Router();

// Get notifications
router.get('/notifications', auth, async (req, res) => {
  try {
    const { page = 1, limit = 20, unread } = req.query;
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(50, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    let where = 'WHERE n.user_id = ?';
    const params = [req.user.id];

    if (unread === 'true') {
      where += ' AND n.read_at IS NULL';
    }

    const [countRows] = await query(
      `SELECT COUNT(*) as total FROM notifications n ${where}`,
      params
    );
    const total = countRows[0].total;

    const [notifications] = await query(
      `SELECT * FROM notifications n ${where} ORDER BY n.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.json({
      ok: true,
      data: {
        notifications,
        pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
      },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get notifications' },
    });
  }
});

// Mark notification as read
router.patch('/notifications/:id/read', auth, async (req, res) => {
  try {
    const { id } = req.params;

    const [result] = await query(
      `UPDATE notifications SET read_at = NOW() WHERE id = ? AND user_id = ?`,
      [id, req.user.id]
    );

    if (result.affectedRows === 0) {
      throw { code: 404, message: 'Notification not found' };
    }

    res.json({ ok: true, data: { message: 'Marked as read' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to mark as read' },
    });
  }
});

// Mark all as read
router.patch('/notifications/read-all', auth, async (req, res) => {
  try {
    await query(
      `UPDATE notifications SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL`,
      [req.user.id]
    );

    res.json({ ok: true, data: { message: 'All notifications marked as read' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to mark all as read' },
    });
  }
});

export default router;