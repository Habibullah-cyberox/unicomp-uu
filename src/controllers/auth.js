import bcrypt from 'bcrypt';
import jsonwebtoken from 'jsonwebtoken';
const { sign, verify } = jsonwebtoken;
import { generateCode, hashCode } from '../services/otp.js';
import { verifyOtpCode } from '../services/otp.js';
import { query } from '../config/db.js';
import { errorHandler, HttpError } from '../middleware/error.js';
import { env } from '../config/env.js';

export const register = async (req, res) => {
  try {
    const { name, email, password, role, university_id, department, phone } = req.body;

    // Validate email domain
    const domain = email.split('@')[1];
    const allowedDomains = env.email.allowedDomains;
    const allowEdu = env.email.allowEduDomains;

    let isValidDomain = allowedDomains.includes(domain);
    if (!isValidDomain && allowEdu) {
      isValidDomain = /^.*\.edu(\.bd)?$/i.test(domain);
    }

    if (!isValidDomain) {
      throw { code: 400, message: 'Invalid email domain', fields: { email } };
    }

    // Determine role and status
    const userRole = role === 'seller' ? 'seller' : 'buyer';
    let status = env.email.requireVerification ? 'pending' : 'active';

    // Hash password
    const passwordHash = await bcrypt.hash(password, env.bcryptCost);

    // Create user
    const [result] = await query(
      `INSERT INTO users (name, email, password_hash, role, status, university_id, department, phone, email_verified)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [name, email, passwordHash, userRole, status, university_id || null, department || null, phone || null]
    );

    // Create JWT tokens
    const accessToken = sign(
      { id: result.insertId, email, role: userRole },
      env.jwt.secret,
      { expiresIn: `${env.jwt.accessTtlMin}m` }
    );

    const refreshToken = sign(
      { id: result.insertId, purpose: 'refresh' },
      env.jwt.secret,
      { expiresIn: `${env.jwt.refreshTtlDays}d` }
    );

    res.cookie('access_token', accessToken, {
      httpOnly: env.cookie.secure || env.nodeEnv !== 'production',
      secure: env.cookie.secure || env.nodeEnv === 'production',
      sameSite: env.cookie.sameSite,
      maxAge: 1000 * 60 * env.jwt.accessTtlMin,
    });

    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: env.cookie.secure || env.nodeEnv === 'production',
      sameSite: env.cookie.sameSite,
      maxAge: 1000 * 60 * 60 * 24 * env.jwt.refreshTtlDays,
    });

    res.json({
      ok: true,
      data: {
        user: { id: result.insertId, name, email, role: userRole, status },
        tokens: { accessToken, refreshToken },
      },
    });
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.code).json({
        ok: false,
        error: { code: error.code, message: error.message, fields: error.fields },
      });
    }
    // MySQL errors have error.code like 'ER_MALFORMED_PACKET' - don't use as HTTP status
    return res.status(500).json({
      ok: false,
      error: { code: 'SERVER_ERROR', message: error.message },
    });
  }
};

export const registerSeller = async (req, res) => {
  try {
    const { name, email, password, store_name, bio, main_category_id } = req.body;

    // Check if user already exists
    const [existing] = await query(`SELECT id FROM users WHERE email = ?`, [email]);
    if (existing.length) {
      throw { code: 409, message: 'Email already registered' };
    }

    // Determine role and status
    const userRole = 'seller';
    let status = 'pending';

    const passwordHash = await bcrypt.hash(password, env.bcryptCost);

    // Create user
    const [userResult] = await query(
      `INSERT INTO users (name, email, password_hash, role, status, university_id, department, phone, email_verified)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [name, email, passwordHash, userRole, status, null, null, null]
    );

    // Create seller profile
    await query(
      `INSERT INTO seller_profiles (user_id, store_name, bio, main_category_id, verification_status)
       VALUES (?, ?, ?, ?, 'pending')`,
      [userResult.insertId, store_name || 'UniComp Store', bio || null, main_category_id || 2]
    );

    // Create JWT tokens
    const accessToken = sign(
      { id: userResult.insertId, email, role: userRole },
      env.jwt.secret,
      { expiresIn: `${env.jwt.accessTtlMin}m` }
    );

    const refreshToken = sign(
      { id: userResult.insertId, purpose: 'refresh' },
      env.jwt.secret,
      { expiresIn: `${env.jwt.refreshTtlDays}d` }
    );

    res.cookie('access_token', accessToken, {
      httpOnly: env.cookie.secure || env.nodeEnv !== 'production',
      secure: env.cookie.secure || env.nodeEnv === 'production',
      sameSite: env.cookie.sameSite,
      maxAge: 1000 * 60 * env.jwt.accessTtlMin,
    });

    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: env.cookie.secure || env.nodeEnv === 'production',
      sameSite: env.cookie.sameSite,
      maxAge: 1000 * 60 * 60 * 24 * env.jwt.refreshTtlDays,
    });

    res.json({
      ok: true,
      data: {
        user: { id: userResult.insertId, name, email, role: userRole, status },
        tokens: { accessToken, refreshToken },
      },
    });
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.code).json({
        ok: false,
        error: { code: error.code, message: error.message, fields: error.fields },
      });
    }
    // MySQL errors have error.code like 'ER_MALFORMED_PACKET' - don't use as HTTP status
    return res.status(500).json({
      ok: false,
      error: { code: 'SERVER_ERROR', message: error.message },
    });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password, role } = req.body;

    // Find user
    const [users] = await query(`SELECT * FROM users WHERE email = ?`, [email]);
    if (!users.length) {
      throw { code: 401, message: 'Invalid credentials' };
    }

    const user = users[0];

    // Role check
    if (role && user.role !== role) {
      throw { code: 403, message: `This account is not a ${role === 'seller' ? 'seller' : 'buyer'}` };
    }

    // Verify password
    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      throw { code: 401, message: 'Invalid credentials' };
    }

    // Check status
    if (user.status === 'suspended') {
      throw { code: 403, message: 'Account suspended' };
    }

    if (user.status === 'pending' && user.role === 'seller') {
      throw { code: 403, message: 'Seller account pending approval' };
    }

    // Create JWT tokens
    const accessToken = sign(
      { id: user.id, email: user.email, role: user.role },
      env.jwt.secret,
      { expiresIn: `${env.jwt.accessTtlMin}m` }
    );

    const refreshToken = sign(
      { id: user.id, purpose: 'refresh' },
      env.jwt.secret,
      { expiresIn: `${env.jwt.refreshTtlDays}d` }
    );

    // Store refresh token hash
    const refreshHash = hashCode(refreshToken);
    await query(
      `INSERT INTO refresh_tokens (user_id, token_hash, created_at) VALUES (?, ?, NOW())`,
      [user.id, refreshHash]
    );

    // Set cookies
    res.cookie('access_token', accessToken, {
      httpOnly: env.cookie.secure || env.nodeEnv !== 'production',
      secure: env.cookie.secure || env.nodeEnv === 'production',
      sameSite: env.cookie.sameSite,
      maxAge: 1000 * 60 * env.jwt.accessTtlMin,
    });

    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: env.cookie.secure || env.nodeEnv === 'production',
      sameSite: env.cookie.sameSite,
      maxAge: 1000 * 60 * 60 * 24 * env.jwt.refreshTtlDays,
    });

    res.json({
      ok: true,
      data: {
        user: { id: user.id, name: user.name, email: user.email, role: user.role, status: user.status },
        tokens: { accessToken, refreshToken },
      },
    });
  } catch (error) {
    const code = error.code || 500;
    const message = error.message || 'Internal Server Error';
    res.status(code).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message },
    });
  }
};

