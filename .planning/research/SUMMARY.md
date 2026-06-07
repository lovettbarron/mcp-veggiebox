# Project Research Summary

**Project:** mcp-veggie — Veggie Box Freshness-Tracking MCP Server
**Domain:** Produce freshness management / subscription box tracking / local-LLM recipe generation
**Researched:** 2026-06-07
**Confidence:** HIGH (stack, architecture); MEDIUM (Aarstiderne scraping specifics, produce data completeness)

## Executive Summary

mcp-veggie is a TypeScript MCP server that bridges a weekly organic vegetable box delivery (Aarstiderne, Danish provider) with an LLM assistant (Hermes on K3s). The server's core loop is: scrape this week's box contents, translate Danish produce names, attach shelf-life windows from a seeded freshness database, and expose the result as MCP tools and resources so an LLM agent can reason about eating order, recipes, and waste prevention. The technology choices are well-established — MCP SDK 1.29.0 with Streamable-HTTP transport, better-sqlite3 via Drizzle ORM on a K3s PVC, and the `openai` npm package pointed at a local Ollama instance — and all have HIGH-confidence documentation backing.

The biggest uncertainties are at the data boundary: Aarstiderne box contents almost certainly require an authenticated session to retrieve, and Danish produce names for niche organic varieties will not translate cleanly via generic machine translation. Both of these must be validated in Phase 1 before any other logic is built, because everything downstream depends on correctly getting box contents into the system. A curated seed dictionary of Aarstiderne produce names (30-50 items) is the single highest-leverage pre-work item.

The two most dangerous architectural decisions are notifications and the provider abstraction. MCP server-push notifications are unreliable across current clients including Claude Desktop; the reminder system must be designed as pull-first (`check_alerts` tool) with push as an optional enhancement validated against Hermes specifically. The provider interface should not be designed upfront — build Aarstiderne concretely in Phase 1 and extract the interface only after the implementation is working, when you have real evidence of what the boundary should be.

---

## Key Findings

### Recommended Stack

The stack is TypeScript-first and pragmatic. MCP SDK 1.29.0 (`@modelcontextprotocol/sdk`) is the only stable choice; the upcoming v2 package split (`@modelcontextprotocol/node`) is in alpha and should not be used. Streamable-HTTP transport replaces deprecated SSE. Drizzle ORM over better-sqlite3 provides compile-time type safety without the binary-engine overhead of Prisma. The `openai` npm package is the recommended Ollama client (via custom `baseURL`) because it has superior TypeScript generics and zero-friction cloud fallback capability.

For scraping, the correct order of operations is: API sniffing via browser DevTools first, Cheerio HTML parsing second, Playwright headless browser only as a last resort. USDA FoodKeeper JSON is the recommended freshness data source (downloadable once, seeded into SQLite, covers 400+ items). DeepL API (free tier at 500K chars/month) handles Danish-to-English translation with a SQLite cache so each name is only translated once.

**Core technologies:**
- `@modelcontextprotocol/sdk` 1.29.0: MCP server and Streamable-HTTP transport — only stable option; avoid alpha v2 split
- `drizzle-orm` + `better-sqlite3`: SQLite ORM — TypeScript-first, synchronous API matches MCP tool handlers, no daemon overhead
- `openai` (custom baseURL to Ollama): LLM client — best TypeScript types, retry logic, cloud fallback via config change only
- `cheerio` 1.2.0: HTML parsing — fast, no browser spawn; use after API sniffing fails
- `deepl-node`: Danish to English translation — free tier sufficient; accuracy superior to LLM translation for produce names
- Node.js 22 LTS, TypeScript 5.x strict mode, `tsx` for dev, multi-stage Docker for K3s

### Expected Features

**Must have (table stakes):**
- Fetch and parse current Aarstiderne box contents with auth — without this nothing works
- Bilingual produce names (Danish + English) via seeded dictionary + DeepL fallback
- Shelf-life windows from USDA FoodKeeper seeded at startup
- Optimal eating order sorted by perishability (days-remaining ASC)
- Delivery schedule awareness (configurable day-of-week + scraped confirmed date)
- Cache with TTL to avoid hammering the provider site

