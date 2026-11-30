# VAMO Business Portal — Business Profile Completeness & Dashboard To-Do

## 1. Existing Profile Fields Reviewed

The following fields on the Directus `providers` collection were audited across `Isla-Labs-DR/vamo-app` (strictly read-only), `BusinessService.providerReadFields` / `editableProviderFields`, `Provider` model (`src/app/core/models/provider.model.ts`), and `BusinessProfileComponent` (`src/app/pages/business/business-profile.component.ts`):

| Directus Field | Editable in Portal | Present in Mobile App | Included in Completeness | Notes |
| --- | --- | --- | --- | --- |
| `name` | Yes (`#field-name`) | Yes (`NAME`) | Yes (Essential) | Trimmed non-empty string |
| `business_type` | Yes (`#field-type`) | Yes (`BUSINESS_TYPE`) | Yes (Essential) | Selected category value |
| `description` | Yes (`#field-desc`) | Yes (`DESCRIPTION`) | Yes (Essential) | Trimmed non-empty string |
| `logo` | Yes (`#field-logo`) | Yes (`LOGO`) | Yes (Essential) | Supports both `{ id }` object and string file ID |
| `images` | Yes (`#field-gallery`) | Yes (`IMAGES`) | Yes (Essential) | At least 1 valid `directus_files_id` entry |
| `address` | Yes (`#field-address`) | Yes (`ADDRESS`) | Yes (Essential) | Trimmed non-empty string |
| `phone` | Yes (`#field-phone`) | Yes (`PHONE`) | Yes (Grouped: `contact`) | Any of `phone`, `wa_number`, or `email` satisfies `contact` |
| `wa_number` | Yes (`#field-wa`) | Yes (`WHATSAPP`) | Yes (Grouped: `contact`) | Grouped with `phone` & `email` |
| `email` | Yes (`#field-email`) | Yes (`EMAIL`) | Yes (Grouped: `contact`) | Grouped with `phone` & `wa_number` |
| `opening_times` | Yes (`#section-hours`) | Yes (`OPENING_TIMES`) | Yes (Enhancement) | At least 1 open day (`!closed`) with `opens_at` & `closes_at` |
| `instagram` | Yes (`#field-ig`) | Yes (`SOCIAL_MEDIA`) | Yes (Grouped: `online_presence`) | Grouped with `facebook`, `website`, `google_business_link` |
| `facebook` | Yes (`#field-fb`) | Yes (`SOCIAL_MEDIA`) | Yes (Grouped: `online_presence`) | Grouped with `instagram`, `website`, `google_business_link` |
| `website` | Yes (`#field-website`) | Yes (`WEBSITE`) | Yes (Grouped: `online_presence`) | Grouped with `instagram`, `facebook`, `google_business_link` |
| `google_business_link` | Yes (`#field-google`) | Yes (`GOOGLE_BUSINESS`) | Yes (Grouped: `online_presence`) | Grouped with `instagram`, `facebook`, `website` |
| `city` | Yes (`#field-city`) | Optional | Excluded (Optional) | Optional supplement to `address` |
| `location` (GeoJSON) | Yes (map pin) | Optional | Excluded (Optional) | Optional map coordinate supplement to `address` |
| `offerings` | Model only | Optional | Excluded (Non-applicable) | Optional tags not universally applicable or rendered as required |

## 2. Mobile App & Directus Reference Evidence

- **Mobile app reference (`Isla-Labs-DR/vamo-app` @ `fa78343`):**
  - `src/app/shared/provider-completeness.ts` and `src/app/shared/provider-completeness.spec.ts` define equal-weight deterministic completeness over `providers` fields (`logo`, `images`, `name`, `business_type`, `description`, `address`, `email`, `phone`, `wa_number`, `website`, `instagram`/`facebook`, `google_business_link`, `opening_times`) and link each missing item to a profile section (`logo`, `images`, `basic`, `contact`, `social`, `opening`).
- **Directus schema & permissions (`BusinessService`):**
  - `AuthService.sessionFields` fetches only minimal `provider_link` fields (`id`, `name`, `subscription_tier`, `logo.id`, `status`) on `/users/me`.
  - `BusinessService.getProviderById(id)` fetches the complete permission-safe `providerReadFields` list without wildcards or schema changes.
  - No new Directus collections, fields, or permissions were added.

## 3. Final Completeness Criteria & Scoring Methodology

Profile completeness evaluates **9 deterministic, equal-weight criteria** (7 essential + 2 enhancements):

1. **`logo`** *(Essential)* — Brand logo uploaded (`logo.id` or non-empty string).
2. **`images`** *(Essential)* — At least one gallery photo (`images` array with valid `directus_files_id`).
3. **`name`** *(Essential)* — Business name (`name.trim().length > 0`).
4. **`business_type`** *(Essential)* — Business category selected (`business_type.trim().length > 0`).
5. **`description`** *(Essential)* — Business description (`description.trim().length > 0`).
6. **`location`** *(Essential)* — Business address (`address.trim().length > 0`).
7. **`contact`** *(Essential)* — At least one contact method (`phone`, `wa_number`, or `email`).
8. **`opening_times`** *(Enhancement)* — At least one open day (`closed === false`) with both `opens_at` and `closes_at`.
9. **`online_presence`** *(Enhancement)* — At least one external or social link (`instagram`, `facebook`, `website`, or `google_business_link`).

**Formula:**
- `percentage = Math.round((completedCount / totalApplicable) * 100)`
- `isComplete = totalApplicable > 0 && missing.length === 0` (`100%`)
- Null, empty, whitespace-only strings, empty arrays, broken image entries, and closed-only/incomplete opening hours are treated as missing.
- Unloaded or errored provider data returns `null` (never falsely shown as `0%` incomplete).

