# Technology Stack

**Project:** mcp-veggie — Veggie Box Freshness-Tracking MCP Server
**Researched:** 2026-06-07
**Confidence:** HIGH for core stack; MEDIUM for produce data sources

---

## Recommended Stack

### MCP Framework

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `@modelcontextprotocol/sdk` | `1.29.0` (stable) | MCP server core, tools, resources, notifications | Only stable option; `2.0.0-alpha.*` splits not yet released |
| `express` | `^4.x` | HTTP server wrapping MCP transport | Official example uses Express; minimal, well-understood, no surprises on K3s |
| `zod` | `v4` (bundled via `zod/v4`) | Tool input schema validation | SDK examples use `zod/v4`; required for `registerTool` schema |

**Streamable-HTTP transport — exact import path (stable 1.29.0):**
```typescript
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
```

> **Warning:** The migration docs and the monorepo `main` branch examples show
> `NodeStreamableHTTPServerTransport` from `@modelcontextprotocol/node` — this is
> the upcoming v2 package split, currently at `2.0.0-alpha.2`. Do NOT use it in
> production yet. Stick with `StreamableHTTPServerTransport` from the stable SDK.

**Session strategy for K3s:** Use `sessionIdGenerator: () => randomUUID()` (stateful mode with in-memory session store). A single-replica K3s deployment doesn't need external session storage; stateless mode (`sessionIdGenerator: undefined`) would lose notification subscriptions between requests.

**MCP notifications pattern (freshness reminders):**
```typescript
// Inside a tool handler, use ctx.mcpReq.notify() for progress/message events
await ctx.mcpReq.notify({
    method: 'notifications/message',
    params: { level: 'warning', data: 'Kohlrabi expires in 1 day' }
});
```

---

### Database

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `drizzle-orm` | `0.45.2` | ORM + schema-as-code + migrations | TypeScript-first; infers row types from schema; SQLite supported via better-sqlite3 adapter |
| `better-sqlite3` | `12.10.0` | SQLite driver | Synchronous API matches MCP tool handler execution model; no async overhead; proven on K3s PVC |
| `drizzle-kit` | `0.31.10` | Migration CLI | Generates SQL from schema diff; run in init containers or startup code |
| `@types/better-sqlite3` | latest | TypeScript types | Required dev dep |

**Why Drizzle over raw better-sqlite3:** Schema-as-TypeScript means compile-time feedback when column names drift. Weekly box data is simple enough that an ORM adds negligible overhead, but the type safety matters when multiple features touch the same tables (box contents, freshness state, delivery schedule).

**Why not Knex:** JavaScript-first; `query()` returns `any[]`; type casting is manual busywork. Dead end for TypeScript projects.

**Why not Prisma:** Prisma requires a daemon (`prisma generate`) and a binary engine; overkill for a single-file SQLite on a K3s PVC.

**Installation:**
```bash
npm install drizzle-orm better-sqlite3
npm install -D drizzle-kit @types/better-sqlite3
```

**Connection pattern:**
```typescript
import { drizzle } from 'drizzle-orm/better-sqlite3';
import Database from 'better-sqlite3';

const sqlite = new Database(process.env.DB_PATH ?? '/data/veggie.db');
const db = drizzle({ client: sqlite });
```

---

### HTTP Client (scraping layer)

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Native `fetch` (Node 18+) | built-in | API sniffing — REST/JSON endpoint calls | Zero dependency; Node 18+ ships it; sufficient for JSON APIs |
| `cheerio` | `1.2.0` | HTML parsing fallback | Fast jQuery-like parsing; no browser overhead; ideal when Aarstiderne returns static or lightly dynamic HTML |
| `playwright` | `1.60.0` | Headless browser fallback | Network interception API lets you intercept XHR/fetch calls; captures JSON APIs that load via JavaScript |

**Scraping strategy (in priority order):**

1. **API sniffing first:** Open Chrome DevTools on aarstiderne.com, filter Network by XHR/Fetch, inspect request/response. Many lazy-loaded sites call a clean JSON REST endpoint. If found, use `fetch()` directly — fastest, most stable.
2. **Cheerio second:** If the page renders server-side HTML, use `fetch()` + `cheerio` to parse product markup. Still no browser spawn.
3. **Playwright last resort:** If content is fully JS-rendered and no clean API exists, use Playwright's `page.route()` to intercept the underlying API calls. Capture the JSON payloads rather than scraping the DOM — this approach survives UI redesigns.

