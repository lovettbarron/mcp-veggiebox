# Feature Landscape

**Domain:** Produce freshness management / veggie box tracking MCP server
**Researched:** 2026-06-07
**Project:** mcp-veggie (Aarstiderne, family of 3, Denmark)

---

## Table Stakes

Features users expect from any system in this domain. Missing or broken = the server is useless.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Fetch and parse current box contents | Core value proposition — without this nothing else works | High | Aarstiderne uses lazy-loaded content; API sniffing is required before headless browser fallback. No public API documented. Content may live in XHR calls. |
| Display items with storage instructions | Every freshness-tracking app does this; it's the primary read path | Low | USDA FoodKeeper dataset covers 400+ items and is downloadable (catalog.data.gov). Seed a local SQLite table at startup; no runtime API dependency. |
| Optimal eating order based on perishability | Direct expression of the core value: zero waste | Low | Sort by shelf-life-remaining ASC. Requires freshness data per item and a delivery timestamp. |
| Delivery schedule awareness | Without knowing when the next box arrives, eating-order logic is meaningless | Medium | Configurable day-of-week + manual override. Store in SQLite. Optionally parse delivery confirmation emails as future enhancement. |
| Bilingual produce names (Danish + English) | Box contents arrive in Danish; family speaks English | Medium | Seed a translation table. Use local LLM (qwen3.6:27b) as fallback for items not in the seed table — the model knows common produce names. |
| Cache provider responses | Required for resilience and for not hammering the site daily | Low | SQLite with a `fetched_at` timestamp. Invalidate after a configurable TTL (e.g., 12 hours on delivery day, 48 hours otherwise). |

---

## Differentiators

Features that add real value for this specific household but are not universal expectations.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Picky-7-year-old recipe mode | Generic recipe generation ignores a real constraint in this household | Medium | Requires a `family_profile` config (ages, known rejections, accepted preparations). Prompt engineering in local LLM: "suggest ways to serve celeriac that a texture-sensitive 7-year-old would accept." Include hidden-veggie strategies (grated carrot in meatloaf, etc.) as a sub-mode. |
| Waste prevention suggestions | Goes beyond "eat this first" to active preservation advice | Low | Incorporate freezing, pickling, and blanching guidance into the freshness record. USDA FoodKeeper and community sources have reliable data for ~30 common box vegetables. |
| Day-before delivery heads-up | Helps family plan to clear out box before it expands | Low | Simple cron-style check: if `days_until_delivery == 1`, emit a summary of remaining items with suggested same-day uses. |
| End-of-life item reminders | Proactive nudges before items go bad | Medium | Technically possible via MCP notifications but production support is immature (see pitfall below). Reliable implementation: a `check_alerts` tool that Hermes calls on a schedule via its own agent loop rather than relying on server-push. |
| Delivery content prediction | Preview of what's likely in next week's box | High | Aarstiderne publishes upcoming menus ("Ugens menuer") per delivery date. Scraping that page is a secondary parsing target. Also, seasonal patterns (nordic calendar: root veg in autumn, brassicas in winter) can bootstrap predictions when site data is unavailable. |
| Provider-agnostic architecture | Open-source value; future Grødkassen, Årstiderne.se, etc. | Medium | Define a `Provider` interface: `fetchCurrentBox(): BoxItem[]`, `fetchUpcomingBox(): BoxItem[] | null`, `getDeliverySchedule(): Schedule`. Aarstiderne is the reference implementation. |
| Local-LLM recipe generation | Privacy, cost, existing infrastructure on cluster | Medium | Ollama at 100.121.41.62:11434 already running qwen3.6:27b. Configurable fallback to cloud (OpenAI-compatible endpoint) for when the local model is unavailable or quality is insufficient. |
| Configurable language | Makes the server usable for non-English households | Low | `user_language` config drives LLM prompt language and translation target. Low effort for high shareability. |

---

## Anti-Features

Things to explicitly NOT build. Each has a concrete reason and a stated alternative.

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| Mobile app or standalone UI | Out of scope per PROJECT.md; adds surface area unrelated to the MCP server's job | Consume the MCP server from Hermes/Claude Desktop; the AI assistant IS the UI |
| Nutritional tracking / calorie counting | Nutritional apps are a well-solved domain; this server's value is freshness and waste, not diet | Keep all LLM prompts and schema focused on perishability and taste, not macros |
| Shopping list for non-box items | Creates feature creep toward a full grocery assistant; dilutes focus | Limit the item corpus to box contents only; if a recipe needs garlic and there's none in the box, note it as a "pantry staple assumed" in the output |
| Barcode scanning / computer vision freshness detection | ML-based visual spoilage detection requires significant infra and a training dataset; adds latency and complexity | Use static shelf-life data + delivery timestamp to compute freshness; this is accurate enough for weekly-box cadence |
| Payment/subscription management | Read-only is safer legally and technically; Aarstiderne ToS likely prohibits automated writes | Scrape content only; direct users to the Aarstiderne website for account actions |
| Multi-household support | Adds auth complexity, multi-tenancy to schema, config namespacing | Single `household.config.json`; if other families want to use it, they deploy their own instance |
| Push notifications via MCP server-to-client protocol | MCP server-push notifications are technically immature — production implementations hang on subsequent tool calls; no standard message format for notifications exists yet | Implement `check_alerts` as a pull tool; let Hermes call it on a schedule via its agent loop. This is more reliable than relying on async push. |
| Swap/customization of box contents with provider | Would require authenticated write access to Aarstiderne; out of scope and adds auth complexity | Display contents; let user manually log swaps as overrides in local state |

