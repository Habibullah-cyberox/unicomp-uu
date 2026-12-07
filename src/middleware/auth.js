/**
 * Authentication middleware
 * - Verifies JWT access token from cookies
 * - Attaches user to req.user
 * - Role checking
 */
import jsonwebtoken from 'jsonwebtoken';
const { verify, TokenExpiredError } = jsonwebtoken;
import { env } from '../config/env.js';
import { errorHandler } from '../middleware/error.js';

export const auth = (requiredRole) => async (req, res, next) => {
  try {
    let token = null;

    // Check cookies first
    if (req.cookies && req.cookies.access_token) {
      token = req.cookies.access_token;
    }

    // Fallback: Authorization header
    if (!token && req.headers.authorization?.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      throw new errorHandler.HttpError(401, 'No token provided');
    }

    let decoded;
    try {
      decoded = verify(token, env.jwt.secret);
    } catch (err) {
      if (err instanceof TokenExpiredError) {
        throw new errorHandler.HttpError(401, 'Token has expired');
      }
      throw new errorHandler.HttpError(401, 'Invalid token');
    }

    // Attach user to request
    req.user = {
      id: decoded.id,
      role: decoded.role,
      email: decoded.email,
    };

    // Role check
    if (requiredRole && req.user.role !== requiredRole) {
      throw new errorHandler.HttpError(403, 'Insufficient permissions');
    }

    next();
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

export const optionalAuth = async (req, res, next) => {
  try {
    let token = null;

    if (req.cookies && req.cookies.access_token) {
      token = req.cookies.access_token;
    }

    if (!token && req.headers.authorization?.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      req.user = null;
      return next();
    }

    let decoded;
    try {
      decoded = verify(token, env.jwt.secret);
    } catch {
      req.user = null;
      return next();
    }

    req.user = {
      id: decoded.id,
      role: decoded.role,
      email: decoded.email,
    };
    next();
  } catch (error) {
    req.user = null;
    next();
  }
};