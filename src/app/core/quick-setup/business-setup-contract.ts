import { OpeningHour } from '../models/provider.model';
import { FlyerAnalysisUsage } from '../quick-post/flyer-contract';

/** Canonical VAMO business types matching provider.model.ts / Directus schema. */
export const SETUP_BUSINESS_TYPES = [
  'restaurant_and_bar',
  'restaurant',
  'bar',
  'disco_club',
  'bakery',
  'wellness',
  'car_rental',
  'excursions',
  'sports',
  'shopping',
  'hair-dresser',
  'arts_and_culture',
  'services',
  'other',
] as const;

export type SetupBusinessType = (typeof SETUP_BUSINESS_TYPES)[number];

export const SETUP_DAYS_OF_WEEK = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

export type SetupDayOfWeek = (typeof SETUP_DAYS_OF_WEEK)[number];

export const SETUP_FIELD_KEYS = [
  'name',
  'description',
  'businessType',
  'address',
  'destination',
  'phone',
  'whatsapp',
  'email',
  'website',
  'instagram',
  'facebook',
  'openingHours',
] as const;

export type SetupFieldKey = (typeof SETUP_FIELD_KEYS)[number];

export type QuickSetupSourceKind =
  | 'instagram_screenshot'
  | 'google_business_screenshot'
  | 'promotional_image'
  | 'website';

/**
 * Untrusted AI output for VAMO Quick Setup business profile prefill.
 * Deliberately NEVER contains latitude/longitude coordinates, provider IDs,
 * subscription status, or write instructions.
 */
export interface BusinessSetupDetails {
  isBusinessInfo: boolean;
  name: string | null;
  description: string | null;
  businessType: SetupBusinessType | null;
  address: string | null;
  destination: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  website: string | null;
  instagram: string | null;
  facebook: string | null;
  openingHours: OpeningHour[] | null;
  hasLogoCandidate: boolean;
  uncertainFields: SetupFieldKey[];
  notes: string | null;
}

export interface BusinessSetupMeta {
  model: string;
  processingMs: number;
  sourceKind: QuickSetupSourceKind;
  usage: FlyerAnalysisUsage | null;
  estimatedCostUsd: number | null;
}

export interface BusinessSetupResponse {
  details: BusinessSetupDetails;
  meta?: BusinessSetupMeta;
}

/** Platforms that forbid automated scraping — users should upload their own profile screenshot instead. */
export const RESTRICTED_SCRAPE_DOMAINS = [
  'instagram.com',
  'instagr.am',
  'facebook.com',
  'fb.com',
  'fb.me',
  'messenger.com',
  'tiktok.com',
  'linkedin.com',
  'twitter.com',
  'x.com',
  'google.com',
  'google.com.do',
  'maps.google.com',
  'maps.app.goo.gl',
  'g.page',
  'goo.gl',
  'yelp.com',
  'tripadvisor.com',
  'tripadvisor.es',
  'tripadvisor.fr',
  'booking.com',
  'airbnb.com',
] as const;

export function isRestrictedPlatformHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!host) return false;
  return RESTRICTED_SCRAPE_DOMAINS.some(
    (domain) => host === domain || host.endsWith('.' + domain),
  );
}

function isPrivateOrLocalHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.endsWith('.lan') ||
    host.endsWith('.home')
  ) {
    return true;
  }

  // Reject raw IPv4 literals (loopback, private, link-local, metadata, or direct IPs)
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    return true;
  }

  // Reject IPv6 literals or hex-encoded IP forms
  if (host.includes(':') || /^0x[0-9a-f]+$/i.test(host) || /^\d+$/.test(host)) {
    return true;
  }

  // Must contain a public domain dot with at least 2-char TLD
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(host)) {
    return true;
  }
  const tld = host.split('.').pop() || '';
  if (tld.length < 2 || /^\d+$/.test(tld)) {
    return true;
  }
  return false;
}

export type WebsiteUrlValidationResult =
  | { ok: true; normalizedUrl: string }
  | { ok: false; code: 'invalid_url' | 'restricted_platform' | 'unsafe_url' };

/**
 * Validates and normalizes a business's own public website URL for Quick Setup retrieval.
 * Blocks private/local/SSRF hosts and restricted social/directory platforms.
 */
export function validateQuickSetupWebsiteUrl(raw: string): WebsiteUrlValidationResult {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.length > 2048 || /\s/.test(trimmed)) {
    return { ok: false, code: 'invalid_url' };
  }

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return { ok: false, code: 'invalid_url' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, code: 'unsafe_url' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, code: 'unsafe_url' };
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    return { ok: false, code: 'unsafe_url' };
  }

  const host = parsed.hostname.toLowerCase();
  if (isRestrictedPlatformHost(host)) {
    return { ok: false, code: 'restricted_platform' };
  }
  if (isPrivateOrLocalHost(host)) {
    return { ok: false, code: 'unsafe_url' };
  }

  parsed.hash = '';
  return { ok: true, normalizedUrl: parsed.toString() };
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

