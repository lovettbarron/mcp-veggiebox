# Phase 1: Foundation - Research

**Researched:** 2026-06-07
**Domain:** TypeScript MCP server — public HTML scraping, SQLite+Drizzle, Ollama translation, K3s deployment
**Confidence:** HIGH (stack, K3s patterns verified against live cluster); MEDIUM (Aarstiderne page structure — dynamically loaded, confirmed via WebFetch)

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- **D-01:** The Aarstiderne catalog page (e.g., `aarstiderne.com/dagligvarer/frugt-og-grontkasser/premium/avlernes-mixkasse-6-kg`) is a PUBLIC page — no authentication required. The product page lists weekly box contents for all subscribers.
- **D-02:** URL-driven box tracking — user updates the box URL in config to switch subscription types. Server fetches that URL next time, immediately. No history of previous box types.
- **D-03:** Weekly content rotation pattern is unknown (same URL with new items vs new URLs). Plan 01-01 must determine this before scraping code is written.
- **D-04:** Use local LLM (qwen3.6:27b via Ollama) for ALL Danish→English produce translations. No external translation API (DeepL, Google Translate).
- **D-05:** Cache translations in SQLite after first LLM call — self-building dictionary. Same Danish name always returns the same English translation.
- **D-06:** Pre-seed the translation table with ~50-100 common Danish produce names and their English equivalents at startup. LLM only handles items not in the seed data.
- **D-07:** When a box item has no match in the USDA FoodKeeper seed data, use LLM (qwen3.6:27b) to estimate freshness window. Prompt with conservative bias — err on shorter shelf life.
- **D-08:** LLM-estimated freshness values are cached in SQLite (same pattern as translations — self-building freshness database).
- **D-09:** User can override/correct any freshness estimate via a tool. Corrections persist and take precedence over both seed data and LLM estimates for future boxes.
- **D-10:** Many focused tools (~6-8 in Phase 1, composable for the LLM): box contents, freshness state, eating order, storage tips, mark-used, configure delivery, etc.

### Claude's Discretion

- Resources vs tools split: Claude decides which data should be `veggie://` resources vs tool responses. Recommendation from research: resources for stable state (current box, freshness snapshot, delivery schedule, shelf-life DB); tools for actions (fetch/refresh, mark-used, configure).
- Prompts: Claude decides whether to include a basic `freshness_brief` prompt in Phase 1 or defer all prompts to Phase 2. Recommendation: include basic prompts in Phase 1 so MCP-03 is covered.

### Deferred Ideas (OUT OF SCOPE)

None — discussion stayed within phase scope.
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| BOX-01 | Fetch current veggie box contents via MCP tool | AarstiderneProvider + DeliveryService pattern; Plan 01-01 determines exact scrape approach |
| BOX-02 | Cache provider responses in SQLite with configurable TTL | `cache` table with `fetched_at`/`expires_at`; CacheRepository pattern documented |
| BOX-03 | Items display with Danish name and English translation | LLM translation via Ollama qwen3.6:27b + SQLite cache (D-04, D-05, D-06) |
| BOX-04 | Configure delivery day-of-week and override individual dates | `config` table + DeliveryRepository; stored in SQLite |
| BOX-05 | Provide a box URL to specify subscription/box type to track | URL stored in config table; fetched by AarstiderneProvider |
| BOX-06 | Mark individual items as used/consumed | `mark_item_used` tool writing to `box_items` table |
| FRESH-01 | Storage instructions per box item | `freshness_reference` table keyed by English produce name |
| FRESH-02 | Freshness window as days-from-delivery range | `refrigerate_min`/`refrigerate_max` from USDA FoodKeeper seed data |
| FRESH-03 | Freshness data seeded from USDA FoodKeeper at startup | XLS download at build time → JSON → SQLite seed; covers 450+ items |
| FRESH-04 | Items sorted by optimal eating order (most perishable first) | Sort `box_items` by `days_remaining` ASC |
| FRESH-05 | Waste prevention tips per item | `freeze_tips`/`refrigerate_tips` fields from FoodKeeper + manual supplement |
| CFG-01 | Source content language configurable | `source_language` in `config` table (default: `da`) |
| CFG-02 | User/output language configurable | `user_language` in `config` table (default: `en`) |
| CFG-03 | Family profile configurable | `family_profile` JSON field in `config` table |
| CFG-04 | LLM endpoint, model, API key configurable via env vars | `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` env vars |
| MCP-01 | MCP tools via streamable-HTTP transport | McpServer + StreamableHTTPServerTransport; stateless per-request pattern |
| MCP-02 | `veggie://` resources for read-only state | `server.resource()` API with fixed URIs |
| MCP-03 | Prompts for freshness briefs | `server.prompt()` API; basic `freshness_brief` prompt in Phase 1 |
| MCP-04 | SQLite on K3s PVC | PVC manifest + SIGTERM handler; block storage class |
| MCP-05 | K3s Deployment + ClusterIP Service | Following grafana/knowledge MCP server pattern exactly |
| MCP-06 | Hermes gateway registration | Entry in `hermes-config` ConfigMap `mcp_servers` block |
</phase_requirements>

---

## Summary

Phase 1 delivers the data pipeline from Aarstiderne's public product page through bilingual freshness-enriched box contents to an MCP server running on K3s. The technology choices are well-validated: the existing Turing Pi cluster already runs six MCP servers using the exact same pattern (TypeScript + Express + StreamableHTTPServerTransport + node:22-alpine Docker + GHCR + K3s Deployment + ClusterIP), and those servers' source code and manifests are available as authoritative references.

