# Architecture Patterns

**Domain:** Veggie box MCP server (produce tracking + freshness + LLM analysis)
**Researched:** 2026-06-07
**Confidence:** HIGH (MCP SDK docs verified via Context7; K3s patterns via official docs)

---

## Recommended Architecture

The server is a single TypeScript process with five internal layers plus a provider plugin
registry. Hermes (the gateway) connects over streamable-HTTP; the process owns its own
SQLite file on a PVC and calls Ollama over Tailscale.

```
┌──────────────────────────────────────────────────────────────┐
│  Hermes / Claude client                                      │
└───────────────────┬──────────────────────────────────────────┘
                    │  POST /mcp  (streamable-HTTP + SSE)
┌───────────────────▼──────────────────────────────────────────┐
│  MCP Transport Layer                                         │
│  McpServer (SDK v2) · StreamableHTTPServerTransport          │
│  Origin validation · MCP-Session-Id management              │
└───────────────────┬──────────────────────────────────────────┘
                    │  tool calls / resource reads
┌───────────────────▼──────────────────────────────────────────┐
│  Tool & Resource Registry                                    │
│  registerTool() · registerResource() (Zod schemas)           │
│  8-12 tools  ·  ~6 resource URIs                            │
└──────┬──────────────────────────────────────┬────────────────┘
       │ domain calls                         │ domain reads
┌──────▼──────────────┐            ┌──────────▼───────────────┐
│  Domain Services    │            │  LLM Service             │
│  DeliveryService    │            │  OpenAI-compat client    │
│  FreshnessService   │            │  base URL env-configured │
│  SchedulerService   │            │  (Ollama default,        │
│  ProviderRegistry   │            │   cloud fallback)        │
└──────┬──────────────┘            └──────────────────────────┘
       │ read/write                          │ used by domain services
┌──────▼──────────────────────────────────────────────────────┐
│  Repository Layer (better-sqlite3, synchronous)              │
│  BoxRepository · DeliveryRepository · FreshnessRepository   │
│  CacheRepository · ConfigRepository                         │
└──────┬──────────────────────────────────────────────────────┘
       │ file I/O
┌──────▼──────────────────────────────────────────────────────┐
│  SQLite file  (PVC mount at /data/veggie.db)                 │
└─────────────────────────────────────────────────────────────┘

  Provider plugins (separate files, loaded by ProviderRegistry)
  ┌───────────────┐  ┌───────────────┐  ┌───────────────────┐
  │ AarstidernePr │  │ OtherBoxPr... │  │ (future provider) │
  │ ovider        │  │               │  │                   │
  └───────────────┘  └───────────────┘  └───────────────────┘
```

---

## Component Boundaries

| Component | Responsibility | Communicates With |
|-----------|---------------|-------------------|
| MCP Transport Layer | HTTP server, SSE streams, session IDs, Origin validation | External: Hermes; Internal: Tool Registry |
| Tool & Resource Registry | Declares MCP surface (tools + resource URIs), routes calls | Transport Layer, Domain Services |
| ProviderRegistry | Holds named provider instances, resolves the active provider | Domain Services |
| VeggieBoxProvider (interface) | Fetch + parse box contents for one service | ProviderRegistry (via interface) |
| AarstiderneProvider | Aarstiderne-specific HTTP fetch / HTML parse | Implements VeggieBoxProvider |
| DeliveryService | Tracks delivery schedule, next-box prediction | ProviderRegistry, DeliveryRepository |
| FreshnessService | Computes eat-by windows, generates eating order | BoxRepository, FreshnessRepository, LLMService |
| SchedulerService | Runs periodic jobs (cache refresh, end-of-life checks) | DeliveryService, FreshnessService, MCP server.notification |
| LLMService | Sends prompts, parses JSON or text responses | Ollama over Tailscale (or cloud endpoint) |
| Repository Layer | SQL read/write, no business logic, synchronous | SQLite file via better-sqlite3 |

**Key boundaries to enforce:**
- Domain Services NEVER import from the Transport Layer. They return plain data; the Tool Registry formats it into MCP `content[]` arrays.
- Providers NEVER touch the database directly. They return raw parsed data; DeliveryService writes to repositories.
- LLMService is stateless — it constructs prompts from arguments, returns structured output. It holds no domain knowledge.

---

## MCP Tool Design

The MCP surface exposed to Hermes/Claude:

