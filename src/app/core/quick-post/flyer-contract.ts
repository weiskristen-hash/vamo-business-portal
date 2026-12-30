import {
  FlyerDateResolution,
  FlyerScheduleType,
  FlyerWeekdayKey,
} from './flyer-date-resolver';

export type {
  FlyerDateResolution,
  FlyerDateResolutionStatus,
  FlyerScheduleType,
  FlyerWeekdayKey,
} from './flyer-date-resolver';

/** Untrusted AI output. Never includes provider IDs, status, payments, or publish instructions. */
export const FLYER_CATEGORIES = ['live','food','excursions','wellness','arts','sports','personalized','celebrations','other'] as const;
export const FLYER_MIME_TYPES = ['image/jpeg','image/png','image/webp'] as const;
export const MAX_FLYER_BYTES = 8 * 1024 * 1024;
export type FlyerCategory = typeof FLYER_CATEGORIES[number];
export const FLYER_PRICE_UNITS = ['per_person','per_group','per_week','per_month'] as const;
export type FlyerPriceUnit = typeof FLYER_PRICE_UNITS[number];
export type FlyerPrice = 'free' | 'paid' | 'contact';
export const FLYER_WEEKDAY_KEYS: readonly FlyerWeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

export const FLYER_FIELD_KEYS = [
  'name',
  'description',
  'category',
  'startDate',
  'endDate',
  'recurringDays',
  'startTime',
  'endTime',
  'priceType',
  'price',
  'currency',
  'priceUnit',
  'venueText',
] as const;
export type FlyerFieldKey = typeof FLYER_FIELD_KEYS[number];

export type FlyerDetails = {
  isEvent: boolean;
  name: string | null;
  description: string | null;
  category: FlyerCategory | null;
  startDate: string | null;
  endDate?: string | null;
  startTime: string | null;
  endTime: string | null;
  priceType: FlyerPrice | null;
  price: number | null;
  currency: 'USD' | 'DOP' | null;
  priceUnit: FlyerPriceUnit | null;
  venueText: string | null;
  /** Verbatim date/schedule text printed on the flyer (in original flyer language). */
  rawDateText?: string | null;
  scheduleType?: FlyerScheduleType;
  recurringDays?: FlyerWeekdayKey[];
  isOvernight?: boolean;
  /** Deterministic DR-calendar date resolution result. */
  dateResolution?: FlyerDateResolution | null;
  /** Fields where the model or date resolver detected missing, inferred, or uncertain details. */
  uncertainFields?: FlyerFieldKey[];
  /** Optional concise note explaining missing or ambiguous flyer details (never invented facts). */
  notes?: string | null;
};

export type FlyerAnalysisUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
};

export type FlyerAnalysisMeta = {
  model: string;
  processingMs: number;
  usage: FlyerAnalysisUsage | null;
  estimatedCostUsd: number | null;
  /** Dominican Republic local date (YYYY-MM-DD) used for deterministic date resolution. */
  referenceDate?: string;
};

export type FlyerAnalysisResponse = {
  details: FlyerDetails;
  meta?: FlyerAnalysisMeta;
};

/** Reference per-1M-token USD pricing for approved cost-efficient OpenAI vision models. */
const MODEL_PRICING_PER_1M: Record<string, { input: number; output: number }> = {
  'gpt-4.1-mini': { input: 0.40, output: 1.60 },
  'gpt-4.1-nano': { input: 0.10, output: 0.40 },
  'gpt-4o-mini': { input: 0.15, output: 0.60 },
  'gpt-5.4-mini': { input: 0.75, output: 4.50 },
  'gpt-5.4-nano': { input: 0.20, output: 1.25 },
};

export function estimateVisionCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number | null {
  if (!Number.isFinite(inputTokens) || !Number.isFinite(outputTokens) || inputTokens < 0 || outputTokens < 0) {
    return null;
  }
  const normalized = model.trim().toLowerCase();
  const key = Object.keys(MODEL_PRICING_PER_1M).find(
    (k) => normalized === k || normalized.startsWith(k + '-'),
  );
  if (!key) return null;
  const pricing = MODEL_PRICING_PER_1M[key];
  const usd = (inputTokens * pricing.input + outputTokens * pricing.output) / 1_000_000;
  return Math.round(usd * 1_000_000) / 1_000_000;
}

function text(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.trim() && value.trim().length <= max ? value.trim() : null;
}
export function validFlyerDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0,10) === value;
}
export function validFlyerTime(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function normalizeDateResolution(raw: unknown): FlyerDateResolution | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const validStatuses = ['exact', 'inferred_year', 'inferred_relative', 'recurring', 'conflict', 'expired', 'ambiguous', 'missing'];
  if (!validStatuses.includes(String(r['status']))) return null;
  const scheduleType: FlyerScheduleType = r['scheduleType'] === 'recurring' ? 'recurring' : 'single';
  const rawDays = Array.isArray(r['recurringDays']) ? r['recurringDays'] : [];
  const recurringDays = Array.from(
    new Set(rawDays.filter((d): d is FlyerWeekdayKey => FLYER_WEEKDAY_KEYS.includes(d as FlyerWeekdayKey))),
  );
  return {
    status: r['status'] as FlyerDateResolution['status'],
    scheduleType,
    suggestedDate: validFlyerDate(r['suggestedDate']) ? r['suggestedDate'] : null,
    endDate: validFlyerDate(r['endDate']) ? r['endDate'] : null,
    recurringDays,
    isOvernight: r['isOvernight'] === true,
    needsConfirmation: r['needsConfirmation'] === true,
    reasonCode: (typeof r['reasonCode'] === 'string' ? r['reasonCode'] : 'date_ambiguous') as FlyerDateResolution['reasonCode'],
    summary: text(r['summary'], 300) ?? '',
    rawDateText: text(r['rawDateText'], 160),
    parsedWeekday: FLYER_WEEKDAY_KEYS.includes(r['parsedWeekday'] as FlyerWeekdayKey)
      ? (r['parsedWeekday'] as FlyerWeekdayKey)
      : null,
    actualWeekday: FLYER_WEEKDAY_KEYS.includes(r['actualWeekday'] as FlyerWeekdayKey)
      ? (r['actualWeekday'] as FlyerWeekdayKey)
      : null,
  };
}

