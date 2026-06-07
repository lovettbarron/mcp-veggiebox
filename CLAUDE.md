# MCP Veggie

TypeScript MCP server for veggie box freshness tracking, recipe generation, and waste minimization.
Deployed on a Turing Pi K3s cluster alongside Hermes agent gateway.

## Project Context

- **What:** MCP server that analyzes weekly Aarstiderne veggie box deliveries for a family of 3 in Denmark
- **Core Value:** Zero-waste produce management — every item eaten at peak freshness
- **Stack:** TypeScript, MCP SDK 1.29.0, streamable-HTTP, Drizzle + better-sqlite3, Ollama (qwen3.6:27b)
- **Deploy:** K3s namespace, same pattern as other MCP servers in ~/src/turingpi

## Planning

All planning artifacts are in `.planning/`:
- `PROJECT.md` — project context and requirements overview
- `REQUIREMENTS.md` — 30 v1 requirements with REQ-IDs and traceability
- `ROADMAP.md` — 3-phase roadmap (Foundation → Intelligence → Reminders & Prediction)
- `STATE.md` — current phase and progress
- `config.json` — workflow preferences
- `research/` — domain research (stack, features, architecture, pitfalls)

## Key Decisions

- **Local-first LLM:** Use Ollama qwen3.6:27b for recipes/analysis; cloud API as configurable fallback only
- **Pull-based reminders:** `check_alerts` tool (not MCP push notifications — protocol support is immature)
- **API-first scraping:** Investigate Aarstiderne JSON APIs before headless browser
- **Provider-agnostic later:** Build Aarstiderne directly first, extract interface in v2
- **SQLite:** Single file on PVC, WAL mode, single replica, SIGTERM handler

## Workflow

This project uses GSD workflow. Run `/gsd:progress` to check current state.
Next step: `/gsd:discuss-phase 1` or `/gsd:plan-phase 1`