### Core Tools (Phase 1)

| Tool | Input | Output | Triggers |
|------|-------|--------|---------|
| `get_current_box` | `{ provider?: string }` | Box contents with Danish + English names | Provider fetch + cache check |
| `get_freshness_status` | `{ item?: string }` | Freshness windows + storage instructions per item | FreshnessService |
| `get_eating_order` | `{}` | Ranked list from most to least perishable | FreshnessService |
| `get_delivery_schedule` | `{ weeks?: number }` | Upcoming delivery dates | DeliveryService |
| `refresh_box_contents` | `{ force?: boolean }` | Acknowledgement + summary of what changed | Provider fetch, cache bypass if force |

### Analysis Tools (Phase 2)

| Tool | Input | Output | Triggers |
|------|-------|--------|---------|
| `generate_recipes` | `{ items?: string[], picky_child?: boolean }` | 3-5 recipe suggestions with prep notes | LLMService |
| `get_meal_plan` | `{ days?: number }` | Day-by-day plan prioritizing perishables | LLMService + FreshnessService |
| `analyze_waste_risk` | `{}` | Items at risk + recommended actions | FreshnessService + LLMService |

### Reminder Tools (Phase 3)

| Tool | Input | Output | Triggers |
|------|-------|--------|---------|
| `set_reminder_config` | `{ days_before_delivery, freshness_threshold }` | Updated config confirmation | ConfigRepository |
| `get_pending_reminders` | `{}` | Outstanding freshness alerts | SchedulerService state |
| `preview_next_delivery` | `{}` | Predicted contents + suggested prep | DeliveryService + LLMService |

### MCP Resource URIs

| URI | Content | When to Use |
|-----|---------|-------------|
| `veggie://box/current` | Current box contents (cached JSON) | LLM context injection |
| `veggie://freshness/status` | Per-item freshness state | LLM context injection |
| `veggie://schedule/upcoming` | Next 4 weeks of deliveries | Planning context |
| `veggie://config` | Current server configuration | Config inspection |
| `veggie://providers` | Registered providers + active | Debugging |
| `veggie://reminders/pending` | Current unacknowledged reminders | Notification context |

Resources are read-only snapshots; tools are the write/action surface.

---

## Provider Plugin Architecture

### Interface Contract

```typescript
interface VeggieBoxProvider {
  readonly name: string;                    // e.g. "aarstiderne"
  readonly displayName: string;             // e.g. "Aarstiderne (DK)"
  readonly defaultLanguage: string;         // source language, e.g. "da"

  // Fetch current box contents. Returns structured data, no DB calls.
  fetchCurrentBox(config: ProviderConfig): Promise<RawBox>;

  // Fetch upcoming delivery dates.
  fetchDeliverySchedule(config: ProviderConfig): Promise<DeliveryDate[]>;

  // Validate provider-specific config at startup.
  validateConfig(config: ProviderConfig): ValidationResult;
}

interface RawBox {
  fetchedAt: Date;
  deliveryDate: Date;
  items: RawBoxItem[];
  sourceLanguage: string;
}

interface RawBoxItem {
  nameInSource: string;        // e.g. "Gulerødder" (Danish)
  quantityDescription: string; // e.g. "500g"
  category?: string;
  imageUrl?: string;
}
```

### ProviderRegistry

```typescript
class ProviderRegistry {
  private providers: Map<string, VeggieBoxProvider>;

  register(provider: VeggieBoxProvider): void;
  resolve(name: string): VeggieBoxProvider;      // throws if not found
  getActive(): VeggieBoxProvider;                // from config
  listAll(): ProviderInfo[];
}
```

Providers are registered at startup in `src/providers/index.ts`. Adding a new provider
is: create `src/providers/myprovider.ts`, implement the interface, add one line in
`index.ts`. No core logic changes.

### Adding a Provider (Developer Contract)

1. Create `src/providers/myprovider.ts` implementing `VeggieBoxProvider`
2. Add to `src/providers/index.ts`: `registry.register(new MyProvider())`
3. Add provider-specific config keys to the config schema
4. Document the required config (account credentials, subscription ID, etc.)

The interface is intentionally narrow: providers only parse, never cache, never call the
LLM, never write to the database.

---

## Data Flow

### Happy Path: Box Contents Fetch

