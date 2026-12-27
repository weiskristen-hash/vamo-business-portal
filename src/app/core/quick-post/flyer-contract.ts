/** Untrusted AI output. Never includes provider IDs, status, payments, or publish instructions. */
export const FLYER_CATEGORIES = ['live','food','excursions','wellness','arts','sports','personalized','celebrations','other'] as const;
export const FLYER_MIME_TYPES = ['image/jpeg','image/png','image/webp'] as const;
export const MAX_FLYER_BYTES = 8 * 1024 * 1024;
export type FlyerCategory = typeof FLYER_CATEGORIES[number];
export const FLYER_PRICE_UNITS = ['per_person','per_group','per_week','per_month'] as const;
export type FlyerPriceUnit = typeof FLYER_PRICE_UNITS[number];
export type FlyerPrice = 'free' | 'paid' | 'contact';

export const FLYER_FIELD_KEYS = [
  'name',
  'description',
  'category',
  'startDate',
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
  startTime: string | null;
  endTime: string | null;
  priceType: FlyerPrice | null;
  price: number | null;
  currency: 'USD' | 'DOP' | null;
  priceUnit: FlyerPriceUnit | null;
  venueText: string | null;
  /** Fields where the model detected partial, ambiguous, or low-confidence text on the flyer. */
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
export function normalizeFlyerDetails(raw: unknown): FlyerDetails {
  const x = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const priceType = ['free','paid','contact'].includes(String(x['priceType'])) ? x['priceType'] as FlyerPrice : null;
  const rawUncertain = Array.isArray(x['uncertainFields']) ? x['uncertainFields'] : [];
  const uncertainFields = Array.from(
    new Set(
      rawUncertain.filter((f): f is FlyerFieldKey => FLYER_FIELD_KEYS.includes(f as FlyerFieldKey)),
    ),
  );
  return {
    isEvent: x['isEvent'] === true,
    name: text(x['name'],100),
    description: text(x['description'],2000),
    category: FLYER_CATEGORIES.includes(x['category'] as FlyerCategory) ? x['category'] as FlyerCategory : null,
    startDate: validFlyerDate(x['startDate']) ? x['startDate'] : null,
    startTime: validFlyerTime(x['startTime']) ? x['startTime'] : null,
    endTime: validFlyerTime(x['endTime']) ? x['endTime'] : null,
    priceType,
    price: priceType === 'paid' && typeof x['price'] === 'number' && Number.isFinite(x['price']) && x['price'] > 0 && x['price'] <= 10000000 ? x['price'] : null,
    currency: priceType === 'paid' && (x['currency'] === 'USD' || x['currency'] === 'DOP') ? x['currency'] : null,
    priceUnit: priceType === 'paid' && FLYER_PRICE_UNITS.includes(x['priceUnit'] as FlyerPriceUnit) ? x['priceUnit'] as FlyerPriceUnit : null,
    venueText: text(x['venueText'],200),
    uncertainFields,
    notes: text(x['notes'], 300),
  };
}
/** Every critical field is explicitly confirmed before handoff; null is not silently defaulted. */
export function missingFlyerFields(details: FlyerDetails, today: string): string[] {
  const d = normalizeFlyerDetails(details);
  const missing: string[] = [];
  if (!d.name) missing.push('name');
  if (!d.description || d.description.length < 10) missing.push('description');
  if (!d.category) missing.push('category');
  if (!d.startDate || d.startDate < today) missing.push('startDate');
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