## 4. Implemented Dashboard & Profile Integration

- **`ProfileCompletenessService`** (`src/app/core/services/profile-completeness.service.ts`):
  - Pure `evaluateProfileCompleteness(provider)` function + reactive root signal store (`completeness`, `dashboardTodos`, `loading`, `loaded`, `error`).
  - Generates at most one deduplicated `complete-business-profile` To-Do task when incomplete, removes it automatically at `100%`, and restores it if the profile becomes incomplete again.
- **`ProfileCompletenessCardComponent`** (`src/app/shared/components/profile-completeness-card/profile-completeness-card.component.ts`):
  - Reusable card using VAMO brand tokens (`--vamo-gradient-brand`, `--vamo-surface`, `--vamo-border`, `--vamo-radius-lg`).
  - Displays heading, upper-right percentage, remaining improvements count, accessible `role="progressbar"`, supporting copy, clickable suggested improvements, and **Complete My Profile** CTA.
  - Hidden on the Dashboard at `100%`; renders a compact completed banner (`"Your business profile is complete!"`) inside the Business Profile editor.
- **`OverviewComponent`** (`src/app/pages/overview/overview.component.ts`):
  - Renders the Dashboard **To-Do** section below the summary cards only when `dashboardTodos().length > 0`, combining the To-Do task and completeness card without redundancy.
  - Subscribes to `AuthService.user$` so switching businesses resets stale state and recalculates for the newly selected business.
- **`BusinessProfileComponent`** (`src/app/pages/business/business-profile.component.ts`):
  - Replaces the previous ad-hoc form-based sidebar completeness widget with the unified saved-data `ProfileCompletenessCardComponent`.
  - Reads `section` and `focus` query parameters on load and smoothly scrolls to / focuses the target field without marking the form dirty.

## 5. Editing Destinations for Each Improvement

| Criterion ID | English Suggestion | Spanish Suggestion | Route | Section ID | Focus Target ID |
| --- | --- | --- | --- | --- | --- |
| `logo` | Upload a brand logo | Sube el logo de tu negocio | `/app/business` | `section-media` | `field-logo` |
| `images` | Add at least one gallery photo | Agrega al menos una foto a la galería | `/app/business` | `section-media` | `field-gallery` |
| `name` | Add your business name | Agrega el nombre de tu negocio | `/app/business` | `section-identity` | `field-name` |
| `business_type` | Select your business category | Selecciona la categoría de tu negocio | `/app/business` | `section-identity` | `field-type` |
| `description` | Add your business description | Agrega la descripción de tu negocio | `/app/business` | `section-identity` | `field-desc` |
| `location` | Add your business location | Agrega la ubicación de tu negocio | `/app/business` | `section-location` | `field-address` |
| `contact` | Add contact information | Agrega información de contacto | `/app/business` | `section-contact` | `field-phone` |
| `opening_times` | Add your business hours | Agrega tus horarios de atención | `/app/business` | `section-hours` | `section-hours` |
| `online_presence` | Add a social media or business link | Agrega una red social o enlace del negocio | `/app/business` | `section-social` | `field-ig` |

## 6. Data Loading & Refresh Behavior

- **Dashboard load:** Calls `ProfileCompletenessService.loadForProvider(providerId)` once (deduplicating concurrent requests and reusing cached saved provider data when already loaded for the same business).
- **Profile save / media mutations:** `BusinessProfileComponent` calls `syncSavedProvider(...)` strictly after:
  - `loadProfile()` succeeds
  - `saveProfile()` (`updateProvider`) succeeds
  - `handleLogoFiles()` (`updateProviderLogo`) succeeds
  - `handleGalleryFiles()` (`uploadProviderImage` + `getProviderById`) succeeds
  - `removeGalleryImage()` (`removeProviderImage`) succeeds
- **Unsaved & failed changes:** Draft edits (including `removeLogo()` before saving) and failed saves/deletes never mutate the completeness score.
- **No polling:** Zero timers or background polling loops.

## 7. Test Results

- **Production build (`npx ng build`):** Passed (`0` errors).
- **Targeted Vitest suite:**
  - `src/app/core/services/profile-completeness.service.spec.ts`: **12/12 passed**
  - `src/app/shared/components/profile-completeness-card/profile-completeness-card.component.spec.ts`: **3/3 passed**
  - `src/app/pages/business/business-profile.component.spec.ts`: **52/52 passed**
  - `src/app/core/i18n/i18n.spec.ts`: **17/17 passed**
  - `src/app/pages/overview/overview.component.spec.ts`: **17/18 passed** (new Dashboard To-Do integration test passed; 1 pre-existing unrelated date-drift failure on `main` where `mockEvents[0]` has hardcoded `2026-10-15`, reported without modifying unrelated tests)
- **Headless Chrome verification (mocked Directus):** Verified 22% incomplete, 67% partial, 100% completed (To-Do removed), Spanish localization, mobile (`390×844`) responsive layout, and contextual navigation focusing `#field-desc`.

## 8. Intentional Exclusions & Limitations

- Optional fields (`city`, `location` map pin, `offerings`) are intentionally excluded from completeness scoring so businesses are not penalized for fields not required or not applicable to their business type.
- Contact channels (`phone`, `wa_number`, `email`) and online links (`instagram`, `facebook`, `website`, `google_business_link`) are grouped into single criteria so businesses are not forced to maintain every platform.
- No unsupported claims about increased views, engagement, or customer inquiries are displayed.