**Should have (differentiators):**
- Picky-7-year-old recipe mode via LLM (household-profile config, hidden-veggie strategies)
- `check_alerts` tool — pull-based end-of-life query callable by Hermes on a schedule
- Day-before delivery summary (clear-out suggestions for remaining items)
- Waste prevention tips (freezing, pickling, blanching guidance per item)
- Upcoming box preview via Aarstiderne "Ugens menuer" page scrape

**Defer (v2+):**
- Provider-agnostic interface (extract after Aarstiderne works; do not design upfront)
- Seasonal prediction model (only needed if "Ugens menuer" scraping fails)
- Configurable cloud LLM fallback (add when a real failure is observed, not speculatively)
- MCP server-push notifications (validate Hermes support first; treat as enhancement)

**Anti-features (explicitly excluded):**
- Mobile/standalone UI — Hermes is the UI
- Nutritional tracking — wrong domain focus
- Payment/subscription management — legal and ToS risk
- Multi-household support — adds auth complexity; deploy separate instances instead

### Architecture Approach

The server is a single TypeScript process with five layers: MCP Transport, Tool & Resource Registry, Domain Services (DeliveryService, FreshnessService, SchedulerService), a synchronous Repository layer over SQLite, and an LLM Service pointing at Ollama. A ProviderRegistry holds named provider implementations behind a narrow interface. Tools are the write/action surface; Resources are read-only snapshots. The `check_alerts` pattern (pull, not push) is the reliable notification strategy. The critical boundary rule is that Domain Services never import from the Transport layer, and Providers never touch the database directly.

**Major components:**
1. MCP Transport Layer — HTTP/SSE, session management, Origin validation, Hermes connection
2. Tool & Resource Registry — 8-12 tools, ~6 resource URIs, Zod input schemas, routes to domain services
3. ProviderRegistry + AarstiderneProvider — fetch/parse only; returns raw data, no DB access
4. Domain Services (Delivery, Freshness, Scheduler) — business logic, own persistence, call LLMService
5. Repository Layer — synchronous SQLite reads/writes via better-sqlite3, no business logic
6. LLMService — stateless prompt construction and response parsing, wraps Ollama/OpenAI endpoint

### Critical Pitfalls

1. **Aarstiderne requires authentication** — Box contents are customer-specific and live behind a logged-in session. Validate with browser DevTools Network panel before writing any code. Plan for session token storage in K8s Secrets and session expiry re-auth from day one. (Phase 1, first investigation step)

2. **MCP notifications not surfaced by most clients** — Claude Desktop and Claude Code do not currently display `notifications/message` in the chat UI. Design the reminder system as `check_alerts` (pull tool) first; treat server-push as a progressive enhancement to validate against Hermes explicitly before building. (Phase 1 validation gate)

3. **Selector drift causes silent wrong data** — Site updates produce empty or incorrect results with no errors. Add structural assertions (non-zero item count, known produce vocabulary) after every scrape and archive raw payloads to SQLite for 4 weeks for change detection. (Phase 1 scraping)

4. **SQLite WAL corruption on K3s pod restart** — Kubernetes sends SIGKILL after SIGTERM timeout; an orphaned WAL journal corrupts the database. Handle SIGTERM explicitly to close the SQLite connection. Use a block storage PVC (local-path or Longhorn), not NFS/CephFS. Enforce replicas: 1. (Phase 1 infrastructure)

5. **Danish produce name mistranslation** — Generic translation renders "spidskål" as "cabbage" instead of "pointed cabbage," mismatching freshness lookups and recipe generation. Build a 30-50 item curated seed dictionary for Aarstiderne's catalogue before implementing freshness lookups. (Phase 1 pre-work)

---

## Implications for Roadmap

Based on the combined research, a three-phase structure is recommended. Phase 1 is entirely about getting trustworthy data in and out before any intelligence is layered on top. Phase 2 adds the LLM-powered analysis that makes the server valuable. Phase 3 handles reminders only after validating the push/pull notification question.

### Phase 1: Foundation — Trustworthy Data In, Clean Data Out

**Rationale:** Every downstream feature depends on correctly fetching and representing box contents. Auth, scraping reliability, Danish to English translation, and freshness data seeding must all be proven before any LLM work begins. These are the highest-risk unknowns.

