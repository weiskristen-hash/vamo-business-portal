import { describe, expect, it, vi } from 'vitest';
import {
  BusinessSetupEnv,
  discoverRelevantSubpages,
  extractStructuredWebsiteContext,
  handleBusinessSetupExtraction,
  resolveGoogleMapsSource,
} from './business-setup-analysis';
import { handleFlyerAnalysis } from './flyer-analysis';
import {
  parseCanonicalGoogleMapsUrl,
  validateGoogleMapsUrl,
  validateQuickSetupWebsiteUrl,
} from '../app/core/quick-setup/business-setup-contract';

const STAGING_ORIGIN = 'https://staging-business.vamo-app.com';
const VALID_PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);

function baseEnv(overrides: Partial<BusinessSetupEnv> = {}): BusinessSetupEnv {
  return {
    ENVIRONMENT: 'staging',
    QUICK_POST_ENABLED: 'true',
    QUICK_SETUP_ENABLED: 'true',
    QUICK_SETUP_ALLOWED_MODE: 'active_staging_users',
    QUICK_POST_OPENAI_KEY: 'sk-test-key',
    QUICK_POST_MODEL: 'gpt-4.1-mini',
    QUICK_POST_RATE_LIMIT: { limit: vi.fn().mockResolvedValue({ success: true }) },
    ...overrides,
  };
}