```
Client calls tool: get_current_box
         │
         ▼
Tool Registry routes to DeliveryService.getCurrentBox()
         │
         ▼
CacheRepository.get("box:aarstiderne") ──→ Cache HIT (< 4h old)?
         │                                          │
       MISS                                       RETURN cached RawBox
         │
         ▼
ProviderRegistry.getActive() → AarstiderneProvider
         │
         ▼
AarstiderneProvider.fetchCurrentBox()
  → API sniff first (check for XHR JSON endpoints in browser devtools)
  → Fall back to Cheerio HTML parse if no API found
  → Return RawBox (Danish names, raw data)
         │
         ▼
CacheRepository.set("box:aarstiderne", rawBox, ttl=4h)
         │
         ▼
FreshnessService.enrich(rawBox)
  → Translate Danish → English (LLMService, one-shot)
  → Attach freshness windows from FreshnessRepository (lookup table)
  → Compute eat-by dates from delivery date + freshness window
  → Sort by perishability
         │
         ▼
Tool Registry formats → MCP content[] array → Transport → Hermes
```

### Notification Flow: End-of-Life Alert

```
SchedulerService (node-cron, every 6h)
         │
         ▼
FreshnessService.checkExpiring(threshold=2days)
         │
         ▼
Items found expiring soon?
  NO → done
  YES → build alert payload
         │
         ▼
server.sendLoggingMessage() or notifications/message
  (MCP protocol server-to-client notification over SSE GET stream)
         │
         ▼
Hermes routes notification to user
```

Note: MCP proactive notifications require an active GET SSE connection from the client.
The SchedulerService should store pending alerts in the DB so they surface via
`get_pending_reminders` tool even if no SSE stream is open at alert time.

---

## Caching Strategy

Use a `cache` table in SQLite with `key`, `value` (JSON text), `fetched_at`, `expires_at`.

| Cache Key | TTL | Rationale |
|-----------|-----|-----------|
| `box:{provider}` | 4 hours | Box changes at most once/week; avoid hammering provider site |
| `translation:{hash}` | 30 days | Danish→English translations are stable |
| `freshness_lookup:{item_key}` | 7 days | Freshness windows are reference data, rarely change |
| `delivery_schedule:{provider}` | 24 hours | Schedule can change but rarely same-day |
| `llm_recipes:{box_hash}` | 7 days | Recipes for a given box combo are stable |

Stale-while-revalidate pattern for box contents: return cached data immediately while
triggering async refresh if age > 2h (background, not blocking the tool call).

`CacheRepository` exposes:
- `get(key)` → `T | null` (returns null if missing OR expired)
- `set(key, value, ttlSeconds)` → void
- `getStale(key)` → `{ value: T, age: number } | null` (for stale-while-revalidate)
- `purge(keyPattern)` → count of deleted rows

---

## Notification / Reminder Architecture

### Scheduling

Use `node-cron` inside the process (not a Kubernetes CronJob). This avoids the overhead
of a separate Job object and keeps the scheduling logic co-located with the domain logic.
Since this is a single-replica deployment (one veggie box, one household), distributed
locking is not needed.

```typescript
// SchedulerService.ts
class SchedulerService {
  start(): void {
    // Every 6 hours: check freshness
    cron.schedule('0 */6 * * *', () => this.checkFreshnessAlerts());
    // Daily at 07:00: check delivery day proximity
    cron.schedule('0 7 * * *', () => this.checkDeliveryProximity());
    // Weekly on Sunday 20:00: refresh delivery schedule from provider
    cron.schedule('0 20 * * 0', () => this.refreshDeliverySchedule());
  }
}
```

### Notification Delivery

MCP streamable-HTTP supports server-initiated notifications via a client-opened SSE GET
stream. If Hermes keeps a persistent GET connection, notifications arrive in real time.

If no SSE stream is open, notifications are stored in a `pending_notifications` table
and surfaced via the `get_pending_reminders` tool at next LLM interaction.

This dual-path (push + pull) means reminders are never silently dropped.

---

## LLM Integration Layer

### Design

Ollama exposes an OpenAI-compatible API. Use the official `openai` npm package pointed at
the Ollama base URL. This means swapping to OpenAI/Anthropic/etc. is a config change, not
a code change.

