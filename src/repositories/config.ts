import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { config } from '../db/schema.js';

export function getConfig(key: string): string | undefined {
  const row = db.select().from(config).where(eq(config.key, key)).get();
  return row?.value;
}

export function setConfig(key: string, value: string): void {
  db.insert(config)
    .values({ key, value })
    .onConflictDoUpdate({ target: config.key, set: { value } })
    .run();
}

export function getAllConfig(): Array<{ key: string; value: string }> {
  return db.select().from(config).all();
}
