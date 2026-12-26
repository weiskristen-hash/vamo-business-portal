export const PENDING_PROMO_STORAGE_KEY = 'vamo_pending_promo_code';
export const AUTO_APPLY_PROMO_STORAGE_KEY = 'vamo_auto_apply_promo_code';
export const FIRST_MONTH_FREE_PROMO_CODE = 'Vamo_go';
export const FIRST_MONTH_FREE_OFFER_SLUG = 'first_month_free';
export const FIRST_MONTH_FREE_PROMO_CODE_IDS: ReadonlySet<string> = new Set([
  'promo_1UY9f82aqrJCvAj3oufjJ81Z',
]);
export const MAX_PROMO_CODE_LENGTH = 64;

/**
 * Sanitizes an untrusted promo query parameter value.
 * - Strips ASCII control characters
 * - Trims leading/trailing whitespace
 * - Caps length at MAX_PROMO_CODE_LENGTH (64 characters)
 * - Returns null for empty or non-string values
 */
export function sanitizePromoCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return null;
  const limited = cleaned.slice(0, MAX_PROMO_CODE_LENGTH).trim();
  return limited || null;
}

/**
 * Extracts a sanitized `promo` query parameter from a relative or absolute URL string.
 */
export function extractPromoFromUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const qIndex = url.indexOf('?');
  if (qIndex === -1) return null;
  const queryPart = url.slice(qIndex + 1).split('#')[0];
  try {
    const params = new URLSearchParams(queryPart);
    return sanitizePromoCode(params.get('promo'));
  } catch {
    return null;
  }
}

/**
 * Checks whether a relative/absolute URL or query parameter indicates entry via the
 * first-month-free promotional offer (`?offer=first_month_free`).
 */
export function hasFirstMonthFreeOfferInUrl(
  offerParam?: unknown,
  url?: string | null,
): boolean {
  if (typeof offerParam === 'string' && offerParam.trim().toLowerCase() === FIRST_MONTH_FREE_OFFER_SLUG) {
    return true;
  }
  if (!url || typeof url !== 'string') return false;
  const qIndex = url.indexOf('?');
  if (qIndex === -1) return false;
  const queryPart = url.slice(qIndex + 1).split('#')[0];
  try {
    const params = new URLSearchParams(queryPart);
    return (params.get('offer') || '').trim().toLowerCase() === FIRST_MONTH_FREE_OFFER_SLUG;
  } catch {
    return false;
  }
}

/**
 * Captures and persists a sanitized promo code into sessionStorage for the current browser tab.
 * Does not overwrite an existing saved code if `raw` is empty or invalid.
 */
export function capturePromoCode(raw: unknown): string | null {
  const sanitized = sanitizePromoCode(raw);
  if (!sanitized) return null;
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(PENDING_PROMO_STORAGE_KEY, sanitized);
    } catch {
      // Ignore storage quota/security errors
    }
  }
  return sanitized;
}

/**
 * Captures the first-month-free promotional offer (`Vamo_go`) and marks it for
 * automatic server-verified eligibility validation and application when the customer
 * enters subscription checkout.
 */
export function capturePromoOffer(raw: unknown = FIRST_MONTH_FREE_PROMO_CODE): string | null {
  const sanitized = capturePromoCode(raw);
  if (!sanitized) return null;
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(AUTO_APPLY_PROMO_STORAGE_KEY, sanitized);
    } catch {
      // Ignore storage quota/security errors
    }
  }
  return sanitized;
}

/**
 * Reads the currently saved promo code from sessionStorage, sanitized.
 */
export function getSavedPromoCode(): string | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_PROMO_STORAGE_KEY);
    return sanitizePromoCode(raw);
  } catch {
    return null;
  }
}

/**
 * Reads a promotional offer code marked for automatic verified application at checkout.
 */
export function getAutoApplyPromoCode(): string | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(AUTO_APPLY_PROMO_STORAGE_KEY);
    return sanitizePromoCode(raw);
  } catch {
    return null;
  }
}

/**
 * Clears only the auto-apply flag (e.g. if user dismisses promo or account is ineligible).
 */
export function clearAutoApplyPromoCode(): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.removeItem(AUTO_APPLY_PROMO_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

/**
 * Clears any saved promo code and auto-apply flag from sessionStorage
 * (e.g. after confirmed checkout or logout).
 */
export function clearSavedPromoCode(): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.removeItem(PENDING_PROMO_STORAGE_KEY);
    window.sessionStorage.removeItem(AUTO_APPLY_PROMO_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

/**
 * Determines whether a code or validated coupon result belongs to the recurring
 * first-month-free subscription offer (`Vamo_go` / repeating subscription coupon),
 * which must never be applied to one-time event packages, single-post add-ons, or boosts.
 */
export function isFirstMonthFreeSubscriptionOnlyPromo(
  code?: unknown,
  promoMeta?: {
    promoCodeId?: string | null;
    name?: string | null;
    duration?: string | null;
  } | null,
): boolean {
  const cleanCode = sanitizePromoCode(code);
  if (
    cleanCode &&
    (cleanCode.toLowerCase() === FIRST_MONTH_FREE_PROMO_CODE.toLowerCase() ||
      FIRST_MONTH_FREE_PROMO_CODE_IDS.has(cleanCode))
  ) {
    return true;
  }
  const cleanId = typeof promoMeta?.promoCodeId === 'string' ? promoMeta.promoCodeId.trim() : '';
  if (cleanId && FIRST_MONTH_FREE_PROMO_CODE_IDS.has(cleanId)) {
    return true;
  }
  const cleanDuration = typeof promoMeta?.duration === 'string' ? promoMeta.duration.trim().toLowerCase() : '';
  if (cleanDuration === 'repeating') {
    return true;
  }
  const cleanName = typeof promoMeta?.name === 'string' ? promoMeta.name.trim().toLowerCase() : '';
  if (cleanName === 'first month free' || cleanName === FIRST_MONTH_FREE_PROMO_CODE.toLowerCase()) {
    return true;
  }
  return false;
}

/**
 * Clears the automatic `Vamo_go` subscription offer from sessionStorage when entering
 * a one-time event or boost purchase workflow, while leaving any non-Vamo_go code untouched.
 */
export function clearFirstMonthFreePromoIfSaved(): void {
  clearAutoApplyPromoCode();
  const saved = getSavedPromoCode();
  if (saved && saved.toLowerCase() === FIRST_MONTH_FREE_PROMO_CODE.toLowerCase()) {
    clearSavedPromoCode();
  }
}
