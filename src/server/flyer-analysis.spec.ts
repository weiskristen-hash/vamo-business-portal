import { describe, it, expect, vi } from 'vitest';
import { handleFlyerAnalysis, FlyerAnalysisEnv } from './flyer-analysis';
import {
  missingFlyerFields,
  normalizeFlyerDetails,
  flyerMimeMatches,
  estimateVisionCostUsd,
} from '../app/core/quick-post/flyer-contract';

const origin = 'https://staging-business.vamo-app.com';
const provider = 'pilot-provider';
const jpg = new Uint8Array([255, 216, 255, 1, 2, 3]);
const FIXED_NOW = new Date('2026-12-27T18:00:00Z'); // 2026-12-27 14:00 DR time (Sunday)

const sample = {
  isEvent: true,
  name: 'Friday music',
  description: 'A live music evening.',
  category: 'live' as const,
  rawDateText: 'Friday, January 8, 2027',
  startDate: '2027-01-08',
  endDate: null,
  scheduleType: 'single' as const,
  recurringDays: [],
  startTime: '19:00',
  endTime: null,
  priceType: 'paid' as const,
  price: 500,
  currency: 'DOP' as const,
  priceUnit: 'per_person' as const,
  venueText: 'Example business',
  uncertainFields: [],
  notes: null,
};

function request(body: Uint8Array = jpg, headers: Record<string, string> = {}, host = origin) {
  return new Request(host + '/api/quick-post/analyze', {
    method: 'POST',
    body: new Uint8Array(body).buffer,
    headers: {
      Origin: origin,
      Authorization: 'Bearer staging-token',
      'Content-Type': 'image/jpeg',
      ...headers,
    },
  });
}

function config(): FlyerAnalysisEnv {
  return {
    ENVIRONMENT: 'staging',
    QUICK_POST_ENABLED: 'true',
    QUICK_POST_MODEL: 'gpt-4.1-mini',
    QUICK_POST_OPENAI_KEY: 'mock-key',
    QUICK_POST_RATE_LIMIT: { limit: vi.fn(async () => ({ success: true })) },
  };
}

function mockFetch(
  id: string | null = provider,
  result: unknown = sample,
  opts?: { userStatus?: string; providerStatus?: string },
) {
  return vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    if (String(url).startsWith('https://quepasa-api.c1oud7.de/users/me')) {
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer staging-token');
      expect(init?.method).toBeUndefined();
      return Response.json({
        data: {
          id: 'customer',
          status: opts?.userStatus ?? 'active',
          provider_link: id ? { id, status: opts?.providerStatus ?? 'published' } : null,
        },
      });
    }
    expect(String(url)).toBe('https://api.openai.com/v1/responses');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer mock-key');
    const body = JSON.parse(String(init?.body));
    expect(body.store).toBe(false);
    expect(body.text.format.strict).toBe(true);
    expect(String(init?.body)).not.toContain('staging-token');
    expect(String(init?.body)).not.toContain(provider);
    return Response.json({
      status: 'completed',
      model: 'gpt-4.1-mini-2025-04-14',
      usage: { input_tokens: 1200, output_tokens: 180, total_tokens: 1380 },
      output: [{ content: [{ type: 'output_text', text: JSON.stringify(result) }] }],
    });
  });
}

