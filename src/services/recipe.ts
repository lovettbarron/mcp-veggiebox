/**
 * RecipeService — orchestrates recipe generation, meal planning, and waste risk analysis.
 *
 * Responsibilities:
 * - Cache-aware recipe generation (box hash key, 7-day TTL)
 * - LLM prompt orchestration via injected LLMRecipeService
 * - Ingredient post-processing (hallucination guard: strips items not in box)
 * - Perishability-ordered meal plans
 * - Waste risk analysis (pure function, no LLM)
 *
 * Per T-02-02: LLM JSON responses are untrusted; parse failures handled gracefully.
 * Per T-02-04: family_profile config parsed with try/catch; safe fallback on failure.
 */

import { createHash } from 'crypto';
import type { BoxItem, EnrichedBox } from '../types.js';
import type { FamilyProfile } from './llm.js';
import type { getCache, setCache, invalidateCache } from '../repositories/cache.js';
import type { getConfig } from '../repositories/config.js';
import type { ProduceKnowledgeService } from './produce-knowledge.js';

// ─── Exported Types ──────────────────────────────────────────────────────────

export interface Recipe {
  name: string;
  description: string;
  ingredients: Array<{ item: string; amount: string }>;
  instructions: string;
  kidFriendlyNotes: string;
}

export interface MealDay {
  day: number;
  theme: string;
  items: string[];
  meals: Array<{ type: 'breakfast' | 'lunch' | 'dinner'; suggestion: string }>;
}

export interface MealPlan {
  days: MealDay[];
  generatedAt: string;
  deliveryDay: string;
}

export interface WasteRiskItem {
  nameEnglish: string;
  nameDanish: string;
  refrigerateMin: number;
  refrigerateMax: number;
  coveredByMealPlan: boolean;
  riskLevel: 'high' | 'medium' | 'low';
  suggestion: string;
}

// ─── Dependency Interfaces ───────────────────────────────────────────────────

export interface LLMRecipeService {
  generateRecipesLLM: (
    items: Array<{ nameEnglish: string; quantity: string }>,
    familyProfile: FamilyProfile,
    opts?: { maxRecipes?: number; produceContext?: string }
  ) => Promise<string>;
  generateMealPlanLLM: (
    items: Array<{ nameEnglish: string; refrigerateMin: number; refrigerateMax: number }>,
    familyProfile: FamilyProfile,
    opts?: { produceContext?: string }
  ) => Promise<string>;
}

export interface CacheRepo {
  get: typeof getCache;
  set: typeof setCache;
  invalidate: typeof invalidateCache;
}

export interface ConfigRepo {
  get: typeof getConfig;
}

// ─── Helper Functions ────────────────────────────────────────────────────────

const CACHE_TTL_SECONDS = 604800; // 7 days

/**
 * Compute a deterministic cache key from box items.
 * SHA-256 of sorted English item names joined with '|'.
 */
function computeBoxHash(items: BoxItem[]): string {
  const sorted = items
    .map((i) => i.nameEnglish.toLowerCase())
    .sort()
    .join('|');
  return createHash('sha256').update(sorted).digest('hex');
}

const DEFAULT_FAMILY_PROFILE: FamilyProfile = {
  adults: 2,
  children: [{ age: 7 }],
};

/**
 * Parse the family_profile config value safely.
 * Returns default on parse error (T-02-04 mitigation).
 */
function parseFamilyProfile(raw: string | undefined): FamilyProfile {
  if (!raw) return DEFAULT_FAMILY_PROFILE;
  try {
    const parsed = JSON.parse(raw) as FamilyProfile;
    if (typeof parsed.adults === 'number' && Array.isArray(parsed.children)) {
      return parsed;
    }
    return DEFAULT_FAMILY_PROFILE;
  } catch {
    return DEFAULT_FAMILY_PROFILE;
  }
}

// ─── RecipeService Class ─────────────────────────────────────────────────────

export class RecipeService {
  private llm: LLMRecipeService;
  private cacheRepo: CacheRepo;
  private configRepo: ConfigRepo;
  private knowledge: ProduceKnowledgeService | null;

  constructor(llm: LLMRecipeService, cacheRepo: CacheRepo, configRepo: ConfigRepo, knowledge?: ProduceKnowledgeService) {
    this.llm = llm;
    this.cacheRepo = cacheRepo;
    this.configRepo = configRepo;
    this.knowledge = knowledge ?? null;
  }

