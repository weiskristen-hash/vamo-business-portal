import type { ParamMap } from '@angular/router';
import type { StripePlan } from '../services/stripe.service';

export type BusinessSubscriptionPlanKey = 'starter' | 'basic' | 'advanced';

export const PENDING_BUSINESS_PLAN_KEY = 'vamo_pending_business_plan';
export const BUSINESS_ACQUISITION_CTX_KEY = 'vamo_business_acquisition_ctx';
export const BUSINESS_ACQUISITION_MILESTONE_PREFIX = 'vamo_biz_milestone_v1:';
export const CONVERSION_BEACON_URL = 'https://vamo-app.com/r/conversion/event';

const VALID_PLANS = new Set<BusinessSubscriptionPlanKey>(['starter', 'basic', 'advanced']);

const ACQUISITION_PARAM_KEYS = [
  'acq_entry',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'utm_id',
  'vamo_click_id',
  'vamo_link',
  'vamo_qr',
  'crm_lead_id',
  'crm_campaign_id',
  'crm_channel',
  'market',
  'lang',
] as const;

export type BusinessAcquisitionContext = Partial<Record<(typeof ACQUISITION_PARAM_KEYS)[number] | 'plan', string>>;

function sanitizeParamValue(raw: unknown, maxLen = 120): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, maxLen).trim() || null;
}

export function normalizePlanSelection(raw: unknown): BusinessSubscriptionPlanKey | null {
  const cleaned = sanitizeParamValue(raw, 24)?.toLowerCase();
  if (!cleaned) return null;
  if (VALID_PLANS.has(cleaned as BusinessSubscriptionPlanKey)) {
    return cleaned as BusinessSubscriptionPlanKey;
  }
  return null;
}

export function extractQueryParamsFromUrl(url: string | null | undefined): URLSearchParams | null {
  if (!url || typeof url !== 'string') return null;
  const qIndex = url.indexOf('?');
  if (qIndex === -1) return null;
  const queryPart = url.slice(qIndex + 1).split('#')[0];
  try {
    return new URLSearchParams(queryPart);
  } catch {
    return null;
  }
}

export function getSavedAcquisitionContext(): BusinessAcquisitionContext {
  if (typeof window === 'undefined' || !window.sessionStorage) return {};
  try {
    const raw = window.sessionStorage.getItem(BUSINESS_ACQUISITION_CTX_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as BusinessAcquisitionContext) : {};
  } catch {
    return {};
  }
}

export function captureBusinessAcquisition(
  paramMap?: Pick<ParamMap, 'get'> | null,
  url?: string | null,
  rawQueryParams?: Record<string, unknown> | null,
): { plan: BusinessSubscriptionPlanKey | null; context: BusinessAcquisitionContext } {
  const urlParams = extractQueryParamsFromUrl(url);
  const readKey = (key: string): unknown =>
    paramMap?.get(key) ?? rawQueryParams?.[key] ?? urlParams?.get(key) ?? null;

  const existing = getSavedAcquisitionContext();
  let mutated = false;

  const incomingPlan = normalizePlanSelection(readKey('plan'));
  if (incomingPlan) {
    existing.plan = incomingPlan;
    mutated = true;
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        window.sessionStorage.setItem(PENDING_BUSINESS_PLAN_KEY, incomingPlan);
      } catch {
        // Ignore storage restrictions
      }
    }
  }

  for (const key of ACQUISITION_PARAM_KEYS) {
    const val = sanitizeParamValue(readKey(key));
    if (val) {
      existing[key] = val;
      mutated = true;
    }
  }

  if (mutated && typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(BUSINESS_ACQUISITION_CTX_KEY, JSON.stringify(existing));
    } catch {
      // Ignore storage restrictions
    }
  }

  return { plan: incomingPlan, context: existing };
}

export function getSavedPlanSelection(): BusinessSubscriptionPlanKey | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    return normalizePlanSelection(window.sessionStorage.getItem(PENDING_BUSINESS_PLAN_KEY));
  } catch {
    return null;
  }
}