**Why Playwright over Puppeteer:** Playwright supports Chromium, Firefox, and WebKit; first-class TypeScript; `page.route()` interception API is cleaner. Puppeteer is Chromium-only and requires more verbose proxy/interception config. For a K3s cluster, the extra browser binary is already paid for if you need it at all.

**Why not a scraping framework like Crawlee:** Crawlee is excellent for multi-page crawl queues; overkill for a single provider endpoint that runs weekly.

---

### LLM Integration

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `openai` npm package | `6.42.0` | Ollama API client (OpenAI-compatible endpoint) | Ollama exposes `GET /v1/chat/completions`; the official OpenAI SDK works by overriding `baseURL`; better TypeScript types than `ollama` native package for streaming |
| `ollama` npm package | `0.6.3` | **Alternative** native Ollama client | Use if you need Ollama-specific features (model management, embeddings, `think` parameter) |

**Recommended: use `openai` package with custom `baseURL`:**
```typescript
import OpenAI from 'openai';

const llm = new OpenAI({
    baseURL: 'http://100.121.41.62:11434/v1',
    apiKey: 'ollama',  // required by SDK but unused by Ollama
});

// Streaming recipe generation
const stream = await llm.chat.completions.create({
    model: 'qwen3:27b',
    messages: [{ role: 'user', content: prompt }],
    stream: true,
});
```

**Why OpenAI SDK over `ollama` package:** The `openai` package has superior TypeScript generics for streaming (typed `ChatCompletionChunk`), retry/backoff built in, and zero config change needed if you ever want a cloud fallback (just swap `baseURL`). The `ollama` native package is useful for model pull/list operations but not needed for inference.

**Why not Vercel AI SDK (`ai` package):** Extra abstraction layer; provider-agnostic streaming is useful in multi-LLM apps but this project has a single well-defined LLM endpoint. Adds complexity without benefit.

---

### Infrastructure / Runtime

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Node.js | `22.x` (LTS) | Runtime | Matches existing MCP servers on cluster; native `fetch`, `crypto.randomUUID()` built in |
| TypeScript | `5.x` | Language | Required by project; use `"strict": true`, `"moduleResolution": "bundler"` or `"node16"` |
| `tsx` | latest | TypeScript runner (dev) | No compile step during development; same pattern as other MCP servers |
| Docker (multi-stage) | — | Container image | Build stage: `node:22-alpine` + TypeScript compile; runtime stage: `node:22-alpine` minimal |

**K3s-specific notes:**
- Mount SQLite file at `/data/veggie.db` via PVC — use `process.env.DB_PATH` with fallback
- Expose port `3000` (or match cluster convention) for streamable-HTTP `/mcp` endpoint
- No external secret management needed for Ollama (internal Tailscale IP, no auth)
- Playwright on K3s requires the `chromium` browser binary installed in Docker image — use `mcr.microsoft.com/playwright:v1.60.0-jammy` as base if headless browser becomes necessary

---

### Produce Freshness Data

| Source | Format | Coverage | Confidence |
|--------|--------|----------|------------|
| USDA FoodKeeper API | JSON | ~450 items incl. vegetables | HIGH — official USDA endpoint |
| USDA Handbook 66 (Agricultural Research Service) | PDF/tables | Commercial cold storage standards | HIGH — authoritative but not machine-readable |
| Hardcoded seed data (curated JSON) | JSON | Aarstiderne box items (30-50 types) | MEDIUM — manual curation, high accuracy for this use case |

**Recommendation: seed database with curated JSON, not a third-party API at runtime.**

USDA FoodKeeper JSON is available at `https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json` — download once at build/init time, parse, and store in SQLite. The dataset covers ~450 food types including specific vegetables with refrigerated/pantry shelf life in days and storage notes.

Rationale: Runtime dependency on USDA API adds a failure mode. A seeded SQLite table of produce freshness windows (scraped once from FoodKeeper + manually curated for Nordic/Danish produce) is more reliable, faster, and editable without code changes.

