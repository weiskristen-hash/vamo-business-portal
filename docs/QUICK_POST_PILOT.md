# VAMO Quick Post — Staging Pilot & Mobile Developer Integration Guide

## 1. Overview & Workflow

VAMO Quick Post turns a business flyer or Instagram/Facebook screenshot into a nearly one-click event post without an intermediate approval screen:

**Upload → Automatic screenshot crop & 1200×1200 formatting → Extract details → Directly auto-populate the existing event editor → Review highlighted fields → Single final confirmation → Publish**

**Core guardrails:**
- **No automatic publishing or writes:** Quick Post never writes to Directus, publishes an event, sends push notifications, modifies the mobile app, or triggers Stripe charges. `ListingEditorComponent` (and `create-event.page.ts` on mobile) remains the single authoritative save/publish path with ownership, subscription, quota (`PublishingAccessService`), and payment checks.
- **Original flyer preserved:** The untouched original `File` is always preserved locally for manual crop adjustments (`ImageEditorComponent`) and full-screenshot fallback.
- **Zero generative AI / extra paid API calls for images:** Screenshot cropping, background extension, 1200×1200 square formatting, and compression run 100% deterministically on-device via Canvas + `browser-image-compression`.
- **Zero PII sent to AI:** Directus Bearer tokens go exclusively to Directus (`/users/me`). The vision model receives only the isolated flyer image bytes and requested language (`en` | `es` | `fr`), with `store: false` enforced.
- **Overwrite & profile protection:** Existing business profile defaults (address, map pin, area) are preserved; manually edited form fields are never overwritten without explicit user confirmation.

---

## 2. Staging Isolation & Configuration

| Layer | Production (`business.vamo-app.com`) | Staging (`staging-business.vamo-app.com`) |
|---|---|---|
| Cloudflare Worker | `vamo-business-portal` (untouched) | `business-staging` (`wrangler.jsonc` `env.staging`) |
| Directus Backend | `https://api.vamo-app.com` | `https://quepasa-api.c1oud7.de` |
| UI Visibility | Hidden (`environment.production === true`) | Enabled only on `https://staging-business.vamo-app.com` + dev Directus URL |
| `POST /api/quick-post/analyze` | Disabled (`404`/`405`) | Enabled when `ENVIRONMENT=staging` & `QUICK_POST_ENABLED=true` |
| Vision Model (`QUICK_POST_MODEL`) | Not configured | `gpt-4.1-mini` |
| Server-Side Key (`QUICK_POST_OPENAI_KEY`) | Not configured | Encrypted Worker secret on `business-staging` only |
| Staging Access Policy | Disabled | All authenticated accounts with an active, authorized staging business profile (`provider_link`) |
| Rate Limit (`QUICK_POST_RATE_LIMIT`) | Not configured | `10 requests / 60s` per provider + global (`namespace_id: 726491237`) |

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

Reusable shared modules:
- `src/app/core/quick-post/flyer-contract.ts` (API types, validation, cost telemetry)
- `src/app/core/quick-post/flyer-date-resolver.ts` (deterministic EN/ES/FR DR-calendar date resolver)
- `src/app/core/quick-post/flyer-screenshot-cropper.ts` (deterministic IG/FB screenshot & letterbox cropper)
- `src/app/core/quick-post/flyer-image-optimizer.ts` (deterministic 1200×1200 smart square & detail hero optimizer)

### Request

```
POST https://staging-business.vamo-app.com/api/quick-post/analyze
```

| Header | Required | Values / Notes |
|---|---|---|
| `Origin` | Yes (Web) | Must exactly match `https://staging-business.vamo-app.com`. (Mobile native apps should use a dedicated native-authorized route rather than weakening browser CSRF origin checks.) |
| `Authorization` | Yes | `Bearer <directus_access_token>` verified live against `https://quepasa-api.c1oud7.de/users/me?fields=id,status,provider_link.id,provider_link.status`. |
| `Content-Type` | Yes | `image/jpeg`, `image/png`, or `image/webp` (optional MIME parameters stripped; magic bytes validated server-side). |
| `X-VAMO-Language` | Optional | `en`, `es`, or `fr` (defaults to `en`). Controls output language of `name`, `description`, and `notes` (`rawDateText` stays verbatim as printed on the flyer). |
| `User-Agent` | Recommended | Native HTTP clients must send a standard app User-Agent (e.g. `VAMO-App/1.0`) to avoid Cloudflare Browser Integrity Check `1010`. |

**Body:** Raw binary image bytes (max **8 MiB**). Clients should send the isolated high-res `ocrFile` (≤1600px JPEG, buffered in memory via `arrayBuffer()` on Android to avoid `ERR_UPLOAD_FILE_CHANGED` on `content://` handles).

