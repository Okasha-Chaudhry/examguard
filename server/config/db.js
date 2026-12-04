// PostgreSQL connection (Neon / Supabase / local) using the "pg" library
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

// A pool keeps a few connections open and reuses them for every query
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Neon / Supabase close idle connections after a while. Without this line that
// would crash the whole server. The pool simply opens a new connection next time.
pool.on('error', (err) => console.log('Idle database connection closed:', err.message));

// snake_case column name -> camelCase key, e.g. created_at -> createdAt
function toCamel(row) {
  const result = {};
  for (const key in row) {
    result[key.replace(/_([a-z])/g, (m, letter) => letter.toUpperCase())] = row[key];
  }
  return result;
}

// Run one SQL query and get the rows back with camelCase keys.
// Always pass values as params ($1, $2 ...), never put them inside the SQL text:
// that is what protects us from SQL injection.
async function query(sql, params = []) {
  const result = await pool.query(sql, params);
  return result.rows.map(toCamel);
}

// Same, but only the first row (or null)
async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

// Connect and create the tables if they do not exist yet
async function connectDB() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is missing in .env');
  const schema = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  await pool.query(schema);
  const { database } = await queryOne('SELECT current_database() AS database');
  console.log('PostgreSQL connected:', database);
}

module.exports = { pool, query, queryOne, connectDB };
