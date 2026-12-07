import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { query } from '../config/db.js';

const router = Router();

// Get conversations
router.get('/conversations', auth, async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(50, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    let where = '';
    if (req.user.role === 'buyer') {
      where = 'WHERE c.buyer_id = ?';
    } else if (req.user.role === 'seller') {
      where = 'WHERE c.seller_id = ?';
    }

    const params = [req.user.id];
    const [countRows] = await query(
      `SELECT COUNT(*) as total FROM conversations c ${where}`,
      params
    );
    const total = countRows[0].total;

    const [conversations] = await query(
      `SELECT c.*,
              u.name as other_name,
              u.avatar_url as other_avatar,
              (SELECT body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) as last_message,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.read_at IS NULL AND m.sender_id != ?) as unread_count
       FROM conversations c
       JOIN users u ON (u.id = CASE WHEN c.buyer_id = ? THEN c.seller_id ELSE c.buyer_id END)
       ${where}
       ORDER BY c.last_message_at DESC
       LIMIT ? OFFSET ?`,
      [req.user.id, req.user.id, ...params, limitNum, offset]
    );

    res.json({
      ok: true,
      data: {
        conversations,
        pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
      },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get conversations' },
    });
  }
});

// Create or get conversation
router.post('/conversations', auth, async (req, res) => {
  try {
    const { seller_id, product_id } = req.body;

    if (req.user.role !== 'buyer') {
      throw { code: 403, message: 'Only buyers can start conversations' };
    }

    // Check if conversation exists
    let [conversations] = await query(
      `SELECT * FROM conversations WHERE buyer_id = ? AND seller_id = ? AND (product_id = ? OR product_id IS NULL)`,
      [req.user.id, seller_id, product_id]
    );

    if (!conversations.length) {
      // Create new conversation
      const [result] = await query(
        `INSERT INTO conversations (buyer_id, seller_id, product_id) VALUES (?, ?, ?)`,
        [req.user.id, seller_id, product_id || null]
      );

      conversations = [{ id: result.insertId, buyer_id: req.user.id, seller_id, product_id, last_message_at: new Date() }];
    }

    // Get seller info
    const [sellers] = await query(
      `SELECT name, avatar_url FROM users WHERE id = ?`,
      [seller_id]
    );

    res.json({
      ok: true,
      data: {
        conversation: {
          ...conversations[0],
          other_name: sellers[0]?.name,
          other_avatar: sellers[0]?.avatar_url,
        },
      },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to create conversation' },
    });
  }
});

// Get messages for a conversation
router.get('/conversations/:id/messages', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const { after } = req.query; // For polling
    const { page = 1, limit = 50 } = req.query;
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit)));
    const offset = (pageNum - 1) * limitNum;

    // Verify user is part of this conversation
    const [conversations] = await query(
      `SELECT * FROM conversations WHERE id = ? AND (buyer_id = ? OR seller_id = ?)`,
      [id, req.user.id, req.user.id]
    );

    if (!conversations.length) {
      throw { code: 404, message: 'Conversation not found' };
    }

    let where = 'WHERE m.conversation_id = ?';
    const params = [id];

    if (after) {
      where += ' AND m.created_at > ?';
      params.push(after);
    }

    const [countRows] = await query(
      `SELECT COUNT(*) as total FROM messages m ${where}`,
      params
    );
    const total = countRows[0].total;

    const [messages] = await query(
      `SELECT m.*, u.name as sender_name, u.avatar_url as sender_avatar
       FROM messages m
       JOIN users u ON m.sender_id = u.id
       ${where}
       ORDER BY m.created_at ${after ? 'ASC' : 'DESC'}
       LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    // Mark messages as read
    if (!after) {
      await query(
        `UPDATE messages SET read_at = NOW() WHERE conversation_id = ? AND sender_id != ? AND read_at IS NULL`,
        [id, req.user.id]
      );
    }

    res.json({
      ok: true,
      data: {
        messages: after ? messages : messages.reverse(), // For polling, keep order; for initial load, reverse
        pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
      },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to get messages' },
    });
  }
});

// Send message
router.post('/conversations/:id/messages', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const { body } = req.body;

    if (!body || !body.trim()) {
      throw { code: 400, message: 'Message cannot be empty' };
    }

    // Verify user is part of this conversation
    const [conversations] = await query(
      `SELECT * FROM conversations WHERE id = ? AND (buyer_id = ? OR seller_id = ?)`,
      [id, req.user.id, req.user.id]
    );

    if (!conversations.length) {
      throw { code: 404, message: 'Conversation not found' };
    }

    const [result] = await query(
      `INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)`,
      [id, req.user.id, body.trim()]
    );

    // Update conversation last_message_at
    await query(
      `UPDATE conversations SET last_message_at = NOW() WHERE id = ?`,
      [id]
    );

    // Create notification for other party
    const otherId = conversations[0].buyer_id === req.user.id ? conversations[0].seller_id : conversations[0].buyer_id;
    await query(
      `INSERT INTO notifications (user_id, type, title, body, link)
       VALUES (?, 'new_message', 'New Message', ?, ?)`,
      [otherId, body.trim(), `/buyer/messages?id=${id}`]
    );

    res.json({
      ok: true,
      data: {
        message: { id: result.insertId, conversation_id: id, sender_id: req.user.id, body, created_at: new Date() },
      },
    });
  } catch (error) {
    res.status(error.code || 500).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to send message' },
    });
  }
});

export default router;