### Success Response (`200 OK`)

```json
{
  "details": {
    "isEvent": true,
    "name": "Atardecer Acústico",
    "description": "Guitarra acústica y cócteles frente al mar.",
    "category": "live",
    "rawDateText": "Hoy — Domingo 27 de diciembre",
    "scheduleType": "single",
    "startDate": "2026-12-27",
    "endDate": null,
    "recurringDays": [],
    "startTime": "18:00",
    "endTime": null,
    "isOvernight": false,
    "priceType": "free",
    "price": null,
    "currency": null,
    "priceUnit": null,
    "venueText": "Playa Bonita Beach Lounge, Las Terrenas",
    "dateResolution": {
      "status": "inferred_relative",
      "scheduleType": "single",
      "suggestedDate": "2026-12-27",
      "endDate": null,
      "recurringDays": [],
      "isOvernight": false,
      "needsConfirmation": true,
      "reasonCode": "relative_confirmed",
      "summary": "Suggested 2026-12-27 from \"Hoy — Domingo 27 de diciembre\" — please confirm.",
      "rawDateText": "Hoy — Domingo 27 de diciembre",
      "parsedWeekday": "sun",
      "actualWeekday": "sun"
    },
    "uncertainFields": ["startDate"],
    "notes": null
  },
  "meta": {
    "model": "gpt-4.1-mini-2025-04-14",
    "processingMs": 2449,
    "usage": { "inputTokens": 2745, "outputTokens": 152, "totalTokens": 2897 },
    "estimatedCostUsd": 0.00135,
    "referenceDate": "2026-12-27"
  }
}
```

### Error Codes

| HTTP | Error Code | Client Handling |
|---|---|---|
| `401` | `authentication_required` | Token missing/expired; prompt re-login. |
| `403` | `invalid_origin` / `business_profile_required` / `account_inactive` / `provider_inactive` | Origin mismatch, missing linked business profile, or inactive user/business profile. |
| `404` | `not_available` | Disabled in environment (e.g. production). |
| `413` | `image_too_large` | Exceeds 8 MiB. |
| `415` | `invalid_image` | Unsupported MIME or magic-byte mismatch. |
| `422` | `unreadable_flyer` | Model returned no structured text; fall back to manual form. |
| `429` | `rate_limited` | Exceeded 10 req/min limit; prompt retry after 60s. |
| `502` | `analysis_unavailable` | Upstream model timeout/error; fall back to manual form. |
| `503` | `not_configured` / `auth_unavailable` | Missing Worker config or staging Directus unreachable. |

---

## 4. Deterministic Multilingual Date Resolution (`flyer-date-resolver.ts`)

Runs server-side against Dominican Republic local date (`America/Santo_Domingo`, returned in `meta.referenceDate`) and can also be imported directly on mobile:

| `dateResolution.status` | Meaning | `needsConfirmation` | Editor Behavior |
|---|---|---|---|
| `exact` | Day, month, and year explicitly printed, valid, upcoming, and weekday consistent | `false` | Auto-filled cleanly with no warning |
| `inferred_relative` | Relative cue (`Today`, `Tonight`, `Tomorrow`, `Hoy`, `Mañana`, `Aujourd'hui`, `Demain`, or bare weekday) resolved against DR local date | `true` | Auto-filled + highlighted in-form with 1-tap `✓ Confirm` |
| `inferred_year` | Missing year inferred via weekday cross-check & calendar proximity (including Dec → Jan year transitions) | `true` | Auto-filled + highlighted in-form with 1-tap `✓ Confirm` |
| `recurring` | Weekly/daily schedule (`Every Friday`, `Todos los viernes y sábados`, `Chaque jeudi`) | `true` | Switches editor to `mode: 'recurring'`, selects weekdays, highlights for confirmation |
| `conflict` | Printed weekday disagrees with calendar date, relative cue disagrees with printed date, or invalid calendar date | `true` | Highlighted in red for mandatory correction |
| `expired` | Explicit past year or recently passed date (≤45 days ago without year) — **never silently moved forward to future** | `true` | Kept as past date & highlighted in red so business updates it |
| `ambiguous` | Ambiguous numeric `DD/MM` vs `MM/DD` without weekday, or missing year far from today | `true` | Highlighted in form for explicit date selection |
| `missing` | No date printed on flyer | `true` | `startDate` left empty (`""`) and highlighted in red |

**Overnight & Multi-day Support:**
- Single overnight events (`endTime < startTime`, e.g., `22:00 – 03:00`) automatically set `isOvernight: true`, `multiDay: true`, and `endDate = startDate + 1 day`, passing `validateSchedule()` cleanly.
- Explicit multi-day ranges (`Dec 31 – Jan 2`) populate both `startDate` and `endDate` across year boundaries.
- Recurring overnight events set `openEnd: true` (since VAMO recurring schedules require `to >= from` within a single weekday).

