/**
 * DeliveryService — orchestrates box fetch, translation, freshness enrichment, and caching.
 *
 * Flow: fetchBox → translate each item → enrich with freshness → sort by perishability → persist → cache
 *
 * TTL logic (per BOX-02):
 * - Delivery day: 12 hours (box may be updated intra-day)
 * - Non-delivery day: 48 hours (contents stable between deliveries)
 */

import type { RawBox, BoxItem, EnrichedBox, Schedule } from '../types.js';
import type { TranslationService } from './translation.js';
import type { FreshnessService } from './freshness.js';
import type { getCache, setCache, invalidateCache } from '../repositories/cache.js';
import type {
  saveDelivery,
  getLatestDelivery,
  getItems,
  markItemUsed as repoMarkItemUsed,
  saveItems,
  BoxItemRecord,
} from '../repositories/box.js';
import type { getConfig } from '../repositories/config.js';

const CACHE_KEY = 'current_box';
const TTL_DELIVERY_DAY = 12 * 60 * 60; // 12 hours in seconds
const TTL_NON_DELIVERY_DAY = 48 * 60 * 60; // 48 hours in seconds

export interface CacheRepo {
  get: typeof getCache;
  set: typeof setCache;
  invalidate: typeof invalidateCache;
}

export interface BoxRepo {
  saveDelivery: typeof saveDelivery;
  getLatestDelivery: typeof getLatestDelivery;
  getItems: typeof getItems;
  markItemUsed: typeof repoMarkItemUsed;
  saveItems: typeof saveItems;
}

export interface ConfigRepo {
  get: typeof getConfig;
}

export type FetchBoxFn = (boxUrl: string, shipmentDate?: string) => Promise<RawBox>;

export class DeliveryService {
  private fetchBox: FetchBoxFn;
  private cacheRepo: CacheRepo;
  private boxRepo: BoxRepo;
  private translationService: TranslationService;
  private freshnessService: FreshnessService;
  private configRepo: ConfigRepo;

  constructor(
    fetchBox: FetchBoxFn,
    cacheRepo: CacheRepo,
    boxRepo: BoxRepo,
    translationService: TranslationService,
    freshnessService: FreshnessService,
    configRepo: ConfigRepo
  ) {
    this.fetchBox = fetchBox;
    this.cacheRepo = cacheRepo;
    this.boxRepo = boxRepo;
    this.translationService = translationService;
    this.freshnessService = freshnessService;
    this.configRepo = configRepo;
  }

  /**
   * Get the current box contents, using cache when available.
   */
  async getCurrentBox(opts: { forceRefresh?: boolean } = {}): Promise<EnrichedBox> {
    // Check cache unless forced refresh
    if (!opts.forceRefresh) {
      const cached = this.cacheRepo.get(CACHE_KEY);
      if (cached) {
        try {
          return JSON.parse(cached) as EnrichedBox;
        } catch {
          // Invalid cache — fetch fresh
        }
      }
    }

    // Get box URL from config
    const boxUrl = this.configRepo.get('box_url');
    if (!boxUrl) {
      throw new Error(
        'No box URL configured. Use the set_box_url tool to set your Aarstiderne box URL.'
      );
    }

    // Fetch raw box from Aarstiderne
    const rawBox = await this.fetchBox(boxUrl);

    // Translate and enrich each item
    const items: BoxItem[] = await Promise.all(
      rawBox.items.map(async (raw) => {
        const nameEnglish = await this.translationService.translate(raw.nameDanish);
        const freshness = await this.freshnessService.enrich(nameEnglish);

        return {
          nameDanish: raw.nameDanish,
          nameEnglish,
          quantity: raw.quantity,
          freshness,
          countryOfOrigin: raw.countryOfOrigin,
          manufacturer: raw.manufacturer,
        };
      })
    );

    // Sort by perishability (most perishable first)
    const sorted = this.freshnessService.sortByPerishability(items);

    // Persist delivery and items
    const deliveryId = this.boxRepo.saveDelivery({
      boxUrl,
      itemCount: sorted.length,
      rawJson: JSON.stringify(rawBox),
    });

    const itemRecords: BoxItemRecord[] = sorted.map((item) => ({
      nameDanish: item.nameDanish,
      nameEnglish: item.nameEnglish,
      quantity: item.quantity,
      freshnessMin: item.freshness.refrigerateMin,
      freshnessMax: item.freshness.refrigerateMax,
      storageLocation: item.freshness.storageLocation,
      storageTip: item.freshness.storageTip,
      freshnessSource: item.freshness.source,
    }));

    this.boxRepo.saveItems(deliveryId, itemRecords);

    // Get saved items with IDs
    const savedItems = this.boxRepo.getItems(deliveryId);
    const enrichedItems: BoxItem[] = sorted.map((item, i) => ({
      ...item,
      id: savedItems[i]?.id,
    }));

    const enrichedBox: EnrichedBox = {
      items: enrichedItems,
      fetchedAt: rawBox.fetchedAt,
      boxUrl,
      weekNumber: rawBox.weekNumber,
      shipmentDate: rawBox.shipmentDate,
      productTitle: rawBox.productTitle,
    };

    // Cache with TTL based on delivery day
    const ttl = this.computeTTL();
    this.cacheRepo.set(CACHE_KEY, JSON.stringify(enrichedBox), ttl);

    return enrichedBox;
  }

  /**
   * Mark a box item as used/consumed.
   */
  async markItemUsed(itemId: number): Promise<void> {
    this.boxRepo.markItemUsed(itemId);
    // Invalidate cache so next getCurrentBox reflects the change
    this.cacheRepo.invalidate(CACHE_KEY);
  }

  /**
   * Get delivery schedule information.
   */
  async getDeliverySchedule(): Promise<Schedule> {
    const deliveryDay = this.configRepo.get('delivery_day') ?? 'tuesday';
    const overrideDate = this.configRepo.get('override_delivery_date') ?? null;

    const nextDelivery = overrideDate ?? this.computeNextDeliveryDate(deliveryDay);

    return {
      deliveryDay,
      nextDelivery,
      overrideDate,
    };
  }

  /**
   * Compute TTL based on whether today is delivery day.
   */
  private computeTTL(): number {
    const deliveryDay = this.configRepo.get('delivery_day') ?? 'tuesday';
    const today = new Date();
    const dayNames = [
      'sunday', 'monday', 'tuesday', 'wednesday',
      'thursday', 'friday', 'saturday',
    ];
    const todayName = dayNames[today.getDay()];

    return todayName === deliveryDay.toLowerCase()
      ? TTL_DELIVERY_DAY
      : TTL_NON_DELIVERY_DAY;
  }

  /**
   * Compute the next delivery date from a day-of-week string.
   */
  private computeNextDeliveryDate(deliveryDay: string): string {
    const dayNames = [
      'sunday', 'monday', 'tuesday', 'wednesday',
      'thursday', 'friday', 'saturday',
    ];
    const targetDayIndex = dayNames.indexOf(deliveryDay.toLowerCase());
    if (targetDayIndex === -1) {
      return new Date().toISOString().split('T')[0]!;
    }

    const today = new Date();
    const currentDayIndex = today.getDay();
    let daysUntil = targetDayIndex - currentDayIndex;
    if (daysUntil <= 0) {
      daysUntil += 7;
    }

    const nextDate = new Date(today);
    nextDate.setDate(today.getDate() + daysUntil);
    return nextDate.toISOString().split('T')[0]!;
  }
}
