import Database, { type Database as DatabaseType } from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { existsSync, unlinkSync } from 'fs';
import * as schema from './schema.js';

const DB_PATH = process.env.DB_PATH ?? './data/veggie.db';

// Remove stale WAL/SHM files if the DB exists but no other process holds it.
// Stale lock files from a crashed process cause SQLITE_IOERR on open.
if (existsSync(DB_PATH)) {
  for (const suffix of ['-wal', '-shm']) {
    const lockFile = DB_PATH + suffix;
    if (existsSync(lockFile)) {
      try {
        const testDb = new Database(DB_PATH, { readonly: true });
        testDb.close();
      } catch {
        unlinkSync(lockFile);
      }
    }
  }
}

export const sqlite: DatabaseType = new Database(DB_PATH);

sqlite.pragma('journal_mode = WAL');
sqlite.pragma('busy_timeout = 10000');
sqlite.pragma('synchronous = NORMAL');

export const db = drizzle(sqlite, { schema });