export function normalizeFlyerDetails(raw: unknown): FlyerDetails {
  const x = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const priceType = ['free','paid','contact'].includes(String(x['priceType'])) ? x['priceType'] as FlyerPrice : null;
  const rawUncertain = Array.isArray(x['uncertainFields']) ? x['uncertainFields'] : [];
  const uncertainFields = Array.from(
    new Set(
      rawUncertain.filter((f): f is FlyerFieldKey => FLYER_FIELD_KEYS.includes(f as FlyerFieldKey)),
    ),
  );
  const scheduleType: FlyerScheduleType = x['scheduleType'] === 'recurring' ? 'recurring' : 'single';
  const rawRecurring = Array.isArray(x['recurringDays']) ? x['recurringDays'] : [];
  const recurringDays = Array.from(
    new Set(rawRecurring.filter((d): d is FlyerWeekdayKey => FLYER_WEEKDAY_KEYS.includes(d as FlyerWeekdayKey))),
  );
  const startDate = validFlyerDate(x['startDate']) ? x['startDate'] : null;
  const endDate = validFlyerDate(x['endDate']) ? x['endDate'] : null;
  const startTime = validFlyerTime(x['startTime']) ? x['startTime'] : null;
  const endTime = validFlyerTime(x['endTime']) ? x['endTime'] : null;
  const dateResolution = normalizeDateResolution(x['dateResolution']);

  const normalized: FlyerDetails = {
    isEvent: x['isEvent'] === true,
    name: text(x['name'],100),
    description: text(x['description'],2000),
    category: FLYER_CATEGORIES.includes(x['category'] as FlyerCategory) ? x['category'] as FlyerCategory : null,
    startDate,
    startTime,
    endTime,
    priceType,
    price: priceType === 'paid' && typeof x['price'] === 'number' && Number.isFinite(x['price']) && x['price'] > 0 && x['price'] <= 10000000 ? x['price'] : null,
    currency: priceType === 'paid' && (x['currency'] === 'USD' || x['currency'] === 'DOP') ? x['currency'] : null,
    priceUnit: priceType === 'paid' && FLYER_PRICE_UNITS.includes(x['priceUnit'] as FlyerPriceUnit) ? x['priceUnit'] as FlyerPriceUnit : null,
    venueText: text(x['venueText'],200),
    uncertainFields,
    notes: text(x['notes'], 300),
  };

  if (endDate) normalized.endDate = endDate;
  if (text(x['rawDateText'], 160)) normalized.rawDateText = text(x['rawDateText'], 160);
  if (x['scheduleType'] !== undefined || recurringDays.length > 0) {
    normalized.scheduleType = scheduleType;
  }
  if (recurringDays.length > 0) {
    normalized.recurringDays = recurringDays;
  }
  if (x['isOvernight'] === true || (startTime && endTime && endTime < startTime)) {
    normalized.isOvernight = true;
  }
  if (dateResolution) {
    normalized.dateResolution = dateResolution;
  }
  return normalized;
}
/** Every critical field is explicitly confirmed before publish; null is not silently defaulted. */
export function missingFlyerFields(details: FlyerDetails, today: string): string[] {
  const d = normalizeFlyerDetails(details);
  const missing: string[] = [];
  if (!d.name) missing.push('name');
  if (!d.description || d.description.length < 10) missing.push('description');
  if (!d.category) missing.push('category');
  if (d.scheduleType === 'recurring') {
    if (!d.recurringDays || d.recurringDays.length === 0) missing.push('recurringDays');
  } else {
    if (!d.startDate || d.startDate < today) missing.push('startDate');
  }
  if (!d.startTime) missing.push('startTime');
  if (!d.priceType) missing.push('priceType');
  if (d.priceType === 'paid' && !d.price) missing.push('price');
  if (d.priceType === 'paid' && !d.currency) missing.push('currency');
  if (d.priceType === 'paid' && !d.priceUnit) missing.push('priceUnit');
  return missing;
}
export function flyerMimeMatches(bytes: Uint8Array, mime: string): boolean {
  const ascii = (offset: number, str: string) => [...str].every((c,i) => bytes[offset+i] === c.charCodeAt(0));
  return (mime === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    || (mime === 'image/png' && bytes[0] === 137 && ascii(1,'PNG') && bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10)
    || (mime === 'image/webp' && ascii(0,'RIFF') && ascii(8,'WEBP'));
}
