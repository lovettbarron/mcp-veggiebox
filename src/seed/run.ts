import { db } from '../db/index.js';
import { config } from '../db/schema.js';
import { seedFreshness } from './freshness.js';
import { seedTranslations } from './translations.js';

const DEFAULT_BOX_URL =
  'https://www.aarstiderne.com/dagligvarer/frugt-og-grontkasser/premium/avlernes-mixkasse-6-kg';

export function runSeeds(): void {
  console.log('Running seeds...');

  // Seed freshness reference data
  seedFreshness();

  // Seed translation dictionary
  seedTranslations();

  // Seed default configuration
  const defaults: Array<[string, string]> = [
    ['delivery_day', 'thursday'],
    ['box_url', process.env.BOX_URL ?? DEFAULT_BOX_URL],
    ['source_language', 'da'],
    ['user_language', 'en'],
    [
      'family_profile',
      '{"adults":2,"children":[{"age":7,"preferences":"picky eater, texture sensitive"}]}',
    ],
  ];

  let configSeeded = 0;
  for (const [key, value] of defaults) {
    const result = db.insert(config).values({ key, value }).onConflictDoNothing().run();
    if (result.changes > 0) configSeeded++;
  }

  console.log(`Config seed: ${configSeeded} new entries added (${defaults.length} total defaults)`);
  console.log('Seeds complete.');
}

// Allow direct execution via tsx
if (import.meta.url === `file://${process.argv[1]}`) {
  runSeeds();
}
