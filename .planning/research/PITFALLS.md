# Domain Pitfalls

**Domain:** TypeScript MCP server — veggie box scraping, freshness tracking, local LLM recipes, K3s deployment
**Researched:** 2026-06-07

---

## Critical Pitfalls

Mistakes that cause rewrites, silent data corruption, or product-breaking failures.

---

### Pitfall 1: MCP Notifications Are Unreliable for Proactive Reminders

**What goes wrong:** The entire "proactive reminder" requirement assumes the MCP host will surface server-push notifications to the user in real time. In practice, most MCP clients either ignore or silently drop server-to-client notifications. Claude Code currently receives `notifications/message` at the protocol layer but does not display them in the chat interface. Claude Desktop does not support resource subscriptions at all.

**Why it happens:** The MCP spec allows notifications as an optional capability. The protocol was designed for request/response patterns; proactive server-push is a second-class citizen. Client implementors have not prioritized it.

**Consequences:** The entire reminder subsystem appears to work in local testing (MCP Inspector shows them) but never reaches the user. This is a silent failure — no errors, no feedback, just missed reminders.

**Prevention:**
- Before building any notification infrastructure, verify that the target client (Hermes agent gateway) actually processes and surfaces `notifications/message` to the user.
- Design the reminder system so it also works as a pull-based query: "what needs to be eaten today?" must return useful data even if push fails.
- Treat notifications as a progressive enhancement, not a core dependency.
- Check the Hermes gateway's MCP client implementation for notification support before Phase 1 ships.

**Detection:** Test early with a minimal notification send from the running server to a connected client session. If the message doesn't appear in the chat UI, notifications are not viable.

**Phase to address:** Phase 1 — validate the transport assumption before building reminder scheduling logic.

---

### Pitfall 2: Aarstiderne Box Contents Require Authentication

**What goes wrong:** Aarstiderne is a subscription service delivering to 50,000 households. Box contents are customer-specific (personalised box options, substitutions, skipped weeks). The content that matters — *your specific box this week* — almost certainly lives behind a logged-in session, not on public product pages.

**Why it happens:** Veggie box services customise per-subscriber. Public pages show product catalogues, not delivery schedules. The "API sniff first" approach from PROJECT.md is correct, but the API will likely require an authenticated session token extracted from a logged-in browser session.

**Consequences:** Scraper works in development against publicly-accessible pages, shows the wrong box contents in production (or no contents), and is unusable for its core purpose.

**Prevention:**
- Before writing any scraping code, log in to Aarstiderne in a browser with DevTools Network panel open and identify which API endpoint returns the current box contents. Note whether it uses session cookies, OAuth tokens, or API keys.
- The scraper must persist credentials/session tokens securely. Do not bake credentials into container images — use K8s Secrets via SOPS.
- Plan for session expiry: tokens will expire, requiring re-authentication. Build a re-auth flow from the start.

**Detection:** Check the raw Aarstiderne delivery page URL while unauthenticated. If it redirects to login, authentication is required.

**Phase to address:** Phase 1, first task — authentication before any parsing logic.

---

### Pitfall 3: Selector Drift Causes Silent Wrong Data (Not Visible Errors)

**What goes wrong:** Aarstiderne deploys site updates. CSS selectors, DOM structure, and API response shapes change without notice. The scraper continues to run successfully — no exceptions, no HTTP errors — but returns empty arrays, partial data, or the wrong items. A JSON field renamed from `"items"` to `"products"` produces `[]` silently.

**Why it happens:** Web scraping is fragile by nature. E-commerce sites in some industries require weekly selector fixes. The most dangerous scenario is "silent correctness drift" — the pipeline looks healthy but the data is wrong.

**Consequences:** Freshness windows are calculated on stale or empty box contents. Reminders fire for items no longer in the box. The user loses trust in the tool.

