# MCP Veggie

## What This Is

An MCP server that analyzes weekly vegetable box deliveries (starting with Aarstiderne in Denmark), tracks freshness windows, suggests optimal eating order and storage prep, generates recipe ideas, and proactively reminds the user when items are nearing end-of-life. Built for a family of 3 (2 adults, 1 picky 7-year-old) with the goal of minimizing food waste and maximizing freshness.

## Core Value

Zero-waste produce management — every item from the box gets eaten at peak freshness or turned into a meal before it goes bad.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] Fetch and parse veggie box contents from provider website (Aarstiderne)
- [ ] Cache provider responses to reduce scraping frequency and handle site changes
- [ ] Display box contents with Danish product names and English translations
- [ ] Provide freshness windows and storage instructions for each item
- [ ] Suggest optimal eating order based on perishability
- [ ] Generate recipe ideas using box contents, considering a picky 7-year-old
- [ ] Track delivery schedule (configurable regular day + ad-hoc changes)
- [ ] Send proactive reminders via MCP notifications when items near end-of-life
- [ ] Give heads-up 1-2 days before next delivery with predicted contents
- [ ] Support configurable country language and user language
- [ ] Use local LLM (Ollama/qwen3.6:27b) by default for all analysis, configurable for cloud fallback
- [ ] Provider-agnostic architecture so other veggie box services can be added

### Out of Scope

- Mobile app or standalone UI — this is an MCP server consumed by Hermes/Claude
- Nutritional tracking or calorie counting — focus is freshness and waste, not diet
- Shopping list generation for items outside the box — box contents only
- Multi-household support — single household configuration
- Payment or subscription management with Aarstiderne — read-only scraping

## Context

- Deployed on a Turing Pi K3s cluster (Mac Mini node for heavy workloads)
- Follows existing MCP server pattern: TypeScript, streamable-http transport, own K3s namespace
- Hermes agent gateway already running with 7 other MCP servers
- Ollama available at 100.121.41.62:11434 (Tailscale) with qwen3.6:27b (27B) and nemotron-3-nano:4b
- Aarstiderne website uses lazy-loaded content — investigate API endpoints before resorting to headless browser
- GitOps deployment via FluxCD + SOPS in ~/src/turingpi

## Constraints

- **Deployment**: Must run on K3s, match existing MCP server patterns (TypeScript, streamable-http)
- **LLM**: Local-first via Ollama (qwen3.6:27b default), cloud API as configurable fallback only
- **Storage**: SQLite on PVC for cached data, delivery schedule, and freshness state
- **Scraping**: API-first approach for Aarstiderne; headless browser only as fallback
- **Language**: All produce names in source language (Danish) with user-language translation (English default)
- **Extensibility**: Provider interface must be clean enough for a developer to add a new veggie box service without touching core logic

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| TypeScript MCP server | Matches all 7 existing MCP servers on the cluster | — Pending |
| SQLite for persistence | Simple, single-file, fits PVC pattern, right scale for weekly box data | — Pending |
| API sniffing before headless browser | Lazy-loaded sites often have clean JSON APIs; lighter, faster, more reliable | — Pending |
| Local-first LLM (configurable) | Privacy, cost, already have qwen3.6:27b running; cloud fallback for edge cases | — Pending |
| MCP notifications for reminders | Native MCP protocol, no external dependencies, Hermes already handles notifications | — Pending |
| Provider-agnostic architecture | User wants to open-source / share; other devs have different box services | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd:complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-06-07 after initialization*
