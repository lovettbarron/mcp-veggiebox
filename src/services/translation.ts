/**
 * TranslationService — cache-first Danish-to-English produce name translation.
 *
 * Lookup chain:
 * 1. Check SQLite translation cache (translationRepo.get)
 * 2. Call LLM for translation (llmService.translateProduceName)
 * 3. Cache successful result for future lookups
 * 4. Fallback: return Danish name unchanged (per Pitfall 3)
 *
 * Per T-01-03: Translation prompts contain only the Danish produce name (single word).
 */

import type { getTranslation, saveTranslation } from '../repositories/translation.js';
import type { translateProduceName } from '../services/llm.js';

export interface TranslationRepo {
  get: typeof getTranslation;
  save: typeof saveTranslation;
}

export interface LLMTranslationService {
  translateProduceName: typeof translateProduceName;
}

export class TranslationService {
  private repo: TranslationRepo;
  private llm: LLMTranslationService;

  constructor(repo: TranslationRepo, llm: LLMTranslationService) {
    this.repo = repo;
    this.llm = llm;
  }

  private toAsciiDanish(s: string): string {
    return s.replace(/æ/g, 'ae').replace(/ø/g, 'oe').replace(/å/g, 'aa')
            .replace(/Æ/g, 'Ae').replace(/Ø/g, 'Oe').replace(/Å/g, 'Aa');
  }

  /**
   * Extract the base produce name from compound forms like "æbler - topaz" → "æbler",
   * then try common Danish plural→singular mappings (er→, r→, e→).
   */
  private extractBaseVariants(s: string): string[] {
    const base = s.split(/\s*-\s*/)[0]!.trim();
    const variants = [base];
    // Danish plural suffixes: -er, -r, -e
    if (base.endsWith('er')) variants.push(base.slice(0, -2), base.slice(0, -1));
    else if (base.endsWith('r')) variants.push(base.slice(0, -1));
    else if (base.endsWith('e')) variants.push(base.slice(0, -1));
    return variants;
  }

  async translate(danish: string): Promise<string> {
    const normalizedDanish = danish.toLowerCase().trim();
    const asciiVariant = this.toAsciiDanish(normalizedDanish);

    // 1. Check cache (try both Unicode and ASCII variants)
    const cached = this.repo.get(normalizedDanish) || this.repo.get(asciiVariant);
    if (cached) {
      if (!this.repo.get(normalizedDanish)) {
        this.repo.save({ danish: normalizedDanish, english: cached, source: 'seed' });
      }
      return cached;
    }

    // 1b. Try base name extraction (strip variety suffix, handle plurals)
    for (const variant of this.extractBaseVariants(normalizedDanish)) {
      const ascii = this.toAsciiDanish(variant);
      const match = this.repo.get(variant) || this.repo.get(ascii);
      if (match) {
        this.repo.save({ danish: normalizedDanish, english: match, source: 'seed' });
        return match;
      }
    }

    // 2. Call LLM
    try {
      const result = await this.llm.translateProduceName(normalizedDanish);

      // 3. Cache if valid (non-empty and different from input)
      if (result && result.length > 0 && result !== normalizedDanish) {
        this.repo.save({
          danish: normalizedDanish,
          english: result,
          source: 'llm',
        });
        return result;
      }
    } catch (err) {
      console.error(`Translation failed for "${normalizedDanish}":`, err);
    }

    // 4. Fallback: return Danish name (per Pitfall 3 — never fail on translation)
    return normalizedDanish;
  }
}
