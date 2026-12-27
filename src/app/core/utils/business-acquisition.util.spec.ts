import {
  BUSINESS_ACQUISITION_CTX_KEY,
  PENDING_BUSINESS_PLAN_KEY,
  captureBusinessAcquisition,
  clearSavedPlanSelection,
  emitBusinessAcquisitionMilestone,
  flushPendingAmbassadorReferrals,
  getSavedAcquisitionContext,
  getSavedPlanSelection,
  matchStripePlanByKey,
  normalizePlanSelection,
  syncAmbassadorRegistrationReferral,
} from './business-acquisition.util';
import { handleReferralRegistrationProxy } from '../../../server/worker';
import type { StripePlan } from '../services/stripe.service';

describe('business-acquisition.util', () => {
  const samplePlans: StripePlan[] = [
    {
      id: 'price_starter',
      name: 'Starter',
      description: '1 active listing',
      amount: 2900,
      currency: 'usd',
      interval: 'month',
      tier: 'starter',
      maxPosts: 1,
      features: [],
    },
    {
      id: 'price_basic',
      name: 'Basic',
      description: '4 active listings',
      amount: 5900,
      currency: 'usd',
      interval: 'month',
      tier: 'basic',
      maxPosts: 4,
      features: [],
    },
    {
      id: 'price_advanced',
      name: 'Advanced',
      description: '8 active listings',
      amount: 9900,
      currency: 'usd',
      interval: 'month',
      tier: 'advanced',
      maxPosts: 8,
      features: [],
    },
  ];

  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it('normalizes valid subscription plan keys and rejects unsupported values', () => {
    expect(normalizePlanSelection('starter')).toBe('starter');
    expect(normalizePlanSelection('BASIC')).toBe('basic');
    expect(normalizePlanSelection(' advanced ')).toBe('advanced');
    expect(normalizePlanSelection('enterprise')).toBeNull();
    expect(normalizePlanSelection('')).toBeNull();
    expect(normalizePlanSelection(null)).toBeNull();
  });

  it('captures plan, language, UTM, QR click ID, and CRM outreach params from URL into sessionStorage', () => {
    const result = captureBusinessAcquisition(
      null,
      '/register?lang=es&plan=basic&acq_entry=business_landing&utm_source=crm_whatsapp&utm_medium=messaging&utm_campaign=lt_sales&vamo_click_id=clk_77&crm_lead_id=lead_42',
    );

    expect(result.plan).toBe('basic');
    expect(getSavedPlanSelection()).toBe('basic');
    const saved = getSavedAcquisitionContext();
    expect(saved.lang).toBe('es');
    expect(saved.utm_source).toBe('crm_whatsapp');
    expect(saved.utm_campaign).toBe('lt_sales');
    expect(saved.vamo_click_id).toBe('clk_77');
    expect(saved.crm_lead_id).toBe('lead_42');

    clearSavedPlanSelection();
    expect(getSavedPlanSelection()).toBeNull();
    expect(window.sessionStorage.getItem(PENDING_BUSINESS_PLAN_KEY)).toBeNull();
    expect(window.sessionStorage.getItem(BUSINESS_ACQUISITION_CTX_KEY)).toBeTruthy();
  });

  it('matches StripePlan records accurately by canonical tier', () => {
    expect(matchStripePlanByKey(samplePlans, 'starter')?.id).toBe('price_starter');
    expect(matchStripePlanByKey(samplePlans, 'basic')?.id).toBe('price_basic');
    expect(matchStripePlanByKey(samplePlans, 'advanced')?.id).toBe('price_advanced');
    expect(matchStripePlanByKey([], 'basic')).toBeNull();
  });

  it('deduplicates first-party milestone beacons per session and honors opt-out', () => {
    captureBusinessAcquisition(
      null,
      '/register?plan=basic&acq_entry=business_landing&utm_source=crm_email&utm_campaign=q4_partners',
    );

    const sendBeaconSpy = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'sendBeacon', {
      value: sendBeaconSpy,
      configurable: true,
    });

    const first = emitBusinessAcquisitionMilestone(
      'business_registration_started',
      { lang: 'fr' },
      { forceAllowInTest: true },
    );
    const duplicate = emitBusinessAcquisitionMilestone(
      'business_registration_started',
      { lang: 'fr' },
      { forceAllowInTest: true },
    );

    expect(first).toBe(true);
    expect(duplicate).toBe(false);
    expect(sendBeaconSpy).toHaveBeenCalledTimes(1);

    window.localStorage.setItem('vamo_analytics_opt_out', '1');
    const optedOut = emitBusinessAcquisitionMilestone(
      'business_checkout_started',
      { selected_plan: 'basic' },
      { forceAllowInTest: true },
    );
    expect(optedOut).toBe(false);
    expect(sendBeaconSpy).toHaveBeenCalledTimes(1);
  });

  it('persists vamo_ref and vamo_qr across session clears and queues retries on CRM outage', async () => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    captureBusinessAcquisition(
      null,
      '/register?vamo_ref=vf_1637af8a6ca0&vamo_qr=vfb-6a01161562&utm_source=vamo_field',
    );
    window.sessionStorage.clear();
    const persisted = getSavedAcquisitionContext();
    expect(persisted.vamo_ref).toBe('vf_1637af8a6ca0');
    expect(persisted.vamo_qr).toBe('vfb-6a01161562');

    const failingFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'delivery_failed', synced: false, durable_queued: false }), { status: 503 }));
    const res1 = await syncAmbassadorRegistrationReferral(
      {
        directus_provider_id: 'prov-101',
        business_name: 'Ocean Breeze Restaurant',
        access_token: 'directus-jwt-123',
        business_email: 'owner@oceanbreeze.do',
        business_city: 'Las Terrenas',
      },
      { fetchFn: failingFetch as unknown as typeof fetch },
    );
    expect(res1.sent).toBe(false);
    expect(res1.queued).toBe(true);

    // HTTP 202 without synced/durable_queued must NOT mark referral as completed
    const ambiguous202 = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'queued_for_retry', synced: false, durable_queued: false }), { status: 202 }));
    const flushed202 = await flushPendingAmbassadorReferrals({ fetchFn: ambiguous202 as unknown as typeof fetch, accessToken: 'directus-jwt-123' });
    expect(flushed202).toBe(0);

    const okFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'processed', synced: true, durable_queued: false }), { status: 200 }));
    const flushed = await flushPendingAmbassadorReferrals({ fetchFn: okFetch as unknown as typeof fetch, accessToken: 'directus-jwt-123' });
    expect(flushed).toBe(1);
    expect(okFetch).toHaveBeenCalledTimes(1);
  });

  it('requires Directus auth, verifies provider ownership, blocks spoofing, and falls back to durable server-side outbox on CRM outage', async () => {
    // 1. Unauthenticated request rejected with 401
    const unauthReq = new Request('https://business.vamo-app.com/api/referral/registration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ directus_provider_id: 'prov-101', vamo_ref: 'vf_1637af8a6ca0' }),
    });
    const unauthResp = await handleReferralRegistrationProxy(unauthReq, { VAMO_CRM_SYNC_SECRET: 'test-sync-secret' });
    expect(unauthResp.status).toBe(401);

    // 2. Authenticated user who does NOT own the specified provider is rejected with 403
    const mismatchFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { id: 'usr-1', email: 'real@biz.do', provider_link: { id: 'prov-OTHER', name: 'Other Biz' } } }), { status: 200 }),
    );
    const mismatchReq = new Request('https://business.vamo-app.com/api/referral/registration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-jwt' },
      body: JSON.stringify({ directus_provider_id: 'prov-101', vamo_ref: 'vf_1637af8a6ca0' }),
    });
    const mismatchResp = await handleReferralRegistrationProxy(
      mismatchReq,
      { DIRECTUS_URL: 'https://api.vamo-app.com', VAMO_CRM_SYNC_SECRET: 'test-sync-secret' },
      mismatchFetch as unknown as typeof fetch,
    );
    expect(mismatchResp.status).toBe(403);

    // 3. Verified Directus owner -> uses authoritative Directus fields & signs HMAC to CRM; on CRM 503 falls back to Command Center durable outbox
    const fetchWithFallback = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url.startsWith('https://api.vamo-app.com/users/me')) {
        return new Response(
          JSON.stringify({
            data: {
              id: 'usr-1',
              email: 'owner@oceanbreeze.do',
              provider_link: {
                id: 'prov-101',
                name: 'Ocean Breeze Authoritative',
                email: 'owner@oceanbreeze.do',
                phone: '+18095551234',
                wa_number: '+18095551234',
                city: 'Las Terrenas',
                business_type: 'restaurant',
              },
            },
          }),
          { status: 200 },
        );
      }
      if (url === 'https://crm.vamo-app.com/api/internal/portal/business-registration') {
        return new Response('CRM temporarily down', { status: 503 });
      }
      if (url === 'https://command.vamo-app.com/api/internal/portal/referral-outbox') {
        return new Response(JSON.stringify({ status: 'queued', event_id: 'portal_reg_prov-101_vf_1637af8a6ca0' }), { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    });

    const verifiedReq = new Request('https://business.vamo-app.com/api/referral/registration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-jwt' },
      body: JSON.stringify({
        directus_provider_id: 'prov-101',
        business_name: 'SPOOFED NAME FROM BROWSER',
        vamo_ref: 'vf_1637af8a6ca0',
        vamo_qr: 'vfb-6a01161562',
        ambassador_user_id: 'spoofed-client-id',
      }),
    });

    const resp = await handleReferralRegistrationProxy(
      verifiedReq,
      {
        DIRECTUS_URL: 'https://api.vamo-app.com',
        VAMO_CRM_URL: 'https://crm.vamo-app.com',
        VAMO_COMMAND_CENTER_URL: 'https://command.vamo-app.com',
        VAMO_CRM_SYNC_SECRET: 'test-sync-secret',
      },
      fetchWithFallback as unknown as typeof fetch,
    );
    expect(resp.status).toBe(200);
    const body = await resp.json();
    expect(body.durable_queued).toBe(true);
    expect(body.synced).toBe(false);
    // Verify Directus-authoritative business name was sent (NOT spoofed browser name or ambassador ID)
    const crmCall = fetchWithFallback.mock.calls.find((c) => c[0] === 'https://crm.vamo-app.com/api/internal/portal/business-registration');
    expect(crmCall).toBeTruthy();
    const sentBody = String((crmCall![1] as RequestInit).body);
    expect(sentBody).toContain('Ocean Breeze Authoritative');
    expect(sentBody).not.toContain('SPOOFED NAME FROM BROWSER');
    expect(sentBody).not.toContain('spoofed-client-id');

    // Verify Command Center durable outbox received HMAC-signed fallback
    const outboxCall = fetchWithFallback.mock.calls.find((c) => c[0] === 'https://command.vamo-app.com/api/internal/portal/referral-outbox');
    expect(outboxCall).toBeTruthy();
    const outboxHdrs = (outboxCall![1] as RequestInit).headers as Record<string, string>;
    expect(outboxHdrs['X-VAMO-Signature']).toMatch(/^[a-f0-9]{64}$/);
  });
});
