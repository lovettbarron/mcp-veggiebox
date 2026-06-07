import { sql } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';

/**
 * Creates all tables if they don't exist.
 * Uses raw SQL DDL since drizzle-kit push requires CLI invocation.
 * This ensures the schema is ready at runtime without external tooling.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function runMigrations(db: BetterSQLite3Database<any>): void {
  db.run(sql`CREATE TABLE IF NOT EXISTS box_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    delivery_id INTEGER NOT NULL,
    name_danish TEXT NOT NULL,
    name_english TEXT,
    quantity TEXT,
    used_at TEXT,
    freshness_min INTEGER,
    freshness_max INTEGER,
    storage_location TEXT,
    storage_tip TEXT,
    freshness_source TEXT
  )`);

  db.run(sql`CREATE TABLE IF NOT EXISTS translations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    danish TEXT NOT NULL UNIQUE,
    english TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`);

  db.run(sql`CREATE TABLE IF NOT EXISTS freshness_reference (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name_english TEXT NOT NULL UNIQUE,
    refrigerate_min INTEGER,
    refrigerate_max INTEGER,
    refrigerate_metric TEXT,
    refrigerate_tip TEXT,
    pantry_min INTEGER,
    pantry_max INTEGER,
    freeze_min INTEGER,
    freeze_max INTEGER,
    freeze_tip TEXT,
    source TEXT NOT NULL
  )`);

  db.run(sql`CREATE TABLE IF NOT EXISTS cache (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    fetched_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  )`);

  db.run(sql`CREATE TABLE IF NOT EXISTS config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`);

  db.run(sql`CREATE TABLE IF NOT EXISTS deliveries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fetched_at TEXT NOT NULL,
    box_url TEXT NOT NULL,
    item_count INTEGER NOT NULL,
    raw_json TEXT
  )`);
}