export const logout = async (req, res) => {
  try {
    // Revoke refresh token
    if (req.cookies.refresh_token) {
      const refreshHash = hashCode(req.cookies.refresh_token);
      await query(
        `DELETE FROM refresh_tokens WHERE token_hash = ? AND user_id = ?`,
        [refreshHash, req.user?.id]
      );
    }

    // Clear cookies
    res.clearCookie('access_token');
    res.clearCookie('refresh_token');

    res.json({ ok: true, data: { message: 'Logged out successfully' } });
  } catch (error) {
    const code = error.code || 500;
    res.status(code).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to logout' },
    });
  }
};

export const refresh = async (req, res) => {
  try {
    const refreshToken = req.cookies.refresh_token;
    if (!refreshToken) {
      throw { code: 401, message: 'No refresh token' };
    }

    let decoded;
    try {
      decoded = verify(refreshToken, env.jwt.secret);
    } catch (err) {
      throw { code: 401, message: 'Invalid refresh token' };
    }

    // Check refresh token in DB
    const [tokens] = await query(
      `SELECT * FROM refresh_tokens WHERE user_id = ? AND token_hash = ?`,
      [decoded.id, hashCode(refreshToken)]
    );

    if (!tokens.length) {
      throw { code: 401, message: 'Refresh token revoked or expired' };
    }

    // Revoke old refresh token
    await query(
      `DELETE FROM refresh_tokens WHERE user_id = ?`,
      [decoded.id]
    );

    // Create new access token
    const newAccessToken = sign(
      { id: decoded.id, email: req.user?.email || '', role: req.user?.role || '' },
      env.jwt.secret,
      { expiresIn: `${env.jwt.accessTtlMin}m` }
    );

    // Create new refresh token
    const newRefreshToken = sign(
      { id: decoded.id, purpose: 'refresh' },
      env.jwt.secret,
      { expiresIn: `${env.jwt.refreshTtlDays}d` }
    );

    const newRefreshHash = hashCode(newRefreshToken);
    await query(
      `INSERT INTO refresh_tokens (user_id, token_hash, created_at) VALUES (?, ?, NOW())`,
      [decoded.id, newRefreshHash]
    );

    res.cookie('access_token', newAccessToken, {
      httpOnly: env.cookie.secure || env.nodeEnv !== 'production',
      secure: env.cookie.secure || env.nodeEnv === 'production',
      sameSite: env.cookie.sameSite,
      maxAge: 1000 * 60 * env.jwt.accessTtlMin,
    });

    res.cookie('refresh_token', newRefreshToken, {
      httpOnly: true,
      secure: env.cookie.secure || env.nodeEnv === 'production',
      sameSite: env.cookie.sameSite,
      maxAge: 1000 * 60 * 60 * 24 * env.jwt.refreshTtlDays,
    });

    res.json({
      ok: true,
      data: {
        user: { id: decoded.id, email: req.user?.email || '', role: req.user?.role || '' },
        tokens: { accessToken: newAccessToken, refreshToken: newRefreshToken },
      },
    });
  } catch (error) {
    const code = error.code || 500;
    res.status(code).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Failed to refresh token' },
    });
  }
};

