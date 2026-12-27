# VAMO Quick Post — Staging Pilot & Mobile Developer API Guide

## 1. Overview & Safety Boundaries

VAMO Quick Post lets a verified business upload an existing event flyer (JPG, PNG, or WebP), deterministically optimize the image for VAMO web and mobile surfaces, extract structured single-event facts using a cost-efficient server-side vision model, review and confirm any missing or uncertain fields, and populate the existing listing editor.

**Strict guardrails:**
- **No automatic publishing or writes:** Quick Post never writes to Directus, publishes an event, sends push notifications, modifies the mobile app, or triggers Stripe charges. The existing listing editor (`ListingEditorComponent` / `create-event.page.ts`) remains the single authoritative save/publish path with ownership, subscription, quota (`PublishingAccessService`), and payment checks.
- **Original flyer preserved:** The untouched original `File` is retained locally for AI OCR, optional manual re-cropping in `ImageEditorComponent`, and full-flyer fallback.
- **Zero PII sent to AI:** Directus Bearer tokens are sent exclusively to Directus (`/users/me`). The vision model receives only the consented flyer image bytes, requested language (`en` | `es` | `fr`), and local Dominican Republic reference calendar date. `store: false` is enforced on every Responses API call.
- **Deterministic image processing:** Resizing, 1:1 smart ambient framing, and compression run 100% client-side using HTML5 Canvas + `browser-image-compression` — zero generative AI and zero additional paid API calls.

---

## 2. Staging Isolation & Configuration

Quick Post is strictly isolated to the staging environment:

| Layer | Production (`business.vamo-app.com`) | Staging (`staging-business.vamo-app.com`) |
|---|---|---|
| Cloudflare Worker | `vamo-business-portal` | `business-staging` (`wrangler.jsonc` `env.staging`) |
| Directus Backend | `https://api.vamo-app.com` | `https://quepasa-api.c1oud7.de` |
| UI Visibility | Hidden (`environment.production === true`) | Enabled only on exact origin `https://staging-business.vamo-app.com` + dev Directus URL |
| `POST /api/quick-post/analyze` | Disabled (`404`/`405`) | Enabled when `ENVIRONMENT=staging` & `QUICK_POST_ENABLED=true` |
| Vision Model (`QUICK_POST_MODEL`) | Not configured | `gpt-4.1-mini` |
| Server-Side Key (`QUICK_POST_OPENAI_KEY`) | Not configured | Encrypted Worker secret on `business-staging` only |
| Pilot Allowlist (`QUICK_POST_PILOT_PROVIDER_IDS`) | Not configured | Encrypted Worker secret (comma-separated staging provider UUIDs) |
| Rate Limit (`QUICK_POST_RATE_LIMIT`) | Not configured | `10 requests / 60s` per provider + global (`namespace_id: 726491237`) |

Fail-closed rule: if any of `ENVIRONMENT`, `QUICK_POST_ENABLED`, `QUICK_POST_OPENAI_KEY`, `QUICK_POST_MODEL`, `QUICK_POST_PILOT_PROVIDER_IDS`, or `QUICK_POST_RATE_LIMIT` is missing, the endpoint returns `503 not_configured` (or `404 not_available`) while the manual listing editor remains fully usable.

### Staging Build & Deploy Commands (Staging Only)

```bash
npm ci
npm test -- --watch=false
npm run build:staging
npx wrangler deploy --env staging
```

> **Never run bare `npm run deploy` or merge to `main` without explicit approval.**

---

## 3. HTTP API Reference (`POST /api/quick-post/analyze`)

Reusable contract source: `src/app/core/quick-post/flyer-contract.ts`.

### Endpoint

```
POST https://staging-business.vamo-app.com/api/quick-post/analyze
```

### Request Headers

| Header | Required | Values / Notes |
|---|---|---|
| `Origin` | Yes (Web) | Must exactly match `https://staging-business.vamo-app.com`. (For native iOS/Android integration, see Section 6 — do not weaken same-origin CSRF checks on the web route.) |
| `Authorization` | Yes | `Bearer <directus_access_token>` validated live against `https://quepasa-api.c1oud7.de/users/me?fields=id,status,provider_link.id,provider_link.status`. |
| `Content-Type` | Yes | `image/jpeg`, `image/png`, or `image/webp` (optional parameters such as `; charset=binary` are stripped). Must match actual magic bytes. |
| `X-VAMO-Language` | Optional | `en`, `es`, or `fr` (defaults to `en`). Controls output language of `description` and `notes`. |
| `User-Agent` | Recommended | Native HTTP clients should send a standard app User-Agent (e.g. `VAMO-App/1.0`) so Cloudflare Browser Integrity Check does not block bare library user agents (`1010`). |

