# Phase 2: Intelligence - Context

**Gathered:** 2026-06-07
**Status:** Ready for planning
**Source:** Auto-derived from REQUIREMENTS.md and Phase 1 implementation

<domain>
## Phase Boundary

Add LLM-powered recipe generation, weekly meal planning, and waste risk analysis to the existing MCP server. Uses the Ollama qwen3.6:27b endpoint already configured in Phase 1's LLMService. Builds on the DeliveryService (box contents), FreshnessService (perishability data), and config (family_profile) established in Phase 1.

</domain>

<decisions>
## Implementation Decisions

### Recipe Generation
- **D-01:** Recipes use ONLY items from the current box — ingredient post-processing check validates LLM output against actual box item list. Hallucinated ingredients are flagged/removed.
- **D-02:** Family profile from config table drives prompt constraints: 2 adults + 1 picky 7-year-old (texture sensitive, hidden veggie strategies, familiar preparations).
- **D-03:** Recipe cache keyed by box content hash (sorted item names) with 7-day TTL. Same box = same recipes until manually refreshed or box changes.

### Meal Planning
- **D-04:** Meal plan is a structured weekly schedule: most perishable items scheduled for earliest days, stable items for later in the week.
- **D-05:** Meal plan considers the delivery day from config — Day 1 is delivery day, Day 7 is day before next delivery.

### LLM Configuration
- **D-06:** LLM endpoint, model, and API key already configurable via env vars from Phase 1 (LLM_BASE_URL, LLM_MODEL, LLM_API_KEY). RECIPE-05 is already satisfied by Phase 1 infrastructure. No additional work needed beyond verifying the recipe prompts work with the configured model.

### Claude's Discretion
- Number of recipes returned (2-3 per RECIPE-01 success criteria)
- Specific prompt engineering for qwen3.6:27b
- Whether analyze_waste_risk is a separate tool or part of meal plan output
- Recipe response format (JSON structure for tool output)

</decisions>

<canonical_refs>
## Canonical References

### Phase 1 Implementation (direct dependencies)
- `src/services/llm.ts` — Existing LLM service with OpenAI client configuration
- `src/services/delivery.ts` — DeliveryService.getCurrentBox() for box contents
- `src/services/freshness.ts` — FreshnessService for perishability data
- `src/repositories/config.ts` — ConfigRepository for family_profile
- `src/repositories/cache.ts` — CacheRepository for recipe cache
- `src/index.ts` — MCP server entry point (add new tools here)
- `src/types.ts` — Existing type definitions

### Planning
- `.planning/REQUIREMENTS.md` — RECIPE-01 through RECIPE-05
- `.planning/ROADMAP.md` — Phase 2 plan structure (02-01, 02-02)
- `.planning/research/SUMMARY.md` — Recipe prompt engineering notes

</canonical_refs>

<specifics>
## Specific Ideas

- The picky-child prompt should include specific strategies: hiding vegetables in sauces/soups, using familiar shapes (nuggets, fritters), avoiding raw textures, focusing on mild flavors
- Waste risk analysis: identify items closest to end-of-life that aren't in the meal plan yet — these are waste candidates needing immediate attention
- The eating_order_brief prompt from ROADMAP belongs here — a quick LLM-generated narrative summarizing what to eat first and why

</specifics>

<deferred>
## Deferred Ideas

None — Phase 2 scope is well-contained.

</deferred>

---

*Phase: 2-Intelligence*
*Context gathered: 2026-06-07 (auto-derived for autonomous execution)*
