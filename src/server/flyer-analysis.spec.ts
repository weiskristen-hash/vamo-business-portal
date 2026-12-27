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
const sample = {
  isEvent: true,
  name: 'Friday music',
  description: 'A live music evening.',
  category: 'live' as const,
  startDate: '2027-01-08',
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
    QUICK_POST_PILOT_PROVIDER_IDS: provider,
    QUICK_POST_RATE_LIMIT: { limit: vi.fn(async () => ({ success: true })) },
  };
}

function mockFetch(
  id = provider,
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
          provider_link: { id, status: opts?.providerStatus ?? 'published' },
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

describe('Quick Post extraction safety', () => {
  it('does not execute in production or on other origins', async () => {
    const f = mockFetch();
    expect((await handleFlyerAnalysis(request(), { ...config(), ENVIRONMENT: 'production' }, f)).status).toBe(404);
    expect((await handleFlyerAnalysis(request(jpg, {}, 'https://business.vamo-app.com'), config(), f)).status).toBe(404);
    expect(f).not.toHaveBeenCalled();
  });

  it('fails closed for wrong origin, missing authorization and missing configuration', async () => {
    const f = mockFetch();
    expect((await handleFlyerAnalysis(request(jpg, { Origin: 'https://invalid.example' }), config(), f)).status).toBe(403);
    expect((await handleFlyerAnalysis(request(jpg, { Authorization: '' }), config(), f)).status).toBe(401);
    expect((await handleFlyerAnalysis(request(), { ...config(), QUICK_POST_OPENAI_KEY: undefined }, f)).status).toBe(503);
    expect(f).not.toHaveBeenCalled();
  });

  it('checks pilot provider membership and active provider status before paid processing', async () => {
    const f = mockFetch('different-provider');
    expect((await handleFlyerAnalysis(request(), config(), f)).status).toBe(403);
    expect(f).toHaveBeenCalledTimes(1);

    const fSuspended = mockFetch(provider, sample, { providerStatus: 'suspended' });
    expect((await handleFlyerAnalysis(request(), config(), fSuspended)).status).toBe(403);
    expect(fSuspended).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid signatures, unsupported MIME and oversized bytes', async () => {
    const f = mockFetch();
    expect((await handleFlyerAnalysis(request(new Uint8Array([1, 2, 3])), config(), f)).status).toBe(415);
    expect((await handleFlyerAnalysis(request(jpg, { 'Content-Type': 'image/svg+xml' }), config(), f)).status).toBe(415);
    expect((await handleFlyerAnalysis(request(jpg, { 'Content-Length': String(9 * 1024 * 1024) }), config(), f)).status).toBe(413);
    expect(f.mock.calls.every(([url]) => String(url).includes('/users/me'))).toBe(true);
  });

  it('honors rate limit before paid processing', async () => {
    const f = mockFetch();
    const env = config();
    env.QUICK_POST_RATE_LIMIT = { limit: async () => ({ success: false }) };
    expect((await handleFlyerAnalysis(request(), env, f)).status).toBe(429);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('returns only normalized fields + telemetry meta and never writes to Directus', async () => {
    const f = mockFetch(provider, {
      ...sample,
      status: 'published',
      provider: 'evil',
      priceType: 'paid',
      uncertainFields: ['endTime', 'not_a_real_field'],
      notes: 'End time not listed on flyer.',
    });
    const res = await handleFlyerAnalysis(request(jpg, { 'Content-Type': 'image/jpeg; charset=binary' }), config(), f);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.details).toEqual({
      ...sample,
      uncertainFields: ['endTime'],
      notes: 'End time not listed on flyer.',
    });
    expect(body.meta.model).toBe('gpt-4.1-mini-2025-04-14');
    expect(body.meta.usage).toEqual({ inputTokens: 1200, outputTokens: 180, totalTokens: 1380 });
    expect(body.meta.estimatedCostUsd).toBe(estimateVisionCostUsd('gpt-4.1-mini-2025-04-14', 1200, 180));
    expect(body.meta.processingMs).toBeGreaterThanOrEqual(1);
    expect(f).toHaveBeenCalledTimes(2);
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