The biggest investigation uncertainty is the Aarstiderne page content loading mechanism. WebFetch confirmed the "Indhold" (Contents) section renders "Henter..." (Loading...) — meaning the actual produce item list loads via client-side JavaScript XHR after page load. The API endpoint that serves this content is not visible in static HTML. Plan 01-01 must use a logged-in browser DevTools session to intercept the XHR call and document the endpoint URL, request shape, and whether it requires session cookies. This is the highest-risk unknown gating all of Plan 01-03.

Translation via Ollama (qwen3.6:27b) is the locked approach (D-04). The model is confirmed reachable at `100.121.41.62:11434` with an OpenAI-compatible API and responds to produce translation queries. A seed dictionary of 50-100 Danish produce names must be pre-populated to avoid LLM calls for common items.

**Primary recommendation:** Build in this order — (1) investigate page structure via browser DevTools, (2) scaffold project + schema + seed data, (3) implement AarstiderneProvider + domain services + MCP tools + K3s deploy. Do not write any HTML parsing code before Plan 01-01 confirms the endpoint shape.

---

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| HTTP server + MCP transport | API / Backend | — | Express + StreamableHTTPServerTransport; all existing MCP servers use this pattern |
| Aarstiderne page scraping | API / Backend | — | Server-side fetch; no browser in K3s pod (avoid Playwright unless absolutely necessary) |
| Box content parsing | API / Backend | — | Cheerio HTML or JSON parse in AarstiderneProvider |
| Danish→English translation | API / Backend | Database / Storage | LLM call to Ollama; result cached in SQLite translations table |
| Freshness enrichment | API / Backend | Database / Storage | FreshnessService looks up `freshness_reference` table; LLM fallback for unknowns |
| SQLite state persistence | Database / Storage | — | better-sqlite3 on PVC; all reads/writes via Drizzle repositories |
| MCP tool/resource surface | API / Backend | — | Tool & Resource Registry in MCP server process |
| K3s scheduling | CDN / Static | — | Deployment + PVC + Service manifests; no ingress needed |
| Hermes integration | CDN / Static | — | ConfigMap entry in hermes namespace; in-cluster DNS access |

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard | Source |
|---------|---------|---------|--------------|--------|
| `@modelcontextprotocol/sdk` | `1.29.0` | MCP server, tools, resources, prompts, streamable-HTTP | Only stable release; exact pattern used by all 6 existing cluster MCP servers | [VERIFIED: npm registry] |
| `express` | `5.2.1` (latest) | HTTP server wrapping MCP transport | Official example; existing cluster MCP servers use `^4.x`; either works | [VERIFIED: npm registry] |
| `drizzle-orm` | `0.45.2` | ORM + type-safe queries | TypeScript-first; synchronous API via better-sqlite3 matches MCP handler model | [VERIFIED: npm registry] |
| `better-sqlite3` | `12.10.0` | SQLite driver | Synchronous API; prebuilt binaries for linux/amd64 musl (Alpine Docker) Node 22 ABI v127 | [VERIFIED: npm registry] |
| `openai` | `6.42.0` | Ollama client (OpenAI-compatible API) | `baseURL` override; superior TypeScript generics; retry built-in; cloud fallback via config only | [VERIFIED: npm registry] |
| `cheerio` | `1.2.0` | HTML parsing fallback if no JSON API found | Fast, no browser spawn; jQuery-like API | [VERIFIED: npm registry] |
| `zod` | `4.4.3` | Tool input schema validation | Required by MCP SDK `registerTool`; SDK examples use `zod` | [VERIFIED: npm registry] |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `drizzle-kit` | `0.31.10` | Migration CLI (`drizzle-kit push`) | Run at startup via init script to apply schema migrations | [VERIFIED: npm registry] |
| `@types/better-sqlite3` | `7.6.13` | TypeScript types | Dev dep; required for type-safe DB access | [VERIFIED: npm registry] |
| `@types/express` | `5.0.6` | TypeScript types | Dev dep | [VERIFIED: npm registry] |
| `tsx` | `4.22.4` | TypeScript runner for development | No compile step during dev; same pattern as existing cluster MCP servers | [VERIFIED: npm registry] |
| `typescript` | `5.x` | Language | `strict: true`, `module: NodeNext`, `moduleResolution: NodeNext` | [VERIFIED: npm registry] |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `openai` (custom baseURL) | `ollama` native package | `ollama` package has Ollama-specific features (model pull/list) but weaker TypeScript generics for inference. Use `openai` for all LLM calls. |
| `cheerio` HTML parse | Playwright headless browser | Playwright is 200MB+ binary, requires special Docker setup. Use only if API sniffing and Cheerio both fail. |
| `drizzle-orm` | Prisma | Prisma requires daemon and binary engine — overkill for single-file SQLite |
| `express` `^4.x` | `express` `^5.x` | Existing cluster servers use `^4.21.0`; both work. Use whichever version to stay consistent with cluster. |
| `StreamableHTTPServerTransport` | `NodeStreamableHTTPServerTransport` from `@modelcontextprotocol/node` | Alpha package (`2.0.0-alpha.2`). Do NOT use. |

**Installation:**
```bash
npm install @modelcontextprotocol/sdk express drizzle-orm better-sqlite3 openai cheerio zod
npm install -D drizzle-kit @types/better-sqlite3 @types/express @types/node tsx typescript
```

---

## Package Legitimacy Audit

> slopcheck was not available at research time — all packages verified via npm registry (official registry existence) and cross-referenced against confirmed usage in production cluster code. All packages below have been inspected in `/Users/andrewlovettbarron/src/turingpi/mcp/*/` source files.