**There is no authoritative open-source dataset specifically covering Danish produce names and freshness windows.** The translation gap (Danish → English) must be handled separately (see i18n section).

---

### i18n / Translation

| Technology | Purpose | Why |
|------------|---------|-----|
| `deepl-node` | Danish → English translation of produce names | Official DeepL SDK; free tier (500K chars/month) far exceeds weekly box data volume; superior accuracy for Danish |
| Hardcoded translation map (JSON file) | Known Aarstiderne product names | Zero latency for known items; DeepL only called for cache misses |

**Strategy:** Cache-first translation.
1. On first encounter of a Danish produce name, call DeepL API (`DA` → `EN-US`).
2. Store `{ danish: string, english: string }` in SQLite — never call DeepL for the same name twice.
3. Ship a seed translation map of common Aarstiderne items (30-50 entries) so the system works offline on day one.

**Why DeepL over LibreTranslate:** DeepL accuracy for Danish agricultural terms is significantly better. LibreTranslate is self-hostable but requires running another service on the cluster. DeepL free tier (500K chars/month) is free and more than sufficient for weekly box contents (roughly 200 chars/week).

**Why not i18next or similar i18n frameworks:** These are for UI string localization (key→translated-string lookup), not for translating arbitrary unknown produce names. Wrong tool category.

**Why not Ollama/LLM for translation:** Non-deterministic; adds latency; wastes tokens on a task DeepL handles accurately and cheaply. Reserve LLM tokens for recipe generation and freshness analysis.

---

## Alternatives Considered

| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| MCP transport | `StreamableHTTPServerTransport` (SDK 1.29.0) | `NodeStreamableHTTPServerTransport` (@mcp/node alpha) | Alpha; stable release targeting July 2026; risky for production |
| SQLite ORM | Drizzle | Prisma | Binary engine, generator daemon, overkill for SQLite |
| SQLite ORM | Drizzle | Knex | Returns `any[]`; JavaScript-first; manual TypeScript casting |
| HTTP client | Native fetch + cheerio | axios / got | No extra dep needed; `got` is Node-only ESM-only and adds complexity; `axios` overkill for simple API calls |
| Headless browser | Playwright | Puppeteer | Playwright has cleaner network interception API; multi-browser; first-class TS |
| LLM client | `openai` (custom baseURL) | `ollama` native pkg | OpenAI SDK has better types, retry logic, and zero-friction cloud fallback |
| Translation | DeepL API | LibreTranslate | LibreTranslate requires self-hosting; DeepL has better Danish accuracy; free tier sufficient |
| Translation | DeepL API | Ollama for translation | Non-deterministic; expensive token use for a solved problem |

---

## Installation

```bash
# Core dependencies
npm install @modelcontextprotocol/sdk express
npm install drizzle-orm better-sqlite3
npm install openai
npm install cheerio deepl-node

# Optional: headless browser (only if API sniffing fails)
npm install playwright
npx playwright install chromium

# Dev dependencies
npm install -D typescript tsx drizzle-kit @types/better-sqlite3 @types/express @types/node
```

---

## Sources

- MCP SDK stable (1.29.0): `@modelcontextprotocol/sdk` on npm; `dist/esm/server/streamableHttp.js` confirmed via package inspection
- MCP SDK migration docs (v2 package split): https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/migration.md
- Streamable HTTP rationale: https://blog.fka.dev/blog/2025-06-06-why-mcp-deprecated-sse-and-go-with-streamable-http/
- Drizzle ORM SQLite setup: https://orm.drizzle.team/docs/get-started-sqlite
- Knex vs Drizzle comparison: https://www.pkgpulse.com/guides/knex-vs-drizzle-2026
- Playwright vs Puppeteer scraping: https://www.firecrawl.dev/blog/playwright-vs-puppeteer
- USDA FoodKeeper JSON: https://catalog.data.gov/dataset/fsis-foodkeeper-data
- Ollama OpenAI compatibility: https://ollama.com/blog/openai-compatibility
- DeepL Node SDK: https://github.com/DeepLcom/deepl-node (free tier: 500K chars/month)
- MCP notifications API: https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/server.md
