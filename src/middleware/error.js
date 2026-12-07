/**
 * Central error handler
 * Returns consistent JSON error format: { ok:false, error:{ code, message, fields? } }
 */
export class HttpError extends Error {
  constructor(code, message, fields) {
    super(message);
    this.code = code;
    this.message = message;
    this.fields = fields || {};
  }
}

export const errorHandler = (err, req, res, next) => {
  let statusCode = 500;
  let errorCode = 'INTERNAL_SERVER_ERROR';
  let message = err.message || 'Internal Server Error';
  let fields = {};

  // Handle HttpError
  if (err instanceof HttpError) {
    statusCode = err.code;
    errorCode = err.code;
    message = err.message;
    fields = err.fields;
  } else if (err.name === 'ValidationError') {
    // mongoose/mongoose-validation style
    statusCode = 400;
    errorCode = 'VALIDATION_ERROR';
    message = 'Validation failed';
    fields = Object.keys(err.errors).reduce((acc, key) => {
      acc[key] = err.errors[key].message;
      return acc;
    }, {});
  } else if (err.code === 'ER_DUP_ENTRY') {
    statusCode = 409;
    errorCode = 'DUPLICATE_ENTRY';
    message = 'A record with this value already exists';
  } else if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    errorCode = 'INVALID_TOKEN';
    message = 'Invalid token';
  } else if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    errorCode = 'TOKEN_EXPIRED';
    message = 'Token has expired';
  } else if (err.isJWT) {
    statusCode = 401;
    errorCode = 'AUTH_ERROR';
    message = err.message || 'Authentication error';
  }

  res.status(statusCode).json({
    ok: false,
    error: {
      code: errorCode,
      message,
      ...(fields && Object.keys(fields).length > 0 && { fields }),
    },
  });
};