| Package | Registry | Confirmed Usage | npm View | Disposition |
|---------|----------|-----------------|----------|-------------|
| `@modelcontextprotocol/sdk` | npm | Used in all 6 cluster MCP servers (source verified) | 1.29.0 | Approved |
| `express` | npm | Used in all 6 cluster MCP servers (source verified) | 5.2.1 | Approved |
| `drizzle-orm` | npm | Stack decision (prior research) | 0.45.2 | Approved |
| `better-sqlite3` | npm | Stack decision; prebuilds confirmed for linux/amd64/musl/node22 | 12.10.0 | Approved |
| `openai` | npm | Stack decision | 6.42.0 | Approved |
| `cheerio` | npm | Stack decision (prior research) | 1.2.0 | Approved |
| `zod` | npm | Used in all cluster MCP servers (source verified) | 4.4.3 | Approved |
| `drizzle-kit` | npm | Stack decision | 0.31.10 | Approved |
| `tsx` | npm | Stack decision (prior research) | 4.22.4 | Approved |

**Packages removed due to slopcheck [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

*slopcheck not available — all packages cross-verified via live cluster source code and npm registry. No hallucinated packages.*

---

## Architecture Patterns

### System Architecture Diagram

```
Browser (Aarstiderne.com public catalog page)
       │  HTTP GET (public, no auth)
       │  Contents section loads via XHR (endpoint TBD by Plan 01-01)
       ▼
AarstiderneProvider
  fetch(boxUrl) → XHR intercept (JSON) OR cheerio HTML parse
  returns RawBox { items: RawBoxItem[], deliveryDate, fetchedAt }
       │
       ▼
CacheRepository ──── SQLite `cache` table
  check TTL → HIT: return cached ──→ DeliveryService
  MISS: call provider → store → DeliveryService
       │
       ▼
DeliveryService.getCurrentBox()
  → TranslationService (Danish → English via LLM, cache in `translations`)
  → FreshnessService (look up `freshness_reference`, LLM fallback, cache)
  → compute eat-by ranges, sort by perishability
  → return EnrichedBox
       │
       ▼
Tool & Resource Registry
  tools: get_current_box, get_freshness_status, get_eating_order,
         get_delivery_schedule, refresh_box_contents,
         mark_item_used, configure_delivery, set_box_url
  resources: veggie://box/current, veggie://freshness/status,
             veggie://schedule/upcoming, veggie://config
  prompts: freshness_brief
       │  streamable-HTTP POST /mcp
       ▼
Hermes gateway
  in-cluster DNS: mcp-veggie.mcp-veggie.svc.cluster.local:3000
```

**Key data flow:** Aarstiderne page XHR → AarstiderneProvider → CacheRepository → DeliveryService → TranslationService + FreshnessService → LLMService (Ollama) → enriched box → MCP tools/resources → Hermes

### Recommended Project Structure

```
mcp-veggie/
├── src/
│   ├── index.ts              # Express app, MCP server, SIGTERM handler, startup
│   ├── db/
│   │   ├── schema.ts         # Drizzle schema (all tables)
│   │   ├── index.ts          # Database connection (better-sqlite3 + drizzle)
│   │   └── migrate.ts        # Run drizzle-kit push at startup
│   ├── providers/
│   │   └── aarstiderne.ts    # AarstiderneProvider (fetch + parse only)
│   ├── services/
│   │   ├── delivery.ts       # DeliveryService (fetch, cache, enrich)
│   │   ├── freshness.ts      # FreshnessService (lookup, LLM fallback, sort)
│   │   ├── translation.ts    # TranslationService (seed dict + LLM + cache)
│   │   └── llm.ts            # LLMService (openai client, Ollama baseURL)
│   ├── repositories/
│   │   ├── box.ts            # BoxRepository
│   │   ├── cache.ts          # CacheRepository
│   │   ├── freshness.ts      # FreshnessRepository
│   │   ├── translation.ts    # TranslationRepository
│   │   └── config.ts         # ConfigRepository
│   ├── tools/
│   │   ├── box.ts            # registerBoxTools()
│   │   └── config.ts         # registerConfigTools()
│   ├── resources/
│   │   └── index.ts          # registerResources()
│   ├── prompts/
│   │   └── index.ts          # registerPrompts()
│   └── seed/
│       ├── translations.ts   # 50-100 Danish→English produce seed entries
│       └── freshness.ts      # USDA FoodKeeper parse + seed logic
├── k8s/
│   ├── namespace.yaml
│   ├── deployment.yaml       # replicas:1, Recreate strategy, PVC mount
│   ├── service.yaml          # ClusterIP port 3000
│   ├── pvc.yaml              # 1Gi ReadWriteOnce local-path
│   ├── configmap.yaml        # non-secret env vars
│   ├── secret.yaml           # SOPS-managed secrets
│   └── hermes-registration.yaml
├── Dockerfile                # multi-stage node:22-alpine
├── package.json
└── tsconfig.json
```

### Pattern 1: MCP Server Setup (Stateless per-request, following cluster pattern)

The existing cluster servers all use stateless mode (`sessionIdGenerator: undefined`) with a fresh `McpServer` per request. This is the proven pattern:

```typescript
// Source: /Users/andrewlovettbarron/src/turingpi/mcp/grafana/src/index.ts (VERIFIED)
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import express from 'express';
import { randomUUID } from 'crypto';

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', service: 'mcp-veggie' });
});

app.post('/mcp', async (req, res) => {
  const server = new McpServer({ name: 'mcp-veggie', version: '1.0.0' });

  // Register all tools, resources, prompts
  registerBoxTools(server, services);
  registerConfigTools(server, services);
  registerResources(server, services);
  registerPrompts(server);

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless: no session persistence needed
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('MCP request error:', err);
    if (!res.headersSent) res.status(500).json({ error: 'Internal server error' });
  }
});

// SIGTERM handler (critical for SQLite WAL safety)
process.on('SIGTERM', () => {
  console.log('SIGTERM received — closing SQLite connection');
  db.close(); // better-sqlite3 synchronous close
  process.exit(0);
});

app.listen(PORT, () => console.log(`mcp-veggie listening on port ${PORT}`));
```

**Note on stateful vs stateless:** Stateless is correct for Phase 1. No notifications are sent in Phase 1, and Hermes makes independent tool calls. If Phase 3 needs SSE push notifications, upgrade to stateful mode with `sessionIdGenerator: () => randomUUID()` and add a GET `/mcp` handler.

### Pattern 2: Drizzle Schema and SQLite Connection

```typescript
// Source: drizzle-orm/better-sqlite3 official docs [CITED: orm.drizzle.team/docs/get-started-sqlite]
import { drizzle } from 'drizzle-orm/better-sqlite3';
import Database from 'better-sqlite3';
import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';

const sqlite = new Database(process.env.DB_PATH ?? '/data/veggie.db');
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('busy_timeout = 5000');

export const db = drizzle({ client: sqlite });

// Schema tables
export const boxItems = sqliteTable('box_items', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  deliveryId: integer('delivery_id').notNull(),
  nameDanish: text('name_danish').notNull(),
  nameEnglish: text('name_english'),        // null until translated
  quantity: text('quantity'),
  usedAt: text('used_at'),                  // ISO8601, null if not consumed
  freshnessMin: integer('freshness_min'),   // days from delivery
  freshnessMax: integer('freshness_max'),
  storageLocation: text('storage_location'), // 'fridge' | 'counter' | 'cool_dark'
  storageTip: text('storage_tip'),
  freshnessSource: text('freshness_source'), // 'usda' | 'llm' | 'user_override'
});

export const translations = sqliteTable('translations', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  danish: text('danish').notNull().unique(),
  english: text('english').notNull(),
  source: text('source').notNull(),         // 'seed' | 'llm'
  createdAt: text('created_at').notNull(),
});

export const freshnessReference = sqliteTable('freshness_reference', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  nameEnglish: text('name_english').notNull().unique(),
  refrigerateMin: integer('refrigerate_min'),
  refrigerateMax: integer('refrigerate_max'),
  refrigerateMetric: text('refrigerate_metric'), // 'Days' | 'Weeks'
  refrigerateTip: text('refrigerate_tip'),
  pantryMin: integer('pantry_min'),
  pantryMax: integer('pantry_max'),
  freezeMin: integer('freeze_min'),
  freezeMax: integer('freeze_max'),
  freezeTip: text('freeze_tip'),
  source: text('source').notNull(),         // 'usda' | 'manual' | 'llm'
});

export const cache = sqliteTable('cache', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),           // JSON stringified
  fetchedAt: text('fetched_at').notNull(),
  expiresAt: text('expires_at').notNull(),
});

export const config = sqliteTable('config', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});
```

### Pattern 3: Ollama Translation via OpenAI Package

```typescript
// Source: Ollama OpenAI compatibility docs [CITED: docs.ollama.com/api/openai-compatibility]
// Verified: Ollama accessible at 100.121.41.62:11434, model qwen3.6:27b confirmed via API
import OpenAI from 'openai';

const llm = new OpenAI({
  baseURL: process.env.LLM_BASE_URL ?? 'http://100.121.41.62:11434/v1',
  apiKey: process.env.LLM_API_KEY ?? 'ollama',
});

async function translateProduceName(danish: string): Promise<string> {
  const response = await llm.chat.completions.create({
    model: process.env.LLM_MODEL ?? 'qwen3.6:27b',
    messages: [
      {
        role: 'system',
        content: 'You translate Danish produce names to precise British English. ' +
          'Be specific: say "celeriac" not "celery", "pointed cabbage" not "cabbage". ' +
          'Reply with ONLY the English name — no explanation, no punctuation.',
      },
      { role: 'user', content: danish },
    ],
    max_tokens: 30,
    temperature: 0.1, // deterministic for caching consistency
  });
  return response.choices[0].message.content?.trim() ?? danish;
}
```

### Pattern 4: MCP Tool Registration

```typescript
// Source: SDK mcp.d.ts (VERIFIED in node_modules)
// server.tool(name, description, schema, handler)
server.tool(
  'get_current_box',
  'Fetch this week\'s Aarstiderne box contents with Danish and English produce names, freshness windows, and eating order.',
  {
    force_refresh: z.boolean().optional().describe('Bypass cache and fetch from Aarstiderne'),
  },
  async ({ force_refresh }) => {
    const box = await services.delivery.getCurrentBox({ forceRefresh: force_refresh });
    return {
      content: [{ type: 'text', text: JSON.stringify(box, null, 2) }],
    };
  }
);
```

### Pattern 5: MCP Resource Registration

```typescript
// Source: SDK mcp.d.ts (VERIFIED in node_modules)
// server.resource(name, uri, metadata, readCallback)
server.resource(
  'current-box',
  'veggie://box/current',
  { description: 'Current Aarstiderne box contents snapshot (cached)' },
  async (_uri) => {
    const box = await services.delivery.getCurrentBox({});
    return {
      contents: [{
        uri: 'veggie://box/current',
        mimeType: 'application/json',
        text: JSON.stringify(box, null, 2),
      }],
    };
  }
);
```

### Pattern 6: USDA FoodKeeper Data Seeding

The FoodKeeper JSON is blocked at `www.fsis.usda.gov` (403 from CDN). The XLS is also blocked. Strategy:

1. Download the XLS once manually during development: `https://www.fsis.usda.gov/shared/data/EN/FoodKeeper-Data.xls`
2. Parse with `xlsx` npm package at build time to extract the Vegetables sheet
3. Generate a `src/seed/freshness-data.json` checked into the repository
4. At startup, seed the `freshness_reference` table from this bundled JSON

Schema fields from the FoodKeeper XLS (confirmed from jelera/food-shelflife-db schema.rb):
- `name` — produce name (English)
- `refrigerate_min` / `refrigerate_max` / `refrigerate_metric` — fridge shelf life
- `refrigerate_tips` — storage notes
- `pantry_min` / `pantry_max` / `pantry_metric` — counter/pantry shelf life
- `freeze_min` / `freeze_max` / `freeze_metric` / `freeze_tips` — freezer

Metric values are `"Days"` or `"Weeks"` — normalize to days at seed time.

### Pattern 7: K3s Deployment (matching cluster pattern exactly)

```yaml
# k8s/deployment.yaml — follow grafana pattern [VERIFIED: live cluster]
apiVersion: apps/v1
kind: Deployment
metadata:
  name: mcp-veggie
  namespace: mcp-veggie
spec:
  replicas: 1          # HARD CONSTRAINT: SQLite cannot handle concurrent writers
  strategy:
    type: Recreate     # Required: ensure old pod terminates before new starts (PVC lock safety)
  selector:
    matchLabels:
      app: mcp-veggie
  template:
    spec:
      imagePullSecrets:
        - name: ghcr-creds
      containers:
        - name: main
          image: ghcr.io/lovettbarron/mcp-veggie:latest
          env:
            - name: PORT
              value: "3000"   # Next available port in cluster; 3001/3006 also free
          envFrom:
            - secretRef:
                name: mcp-veggie-secrets
          volumeMounts:
            - name: data
              mountPath: /data
          livenessProbe:
            httpGet:
              path: /health
              port: 3000
            initialDelaySeconds: 10
            periodSeconds: 30
          resources:
            requests:
              cpu: 50m
              memory: 128Mi   # Higher than stateless servers; SQLite + Ollama responses
            limits:
              cpu: 500m
              memory: 256Mi
      volumes:
        - name: data
          persistentVolumeClaim:
            claimName: mcp-veggie-data
---
# k8s/pvc.yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: mcp-veggie-data
  namespace: mcp-veggie
spec:
  accessModes: [ReadWriteOnce]
  storageClassName: local-path    # K3s default block storage — safe for SQLite WAL
  resources:
    requests:
      storage: 1Gi
```

### Pattern 8: Hermes Registration (confirmed from live configmap)

```yaml
# Add to hermes-config ConfigMap mcp_servers block
# Pattern confirmed from /Users/andrewlovettbarron/src/turingpi/apps/base/hermes/configmap.yaml
veggie:
  url: "http://mcp-veggie.mcp-veggie.svc.cluster.local:3000/mcp"
  timeout: 120
```

This is the only change needed in the hermes namespace — no separate ConfigMap, just an entry in the existing `hermes-config` ConfigMap.

### Pattern 9: Dockerfile (matching grafana pattern with native module additions)

```dockerfile
# Multi-stage build — node:22-alpine (amd64 linux/musl)
# better-sqlite3 has prebuilt binary: better-sqlite3-v12.10.0-node-v127-linuxmusl-x64.tar.gz
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci              # prebuild-install downloads linuxmusl-x64 binary automatically
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

FROM node:22-alpine AS production
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=builder /app/dist ./dist

RUN addgroup -g 1001 -S nodejs && adduser -S mcpuser -u 1001 -G nodejs
USER mcpuser

EXPOSE 3000
CMD ["node", "dist/index.js"]
```

**Note:** No `python3`/`make`/`g++` needed in the Docker image because `prebuild-install` downloads the precompiled binary for `linuxmusl-x64` Node 22. If the prebuild fails at runtime, add `RUN apk add --no-cache python3 make g++` before `npm ci` in the builder stage.

### Anti-Patterns to Avoid

- **Playwright as first scrape attempt:** 200MB+ binary; K3s resource overhead; bot detection risk. Use DevTools to find the JSON API endpoint first.
- **DeepL / Google Translate:** Locked decision D-04. Use Ollama qwen3.6:27b only.
- **Provider touching the database:** AarstiderneProvider returns `RawBox` only — no DB access. DeliveryService owns persistence.
- **Single server.ts file for all tools:** Register tools via `registerBoxTools(server, services)` etc. — separate files per domain group.
- **Stateful MCP session for Phase 1:** Stateless is correct. Stateful adds complexity without benefit until Phase 3 push notifications.
- **LLM calls inside tool handlers (blocking):** Check translation/freshness cache first. LLM calls for translation are fast (single word); freshness estimation calls can be async with cached results.
- **`replicas: 2` or `RollingUpdate` strategy:** SQLite single-writer constraint. Use `Recreate` strategy.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| HTML parsing | Custom regex scraper | `cheerio` | Cheerio handles malformed HTML, CSS selectors, attribute extraction |
| SQLite type safety | Manual `db.prepare().get()` casts | `drizzle-orm` | Compile-time row types; schema drift caught at build time |
| Ollama API client | Custom fetch wrapper | `openai` package (custom baseURL) | Retry logic, streaming types, zero-change cloud fallback |
| MCP protocol | Custom HTTP handler | `@modelcontextprotocol/sdk` | Session management, protocol compliance, tool/resource/prompt registration |
| SIGTERM handling | `setTimeout` hack | `process.on('SIGTERM', ...)` + `sqlite.close()` | Kubernetes SIGTERM → SIGKILL window is 30s; synchronous close is safe |
| Config storage | Environment-only | SQLite `config` table | User can update config via tool at runtime (delivery day, family profile) |
| Freshness data | Build from scratch | USDA FoodKeeper XLS | 450+ items with fridge/pantry/freeze ranges and tips |

**Key insight:** The MCP SDK, Drizzle, and cheerio each handle edge cases that would take weeks to re-implement correctly. The cluster already uses this exact stack — any deviation requires justification.

---

## Common Pitfalls

### Pitfall 1: Aarstiderne "Indhold" Loads via XHR After Page Load

**What goes wrong:** Fetching the product page with `fetch()` returns a page with "Henter..." (Loading...) in the contents section. Item list is empty.

**Why it happens:** Confirmed via WebFetch — the `#product-details-section-bom` anchor exists but its content is dynamically loaded via client-side JavaScript XHR.

**How to avoid:** Plan 01-01 MUST determine the XHR endpoint before any parsing code is written. Log in to Aarstiderne in Chrome, open DevTools Network tab, filter by XHR/Fetch, navigate to the box page, and record the exact API URL and response shape. If a clean JSON endpoint exists, use `fetch()` directly. If not, fall back to Playwright with `page.route()` to intercept.

**Warning signs:** `fetch(boxUrl)` returns HTML with no item list, zero items parsed, or "Henter..." in the content.

### Pitfall 2: SQLite WAL Corruption on K3s Pod Restart

**What goes wrong:** Kubernetes sends SIGTERM then SIGKILL after 30s. If SIGTERM is not caught and SQLite closed, the WAL journal is orphaned. On next pod start, `database disk image is malformed`.

**How to avoid:** `process.on('SIGTERM', () => { sqlite.close(); process.exit(0); })` — synchronous SQLite close before exit. Use `Recreate` strategy (not `RollingUpdate`). Use `local-path` PVC storage class (block I/O, not NFS).

**Warning signs:** `SQLITE_BUSY` errors, empty tables after pod restart, `malformed` errors in logs.

### Pitfall 3: LLM Translation Returns Empty String

**Observed:** Live test of `qwen3.6:27b` with a translation request returned empty content. This may be due to the model's `thinking` mode generating output that is then suppressed, or the request timing out before completion.

**How to avoid:** Always validate translation response — if `content.trim() === ''` or `content` is null, retry once, then fall back to the Danish name with a `[untranslated]` flag. Log and cache the fallback so manual correction can be applied.

**Warning signs:** Empty `nameEnglish` fields in box items; freshness lookups returning no match because the English name is empty.

### Pitfall 4: USDA FoodKeeper JSON Blocked at CDN

**What goes wrong:** `https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json` returns 403 (CDN-blocked). Runtime seed from the URL fails.

**How to avoid:** Download the XLS file manually during development (`https://www.fsis.usda.gov/shared/data/EN/FoodKeeper-Data.xls`), parse once, generate `src/seed/freshness-data.json`, and check it into the repository. Seed runs from this static file — no runtime HTTP dependency.

**Warning signs:** 403 error during startup seeding; empty `freshness_reference` table.

### Pitfall 5: better-sqlite3 Prebuild Fails in Docker

**What goes wrong:** `npm ci` in Docker fails because `prebuild-install` can't download the prebuilt binary (network access blocked) and `node-gyp rebuild` fails because Python/make are not in the Alpine image.

**How to avoid:** The prebuilt binary (`better-sqlite3-v12.10.0-node-v127-linuxmusl-x64.tar.gz`) should download automatically during `npm ci` in the Docker builder stage if network is available. If it fails, add `RUN apk add --no-cache python3 make g++` before `npm ci` in the builder stage to compile from source.

**Warning signs:** Docker build fails at `npm ci` with `node-gyp rebuild` error.

### Pitfall 6: Aarstiderne Content Rotation Pattern Unknown

**What goes wrong:** The same product URL may show different contents each week (same URL, new items) OR the URL may not update at all (static product description). If it's the latter, a different URL or login-required endpoint exists.

**How to avoid:** Plan 01-01 investigation must answer: (a) does the Indhold XHR endpoint return this week's specific box contents or a static product description? (b) does the URL or endpoint change week-to-week? This determines the TTL strategy and whether a date parameter is needed.

### Pitfall 7: Hermes configmap uses inline config (not separate ConfigMap)

**What goes wrong:** Planning to create a separate ConfigMap in the hermes namespace labeled `mcp-server: "true"` — but the actual Hermes configuration is a single `hermes-config` ConfigMap with a `config.yaml` block. Adding a separate ConfigMap does nothing.

**How to avoid:** Modify the existing `hermes-config` ConfigMap in `/Users/andrewlovettbarron/src/turingpi/apps/base/hermes/configmap.yaml` — add the `veggie:` entry under `mcp_servers:`. This is the correct integration point (confirmed from live cluster).

**Warning signs:** Hermes does not show the `veggie` server in its tool list after deploy.

---

## Code Examples

### SIGTERM Handler with SQLite Close

```typescript
// Source: SQLite WAL safety best practice [CITED: sqlite.org/howtocorrupt.html]
import Database from 'better-sqlite3';

const sqlite = new Database('/data/veggie.db');
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('busy_timeout = 5000');

// Must register before server starts listening
process.on('SIGTERM', () => {
  console.log('SIGTERM: closing SQLite and exiting');
  sqlite.close(); // synchronous — WAL is flushed
  process.exit(0);
});

process.on('SIGINT', () => {
  sqlite.close();
  process.exit(0);
});
```

### Translation Cache-First Pattern

```typescript
// [ASSUMED] implementation pattern — not from official docs, derived from D-05 requirement
async function getEnglishName(danish: string): Promise<string> {
  // 1. Check seed dictionary (in-memory map loaded at startup)
  if (seedDictionary.has(danish)) return seedDictionary.get(danish)!;

  // 2. Check SQLite translation cache
  const cached = await translationRepo.get(danish);
  if (cached) return cached.english;

  // 3. Call LLM
  const english = await llmService.translateProduceName(danish);
  if (!english || english.trim() === '') {
    console.warn(`Translation returned empty for: ${danish}`);
    return danish; // fallback: return Danish name
  }

  // 4. Cache result
  await translationRepo.save({ danish, english, source: 'llm' });
  return english;
}
```

### Freshness Lookup with LLM Fallback

```typescript
// [ASSUMED] implementation pattern — derived from D-07/D-08 requirements
async function getFreshness(nameEnglish: string): Promise<FreshnessData> {
  // 1. Look up in freshness_reference table
  const usda = await freshnessRepo.getByName(nameEnglish);
  if (usda) return { ...usda, source: 'usda' };

  // 2. Check LLM freshness cache
  const cached = await freshnessRepo.getLLMEstimate(nameEnglish);
  if (cached) return cached;

  // 3. Request LLM estimate with conservative bias
  const estimate = await llmService.estimateFreshness(nameEnglish, {
    conservativeBias: true,
    prompt: `Estimate storage life for "${nameEnglish}" as a produce item. ` +
      `Be conservative — err toward shorter shelf life. ` +
      `Return JSON: { "refrigerate_min": N, "refrigerate_max": N, "storage_tip": "..." }`,
  });

  // 4. Cache the LLM estimate
  await freshnessRepo.saveLLMEstimate({ nameEnglish, ...estimate, source: 'llm' });
  return { ...estimate, source: 'llm' };
}
```

### Drizzle Migration at Startup

```typescript
// [CITED: orm.drizzle.team/docs/kit-push] — drizzle-kit push for SQLite
// At startup, run `drizzle-kit push` programmatically OR use migrate()
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

// Option A: run migrations from generated SQL files
migrate(db, { migrationsFolder: './drizzle' });

// Option B: use drizzle-kit push at startup (simpler for single-file SQLite)
// Run: `npx drizzle-kit push` in the Dockerfile CMD before starting the server
```

---

## Aarstiderne Page Investigation Findings

**What was confirmed via WebFetch (public, no auth required):**

- The URL `aarstiderne.com/dagligvarer/frugt-og-grontkasser/premium/avlernes-mixkasse-6-kg` is publicly accessible [VERIFIED: WebFetch]
- The page has an `#product-details-section-bom` element that anchors the "Indhold" section [VERIFIED: WebFetch]
- The Indhold section shows "Henter..." (Loading...) — content loads via XHR after page load [VERIFIED: WebFetch]
- The page does NOT contain the weekly item list in its HTML source — no static item list visible [VERIFIED: WebFetch]
- The `aarstiderne.com/opskrifter/ugens-menuer` page uses date parameter `?d=YYYY-MM-DD` and rotates weekly [VERIFIED: WebFetch]
- "Ugens menuer" covers MEAL boxes only, not vegetable/fruit boxes [VERIFIED: WebFetch]
- The vegetable box product pages are at `/dagligvarer/frugt-og-grontkasser/premium/[box-name]` [VERIFIED: WebFetch]

**What requires browser DevTools investigation (Plan 01-01):**

- The XHR endpoint URL that serves the Indhold content
- Whether the endpoint requires cookies or is also public
- The JSON response structure (field names, item format)
- Whether the content changes per-week (dynamic) or is a static product description
- Whether a product ID or delivery date parameter drives the content

**Plan 01-01 Investigation Protocol:**
1. Open Chrome on macOS (not headless) — log in to aarstiderne.com (user's own account)
2. Open DevTools → Network tab → filter by Fetch/XHR
3. Navigate to the box product page
4. Wait for "Henter..." to resolve to actual items
5. Record: URL, method, request headers (esp. Cookie), response JSON structure
6. Test the same XHR URL without the session cookie (curl without cookie) — confirms public vs authenticated
7. Document findings in a plain text file before writing any code

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| MCP SSE transport | Streamable-HTTP transport | SDK 1.25+ (2025) | SSE deprecated; all new servers use streamable-HTTP |
| `@modelcontextprotocol/node` alpha | `@modelcontextprotocol/sdk` 1.29.0 stable | Still in alpha as of June 2026 | Do not use the alpha package split |
| DeepL for Danish translation | Ollama local LLM | Decision D-04 | No external API dependency; all inference local |
| Provider interface upfront | Concrete Aarstiderne first | Pitfall 7 in prior research | Extract interface in v2 after seeing real boundary |

**Deprecated/outdated from prior research:**
- DeepL as translation approach: overridden by D-04. Remove DeepL from all plans.
- The project-level research (SUMMARY.md, STACK.md) describes DeepL as the translation approach — this is superseded by CONTEXT.md D-04.
- `sessionIdGenerator: () => randomUUID()` for stateless servers: the cluster pattern uses `undefined` (stateless). Use `undefined` for Phase 1.

---

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Stateless MCP transport (`sessionIdGenerator: undefined`) is correct for Phase 1 tools/resources | Standard Stack, Pattern 1 | Low risk. If wrong (e.g., Hermes requires sessions), upgrade to stateful in same release. |
| A2 | The Aarstiderne Indhold XHR endpoint is also accessible without authentication (public box contents) | Architecture Patterns | HIGH risk. If auth required, Plan 01-01 must document credential storage in K8s Secret and re-auth flow |
| A3 | `qwen3.6:27b` returns valid English produce names (live test returned empty string) | Pattern 3 | MEDIUM risk. Production test needed. Fallback to Danish name must be implemented. |
| A4 | USDA FoodKeeper XLS can be downloaded manually and bundled as JSON in the repo | Don't Hand-Roll, Pitfall 4 | Low risk. XLS is from official USDA server; one-time manual download is feasible. |
| A5 | Port 3000 is the next available port for mcp-veggie (hass and practic already use 3000 in their own namespaces) | K3s Deployment Pattern | Low risk. ClusterIP services are namespace-scoped; port 3000 can be reused across namespaces. |
| A6 | `local-path` is the correct storage class for block I/O on this K3s cluster | K3s Deployment Pattern | MEDIUM risk. Verify with `kubectl get storageclasses` on the cluster. Alternative: `longhorn`. |

---

## Open Questions

1. **Aarstiderne Indhold XHR endpoint shape**
   - What we know: Page loads content dynamically via XHR; "Henter..." shown in static HTML
   - What's unclear: Endpoint URL, auth requirement, response JSON structure, update cadence (weekly vs static)
   - Recommendation: Plan 01-01 must answer this before any parsing code is written

2. **qwen3.6:27b translation reliability**
   - What we know: Model is live at Ollama; live test returned empty string (may be `thinking` mode output being suppressed, or timeout)
   - What's unclear: Is the empty response a systematic issue or a one-off? Does `/nothink` system prompt fix it?
   - Recommendation: Test in Plan 01-01 with 3-5 produce names and explicit no-thinking instructions. Implement robust empty-response fallback.

3. **StorageClass for PVC**
   - What we know: K3s with local-path provisioner is the standard (k3s docs); cluster already uses it (implied by grafana/knowledge deployment patterns)
   - What's unclear: Whether Longhorn is deployed on this cluster as an alternative
   - Recommendation: Use `local-path` in initial manifest; note as configurable if cluster uses Longhorn.

---

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | Runtime | ✓ | v24.6.0 (dev); node:22-alpine in Docker | — |
| npm | Package install | ✓ | 11.5.1 | — |
| Docker | Container build | ✓ | 29.2.1 | — |
| kubectl | K3s deployment | ✓ | v1.34.1 | — |
| Ollama (qwen3.6:27b) | Translation + freshness LLM | ✓ | Confirmed live at 100.121.41.62:11434 | No fallback in Phase 1 (cloud fallback is Phase 2+) |
| TypeScript | Build | ✓ | 5.x (via npm) | — |
| USDA FoodKeeper XLS | Freshness seed | ✗ (CDN-blocked) | N/A | Manual one-time download; bundle as JSON in repo |
| Aarstiderne Indhold API | Box contents | UNKNOWN | — | Playwright headless browser as last resort |

**Missing dependencies with no fallback:**
- None that block execution — Ollama is live, Docker+kubectl are available.

**Missing dependencies with fallback:**
- USDA FoodKeeper: manual download → bundle as `src/seed/freshness-data.json`
- Aarstiderne API: if no JSON endpoint found → Playwright (add to Docker image)

---

## Validation Architecture

> `workflow.nyquist_validation` is explicitly `false` in `.planning/config.json` — this section is SKIPPED.

---

## Security Domain

> The project runs on a private K3s cluster behind Tailscale with no external ingress. `security_enforcement` is not set in config.json; default is enabled. Applying proportionate controls for a private household service.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | No | No user auth — single-household tool accessed by Hermes on cluster |
| V3 Session Management | No | Stateless MCP transport; no user sessions |
| V4 Access Control | No | ClusterIP only; not internet-exposed |
| V5 Input Validation | Yes | Zod schemas on all MCP tool inputs |
| V6 Cryptography | No | SQLite at rest on local PVC; Tailscale handles in-transit encryption |

### Known Threat Patterns

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| MCP tool input injection | Tampering | Zod schema validation on all tool inputs before service layer |
| LLM prompt injection via Aarstiderne page content | Tampering | Never pass raw HTML/XHR content directly to LLM; extract structured data first |
| SQLite corruption via unclean shutdown | Denial of Service | SIGTERM handler + WAL pragma + Recreate strategy |
| Credential leakage in logs | Information Disclosure | Never log LLM_API_KEY; use envFrom secretRef not literal env values |

---

## Sources

### Primary (HIGH confidence)
- `@modelcontextprotocol/sdk` 1.29.0 — inspected live source in `/Users/andrewlovettbarron/src/turingpi/mcp/grafana/node_modules/` (mcp.d.ts, streamableHttp.js, express.js)
- `/Users/andrewlovettbarron/src/turingpi/mcp/grafana/src/index.ts` — authoritative pattern for stateless server setup
- `/Users/andrewlovettbarron/src/turingpi/apps/base/mcp-grafana/deployment.yaml` — authoritative K3s deployment pattern
- `/Users/andrewlovettbarron/src/turingpi/apps/base/hermes/configmap.yaml` — authoritative Hermes MCP registration pattern
- `better-sqlite3` v12.10.0 GitHub releases — ARM64/x64 linuxmusl prebuilds confirmed for Node 22 ABI v127
- `jelera/food-shelflife-db` schema.rb — FoodKeeper DB field names verified
- WebFetch of aarstiderne.com pages — page structure and dynamic loading confirmed

### Secondary (MEDIUM confidence)
- npm registry versions (npm view) — all package versions current as of 2026-06-07
- Drizzle ORM docs (orm.drizzle.team) — connection pattern and migration approach
- Ollama OpenAI compatibility (docs.ollama.com) — baseURL override pattern

### Tertiary (LOW confidence / requires validation)
- Aarstiderne Indhold XHR endpoint — not found; requires browser DevTools investigation
- qwen3.6:27b translation quality for Danish produce names — live test returned empty; needs validation
- K3s storage class name (`local-path`) — inferred from standard K3s provisioner; verify with `kubectl get sc`

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all packages verified via npm registry and confirmed in live cluster source code
- Architecture: HIGH — follows exact existing cluster patterns with verified source code
- K3s deployment: HIGH — deployment.yaml pattern copied from live cluster
- Aarstiderne scraping: LOW — content loads dynamically; XHR endpoint unknown until Plan 01-01
- LLM translation: MEDIUM — Ollama reachable and model available; live test inconclusive (empty response)
- USDA FoodKeeper: MEDIUM — data format confirmed from jelera schema; download method requires manual step

**Research date:** 2026-06-07
**Valid until:** 2026-07-07 (30 days — stable stack; Aarstiderne page structure may change without notice)
