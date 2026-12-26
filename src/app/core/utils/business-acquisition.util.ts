import type { ParamMap } from '@angular/router';
import type { StripePlan } from '../services/stripe.service';

export type BusinessSubscriptionPlanKey = 'starter' | 'basic' | 'advanced';

export const PENDING_BUSINESS_PLAN_KEY = 'vamo_pending_business_plan';
export const PENDING_FEATURED_PACKAGE_KEY = 'vamo_pending_featured_package';
export const BUSINESS_ACQUISITION_CTX_KEY = 'vamo_business_acquisition_ctx';
export const BUSINESS_REFERRAL_PERSIST_KEY = 'vamo_business_referral_ctx_v1';
export const PENDING_REFERRAL_SYNC_QUEUE_KEY = 'vamo_pending_referral_registrations_v1';
export const BUSINESS_ACQUISITION_MILESTONE_PREFIX = 'vamo_biz_milestone_v1:';
export const CONVERSION_BEACON_URL = 'https://vamo-app.com/r/conversion/event';
export const PORTAL_REFERRAL_SYNC_PATH = '/api/referral/registration';
const REFERRAL_TTL_MS = 14 * 24 * 60 * 60 * 1000;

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
  'vamo_ref',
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
  if (typeof window === 'undefined') return {};
  let merged: BusinessAcquisitionContext = {};
  try {
    const lsRaw = window.localStorage?.getItem(BUSINESS_REFERRAL_PERSIST_KEY);
    if (lsRaw) {
      const parsed = JSON.parse(lsRaw);
      if (parsed && typeof parsed === 'object' && (!parsed.expiresAt || Date.now() < parsed.expiresAt)) {
        merged = { ...(parsed.context || {}) };
      } else {
        window.localStorage?.removeItem(BUSINESS_REFERRAL_PERSIST_KEY);
      }
    }
  } catch {
    // Ignore storage restrictions
  }
  try {
    const raw = window.sessionStorage?.getItem(BUSINESS_ACQUISITION_CTX_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        merged = { ...merged, ...(parsed as BusinessAcquisitionContext) };
      }
    }
  } catch {
    // Ignore storage restrictions
  }
  return merged;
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
  const incomingPackage = sanitizeParamValue(readKey('package'), 24)?.toLowerCase() ?? null;
  if (incomingPlan) {
    existing.plan = incomingPlan;
    mutated = true;
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        window.sessionStorage.setItem(PENDING_BUSINESS_PLAN_KEY, incomingPlan);
        window.sessionStorage.removeItem(PENDING_FEATURED_PACKAGE_KEY);
      } catch {
        // Ignore storage restrictions
      }
    }
  } else if (incomingPackage === 'featured') {
    delete existing.plan;
    mutated = true;
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        window.sessionStorage.removeItem(PENDING_BUSINESS_PLAN_KEY);
        window.sessionStorage.setItem(PENDING_FEATURED_PACKAGE_KEY, '1');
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

  if (mutated && typeof window !== 'undefined') {
    try {
      window.sessionStorage?.setItem(BUSINESS_ACQUISITION_CTX_KEY, JSON.stringify(existing));
    } catch {
      // Ignore storage restrictions
    }
    if (existing.vamo_ref || existing.vamo_qr) {
      try {
        window.localStorage?.setItem(
          BUSINESS_REFERRAL_PERSIST_KEY,
          JSON.stringify({ context: existing, expiresAt: Date.now() + REFERRAL_TTL_MS }),
        );
      } catch {
        // Ignore storage restrictions
      }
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

export function setSavedFeaturedPackageIntent(enabled: boolean): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    if (enabled) {
      window.sessionStorage.setItem(PENDING_FEATURED_PACKAGE_KEY, '1');
      window.sessionStorage.removeItem(PENDING_BUSINESS_PLAN_KEY);
    } else {
      window.sessionStorage.removeItem(PENDING_FEATURED_PACKAGE_KEY);
    }
  } catch {
    // Ignore storage restrictions
  }
}

export function getSavedFeaturedPackageIntent(): boolean {
  if (typeof window === 'undefined' || !window.sessionStorage) return false;
  try {
    return window.sessionStorage.getItem(PENDING_FEATURED_PACKAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function clearSavedFeaturedPackageIntent(): void {
  setSavedFeaturedPackageIntent(false);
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

export type BusinessAcquisitionMilestoneType =
  | 'business_landing_view'
  | 'business_plan_section_view'
  | 'business_registration_started'
  | 'business_registration_completed'
  | 'business_checkout_started';

export type BusinessConversionInteractionType =
  | 'business_primary_cta_click'
  | 'business_plan_link_click'
  | 'business_plan_selected'
  | 'business_login_click'
  | 'business_more_options_expand'
  | 'business_one_time_event_click'
  | 'business_boost_login_click'
  | 'promo_reveal';

export type BusinessConversionEventType =
  | BusinessAcquisitionMilestoneType
  | BusinessConversionInteractionType;

const DEDUPED_MILESTONE_EVENTS = new Set<BusinessConversionEventType>([
  'business_landing_view',
  'business_plan_section_view',
  'business_registration_started',
  'business_registration_completed',
  'business_checkout_started',
]);

export function ensurePortalLandingAcquisitionContext(
  defaultEntry = 'portal_mobile_landing',
  lang?: string | null,
): BusinessAcquisitionContext {
  const existing = getSavedAcquisitionContext();
  let mutated = false;
  if (!existing.acq_entry) {
    existing.acq_entry = defaultEntry;
    mutated = true;
  }
  const cleanLang = sanitizeParamValue(lang, 8);
  if (cleanLang && !existing.lang) {
    existing.lang = cleanLang;
    mutated = true;
  }
  if (mutated && typeof window !== 'undefined') {
    try {
      window.sessionStorage?.setItem(BUSINESS_ACQUISITION_CTX_KEY, JSON.stringify(existing));
    } catch {
      // Ignore storage restrictions
    }
  }
  return existing;
}

export function setSavedPlanSelection(planKey: BusinessSubscriptionPlanKey | null): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    if (!planKey) {
      window.sessionStorage.removeItem(PENDING_BUSINESS_PLAN_KEY);
      return;
    }
    const normalized = normalizePlanSelection(planKey);
    if (!normalized) return;
    window.sessionStorage.setItem(PENDING_BUSINESS_PLAN_KEY, normalized);
    window.sessionStorage.removeItem(PENDING_FEATURED_PACKAGE_KEY);
    const existing = getSavedAcquisitionContext();
    existing.plan = normalized;
    window.sessionStorage.setItem(BUSINESS_ACQUISITION_CTX_KEY, JSON.stringify(existing));
  } catch {
    // Ignore storage restrictions
  }
}

export function hasTrackableAcquisitionContext(ctx: BusinessAcquisitionContext): boolean {
  return Boolean(
    ctx.acq_entry ||
      ctx.utm_source ||
      ctx.utm_campaign ||
      ctx.vamo_click_id ||
      ctx.vamo_link ||
      ctx.vamo_qr ||
      ctx.vamo_ref ||
      ctx.crm_lead_id ||
      ctx.crm_campaign_id ||
      ctx.plan,
  );
}

export interface BusinessConversionEventMeta {
  selected_plan?: string | null;
  target_id?: string | null;
  promo_code?: string | null;
  lang?: string | null;
  page_path?: string | null;
  device_type?: 'mobile' | 'tablet' | 'desktop' | null;
  allowWithoutPriorContext?: boolean;
}

export function emitBusinessConversionEvent(
  eventType: BusinessConversionEventType,
  extra?: BusinessConversionEventMeta,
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

  let ctx = getSavedAcquisitionContext();
  if (!hasTrackableAcquisitionContext(ctx)) {
    if (!extra?.allowWithoutPriorContext) {
      return false;
    }
    ctx = ensurePortalLandingAcquisitionContext('portal_mobile_landing', extra?.lang);
  }

  if (DEDUPED_MILESTONE_EVENTS.has(eventType)) {
    const dedupeSuffix =
      eventType === 'business_landing_view' || eventType === 'business_plan_section_view'
        ? ''
        : `:${extra?.selected_plan || ctx.plan || ''}`;
    const dedupeToken = `${BUSINESS_ACQUISITION_MILESTONE_PREFIX}${eventType}${dedupeSuffix}`;
    try {
      if (window.sessionStorage?.getItem(dedupeToken) === '1') {
        return false;
      }
      window.sessionStorage?.setItem(dedupeToken, '1');
    } catch {
      // Ignore storage restrictions
    }
  }

  const detectedDevice =
    extra?.device_type ||
    (typeof window.innerWidth === 'number'
      ? window.innerWidth <= 600
        ? 'mobile'
        : window.innerWidth <= 960
          ? 'tablet'
          : 'desktop'
      : 'desktop');

  const entryPath = ctx.acq_entry === 'portal_mobile_landing' ? '/' : '/business/';

  const payload = JSON.stringify({
    event_type: eventType,
    entry_path: entryPath,
    page_path: extra?.page_path || (typeof location !== 'undefined' ? location.pathname : '/register'),
    lang: extra?.lang || ctx.lang || 'en',
    device_type: detectedDevice,
    selected_plan: extra?.selected_plan || ctx.plan || '',
    target_id: extra?.target_id || extra?.selected_plan || ctx.plan || '',
    promo_code: extra?.promo_code || '',
    utm_source: ctx.utm_source || '',
    utm_medium: ctx.utm_medium || '',
    utm_campaign: ctx.utm_campaign || '',
    utm_content: ctx.utm_content || '',
    utm_term: ctx.utm_term || '',
    utm_id: ctx.utm_id || '',
    vamo_click_id: ctx.vamo_click_id || '',
    vamo_link: ctx.vamo_link || '',
    vamo_qr: ctx.vamo_qr || '',
    vamo_ref: ctx.vamo_ref || '',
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

export function emitBusinessAcquisitionMilestone(
  eventType:
    | 'business_registration_started'
    | 'business_registration_completed'
    | 'business_checkout_started',
  extra?: { selected_plan?: string | null; lang?: string | null; page_path?: string | null },
  options?: { beaconUrl?: string; forceAllowInTest?: boolean },
): boolean {
  return emitBusinessConversionEvent(eventType, extra, options);
}

export interface AmbassadorRegistrationSyncInput {
  directus_provider_id: string;
  business_name: string;
  access_token?: string | null;
  business_email?: string | null;
  business_phone?: string | null;
  business_whatsapp?: string | null;
  business_city?: string | null;
  business_type?: string | null;
}

function readPendingReferralQueue(): Record<string, unknown>[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(PENDING_REFERRAL_SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePendingReferralQueue(items: Record<string, unknown>[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!items.length) {
      window.localStorage.removeItem(PENDING_REFERRAL_SYNC_QUEUE_KEY);
    } else {
      window.localStorage.setItem(PENDING_REFERRAL_SYNC_QUEUE_KEY, JSON.stringify(items.slice(-10)));
    }
  } catch {
    // Ignore storage restrictions
  }
}

export async function syncAmbassadorRegistrationReferral(
  input: AmbassadorRegistrationSyncInput,
  options?: { endpoint?: string; fetchFn?: typeof fetch },
): Promise<{ sent: boolean; queued: boolean; event_id?: string }> {
  const ctx = getSavedAcquisitionContext();
  const vamoRef = sanitizeParamValue(ctx.vamo_ref, 80);
  const vamoQr = sanitizeParamValue(ctx.vamo_qr, 64);
  if (!vamoRef && !vamoQr) {
    return { sent: false, queued: false };
  }

  const providerId = sanitizeParamValue(String(input.directus_provider_id || ''), 64) || '';
  const eventId = `portal_reg_${providerId || Date.now()}_${vamoRef || vamoQr}`;
  const payload: Record<string, unknown> = {
    event_id: eventId,
    directus_provider_id: providerId,
    business_name: sanitizeParamValue(input.business_name, 255) || '',
    vamo_ref: vamoRef,
    vamo_qr: vamoQr,
    business_email: sanitizeParamValue(input.business_email, 255) || '',
    business_phone: sanitizeParamValue(input.business_phone, 64) || '',
    business_whatsapp: sanitizeParamValue(input.business_whatsapp, 64) || '',
    business_city: sanitizeParamValue(input.business_city, 120) || '',
    business_type: sanitizeParamValue(input.business_type, 80) || '',
    utm_source: ctx.utm_source || '',
    utm_medium: ctx.utm_medium || '',
    utm_campaign: ctx.utm_campaign || '',
  };

  const doFetch = options?.fetchFn || (typeof fetch === 'function' ? fetch : null);
  const endpoint = options?.endpoint || PORTAL_REFERRAL_SYNC_PATH;
  if (!doFetch) {
    const q = readPendingReferralQueue();
    if (!q.some((x) => x['event_id'] === eventId)) {
      q.push(payload);
      writePendingReferralQueue(q);
    }
    return { sent: false, queued: true, event_id: eventId };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = typeof input.access_token === 'string' ? input.access_token.trim() : '';
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const resp = await doFetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      keepalive: true,
    });
    if (resp.ok && resp.status !== 202) {
      const body = await resp.json().catch(() => ({} as Record<string, unknown>));
      if (body && (body['synced'] === true || body['durable_queued'] === true)) {
        return { sent: true, queued: false, event_id: eventId };
      }
    }
  } catch {
    // Non-blocking: queue for retry so business registration never fails
  }

  const q = readPendingReferralQueue();
  if (!q.some((x) => x['event_id'] === eventId)) {
    q.push(payload);
    writePendingReferralQueue(q);
  }
  return { sent: false, queued: true, event_id: eventId };
}

export async function flushPendingAmbassadorReferrals(
  options?: { endpoint?: string; fetchFn?: typeof fetch; accessToken?: string | null },
): Promise<number> {
  const queue = readPendingReferralQueue();
  if (!queue.length) return 0;
  const doFetch = options?.fetchFn || (typeof fetch === 'function' ? fetch : null);
  if (!doFetch) return 0;
  const endpoint = options?.endpoint || PORTAL_REFERRAL_SYNC_PATH;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options?.accessToken) {
    headers['Authorization'] = `Bearer ${options.accessToken.trim()}`;
  }
  const remaining: Record<string, unknown>[] = [];
  let flushed = 0;
  for (const item of queue) {
    try {
      const resp = await doFetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(item),
      });
      if (resp.ok && resp.status !== 202) {
        const body = await resp.json().catch(() => ({} as Record<string, unknown>));
        if (body && (body['synced'] === true || body['durable_queued'] === true)) {
          flushed += 1;
          continue;
        }
      }
      remaining.push(item);
    } catch {
      remaining.push(item);
    }
  }
  writePendingReferralQueue(remaining);
  return flushed;
}
