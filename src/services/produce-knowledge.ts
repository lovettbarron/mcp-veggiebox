import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export interface PreservationMethod {
  method: string;
  description: string;
  effort: 'trivial' | 'easy' | 'moderate' | 'involved';
  shelf_life_days: number;
  kid_friendly: boolean;
}

export interface ProduceKnowledge {
  name: string;
  category: string;
  danish_season: {
    start_month: number | null;
    end_month: number | null;
    peak_months: number[];
    source: 'danish_farm' | 'import' | 'both';
  };
  yield_notes: string;
  preservation_methods: PreservationMethod[];
  waste_rescue: string;
  flavor_profile: {
    primary: string[];
    pairs_well_with: string[];
    avoid_combining_with: string[];
  };
  kid_strategy: {
    acceptance_level: 'easy' | 'moderate' | 'hard' | 'very_hard';
    texture_notes: string;
    winning_preparations: string[];
    hiding_methods: string[];
  };
  danish_context: string;
  ethylene: {
    produces: 'high' | 'moderate' | 'low' | 'none';
    sensitive: boolean;
    note: string;
  };
  typical_box_quantity: string;
  days_to_use_first_in_box: number;
}

export class ProduceKnowledgeService {
  private entries: Map<string, ProduceKnowledge>;

  constructor() {
    this.entries = new Map();
    this.load();
  }

  private load(): void {
    const dataPath = join(__dirname, '..', 'seed', 'produce-knowledge.json');
    try {
      const raw = readFileSync(dataPath, 'utf-8');
      const data: ProduceKnowledge[] = JSON.parse(raw);
      for (const entry of data) {
        this.entries.set(entry.name.toLowerCase(), entry);
      }
      console.log(`Produce knowledge: loaded ${this.entries.size} entries`);
    } catch (err) {
      console.warn('Produce knowledge: failed to load —', err);
    }
  }

  get(nameEnglish: string): ProduceKnowledge | undefined {
    return this.entries.get(nameEnglish.toLowerCase().trim());
  }

  getWasteRescue(nameEnglish: string): string | undefined {
    return this.get(nameEnglish)?.waste_rescue;
  }

  getKidStrategy(nameEnglish: string): ProduceKnowledge['kid_strategy'] | undefined {
    return this.get(nameEnglish)?.kid_strategy;
  }

  getPreservationMethods(nameEnglish: string): PreservationMethod[] {
    return this.get(nameEnglish)?.preservation_methods ?? [];
  }

  getDaysToUseFirst(nameEnglish: string): number | undefined {
    return this.get(nameEnglish)?.days_to_use_first_in_box;
  }

  getEthylene(nameEnglish: string): ProduceKnowledge['ethylene'] | undefined {
    return this.get(nameEnglish)?.ethylene;
  }

  /**
   * Build a compact context string for LLM prompts about a set of items.
   * Includes pairings, kid strategies, and waste rescue for relevant items.
   */
  buildRecipeContext(itemNames: string[]): string {
    const lines: string[] = [];
    for (const name of itemNames) {
      const entry = this.get(name);
      if (!entry) continue;

      const parts = [`${entry.name}:`];
      parts.push(`  pairs with: ${entry.flavor_profile.pairs_well_with.join(', ')}`);
      if (entry.flavor_profile.avoid_combining_with.length > 0) {
        parts.push(`  avoid with: ${entry.flavor_profile.avoid_combining_with.join(', ')}`);
      }
      parts.push(`  kid acceptance: ${entry.kid_strategy.acceptance_level}`);
      if (entry.kid_strategy.winning_preparations.length > 0) {
        parts.push(`  kid-friendly preps: ${entry.kid_strategy.winning_preparations[0]}`);
      }
      if (entry.kid_strategy.hiding_methods.length > 0) {
        parts.push(`  hiding method: ${entry.kid_strategy.hiding_methods[0]}`);
      }
      parts.push(`  yield: ${entry.yield_notes}`);
      lines.push(parts.join('\n'));
    }
    return lines.join('\n\n');
  }

  /**
   * Build ethylene storage warnings for a set of items.
   */
  buildStorageWarnings(itemNames: string[]): string[] {
    const producerSet = new Set(itemNames.filter(n => {
      const e = this.get(n);
      return e && (e.ethylene.produces === 'high' || e.ethylene.produces === 'moderate');
    }));
    const sensitiveOnly = itemNames.filter(n => this.get(n)?.ethylene.sensitive && !producerSet.has(n));

    if (producerSet.size === 0 || sensitiveOnly.length === 0) return [];

    return [`Ethylene warning: ${[...producerSet].join(', ')} produce ethylene — store separately from ${sensitiveOnly.join(', ')}`];
  }
}
