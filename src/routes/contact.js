import { Router } from 'express';
import { auth, optionalAuth } from '../middleware/auth.js';
import { query } from '../config/db.js';

const router = Router();

// Submit contact form
router.post('/contact', optionalAuth, async (req, res) => {
  try {
    const { name, email, subject, body } = req.body;

    if (!name || !email || !subject || !body) {
      throw { code: 400, message: 'All fields are required' };
    }

    await query(
      `INSERT INTO contact_messages (name, email, subject, body) VALUES (?, ?, ?, ?)`,
      [name, email, subject, body]
    );

    res.json({ ok: true, data: { message: 'Message sent successfully' } });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to send message' },
    });
  }
});

export default router;