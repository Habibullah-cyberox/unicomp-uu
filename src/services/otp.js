import crypto from 'crypto';
import { env } from '../config/env.js';

/**
 * Generate a 6-digit OTP code
 * @returns {string} - 6-digit string
 */
export function generateCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/**
 * Hash the code for storage
 * @param {string} code - 6-digit code
 * @returns {string} - hashed code
 */
export function hashCode(code) {
  return crypto.createHash('sha256').update(code).digest('hex');
}

/**
 * Verify a code against its hash
 * @param {string} code - plain 6-digit code
 * @param {string} hash - stored hashed code
 * @returns {boolean} - true if match
 */
export function verifyOtpCode(code, hash) {
  return crypto.createHash('sha256').update(code).digest('hex') === hash;
}

/**
 * Generate a reset token (JWT with purpose 'reset', 10 min expiry)
 * @param {object} payload - payload to encode
 * @param {string} jwtSecret - JWT secret
 * @returns {string} - signed JWT
 */
export function generateResetToken(payload, jwtSecret) {
  const jwt = import('jsonwebtoken').then(mod => mod.default);
  // We'll inline this in the controller to have access to the secret
  return null; // placeholder
}