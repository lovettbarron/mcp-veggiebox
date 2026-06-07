import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { cache } from '../db/schema.js';

export function getCache(key: string): string | undefined {
  const row = db.select().from(cache).where(eq(cache.key, key)).get();
  if (!row) return undefined;
  if (new Date(row.expiresAt) < new Date()) {
    // Expired -- clean up and return undefined
    invalidateCache(key);
    return undefined;
  }
  return row.value;
}

export function setCache(key: string, value: string, ttlSeconds: number): void {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
  db.insert(cache)
    .values({
      key,
      value,
      fetchedAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    })
    .onConflictDoUpdate({
      target: cache.key,
      set: {
        value,
        fetchedAt: now.toISOString(),
        expiresAt: expiresAt.toISOString(),
      },
    })
    .run();
}

export function isCacheExpired(key: string): boolean {
  const row = db.select().from(cache).where(eq(cache.key, key)).get();
  if (!row) return true;
  return new Date(row.expiresAt) < new Date();
}

export function invalidateCache(key: string): void {
  db.delete(cache).where(eq(cache.key, key)).run();
}
