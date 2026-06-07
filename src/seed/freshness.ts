import { db } from '../db/index.js';
import { freshnessReference } from '../db/schema.js';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

interface FreshnessEntry {
  name: string;
  refrigerate_min: number | null;
  refrigerate_max: number | null;
  refrigerate_metric: string;
  refrigerate_tip: string | null;
  pantry_min: number | null;
  pantry_max: number | null;
  freeze_min: number | null;
  freeze_max: number | null;
  freeze_tip: string | null;
  source: string;
}

export function seedFreshness(): void {
  const dataPath = join(__dirname, 'freshness-data.json');
  const raw = readFileSync(dataPath, 'utf-8');
  const entries: FreshnessEntry[] = JSON.parse(raw);

  let seeded = 0;
  for (const entry of entries) {
    const result = db
      .insert(freshnessReference)
      .values({
        nameEnglish: entry.name.toLowerCase(),
        refrigerateMin: entry.refrigerate_min,
        refrigerateMax: entry.refrigerate_max,
        refrigerateMetric: entry.refrigerate_metric,
        refrigerateTip: entry.refrigerate_tip,
        pantryMin: entry.pantry_min,
        pantryMax: entry.pantry_max,
        freezeMin: entry.freeze_min,
        freezeMax: entry.freeze_max,
        freezeTip: entry.freeze_tip,
        source: entry.source,
      })
      .onConflictDoNothing()
      .run();
    if (result.changes > 0) seeded++;
  }

  console.log(`Freshness seed: ${seeded} new items added (${entries.length} total in dataset)`);
}
