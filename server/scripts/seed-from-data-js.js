#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import 'dotenv/config';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_JS_PATH = path.resolve(__dirname, '../../js/data.js');
const UPLOADS_DIR = path.resolve(path.dirname(DATA_JS_PATH), '../server/uploads/products');

function parseDataJs() {
  const content = fs.readFileSync(DATA_JS_PATH, 'utf8');
  const match = content.match(/window\.UC\s*=\s*(\{[\s\S]*?\});/);
  if (!match) throw new Error('Could not parse window.UC from data.js');
  return JSON.parse(match[1]).products;
}

const CATEGORY_MAP = {
  'Books & Notes': 1,
  'Electronics & Gadgets': 2,
  'Stationery & Supplies': 3,
  'Fashion & Accessories': 4,
  'Bags & Backpacks': 5,
  'Dorm Essentials': 6,
  'Sports & Fitness': 7,
};

// Map product IDs to their asset image files
const PRODUCT_IMAGE_MAP = {
  'hp-pavilion-laptop': 'hp-pavilion-laptop',
  'macbook-laptop': 'macbook-laptop',
  'sony-headphones': 'sony-headphones',
  'wireless-earbuds': 'wireless-earbuds',
  'data-structures-book': 'data-structures-book',
  'programming-books': 'programming-books',
  'engineering-math-books': 'engineering-math-books',
  'casio-calculator': 'casio-calculator',
  'uu-hoodie': 'uu-hoodie',
  'smart-watch': 'smart-watch',
  'uu-backpack': 'uu-backpack',
  'campus-backpack': 'campus-backpack',
  'football': 'football',
  'uu-water-bottle': 'uu-water-bottle',
  'water-bottle': 'water-bottle',
};

async function main() {
  const products = parseDataJs();
  console.log(`Found ${products.length} products in data.js`);

  const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'unicomp',
    waitForConnections: true,
    connectionLimit: 10,
    charset: 'utf8mb4',
  });

  try {
    // Get system seller ID
    const [sellerRows] = await pool.query(
      `SELECT id FROM users WHERE email = 'store@unicomp.local'`
    );
    if (!sellerRows.length) {
      throw new Error('System seller not found. Run seed.sql first.');
    }
    const sellerId = sellerRows[0].id;
    console.log(`Using system seller ID: ${sellerId}`);

    // Check if products already exist
    const [productRows] = await pool.query('SELECT COUNT(*) AS total FROM products');
    if (productRows.length && productRows[0].total > 0) {
      console.log('Products already exist, skipping seed.');
      return;
    }

    // Insert products with seller and category
    for (const product of products) {
      const categoryId = CATEGORY_MAP[product.cat] || 1;
      const imageFilename = PRODUCT_IMAGE_MAP[product.id] || product.id;

      const [result] = await pool.execute(
        `INSERT INTO products (slug, seller_id, category_id, name, description, price, old_price, stock, \`condition\`, badge, image, status, rating_avg, review_count, views)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, 0, 0)`,
        [
          product.id,
          sellerId,
          categoryId,
          product.name,
          product.desc || '',
          product.price,
          product.old,
          product.stock,
          product.condition || 'new',
          product.badge || null,
          imageFilename,
        ]
      );
      const productId = result.insertId;

      // Insert product image
      const imageUrl = `/assets/products/${imageFilename}.webp`;
      await pool.execute(
        `INSERT INTO product_images (product_id, url, sort_order) VALUES (?, ?, ?)`,
        [productId, imageUrl, 0]
      );

      // Insert specs if provided
      if (product.spec && typeof product.spec === 'object') {
        for (const [key, value] of Object.entries(product.spec)) {
          await pool.execute(
            `INSERT INTO product_specs (product_id, spec_key, spec_value) VALUES (?, ?, ?)`,
            [productId, key, value]
          );
        }
      }

      // Insert features if provided
      if (product.feat && Array.isArray(product.feat)) {
        for (let i = 0; i < product.feat.length; i++) {
          await pool.execute(
            `INSERT INTO product_features (product_id, text, sort_order) VALUES (?, ?, ?)`,
            [productId, product.feat[i], i]
          );
        }
      }
    }

    console.log('Products seeded successfully');
  } catch (error) {
    console.error('Error seeding products:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main();