export const forgot = async (req, res) => {
  try {
    const { email } = req.body;

    // Find user - always respond 200 to prevent enumeration
    const [users] = await query(`SELECT id, name FROM users WHERE email = ?`, [email]);
    const userExists = users.length > 0;

    if (!userExists) {
      return res.json({
        ok: true,
        data: { message: 'If an account with that email exists, a reset code has been sent.' },
      });
    }

    // Generate 6-digit code
    const code = generateCode();
    const codeHash = hashCode(code);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Store code
    await query(
      `INSERT INTO password_resets (user_id, code_hash, expires_at) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE code_hash = VALUES(code_hash), expires_at = VALUES(expires_at), attempts = 0, used_at = NULL`,
      [users[0].id, codeHash, expiresAt]
    );

    // In dev mode, log the code; in prod, send via email
    if (env.nodeEnv !== 'production' && !process.env.SMTP_HOST) {
      console.log(`🔐 Reset code for ${email}: ${code}`);
      return res.json({
        ok: true,
        data: { message: 'If an account with that email exists, a reset code has been sent.' },
      });
    }

    res.json({
      ok: true,
      data: { message: 'If an account with that email exists, a reset code has been sent.' },
    });
  } catch (error) {
    const code = error.code || 500;
    res.status(code).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Forgot password failed' },
    });
  }
};

