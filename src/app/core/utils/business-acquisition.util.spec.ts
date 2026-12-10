import {
  BUSINESS_ACQUISITION_CTX_KEY,
  PENDING_BUSINESS_PLAN_KEY,
  captureBusinessAcquisition,
  clearSavedPlanSelection,
  emitBusinessAcquisitionMilestone,
  getSavedAcquisitionContext,
  getSavedPlanSelection,
  matchStripePlanByKey,
  normalizePlanSelection,
} from './business-acquisition.util';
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
});
