import { Router } from 'express';
import {
  register,
  registerSeller,
  login,
  logout,
  refresh,
  forgot,
  verifyCode,
  reset,
  changePassword,
} from '../controllers/auth.js';
import { auth, optionalAuth } from '../middleware/auth.js';
import { authLimiter, forgotLimiter } from '../middleware/rateLimit.js';

const router = Router();

// Public routes
router.post('/auth/register', authLimiter, register);
router.post('/auth/register-seller', authLimiter, registerSeller);
router.post('/auth/login', authLimiter, login);
router.post('/auth/logout', logout);
router.get('/auth/refresh', refresh);
router.get('/auth/me', optionalAuth, async (req, res) => {
  // Handled in controller but need to call it
  await import('../controllers/users.js').then(m => m.getMe(req, res));
});

// Forgot password - always 200, no user enumeration
router.post('/auth/forgot', forgotLimiter, forgot);

// Verify code - needs resetToken on success
router.post('/auth/verify-code', verifyCode);
// Reset password - needs resetToken
router.post('/auth/reset', reset);
router.post('/auth/change-password', auth, changePassword);

export default router;