# Aarstiderne Box Content Loading Investigation

**Date:** 2026-06-07
**Method:** Programmatic (curl + Python analysis of page source and JS bundles)
**Page:** https://www.aarstiderne.com/dagligvarer/frugt-og-grontkasser/premium/avlernes-mixkasse-6-kg

## Findings

### Page Technology

The site is an **Umbraco CMS** application (ASP.NET) with **jQuery + AngularJS** on the frontend. This is not a Next.js/Nuxt/React SPA — it is a traditional server-rendered HTML page. Key signals:

- Response headers: no framework headers, sets `__RequestVerificationToken` cookie (ASP.NET anti-CSRF)
- Script stack: `jquery-3.5.1.min.js`, `angular.min.js`, `angular-cookies.min.js`, `site.min.js` (browserified bundle)
- API base pattern throughout JS: `/umbraco/api/{Controller}/{Action}`
- Product data is embedded in the page as `<script type="application/ld+json" id="jsonLd">` — a full product JSON object including the numeric product ID, alias, pricing, description, and `BoMHelp` (bill of materials helper dates)

### Content Loading Mechanism

Box contents ("Indhold" / Bill of Materials) are loaded asynchronously via **jQuery AJAX GET** from a dedicated Umbraco Web API endpoint. The mechanism:

1. Server renders a placeholder `<div class="bom bom--hidden js-bom" data-id="1605" data-title="Avlernes Store MixKasse" data-shipment-date="" data-product-type="Extra">` with "Henter..." loading text
2. `site.min.js` registers a `bom` module (found at offset 235133 in the bundle) with `apiController: "BillOfMaterialApi"`
3. On page load, `d.api.getBOMList(productId, shipmentDate)` is called with the `data-id` attribute value
4. The response JSON is rendered via Handlebars templates into `.js-bom-content`

The relevant JS in site.min.js:
```js
d = {
  name: "bom",
  selector: ".bom",
  apiUrl: "/umbraco/api/",
  apiController: "BillOfMaterialApi",
  api: {},
  setup: function() {}
}

d.api.getBOMList = function(e, o) {
  var p = {
    url: d.apiUrl + d.apiController + "/GetBillOfMaterial",
    method: "GET",
    data: { productId: e, shipmentDate: o }
  };
  return $.ajax(p)
}
```

### API Endpoint (confirmed working)

- **URL:** `https://www.aarstiderne.com/umbraco/api/BillOfMaterialApi/GetBillOfMaterial`
- **Method:** GET
- **Parameters:**
  - `productId` (integer) — numeric product ID found in the page JSON-LD (e.g. `1605` for the 6kg mix box)
  - `shipmentDate` (string, optional) — ISO date string `YYYY-MM-DD`; if empty or omitted, returns current/next shipment week's contents
- **Auth Required:** NO — tested without any cookies or session; returns full contents anonymously
- **Response Shape:**

```json
{
  "Enabled": true,
  "ShowNavigation": true,
  "ItemId": 1605,
  "LanguageCode": "DK",
  "ProductTitle": "Avlernes Store MixKasse",
  "ShipmentDate": "2026-06-10T00:00:00+02:00",
  "StartDate": "2026-06-05T00:00:00+02:00",
  "EndDate": "2026-06-11T00:00:00+02:00",
  "Year": 2026,
  "WeekNumber": 24,
  "Components": [
    {
      "Class": "I",
      "CountryOfOrigin": "DK",
      "ExpireAfterDays": 0,
      "Ingredients": [],
      "Encyclopedia": {
        "Name": "Porre",
        "UrlName": "porrer"
      },
      "ItemNo": "329005",
      "Manufacturer": "Skyttes Gartneri",
      "Name": "porre",
      "NetContent": "",
      "Nutritions": [],
      "PermanentReplacement": false,
      "Quantity": 3.0,
      "ReplacementForItemNo": null,
      "Replacements": [
        {
          "Class": "I",
          "CountryOfOrigin": "Spanien",
          "ItemNo": "367007",
          "Name": "tomater",
          "Quantity": 0.5,
          "ReplacementForItemNo": "367025",
          "Replacements": null,
          "UnitCode": null
        }
      ],
      "UnitCode": "stk."
    }
  ]
}
```

