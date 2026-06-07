---
phase: 02-intelligence
plan: 01
subsystem: recipe-generation
tags: [llm, recipes, meal-plan, waste-analysis, caching]
dependency_graph:
  requires: [01-03]
  provides: [RecipeService, generateRecipesLLM, generateMealPlanLLM]
  affects: [02-02]
tech_stack:
  added: [vitest]
  patterns: [constructor-injection, box-hash-cache, exponential-backoff-retry, hallucination-guard]
key_files:
  created:
    - src/services/recipe.ts
    - src/services/llm.test.ts
  modified:
    - src/services/llm.ts
    - package.json
decisions:
  - "Module-level function exports preserved (not class) for llm.ts — matches Phase 1 convention"
  - "FamilyProfile defined in llm.ts (co-located with prompt construction that uses it)"
  - "analyzeWasteRisk is synchronous — no LLM needed for perishability math"
  - "Fallback meal plan on LLM failure — graceful degradation instead of throwing"
  - "Substring match for ingredient validation — handles LLM variations like 'carrot' vs 'carrots'"
metrics:
  duration: ~4min
  completed: 2026-06-07
  tasks: 2/2
  files_created: 2
  files_modified: 2
---

# Phase 2 Plan 01: RecipeService with LLM Recipes, Meal Plans, Waste Analysis Summary

Extended the LLM service with recipe/meal-plan generation (3-retry exponential backoff, kid-friendly prompt strategies) and built RecipeService with box-hash cache, ingredient hallucination guard, and perishability-based waste risk analysis.

## What Was Built

### src/services/llm.ts (extended)
- `FamilyProfile` interface: typed family composition for prompt construction
- `RecipeLLMError` class: custom error for retry exhaustion
- `withRetry<T>()`: generic retry wrapper with exponential backoff (1s, 2s, 4s)
- `generateRecipesLLM()`: recipe prompt with zero-waste constraints, kid-friendly strategies (hidden veggies, familiar shapes, mild flavors), temperature 0.4, max_tokens 1200
- `generateMealPlanLLM()`: meal plan prompt with perishability-ordered Day 1-7 scheduling, temperature 0.3, max_tokens 1500

### src/services/recipe.ts (new)
- `RecipeService` class with constructor injection (LLMRecipeService, CacheRepo, ConfigRepo)
- `generateRecipes()`: cache-aware (SHA-256 box hash key, 7-day TTL), ingredient post-processing removes hallucinated items not in box
- `generateMealPlan()`: always-fresh generation, defensive perishability re-sort, graceful fallback on LLM failure
- `analyzeWasteRisk()`: pure synchronous function — identifies uncovered high/medium/low risk items

### src/services/llm.test.ts (new)
- 4 tests covering retry behavior and prompt content validation
- Mocks OpenAI client to avoid real Ollama calls in CI

## Commits

| Task | Commit | Description |
|------|--------|-------------|
| 1 | 4ef85a4 | feat(02-01): add generateRecipesLLM, generateMealPlanLLM with retry logic |
| 2 | 057b172 | feat(02-01): RecipeService with LLM recipes, meal plans, waste analysis |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Added vitest dependency for TDD requirement**
- **Found during:** Task 1 (TDD requirement with no test runner)
- **Issue:** No test framework was configured in the project
- **Fix:** Installed vitest as devDependency
- **Files modified:** package.json, package-lock.json
- **Commit:** 4ef85a4

No other deviations — plan executed as written.

## Threat Mitigations Implemented

| Threat ID | Mitigation |
|-----------|------------|
| T-02-02 | JSON parse wrapped in try/catch; hallucinated ingredients stripped via substring match; recipes with zero valid ingredients dropped |
| T-02-03 | withRetry limits to 3 attempts with exponential backoff (max ~7s); throws RecipeLLMError on exhaustion |
| T-02-04 | parseFamilyProfile wraps JSON.parse in try/catch; returns safe default on failure |

## Known Stubs

None — all methods are fully implemented with real logic.

## Self-Check: PASSED