**Prevention:**
- Add a structural assertion after every scrape: verify that result count is non-zero, that required fields are present, that item names match expected Danish vegetable vocabulary.
- Store raw scraped payloads (not just parsed results) in SQLite for a rolling 4-week window. If parsing produces different item counts than the prior week, flag it rather than silently replacing.
- Implement a change-detection alert: if the parsed box returns 0 items or differs radically from the previous week's count, log a warning and expose it via a `scraper_status` MCP tool.
- Prefer API endpoint scraping over DOM selectors — API schemas change less frequently than HTML structure.

**Detection:** Zero-item parse results, item counts wildly inconsistent with prior weeks, item names that don't look like Danish produce.

**Phase to address:** Phase 1 (core scraping). Add structural assertions before shipping.

---

### Pitfall 4: SQLite WAL Corruption on K3s Pod Restart Mid-Write

**What goes wrong:** SQLite WAL mode works well for concurrent readers and single-writer access. However, when a K3s pod is killed during an active write transaction (OOMKilled, node drain, deployment rollout), the WAL journal file can be left in an inconsistent state. On some filesystems, `fsync` guarantees are weak enough that a crash leaves the database unrecoverable without the journal files.

**Why it happens:** Kubernetes does not guarantee graceful shutdown — it sends SIGTERM then SIGKILL after a timeout. If the application doesn't catch SIGTERM and flush/close the SQLite connection before SIGKILL fires, the journal is orphaned. Compound risk: if the PVC is on a network filesystem (CephFS, NFS), SQLite's file locking may not work correctly at all, and WAL shared memory (`-shm` file) relies on host-level shared memory that does not exist across separate nodes.

**Consequences:** Database is corrupted. All cached box contents, freshness windows, and delivery history are lost. Recovery requires manual intervention.

**Prevention:**
- Handle `SIGTERM` explicitly in the Node.js process: close the SQLite connection cleanly before exit.
- Use `busy_timeout = 5000` so lock contention retries rather than immediately erroring.
- Never run more than 1 replica of this pod — SQLite cannot safely handle concurrent writers from separate processes/pods even with WAL.
- Confirm the PVC storage class. Use a block storage class (hostPath, local-path, or Longhorn block), not NFS or CephFS, for SQLite. NFS with SQLite WAL is a known corruption vector.
- Implement SQLite backup: periodically copy the `.db` file (while no write is open) to a second location or object storage.
- Keep the `-wal` and `-shm` files on the same PVC as the `.db` file — never separate them.

**Detection:** `SQLITE_BUSY` errors in logs, `database disk image is malformed` on startup, unexpected empty tables.

**Phase to address:** Phase 1 infrastructure setup. Storage class selection must happen before first deploy.

---

## Moderate Pitfalls

Mistakes that cause degraded quality, wasted time, or rework in a bounded area.

---

### Pitfall 5: Freshness Windows Stated With False Precision

**What goes wrong:** The scraper fetches a hardcoded shelf-life value (e.g., "carrots: 14 days"). The actual shelf life of carrots delivered by Aarstiderne this week varies by: how ripe they were at harvest, how long they spent in cold-chain transit, whether the user refrigerates them or leaves them on the counter, and whether they're washed or unwashed. Research shows real-world shelf-life variance of 12+ days for the same produce type across different conditions.

**Why it happens:** Freshness data from external sources (USDA tables, APIs) is a population average, not a point prediction for this specific item on this specific delivery day.

**Consequences:** The system tells the user to eat the spinach "by Thursday" but it's already going off on Tuesday, or it flags perfectly good tomatoes as urgent. Trust erodes.

**Prevention:**
- Present freshness windows as ranges, not single dates. "Eat within 3–7 days" is honest; "best by Tuesday" is overconfident.
- Surface storage assumptions explicitly: "Refrigerated, unwashed. Room temperature: half this estimate."
- Allow the user to mark items as "just delivered, looked very fresh" or "already soft" to adjust the estimate.
- Do not use shelf-life windows as hard facts in recipe recommendations. Use them as priority signals: "this item is more urgent than that one."

