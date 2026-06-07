---
phase: 03-reminders-prediction
plan: 01
subsystem: alerts
tags: [alerts, freshness, clearout, mcp-tools, pull-based]
dependency_graph:
  requires: [delivery-service, freshness-data]
  provides: [alert-service, check-alerts-tool, clearout-summary-tool]
  affects: [index-ts, tool-count]
tech_stack:
  added: []
  patterns: [constructor-injection, interface-segregation, stateless-computation]
key_files:
  created:
    - src/services/alerts.ts
    - src/tools/alerts.ts
    - tests/alerts.test.ts
    - vitest.config.ts
  modified:
    - src/index.ts
decisions:
  - "Static suggestedUse tips (no LLM) for fast alerts"
  - "Pull-based only: no cron, no scheduler, purely on-demand"
  - "DeliveryServiceIface interface segregation for testability"
metrics:
  duration: "4 minutes"
  completed: "2026-06-07"
  tasks_completed: 2
  tasks_total: 2
---

# Phase 3 Plan 01: Alert Service & Pull-Based Tools Summary

Pull-based freshness alerts with check_alerts (items within N days of end-of-life) and get_clearout_summary (day-before-delivery remaining items sorted by urgency). No push notifications, no cron -- purely on-demand stateless computation. 14 total MCP tools.

## Commits

| Task | Commit | Type | Description |
|------|--------|------|-------------|
| 1 (RED) | e4d1541 | test | Failing tests for AlertService (9 test cases) |
| 1 (GREEN) | 811acce | feat | AlertService implementation -- all tests pass |
| 2 | d42ee39 | feat | Register check_alerts and get_clearout_summary tools, wire into index.ts |

## What Was Built

### AlertService (src/services/alerts.ts)
- `checkAlerts({thresholdDays?})` -- computes days elapsed since shipment, filters items within threshold of end-of-life, classifies urgency (critical/soon)
- `getClearoutSummary()` -- gets delivery schedule, computes days until delivery, returns all remaining items sorted by urgency with priority classification (use-today/use-soon/stable)
- Constructor injection via `DeliveryServiceIface` (interface segregation for testability)
- Static suggestedUse tips -- no LLM calls for speed

### Alert Tools (src/tools/alerts.ts)
- `check_alerts` -- Zod-validated threshold_days param (min 1, max 7, default 2)
- `get_clearout_summary` -- no params, returns full ClearoutSummary object

### Index Wiring (src/index.ts)
- AlertService instantiated with deliveryService dependency
- registerAlertTools called inside /mcp handler
- Total: 14 MCP tools registered

## Deviations from Plan

None -- plan executed exactly as written.

## TDD Gate Compliance

- RED commit: e4d1541 (test) -- 9 failing tests
- GREEN commit: 811acce (feat) -- all tests pass
- REFACTOR: not needed (code clean on first pass)

## Verification Results

- `npx tsc --noEmit` -- zero errors
- `npm run build` -- succeeds
- Tool count in src/tools/alerts.ts: 2
- registerAlertTools references in index.ts: 2 (import + call)
- No scheduler imports (node-cron, setInterval, setTimeout): confirmed absent
- No LLM calls in alerts.ts: confirmed absent
- Total MCP tools: 14

## Self-Check: PASSED

- [x] src/services/alerts.ts exists
- [x] src/tools/alerts.ts exists
- [x] tests/alerts.test.ts exists
- [x] vitest.config.ts exists
- [x] Commit e4d1541 exists
- [x] Commit 811acce exists
- [x] Commit d42ee39 exists