function cleanParagraphText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

function cleanPhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(/[^\d+\s()-]/g, '').trim();
  const digits = cleaned.replace(/[^\d]/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return cleaned.slice(0, 32);
}

function cleanEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) return null;
  return trimmed;
}

function cleanWebsite(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500) return null;
  const res = validateQuickSetupWebsiteUrl(trimmed);
  if (!res.ok) return null;
  return res.normalizedUrl;
}

function cleanSocialHandleOrUrl(value: unknown, platform: 'instagram' | 'facebook'): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 200) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      const h = u.hostname.toLowerCase();
      if (platform === 'instagram' && (h === 'instagram.com' || h.endsWith('.instagram.com'))) {
        return trimmed;
      }
      if (platform === 'facebook' && (h === 'facebook.com' || h.endsWith('.facebook.com') || h === 'fb.com')) {
        return trimmed;
      }
    } catch {
      return null;
    }
    return null;
  }
  const stripped = trimmed.replace(/^@+/, '').trim();
  if (!/^[A-Za-z0-9._-]{2,60}$/.test(stripped)) return null;
  return platform === 'instagram' ? `@${stripped}` : stripped;
}

function isValidHhMm(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.trim());
}

function normalizeOpeningHours(raw: unknown): OpeningHour[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const byDay = new Map<SetupDayOfWeek, OpeningHour>();
  let anyConcreteSchedule = false;

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const dayRaw = typeof rec['day'] === 'string' ? rec['day'].trim().toLowerCase() : '';
    if (!SETUP_DAYS_OF_WEEK.includes(dayRaw as SetupDayOfWeek)) continue;
    const day = dayRaw as SetupDayOfWeek;
    const closed = rec['closed'] === true;
    const opensAt = isValidHhMm(rec['opens_at']) ? rec['opens_at'].trim() : '';
    const closesAt = isValidHhMm(rec['closes_at']) ? rec['closes_at'].trim() : '';

    if (closed) {
      anyConcreteSchedule = true;
      byDay.set(day, { day, opens_at: '', closes_at: '', closed: true });
    } else if (opensAt && closesAt) {
      anyConcreteSchedule = true;
      byDay.set(day, { day, opens_at: opensAt, closes_at: closesAt, closed: false });
    }
  }

  if (!anyConcreteSchedule) return null;

  return SETUP_DAYS_OF_WEEK.map((day) => {
    const existing = byDay.get(day);
    if (existing) return existing;
    return { day, opens_at: '09:00', closes_at: '21:00', closed: true };
  });
}

export function normalizeBusinessSetupDetails(raw: unknown): BusinessSetupDetails {
  const x = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;

  const rawType = typeof x['businessType'] === 'string' ? x['businessType'].trim() : '';
  const businessType = SETUP_BUSINESS_TYPES.includes(rawType as SetupBusinessType)
    ? (rawType as SetupBusinessType)
    : null;

  const rawUncertain = Array.isArray(x['uncertainFields']) ? x['uncertainFields'] : [];
  const uncertainSet = new Set<SetupFieldKey>(
    rawUncertain.filter((f): f is SetupFieldKey => SETUP_FIELD_KEYS.includes(f as SetupFieldKey)),
  );

  const name = cleanText(x['name'], 120);
  const description = cleanParagraphText(x['description'], 1500);
  const address = cleanText(x['address'], 240);
  const destination = cleanText(x['destination'], 100);
  const phone = cleanPhone(x['phone']);
  const whatsapp = cleanPhone(x['whatsapp']);
  const email = cleanEmail(x['email']);
  const website = cleanWebsite(x['website']);
  const instagram = cleanSocialHandleOrUrl(x['instagram'], 'instagram');
  const facebook = cleanSocialHandleOrUrl(x['facebook'], 'facebook');
  const openingHours = normalizeOpeningHours(x['openingHours']);

  // Mark missing core fields as uncertain only when isBusinessInfo is true
  const isBusinessInfo = x['isBusinessInfo'] === true;

  return {
    isBusinessInfo,
    name,
    description,
    businessType,
    address,
    destination,
    phone,
    whatsapp,
    email,
    website,
    instagram,
    facebook,
    openingHours,
    hasLogoCandidate: x['hasLogoCandidate'] === true,
    uncertainFields: Array.from(uncertainSet),
    notes: cleanText(x['notes'], 300),
  };
}
