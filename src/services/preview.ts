/**
 * PreviewService — scrapes Aarstiderne "Ugens menuer" page for upcoming box contents,
 * enriched with LLM-generated seasonal context for Denmark.
 *
 * Per T-03-02-05: Scraped items are NEVER sent to LLM. LLM only receives current month.
 * Per T-03-02-01: Only text content extracted from DOM nodes; no HTML executed or stored.
 */

import * as cheerio from 'cheerio';
import type { getCache, setCache } from '../repositories/cache.js';
import type { generateSeasonalContextLLM } from './llm.js';

// ─── Exported Types ──────────────────────────────────────────────────────────

export interface PreviewItem {
  nameDanish: string;
  nameEnglish?: string;
  description?: string;
}

export interface NextDeliveryPreview {
  scraped: boolean;
  items: PreviewItem[];
  seasonalContext: string;
  cachedAt: string;
  weekLabel?: string;
}

export interface CacheRepo {
  get: typeof getCache;
  set: typeof setCache;
}

export interface LLMPreviewService {
  generateSeasonalContextLLM: typeof generateSeasonalContextLLM;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const CACHE_KEY = 'preview:next_delivery';
const CACHE_TTL = 6 * 60 * 60; // 6 hours in seconds

const MENUER_URL = 'https://www.aarstiderne.com/da/ugens-menu/';
const ALLOWED_DOMAIN = 'aarstiderne.com';

// ─── Service ─────────────────────────────────────────────────────────────────

export class PreviewService {
  private cacheRepo: CacheRepo;
  private llm: LLMPreviewService;

  constructor(cacheRepo: CacheRepo, llm: LLMPreviewService) {
    this.cacheRepo = cacheRepo;
    this.llm = llm;
  }

  async previewNextDelivery(opts?: { forceRefresh?: boolean }): Promise<NextDeliveryPreview> {
    // 1. Check cache (unless force refresh)
    if (!opts?.forceRefresh) {
      const cached = this.cacheRepo.get(CACHE_KEY);
      if (cached) {
        try {
          return JSON.parse(cached) as NextDeliveryPreview;
        } catch {
          // Corrupted cache — proceed to fetch
        }
      }
    }

    // 2. Fetch page and seasonal context concurrently
    const [pageResult, seasonalResult] = await Promise.allSettled([
      this.fetchMenuPage(),
      this.llm.generateSeasonalContextLLM(new Date().getMonth() + 1),
    ]);

    // 3. Extract items from page (or empty on failure)
    let scraped = false;
    let items: PreviewItem[] = [];
    let weekLabel: string | undefined;

    if (pageResult.status === 'fulfilled' && pageResult.value) {
      const parsed = this.parseMenuPage(pageResult.value);
      if (parsed.items.length > 0) {
        scraped = true;
        items = parsed.items;
        weekLabel = parsed.weekLabel;
      }
    }

    // 4. Get seasonal context (always present — LLM function never throws)
    const seasonalContext =
      seasonalResult.status === 'fulfilled'
        ? seasonalResult.value
        : 'Seasonal information unavailable. Check your box contents for what\'s in season.';

    // 5. Assemble result
    const preview: NextDeliveryPreview = {
      scraped,
      items,
      seasonalContext,
      cachedAt: new Date().toISOString(),
      weekLabel,
    };

    // 6. Cache the result
    this.cacheRepo.set(CACHE_KEY, JSON.stringify(preview), CACHE_TTL);

    return preview;
  }

  /**
   * Fetch the Aarstiderne menu page HTML.
   * Returns null on any failure (network, timeout, non-OK status).
   */
  private async fetchMenuPage(): Promise<string | null> {
    try {
      // Domain restriction per T-01-04 precedent
      const url = new URL(MENUER_URL);
      if (!url.hostname.endsWith(ALLOWED_DOMAIN)) {
        return null;
      }

      const response = await fetch(MENUER_URL, {
        headers: {
          'Accept': 'text/html',
          'User-Agent': 'mcp-veggie/1.0',
        },
        signal: AbortSignal.timeout(15000),
      });

      if (!response.ok) {
        console.warn(`Preview fetch failed: HTTP ${response.status}`);
        return null;
      }

      return await response.text();
    } catch (err) {
      console.warn('Preview fetch error:', err instanceof Error ? err.message : String(err));
      return null;
    }
  }

  /**
   * Parse the menu page HTML to extract produce items.
   * Pragmatic strategy: look for list items and headings in menu/product sections.
   */
  private parseMenuPage(html: string): { items: PreviewItem[]; weekLabel?: string } {
    const $ = cheerio.load(html);
    const items: PreviewItem[] = [];
    const seen = new Set<string>();

    // Try to extract week label (e.g., "Uge 24")
    let weekLabel: string | undefined;
    const headingText = $('h1, h2').first().text().trim();
    const weekMatch = headingText.match(/[Uu]ge\s+\d+/);
    if (weekMatch) {
      weekLabel = weekMatch[0];
    }

    // Strategy 1: Look for elements in sections with menu/product/ingredient class names
    const menuSelectors = [
      '[class*="menu"] li',
      '[class*="item"] li',
      '[class*="product"] li',
      '[class*="ingredient"] li',
      '[class*="content"] li',
      '.menu-items li',
      '.product-list li',
    ];

    for (const selector of menuSelectors) {
      $(selector).each((_, el) => {
        const text = $(el).text().trim();
        if (text && text.length > 1 && text.length < 80 && !seen.has(text.toLowerCase())) {
          seen.add(text.toLowerCase());
          items.push({ nameDanish: text });
        }
      });
    }

    // Strategy 2: If nothing found, try all <li> in main content area
    if (items.length === 0) {
      $('main li, article li, [role="main"] li, .content li').each((_, el) => {
        const text = $(el).text().trim();
        if (text && text.length > 1 && text.length < 80 && !seen.has(text.toLowerCase())) {
          seen.add(text.toLowerCase());
          items.push({ nameDanish: text });
        }
      });
    }

    // Strategy 3: Fall back to h3/h4 elements that might be item names
    if (items.length === 0) {
      $('h3, h4').each((_, el) => {
        const text = $(el).text().trim();
        if (text && text.length > 1 && text.length < 60 && !seen.has(text.toLowerCase())) {
          seen.add(text.toLowerCase());
          items.push({ nameDanish: text });
        }
      });
    }

    return { items, weekLabel };
  }
}
