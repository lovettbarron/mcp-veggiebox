/**
 * FreshnessService — 3-tier freshness lookup with perishability sorting.
 *
 * Lookup chain:
 * 1. USDA/manual seed data in freshnessReference table (source: 'usda' | 'manual' | 'user_override')
 * 2. Cached LLM estimate (source: 'llm')
 * 3. Fresh LLM call with conservative bias → cache result
 *
 * User overrides (source: 'user_override') take precedence over all other sources.
 *
 * Per T-01-03: Freshness prompts contain only the English produce name.
 */

import type {
  FreshnessRecord,
  getByName,
  getLLMEstimate,
  saveFreshnessRecord,
  saveLLMEstimate,
} from '../repositories/freshness.js';
import type { estimateFreshness, FreshnessEstimate } from '../services/llm.js';
import type { BoxItem, FreshnessData } from '../types.js';

export interface FreshnessRepo {
  getByName: typeof getByName;
  getLLMEstimate: typeof getLLMEstimate;
  save: typeof saveFreshnessRecord;
  saveLLMEstimate: typeof saveLLMEstimate;
}

export interface LLMFreshnessService {
  estimateFreshness: typeof estimateFreshness;
}

export class FreshnessService {
  private repo: FreshnessRepo;
  private llm: LLMFreshnessService;

  constructor(repo: FreshnessRepo, llm: LLMFreshnessService) {
    this.repo = repo;
    this.llm = llm;
  }

  /**
   * Enrich a produce name with freshness data using 3-tier lookup.
   */
  private singularize(name: string): string[] {
    const variants = [name];
    if (name.endsWith('es') && name.length > 3) variants.push(name.slice(0, -2));
    if (name.endsWith('s') && name.length > 2) variants.push(name.slice(0, -1));
    // "celery bunch" → "celery"
    const firstWord = name.split(/\s+/)[0]!;
    if (firstWord !== name) variants.push(firstWord);
    return variants;
  }

  async enrich(nameEnglish: string): Promise<FreshnessData> {
    const normalized = nameEnglish.toLowerCase().trim();

    // Tier 1: Check USDA/manual seed data (includes user overrides)
    // Try exact match first, then singular/base forms
    for (const variant of this.singularize(normalized)) {
      const seeded = this.repo.getByName(variant);
      if (seeded) {
        return this.recordToFreshnessData(seeded);
      }
    }

    // Tier 2: Check cached LLM estimate
    const cached = this.repo.getLLMEstimate(normalized);
    if (cached) {
      return this.recordToFreshnessData(cached);
    }

    // Tier 3: Fresh LLM call
    try {
      const estimate = await this.llm.estimateFreshness(normalized);
      const record = this.estimateToRecord(normalized, estimate);
      this.repo.saveLLMEstimate(record);
      return this.recordToFreshnessData(record);
    } catch (err) {
      console.error(`Freshness estimation failed for "${normalized}":`, err);
    }

    // Conservative fallback
    return {
      refrigerateMin: 3,
      refrigerateMax: 5,
      storageLocation: 'refrigerator',
      storageTip: 'Store in refrigerator. Use within a few days for best quality.',
      source: 'fallback',
    };
  }

  /**
   * User override of freshness for a produce item.
   * Takes precedence over USDA and LLM values.
   */
  async override(
    nameEnglish: string,
    data: {
      refrigerateMin: number;
      refrigerateMax: number;
      storageTip?: string;
    }
  ): Promise<void> {
    const normalized = nameEnglish.toLowerCase().trim();
    this.repo.save({
      nameEnglish: normalized,
      refrigerateMin: data.refrigerateMin,
      refrigerateMax: data.refrigerateMax,
      refrigerateMetric: 'days',
      refrigerateTip: data.storageTip ?? null,
      pantryMin: null,
      pantryMax: null,
      freezeMin: null,
      freezeMax: null,
      freezeTip: null,
      source: 'user_override',
    });
  }

  /**
   * Sort items by perishability: shortest freshness remaining first.
   */
  sortByPerishability(items: BoxItem[]): BoxItem[] {
    return [...items].sort((a, b) => {
      const aMin = a.freshness.refrigerateMin;
      const bMin = b.freshness.refrigerateMin;
      return aMin - bMin;
    });
  }

  private recordToFreshnessData(record: FreshnessRecord): FreshnessData {
    return {
      refrigerateMin: record.refrigerateMin ?? 3,
      refrigerateMax: record.refrigerateMax ?? 7,
      refrigerateMetric: record.refrigerateMetric ?? 'days',
      refrigerateTip: record.refrigerateTip ?? undefined,
      storageLocation: 'refrigerator',
      storageTip:
        record.refrigerateTip ??
        'Store in refrigerator for optimal freshness.',
      source: record.source,
    };
  }

  private estimateToRecord(
    nameEnglish: string,
    estimate: FreshnessEstimate
  ): FreshnessRecord {
    return {
      nameEnglish,
      refrigerateMin: estimate.refrigerateMin,
      refrigerateMax: estimate.refrigerateMax,
      refrigerateMetric: 'days',
      refrigerateTip: estimate.storageTip,
      pantryMin: null,
      pantryMax: null,
      freezeMin: null,
      freezeMax: null,
      freezeTip: null,
      source: 'llm',
    };
  }
}
