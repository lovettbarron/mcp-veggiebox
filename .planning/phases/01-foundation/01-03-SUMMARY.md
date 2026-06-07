---
phase: 01-foundation
plan: 03
subsystem: domain-services
tags: [provider, translation, freshness, delivery, mcp-tools, resources, prompts]
dependency_graph:
  requires: [01-01, 01-02]
  provides: [domain-services, mcp-tools, mcp-resources, hermes-registration]
  affects: [k8s-deployment, phase-2-recipes]
tech_stack:
  added: []
  patterns: [dependency-injection, cache-first-lookup, 3-tier-fallback, perishability-sorting]
key_files:
  created:
    - src/types.ts
    - src/providers/aarstiderne.ts
    - src/services/translation.ts
    - src/services/freshness.ts
    - src/services/delivery.ts
    - k8s/hermes-registration.yaml
  modified:
    - src/tools/box.ts
    - src/tools/config.ts
    - src/resources/index.ts
    - src/prompts/index.ts
    - src/index.ts
decisions:
  - DI pattern for all services (constructor injection of repos + LLM)
  - Domain restriction on set_box_url (aarstiderne.com only per T-01-04)
  - Conservative freshness fallback (3-5 days when LLM fails)
  - Cache invalidation on markItemUsed and set_box_url
metrics:
  duration: 270s
  completed: 2026-06-07T18:39:14Z
  tasks_completed: 2
  files_changed: 11
---

# Phase 1 Plan 3: Domain Services, MCP Tools, and Provider Wiring Summary

**One-liner:** AarstiderneProvider fetches BOM via public API, 3-tier freshness enrichment (USDA/LLM/override) with TTL cache, 9 MCP tools wired via DI

## What Was Built

### AarstiderneProvider (`src/providers/aarstiderne.ts`)
- Extracts productId from page JSON-LD using cheerio
- Calls public BOM API endpoint (no auth needed)
- Maps Components[] to RawBoxItem[] (Danish names, quantity with unit)
- Domain validation (aarstiderne.com only per T-01-04)
- 15s timeout on both page fetch and API call

### TranslationService (`src/services/translation.ts`)
- Cache-first: checks SQLite translation table before LLM call
- Caches successful translations with source='llm'
- Graceful fallback: returns Danish name if LLM fails (Pitfall 3)
- Per T-01-03: only the Danish produce name is sent to LLM

### FreshnessService (`src/services/freshness.ts`)
- 3-tier lookup: USDA seed → cached LLM → fresh LLM call
- User override method (source='user_override') takes precedence
- sortByPerishability: items sorted by refrigerateMin ASC
- Conservative fallback (3-5 days) when all lookups fail

### DeliveryService (`src/services/delivery.ts`)
- Orchestrates: fetch → translate → enrich → sort → persist → cache
- TTL logic: 12h on delivery day, 48h otherwise
- Cache invalidation on markItemUsed and config changes
- Schedule computation from configured delivery day

### MCP Tools (9 total)
- **Box tools (6):** get_current_box, refresh_box_contents, mark_item_used, get_eating_order, get_freshness_status, override_freshness
- **Config tools (3):** configure_delivery, set_box_url, update_family_profile
- All use Zod schema validation on inputs (T-01-01)
- All delegate to service layer (no direct DB access)

### MCP Resources (4)
- veggie://box/current — enriched box snapshot
- veggie://freshness/status — freshness state of active items
- veggie://schedule/upcoming — delivery schedule
- veggie://config — current configuration

### MCP Prompts (1)
- freshness_brief — instructs LLM to summarize box state for family of 3

### Hermes Registration (`k8s/hermes-registration.yaml`)
- URL: http://mcp-veggie.mcp-veggie.svc.cluster.local:3006/mcp
- Timeout: 120s
- Documented as patch instruction for existing ConfigMap

## Verification Results

- `npx tsc --noEmit` — PASS (zero errors)
- `npm run build` — PASS
- Health check (GET /health) — 200 OK
- tools/list — returns 9 tools
- resources/list — returns 4 resources with veggie:// URIs
- prompts/list — returns freshness_brief prompt

## Deviations from Plan

None — plan executed exactly as written.

## Threat Mitigations Applied

| Threat | Mitigation | Location |
|--------|-----------|----------|
| T-01-01 | Zod schema validation on all tool inputs | src/tools/box.ts, src/tools/config.ts |
| T-01-02 | Only structured item names extracted from BOM response | src/providers/aarstiderne.ts (line: map to nameDanish only) |
| T-01-03 | Only single produce name sent to LLM prompts | src/services/translation.ts, src/services/freshness.ts |
| T-01-04 | Domain restriction + z.string().url() validation | src/providers/aarstiderne.ts, src/tools/config.ts |
| T-01-05 | AbortSignal.timeout(15000) on provider; LLM has OpenAI client timeout | src/providers/aarstiderne.ts |

## Known Stubs

None. All stubs from Plan 01-02 have been replaced with real implementations.

## Commits

| Task | Commit | Description |
|------|--------|-------------|
| 1+2 | 09b3077 | feat(01-03): domain services, MCP tools, and provider wiring |

## Self-Check: PASSED
