import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import morgan from 'morgan';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import path from 'path';

// Import routes
import authRouter from './routes/auth.js';
import productsRouter from './routes/products.js';
import cartRouter from './routes/cart.js';
import wishlistRouter from './routes/wishlist.js';
import ordersRouter from './routes/orders.js';
import addressesRouter from './routes/addresses.js';
import reviewsRouter from './routes/reviews.js';
import messagesRouter from './routes/messages.js';
import notificationsRouter from './routes/notifications.js';
import supportRouter from './routes/support.js';
import sellerRouter from './routes/seller.js';
import adminRouter from './routes/admin.js';
import contactRouter from './routes/contact.js';

// Import middleware
import { errorHandler } from './middleware/error.js';
import { env } from './config/env.js';

// Create Express app
const app = express();

// Security headers
app.use(helmet());

// CORS - allow credentials for cookies
app.use(cors({
  origin: env.cors.origin,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
}));

// Rate limiting
app.use('/api/', rateLimit({
  windowMs: env.rateLimit.windowMs,
  max: env.rateLimit.maxRequests,
  message: { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many requests' } },
}));

// Body parsers - limit to 1MB
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(cookieParser());

// HTTP logging
app.use(morgan('combined'));

// Compression
app.use(compression());

// API routes
app.use('/api', authRouter);
app.use('/api', productsRouter);
app.use('/api', cartRouter);
app.use('/api', wishlistRouter);
app.use('/api', ordersRouter);
app.use('/api', addressesRouter);
app.use('/api', reviewsRouter);
app.use('/api', messagesRouter);
app.use('/api', notificationsRouter);
app.use('/api', supportRouter);
app.use('/api', sellerRouter);
app.use('/api', adminRouter);
app.use('/api', contactRouter);

// Serve static frontend files
// Mount html/ at /html and redirect / to /html/index.html
app.use('/html', express.static(path.join(path.resolve(), '..', 'html')));

// Redirect root to /html/index.html
app.get('/', (req, res) => {
  res.redirect('/html/index.html');
});

// Serve uploaded files
app.use('/uploads', express.static(path.join(path.resolve(), 'uc', 'server', 'uploads')));

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    ok: false,
    error: { code: 'NOT_FOUND', message: 'API endpoint not found' },
  });
});

// Central error handler
app.use(errorHandler);

export default app;