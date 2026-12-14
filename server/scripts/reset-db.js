#!/usr/bin/env node
/**
 * Rebuild the UniComp database from sql/schema.sql + sql/seed.sql.
 *
 * Why this exists: `mysql` is often not on the Windows PATH (XAMPP ships it
 * under C:\xampp\mysql\bin), so `mysql -u root -p < schema.sql` fails on a
 * fresh machine. This script uses the same mysql2 driver the app uses and the
 * DB_* values from server/.env.
 *
 * Run: npm run db:reset
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import 'dotenv/config';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SQL_DIR = path.resolve(__dirname, '../sql');

async function main() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    charset: 'utf8mb4',
    multipleStatements: true,
  });

  try {
    for (const file of ['schema.sql', 'seed.sql']) {
      const filePath = path.join(SQL_DIR, file);
      if (!fs.existsSync(filePath)) {
        throw new Error(`Missing ${filePath}`);
      }
      console.log(`Applying ${file}...`);
      await connection.query(fs.readFileSync(filePath, 'utf8'));
    }
    console.log('Database reset complete.');
    console.log('Default accounts: admin@unicomp.local / Admin@123, store@unicomp.local / Store@123');
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error('Database reset failed:', error.message);
  process.exit(1);
});
