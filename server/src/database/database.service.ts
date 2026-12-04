// PostgreSQL connection (Neon / Supabase / local) using the "pg" library
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { Pool } from 'pg';

// snake_case column name -> camelCase key, e.g. created_at -> createdAt
function toCamel(row: any) {
  const result: any = {};
  for (const key in row) {
    result[key.replace(/_([a-z])/g, (m, letter) => letter.toUpperCase())] = row[key];
  }
  return result;
}

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  // A pool keeps a few connections open and reuses them for every query
  readonly pool = new Pool({ connectionString: process.env.DATABASE_URL });

  constructor() {
    // Neon / Supabase close idle connections after a while. Without this line that
    // would crash the whole server. The pool simply opens a new connection next time.
    this.pool.on('error', (err) => console.log('Idle database connection closed:', err.message));
  }

  // Run one SQL query and get the rows back with camelCase keys.
  // Always pass values as params ($1, $2 ...), never put them inside the SQL text:
  // that is what protects us from SQL injection.
  async query(sql: string, params: any[] = []): Promise<any[]> {
    const result = await this.pool.query(sql, params);
    return result.rows.map(toCamel);
  }

  // Same, but only the first row (or null)
  async queryOne(sql: string, params: any[] = []): Promise<any> {
    const rows = await this.query(sql, params);
    return rows[0] || null;
  }

  // Connect and create the tables if they do not exist yet (db/schema.sql)
  async connect() {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is missing in .env');
    const schema = fs.readFileSync(path.join(__dirname, '..', '..', 'db', 'schema.sql'), 'utf8');
    await this.pool.query(schema);
    const { database } = await this.queryOne('SELECT current_database() AS database');
    console.log('PostgreSQL connected:', database);
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