---

## Feature Dependencies

```
fetch_box_contents
  └── translate_names (Danish → English)
  └── assign_freshness_windows (requires shelf-life data seeded at startup)
        └── sort_eating_order
        └── generate_preservation_tips
        └── check_alerts (what is near end-of-life?)
              └── day_before_delivery_summary (requires delivery_schedule)

generate_recipes
  └── fetch_box_contents (need items in the box)
  └── family_profile (picky-child mode requires household config)

predict_next_box
  └── delivery_schedule (need to know when next delivery is)
  └── fetch_upcoming_menu (secondary scrape target: Aarstiderne "Ugens menuer" page)
```

---

## MCP Primitive Allocation

How the features map to MCP's three primitive types (Tools, Resources, Prompts):

| Primitive | Feature | Rationale |
|-----------|---------|-----------|
| **Tool** | `fetch_box_contents` | Has side effect (scrapes site, updates SQLite cache) |
| **Tool** | `check_alerts` | Pull-based notification check; returns items near expiry |
| **Tool** | `mark_item_used` | Writes state (marks item as consumed, updates freshness record) |
| **Tool** | `override_delivery_date` | Writes config state |
| **Resource** | `current_box` (URI: `veggie://box/current`) | Stable, readable data; AI addresses by URI |
| **Resource** | `freshness_state` (URI: `veggie://box/freshness`) | Read-only freshness snapshot; no side effects |
| **Resource** | `delivery_schedule` (URI: `veggie://schedule`) | Static config read |
| **Resource** | `shelf_life_db` (URI: `veggie://data/shelf-life`) | Reference data; consulted, not modified |
| **Prompt** | `suggest_recipes` | Structures LLM reasoning: "given these items and this family profile, suggest 3 recipes" |
| **Prompt** | `eating_order_brief` | Structures LLM output: "write a brief eating plan for the week sorted by perishability" |

Key insight: `check_alerts` is a **Tool** (not a notification) because the reliable pattern is pull-based. Hermes calls it on a schedule; the server does not push unsolicited.

---

## MVP Recommendation

Minimum set for the server to deliver its core value from day one:

**Must ship in Phase 1:**
1. `fetch_box_contents` — scrapes or parses Aarstiderne, caches in SQLite, returns translated item list
2. Static shelf-life data seeded at startup (USDA FoodKeeper dataset covers most nordic box vegetables)
3. `freshness_state` resource — items sorted by days-remaining
4. `suggest_recipes` prompt — LLM prompt with picky-child constraints from household config

**Phase 2 additions:**
5. `check_alerts` tool — end-of-life query, callable on schedule from Hermes
6. `predict_next_box` tool — scrape "Ugens menuer" for upcoming delivery preview
7. `day_before_delivery_summary` — combined alert + prediction + suggested uses

**Defer:**
- Full provider-agnostic refactor: build Aarstiderne concretely first, extract interface after
- Seasonal prediction model: only needed if "Ugens menuer" scraping fails; too speculative for early phases
- Configurable cloud LLM fallback: Ollama is sufficient for MVP; add fallback when a real failure is observed

---

## Data Sources for Shelf Life

| Source | Format | Coverage | Confidence |
|--------|--------|---------|------------|
| USDA FoodKeeper (catalog.data.gov) | XLS / JSON (community wrapper on GitHub: `jelera/food-shelflife-db`) | 400+ items, fridge/freezer/pantry | HIGH — official government data |
| EUFIC seasonal fruit and veg calendar | Web (parseable) | European seasonal patterns | MEDIUM — regional relevance |
| Danish seasonal calendar (gng.dk) | PDF | Nordic-specific, root veg, brassicas | MEDIUM — relevant but requires manual extraction |

Recommendation: seed SQLite with USDA FoodKeeper data at build time; supplement with a small manual table for nordic-specific items (lovage, celeriac, parsnip, white asparagus) that may not be well-represented.

---

## Sources

- [MCP Tools Specification (2025-06-18)](https://modelcontextprotocol.io/specification/2025-06-18/server/tools)
- [MCP Server Patterns: Tools vs Resources vs Prompts](https://dev.to/webbywisp/mcp-server-patterns-tools-vs-resources-vs-prompts-when-to-use-each-5bgp)
- [An Underrated Feature of MCP Servers: Client Notifications](https://gelembjuk.com/blog/post/an-underrated-feature-of-mcp-servers-client-notifications/) — key source for notification immaturity finding
- [USDA FoodKeeper App](https://www.foodsafety.gov/keep-food-safe/foodkeeper-app)
- [FSIS FoodKeeper Data (catalog.data.gov)](https://catalog.data.gov/dataset/fsis-foodkeeper-data)
- [GitHub: jelera/food-shelflife-db](https://github.com/jelera/food-shelflife-db) — REST wrapper over FoodKeeper data
- [EUFIC Seasonal Fruit and Vegetables in Europe](https://www.eufic.org/en/explore-seasonal-fruit-and-vegetables-in-europe)
- [Denmark Vegetable Growing Season](https://gardeningtips.in/growing-vegetables-in-denmark-planting-calendar)
- [Aarstiderne Homepage](https://www.aarstiderne.com) — confirmed "Ugens menuer" (weekly menus) page exists; no public API documented
- [NoWaste App](https://www.nowasteapp.com/) — consumer reference for freshness tracking UX patterns
- [MCP SQLite Pattern](https://metafunctor.com/post/2026-03-20-the-mcp-pattern/) — confirms SQLite-as-cache is the established pattern