### Request Body

- Raw binary image bytes (`image/jpeg`, `image/png`, or `image/webp`).
- Maximum size: **8 MiB (`8,388,608` bytes)**, enforced both via `Content-Length` and bounded stream reading.
- Magic bytes verified server-side before rate-limit consumption or vision API calls:
  - JPEG: `FF D8 FF`
  - PNG: `89 50 4E 47 0D 0A 1A 0A`
  - WebP: `RIFF....WEBP`

### Success Response (`200 OK`)

`Cache-Control: no-store`, `X-Content-Type-Options: nosniff`.

```json
{
  "details": {
    "isEvent": true,
    "name": "Soirée Jazz & Vin au coucher du soleil",
    "description": "Concert acoustique avec le Quartet Caribe et dégustation de vins français et tapas maison.",
    "category": "live",
    "startDate": "2027-01-23",
    "startTime": "19:30",
    "endTime": "23:00",
    "priceType": "paid",
    "price": 1200,
    "currency": "DOP",
    "priceUnit": "per_person",
    "venueText": "Plage Punta Popy, Las Terrenas",
    "uncertainFields": [],
    "notes": null
  },
  "meta": {
    "model": "gpt-4.1-mini-2025-04-14",
    "processingMs": 1962,
    "usage": {
      "inputTokens": 2953,
      "outputTokens": 110,
      "totalTokens": 3063
    },
    "estimatedCostUsd": 0.001357
  }
}
```

### Field Contract (`FlyerDetails`)

| Field | Type | Constraints / Normalization |
|---|---|---|
| `isEvent` | `boolean` | `false` for non-event photos, general non-dated promos, or multi-event schedules. |
| `name` | `string \| null` | Max 100 chars. `null` if unreadable/absent. |
| `description` | `string \| null` | Max 2000 chars, factual only in requested language. No URLs, phone numbers, WhatsApp, or emails. |
| `category` | `FlyerCategory \| null` | Canonical VAMO enum: `live`, `food`, `excursions`, `wellness`, `arts`, `sports`, `personalized`, `celebrations`, `other`. |
| `startDate` | `string \| null` | Strict `YYYY-MM-DD` validated calendar date. `null` if year is missing on flyer (never guessed). |
| `startTime` | `string \| null` | 24-hour `HH:mm` (Dominican Republic local time). |
| `endTime` | `string \| null` | Optional 24-hour `HH:mm`. Maps to `openEnd: true` when `null`. |
| `priceType` | `'free' \| 'paid' \| 'contact' \| null` | Never inferred as `'free'` unless explicitly stated on the flyer. |
| `price` | `number \| null` | Finite number `> 0` and `<= 10,000,000` only when `priceType === 'paid'`. |
| `currency` | `'USD' \| 'DOP' \| null` | Only when `priceType === 'paid'` and currency is explicit (ambiguous `$` returns `null`). |
| `priceUnit` | `FlyerPriceUnit \| null` | `per_person`, `per_group`, `per_week`, `per_month` (only when `priceType === 'paid'`). |
| `venueText` | `string \| null` | Max 200 chars. Advisory location/venue text visible on the flyer; user confirms before applying to `address`. |
| `uncertainFields` | `FlyerFieldKey[]` | Canonical field names where flyer text was missing, partial, ambiguous, or low-confidence. |
| `notes` | `string \| null` | Max 300 chars. Short localized explanation of missing/ambiguous details; `null` when complete. |

### Error Responses