```typescript
interface LLMConfig {
  baseUrl: string;          // e.g. "http://100.121.41.62:11434/v1"
  apiKey: string;           // "ollama" for local; real key for cloud
  defaultModel: string;     // e.g. "qwen3:30b-a3b" (configured per deployment)
  timeoutMs: number;        // 30000 default; 60000 for recipe generation
}

class LLMService {
  constructor(private config: LLMConfig) {}

  async translate(items: string[], fromLang: string, toLang: string): Promise<TranslationResult>;
  async generateRecipes(box: EnrichedBox, constraints: RecipeConstraints): Promise<Recipe[]>;
  async analyzeFreshnessRisk(items: EnrichedBoxItem[]): Promise<RiskAnalysis>;
  async predictNextDelivery(schedule: DeliveryDate[], pastBoxes: RawBox[]): Promise<BoxPrediction>;
}
```

All LLM calls use structured JSON output (response_format: json_object or equivalent).
LLMService wraps errors with retry logic (3 attempts, exponential backoff) because Ollama
can be slow when a model is loading.

### Config via Environment Variables

```
LLM_BASE_URL=http://100.121.41.62:11434/v1
LLM_API_KEY=ollama
LLM_MODEL=qwen3:30b-a3b
LLM_TIMEOUT_MS=30000
```

Changing to cloud: set `LLM_BASE_URL=https://api.openai.com/v1`, real `LLM_API_KEY`,
and `LLM_MODEL=gpt-4o`. No code change.

---

## K3s Deployment Structure

### Namespace and Manifest Layout

```
k8s/
  namespace.yaml          # apiVersion: v1, kind: Namespace, name: mcp-veggie
  deployment.yaml         # single replica, env from secret + configmap
  service.yaml            # ClusterIP, port 3000
  pvc.yaml                # 1Gi, accessModes: ReadWriteOnce, /data mount
  configmap.yaml          # non-secret config (LLM_MODEL, PROVIDER_NAME, etc.)
  secret.yaml             # PROVIDER_CREDENTIALS (managed by SOPS/FluxCD)
  hermes-registration.yaml # ConfigMap in hermes namespace declaring this server
```

### Deployment Key Points

- Single replica. SQLite is not safe for concurrent writers; single replica is the right
  choice at this scale.
- PVC mounted at `/data`. SQLite file lives at `/data/veggie.db`.
- `better-sqlite3` compiled native binary — the Docker image must include build tools OR
  use a prebuilt binary stage. Use a multi-stage Dockerfile with `node:20-alpine` as base
  and compile better-sqlite3 in a build stage.
- Liveness probe: `GET /health` returning 200 (add a tiny health endpoint alongside `/mcp`).
- No ingress required: ClusterIP only, Hermes accesses via in-cluster DNS
  (`mcp-veggie.mcp-veggie.svc.cluster.local:3000`).

### Hermes Gateway Registration ConfigMap

```yaml
# In the hermes namespace (matches existing pattern)
apiVersion: v1
kind: ConfigMap
metadata:
  name: mcp-server-veggie
  namespace: hermes
  labels:
    mcp-server: "true"
data:
  name: "veggie"
  url: "http://mcp-veggie.mcp-veggie.svc.cluster.local:3000/mcp"
  description: "Veggie box contents, freshness tracking, and recipe suggestions"
  capabilities: "tools,resources"
```

---

## Suggested Build Order (Phase Dependencies)

Each phase builds on the layer below. Do not skip the repository layer before building
services — the domain services are untestable without it.

```
Phase 1: Foundation
  1a. SQLite schema + Repository layer (no business logic)
       Tables: boxes, box_items, deliveries, cache, config, pending_notifications
  1b. Provider interface + AarstiderneProvider (fetch + parse only)
       Dependency: must know schema before writing to DB
  1c. DeliveryService + CacheService (basic fetch-cache-return)
       Dependency: 1a + 1b complete
  1d. MCP Transport + 3 core tools: get_current_box, get_freshness_status,
       get_delivery_schedule
       Dependency: 1c complete
  1e. K3s manifests + Docker build
       Dependency: server boots cleanly

Phase 2: Analysis
  2a. LLMService (translation + recipe generation)
       Dependency: 1c complete (needs box data to test prompts)
  2b. FreshnessService enrichment (eat-by dates, eating order)
       Dependency: 2a (translation needed for English output)
  2c. Additional tools: get_eating_order, generate_recipes, get_meal_plan,
       analyze_waste_risk
       Dependency: 2b complete

Phase 3: Reminders
  3a. SchedulerService (node-cron jobs)
       Dependency: 2b (freshness checks) + 1a (pending_notifications table)
  3b. MCP notification push + pending_reminders pull
       Dependency: 3a + MCP SSE GET support verified
  3c. Reminder config tools + delivery preview
       Dependency: 3a + 2a (LLM prediction)
```