**Detection:** User corrects freshness estimates in conversation; items flagged urgent are still fine; items not flagged have gone bad.

**Phase to address:** Phase 1 (freshness data model). Phrase all freshness outputs as estimates with ranges.

---

### Pitfall 6: Local LLM Invents Ingredients or Cooking Steps That Aren't Safe

**What goes wrong:** qwen3:6b or qwen3.6:27b, when asked to generate recipes for a picky child, may produce suggestions that: use ingredients not in the box (hallucination), contradict food safety best practices (undercooking chicken alongside vegetables), suggest unsafe combinations for a 7-year-old (raw kidney beans, excessive chilli), or reference Danish recipes with culturally incorrect preparation methods.

**Why it happens:** LLMs are trained to be helpful and generate plausible-sounding text. When constrained to a small ingredient list, smaller-context portions of the model may "fill gaps" with hallucinated items. Grammar constraints at the token level guarantee valid JSON structure but cannot guarantee valid recipe content.

**Consequences:** A parent follows a recipe suggestion that includes an ingredient that isn't available, or worse, a preparation that poses a safety risk for a child.

**Prevention:**
- The system prompt must be explicit: "Use ONLY these ingredients: [list]. Do not add any ingredient not in this list. If a complete recipe is not possible, say so."
- For child-safety, include a constraint: "This is for a 7-year-old. Avoid raw eggs, undercooked meat, whole nuts, excessive spice."
- Post-process LLM output: verify every ingredient mentioned in the recipe appears in the input box list. If any foreign ingredient appears, flag it or retry.
- Use Ollama's structured output / `format: "json"` parameter to constrain the response schema. This doesn't prevent content hallucination but reduces structural noise.
- Use the larger model (qwen3.6:27b) for recipe generation, not the 4B model. The 4B model (nemotron-nano) is unreliable for constrained ingredient lists.
- Keep temperature low (0.3–0.5) for recipe generation. High temperature increases creativity but also hallucination rate.

**Detection:** Recipes include ingredient names not in that week's box. Recipes omit items that were explicitly listed.

**Phase to address:** Phase 2 (recipe generation). Ingredient post-processing check is mandatory before shipping.

---

### Pitfall 7: Provider Abstraction Built Before the Second Provider Exists

**What goes wrong:** The provider interface is designed to support "any veggie box service." Six months in, the interface turns out to have been designed around Aarstiderne-specific assumptions (e.g., login via web session, weekly delivery, items have Danish names and English translations). A second provider (e.g., UK-based Riverford) has different auth, different delivery schedules, and bilingual content isn't relevant. The abstraction needs to be rebuilt.

**Why it happens:** "Don't abstract until you have at least three concrete use cases" is a well-documented principle. With one provider, every interface decision is a guess. The concrete requirements of Provider 2 will reveal which boundaries were wrong.

**Consequences:** Over-engineered interfaces slow down Phase 1. The abstraction gets refactored anyway when Provider 2 is attempted. Or the abstraction is so rigid that Provider 2 is never added.

**Prevention:**
- In Phase 1, build for Aarstiderne only. Do not design interfaces in advance for unknown providers.
- After Aarstiderne is working, extract a minimal interface that captures what actually varied (not what might vary). This produces a genuine abstraction.
- The clean provider boundary from PROJECT.md is the right goal — just defer the interface design until after you have one working implementation. Refactoring is cheaper than designing the wrong interface upfront.

**Detection:** Interface has more than 3 methods that are never called in the Aarstiderne implementation. Interface has optional fields added "for future providers."

**Phase to address:** Phase 1 — build Aarstiderne directly. Phase 2 or 3 — extract provider interface from working code.

---

### Pitfall 8: Danish Produce Names Lose Meaning in Translation