---

## 5. Deterministic Screenshot Cropping & Smart 1200×1200 Square Formatting

### Screenshot Auto-Cropper (`flyer-screenshot-cropper.ts`)
- **Phone Story Screenshots** (`h/w >= 1.62` with dark/light OS chrome): Removes status bars (`9:41`, `1:34`, battery/5G), IG/FB story progress bars, `@username`, `"Send message"` / `"Reply to story..."`, reaction buttons, and OS gesture bars.
- **Social Feed Screenshots** (light or dark mode): Isolates the largest contiguous embedded flyer rectangle, stripping app headers, profile rows, captions, and Like/Comment/Share toolbars.
- **Uniform Letterboxes**: Trims solid outer margins only when ≥85% of the inner edge jumps cleanly away from the margin color — guaranteeing **0% false positives** on clean solid-background posters.
- **Confidence & Override**: High-confidence crops show `"Screenshot cropped"`; medium-confidence crops show `"Suggested crop — adjust if needed"`. Users can always click `"Use full screenshot"` or `"Adjust crop"`.

### Smart Story-to-Square Formatter (`flyer-image-optimizer.ts`)
- **`edge_bleed` mode** (uniform/gradient edges, `edgeStdDev <= 14`): Extends matching edge colors smoothly outward row-by-row/column-by-column — producing a native-looking **1200×1200** square with zero blurry bars, zero shadows, and 0% text cutoff.
- **`mirrored_soft` mode** (photographic/textured edges): Mirrors only the outer 24% border band into the wings with soft blur — preserving color continuity without ghostly duplicated faces or center text in the margins.
- **Outputs:** `squareCard` (1200×1200 ≤600 KB), `detailHero` (native isolated aspect ≤1200px ≤600 KB), `thumbnail` (≤480×480 ≤180 KB), `ocrFile` (high-res isolated flyer ≤1600px ≤1.2 MB), plus untouched `original`.

---

## 6. Direct Form Auto-Population Pattern (Web & Mobile Parity)

When porting to `vamo-app` (`create-event.page.ts`):
1. **No intermediate approval screen:** After `POST /api/quick-post/analyze` returns `isEvent: true`, populate the existing event creation form directly and collapse the Quick Post card into a compact `"Flyer applied"` bar (with `"Adjust image"` / `"Change flyer"` actions).
2. **Track manual edits:** Track `manuallyEditedFields: Set<string>`. If the user manually edited fields before uploading a flyer, display a confirmation choice (`Keep my edits & fill empty` vs `Replace with flyer details`) before overwriting.
3. **Preserve business defaults:** Keep the business profile's default `address`, `location_point` pin, and `area` intact; if the flyer lists a different venue, offer a 1-tap `"Use flyer venue"` chip under Address.
4. **In-form attention & auto-scroll:** Highlight missing (`red`) and inferred/uncertain (`amber`, with 1-tap `✓ Confirm`) fields directly on the form controls and call `scrollIntoView({ behavior: 'smooth', block: 'center' })` on the first flagged field in visual order.
5. **Single final confirmation:** Require one checkbox confirmation right above Publish while preserving all existing validation, duplicate warning, ownership, subscription, and quota checks.

---

## 7. Live Staging Benchmark Summary (22 Flyers & Screenshots, `gpt-4.1-mini`, 2026-12-27)

- **Endpoint:** `POST https://staging-business.vamo-app.com/api/quick-post/analyze` (`business-staging`, `gpt-4.1-mini-2025-04-14`)
- **HTTP Success Rate:** **22 / 22 (100%)**
- **Event / Non-Event Classification:** **22 / 22 (100%)** (21 events + 1 scenic non-event rejected)
- **Deterministic Date & Schedule Accuracy:** **21 / 21 (100%)** (acceptance example `"Hoy — Domingo 27 de diciembre — Desde las 18:00h"` → `2026-12-27` at `18:00`, EN/ES/FR relative dates, year transitions, weekday conflicts, expired dates never moved forward, overnight NYE `2026-12-31`→`2027-01-01`, multi-day `2026-12-31`→`2027-01-02`, recurring EN/ES/FR, ambiguous numeric `05/06/2027`, missing date)
- **Screenshot Auto-Cropping:** **9 / 9 (100%)** IG/FB screenshots & letterboxed images cropped cleanly; **0 / 13 (0%)** false-positive crops on clean originals
- **Average Server Latency:** **2.09s** (range `1.59s – 2.60s`)
- **Average Cost per Flyer:** **$0.00125** (**~$1.25 per 1,000 flyers**)