| HTTP Status | Error Code | Meaning / Recommended Client Handling |
|---|---|---|
| `401` | `authentication_required` | Missing, invalid, or expired Directus Bearer token. Prompt user to sign in again. |
| `403` | `invalid_origin` | Request `Origin` header does not match staging origin. |
| `403` | `account_inactive` / `provider_inactive` | User account is not `active` or linked provider is `suspended`/`archived`/`deleted`. |
| `403` | `not_in_pilot` | Authenticated staging provider UUID is not in `QUICK_POST_PILOT_PROVIDER_IDS`. |
| `404` | `not_available` | Endpoint disabled in this environment (e.g., production). |
| `405` | `method_not_allowed` | Non-POST request. |
| `413` | `image_too_large` | File exceeds 8 MiB limit. |
| `415` | `invalid_image` | Unsupported `Content-Type` or magic bytes do not match declared MIME type. |
| `422` | `unreadable_flyer` | Model returned no structured output text. Fall back to manual editor. |
| `429` | `rate_limited` | Per-provider or global rate limit (`10/min`) exceeded. Prompt user to retry after 60s. |
| `502` | `analysis_unavailable` | Upstream vision API error/timeout. Fall back to manual editor. |
| `503` | `not_configured` / `auth_unavailable` | Staging Worker missing required config/secrets, or staging Directus unreachable. |

### Example Request (`curl`)

```bash
curl -X POST "https://staging-business.vamo-app.com/api/quick-post/analyze" \
  -H "Origin: https://staging-business.vamo-app.com" \
  -H "Authorization: Bearer $STAGING_DIRECTUS_TOKEN" \
  -H "Content-Type: image/jpeg" \
  -H "X-VAMO-Language: es" \
  --data-binary "@flyer.jpg"
```

---

## 4. VAMO Web & Mobile Image Audit + Deterministic Optimizer

### Existing VAMO Image Requirements Audited
- **VAMO Mobile App (`vamo-app`)**:
  - Home, Discover, Category, What's Hot, and Main Banner cards render in **`1:1` square tiles** (`aspect-ratio: 1 / 1`) via `<app-fit-image>` with `MAX_CROP = 0.15` (switches to `object-fit: contain` over `blur(18px) brightness(0.85) scale(1.2)` backdrop when cover-cropping would remove >15% of width or height).
  - `ImageEditorComponent` outputs 1:1 crops at `CROP_OUTPUT_SIZE = 1200` (JPEG 90%, `onlyScaleDown: true`) or preserves the full image (`mode: 'full'`).
  - Upload compression (`EventService.compressImage` & `BusinessService.compressImage`): `browser-image-compression` with `maxWidthOrHeight: 1200`, `maxSizeMB: 0.6`.
- **VAMO Website (`website/worker/images.ts` & `smart-image.ts`)**:
  - Directus WebP responsive profiles: `thumb` (`80/160/240w`), `card` (`320/480/640/800w`, default `480w`), `banner_card` (`320/480/640w`, default `480w`), `detail_hero` (`480/800/1200w`, default `800w`), `lightbox` (`800/1200/1600w`, default `1200w`).
  - OG/social sharing (`og:image`, `twitter:image`, JSON-LD) uses the stored original Directus asset directly.

### Deterministic Optimizer (`src/app/core/quick-post/flyer-image-optimizer.ts`)
Runs immediately upon flyer selection (0 AI calls, 0 extra cost) and produces three deterministic variants while preserving `original: File` untouched:

| Variant | Target Dimensions | Purpose | Stretching / Cutoff Guarantee |
|---|---|---|---|
| `squareCard` | `1:1`, up to `1200×1200` (≤600 KB JPEG, quality ≥0.82) | VAMO Home, Main Feed, What's Hot, Main Banner & OG share cards | Portrait & landscape flyers are proportionally `contain`-centered over a blurred ambient backdrop sampled from the flyer itself (with deterministic edge-gradient fallback when `ctx.filter` is unsupported). Zero stretching, zero upscaling, 0% text cutoff. |
| `detailHero` | Native aspect ratio, longest edge ≤`1200px` (≤600 KB) | Event Detail view, Lightbox, and "Full Flyer" mode | Exact source aspect ratio preserved without upscaling or cropping. |
| `thumbnail` | `1:1`, up to `480×480` (≤180 KB) | Fast card thumbnail matching VAMO web `480w` default card width | Proportional `contain` + ambient fill; never upscales smaller originals. |

Users see a **publish-ready preview** (toggleable between **Feed Card 1:1** and **Event Detail**), can switch between **Auto-Fit 1:1** and **Full Flyer**, or click **Adjust crop** to open the reused `<app-image-editor>` modal against the preserved original file.

