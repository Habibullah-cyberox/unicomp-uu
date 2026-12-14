/* Insert test users + reviews via mysql2 to test moderation/delete */
import mysql from 'mysql2/promise';
import 'dotenv/config';

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'unicomp',
    charset: 'utf8mb4',
  });

  // Inspect products and users
  const [prods] = await conn.query(`SELECT id, slug, name FROM products LIMIT 5`);
  console.log('Products:', JSON.stringify(prods));

  const [users] = await conn.query(`SELECT id, name, email FROM users LIMIT 5`);
  console.log('Users:', JSON.stringify(users));

  const productId = prods[0]?.id || 1;
  // Use first existing buyer/seller user as reviewer
  let buyerId = users.find(u => u.email !== 'admin@unicomp.local')?.id;
  if (!buyerId) {
    const [r] = await conn.query(`INSERT INTO users (name, email, password_hash, role, status, email_verified) VALUES ('Test Buyer', 'tb@test2.com', 'x', 'buyer', 'active', 1)`);
    buyerId = r.insertId;
  }
  console.log('Using buyerId', buyerId, 'productId', productId);

  // Need an order for the review (FK constraint)
  const [orders] = await conn.query(`SELECT id FROM orders WHERE buyer_id = ? LIMIT 1`, [buyerId]);
  let orderId;
  if (orders.length) {
    orderId = orders[0].id;
  } else {
    const [o] = await conn.query(
      `INSERT INTO orders (order_no, buyer_id, total, status, payment_status, payment_method, address_snapshot)
       VALUES ('UC-TEST-100', ?, 1000, 'delivered', 'paid', 'cash_on_delivery', ?)`,
      [buyerId, JSON.stringify({ label: 'Test', line1: 'Test', city: 'Dhaka' })]
    );
    orderId = o.insertId;
  }
  console.log('Using orderId', orderId);

  await conn.query(`DELETE FROM reviews WHERE buyer_id = ?`, [buyerId]);
  await conn.query(
    `INSERT INTO reviews (product_id, buyer_id, order_id, rating, title, body, status)
     VALUES (?, ?, ?, 5, 'Great condition!', 'Great condition!', 'published')`,
    [productId, buyerId, orderId]
  );

  const [rows] = await conn.query(`SELECT id, product_id, buyer_id, rating, status FROM reviews`);
  console.log('Reviews:', JSON.stringify(rows, null, 2));
  await conn.end();
}

main().catch(e => { console.error(e); process.exit(1); });