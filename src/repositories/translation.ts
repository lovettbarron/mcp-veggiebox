import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { translations } from '../db/schema.js';

export function getTranslation(danish: string): string | undefined {
  const row = db
    .select()
    .from(translations)
    .where(eq(translations.danish, danish.toLowerCase()))
    .get();
  return row?.english;
}

export function saveTranslation(entry: {
  danish: string;
  english: string;
  source: string;
}): void {
  db.insert(translations)
    .values({
      danish: entry.danish.toLowerCase(),
      english: entry.english.toLowerCase(),
      source: entry.source,
      createdAt: new Date().toISOString(),
    })
    .onConflictDoNothing()
    .run();
}

export function getAllTranslations(): Array<{
  id: number;
  danish: string;
  english: string;
  source: string;
  createdAt: string;
}> {
  return db.select().from(translations).all();
}
