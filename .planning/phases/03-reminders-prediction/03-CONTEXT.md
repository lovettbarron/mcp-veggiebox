# Phase 3: Reminders & Prediction - Context

**Gathered:** 2026-06-07
**Status:** Ready for planning
**Source:** Auto-derived from REQUIREMENTS.md and Phase 1-2 implementation

<domain>
## Phase Boundary

Add time-aware features: pull-based end-of-life alerts (`check_alerts`), day-before-delivery clearout summaries, and next-box content prediction from Aarstiderne "Ugens menuer" page scrape. Notifications are pull-based only — MCP server-push is out of scope (protocol support immature). Requirements: FRESH-06, PRED-01, PRED-02, PRED-03.

</domain>

<decisions>
## Implementation Decisions

### Alerts
- **D-01:** `check_alerts` is a pull-based MCP tool — Hermes (or user) calls it on a schedule. Server does NOT push notifications. This is a conscious design choice per CLAUDE.md key decisions.
- **D-02:** Alert threshold: items within 1-2 days of end-of-life (freshnessMin remaining ≤ 2 from delivery date).
- **D-03:** Each alert includes the item name, days remaining, and a "suggested same-day use" (quick recipe idea from LLM or static tip).

### Clearout Summary
- **D-04:** Day-before-delivery summary is a tool (`get_clearout_summary`) that Hermes can call the day before scheduled delivery. Lists remaining items with suggested uses to prevent waste.
- **D-05:** Uses delivery_day from config to determine "day before delivery" — if delivery is Thursday, summary is relevant on Wednesday.

### Next Box Prediction
- **D-06:** `preview_next_delivery` scrapes Aarstiderne "Ugens menuer" page for upcoming week content. This is a best-effort prediction — may not always be available or accurate.
- **D-07:** Seasonal context provided by LLM — what's typical for this time of year in Danish produce.
- **D-08:** Prediction result cached with short TTL (6h) since the upcoming menu may update.

### Hermes Notification Validation
- **D-09:** Do NOT build push notification infrastructure. The MCP `notifications/message` protocol is not reliably surfaced by clients. All reminders are pull-based tools that Hermes calls on a schedule.

### Claude's Discretion
- Whether to use node-cron internally for freshness checks or keep it purely stateless (tools called externally)
- Format of the clearout summary (structured JSON vs narrative text)
- How to handle "Ugens menuer" page being unavailable (graceful fallback to seasonal LLM guess)

</decisions>

<canonical_refs>
## Canonical References

### Phase 1-2 Implementation
- `src/services/delivery.ts` — DeliveryService.getCurrentBox(), getDeliverySchedule()
- `src/services/freshness.ts` — FreshnessService, perishability data
- `src/services/recipe.ts` — RecipeService (can reuse for "suggested use" in alerts)
- `src/services/llm.ts` — LLM functions for seasonal context
- `src/providers/aarstiderne.ts` — Aarstiderne fetch pattern (reuse for menuer page)
- `src/repositories/cache.ts` — CacheRepository for prediction cache
- `src/index.ts` — Server entry point
- `src/types.ts` — Existing types

### Planning
- `.planning/REQUIREMENTS.md` — FRESH-06, PRED-01, PRED-02, PRED-03
- `.planning/ROADMAP.md` — Phase 3 plan structure (03-01, 03-02)

</canonical_refs>

<specifics>
## Specific Ideas

- check_alerts should be lightweight and fast — just compare current freshness data against thresholds, no LLM call needed for the alert list itself (only for "suggested use" per item)
- Clearout summary should prioritize items by urgency: items expiring today > items expiring tomorrow > items with no plan
- Next-box prediction adds value even if imperfect — knowing roughly what's coming helps plan the current week's meals

</specifics>

<deferred>
## Deferred Ideas

- MCP server-push notifications (validate Hermes SSE support — deferred per D-09)
- SchedulerService with node-cron (stateless approach preferred — Hermes handles scheduling externally)

</deferred>

---

*Phase: 3-Reminders & Prediction*
*Context gathered: 2026-06-07 (auto-derived for autonomous execution)*