**Delivers:**
- Authenticated Aarstiderne session handling and box content fetch
- SQLite schema + Repository layer (boxes, box_items, deliveries, cache, translations, freshness_reference, config, pending_notifications)
- USDA FoodKeeper data seeded at startup
- Curated Danish to English translation seed dictionary (30-50 Aarstiderne items) + DeepL cache-miss fallback
- Delivery schedule stored; confirmed scrape date preferred over calculated date
- MCP core tools: `get_current_box`, `get_freshness_status`, `get_eating_order`, `get_delivery_schedule`, `refresh_box_contents`
- MCP resources: `veggie://box/current`, `veggie://freshness/status`, `veggie://schedule/upcoming`
- Structural scraping assertions + raw payload archive (4-week rolling window)
- K3s manifests: Deployment (replicas: 1, SIGTERM handler), PVC (block storage), Service, ConfigMap, Secret, Hermes registration ConfigMap
- Health endpoint (`GET /health`)

**Avoids:** Pitfalls 2 (auth), 3 (selector drift), 4 (WAL corruption), 5 (freshness false precision), 8 (produce mistranslation), 11 (holiday delivery drift), 12 (SQLite multi-replica)

**Research flags:** Phase 1 needs hands-on investigation — the Aarstiderne auth flow and API shape are unknowns that cannot be determined from external research alone.

---

### Phase 2: Analysis — LLM-Powered Intelligence

**Rationale:** Once box contents are reliably available in English with freshness windows, the LLM layer can be built on solid ground. Recipe generation, eating order reasoning, and waste analysis all require Phase 1 to be working correctly.

**Delivers:**
- LLMService wrapping Ollama via `openai` package (env-configurable base URL, 3-attempt retry with exponential backoff)
- `suggest_recipes` prompt with picky-child constraints from household config (`family_profile.json`)
- Ingredient post-processing check (verify all LLM-named ingredients exist in the current box list)
- `generate_recipes`, `get_meal_plan`, `analyze_waste_risk` tools
- `eating_order_brief` prompt
- LLM recipe cache keyed by box hash (7-day TTL)
- FreshnessService enrichment: eat-by date ranges (not single dates), storage assumptions surfaced explicitly

**Avoids:** Pitfall 6 (LLM ingredient hallucination), Pitfall 5 (freshness false precision in outputs)

**Research flags:** Recipe prompt engineering with qwen3:27b for Danish produce + picky-child constraints may need iteration; budget prompt tuning time.

---

### Phase 3: Reminders and Prediction

**Rationale:** Scheduling and notifications come last because they depend on Phase 2 freshness data being reliable, and because Pitfall 1 (notification client support) must be validated against Hermes before building the push infrastructure.

**Delivers:**
- Validate Hermes notification support (gate: if not supported, reminders stay pull-only)
- SchedulerService with `node-cron` (6-hourly freshness check, daily 07:00 delivery proximity, weekly schedule refresh)
- `check_alerts` tool (pull-based; always works regardless of push support)
- Dual-path reminder delivery: SSE push when stream open + `pending_notifications` table fallback
- `get_pending_reminders` tool
- Day-before delivery summary tool
- `preview_next_delivery` tool (scrape "Ugens menuer" page as secondary scrape target)
- `set_reminder_config` tool

**Avoids:** Pitfall 1 (notification unreliability), Pitfall 7 (provider abstraction deferred to this phase or post-v1 after working Aarstiderne implementation is in hand)

**Research flags:** MCP SSE GET stream persistence in Hermes needs direct testing; do not assume it works.

---

### Phase Ordering Rationale

- Auth and scraping must precede everything else — the entire product is useless without correct box contents
- Freshness data seeding and translation dictionary must be built before freshness lookups are wired (not after)
- LLM integration comes in Phase 2 because it requires box data to test prompts meaningfully
- Notifications come last to avoid building infrastructure on an unvalidated assumption (Pitfall 1 is a silent failure)
- Provider interface extraction (Pitfall 7) is deliberately deferred to post-Phase 1; build Aarstiderne concretely, extract the interface from working code only
- SQLite infrastructure choices (block PVC, SIGTERM handler, replicas: 1) are Phase 1 concerns because retrofitting them after data is in production risks corruption

### Research Flags

Phases needing deeper research or hands-on validation during planning:

- **Phase 1 (Aarstiderne auth + scraping):** The API shape, authentication method (session cookie vs. OAuth token vs. API key), and specific endpoint URLs cannot be determined from public information. Highest-uncertainty item in the entire project. Required first step: log into Aarstiderne in a browser with DevTools Network panel open, document every XHR/fetch request and its authentication headers, before writing any code.

