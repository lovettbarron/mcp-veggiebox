# Phase 1: Foundation - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-06-07
**Phase:** 1-Foundation
**Areas discussed:** Aarstiderne data source, Translation approach, Freshness gaps, MCP tool surface

---

## Aarstiderne Data Source

### Q1: Where do the actual weekly box contents come from?

| Option | Description | Selected |
|--------|-------------|----------|
| Catalog page is enough | The product page lists what's in this week's box for everyone | ✓ |
| Need logged-in view | Actual box contents differ from catalog (customizations) | |
| Not sure | Haven't checked whether catalog page shows actual items | |

**User's choice:** Catalog page is enough
**Notes:** The URL provided is a public product page, no authentication required.

### Q2: How does the weekly content rotation work?

| Option | Description | Selected |
|--------|-------------|----------|
| Same URL, new items | Product page updates weekly | |
| New URL each week | Each week has a different URL | |
| Not sure | Haven't tracked it week-to-week | ✓ |

**User's choice:** Not sure — the scraper should figure it out
**Notes:** Plan 01-01 (API investigation spike) will determine the rotation pattern.

### Q3: Box type switching behavior?

| Option | Description | Selected |
|--------|-------------|----------|
| Yes, URL-driven | Update config URL, server fetches that page next time | ✓ |
| Keep history | Track old box until delivery, then switch | |

**User's choice:** URL-driven — immediate switch on config change.

---

## Translation Approach

### Q1: How should Danish produce names be translated?

| Option | Description | Selected |
|--------|-------------|----------|
| Static dictionary + LLM fallback | Curate ~100 names, LLM for unknowns | |
| Local LLM for everything | Always use qwen3.6:27b for translation | ✓ |
| DeepL API | External API, accurate but not local-first | |

**User's choice:** Local LLM for everything

### Q2: How to handle translation consistency?

| Option | Description | Selected |
|--------|-------------|----------|
| Cache after first translation | Translate once, store in SQLite, self-building dictionary | ✓ |
| Re-translate each time | Fresh translation every fetch | |

**User's choice:** Cache after first translation

### Q3: Pre-seed translations or start cold?

| Option | Description | Selected |
|--------|-------------|----------|
| Pre-seed common items | Ship with ~50-100 common Danish produce translations | ✓ |
| Start cold | No seed data, LLM builds dictionary from scratch | |

**User's choice:** Pre-seed common items

---

## Freshness Gaps

### Q1: What happens when an item isn't in the freshness database?

| Option | Description | Selected |
|--------|-------------|----------|
| LLM estimates freshness | Ask qwen3.6 to estimate shelf life | ✓ |
| Conservative default | Generic "3-5 days, refrigerate" | |
| Flag for user | Show "freshness unknown", let user provide info | |

**User's choice:** LLM estimates freshness

### Q2: How to guard against LLM freshness errors?

| Option | Description | Selected |
|--------|-------------|----------|
| Cache + let user correct | Cache estimate, provide override tool | |
| Conservative bias | Prompt LLM to err on shorter side | |
| Both | Conservative bias + user override tool | ✓ |

**User's choice:** Both — conservative-biased LLM + user-correctable overrides

---

## MCP Tool Surface

### Q1: Tool granularity?

| Option | Description | Selected |
|--------|-------------|----------|
| Few broad tools | get_box returns everything, ~3-4 tools | |
| Many focused tools | Separate tools for each function, ~6-8 tools | ✓ |

**User's choice:** Many focused tools (composable)

### Q2: Resources vs tools?

| Option | Description | Selected |
|--------|-------------|----------|
| Resources for state, tools for actions | veggie:// URIs for read-only data | |
| Everything as tools | No resources, all data via tools | |
| You decide | Claude picks based on Hermes usage | ✓ |

**User's choice:** Claude decides

### Q3: Prompts in Phase 1 or defer?

| Option | Description | Selected |
|--------|-------------|----------|
| Defer to Phase 2 | Data tools/resources only in Phase 1 | |
| Include basic prompts | Add freshness_brief prompt in Phase 1 | |
| You decide | Claude picks | ✓ |

**User's choice:** Claude decides

---

## Claude's Discretion

- Resources vs tools split (D-10 supplement): Claude decides which data is served as `veggie://` resources vs tool responses
- MCP prompts timing: Claude decides whether to include basic prompts in Phase 1 or defer to Phase 2

## Deferred Ideas

None — all discussion stayed within Phase 1 scope.
