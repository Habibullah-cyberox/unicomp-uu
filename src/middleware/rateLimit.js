import rateLimit from 'express-rate-limit';

/**
 * Rate limiter: 10 requests per 15 min per IP+email for auth endpoints
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many requests, try again later' } },
  standardHeaders: true, // Return rate limit info in `X-RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-` headers
});

/**
 * Rate limiter: 5 requests per 15 min per IP+email for forgot password
 */
export const forgotLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  message: { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many attempts, try again later' } },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * General API rate limiter: 100 requests per 15 min
 */
export const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many requests' } },
  standardHeaders: true,
  legacyHeaders: false,
});