- **Phase 3 (Hermes MCP notification support):** Whether Hermes surfaces `notifications/message` to the end user is unknown. Test with a minimal notification send in a connected Hermes session before investing in SchedulerService push infrastructure.

Phases with standard patterns (can proceed without deep research):

- **Phase 1 (SQLite + Drizzle setup):** Well-documented, established pattern. Use the connection pattern from STACK.md directly.
- **Phase 1 (K3s manifests):** Standard Deployment + PVC pattern; ARCHITECTURE.md contains specific YAML templates.
- **Phase 2 (OpenAI SDK + Ollama):** The `baseURL` override pattern is the official Ollama recommendation and is fully documented.

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | All libraries verified via npm and official docs; import paths for SDK 1.29.0 confirmed; Drizzle + better-sqlite3 pattern documented |
| Features | HIGH | Feature set is well-scoped; USDA FoodKeeper data confirmed available; Aarstiderne "Ugens menuer" page confirmed to exist |
| Architecture | HIGH | MCP SDK architecture verified via Context7; K3s patterns via official docs; component boundaries are standard layered-architecture |
| Pitfalls | HIGH | Critical pitfalls (auth, WAL, notification unreliability) have primary source documentation; notification issue confirmed via GitHub issues |
| Aarstiderne auth/API shape | LOW | No public documentation; must be determined hands-on via browser DevTools |
| Danish produce coverage | MEDIUM | USDA FoodKeeper covers most common vegetables; niche Aarstiderne items may need manual curation |

**Overall confidence:** HIGH for technical decisions; LOW for the specific Aarstiderne data access shape (the most critical unknown)

### Gaps to Address

- **Aarstiderne auth method:** Must be investigated before writing any scraping code. Block Phase 1 task ordering on this. The scraper architecture (session cookie persistence vs. OAuth flow vs. stored credentials) depends entirely on what the site requires.

- **Hermes MCP client notification capability:** Do not build SchedulerService push path until this is tested. Simple test: in a Hermes session connected to a minimal MCP server, fire `notifications/message` and check if it appears in the chat UI.

- **qwen3:27b recipe quality with small ingredient lists:** Unknown how well the model handles the constraint "use only these 8 items." Budget prompt tuning time in Phase 2. Use temperature 0.3-0.5 and mandatory ingredient post-processing check to reduce risk.

- **USDA FoodKeeper Nordic produce coverage:** The dataset covers 450+ items but was built for a US market. Items like persillerod (parsley root), portulak (purslane), and Scandinavian brassica varieties may be absent. Budget time in Phase 1 to manually curate 10-20 additional entries.

---

## Sources

### Primary (HIGH confidence)
- `@modelcontextprotocol/sdk` npm (1.29.0) — stable transport imports, session strategy, notification API
- MCP TypeScript SDK via Context7 — architecture patterns, tool/resource/prompt primitives
- Drizzle ORM SQLite docs (orm.drizzle.team) — connection pattern, migration CLI
- Ollama OpenAI compatibility (docs.ollama.com) — baseURL override, model parameter names
- USDA FoodKeeper (catalog.data.gov) — freshness data JSON, 450+ items confirmed
- K3s local path provisioner (docs.k3s.io) — PVC storage class guidance
- SQLite WAL corruption causes (sqlite.org/howtocorrupt.html) — SIGTERM handling requirements

### Secondary (MEDIUM confidence)
- MCP notification client support discussion (github.com/orgs/modelcontextprotocol/discussions/337) — notification immaturity confirmed
- Claude Code notifications/message issue (github.com/anthropics/claude-code/issues/3174) — specific Claude Code gap confirmed
- Playwright vs Puppeteer comparison (firecrawl.dev) — network interception API rationale
- Produce shelf-life variability (postharvest.com) — freshness range vs. point estimate rationale
- SQLite WAL Docker containers, Simon Willison (simonwillison.net) — container-specific WAL guidance
- Streamable HTTP rationale (blog.fka.dev/blog/2025-06-06) — why SSE was deprecated

### Tertiary (LOW confidence / requires hands-on validation)
- Aarstiderne auth flow — not publicly documented; requires browser DevTools investigation
- qwen3:27b recipe quality for constrained ingredient lists — inferred from model size and structured output docs; needs empirical testing

---
*Research completed: 2026-06-07*
*Ready for roadmap: yes*