---

## 5. Mobile App Integration Checklist (`vamo-app`)

1. **Dedicated Native Route / Auth:** When integrating into Capacitor iOS/Android, expose a dedicated native-authorized route (or signed mobile client policy) on the Worker rather than relaxing the `Origin` CSRF check on the browser route.
2. **Reuse Shared Modules:** Port `src/app/core/quick-post/flyer-contract.ts` and `src/app/core/quick-post/flyer-image-optimizer.ts` directly (pure TypeScript + standard DOM Canvas / `browser-image-compression`, already installed in `vamo-app`).
3. **Consent & Review Gate:** Require explicit user confirmation before sending flyer bytes to AI, and require explicit review of all `missingFlyerFields(details, drToday)` and `details.uncertainFields` before populating `create-event.page.ts`.
4. **Duplicate & Quota Enforcement:** Scope duplicate checks (`normalizeDuplicateTitle` + `startDate`, ignoring `archived`) to the current provider; rely on existing `create-event` / `EventService` subscription & quota checks on publish.
5. **Translations:** Do not write Directus translation records from Quick Post; pass `source_lang` on save so Directus's existing Translate flow owns final translations.

---

## 6. Live Staging Verification Benchmark (`gpt-4.1-mini`, 2026-12-27)

Measured live against `POST https://staging-business.vamo-app.com/api/quick-post/analyze` (`business-staging` Worker, `gpt-4.1-mini-2025-04-14`):

| Test Case | Lang | Orientation | Result (`isEvent`) | Server Time | E2E Time | Tokens (In / Out) | Est. Cost (USD) | Accuracy & Anti-Hallucination Check |
|---|---|---|---|---|---|---|---|---|
| `EN-1-Trivia-Square` | EN | Square (803×880) | `true` | 3.38s | 3.68s | 1,764 / 169 | $0.000976 | Exact title, `live`, `19:30`, `free`, venue; missing year kept `null` & flagged |
| `EN-2-Backpackers-Landscape` | EN | Landscape (1200×800) | `true` | 2.47s | 2.86s | 2,124 / 168 | $0.001118 | Exact title, `live`, `19:00–00:00`, `150 DOP`, venue; recurring date kept `null` & `priceUnit` flagged |
| `EN-3-Holiday-Portrait` | EN | Portrait (866×1083) | `false` | 3.06s | 3.37s | 2,127 / 175 | $0.001131 | Correctly rejected undated beer promo (`isEvent: false`), stripped URL from description, kept ambiguous `$` currency `null` |
| `ES-1-2000Party-Square` | ES | Square (979×979) | `true` | 2.25s | 2.60s | 2,141 / 141 | $0.001082 | Exact Spanish date `2027-01-15`, title, `live`, venue; missing time & price kept `null` & flagged in ES |
| `ES-2-Nochevieja-Portrait` | ES | Portrait (800×1200) | `true` | 2.27s | 2.57s | 2,124 / 161 | $0.001107 | Exact title, `food`, price `80`, venue; missing year/time & ambiguous `$` kept `null` & flagged in ES |
| `FR-1-JazzVin-Portrait` | FR | Portrait (1080×1350) | `true` | 1.96s | 2.23s | 2,953 / 110 | $0.001357 | 11/11 fields exact (`2027-01-23`, `19:30–23:00`, `1200 DOP per_person`, `Plage Punta Popy, Las Terrenas`), 0 uncertain |
| `FR-2-AtelierPeinture-Landscape` | FR | Landscape (1200×800) | `true` | 2.22s | 2.48s | 2,124 / 166 | $0.001115 | Exact title, `arts`, `16:00`, venue; missing year & price kept `null` & flagged in FR |
| `NEG-1-WhalePhoto-Landscape` | EN | Landscape (1200×729) | `false` | 1.88s | 2.13s | 2,000 / 113 | $0.000981 | Correctly flagged non-event whale photograph as `isEvent: false` with all fields `null` |

**Summary:** Average server processing time **2.44s** (2.74s E2E), average cost **$0.00111/flyer** (~$1.11 per 1,000 flyers), **0 invented dates/years/currencies/free-prices** across all 8 test cases.
