/**
 * Environment configuration with validation
 */
import 'dotenv/config';

const required = [
  'JWT_SECRET',
  'DB_HOST',
  'DB_PORT',
  'DB_USER',
  'DB_NAME',
];

for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

export const env = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',

  db: {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    name: process.env.DB_NAME,
  },

  jwt: {
    secret: process.env.JWT_SECRET,
    accessTtlMin: Number(process.env.JWT_ACCESS_TTL_MIN) || 15,
    refreshTtlDays: Number(process.env.JWT_REFRESH_TTL_DAYS) || 7,
  },

  cookie: {
    secure: process.env.COOKIE_SECURE === 'true',
    sameSite: process.env.COOKIE_SAME_SITE || 'lax',
  },

  cors: {
    origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  },

  smtp: {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.SMTP_FROM || 'noreply@unicomp.local',
  },

  rateLimit: {
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 900000,
    maxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
    authMax: Number(process.env.AUTH_RATE_LIMIT_MAX) || 10,
    forgotMax: Number(process.env.FORGOT_RATE_LIMIT_MAX) || 5,
  },

  upload: {
    maxFileSizeMb: Number(process.env.MAX_FILE_SIZE_MB) || 3,
    maxFilesPerProduct: Number(process.env.MAX_FILES_PER_PRODUCT) || 6,
    dir: process.env.UPLOAD_DIR || './uploads',
  },

  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',

  email: {
    allowedDomains: (process.env.ALLOWED_EMAIL_DOMAINS || 'uttara.edu.bd').split(','),
    allowEduDomains: process.env.ALLOW_EDU_DOMAINS === 'true',
    requireVerification: process.env.REQUIRE_VERIFICATION === 'true',
  },

  bcryptCost: Number(process.env.BCRYPT_COST) || 12,
};