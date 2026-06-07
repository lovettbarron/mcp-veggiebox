# Phase 1: Foundation - Context

**Gathered:** 2026-06-07
**Status:** Ready for planning

<domain>
## Phase Boundary

Deliver the end-to-end veggie box data pipeline: scrape Aarstiderne catalog page (public, no auth), translate produce names Danish→English via local LLM, enrich with freshness windows and storage instructions, persist in SQLite, and expose via MCP tools/resources over streamable-HTTP on K3s. 21 requirements (BOX-01–06, FRESH-01–05, CFG-01–04, MCP-01–06).

</domain>

<decisions>
## Implementation Decisions

### Aarstiderne Data Source
- **D-01:** The catalog page URL (e.g., `aarstiderne.com/dagligvarer/frugt-og-grontkasser/premium/avlernes-mixkasse-6-kg`) is a public page — no authentication required. The product page lists weekly box contents for all subscribers.
- **D-02:** URL-driven box tracking — user updates the box URL in config to switch subscription types. Server fetches that URL next time, immediately. No history of previous box types.
- **D-03:** Weekly content rotation pattern is unknown (same URL with new items vs new URLs). The API investigation spike (Plan 01-01) must determine this before scraping code is written.

### Translation Approach
- **D-04:** Use local LLM (qwen3.6:27b via Ollama) for ALL Danish→English produce translations. No external translation API (DeepL, Google Translate).
- **D-05:** Cache translations in SQLite after first LLM call — self-building dictionary. Same Danish name always returns the same English translation.
- **D-06:** Pre-seed the translation table with ~50-100 common Danish produce names and their English equivalents at startup. LLM only handles items not in the seed data.

### Freshness Gaps
- **D-07:** When a box item has no match in the USDA FoodKeeper seed data, use LLM (qwen3.6:27b) to estimate freshness window. Prompt with conservative bias — err on shorter shelf life.
- **D-08:** LLM-estimated freshness values are cached in SQLite (same pattern as translations — self-building freshness database).
- **D-09:** User can override/correct any freshness estimate via a tool. Corrections persist and take precedence over both seed data and LLM estimates for future boxes.

### MCP Tool Surface
- **D-10:** Many focused tools (composable for the LLM): separate tools for box contents, freshness state, eating order, storage tips, mark-used, configure delivery, etc. (~6-8 tools in Phase 1).

### Claude's Discretion
- Resources vs tools split: Claude decides which data should be `veggie://` resources (read-only snapshots for LLM context) vs tool responses. Research suggests: resources for stable state (current box, freshness snapshot, delivery schedule, shelf-life DB); tools for actions (fetch/refresh, mark-used, configure).
- Prompts: Claude decides whether to include a basic `freshness_brief` prompt in Phase 1 or defer all prompts to Phase 2 (when LLM service for recipes is built). Recommendation from research: include basic prompts in Phase 1 so the MCP-03 requirement is covered.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project Context
- `.planning/PROJECT.md` — Core value, requirements overview, constraints, key decisions
- `.planning/REQUIREMENTS.md` — 30 v1 requirements with REQ-IDs (Phase 1 covers 21)
- `.planning/ROADMAP.md` — Phase structure, success criteria, plan sketches

### Domain Research
- `.planning/research/STACK.md` — Technology stack with versions (MCP SDK 1.29.0, Drizzle, better-sqlite3, openai npm package)
- `.planning/research/FEATURES.md` — Feature landscape, MCP primitive allocation table (Tools/Resources/Prompts)
- `.planning/research/ARCHITECTURE.md` — Component boundaries, data flow, provider interface, K3s deployment structure
- `.planning/research/PITFALLS.md` — Scraping drift, SQLite on K3s safety, translation accuracy, LLM hallucination guards
- `.planning/research/SUMMARY.md` — Synthesized findings and phase implications

### Infrastructure Reference (external repo)
- `~/src/turingpi/apps/base/hermes/configmap.yaml` — Hermes MCP server registration pattern (how to add this server)
- `~/src/turingpi/mcp/` — Existing MCP server implementations (TypeScript, streamable-http pattern to follow)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- None — greenfield project. No existing code to reuse.

### Established Patterns
- Existing MCP servers on the Turing Pi cluster follow: TypeScript + streamable-http transport + own K3s namespace + ClusterIP Service + Hermes configmap registration
- Ollama is served at 100.121.41.62:11434 with OpenAI-compatible API — use `openai` npm package with `baseURL` override

### Integration Points
- Hermes gateway configmap at `~/src/turingpi/apps/base/hermes/configmap.yaml` — new MCP server entry needed
- K3s namespace — new namespace `mcp-veggie` with Deployment + ClusterIP Service
- Ollama endpoint — 100.121.41.62:11434 over Tailscale

</code_context>

<specifics>
## Specific Ideas

- Translation dictionary should be self-building: LLM translates on first encounter, result cached permanently. This means the system gets better over time without manual maintenance.
- Freshness estimates from LLM should be prompted with conservative bias ("when in doubt, suggest eating sooner rather than later") to prioritize the core value of zero waste.
- The Aarstiderne URL is the single source of truth for which box to track — changing the URL in config immediately switches tracking.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 1-Foundation*
*Context gathered: 2026-06-07*
