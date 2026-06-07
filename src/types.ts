/**
 * Domain types for mcp-veggie.
 */

// Raw data from Aarstiderne API
export interface AarstiderneComponent {
  Name: string;
  Quantity: number;
  UnitCode: string; // "kg" | "stk." | etc.
  CountryOfOrigin: string;
  Class: string; // "I" | "II" | ""
  ItemNo: string;
  Manufacturer: string | null;
  Encyclopedia: { Name: string; UrlName: string } | null;
  Replacements: AarstiderneComponent[] | null;
  ExpireAfterDays: number;
}

export interface AarstiderneBOMResponse {
  Enabled: boolean;
  ShowNavigation: boolean;
  ItemId: number;
  LanguageCode: string;
  ProductTitle: string;
  ShipmentDate: string; // ISO 8601 with TZ
  StartDate: string;
  EndDate: string;
  Year: number;
  WeekNumber: number;
  Components: AarstiderneComponent[];
}

// Internal raw types (pre-enrichment)
export interface RawBoxItem {
  nameDanish: string;
  quantity: string; // e.g. "3 stk." or "0.5 kg"
  countryOfOrigin?: string;
  manufacturer?: string | null;
}

export interface RawBox {
  items: RawBoxItem[];
  fetchedAt: string;
  weekNumber: number;
  shipmentDate: string;
  productTitle: string;
}

// Enriched types (post-translation + freshness)
export interface FreshnessData {
  refrigerateMin: number;
  refrigerateMax: number;
  refrigerateMetric?: string;
  refrigerateTip?: string;
  storageLocation: string; // "refrigerator" | "pantry" | "counter"
  storageTip: string;
  source: string; // "usda" | "llm" | "user_override"
}

export interface BoxItem {
  id?: number;
  nameDanish: string;
  nameEnglish: string;
  quantity: string;
  freshness: FreshnessData;
  countryOfOrigin?: string;
  manufacturer?: string | null;
  usedAt?: string | null;
}

export interface EnrichedBox {
  items: BoxItem[];
  fetchedAt: string;
  boxUrl: string;
  weekNumber: number;
  shipmentDate: string;
  productTitle: string;
}

export interface Schedule {
  deliveryDay: string;
  nextDelivery: string; // ISO date
  overrideDate?: string | null;
}
