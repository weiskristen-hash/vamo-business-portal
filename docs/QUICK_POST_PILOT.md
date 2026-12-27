# VAMO Quick Post — staging pilot and mobile handoff

## Goal
Upload a business-owned flyer, extract structured single-event facts, confirm the fields,
then populate the existing listing editor with the original local image. No Image Brain,
Instagram, WhatsApp, or automatic publishing. The current editor remains the only path
to save/publish, including its existing authorization, subscription, quota and payment checks.

## Staging only
- Browser UI appears on the exact `https://staging-business.vamo-app.com` origin with the
  staging build and development Directus URL `https://quepasa-api.c1oud7.de` only.
- Upload endpoint `POST /api/quick-post/analyze` separately verifies exact staging origin,
  Worker environment, enabled flag, authenticated staging Directus user and pilot provider
  allowlist. It makes no Directus writes. Bearer token goes to Directus only. AI gets only the
  consented flyer bytes and requested language, not account IDs or auth credentials.
- No new production configuration; do not merge or deploy main. Use existing isolated
  Cloudflare staging Worker and domain, not the production worker. Verify staging assets
  binding is present and exact development API is selected before deployment.
- Before enabling live recognition, configure staging Worker secrets/vars only:
  `QUICK_POST_OPENAI_KEY` (dedicated restricted-budget project key),
  `QUICK_POST_MODEL` (approved vision-capable Responses model supporting structured output),
  `QUICK_POST_PILOT_PROVIDER_IDS` (comma-separated verified staging provider UUIDs).
  Confirm rate-limit namespace 726491237 is unused before provisioning; per-location limits
  are approximate, not a hard spending cap. Enforce a provider-side budget and small pilot.
  Missing model/key/allowlist/binding fails closed; manual editor remains usable.
- No paid AI calls have been authorized for verification. Mock responses in unit tests.
  Obtain pilot consent before uploading real flyers and validate processor data terms.

## Build and release (developer)
```sh
npm ci
npm test -- --watch=false
npm run build:staging
# Verify staging workspace/account, branch, domain and secret bindings first:
npx wrangler deploy --env staging
```
Do not run bare npm run deploy. Verify staging authenticated business can see Quick Post,
production cannot, and /api/quick-post/analyze is 404 in production. Do not publish a real post.

## Mobile integration contract
Reuse `src/app/core/quick-post/flyer-contract.ts` and the request/response contract:
raw JPG/PNG/WebP bytes (max 8 MiB), Content-Type matching bytes, Authorization: Bearer
(staging Directus access token), X-VAMO-Language: en/es/fr. Successful JSON: { details:
FlyerDetails }. Unknown values are null. Never accept model output as trusted metadata.
Send only after explicit rights/processing confirmation. For native integration the
developer must implement a separately authorized native route/auth and configurable
environment rather than relaxing the current same-origin or staging restrictions.
The existing app supports single-event draft creation, source language, ordered images
and provider association. Port only field mapping and reviewed original file (no AI
generated image). Existing app publish flow must enforce quotas and ownership; no boost
or payment side effect. Confirm pricing and location explicitly.
The existing translation workflow should own final translations; this prototype extracts
description in portal-selected EN/ES/FR and does not write translation records.
Exact normalized title+date duplicate check is advisory and scoped to current provider.
Near-duplicate detection, recurring/multi-event extraction, explicit end-date handling,
production enablement, cross-device drafts and push notifications are future work.
If the model reports a non-event, invalid image or unclear fields, fall back to manual entry.

## Verification plan
Use consented flyers (EN/ES/FR), missing year/time/pricing, old flyers, multiple events,
non-event photo, invalid/oversize file, duplicate event, expired session, wrong provider,
rate limited, provider API failure. Test full UI mobile and desktop before any real release.