---

## Anti-Patterns to Avoid

### Anti-Pattern 1: Provider Logic Touching SQLite
**What:** Provider class calls CacheRepository or BoxRepository directly.
**Why bad:** Makes providers impossible to unit-test without a DB; creates tight coupling
that blocks adding new providers cleanly.
**Instead:** Providers return plain data structures. The Domain Service layer owns
persistence.

### Anti-Pattern 2: LLM Calls Inside Tool Handlers
**What:** Tool handler builds prompt and calls Ollama inline, blocking the MCP response.
**Why bad:** Ollama can take 5-30s for a 27B model. The MCP tool call will appear hung.
SSE streaming helps for long responses but structured-output calls still block.
**Instead:** For expensive LLM calls (recipes, meal plans), check the cache first. For
real-time calls, use progress notifications via `notifications/progress` to indicate
the LLM is working. Pre-compute and cache analysis during scheduled background jobs
where possible.

### Anti-Pattern 3: One Giant Tools File
**What:** All 10+ tool registrations in `index.ts` or `server.ts`.
**Why bad:** Untestable, merges concerns, hard to add new tools in future phases.
**Instead:** Group tools by domain into registration functions:
`registerBoxTools(server, services)`, `registerAnalysisTools(server, services)`,
`registerSchedulingTools(server, services)`. Each function is independently importable.

### Anti-Pattern 4: Headless Browser as First Choice
**What:** Immediately reaching for Playwright/Puppeteer to scrape Aarstiderne.
**Why bad:** Resource-heavy (200MB+ binary), fragile, slow, hard to run in K3s without
special privileges.
**Instead:** Use browser devtools Network tab to identify XHR/fetch requests the Aarstiderne
SPA makes. Most subscription box sites load cart/order data from a JSON API. If a clean
API is found, use axios + Zod. Only fall back to Playwright if no API exists.

### Anti-Pattern 5: Hardcoding Danish-Only Freshness Windows
**What:** `if (name === "Gulerødder") return 14;` embedded in service logic.
**Why bad:** New providers may have different produce names in different languages.
**Instead:** Freshness windows stored in a `freshness_reference` DB table keyed by a
normalized English name. Translation runs first, then freshness lookup is language-agnostic.

---

## Scalability Considerations

This server is intentionally single-household, single-replica. These concerns are
not design goals — they are listed to avoid over-engineering.

| Concern | At current scale (1 household) | If open-sourced for multi-user |
|---------|--------------------------------|-------------------------------|
| SQLite concurrency | Single writer, safe | Switch to Postgres per-instance or connection pooling |
| Provider rate limits | 1 fetch per day, well within limits | Per-user credential isolation needed |
| LLM costs | Local Ollama, near-zero | Per-user quotas + cloud cost tracking |
| Scheduling | node-cron in-process, fine | External job queue (BullMQ) needed |

---

## Sources

- [MCP TypeScript SDK — Context7 (high confidence)](https://github.com/modelcontextprotocol/typescript-sdk)
- [MCP Transports specification (official, 2025-11-25)](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)
- [Streamable HTTP transport details — DeepWiki](https://deepwiki.com/modelcontextprotocol/typescript-sdk/3.5-streamable-http-server-transport)
- [Ollama OpenAI compatibility (official)](https://docs.ollama.com/api/openai-compatibility)
- [The Provider Pattern for LLM abstraction — DEV Community](https://dev.to/pavelespitia/the-provider-pattern-how-i-added-ollama-support-in-50-lines-4nhc)
- [SQLite as MCP cache pattern](https://metafunctor.com/post/2026-03-20-the-mcp-pattern/)
- [better-sqlite3 — npm](https://www.npmjs.com/package/better-sqlite3)
- [MCP resource URI patterns — APXML](https://apxml.com/courses/getting-started-model-context-protocol/chapter-2-defining-resources-and-prompts/uri-schemes-patterns)
- [K3s local path provisioner — official docs](https://docs.k3s.io/add-ons/storage)
- [node-cron scheduling in Node.js — DigitalOcean](https://www.digitalocean.com/community/tutorials/nodejs-cron-jobs-by-examples)
