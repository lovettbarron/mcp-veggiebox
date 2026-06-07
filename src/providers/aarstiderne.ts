/**
 * AarstiderneProvider — fetches box contents from public Aarstiderne BOM API.
 *
 * Strategy (from 01-01 investigation):
 * 1. Fetch the product page HTML to extract productId from JSON-LD
 * 2. Call BillOfMaterialApi/GetBillOfMaterial?productId={id}&shipmentDate=
 * 3. Map Components[] to RawBoxItem[]
 *
 * No authentication required. Plain fetch() is sufficient.
 */

import * as cheerio from 'cheerio';
import type { AarstiderneBOMResponse, RawBox, RawBoxItem } from '../types.js';

const BOM_API_BASE =
  'https://www.aarstiderne.com/umbraco/api/BillOfMaterialApi/GetBillOfMaterial';

// Domain restriction per T-01-04: only allow aarstiderne.com URLs
const ALLOWED_DOMAIN = 'aarstiderne.com';

/**
 * Extract the numeric product ID from the JSON-LD script tag on the product page.
 */
async function extractProductId(boxUrl: string): Promise<number> {
  const url = new URL(boxUrl);
  if (!url.hostname.endsWith(ALLOWED_DOMAIN)) {
    throw new Error(
      `URL domain must be ${ALLOWED_DOMAIN}, got: ${url.hostname}`
    );
  }

  const response = await fetch(boxUrl, {
    headers: {
      'Accept': 'text/html',
      'User-Agent': 'mcp-veggie/1.0',
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(
      `Failed to fetch product page: HTTP ${response.status} ${response.statusText}`
    );
  }

  const html = await response.text();
  const $ = cheerio.load(html);
  const jsonLdScript = $('script#jsonLd').text();

  if (!jsonLdScript) {
    throw new Error(
      'Could not find JSON-LD script tag on product page. The page structure may have changed.'
    );
  }

  try {
    const jsonLd = JSON.parse(jsonLdScript) as { Id?: number };
    if (typeof jsonLd.Id !== 'number') {
      throw new Error('JSON-LD does not contain a numeric Id field');
    }
    return jsonLd.Id;
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new Error('Failed to parse JSON-LD from product page');
    }
    throw err;
  }
}

/**
 * Fetch box contents from the Aarstiderne Bill of Materials API.
 *
 * @param boxUrl - Full URL of the Aarstiderne box product page
 * @param shipmentDate - Optional ISO date (YYYY-MM-DD) for a specific week; omit for current/next
 */
export async function fetchBox(
  boxUrl: string,
  shipmentDate?: string
): Promise<RawBox> {
  // Step 1: Get product ID from page JSON-LD
  const productId = await extractProductId(boxUrl);

  // Step 2: Call the BOM API (no auth required)
  const apiUrl = new URL(BOM_API_BASE);
  apiUrl.searchParams.set('productId', String(productId));
  apiUrl.searchParams.set('shipmentDate', shipmentDate ?? '');

  const response = await fetch(apiUrl.toString(), {
    headers: {
      'Accept': 'application/json',
      'User-Agent': 'mcp-veggie/1.0',
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(
      `BOM API request failed: HTTP ${response.status} ${response.statusText}`
    );
  }

  const data = (await response.json()) as AarstiderneBOMResponse;

  if (!data.Components || !Array.isArray(data.Components)) {
    throw new Error(
      'BOM API response missing Components array. Response structure may have changed.'
    );
  }

  // Step 3: Map Components to RawBoxItem[]
  // Per T-01-02: extract only structured item names — never pass raw content to LLM
  const items: RawBoxItem[] = data.Components.map((component) => ({
    nameDanish: component.Name.toLowerCase(),
    quantity: `${component.Quantity} ${component.UnitCode ?? ''}`.trim(),
    countryOfOrigin: component.CountryOfOrigin || undefined,
    manufacturer: component.Manufacturer,
  }));

  return {
    items,
    fetchedAt: new Date().toISOString(),
    weekNumber: data.WeekNumber,
    shipmentDate: data.ShipmentDate,
    productTitle: data.ProductTitle,
  };
}