export const verifyCode = async (req, res) => {
  try {
    const { email, code } = req.body;

    // Find the password reset record
    const [resets] = await query(
      `SELECT * FROM password_resets WHERE user_id = (SELECT id FROM users WHERE email = ?) AND used_at IS NULL AND expires_at > NOW()`,
      [email]
    );

    if (!resets.length) {
      throw { code: 400, message: 'Invalid or expired code' };
    }

    const reset = resets[0];

    // Check attempt limit
    if (reset.attempts >= 5) {
      throw { code: 420, message: 'Account locked - too many failed attempts' };
    }

    // Verify code
    if (!verifyOtpCode(code, reset.code_hash)) {
      // Increment attempts
      await query(
        `UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?`,
        [reset.id]
      );
      throw { code: 400, message: 'Invalid code. Attempts left: ' + (5 - (reset.attempts + 1)) };
    }

    // Mark code as used
    await query(
      `UPDATE password_resets SET used_at = NOW() WHERE id = ?`,
      [reset.id]
    );

    // Generate single-use reset token (JWT, 10 min, purpose 'reset')
    const resetToken = sign(
      { id: reset.user_id, purpose: 'reset', codeUsed: true },
      env.jwt.secret,
      { expiresIn: '10m' }
    );

    res.json({
      ok: true,
      data: { resetToken, message: 'Code verified. Use the reset token to set a new password.' },
    });
  } catch (error) {
    const code = error.code || 500;
    res.status(code).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Code verification failed' },
    });
  }
};

export const reset = async (req, res) => {
  try {
    const { resetToken, password } = req.body;

    // Verify reset token
    let decoded;
    try {
      decoded = verify(resetToken, env.jwt.secret);
    } catch (err) {
      throw { code: 400, message: 'Invalid or expired reset token' };
    }

    if (decoded.purpose !== 'reset') {
      throw { code: 400, message: 'Invalid reset token purpose' };
    }

    // Hash new password
    const passwordHash = await bcrypt.hash(password, env.bcryptCost);

    // Update user password
    await query(
      `UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?`,
      [passwordHash, decoded.id]
    );

    // Mark code as used in password_resets
    await query(
      `UPDATE password_resets SET used_at = NOW() WHERE user_id = ?`,
      [decoded.id]
    );

    // Revoke all refresh tokens for this user
    await query(
      `DELETE FROM refresh_tokens WHERE user_id = ?`,
      [decoded.id]
    );

    res.json({
      ok: true,
      data: { message: 'Password reset successfully. Old refresh tokens have been revoked.' },
    });
  } catch (error) {
    const code = error.code || 500;
    res.status(code).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Password reset failed' },
    });
  }
};

export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!req.user || !req.user.id) {
      throw { code: 401, message: 'Not authenticated' };
    }

    if (newPassword.length < 8) {
      throw { code: 400, message: 'New password must be at least 8 characters' };
    }

    // Get current user
    const [users] = await query(`SELECT * FROM users WHERE id = ?`, [req.user.id]);
    if (!users.length) {
      throw { code: 404, message: 'User not found' };
    }

    const user = users[0];

    // Verify current password
    const valid = await compare(currentPassword, user.password_hash);
    if (!valid) {
      throw { code: 400, message: 'Current password is incorrect' };
    }

    // Hash new password
    const passwordHash = await bcrypt.hash(newPassword, env.bcryptCost);

    // Update password
    await query(
      `UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?`,
      [passwordHash, req.user.id]
    );

    // Revoke all refresh tokens
    await query(
      `DELETE FROM refresh_tokens WHERE user_id = ?`,
      [req.user.id]
    );

    res.json({
      ok: true,
      data: { message: 'Password changed successfully' },
    });
  } catch (error) {
    const code = error.code || 500;
    res.status(code).json({
      ok: false,
      error: { code: error.code || 'INTERNAL_SERVER_ERROR', message: error.message || 'Change password failed' },
    });
  }
};