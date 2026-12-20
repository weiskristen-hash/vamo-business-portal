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

    const failingFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'queued_for_retry' }), { status: 202 }));
    const res1 = await syncAmbassadorRegistrationReferral(
      {
        directus_provider_id: 'prov-101',
        business_name: 'Ocean Breeze Restaurant',
        business_email: 'owner@oceanbreeze.do',
        business_city: 'Las Terrenas',
      },
      { fetchFn: failingFetch as unknown as typeof fetch },
    );
    expect(res1.sent).toBe(false);
    expect(res1.queued).toBe(true);

    const okFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'processed' }), { status: 200 }));
    const flushed = await flushPendingAmbassadorReferrals({ fetchFn: okFetch as unknown as typeof fetch });
    expect(flushed).toBe(1);
    expect(okFetch).toHaveBeenCalledTimes(1);
  });

  it('signs server-to-server referral requests in Cloudflare Worker without exposing secrets', async () => {
    const upstreamSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'processed' }), { status: 200 }));
    const req = new Request('https://business.vamo-app.com/api/referral/registration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_id: 'portal_reg_prov-101_vf_1637af8a6ca0',
        directus_provider_id: 'prov-101',
        business_name: 'Ocean Breeze Restaurant',
        vamo_ref: 'vf_1637af8a6ca0',
        vamo_qr: 'vfb-6a01161562',
        ambassador_user_id: 'spoofed-client-id',
      }),
    });

    const resp = await handleReferralRegistrationProxy(
      req,
      { VAMO_CRM_URL: 'https://crm.vamo-app.com', VAMO_CRM_SYNC_SECRET: 'test-sync-secret' },
      upstreamSpy as unknown as typeof fetch,
    );
    expect(resp.status).toBe(200);
    expect(upstreamSpy).toHaveBeenCalledTimes(1);
    const [targetUrl, init] = upstreamSpy.mock.calls[0];
    expect(targetUrl).toBe('https://crm.vamo-app.com/api/internal/portal/business-registration');
    const hdrs = init.headers as Record<string, string>;
    expect(hdrs['X-VAMO-Timestamp']).toBeTruthy();
    expect(hdrs['X-VAMO-Nonce']).toBeTruthy();
    expect(hdrs['X-VAMO-Signature']).toMatch(/^[a-f0-9]{64}$/);
    expect(String(init.body)).not.toContain('spoofed-client-id');

    const badReq = new Request('https://business.vamo-app.com/api/referral/registration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vamo_ref: 'bad token with spaces!!' }),
    });
    const badResp = await handleReferralRegistrationProxy(badReq, { VAMO_CRM_SYNC_SECRET: 'test' });
    expect(badResp.status).toBe(400);
  });
});
