# UniComp Backend Server

REST API backend for UniComp — Uttara University Campus Marketplace.

## Tech Stack

- **Node.js 20+** with Express 4
- **MySQL/MariaDB** via XAMPP (port 3306)
- **ES Modules** (`"type": "module"` in package.json)
- **Authentication**: JWT (15 min access + 7 day refresh) in httpOnly cookies
- **Password Hashing**: bcrypt (cost 12)
- **Rate Limiting**: express-rate-limit
- **Validation**: express-validator (or manual)
- **File Upload**: multer (images only, max 3MB, 6 per product)

## Quick Start (Windows + XAMPP)

### 1. Start XAMPP
- Open **XAMPP Control Panel**
- Start **Apache** and **MySQL**
- Verify MySQL is running on `localhost:3306`

### 2. Configure Environment
```bash
cd server
cp .env.example .env
# For local dev, the .env already has correct DB and JWT settings
# COOKIE_SECURE=false is set for local HTTP development
```

### 3. Install Dependencies & Set Up Database
```bash
npm install
npm run db:reset      # drops/recreates `unicomp`, applies schema + seed + products
```
This uses the Node MySQL driver, so the `mysql` CLI does not need to be on PATH.

### 4. (Optional) Replace the Default Admin
```bash
npm run create-admin
```

Default seeded accounts: `admin@unicomp.local` / `Admin@123` and
`store@unicomp.local` / `Store@123`. Change these before deploying.

### 5. Start Server
```bash
npm run dev    # Development with nodemon
# OR
npm start      # Production
```

Server runs at `http://localhost:3000`
- Frontend: `http://localhost:3000/html/`
- API: `http://localhost:3000/api/`

---

## API Endpoints

All endpoints under `/api`, JSON responses: `{ ok: true, data: {...} }` or `{ ok: false, error: { code, message, fields? } }`

### Auth
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/auth/register` | Student registration |
| POST | `/auth/register-seller` | Seller registration |
| POST | `/auth/login` | Login (body: `{email, password, role?}`) |
| POST | `/auth/logout` | Logout |
| GET | `/auth/refresh` | Refresh access token |
| GET | `/auth/me` | Get current user |
| POST | `/auth/forgot` | Request password reset (always 200) |
| POST | `/auth/verify-code` | Verify 6-digit code |
| POST | `/auth/reset` | Reset password with token |
| POST | `/auth/change-password` | Change password (auth required) |

### Public
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/categories` | List all categories |
| GET | `/products` | List products (filters: `category`, `minPrice`, `maxPrice`, `rating`, `condition`, `seller`, `inStock`, `q`, `sort`, `page`, `limit`) |
| GET | `/products/:slug` | Product detail with images, specs, features |
| POST | `/contact` | Contact form |

### Buyer (auth required)
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET/PUT | `/me` | Profile |
| GET/POST/PATCH/DELETE | `/cart` | Cart operations |
| POST | `/cart/merge` | Merge guest cart on login |
| GET/POST/DELETE | `/wishlist/:productId` | Wishlist |
| GET/POST/PUT/DELETE | `/addresses` | Address CRUD |
| PATCH | `/addresses/:id/default` | Set default address |
| POST | `/orders` | Create order (transaction) |
| GET | `/orders` | List orders |
| GET | `/orders/:id` | Get order |
| POST | `/orders/:id/cancel` | Cancel order |
| POST | `/reviews` | Create review (delivered orders only) |
| GET | `/conversations` | List conversations |
| POST | `/conversations` | Create conversation |
| GET/POST | `/conversations/:id/messages` | Messages |
| GET/PATCH | `/notifications` | Notifications |
| GET/POST | `/tickets` | Support tickets |
| POST | `/tickets/:id/replies` | Reply to ticket |

### Seller (auth + approved required)
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/seller/overview` | Dashboard KPIs |
| GET/POST | `/seller/products` | List/create products |
| GET/PUT | `/seller/products/:id` | Get/update product |
| PATCH | `/seller/products/:id/status` | Change status |
| GET | `/seller/orders` | Seller orders |
| PATCH | `/seller/orders/:id/items/:itemId` | Update item status |
| GET | `/seller/analytics` | Sales analytics |
| GET/PUT | `/seller/profile` | Seller profile |
| GET | `/seller/reviews` | Reviews |

### Admin (admin role required)
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/admin/overview` | Platform stats |
| GET/PATCH | `/admin/users` | User management |
| GET/PATCH | `/admin/products` | Product moderation |
| GET/PATCH | `/admin/orders` | Order management |
| GET/POST/PUT/DELETE | `/admin/categories` | Category CRUD |
| GET/PATCH | `/admin/reviews` | Review moderation |
| GET/POST/PATCH | `/admin/tickets` | Ticket management |
| GET | `/admin/reports` | Analytics reports |
| GET/PUT | `/admin/settings` | Platform settings |
| GET | `/admin/audit-logs` | Audit trail |