describe('Quick Post extraction safety & deterministic date resolution', () => {
  it('does not execute in production or on other origins', async () => {
    const f = mockFetch();
    expect((await handleFlyerAnalysis(request(), { ...config(), ENVIRONMENT: 'production' }, f, FIXED_NOW)).status).toBe(404);
    expect((await handleFlyerAnalysis(request(jpg, {}, 'https://business.vamo-app.com'), config(), f, FIXED_NOW)).status).toBe(404);
    expect(f).not.toHaveBeenCalled();
  });

  it('fails closed for wrong origin, missing authorization and missing configuration', async () => {
    const f = mockFetch();
    expect((await handleFlyerAnalysis(request(jpg, { Origin: 'https://invalid.example' }), config(), f, FIXED_NOW)).status).toBe(403);
    expect((await handleFlyerAnalysis(request(jpg, { Authorization: '' }), config(), f, FIXED_NOW)).status).toBe(401);
    expect((await handleFlyerAnalysis(request(), { ...config(), QUICK_POST_OPENAI_KEY: undefined }, f, FIXED_NOW)).status).toBe(503);
    expect(f).not.toHaveBeenCalled();
  });

  it('allows any authenticated active staging business profile (e.g. Isla Labs Admin) while rejecting missing or inactive profiles before paid processing', async () => {
    // Any active authorized staging business profile succeeds without an individual allowlist
    const fIslaAdmin = mockFetch('isla-labs-admin-provider', sample, { providerStatus: 'published' });
    expect((await handleFlyerAnalysis(request(), config(), fIslaAdmin, FIXED_NOW)).status).toBe(200);
    expect(fIslaAdmin).toHaveBeenCalledTimes(2);

    const fDraftBusiness = mockFetch('isla-labs-admin-draft', sample, { providerStatus: 'draft' });
    expect((await handleFlyerAnalysis(request(), config(), fDraftBusiness, FIXED_NOW)).status).toBe(200);
    expect(fDraftBusiness).toHaveBeenCalledTimes(2);

    // Account with no linked business profile is rejected before OpenAI
    const fNoProvider = mockFetch(null);
    const noProvRes = await handleFlyerAnalysis(request(), config(), fNoProvider, FIXED_NOW);
    expect(noProvRes.status).toBe(403);
    expect((await noProvRes.json()).error).toBe('business_profile_required');
    expect(fNoProvider).toHaveBeenCalledTimes(1);

    // Inactive user account is rejected before OpenAI
    const fInactiveUser = mockFetch(provider, sample, { userStatus: 'suspended' });
    const inactiveUserRes = await handleFlyerAnalysis(request(), config(), fInactiveUser, FIXED_NOW);
    expect(inactiveUserRes.status).toBe(403);
    expect((await inactiveUserRes.json()).error).toBe('account_inactive');
    expect(fInactiveUser).toHaveBeenCalledTimes(1);

    // Suspended / archived / deleted / inactive provider is rejected before OpenAI
    const fSuspended = mockFetch(provider, sample, { providerStatus: 'suspended' });
    const suspRes = await handleFlyerAnalysis(request(), config(), fSuspended, FIXED_NOW);
    expect(suspRes.status).toBe(403);
    expect((await suspRes.json()).error).toBe('provider_inactive');
    expect(fSuspended).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid signatures, unsupported MIME and oversized bytes', async () => {
    const f = mockFetch();
    expect((await handleFlyerAnalysis(request(new Uint8Array([1, 2, 3])), config(), f, FIXED_NOW)).status).toBe(415);
    expect((await handleFlyerAnalysis(request(jpg, { 'Content-Type': 'image/svg+xml' }), config(), f, FIXED_NOW)).status).toBe(415);
    expect((await handleFlyerAnalysis(request(jpg, { 'Content-Length': String(9 * 1024 * 1024) }), config(), f, FIXED_NOW)).status).toBe(413);
    expect(f.mock.calls.every(([url]) => String(url).includes('/users/me'))).toBe(true);
  });

  it('honors rate limit before paid processing', async () => {
    const f = mockFetch();
    const env = config();
    env.QUICK_POST_RATE_LIMIT = { limit: async () => ({ success: false }) };
    expect((await handleFlyerAnalysis(request(), env, f, FIXED_NOW)).status).toBe(429);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('returns only normalized fields + deterministic dateResolution + telemetry meta and never writes to Directus', async () => {
    const f = mockFetch(provider, {
      ...sample,
      status: 'published',
      provider: 'evil',
      priceType: 'paid',
      uncertainFields: ['endTime', 'not_a_real_field'],
      notes: 'End time not listed on flyer.',
    });
    const res = await handleFlyerAnalysis(
      request(jpg, { 'Content-Type': 'image/jpeg; charset=binary' }),
      config(),
      f,
      FIXED_NOW,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.details.name).toBe('Friday music');
    expect(body.details.startDate).toBe('2027-01-08');
    expect(body.details.dateResolution.status).toBe('exact');
    expect(body.details.dateResolution.needsConfirmation).toBe(false);
    expect(body.details.uncertainFields).toEqual(['endTime']);
    expect(body.details.status).toBeUndefined();
    expect(body.details.provider).toBeUndefined();
    expect(body.meta.model).toBe('gpt-4.1-mini-2025-04-14');
    expect(body.meta.referenceDate).toBe('2026-12-27');
    expect(body.meta.usage).toEqual({ inputTokens: 1200, outputTokens: 180, totalTokens: 1380 });
    expect(body.meta.estimatedCostUsd).toBe(estimateVisionCostUsd('gpt-4.1-mini-2025-04-14', 1200, 180));
    expect(body.meta.processingMs).toBeGreaterThanOrEqual(1);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('deterministically resolves relative Spanish acceptance example on server using DR local date', async () => {
    const f = mockFetch(provider, {
      ...sample,
      name: 'Atardecer Acústico',
      rawDateText: 'Hoy — Domingo 27 de diciembre — Desde las 18:00h',
      startDate: null,
      startTime: '18:00',
      endTime: null,
      uncertainFields: [],
    });
    const res = await handleFlyerAnalysis(request(), config(), f, FIXED_NOW);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.details.startDate).toBe('2026-12-27');
    expect(body.details.startTime).toBe('18:00');
    expect(body.details.dateResolution.status).toBe('inferred_relative');
    expect(body.details.dateResolution.needsConfirmation).toBe(true);
    expect(body.details.uncertainFields).toContain('startDate');
  });

  it('flags expired dates and handles overnight & recurring schedules deterministically', async () => {
    const fExpired = mockFetch(provider, {
      ...sample,
      rawDateText: 'Domingo 20 de diciembre',
      startDate: null,
    });
    const resExp = await handleFlyerAnalysis(request(), config(), fExpired, FIXED_NOW);
    const expBody = await resExp.json();
    expect(expBody.details.startDate).toBe('2026-12-20');
    expect(expBody.details.dateResolution.status).toBe('expired');
    expect(expBody.details.uncertainFields).toContain('startDate');

    const fOvernight = mockFetch(provider, {
      ...sample,
      rawDateText: '31 de diciembre de 2026',
      startDate: '2026-12-31',
      startTime: '22:00',
      endTime: '02:00',
    });
    const resOver = await handleFlyerAnalysis(request(), config(), fOvernight, FIXED_NOW);
    const overBody = await resOver.json();
    expect(overBody.details.startDate).toBe('2026-12-31');
    expect(overBody.details.endDate).toBe('2027-01-01');
    expect(overBody.details.isOvernight).toBe(true);

    const fRecurring = mockFetch(provider, {
      ...sample,
      rawDateText: 'Todos los viernes y sábados',
      startDate: null,
      scheduleType: 'recurring',
      recurringDays: ['fri', 'sat'],
    });
    const resRec = await handleFlyerAnalysis(request(), config(), fRecurring, FIXED_NOW);
    const recBody = await resRec.json();
    expect(recBody.details.scheduleType).toBe('recurring');
    expect(recBody.details.startDate).toBeNull();
    expect(recBody.details.recurringDays).toEqual(['fri', 'sat']);
    expect(recBody.details.dateResolution.status).toBe('recurring');
    expect(recBody.details.uncertainFields).toContain('recurringDays');
  });

  it('requires missing and ambiguous dates/prices to be corrected', () => {
    const d = normalizeFlyerDetails({
      ...sample,
      startDate: '2027-02-30',
      startTime: '25:00',
      currency: 'EUR',
      price: -1,
      priceUnit: 'unknown',
    });
    expect(missingFlyerFields(d, '2026-12-27')).toEqual(['startDate', 'startTime', 'price', 'currency', 'priceUnit']);
    expect(
      missingFlyerFields(normalizeFlyerDetails({ ...sample, startDate: '2025-01-01', priceType: null }), '2026-12-27'),
    ).toEqual(['startDate', 'priceType']);
    expect(missingFlyerFields(normalizeFlyerDetails(sample), '2026-12-27')).toEqual([]);
    expect(flyerMimeMatches(jpg, 'image/png')).toBe(false);
  });
});
