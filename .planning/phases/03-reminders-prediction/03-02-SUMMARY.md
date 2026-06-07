---
phase: 03-reminders-prediction
plan: 02
subsystem: prediction
tags: [preview, scraping, seasonal, llm, cache]
dependency_graph:
  requires: [03-01]
  provides: [preview_next_delivery tool, seasonal context LLM, PreviewService]
  affects: [src/index.ts, src/services/llm.ts]
tech_stack:
  added: []
  patterns: [cheerio HTML parsing, Promise.allSettled concurrent fetch, graceful fallback]
key_files:
  created:
    - src/services/preview.ts
    - src/tools/preview.ts
  modified:
    - src/services/llm.ts
    - src/index.ts
decisions:
  - "Pragmatic cheerio parsing with 3 fallback strategies for unknown page structure"
  - "Promise.allSettled for concurrent page fetch + LLM call — independent failure"
  - "Scraped items never sent to LLM (T-03-02-05 mitigation)"
metrics:
  duration: "4 minutes"
  completed: "2026-06-07"
  tasks_completed: 2
  tasks_total: 2
  files_created: 2
  files_modified: 2
requirements_completed: [PRED-02, PRED-03]
---

# Phase 3 Plan 02: Preview Next Delivery Summary

**One-liner:** Scrapes Aarstiderne menu page for upcoming box preview, enriched with LLM seasonal context for Danish organic produce, cached 6h with graceful fallback.

## What Was Built

1. **generateSeasonalContextLLM** (src/services/llm.ts) — LLM function that describes what's typically in season for Danish organic farms in a given month. Never throws; returns fallback string on failure.

2. **PreviewService** (src/services/preview.ts) — Fetches Aarstiderne "Ugens menuer" page, parses produce items via cheerio with multiple selector strategies, combines with seasonal context. Cached for 6 hours. On scrape failure, returns `scraped: false` with seasonal context only.

3. **preview_next_delivery tool** (src/tools/preview.ts) — MCP tool with optional `force_refresh` parameter. Returns NextDeliveryPreview JSON.

4. **Index wiring** (src/index.ts) — PreviewService instantiated and registerPreviewTools called. Total: 15 MCP tools.

## Commits

| Task | Commit | Description |
|------|--------|-------------|
| 1+2 | 91aa8e2 | feat(03-02): preview_next_delivery with seasonal context |

## Deviations from Plan

None - plan executed exactly as written.

## Threat Mitigations Applied

- T-03-02-01: Only text content extracted from DOM nodes via cheerio; no HTML executed
- T-03-02-03: AbortSignal.timeout(15000) on fetch; withRetry 3-attempt cap on LLM
- T-03-02-05: Scraped items never sent to LLM; LLM receives only month number

## Known Stubs

None. All data flows are wired end-to-end.

## Self-Check: PASSED
