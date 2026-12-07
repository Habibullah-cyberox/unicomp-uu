import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { query } from '../config/db.js';

const router = Router();

// Get user's tickets
router.get('/tickets', auth, async (req, res) => {
  try {
    const { page = 1, limit = 20, status } = req.query;
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(50, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    let where = 'WHERE t.user_id = ?';
    const params = [req.user.id];

    if (status) {
      where += ' AND t.status = ?';
      params.push(status);
    }

    const [countRows] = await query(
      `SELECT COUNT(*) as total FROM support_tickets t ${where}`,
      params
    );
    const total = countRows[0].total;

    const [tickets] = await query(
      `SELECT t.*, u.name as admin_name FROM support_tickets t
       LEFT JOIN users u ON t.assigned_admin_id = u.id
       ${where}
       ORDER BY t.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.json({
      ok: true,
      data: {
        tickets,
        pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
      },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get tickets' },
    });
  }
});

// Get single ticket with replies
router.get('/tickets/:id', auth, async (req, res) => {
  try {
    const { id } = req.params;

    const [tickets] = await query(
      `SELECT t.*, u.name as admin_name FROM support_tickets t
       LEFT JOIN users u ON t.assigned_admin_id = u.id
       WHERE t.id = ? AND t.user_id = ?`,
      [id, req.user.id]
    );

    if (!tickets.length) {
      throw { code: 404, message: 'Ticket not found' };
    }

    const [replies] = await query(
      `SELECT tr.*, u.name as sender_name, u.role as sender_role
       FROM ticket_replies tr
       JOIN users u ON tr.sender_id = u.id
       WHERE tr.ticket_id = ?
       ORDER BY tr.created_at ASC`,
      [id]
    );

    res.json({ ok: true, data: { ticket: tickets[0], replies } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get ticket' },
    });
  }
});

// Create ticket
router.post('/tickets', auth, async (req, res) => {
  try {
    const { subject, category, priority, body } = req.body;

    if (!subject || !category || !body) {
      throw { code: 400, message: 'Subject, category, and body are required' };
    }

    const [result] = await query(
      `INSERT INTO support_tickets (user_id, subject, category, priority, status)
       VALUES (?, ?, ?, ?, 'open')`,
      [req.user.id, subject, category, priority || 'medium']
    );

    // Add initial reply
    await query(
      `INSERT INTO ticket_replies (ticket_id, sender_id, body) VALUES (?, ?, ?)`,
      [result.insertId, req.user.id, body]
    );

    res.json({
      ok: true,
      data: { message: 'Ticket created', ticketId: result.insertId },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to create ticket' },
    });
  }
});

// Reply to ticket
router.post('/tickets/:id/replies', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const { body } = req.body;

    if (!body || !body.trim()) {
      throw { code: 400, message: 'Reply cannot be empty' };
    }

    const [tickets] = await query(
      `SELECT * FROM support_tickets WHERE id = ? AND user_id = ?`,
      [id, req.user.id]
    );

    if (!tickets.length) {
      throw { code: 404, message: 'Ticket not found' };
    }

    await query(
      `INSERT INTO ticket_replies (ticket_id, sender_id, body) VALUES (?, ?, ?)`,
      [id, req.user.id, body.trim()]
    );

    // Update ticket status if it was open
    if (tickets[0].status === 'open') {
      await query(
        `UPDATE support_tickets SET status = 'in_progress', updated_at = NOW() WHERE id = ?`,
        [id]
      );
    }

    res.json({ ok: true, data: { message: 'Reply sent' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to send reply' },
    });
  }
});

export default router;