**What goes wrong:** Machine translation of Danish produce names produces technically correct but contextually useless or misleading English. "Persillerod" → "parsley root" is fine, but "Knoldselleri" might be rendered as "celery" when it's actually "celeriac" — a completely different vegetable with different freshness, storage, and preparation. "Spidskål" (pointed cabbage) might become "cabbage," losing the detail that matters for recipe matching.

**Why it happens:** General-purpose translation models optimise for common usage. Produce names, especially regional Danish varieties and heirloom vegetables favoured by organic box services, sit in the long tail where translation quality degrades. LLM-based translation will confidently produce wrong answers for obscure varieties.

**Consequences:** The user sees "cabbage" in their box, asks for cabbage recipes, and the LLM generates recipes for round cabbage when they have pointed cabbage (different cooking time, texture, and pairing). Freshness windows pulled from a produce database keyed to "cabbage" may be wrong.

**Prevention:**
- Build a curated seed dictionary of Danish → English produce names specifically for Aarstiderne's catalogue. Start with the 30–40 most common items. This is a one-time effort with high leverage.
- Do not rely solely on LLM or generic machine translation for produce names. Use the curated dictionary first, fall back to LLM with explicit produce-domain context, and flag unknowns for manual review.
- Store the source Danish name alongside the English translation in SQLite. When matching against freshness databases or recipe prompts, use the English name but keep the Danish name visible to the user.
- When translating via LLM, use a specific system prompt: "You are translating Danish vegetable and fruit names to British English for a home cook. Be specific: 'celeriac' not 'celery', 'pointed cabbage' not 'cabbage'."

