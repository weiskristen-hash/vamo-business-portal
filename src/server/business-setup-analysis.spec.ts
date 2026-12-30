import { describe, expect, it, vi } from 'vitest';
import {
  BusinessSetupEnv,
  extractStructuredWebsiteContext,
  handleBusinessSetupExtraction,
} from './business-setup-analysis';
import { handleFlyerAnalysis } from './flyer-analysis';
import { validateQuickSetupWebsiteUrl } from '../app/core/quick-setup/business-setup-contract';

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
});
