import { query } from '../config/db.js';
import { errorHandler } from '../middleware/error.js';

export const getMe = async (req, res) => {
  try {
    if (!req.user) {
      throw new errorHandler.HttpError(401, 'Not authenticated');
    }

    const [users] = await query(
      `SELECT id, name, email, role, status, university_id, department, phone, avatar_url, email_verified, created_at FROM users WHERE id = ?`,
      [req.user.id]
    );

    if (!users.length) {
      throw new errorHandler.HttpError(404, 'User not found');
    }

    res.json({
      ok: true,
      data: {
        user: {
          id: users[0].id,
          name: users[0].name,
          email: users[0].email,
          role: users[0].role,
          status: users[0].status,
          university_id: users[0].university_id,
          department: users[0].department,
          phone: users[0].phone,
          avatar_url: users[0].avatar_url,
          email_verified: users[0].email_verified,
          created_at: users[0].created_at,
        },
      },
    });
  } catch (error) {
    if (error.code) {
      return res.status(error.code).json({
        ok: false,
        error: { code: error.code, message: error.message, fields: error.fields },
      });
    }
    next(error);
  }
};

export const getProfile = async (req, res) => {
  try {
    const { userId } = req.params;

    const [users] = await query(
      `SELECT id, name, email, role, status, university_id, department, phone, avatar_url, email_verified FROM users WHERE id = ?`,
      [userId]
    );

    if (!users.length) {
      throw new errorHandler.HttpError(404, 'User not found');
    }

    // Get seller profile if seller
    let sellerProfile = null;
    if (users[0].role === 'seller') {
      const [profiles] = await query(
        `SELECT * FROM seller_profiles WHERE user_id = ?`,
        [userId]
      );
      if (profiles.length) {
        sellerProfile = profiles[0];
      }
    }

    res.json({
      ok: true,
      data: {
        user: {
          id: users[0].id,
          name: users[0].name,
          email: users[0].email,
          role: users[0].role,
          status: users[0].status,
          university_id: users[0].university_id,
          department: users[0].department,
          phone: users[0].phone,
          avatar_url: users[0].avatar_url,
        },
        sellerProfile,
      },
    });
  } catch (error) {
    if (error.code) {
      return res.status(error.code).json({
        ok: false,
        error: { code: error.code, message: error.message, fields: error.fields },
      });
    }
    next(error);
  }
};

export const updateProfile = async (req, res) => {
  try {
    if (!req.user) {
      throw new errorHandler.HttpError(401, 'Not authenticated');
    }

    const { name, email, department, phone, bio } = req.body;

    // Check if email is being changed and if it's valid
    if (email) {
      const domain = email.split('@')[1];
      const allowedDomains = env.email.allowedDomains;
      const allowEdu = env.email.allowEduDomains;

      let isValidDomain = allowedDomains.includes(domain);
      if (!isValidDomain && allowEdu) {
        isValidDomain = /^.*\.edu(\.bd)?$/i.test(domain);
      }

      if (!isValidDomain) {
        throw new errorHandler.HttpError(400, 'Invalid email domain', { email });
      }
    }

    // Update user
    await query(
      `UPDATE users SET name = COALESCE(?, name), department = COALESCE(?, department), phone = COALESCE(?, phone), email = COALESCE(?, email), updated_at = NOW() WHERE id = ?`,
      [name, department, phone, email, req.user.id]
    );

    // Update seller profile if seller
    if (req.user.role === 'seller') {
      await query(
        `UPDATE seller_profiles SET store_name = COALESCE((SELECT store_name FROM seller_profiles WHERE user_id = ?), ''), bio = COALESCE(?, bio), updated_at = NOW() WHERE user_id = ?`,
        [req.user.id, bio, req.user.id]
      );
    }

    res.json({
      ok: true,
      data: { message: 'Profile updated successfully' },
    });
  } catch (error) {
    if (error.code) {
      return res.status(error.code).json({
        ok: false,
        error: { code: error.code, message: error.message, fields: error.fields },
      });
    }
    next(error);
  }
};

export async function uploadAvatar(req, res) {
  try {
    if (!req.user) {
      throw new errorHandler.HttpError(401, 'Not authenticated');
    }

    // multer handles file upload, req.file has the path
    if (!req.file) {
      throw new errorHandler.HttpError(400, 'No file uploaded');
    }

    // Store relative path in DB
    const avatarUrl = `/uploads/${req.file.filename}`;

    await query(
      `UPDATE users SET avatar_url = ? WHERE id = ?`,
      [avatarUrl, req.user.id]
    );

    res.json({
      ok: true,
      data: { avatarUrl },
    });
  } catch (error) {
    if (error.code) {
      return res.status(error.code).json({
        ok: false,
        error: { code: error.code, message: error.message, fields: error.fields },
      });
    }
    next(error);
  }
}