**Detection:** Freshness lookups return no results for an item (the English translation didn't match a known produce name). Recipes treat clearly different vegetables as interchangeable.

**Phase to address:** Phase 1. Build the seed dictionary before writing freshness lookups.

---

## Minor Pitfalls

Nuisances that cause bugs or confusion but are recoverable without rework.

---

### Pitfall 9: Headless Browser as First Approach (Not Last Resort)

**What goes wrong:** Playwright or Puppeteer is reached for immediately because the Aarstiderne site is described as "lazy-loaded." A headless browser is heavier, slower, harder to maintain in K3s, and more likely to be blocked by bot detection than a direct API call.

**Prevention:** Intercept network calls in browser DevTools first. Aarstiderne almost certainly has a JSON API endpoint behind the lazy-loaded React/Next.js frontend. The API endpoint will be faster, more stable, and easier to maintain. Use headless browser only if no API is found and HTML scraping is unavoidable.

**Phase to address:** Phase 1, first investigation step.

---

### Pitfall 10: Seasonal Box Contents Outpace the Freshness Knowledge Base

**What goes wrong:** Aarstiderne is a seasonal, organic box service. In autumn they may include niche items like "havtorn" (sea buckthorn) or unusual root vegetables that have no entry in the freshness data source. The system returns a null freshness window or incorrect data for an item it has never seen.

**Prevention:** Design the freshness lookup to degrade gracefully: if an item has no entry, return a generic range ("most root vegetables: 1–2 weeks refrigerated") rather than null. Log unknown items so they can be added to the curated dictionary over time. Let the LLM fill gaps with explicit acknowledgement that it is estimating.

**Phase to address:** Phase 1. Null-safety in freshness lookup before shipping.

---

### Pitfall 11: Delivery Day Detection Breaks Around Danish Holidays

**What goes wrong:** Aarstiderne adjusts delivery schedules for Danish public holidays (Grundlovsdag, Christmas, Easter week). A simple "weekly on Wednesday" cron will fire for a box that hasn't been delivered, producing stale freshness countdowns and incorrect "delivery tomorrow" alerts.

**Prevention:** Do not derive delivery dates from a pure schedule calculation. Scrape the actual confirmed delivery date from the Aarstiderne account page (the "next delivery" field visible after login). Treat the confirmed delivery date as ground truth; use the schedule only when the scraper fails to retrieve it.

**Phase to address:** Phase 1 (delivery schedule). Always prefer scraped confirmed date over calculated date.

---

### Pitfall 12: SQLite on K3s Restricted to a Single Pod

**What goes wrong:** A future attempt to scale to 2 replicas (for rolling deployment zero-downtime) silently allows two writers to compete on the SQLite file. WAL mode serialises writes but cannot safely coordinate writers from separate processes on separate pods without shared memory on the same host.

**Prevention:** Document in code and deployment manifests that `replicas: 1` is a hard constraint, not a convenience choice. If zero-downtime deployment is needed later, use SQLite's single-writer guarantee with a proper shutdown hook, or migrate to PostgreSQL at that point.

**Phase to address:** Infrastructure setup. Add `replicas: 1` comment to the K8s Deployment with the reason.

---

## Phase-Specific Warning Map

| Phase Topic | Likely Pitfall | Mitigation |
|---|---|---|
| Authentication & first scrape | Box contents behind login (Pitfall 2) | DevTools API investigation before writing any code |
| Scraping infrastructure | Selector drift / silent wrong data (Pitfall 3) | Structural assertions + raw payload archive |
| K3s SQLite setup | WAL corruption on pod restart (Pitfall 4) | SIGTERM handler, block PVC, 1 replica |
| Freshness data model | False precision on shelf life (Pitfall 5) | Return ranges, not dates; surface storage assumptions |
| Danish → English translation | Produce name mistranslation (Pitfall 8) | Seed dictionary built before freshness lookups |
| Recipe generation | LLM ingredient hallucination (Pitfall 6) | Ingredient post-processing check; constrained prompt |
| Notification system | Client may not surface notifications (Pitfall 1) | Validate with Hermes before building scheduler |
| Provider interface | Premature abstraction (Pitfall 7) | Implement Aarstiderne first; extract interface after |
| Delivery schedule | Holiday delivery changes (Pitfall 11) | Scrape confirmed date; don't calculate from schedule |
| Seasonal items | Unknown produce in freshness DB (Pitfall 10) | Graceful degradation + unknown-item logging |

---

## Sources

- MCP notification client support: https://github.com/orgs/modelcontextprotocol/discussions/337
- Claude Code notifications/message issue: https://github.com/anthropics/claude-code/issues/3174
- MCP implementation pitfalls (Nearform): https://nearform.com/digital-community/implementing-model-context-protocol-mcp-tips-tricks-and-pitfalls/
- SQLite WAL Docker containers (Simon Willison): https://simonwillison.net/2026/Apr/7/sqlite-wal-docker-containers/
- SQLite WAL Kubernetes/PVC: https://www.jeeviacademy.com/deploying-a-simple-sqlite-app-on-kubernetes-with-persistent-storage-pvc/
- SQLite corruption causes: https://sqlite.org/howtocorrupt.html
- Vaultwarden K3s SQLite locked issue: https://github.com/dani-garcia/vaultwarden/discussions/4186
- Selector drift / silent correctness: https://www.promptcloud.com/blog/managing-change-in-web-scraping-10-challenges/
- Qwen2.5 structured output and hallucination: https://www.iunera.com/kraken/enterprise-ai/why-tool-calling-failed-in-llama-cpp-qwen-2-5/
- Ollama structured output pipeline: https://markaicode.com/ollama-structured-output-pipeline/
- Produce shelf-life variability (PostHarvest): https://www.postharvest.com/blog/common-problems-with-fresh-produce-monitoring-you-need-to-know
- Aarstiderne overview: https://www.aarstiderne.com/om-aarstiderne/aarstiderne-in-english
- Premature abstraction: https://codeling.dev/blog/premature-abstraction-in-software-engineering/
- Playwright lazy-loaded content: https://medium.com/@peikaar1/building-a-reliable-scraper-for-javascript-heavy-sites-with-playwright-145c1c11a1c1