**Key fields per Component:**
| Field | Type | Notes |
|---|---|---|
| `Name` | string | Danish produce name |
| `Quantity` | float | Amount |
| `UnitCode` | string | `"kg"`, `"stk."` (pieces), etc. |
| `CountryOfOrigin` | string | ISO code or full name (inconsistent: `"DK"` vs `"DANMARK"`) |
| `Class` | string | Quality class (`"I"`, `"II"`, or empty) |
| `ItemNo` | string | Internal SKU |
| `Manufacturer` | string\|null | Farm/supplier name |
| `Encyclopedia` | object\|null | Links to produce info page (`UrlName` for `/leksikon/{UrlName}`) |
| `Replacements` | array | Possible substitutes if primary item unavailable |
| `ExpireAfterDays` | int | Storage life hint (often 0 — not populated for most items) |

**Tested live:** Week 24 (2026-06-10 shipment) returned 13 items. Week 25 (2026-06-15 shipment) returned 13 different items — confirming date-based rotation works.

### Product ID Discovery

The product ID is embedded in the page HTML as `<script type="application/ld+json" id="jsonLd">` — a full JSON object. Key fields to extract:

```json
{
  "Id": 1605,
  "Alias": "avlernes-mixkasse-6-kg",
  "Title": "Avlernes Store MixKasse",
  "BoMHelp": {
    "ThisWeek": "01-06-2026",
    "NextWeek": "08-06-2026"
  }
}
```

The `BoMHelp` object conveniently provides the current and next week's reference dates. The `Alias` matches the URL slug.

**Strategy to get product ID:** `curl` the product page URL, extract the `id="jsonLd"` script tag, parse JSON, read `Id` field.

### Weekly Rotation

The **same API endpoint URL** is used every week. Content changes based on the `shipmentDate` parameter:
- Pass no date / empty string → returns the upcoming (or current) delivery week's contents
- Pass `YYYY-MM-DD` → returns contents for that specific delivery date's week
- The response includes `WeekNumber`, `StartDate`, `EndDate`, `ShipmentDate` for traceability
- The `BoMHelp` dates in the page JSON-LD can seed the initial date lookups without needing to know the delivery schedule in advance

### Alternative Approach

Not needed — the XHR endpoint was found and confirmed working. However, as a fallback if the endpoint ever requires authentication, the "Indhold" section could also be scraped from the page source, but this would require a headless browser (Playwright) since the content is XHR-loaded and not in the initial HTML.

---

## Recommendations for Plan 01-03 (AarstiderneProvider)

### Implementation Plan

1. **Product lookup** — Given a product URL or alias, fetch the page and extract the `id="jsonLd"` block to get the numeric `Id`. Cache this mapping (alias → numeric ID) in SQLite.

2. **Contents fetch** — Call `GET /umbraco/api/BillOfMaterialApi/GetBillOfMaterial?productId={id}&shipmentDate=` — no auth, no session required. Parse `Components[]` array.

3. **Data mapping** — Map API fields to the internal `BoxContents` / `ProduceItem` schema:
   - `Name` → item name (Danish, lowercase)
   - `Quantity` + `UnitCode` → quantity with unit
   - `CountryOfOrigin` → origin (normalize inconsistent casing: `"DK"` / `"DANMARK"` → `"DK"`)
   - `Manufacturer` → farm/supplier
   - `Replacements[]` → substitution options (useful for freshness risk scoring)
   - `Encyclopedia.UrlName` → link to produce reference page (future: scrape storage tips)
   - `WeekNumber` + `ShipmentDate` → delivery week metadata

4. **Weekly refresh** — Store `WeekNumber` and `ShipmentDate` from the response. Re-fetch when the current date exceeds `EndDate`. No polling needed — just check on each tool invocation.

5. **No authentication required** — The endpoint is fully public. No cookies, tokens, or login needed.

6. **HTTP client** — Plain `fetch()` or `axios` — no browser automation (Playwright) needed. The endpoint is a clean REST API.

### Suggested TypeScript Interface

```typescript
interface AarstiderneComponent {
  Name: string;
  Quantity: number;
  UnitCode: string;  // "kg" | "stk." | etc.
  CountryOfOrigin: string;
  Class: string;     // "I" | "II" | ""
  ItemNo: string;
  Manufacturer: string | null;
  Encyclopedia: { Name: string; UrlName: string } | null;
  Replacements: AarstiderneComponent[];
  ExpireAfterDays: number;
}

interface AarstiderneBOMResponse {
  Enabled: boolean;
  ItemId: number;
  ProductTitle: string;
  ShipmentDate: string;   // ISO 8601 with TZ
  StartDate: string;
  EndDate: string;
  Year: number;
  WeekNumber: number;
  Components: AarstiderneComponent[];
}
```

### Confirmed API Call

```
GET https://www.aarstiderne.com/umbraco/api/BillOfMaterialApi/GetBillOfMaterial?productId=1605&shipmentDate=
```

No headers required beyond standard `Accept: application/json`. Returns 200 with JSON body.