export function clearSavedPlanSelection(): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.removeItem(PENDING_BUSINESS_PLAN_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

export function matchStripePlanByKey(
  plans: readonly StripePlan[] | null | undefined,
  planKey: BusinessSubscriptionPlanKey | null | undefined,
): StripePlan | null {
  if (!planKey || !Array.isArray(plans) || plans.length === 0) return null;
  const byTier = plans.find((p) => String(p.tier || '').toLowerCase() === planKey);
  if (byTier) return byTier;
  return plans.find((p) => String(p.name || '').toLowerCase().includes(planKey)) ?? null;
}

export function hasTrackableAcquisitionContext(ctx: BusinessAcquisitionContext): boolean {
  return Boolean(
    ctx.acq_entry ||
      ctx.utm_source ||
      ctx.utm_campaign ||
      ctx.vamo_click_id ||
      ctx.vamo_link ||
      ctx.vamo_qr ||
      ctx.crm_lead_id ||
      ctx.crm_campaign_id ||
      ctx.plan,
  );
}

export function emitBusinessAcquisitionMilestone(
  eventType:
    | 'business_registration_started'
    | 'business_registration_completed'
    | 'business_checkout_started',
  extra?: { selected_plan?: string | null; lang?: string | null; page_path?: string | null },
  options?: { beaconUrl?: string; forceAllowInTest?: boolean },
): boolean {
  if (typeof window === 'undefined') return false;

  // Avoid firing external network beacons during automated Vitest/JSDOM runs unless explicitly unit-tested
  const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
  if (!options?.forceAllowInTest && /jsdom|vitest|headless|playwright|bot|crawl/i.test(ua)) {
    return false;
  }

  try {
    if (typeof navigator !== 'undefined') {
      if ((navigator as any).globalPrivacyControl === true) return false;
      if (navigator.doNotTrack === '1' || navigator.doNotTrack === 'yes') return false;
    }
    if (window.localStorage?.getItem('vamo_analytics_opt_out') === '1') return false;
  } catch {
    // Continue safely
  }

  const ctx = getSavedAcquisitionContext();
  if (!hasTrackableAcquisitionContext(ctx)) return false;

  const dedupeToken = `${BUSINESS_ACQUISITION_MILESTONE_PREFIX}${eventType}:${extra?.selected_plan || ctx.plan || ''}`;
  try {
    if (window.sessionStorage?.getItem(dedupeToken) === '1') {
      return false;
    }
    window.sessionStorage?.setItem(dedupeToken, '1');
  } catch {
    // Ignore storage restrictions
  }

  const payload = JSON.stringify({
    event_type: eventType,
    entry_path: '/business/',
    page_path: extra?.page_path || (typeof location !== 'undefined' ? location.pathname : '/register'),
    lang: extra?.lang || ctx.lang || 'en',
    selected_plan: extra?.selected_plan || ctx.plan || '',
    target_id: extra?.selected_plan || ctx.plan || '',
    utm_source: ctx.utm_source || '',
    utm_medium: ctx.utm_medium || '',
    utm_campaign: ctx.utm_campaign || '',
    utm_content: ctx.utm_content || '',
    utm_term: ctx.utm_term || '',
    utm_id: ctx.utm_id || '',
    vamo_click_id: ctx.vamo_click_id || '',
    vamo_link: ctx.vamo_link || '',
    vamo_qr: ctx.vamo_qr || '',
    crm_lead_id: ctx.crm_lead_id || '',
    crm_campaign_id: ctx.crm_campaign_id || '',
    crm_channel: ctx.crm_channel || '',
    market: ctx.market || '',
  });

  const endpoint = options?.beaconUrl || CONVERSION_BEACON_URL;

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function' && typeof Blob === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon(endpoint, blob)) {
        return true;
      }
    }
  } catch {
    // Fallback to fetch
  }

  try {
    if (typeof fetch === 'function') {
      void fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
      return true;
    }
  } catch {
    // Ignore network failures
  }

  return false;
}
