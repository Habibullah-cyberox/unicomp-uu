#!/usr/bin/env node
/**
 * Create admin user
 * Run: node scripts/create-admin.js
 * Or with env: ADMIN_EMAIL=admin@unicomp.local ADMIN_PASSWORD=Admin@123 node scripts/create-admin.js
 */

import readline from 'readline';
import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';
import 'dotenv/config';
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function question(prompt) {
  return new Promise(resolve => rl.question(prompt, resolve));
}

async function main() {
  const email = process.env.ADMIN_EMAIL || await question('Admin email: ');
  const password = process.env.ADMIN_PASSWORD || await question('Admin password (min 8 chars): ');
  const name = process.env.ADMIN_NAME || (await question('Admin name [System Admin]: ')) || 'System Admin';

  if (password.length < 8) {
    console.error('❌ Password must be at least 8 characters');
    process.exit(1);
  }

  const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'unicomp',
    waitForConnections: true,
    connectionLimit: 5,
    charset: 'utf8mb4',
  });

  try {
    const passwordHash = await bcrypt.hash(password, 12);

    await pool.query(
      `INSERT INTO users (name, email, password_hash, role, status, email_verified)
       VALUES (?, ?, ?, 'admin', 'active', 1)
       ON DUPLICATE KEY UPDATE
         password_hash = VALUES(password_hash),
         role = 'admin',
         status = 'active',
         email_verified = 1,
         name = VALUES(name)`,
      [name, email, passwordHash]
    );

    console.log('\n✅ Admin user created/updated successfully!');
    console.log(`   Email: ${email}`);
    console.log(`   Name:  ${name}`);
  } catch (error) {
    console.error('❌ Failed to create admin:', error.message);
    process.exit(1);
  } finally {
    await pool.end();
    rl.close();
  }
}

main();