import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { freshnessReference } from '../db/schema.js';

export interface FreshnessRecord {
  nameEnglish: string;
  refrigerateMin: number | null;
  refrigerateMax: number | null;
  refrigerateMetric: string | null;
  refrigerateTip: string | null;
  pantryMin: number | null;
  pantryMax: number | null;
  freezeMin: number | null;
  freezeMax: number | null;
  freezeTip: string | null;
  source: string;
}

export function getByName(nameEnglish: string): FreshnessRecord | undefined {
  const row = db
    .select()
    .from(freshnessReference)
    .where(eq(freshnessReference.nameEnglish, nameEnglish.toLowerCase()))
    .get();
  if (!row) return undefined;
  return {
    nameEnglish: row.nameEnglish,
    refrigerateMin: row.refrigerateMin,
    refrigerateMax: row.refrigerateMax,
    refrigerateMetric: row.refrigerateMetric,
    refrigerateTip: row.refrigerateTip,
    pantryMin: row.pantryMin,
    pantryMax: row.pantryMax,
    freezeMin: row.freezeMin,
    freezeMax: row.freezeMax,
    freezeTip: row.freezeTip,
    source: row.source,
  };
}

export function saveFreshnessRecord(record: FreshnessRecord): void {
  db.insert(freshnessReference)
    .values({
      nameEnglish: record.nameEnglish.toLowerCase(),
      refrigerateMin: record.refrigerateMin,
      refrigerateMax: record.refrigerateMax,
      refrigerateMetric: record.refrigerateMetric,
      refrigerateTip: record.refrigerateTip,
      pantryMin: record.pantryMin,
      pantryMax: record.pantryMax,
      freezeMin: record.freezeMin,
      freezeMax: record.freezeMax,
      freezeTip: record.freezeTip,
      source: record.source,
    })
    .onConflictDoNothing()
    .run();
}

export function getLLMEstimate(nameEnglish: string): FreshnessRecord | undefined {
  const row = db
    .select()
    .from(freshnessReference)
    .where(eq(freshnessReference.nameEnglish, nameEnglish.toLowerCase()))
    .get();
  if (!row || row.source !== 'llm') return undefined;
  return {
    nameEnglish: row.nameEnglish,
    refrigerateMin: row.refrigerateMin,
    refrigerateMax: row.refrigerateMax,
    refrigerateMetric: row.refrigerateMetric,
    refrigerateTip: row.refrigerateTip,
    pantryMin: row.pantryMin,
    pantryMax: row.pantryMax,
    freezeMin: row.freezeMin,
    freezeMax: row.freezeMax,
    freezeTip: row.freezeTip,
    source: row.source,
  };
}

export function saveLLMEstimate(record: FreshnessRecord): void {
  saveFreshnessRecord({ ...record, source: 'llm' });
}