---

## Database Schema

24 tables with proper FKs, indexes, and constraints:
- `users` — buyers, sellers, admins
- `seller_profiles` — store info, verification status
- `password_resets` — OTP codes for password reset
- `categories` — 7 seeded categories
- `products` — with FULLTEXT search
- `product_images` — multiple images per product
- `product_specs` — key-value specs
- `product_features` — bullet features
- `cart_items` — user cart
- `wishlist_items` — user wishlist
- `addresses` — delivery addresses
- `orders` — with order_no (UC + 5 digits)
- `order_items` — order line items
- `reviews` — ratings + text
- `conversations` / `messages` — chat
- `notifications` — user notifications
- `support_tickets` / `ticket_replies` — support
- `contact_messages` — contact form
- `settings` — key-value JSON settings
- `audit_logs` — admin action log

---

## Default Test Accounts

After running seeds:
| Role | Email | Password |
|------|-------|----------|
| Admin | admin@unicomp.local | (set via `npm run create-admin`) |
| System Seller | store@unicomp.local | Store@123 |

---

## Project Structure

```
server/
├── package.json
├── .env.example
├── src/
│   ├── index.js          # Entry point
│   ├── server.js         # Express app
│   ├── config/
│   │   ├── env.js        # Validated env
│   │   └── db.js         # MySQL pool
│   ├── middleware/
│   │   ├── auth.js       # JWT + role guards
│   │   ├── error.js      # Central error handler
│   │   └── rateLimit.js  # Rate limiters
│   ├── routes/
│   │   ├── auth.js
│   │   ├── products.js
│   │   ├── cart.js
│   │   ├── wishlist.js
│   │   ├── orders.js
│   │   ├── addresses.js
│   │   ├── reviews.js
│   │   ├── messages.js
│   │   ├── notifications.js
│   │   ├── support.js
│   │   ├── seller.js
│   │   ├── admin.js
│   │   └── contact.js
│   ├── controllers/
│   │   ├── auth.js
│   │   ├── products.js
│   │   └── users.js
│   ├── services/
│   │   └── otp.js        # OTP generation/verification
│   └── utils/
│       └── pagination.js
├── sql/
│   ├── schema.sql
│   └── seed.sql
├── scripts/
│   ├── seed-from-data-js.js
│   └── create-admin.js
└── uploads/
    ├── products/
    └── avatars/
```

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| `ECONNREFUSED` on MySQL | Start MySQL in XAMPP Control Panel |
| `ER_ACCESS_DENIED_ERROR` | Check `.env` DB credentials (user `root`, empty password default) |
| CORS/cookie issues | Ensure frontend runs on same origin (`http://localhost:3000`) |
| SMTP not configured | In dev, reset codes are logged to console |
| Port 3000 in use | Change `PORT` in `.env` |

---

## NPM Scripts

```json
{
  "dev": "nodemon src/index.js",
  "start": "node src/index.js",
  "seed": "node scripts/seed-from-data-js.js",
  "create-admin": "node scripts/create-admin.js",
  "db:reset": "mysql -u root -p < sql/schema.sql && mysql -u root -p < sql/seed.sql && npm run seed"
}
```

---

## Frontend Integration

The frontend (`js/app.js`) now uses `js/api.js` which provides:
- `UC_API.auth.*` — login, register, logout, password reset
- `UC_API.cart.*` — add, update, merge guest cart
- `UC_API.wishlist.*` — add, remove
- `UC_API.orders.*` — create, list, cancel
- `UC_API.products.*` — list, get
- `UC_API.messages.*` — conversations, polling
- `UC_API.notifications.*` — list, mark read
- `UC_API.seller.*` — dashboard, products, orders
- `UC_API.admin.*` — user mgmt, moderation, reports

All API calls use `credentials: 'include'` for cookies.

Forms with `data-auth` now call real endpoints. Route guards on dashboard pages check `/auth/me`.

---

## License

Internal — Uttara University Campus Marketplace