  /**
   * Generate recipes for the current box contents.
   * Uses cache (box hash key, 7-day TTL) unless forceRefresh is set.
   * Post-processes to strip hallucinated ingredients not in the box.
   */
  async generateRecipes(
    box: EnrichedBox,
    opts?: { forceRefresh?: boolean; maxRecipes?: number }
  ): Promise<Recipe[]> {
    const cacheKey = `recipe:${computeBoxHash(box.items)}`;

    // Check cache unless forced refresh
    if (!opts?.forceRefresh) {
      const cached = this.cacheRepo.get(cacheKey);
      if (cached) {
        try {
          return JSON.parse(cached) as Recipe[];
        } catch {
          // Invalid cache — regenerate
        }
      }
    }

    // Get family profile from config
    const familyProfile = parseFamilyProfile(this.configRepo.get('family_profile'));

    // Filter to unused items only
    const items = box.items
      .filter((i) => !i.usedAt)
      .map((i) => ({ nameEnglish: i.nameEnglish, quantity: i.quantity }));

    if (items.length === 0) {
      return [];
    }

    // Build produce knowledge context for LLM
    const produceContext = this.knowledge?.buildRecipeContext(items.map(i => i.nameEnglish));

    // Call LLM
    const rawResponse = await this.llm.generateRecipesLLM(items, familyProfile, {
      maxRecipes: opts?.maxRecipes ?? 3,
      produceContext,
    });

    // Parse JSON response (T-02-02 mitigation)
    let parsed: unknown;
    try {
      // Handle potential markdown code blocks wrapping JSON
      const jsonMatch = rawResponse.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[0]);
      } else {
        parsed = JSON.parse(rawResponse);
      }
    } catch {
      throw new Error('LLM returned non-JSON recipe response');
    }

    if (!Array.isArray(parsed)) {
      throw new Error('LLM returned non-JSON recipe response');
    }

    // Post-process: hallucination guard
    // Build a set of valid item names (lowercased) from the box
    const validItemNames = new Set(
      box.items
        .filter((i) => !i.usedAt)
        .map((i) => i.nameEnglish.toLowerCase())
    );

    const recipes: Recipe[] = [];
    for (const raw of parsed) {
      if (!raw || typeof raw !== 'object') continue;
      const recipe = raw as Record<string, unknown>;

      // Filter ingredients to only those matching box items
      const rawIngredients = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
      const validIngredients = rawIngredients.filter(
        (ing: unknown) => {
          if (!ing || typeof ing !== 'object') return false;
          const ingredient = ing as { item?: string };
          if (typeof ingredient.item !== 'string') return false;
          const itemLower = ingredient.item.toLowerCase();
          // Substring match: ingredient item must match one of the box items
          for (const validName of validItemNames) {
            if (itemLower.includes(validName) || validName.includes(itemLower)) {
              return true;
            }
          }
          return false;
        }
      ) as Array<{ item: string; amount: string }>;

      // Drop recipes with zero valid ingredients after filtering
      if (validIngredients.length === 0) continue;

      recipes.push({
        name: typeof recipe.name === 'string' ? recipe.name : 'Unnamed Recipe',
        description: typeof recipe.description === 'string' ? recipe.description : '',
        ingredients: validIngredients,
        instructions: typeof recipe.instructions === 'string' ? recipe.instructions : '',
        kidFriendlyNotes: typeof recipe.kidFriendlyNotes === 'string' ? recipe.kidFriendlyNotes : '',
      });
    }

    // Cache the cleaned result
    this.cacheRepo.set(cacheKey, JSON.stringify(recipes), CACHE_TTL_SECONDS);

    return recipes;
  }

  /**
   * Generate a 7-day meal plan for the current box.
   * Always generates fresh (no caching — delivery day context matters).
   * Items sorted by perishability: most urgent on Day 1.
   */
  async generateMealPlan(box: EnrichedBox): Promise<MealPlan> {
    const familyProfile = parseFamilyProfile(this.configRepo.get('family_profile'));

    // Sort items by perishability (most perishable first) — defensive re-sort
    const sortedItems = [...box.items]
      .filter((i) => !i.usedAt)
      .sort((a, b) => a.freshness.refrigerateMin - b.freshness.refrigerateMin);

    const items = sortedItems.map((i) => ({
      nameEnglish: i.nameEnglish,
      refrigerateMin: i.freshness.refrigerateMin,
      refrigerateMax: i.freshness.refrigerateMax,
    }));

    if (items.length === 0) {
      return this.buildFallbackPlan();
    }

    // Build produce knowledge context for LLM
    const produceContext = this.knowledge?.buildRecipeContext(items.map(i => i.nameEnglish));

    // Call LLM
    let rawResponse: string;
    try {
      rawResponse = await this.llm.generateMealPlanLLM(items, familyProfile, { produceContext });
    } catch {
      return this.buildFallbackPlan();
    }

    // Parse JSON response
    let parsed: unknown;
    try {
      const jsonMatch = rawResponse.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[0]);
      } else {
        parsed = JSON.parse(rawResponse);
      }
    } catch {
      return this.buildFallbackPlan();
    }

    if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { days?: unknown }).days)) {
      return this.buildFallbackPlan();
    }

    const days = ((parsed as { days: unknown[] }).days).map((d: unknown) => {
      const day = d as Record<string, unknown>;
      return {
        day: typeof day.day === 'number' ? day.day : 0,
        theme: typeof day.theme === 'string' ? day.theme : '',
        items: Array.isArray(day.items) ? (day.items as string[]) : [],
        meals: Array.isArray(day.meals)
          ? (day.meals as Array<{ type: 'breakfast' | 'lunch' | 'dinner'; suggestion: string }>)
          : [],
      } satisfies MealDay;
    });

    return {
      days,
      generatedAt: new Date().toISOString(),
      deliveryDay: this.configRepo.get('delivery_day') ?? 'tuesday',
    };
  }

  /**
   * Analyze waste risk for box items not covered by the meal plan.
   * Pure function: no async, no LLM calls.
   */
  analyzeWasteRisk(box: EnrichedBox, mealPlan: MealPlan): WasteRiskItem[] {
    // Collect all item names referenced in the meal plan (lowercased)
    const mealPlanItems = new Set<string>();
    for (const day of mealPlan.days) {
      for (const item of day.items) {
        mealPlanItems.add(item.toLowerCase());
      }
    }

    // Analyze each unused box item
    const results: WasteRiskItem[] = [];
    for (const item of box.items) {
      // Skip items already used
      if (item.usedAt) continue;

      const nameLower = item.nameEnglish.toLowerCase();

      // Check if covered by meal plan (substring match for flexibility)
      let coveredByMealPlan = false;
      for (const planItem of mealPlanItems) {
        if (planItem.includes(nameLower) || nameLower.includes(planItem)) {
          coveredByMealPlan = true;
          break;
        }
      }

      // Determine risk level based on refrigerateMin
      let riskLevel: 'high' | 'medium' | 'low';
      if (item.freshness.refrigerateMin <= 2) {
        riskLevel = 'high';
      } else if (item.freshness.refrigerateMin <= 4) {
        riskLevel = 'medium';
      } else {
        riskLevel = 'low';
      }

      // Generate suggestion — use produce knowledge for actionable advice
      let suggestion: string;
      if (coveredByMealPlan) {
        suggestion = 'Covered by meal plan.';
      } else if (riskLevel === 'high') {
        const rescue = this.knowledge?.getWasteRescue(item.nameEnglish);
        suggestion = rescue ?? 'Use today or tomorrow. Not in meal plan.';
      } else if (riskLevel === 'medium') {
        const methods = this.knowledge?.getPreservationMethods(item.nameEnglish);
        const easy = methods?.find(m => m.effort === 'trivial' || m.effort === 'easy');
        suggestion = easy
          ? `Schedule within 2-3 days, or preserve: ${easy.description}`
          : 'Schedule within 2-3 days.';
      } else {
        suggestion = 'Stable — use later in the week.';
      }

      results.push({
        nameEnglish: item.nameEnglish,
        nameDanish: item.nameDanish,
        refrigerateMin: item.freshness.refrigerateMin,
        refrigerateMax: item.freshness.refrigerateMax,
        coveredByMealPlan,
        riskLevel,
        suggestion,
      });
    }

    // Sort by refrigerateMin ASC (most perishable first)
    return results.sort((a, b) => a.refrigerateMin - b.refrigerateMin);
  }

  /**
   * Build a fallback meal plan when LLM fails or returns invalid data.
   */
  private buildFallbackPlan(): MealPlan {
    const days: MealDay[] = [];
    for (let i = 1; i <= 7; i++) {
      days.push({
        day: i,
        theme: 'Use items from your veggie box',
        items: [],
        meals: [
          { type: 'dinner', suggestion: 'Choose fresh items from your veggie box' },
        ],
      });
    }
    return {
      days,
      generatedAt: new Date().toISOString(),
      deliveryDay: this.configRepo.get('delivery_day') ?? 'tuesday',
    };
  }
}