function makeOpenAiSetupResponse(overrides: Record<string, unknown> = {}) {
  const payload = {
    isBusinessInfo: true,
    name: 'Beerteka Las Terrenas',
    description: 'Craft beer bar and social hangout in Las Terrenas featuring local taps and live nights.',
    businessType: 'bar',
    address: 'Calle Duarte 42, Pueblo de los Pescadores',
    destination: 'Las Terrenas',
    phone: '+1 809 555 0199',
    whatsapp: '+1 809 555 0199',
    email: 'hola@beerteka.do',
    website: 'https://beerteka.do',
    instagram: '@beerteka.lt',
    facebook: null,
    openingHours: [
      { day: 'monday', opens_at: null, closes_at: null, closed: true },
      { day: 'tuesday', opens_at: '16:00', closes_at: '23:30', closed: false },
    ],
    hasLogoCandidate: false,
    uncertainFields: [],
    notes: null,
    ...overrides,
  };
  return new Response(
    JSON.stringify({
      status: 'completed',
      model: 'gpt-4.1-mini',
      usage: { input_tokens: 900, output_tokens: 180, total_tokens: 1080 },
      output: [{ content: [{ type: 'output_text', text: JSON.stringify(payload) }] }],
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

describe('Quick Setup — Business Setup Extraction & Auth Gate', () => {
  it('blocks production requests with 404 (strict staging isolation)', async () => {
    const req = new Request('https://business.vamo-app.com/api/quick-setup/extract', {
      method: 'POST',
      headers: { Origin: 'https://business.vamo-app.com', Authorization: 'Bearer tok', 'Content-Type': 'image/png' },
      body: VALID_PNG,
    });
    const res = await handleBusinessSetupExtraction(req, baseEnv({ ENVIRONMENT: 'production' }));
    expect(res.status).toBe(404);
  });

  it('allows an active authenticated staging user WITHOUT a provider ID while Quick Post still requires one', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/users/me')) {
        return new Response(
          JSON.stringify({
            data: { id: 'new-user-1', email: 'newbiz@example.com', status: 'active', provider_link: null },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('api.openai.com')) {
        return makeOpenAiSetupResponse();
      }
      return new Response('Not found', { status: 404 });
    });

    const setupReq = new Request(`${STAGING_ORIGIN}/api/quick-setup/extract`, {
      method: 'POST',
      headers: {
        Origin: STAGING_ORIGIN,
        Authorization: 'Bearer tok-new-user',
        'Content-Type': 'image/png',
        'X-VAMO-Language': 'en',
      },
      body: VALID_PNG,
    });
    const setupRes = await handleBusinessSetupExtraction(setupReq, baseEnv(), mockFetch as unknown as typeof fetch);
    expect(setupRes.status).toBe(200);
    const body = (await setupRes.json()) as any;
    expect(body.details.name).toBe('Beerteka Las Terrenas');
    expect(body.details.businessType).toBe('bar');
    expect(body.details.latitude).toBeUndefined();
    expect(body.details.longitude).toBeUndefined();

    // Quick Post authorization MUST NOT be weakened — still rejects user without provider_link!
    const quickPostReq = new Request(`${STAGING_ORIGIN}/api/quick-post/analyze`, {
      method: 'POST',
      headers: {
        Origin: STAGING_ORIGIN,
        Authorization: 'Bearer tok-new-user',
        'Content-Type': 'image/png',
      },
      body: VALID_PNG,
    });
    const qpRes = await handleFlyerAnalysis(quickPostReq, baseEnv(), mockFetch as unknown as typeof fetch);
    expect(qpRes.status).toBe(403);
    expect(((await qpRes.json()) as any).error).toBe('business_profile_required');
  });

  it('rejects inactive users and users outside an explicit onboarding allowlist', async () => {
    const inactiveFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { id: 'u2', email: 'x@example.com', status: 'suspended', provider_link: null } }), {
        status: 200,
      }),
    );
    const req1 = new Request(`${STAGING_ORIGIN}/api/quick-setup/extract`, {
      method: 'POST',
      headers: { Origin: STAGING_ORIGIN, Authorization: 'Bearer tok', 'Content-Type': 'image/png' },
      body: VALID_PNG,
    });
    const res1 = await handleBusinessSetupExtraction(req1, baseEnv(), inactiveFetch as unknown as typeof fetch);
    expect(res1.status).toBe(403);
    expect(((await res1.json()) as any).error).toBe('account_inactive');

    const activeFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { id: 'u3', email: 'other@example.com', status: 'active', provider_link: null } }), {
        status: 200,
      }),
    );
    const req2 = new Request(`${STAGING_ORIGIN}/api/quick-setup/extract`, {
      method: 'POST',
      headers: { Origin: STAGING_ORIGIN, Authorization: 'Bearer tok', 'Content-Type': 'image/png' },
      body: VALID_PNG,
    });
    const res2 = await handleBusinessSetupExtraction(
      req2,
      baseEnv({ QUICK_SETUP_ALLOWED_EMAILS: 'vip@example.com' }),
      activeFetch as unknown as typeof fetch,
    );
    expect(res2.status).toBe(403);
    expect(((await res2.json()) as any).error).toBe('setup_not_authorized');
  });

  it('blocks restricted platforms and SSRF/private URLs in website extraction mode', async () => {
    expect(validateQuickSetupWebsiteUrl('https://instagram.com/beerteka')).toEqual({
      ok: false,
      code: 'restricted_platform',
    });
    expect(validateQuickSetupWebsiteUrl('https://maps.google.com/?q=Beerteka')).toEqual({
      ok: false,
      code: 'restricted_platform',
    });
    expect(validateQuickSetupWebsiteUrl('http://169.254.169.254/latest/meta-data')).toEqual({
      ok: false,
      code: 'unsafe_url',
    });
    expect(validateQuickSetupWebsiteUrl('http://localhost:8080/admin')).toEqual({
      ok: false,
      code: 'unsafe_url',
    });

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/users/me')) {
        return new Response(
          JSON.stringify({ data: { id: 'u1', email: 'owner@example.com', status: 'active', provider_link: null } }),
          { status: 200 },
        );
      }
      throw new Error('Should not fetch restricted platform URL!');
    });

    const req = new Request(`${STAGING_ORIGIN}/api/quick-setup/extract`, {
      method: 'POST',
      headers: { Origin: STAGING_ORIGIN, Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'website', url: 'https://www.instagram.com/beerteka', language: 'en' }),
    });
    const res = await handleBusinessSetupExtraction(req, baseEnv(), mockFetch as unknown as typeof fetch);
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).error).toBe('restricted_platform');
  });

  it('fetches public business websites cleanly, respects robots.txt, and extracts structured context', async () => {
    const html = `<!doctype html><html><head>
      <title>Beerteka Craft Bar</title>
      <meta name="description" content="Craft beers and ocean breeze in Las Terrenas." />
      <script type="application/ld+json">{"@type":"BarOrPub","name":"Beerteka","telephone":"+1 809 555 0199"}</script>
    </head><body><h1>Beerteka</h1><a href="https://instagram.com/beerteka">IG</a><p>Calle Duarte 42, Las Terrenas</p></body></html>`;
    const context = extractStructuredWebsiteContext(html, 'https://beerteka.do/');
    expect(context).toContain('Beerteka Craft Bar');
    expect(context).toContain('BarOrPub');
    expect(context).toContain('https://instagram.com/beerteka');

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/users/me')) {
        return new Response(
          JSON.stringify({ data: { id: 'u1', email: 'owner@example.com', status: 'active', provider_link: null } }),
          { status: 200 },
        );
      }
      if (url.endsWith('/robots.txt')) {
        return new Response('User-agent: *\nDisallow: /', { status: 200, headers: { 'Content-Type': 'text/plain' } });
      }
      return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html' } });
    });

    const req = new Request(`${STAGING_ORIGIN}/api/quick-setup/extract`, {
      method: 'POST',
      headers: { Origin: STAGING_ORIGIN, Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'website', url: 'https://beerteka.do', language: 'en' }),
    });
    const res = await handleBusinessSetupExtraction(req, baseEnv(), mockFetch as unknown as typeof fetch);
    expect(res.status).toBe(422);
    expect(((await res.json()) as any).error).toBe('robots_disallowed');
  });

  it('resolves Google Maps shortlink (96iWbWgaMy6pZCeK6) via redirect header + official Google Places API without scraping HTML', async () => {
    expect(validateGoogleMapsUrl('https://maps.app.goo.gl/96iWbWgaMy6pZCeK6')).toEqual({
      ok: true,
      normalizedUrl: 'https://maps.app.goo.gl/96iWbWgaMy6pZCeK6',
      isShortLink: true,
    });
    expect(validateGoogleMapsUrl('https://evil.example/maps/place/foo')).toEqual({
      ok: false,
      code: 'invalid_maps_url',
    });

    const canonicalMaps =
      'https://www.google.com/maps/place/CHI%C3%91AS+Restaurante,+Francisco+Alberto+Cama%C3%B1o+De%C3%B1o+11,+Las+Terrenas+32000/data=!4m2!3m1!1s0x8eaefbbbac2c1043:0xe040a51b47ee7f52';
    const parsedUrl = parseCanonicalGoogleMapsUrl(canonicalMaps);
    expect(parsedUrl.nameHint).toBe('CHIÑAS Restaurante');
    expect(parsedUrl.destinationHint).toBe('Las Terrenas');

    const calledUrls: string[] = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('/users/me')) {
        return new Response(
          JSON.stringify({ data: { id: 'u-maps', email: 'chinas@example.com', status: 'active', provider_link: null } }),
          { status: 200 },
        );
      }
      if (url === 'https://maps.app.goo.gl/96iWbWgaMy6pZCeK6') {
        return new Response(null, { status: 302, headers: { Location: canonicalMaps } });
      }
      if (url === 'https://places.googleapis.com/v1/places:searchText') {
        return new Response(
          JSON.stringify({
            places: [
              {
                id: 'ChIJ_chinas_lt',
                displayName: { text: 'CHIÑAS Restaurante' },
                formattedAddress: 'Francisco Alberto Camaño Deño 11, Las Terrenas 32000, Dominican Republic',
                location: { latitude: 19.3124, longitude: -69.5418 },
                internationalPhoneNumber: '+1 809-555-2211',
                primaryType: 'restaurant',
                types: ['restaurant', 'bar'],
                googleMapsUri: 'https://maps.google.com/?cid=12345',
                regularOpeningHours: {
                  periods: [
                    { open: { day: 2, hour: 12, minute: 0 }, close: { day: 2, hour: 22, minute: 30 } },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('api.openai.com')) {
        return makeOpenAiSetupResponse({
          name: 'CHIÑAS Restaurante',
          businessType: 'restaurant_and_bar',
          address: 'Francisco Alberto Camaño Deño 11, Las Terrenas 32000',
          destination: 'Las Terrenas',
          phone: '+1 809-555-2211',
          googleBusinessLink: 'https://maps.google.com/?cid=12345',
          conflictingFields: [],
          additionalLocations: [],
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const req = new Request(`${STAGING_ORIGIN}/api/quick-setup/extract`, {
      method: 'POST',
      headers: { Origin: STAGING_ORIGIN, Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'multi_source',
        googleMapsLinks: ['https://maps.app.goo.gl/96iWbWgaMy6pZCeK6'],
        language: 'en',
      }),
    });
    const res = await handleBusinessSetupExtraction(
      req,
      baseEnv({ GOOGLE_PLACES_API_KEY: 'test-places-key', GOOGLE_PLACES_COMPLIANCE_VERIFIED: 'true' }),
      mockFetch as unknown as typeof fetch,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.details.name).toBe('CHIÑAS Restaurante');
    expect(body.details.verifiedPin).toEqual({ lat: 19.3124, lng: -69.5418, source: 'google_places' });
    expect(body.meta.googlePlacesUsed).toBe(true);
    expect(body.meta.googlePlacesAttribution).toBe(true);
    // Must NEVER fetch the www.google.com/maps/place HTML page!
    expect(calledUrls.some((u) => u.startsWith('https://www.google.com/maps/place'))).toBe(false);
  });

  it('analyzes up to 5 relevant website pages in one combined AI call and extracts multi-location branches', async () => {
    const homeHtml = `<html><head><title>Sol & Arena</title></head><body>
      <nav>
        <a href="/about">About Us</a>
        <a href="/contact">Contact</a>
        <a href="/locations">Locations</a>
        <a href="/hours">Hours & Services</a>
        <a href="/blog/summer-post">Blog</a>
      </nav>
      <h1>Sol & Arena Beach Club</h1><p>Welcome to our coastal venues in DR.</p>
    </body></html>`;

    const discovered = discoverRelevantSubpages(homeHtml, 'https://solyarena.do/');
    expect(discovered.length).toBe(4);
    expect(discovered.some((u) => u.includes('/locations'))).toBe(true);
    expect(discovered.some((u) => u.includes('/contact'))).toBe(true);
    expect(discovered.some((u) => u.includes('/about'))).toBe(true);
    expect(discovered.some((u) => u.includes('/hours'))).toBe(true);
    expect(discovered.some((u) => u.includes('/blog'))).toBe(false);

    let openAiCalls = 0;
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/users/me')) {
        return new Response(
          JSON.stringify({ data: { id: 'u-web', email: 'owner@sol.do', status: 'active', provider_link: null } }),
          { status: 200 },
        );
      }
      if (url.endsWith('/robots.txt')) {
        return new Response('', { status: 404 });
      }
      if (url === 'https://solyarena.do/') {
        return new Response(homeHtml, { status: 200, headers: { 'Content-Type': 'text/html' } });
      }
      if (url.startsWith('https://solyarena.do/')) {
        return new Response(
          `<html><body><h1>${url}</h1><p>Branch 1: Las Terrenas. Branch 2: Cabarete Beachfront +1 809 555 8899.</p></body></html>`,
          { status: 200, headers: { 'Content-Type': 'text/html' } },
        );
      }
      if (url.includes('api.openai.com')) {
        openAiCalls++;
        return makeOpenAiSetupResponse({
          name: 'Sol & Arena Las Terrenas',
          website: 'https://solyarena.do/',
          conflictingFields: [],
          additionalLocations: [
            {
              name: 'Sol & Arena Cabarete',
              address: 'Playa Cabarete Km 2',
              destination: 'Cabarete',
              phone: '+1 809 555 8899',
              whatsapp: null,
              openingHours: null,
              googleMapsUrl: null,
              source: 'website',
            },
          ],
        });
      }
      return new Response('Not found', { status: 404 });
    });

    const req = new Request(`${STAGING_ORIGIN}/api/quick-setup/extract`, {
      method: 'POST',
      headers: { Origin: STAGING_ORIGIN, Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'multi_source', websiteUrl: 'https://solyarena.do', language: 'en' }),
    });
    const res = await handleBusinessSetupExtraction(req, baseEnv(), mockFetch as unknown as typeof fetch);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(openAiCalls).toBe(1);
    expect(body.meta.pagesAnalyzed).toBe(5);
    expect(body.details.additionalLocations.length).toBe(1);
    expect(body.details.additionalLocations[0].name).toBe('Sol & Arena Cabarete');
  });

  it('combines multiple Google Maps links, social link (without scraping), and screenshot in one call, and handles social-only fallback at $0 cost', async () => {
    const calledUrls: string[] = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('/users/me')) {
        return new Response(
          JSON.stringify({ data: { id: 'u-multi', email: 'multi@example.com', status: 'active', provider_link: null } }),
          { status: 200 },
        );
      }
      if (url.includes('api.openai.com')) {
        return makeOpenAiSetupResponse({
          name: 'Cafe Palma Las Terrenas',
          instagram: '@cafepalma.dr',
          conflictingFields: [
            { field: 'phone', values: ['+1 809 555 0101', '+1 809 555 0202'], note: 'Maps vs screenshot' },
          ],
          additionalLocations: [],
        });
      }
      return new Response('Not found', { status: 404 });
    });

    // 1. Social link ONLY -> returns deterministic prefill with $0 AI cost and prompts screenshot upload
    const socialOnlyReq = new Request(`${STAGING_ORIGIN}/api/quick-setup/extract`, {
      method: 'POST',
      headers: { Origin: STAGING_ORIGIN, Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'multi_source',
        instagramUrl: 'https://instagram.com/cafepalma.dr',
        language: 'en',
      }),
    });
    const socialRes = await handleBusinessSetupExtraction(socialOnlyReq, baseEnv(), mockFetch as unknown as typeof fetch);
    expect(socialRes.status).toBe(200);
    const socialBody = (await socialRes.json()) as any;
    expect(socialBody.meta.estimatedCostUsd).toBe(0);
    expect(socialBody.details.instagram).toBe('https://instagram.com/cafepalma.dr');
    expect(socialBody.meta.sourceSummaries[0].status).toBe('fallback_screenshot');
    expect(calledUrls.some((u) => u.includes('instagram.com'))).toBe(false);

    // 2. Combined: 2 Google Maps links + Instagram link + uploaded PNG screenshot
    const pngBase64 = btoa(String.fromCharCode(...VALID_PNG));
    const combinedReq = new Request(`${STAGING_ORIGIN}/api/quick-setup/extract`, {
      method: 'POST',
      headers: { Origin: STAGING_ORIGIN, Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'multi_source',
        googleMapsLinks: [
          'https://www.google.com/maps/place/Cafe+Palma+LT/@19.315,-69.542,17z',
          'https://www.google.com/maps/place/Cafe+Palma+Cabarete/@19.751,-70.411,17z',
        ],
        instagramUrl: '@cafepalma.dr',
        images: [{ kind: 'instagram_screenshot', mimeType: 'image/png', dataBase64: pngBase64, fileName: 'ig.png' }],
        language: 'en',
      }),
    });
    const combRes = await handleBusinessSetupExtraction(combinedReq, baseEnv(), mockFetch as unknown as typeof fetch);
    expect(combRes.status).toBe(200);
    const combBody = (await combRes.json()) as any;
    expect(combBody.details.verifiedPin).toEqual({ lat: 19.315, lng: -69.542, source: 'google_maps_url' });
    expect(combBody.details.conflictingFields.length).toBe(1);
    expect(combBody.details.additionalLocations.length).toBe(1);
    expect(combBody.details.additionalLocations[0].name).toBe('Cafe Palma Cabarete');
    expect(combBody.details.additionalLocations[0].verifiedPin).toEqual({
      lat: 19.751,
      lng: -70.411,
      source: 'google_maps_url',
    });
    expect(calledUrls.some((u) => u.includes('instagram.com'))).toBe(false);
  });

  it('keeps Google Places API disabled when compliance flag is not verified, preserves 7 identical "El Mosquito" brand locations, and supports 22 locations in bounded batches', async () => {
    const calledUrls: string[] = [];
    const mosquitoMapsLinks = [
      'https://www.google.com/maps/place/El+Mosquito,+Calle+Principal+1,+Las+Terrenas/@19.3175,-69.5422,17z',
      'https://www.google.com/maps/place/El+Mosquito,+Playa+Bonita+22,+Las+Terrenas/@19.3220,-69.5710,17z',
      'https://www.google.com/maps/place/El+Mosquito,+Punta+Popy+8,+Las+Terrenas/@19.3260,-69.5280,17z',
      'https://www.google.com/maps/place/El+Mosquito,+Playa+Cabarete+4,+Cabarete/@19.7498,-70.4083,17z',
      'https://www.google.com/maps/place/El+Mosquito,+Calle+Pedro+Clisante+19,+Sosua/@19.7540,-70.5170,17z',
      'https://www.google.com/maps/place/El+Mosquito,+Zona+Colonial+10,+Santo+Domingo/@18.4730,-69.8840,17z',
      'https://www.google.com/maps/place/El+Mosquito,+Bavaro+Plaza+3,+Punta+Cana/@18.6810,-68.4260,17z',
    ];

    let openAiCallNum = 0;
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('/users/me')) {
        return new Response(
          JSON.stringify({ data: { id: 'u-mosq', email: 'owner@elmosquito.do', status: 'active', provider_link: null } }),
          { status: 200 },
        );
      }
      if (url.includes('api.openai.com')) {
        openAiCallNum++;
        return makeOpenAiSetupResponse({
          name: 'El Mosquito',
          address: openAiCallNum === 1 ? 'Calle Principal 1, Las Terrenas' : 'Branch Road 1, Las Terrenas',
          destination: 'Las Terrenas',
          instagram: '@elmosquito.lt',
          additionalLocations:
            openAiCallNum === 1
              ? [
                  {
                    name: 'El Mosquito',
                    address: 'Playa Bonita 22, Las Terrenas',
                    destination: 'Las Terrenas',
                    phone: '+1 809 555 0102',
                    whatsapp: null,
                    email: null,
                    website: null,
                    instagram: '@elmosquito.bonita',
                    facebook: null,
                    openingHours: [{ day: 'friday', opens_at: '17:00', closes_at: '02:00', closed: false }],
                    googleMapsUrl: mosquitoMapsLinks[1],
                    source: 'google_maps',
                  },
                ]
              : [],
          conflictingFields: [],
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    // 1. Even with GOOGLE_PLACES_API_KEY set, Places API stays DISABLED without GOOGLE_PLACES_COMPLIANCE_VERIFIED='true'
    const req7 = new Request(`${STAGING_ORIGIN}/api/quick-setup/extract`, {
      method: 'POST',
      headers: { Origin: STAGING_ORIGIN, Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'multi_source',
        googleMapsLinks: mosquitoMapsLinks,
        language: 'en',
      }),
    });
    const res7 = await handleBusinessSetupExtraction(
      req7,
      baseEnv({ GOOGLE_PLACES_API_KEY: 'key-should-stay-disabled', GOOGLE_PLACES_COMPLIANCE_VERIFIED: 'false' }),
      mockFetch as unknown as typeof fetch,
    );
    expect(res7.status).toBe(200);
    const body7 = (await res7.json()) as any;
    expect(calledUrls.some((u) => u.includes('places.googleapis.com'))).toBe(false);
    expect(body7.meta.googlePlacesUsed).toBe(false);
    // Primary + 6 additional = all 7 distinct physical "El Mosquito" locations preserved (0 wrongly merged!)
    expect(body7.details.name).toBe('El Mosquito');
    expect(body7.details.additionalLocations.length).toBe(6);
    expect(body7.details.additionalLocations[0].instagram).toBe('@elmosquito.bonita');

    // 2. 22 distinct Google Maps links processed in bounded batches of 5 -> primary + 21 additional
    const twentyTwoLinks = Array.from({ length: 22 }, (_, i) => {
      const lat = (18.4 + i * 0.05).toFixed(4);
      const lng = (-70.4 + i * 0.05).toFixed(4);
      return `https://www.google.com/maps/place/El+Mosquito,+Branch+Road+${i + 1},+Las+Terrenas/@${lat},${lng},17z`;
    });
    const req22 = new Request(`${STAGING_ORIGIN}/api/quick-setup/extract`, {
      method: 'POST',
      headers: { Origin: STAGING_ORIGIN, Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'multi_source',
        googleMapsLinks: twentyTwoLinks,
        language: 'en',
      }),
    });
    const res22 = await handleBusinessSetupExtraction(req22, baseEnv(), mockFetch as unknown as typeof fetch);
    expect(res22.status).toBe(200);
    const body22 = (await res22.json()) as any;
    expect(body22.details.additionalLocations.length).toBe(21);
  });
});
