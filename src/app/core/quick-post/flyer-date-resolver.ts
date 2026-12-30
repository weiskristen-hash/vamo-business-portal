import { addDaysToDateStr } from '../utils/date-validation.util';

export type FlyerWeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type FlyerScheduleType = 'single' | 'recurring';

export type FlyerDateResolutionStatus =
  | 'exact'
  | 'inferred_year'
  | 'inferred_relative'
  | 'recurring'
  | 'conflict'
  | 'expired'
  | 'ambiguous'
  | 'missing';

export interface FlyerDateResolution {
  status: FlyerDateResolutionStatus;
  scheduleType: FlyerScheduleType;
  /** Resolved or suggested YYYY-MM-DD start date (null for recurring or unresolvable missing dates). */
  suggestedDate: string | null;
  /** Resolved YYYY-MM-DD end date for multi-day or overnight single events. */
  endDate: string | null;
  /** Canonical weekday keys for recurring schedules. */
  recurringDays: FlyerWeekdayKey[];
  /** True when endTime < startTime (crosses midnight). */
  isOvernight: boolean;
  /** True whenever the user must review/confirm the date or schedule before publishing. */
  needsConfirmation: boolean;
  /** Machine-readable reason code for localized UI messaging. */
  reasonCode:
    | 'exact_match'
    | 'contextual_date_resolved'
    | 'relative_confirmed'
    | 'year_inferred'
    | 'year_transition_inferred'
    | 'weekday_mismatch'
    | 'relative_mismatch'
    | 'date_expired'
    | 'date_ambiguous'
    | 'numeric_format_ambiguous'
    | 'recurring_detected'
    | 'recurring_days_missing'
    | 'date_missing'
    | 'invalid_calendar_date';
  /** Human-readable English summary (also used as fallback / API diagnostic). */
  summary: string;
  /** Verbatim date text extracted from the flyer, if any. */
  rawDateText: string | null;
  /** Parsed weekday printed on the flyer, if any. */
  parsedWeekday: FlyerWeekdayKey | null;
  /** Actual calendar weekday of `suggestedDate`, if any. */
  actualWeekday: FlyerWeekdayKey | null;
}

export interface FlyerDateResolverInput {
  rawDateText?: string | null;
  extractedDate?: string | null;
  extractedEndDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  extractedScheduleType?: FlyerScheduleType | null;
  extractedRecurringDays?: string[] | null;
  /** Reference local date in Dominican Republic timezone (YYYY-MM-DD). */
  todayStr: string;
}

const WEEKDAY_ORDER: readonly FlyerWeekdayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const CANONICAL_WEEKDAY_SORT: readonly FlyerWeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

const WEEKDAY_NAMES_EN: Record<FlyerWeekdayKey, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

const MONTH_MAP: Record<string, number> = {
  // English
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
  // Spanish
  ene: 1, enero: 1,
  febrero: 2,
  marzo: 3,
  abr: 4, abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  ago: 8, agosto: 8,
  septiembre: 9, setiembre: 9,
  octubre: 10,
  noviembre: 11,
  dic: 12, diciembre: 12,
  // French (normalized without accents)
  janv: 1, janvier: 1,
  fev: 2, fevr: 2, fevrier: 2,
  mars: 3,
  avr: 4, avril: 4,
  mai: 5,
  juin: 6,
  juil: 7, juill: 7, juillet: 7,
  aou: 8, aout: 8,
  septembre: 9,
  octobre: 10,
  novembre: 11,
  decembre: 12,
};

const WEEKDAY_MAP: Record<string, FlyerWeekdayKey> = {
  // English
  mon: 'mon', monday: 'mon', mondays: 'mon',
  tue: 'tue', tues: 'tue', tuesday: 'tue', tuesdays: 'tue',
  wed: 'wed', weds: 'wed', wednesday: 'wed', wednesdays: 'wed',
  thu: 'thu', thur: 'thu', thurs: 'thu', thursday: 'thu', thursdays: 'thu',
  fri: 'fri', friday: 'fri', fridays: 'fri',
  sat: 'sat', saturday: 'sat', saturdays: 'sat',
  sun: 'sun', sunday: 'sun', sundays: 'sun',
  // Spanish (accent-stripped)
  lun: 'mon', lunes: 'mon',
  martes: 'tue',
  mie: 'wed', mier: 'wed', miercoles: 'wed',
  jue: 'thu', juev: 'thu', jueves: 'thu',
  vie: 'fri', vier: 'fri', viernes: 'fri',
  sab: 'sat', sabado: 'sat', sabados: 'sat',
  dom: 'sun', domingo: 'sun', domingos: 'sun',
  // French (accent-stripped)
  lundi: 'mon', lundis: 'mon',
  mardi: 'tue', mardis: 'tue',
  mer: 'wed', merc: 'wed', mercredi: 'wed', mercredis: 'wed',
  jeu: 'thu', jeudi: 'thu', jeudis: 'thu',
  ven: 'fri', vend: 'fri', vendredi: 'fri', vendredis: 'fri',
  sam: 'sat', samedi: 'sat', samedis: 'sat',
  dim: 'sun', dimanche: 'sun', dimanches: 'sun',
};

const PLURAL_RECURRING_WEEKDAYS = new Set([
  'mondays', 'tuesdays', 'wednesdays', 'thursdays', 'fridays', 'saturdays', 'sundays',
  'sabados', 'domingos',
  'lundis', 'mardis', 'mercredis', 'jeudis', 'vendredis', 'samedis', 'dimanches',
]);

const RECENT_EXPIRED_WINDOW_DAYS = 45;

export function normalizeDateTokenText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'`]/g, "'")
    .toLowerCase();
}

export function isValidYmd(value: string | null | undefined): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    !Number.isNaN(dt.valueOf()) &&
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function makeValidYmd(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(dt.valueOf()) ||
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getWeekdayKey(ymd: string): FlyerWeekdayKey | null {
  if (!isValidYmd(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return WEEKDAY_ORDER[dt.getUTCDay()];
}

export function diffCalendarDays(fromYmd: string, toYmd: string): number {
  const [fy, fm, fd] = fromYmd.split('-').map(Number);
  const [ty, tm, td] = toYmd.split('-').map(Number);
  const a = Date.UTC(fy, fm - 1, fd);
  const b = Date.UTC(ty, tm - 1, td);
  return Math.round((b - a) / 86_400_000);
}

function isValidTime(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function isOvernightTimeRange(startTime?: string | null, endTime?: string | null): boolean {
  return isValidTime(startTime) && isValidTime(endTime) && endTime < startTime;
}

function normalizeWeekdayList(days?: string[] | null): FlyerWeekdayKey[] {
  if (!Array.isArray(days)) return [];
  const found = new Set<FlyerWeekdayKey>();
  for (const raw of days) {
    if (typeof raw !== 'string') continue;
    const norm = normalizeDateTokenText(raw).replace(/[^a-z]/g, '');
    const mapped = WEEKDAY_MAP[norm];
    if (mapped) found.add(mapped);
  }
  return CANONICAL_WEEKDAY_SORT.filter((k) => found.has(k));
}

function extractWeekdaysFromText(normText: string): { weekdays: FlyerWeekdayKey[]; hasPluralWeekday: boolean } {
  const found = new Set<FlyerWeekdayKey>();
  let hasPluralWeekday = false;
  // Avoid mistaking "mar" in "15 mar 2027" (March) for "martes"/"mardi" when adjacent to a day number.
  const tokens = normText.match(/[a-z]+|\d+/g) || [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === 'mar') {
      const prevIsNum = i > 0 && /^\d{1,2}$/.test(tokens[i - 1]);
      const nextIsNum = i + 1 < tokens.length && /^\d{1,4}$/.test(tokens[i + 1]);
      if (prevIsNum || nextIsNum) continue;
    }
    const mapped = WEEKDAY_MAP[tok];
    if (mapped) {
      found.add(mapped);
      if (PLURAL_RECURRING_WEEKDAYS.has(tok)) hasPluralWeekday = true;
    }
  }
  // Handle "los lunes", "los viernes", "tous les jeudis" etc.
  if (/\b(?:los|las)\s+(?:lunes|martes|miercoles|jueves|viernes|sabados?|domingos?)\b/.test(normText)) {
    hasPluralWeekday = true;
  }
  return {
    weekdays: CANONICAL_WEEKDAY_SORT.filter((k) => found.has(k)),
    hasPluralWeekday,
  };
}

function detectDailyRecurring(normText: string): boolean {
  return /\b(?:every\s+day|everyday|daily|todos?\s+los\s+dias|cada\s+dia|diariamente|tous\s+les\s+jours|chaque\s+jour|quotidien(?:nement)?)\b/.test(
    normText,
  );
}

function detectRecurringCue(normText: string, hasPluralWeekday: boolean): boolean {
  if (hasPluralWeekday || detectDailyRecurring(normText)) return true;
  return /\b(?:every|each|weekly|biweekly|todos?\s+los|todas?\s+las|cada\s+(?:semana|lunes|martes|miercoles|jueves|viernes|sabado|domingo)|semanal(?:mente)?|tous\s+les|toutes\s+les|chaque\s+(?:semaine|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)|hebdomadaire)\b/.test(
    normText,
  );
}

interface ParsedRelative {
  offsetDays: number;
  label: string;
}

function parseRelativeDate(normText: string): ParsedRelative | null {
  // Check "day after tomorrow" before "tomorrow"
  if (/\b(?:day\s+after\s+tomorrow|pasado\s+manana|apres[- ]demain)\b/.test(normText)) {
    return { offsetDays: 2, label: 'day after tomorrow' };
  }
  if (/\b(?:tomorrow|manana|demain)\b/.test(normText)) {
    return { offsetDays: 1, label: 'tomorrow' };
  }
  if (
    /\b(?:today|tonight|this\s+evening|hoy|esta\s+noche|esta\s+tarde|aujourd'?hui|ce\s+soir|cet\s+apres[- ]midi)\b/.test(
      normText,
    )
  ) {
    return { offsetDays: 0, label: 'today' };
  }
  return null;
}

interface ParsedExplicitDate {
  day: number;
  month: number;
  year: number | null;
  endDay?: number | null;
  endMonth?: number | null;
  endYear?: number | null;
  numericAmbiguous?: boolean;
  invalidCalendar?: boolean;
}

const MONTH_PATTERN = Object.keys(MONTH_MAP)
  .sort((a, b) => b.length - a.length)
  .join('|');

function expandTwoDigitYear(yy: number): number {
  return yy >= 70 ? 1900 + yy : 2000 + yy;
}

function parseContextualCalendarDate(normText: string): ParsedExplicitDate | null {
  const yearMatch = normText.match(/\b(20\d{2})\b/);
  const explicitYear = yearMatch ? Number(yearMatch[1]) : null;

  // Last Day of <Year> / New Year's Eve / Nochevieja / Fin de Año / Réveillon / Saint-Sylvestre -> Dec 31
  if (
    /\b(?:last\s+day\s+of\s+(?:the\s+year|20\d{2})|ultimo\s+dia\s+de(?:l\s+ano|\s+20\d{2})|dernier\s+jour\s+de\s+(?:l'annee|20\d{2})|new\s+year'?s?\s+eve|nye\b|nochevieja|fin\s+de\s+ano|despedida\s+de\s+ano|reveillon\s+(?:du\s+nouvel\s+an|de\s+la\s+saint[- ]sylvestre)|saint[- ]sylvestre)\b/.test(
      normText,
    )
  ) {
    return { day: 31, month: 12, year: explicitYear };
  }

  // First Day of <Year> / New Year's Day / Año Nuevo / Jour de l'An -> Jan 1
  if (
    /\b(?:first\s+day\s+of\s+(?:the\s+year|20\d{2})|primer\s+dia\s+de(?:l\s+ano|\s+20\d{2})|premier\s+jour\s+de\s+(?:l'annee|20\d{2})|new\s+year'?s?\s+day|ano\s+nuevo|jour\s+de\s+l'an)\b/.test(
      normText,
    )
  ) {
    return { day: 1, month: 1, year: explicitYear };
  }

  // Christmas Eve / Nochebuena / Réveillon de Noël -> Dec 24
  if (/\b(?:christmas\s+eve|nochebuena|reveillon\s+de\s+noel)\b/.test(normText)) {
    return { day: 24, month: 12, year: explicitYear };
  }

  // Christmas Day / Navidad / Noël -> Dec 25
  if (/\b(?:christmas\s+day|merry\s+christmas|dia\s+de\s+navidad|navidad|jour\s+de\s+noel)\b/.test(normText)) {
    return { day: 25, month: 12, year: explicitYear };
  }

  // Valentine's Day / San Valentín / Saint-Valentin -> Feb 14
  if (/\b(?:valentine'?s?\s+day|san\s+valentin|saint[- ]valentin)\b/.test(normText)) {
    return { day: 14, month: 2, year: explicitYear };
  }

  // Halloween -> Oct 31
  if (/\bhalloween\b/.test(normText)) {
    return { day: 31, month: 10, year: explicitYear };
  }

  return null;
}

function parseExplicitCalendarDate(normText: string): ParsedExplicitDate | null {
  // 1. ISO date: YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = normText.match(/\b(20\d{2})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return { day, month, year, invalidCalendar: !makeValidYmd(year, month, day) };
  }

  // 2. Same-month textual range: "27-29 de diciembre (2026)" or "27 au 29 decembre" or "dec 27-29"
  const dmyRangeRe = new RegExp(
    `\\b(\\d{1,2})(?:st|nd|rd|th|er|ro|to|do)?\\s*(?:-|–|—|to|al|a|au)\\s*(\\d{1,2})(?:st|nd|rd|th|er|ro|to|do)?\\s+(?:de\\s+|of\\s+)?(${MONTH_PATTERN})\\.?\\b(?:\\s*(?:de\\s+|del\\s+|,\\s*)?(20\\d{2}))?`,
  );
  const dmyRange = normText.match(dmyRangeRe);
  if (dmyRange) {
    const day = Number(dmyRange[1]);
    const endDay = Number(dmyRange[2]);
    const month = MONTH_MAP[dmyRange[3]];
    const year = dmyRange[4] ? Number(dmyRange[4]) : null;
    if (month && day >= 1 && day <= 31 && endDay >= 1 && endDay <= 31) {
      return { day, month, year, endDay, endMonth: month, endYear: year };
    }
  }

  const mdyRangeRe = new RegExp(
    `\\b(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:-|–|—|to|al|au)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b(?:\\s*,?\\s*(20\\d{2}))?`,
  );
  const mdyRange = normText.match(mdyRangeRe);
  if (mdyRange) {
    const month = MONTH_MAP[mdyRange[1]];
    const day = Number(mdyRange[2]);
    const endDay = Number(mdyRange[3]);
    const year = mdyRange[4] ? Number(mdyRange[4]) : null;
    if (month && day >= 1 && day <= 31 && endDay >= 1 && endDay <= 31) {
      return { day, month, year, endDay, endMonth: month, endYear: year };
    }
  }

  // 3. Cross-month textual range: "Dec 31 - Jan 2" or "31 dic - 2 ene"
  const crossMdyRe = new RegExp(
    `\\b(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(20\\d{2}))?\\s*(?:-|–|—|to|al|au)\\s*(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(20\\d{2}))?\\b`,
  );
  const crossMdy = normText.match(crossMdyRe);
  if (crossMdy) {
    const month = MONTH_MAP[crossMdy[1]];
    const day = Number(crossMdy[2]);
    const year = crossMdy[3] ? Number(crossMdy[3]) : null;
    const endMonth = MONTH_MAP[crossMdy[4]];
    const endDay = Number(crossMdy[5]);
    const endYear = crossMdy[6] ? Number(crossMdy[6]) : null;
    if (month && endMonth) {
      return { day, month, year, endDay, endMonth, endYear };
    }
  }

  const crossDmyRe = new RegExp(
    `\\b(\\d{1,2})(?:st|nd|rd|th|er|ro)?\\s+(?:de\\s+|of\\s+)?(${MONTH_PATTERN})\\.?(?:\\s*(?:de\\s+)?(20\\d{2}))?\\s*(?:-|–|—|to|al|au)\\s*(\\d{1,2})(?:st|nd|rd|th|er|ro)?\\s+(?:de\\s+|of\\s+)?(${MONTH_PATTERN})\\.?(?:\\s*(?:de\\s+)?(20\\d{2}))?\\b`,
  );
  const crossDmy = normText.match(crossDmyRe);
  if (crossDmy) {
    const day = Number(crossDmy[1]);
    const month = MONTH_MAP[crossDmy[2]];
    const year = crossDmy[3] ? Number(crossDmy[3]) : null;
    const endDay = Number(crossDmy[4]);
    const endMonth = MONTH_MAP[crossDmy[5]];
    const endYear = crossDmy[6] ? Number(crossDmy[6]) : null;
    if (month && endMonth) {
      return { day, month, year, endDay, endMonth, endYear };
    }
  }

  // 4. Single Day + Month (+ optional Year): "27 de diciembre (de 2026)", "27 dec 2026", "1er janvier"
  const dmyRe = new RegExp(
    `\\b(\\d{1,2})(?:st|nd|rd|th|er|ro|to|do)?\\s+(?:de\\s+|of\\s+)?(${MONTH_PATTERN})\\.?\\b(?:\\s*(?:de\\s+|del\\s+|,\\s*)?(20\\d{2}))?`,
  );
  const dmy = normText.match(dmyRe);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = MONTH_MAP[dmy[2]];
    const year = dmy[3] ? Number(dmy[3]) : null;
    if (month && day >= 1 && day <= 31) {
      return {
        day,
        month,
        year,
        invalidCalendar: year !== null ? !makeValidYmd(year, month, day) : !makeValidYmd(2024, month, day),
      };
    }
  }

  // 5. Single Month + Day (+ optional Year): "December 27, 2026", "Dec 27th"
  const mdyRe = new RegExp(
    `\\b(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:\\s*,?\\s*(20\\d{2}))?`,
  );
  const mdy = normText.match(mdyRe);
  if (mdy) {
    const month = MONTH_MAP[mdy[1]];
    const day = Number(mdy[2]);
    const year = mdy[3] ? Number(mdy[3]) : null;
    if (month && day >= 1 && day <= 31) {
      return {
        day,
        month,
        year,
        invalidCalendar: year !== null ? !makeValidYmd(year, month, day) : !makeValidYmd(2024, month, day),
      };
    }
  }

  // 6. Numeric DD/MM/YYYY or DD.MM.YYYY or DD-MM-YY or DD/MM
  // Exclude time patterns like 18:00 by only matching / - .
  const numFull = normText.match(/\b(0?[1-9]|[12]\d|3[01])\s*([/.-])\s*(0?[1-9]|[12]\d|3[01])(?:\2(20\d{2}|\d{2}))?\b/);
  if (numFull) {
    const a = Number(numFull[1]);
    const sep = numFull[2];
    const b = Number(numFull[3]);
    const rawYear = numFull[4];
    // Avoid matching price/decimal numbers like "15.00" when sep is '.' and no year is given
    if (sep === '.' && !rawYear && (b === 0 || b > 12)) {
      return null;
    }
    const year = rawYear ? (rawYear.length === 4 ? Number(rawYear) : expandTwoDigitYear(Number(rawYear))) : null;
    // In DR/ES/FR flyers, DD/MM is primary; if a <= 12 and b > 12, it must be MM/DD.
    if (a > 12 && b <= 12) {
      return {
        day: a,
        month: b,
        year,
        invalidCalendar: year !== null ? !makeValidYmd(year, b, a) : !makeValidYmd(2024, b, a),
      };
    }
    if (a <= 12 && b > 12) {
      return {
        day: b,
        month: a,
        year,
        invalidCalendar: year !== null ? !makeValidYmd(year, a, b) : !makeValidYmd(2024, a, b),
      };
    }
    if (a <= 12 && b <= 12) {
      return {
        day: a,
        month: b,
        year,
        numericAmbiguous: a !== b,
        invalidCalendar: year !== null ? !makeValidYmd(year, b, a) : !makeValidYmd(2024, b, a),
      };
    }
    return { day: a, month: b, year, invalidCalendar: true };
  }

  return parseContextualCalendarDate(normText);
}

function nextOccurrenceOfWeekday(todayStr: string, target: FlyerWeekdayKey, strictFuture: boolean): string {
  const todayWd = getWeekdayKey(todayStr)!;
  const todayIdx = WEEKDAY_ORDER.indexOf(todayWd);
  const targetIdx = WEEKDAY_ORDER.indexOf(target);
  let delta = (targetIdx - todayIdx + 7) % 7;
  if (delta === 0 && strictFuture) delta = 7;
  return addDaysToDateStr(todayStr, delta);
}

function computeEndDateForExplicit(
  startYmd: string,
  parsed: ParsedExplicitDate,
  isOvernight: boolean,
): string | null {
  if (parsed.endDay && parsed.endMonth) {
    const startYear = Number(startYmd.slice(0, 4));
    const startMonth = Number(startYmd.slice(5, 7));
    let endYear = parsed.endYear ?? startYear;
    if (!parsed.endYear && parsed.endMonth < startMonth) {
      endYear = startYear + 1;
    }
    const candidate = makeValidYmd(endYear, parsed.endMonth, parsed.endDay);
    if (candidate && candidate >= startYmd) {
      return candidate === startYmd ? null : candidate;
    }
  }
  if (isOvernight) {
    return addDaysToDateStr(startYmd, 1);
  }
  return null;
}

/**
 * Deterministically resolves an event flyer's schedule and date against the Dominican Republic
 * local calendar date (`todayStr`). Never silently moves expired dates to future dates.
 */
export function resolveFlyerDate(input: FlyerDateResolverInput): FlyerDateResolution {
  const todayStr = isValidYmd(input.todayStr) ? input.todayStr : new Date().toISOString().slice(0, 10);
  const todayYear = Number(todayStr.slice(0, 4));
  const rawDateText = typeof input.rawDateText === 'string' && input.rawDateText.trim()
    ? input.rawDateText.trim()
    : null;
  const normText = rawDateText ? normalizeDateTokenText(rawDateText) : '';
  const isOvernight = isOvernightTimeRange(input.startTime, input.endTime);

  const { weekdays: textWeekdays, hasPluralWeekday } = extractWeekdaysFromText(normText);
  const parsedWeekday: FlyerWeekdayKey | null = textWeekdays.length === 1 ? textWeekdays[0] : null;
  const modelRecurringDays = normalizeWeekdayList(input.extractedRecurringDays);
  const relative = normText ? parseRelativeDate(normText) : null;
  const parsedExplicit = normText ? parseExplicitCalendarDate(normText) : null;

  const isDaily = normText ? detectDailyRecurring(normText) : false;
  const hasRecurringCue =
    (normText ? detectRecurringCue(normText, hasPluralWeekday) : false) ||
    input.extractedScheduleType === 'recurring';

  // 1. Recurring schedule (only when no specific single calendar date or relative day is present)
  if (hasRecurringCue && !parsedExplicit && !relative && !isValidYmd(input.extractedDate)) {
    const recurringDays: FlyerWeekdayKey[] = isDaily
      ? [...CANONICAL_WEEKDAY_SORT]
      : textWeekdays.length > 0
        ? textWeekdays
        : modelRecurringDays;

    if (recurringDays.length > 0) {
      return {
        status: 'recurring',
        scheduleType: 'recurring',
        suggestedDate: null,
        endDate: null,
        recurringDays,
        isOvernight,
        needsConfirmation: true,
        reasonCode: 'recurring_detected',
        summary: `Recurring schedule detected (${recurringDays.map((d) => WEEKDAY_NAMES_EN[d]).join(', ')}) — please confirm.`,
        rawDateText,
        parsedWeekday,
        actualWeekday: null,
      };
    }

    return {
      status: 'ambiguous',
      scheduleType: 'recurring',
      suggestedDate: null,
      endDate: null,
      recurringDays: [],
      isOvernight,
      needsConfirmation: true,
      reasonCode: 'recurring_days_missing',
      summary: 'Recurring event mentioned without specific weekdays — please select the days.',
      rawDateText,
      parsedWeekday,
      actualWeekday: null,
    };
  }

  // 2. Invalid explicit calendar date (e.g. Feb 30)
  if (parsedExplicit?.invalidCalendar) {
    return {
      status: 'conflict',
      scheduleType: 'single',
      suggestedDate: null,
      endDate: null,
      recurringDays: [],
      isOvernight,
      needsConfirmation: true,
      reasonCode: 'invalid_calendar_date',
      summary: `The date printed on the flyer ("${rawDateText}") is not a valid calendar date.`,
      rawDateText,
      parsedWeekday,
      actualWeekday: null,
    };
  }

  // 3. Relative date present (e.g. "Hoy — Domingo 27 de diciembre", "Tonight", "Mañana", "Aujourd'hui")
  if (relative) {
    const relativeYmd = addDaysToDateStr(todayStr, relative.offsetDays);
    const relativeWd = getWeekdayKey(relativeYmd);

    // Check consistency with any explicit calendar date also printed on the flyer
    if (parsedExplicit) {
      const relYear = Number(relativeYmd.slice(0, 4));
      const relMonth = Number(relativeYmd.slice(5, 7));
      const relDay = Number(relativeYmd.slice(8, 10));

      // Disambiguate numeric DD/MM vs MM/DD if relative matches one of them
      let expDay = parsedExplicit.day;
      let expMonth = parsedExplicit.month;
      if (parsedExplicit.numericAmbiguous && parsedExplicit.month === relDay && parsedExplicit.day === relMonth) {
        expDay = parsedExplicit.month;
        expMonth = parsedExplicit.day;
      }

      const yearMatches = parsedExplicit.year === null || parsedExplicit.year === relYear;
      const dateMatchesRelative = yearMatches && expMonth === relMonth && expDay === relDay;

      if (!dateMatchesRelative) {
        // Explicit date disagrees with relative cue ("Hoy — 28 de diciembre" uploaded on Dec 27)
        const fallbackYear = parsedExplicit.year ?? relYear;
        const explicitYmd = makeValidYmd(fallbackYear, expMonth, expDay) ?? relativeYmd;
        const actualWd = getWeekdayKey(explicitYmd);
        return {
          status: 'conflict',
          scheduleType: 'single',
          suggestedDate: explicitYmd,
          endDate: computeEndDateForExplicit(explicitYmd, parsedExplicit, isOvernight),
          recurringDays: [],
          isOvernight,
          needsConfirmation: true,
          reasonCode: 'relative_mismatch',
          summary: `Relative date ("${relative.label}" = ${relativeYmd}) conflicts with printed date ("${rawDateText}"). Please confirm the exact date.`,
          rawDateText,
          parsedWeekday,
          actualWeekday: actualWd,
        };
      }
    }

    // Check consistency with any weekday printed on the flyer
    if (parsedWeekday && relativeWd && parsedWeekday !== relativeWd) {
      return {
        status: 'conflict',
        scheduleType: 'single',
        suggestedDate: relativeYmd,
        endDate: parsedExplicit
          ? computeEndDateForExplicit(relativeYmd, parsedExplicit, isOvernight)
          : isOvernight
            ? addDaysToDateStr(relativeYmd, 1)
            : null,
        recurringDays: [],
        isOvernight,
        needsConfirmation: true,
        reasonCode: 'weekday_mismatch',
        summary: `Flyer says ${WEEKDAY_NAMES_EN[parsedWeekday]}, but ${relativeYmd} is ${WEEKDAY_NAMES_EN[relativeWd]}. Please verify the date.`,
        rawDateText,
        parsedWeekday,
        actualWeekday: relativeWd,
      };
    }

    return {
      status: 'inferred_relative',
      scheduleType: 'single',
      suggestedDate: relativeYmd,
      endDate: parsedExplicit
        ? computeEndDateForExplicit(relativeYmd, parsedExplicit, isOvernight)
        : isOvernight
          ? addDaysToDateStr(relativeYmd, 1)
          : null,
      recurringDays: [],
      isOvernight,
      needsConfirmation: true,
      reasonCode: 'relative_confirmed',
      summary: `Suggested ${relativeYmd} from "${rawDateText}" — please confirm.`,
      rawDateText,
      parsedWeekday,
      actualWeekday: relativeWd,
    };
  }

  // 4. Explicit date with explicit year (from rawDateText OR verified model extractedDate when rawDateText absent)
  if (parsedExplicit && parsedExplicit.year !== null) {
    let day = parsedExplicit.day;
    let month = parsedExplicit.month;
    let numericAmbiguous = Boolean(parsedExplicit.numericAmbiguous);

    // If numeric DD/MM/YYYY vs MM/DD/YYYY is ambiguous, try disambiguating using printed weekday
    if (numericAmbiguous && parsedWeekday) {
      const dmyCandidate = makeValidYmd(parsedExplicit.year, month, day);
      const mdyCandidate = makeValidYmd(parsedExplicit.year, day, month);
      const dmyMatches = dmyCandidate && getWeekdayKey(dmyCandidate) === parsedWeekday;
      const mdyMatches = mdyCandidate && getWeekdayKey(mdyCandidate) === parsedWeekday;
      if (mdyMatches && !dmyMatches) {
        day = parsedExplicit.month;
        month = parsedExplicit.day;
        numericAmbiguous = false;
      } else if (dmyMatches && !mdyMatches) {
        numericAmbiguous = false;
      }
    }

    const ymd = makeValidYmd(parsedExplicit.year, month, day);
    if (!ymd) {
      return {
        status: 'conflict',
        scheduleType: 'single',
        suggestedDate: null,
        endDate: null,
        recurringDays: [],
        isOvernight,
        needsConfirmation: true,
        reasonCode: 'invalid_calendar_date',
        summary: `The date printed on the flyer ("${rawDateText}") is not a valid calendar date.`,
        rawDateText,
        parsedWeekday,
        actualWeekday: null,
      };
    }

    const actualWd = getWeekdayKey(ymd);
    const endDate = computeEndDateForExplicit(ymd, parsedExplicit, isOvernight);

    if (parsedWeekday && actualWd && parsedWeekday !== actualWd) {
      return {
        status: 'conflict',
        scheduleType: 'single',
        suggestedDate: ymd,
        endDate,
        recurringDays: [],
        isOvernight,
        needsConfirmation: true,
        reasonCode: 'weekday_mismatch',
        summary: `Flyer states ${WEEKDAY_NAMES_EN[parsedWeekday]}, but ${ymd} falls on ${WEEKDAY_NAMES_EN[actualWd]}. Please confirm the date.`,
        rawDateText,
        parsedWeekday,
        actualWeekday: actualWd,
      };
    }

    if (ymd < todayStr) {
      return {
        status: 'expired',
        scheduleType: 'single',
        suggestedDate: ymd,
        endDate,
        recurringDays: [],
        isOvernight,
        needsConfirmation: true,
        reasonCode: 'date_expired',
        summary: `Flyer date (${ymd}) is in the past and was not automatically changed.`,
        rawDateText,
        parsedWeekday,
        actualWeekday: actualWd,
      };
    }

    if (numericAmbiguous) {
      return {
        status: 'ambiguous',
        scheduleType: 'single',
        suggestedDate: ymd,
        endDate,
        recurringDays: [],
        isOvernight,
        needsConfirmation: true,
        reasonCode: 'numeric_format_ambiguous',
        summary: `Numeric date "${rawDateText}" could be read as DD/MM or MM/DD — please confirm ${ymd}.`,
        rawDateText,
        parsedWeekday,
        actualWeekday: actualWd,
      };
    }

    return {
      status: 'exact',
      scheduleType: 'single',
      suggestedDate: ymd,
      endDate,
      recurringDays: [],
      isOvernight,
      needsConfirmation: false,
      reasonCode: 'exact_match',
      summary: `Date ${ymd} confirmed directly from flyer.`,
      rawDateText,
      parsedWeekday,
      actualWeekday: actualWd,
    };
  }

  // 5. Explicit day + month WITHOUT year → deterministic year inference (never silently push expired dates forward!)
  if (parsedExplicit && parsedExplicit.year === null) {
    const candidateYears = [todayYear - 1, todayYear, todayYear + 1];

    // Helper to resolve candidate dates for a given (day, month) pair
    const evaluateCandidates = (day: number, month: number) =>
      candidateYears
        .map((year) => {
          const ymd = makeValidYmd(year, month, day);
          if (!ymd) return null;
          return {
            year,
            ymd,
            delta: diffCalendarDays(todayStr, ymd),
            weekday: getWeekdayKey(ymd)!,
          };
        })
        .filter((c): c is NonNullable<typeof c> => c !== null);

    let day = parsedExplicit.day;
    let month = parsedExplicit.month;
    let numericAmbiguous = Boolean(parsedExplicit.numericAmbiguous);
    let candidates = evaluateCandidates(day, month);

    // If numeric DD/MM is ambiguous and weekday is present, check if MM/DD matches weekday better
    if (numericAmbiguous && parsedWeekday) {
      const dmyMatch = candidates.find((c) => c.weekday === parsedWeekday && c.delta >= -RECENT_EXPIRED_WINDOW_DAYS);
      const altCandidates = evaluateCandidates(parsedExplicit.month, parsedExplicit.day);
      const mdyMatch = altCandidates.find((c) => c.weekday === parsedWeekday && c.delta >= -RECENT_EXPIRED_WINDOW_DAYS);
      if (mdyMatch && !dmyMatch) {
        day = parsedExplicit.month;
        month = parsedExplicit.day;
        candidates = altCandidates;
        numericAmbiguous = false;
      } else if (dmyMatch && !mdyMatch) {
        numericAmbiguous = false;
      }
    }

    // 5a. Weekday is present on the flyer: cross-check calendar years against the weekday
    if (parsedWeekday) {
      // Prefer a match within [-45 days .. +365 days] sorted by closest to today (favoring recent past over +1yr if expired!)
      const weekdayMatches = candidates
        .filter((c) => c.weekday === parsedWeekday)
        .sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta));

      const recentExpiredMatch = weekdayMatches.find(
        (c) => c.delta < 0 && c.delta >= -RECENT_EXPIRED_WINDOW_DAYS,
      );
      const upcomingMatch = weekdayMatches.find((c) => c.delta >= 0 && c.delta <= 366);
      const olderExpiredMatch = weekdayMatches.find((c) => c.delta < 0);

      // If a matching weekday fell in the recent past (<=45 days ago), DO NOT move it to the future!
      if (recentExpiredMatch) {
        return {
          status: 'expired',
          scheduleType: 'single',
          suggestedDate: recentExpiredMatch.ymd,
          endDate: computeEndDateForExplicit(recentExpiredMatch.ymd, parsedExplicit, isOvernight),
          recurringDays: [],
          isOvernight,
          needsConfirmation: true,
          reasonCode: 'date_expired',
          summary: `"${rawDateText}" matches past date ${recentExpiredMatch.ymd} (${WEEKDAY_NAMES_EN[recentExpiredMatch.weekday]}) and was not moved forward.`,
          rawDateText,
          parsedWeekday,
          actualWeekday: recentExpiredMatch.weekday,
        };
      }

      if (upcomingMatch) {
        const isYearTransition = upcomingMatch.year !== todayYear;
        return {
          status: numericAmbiguous ? 'ambiguous' : 'inferred_year',
          scheduleType: 'single',
          suggestedDate: upcomingMatch.ymd,
          endDate: computeEndDateForExplicit(upcomingMatch.ymd, parsedExplicit, isOvernight),
          recurringDays: [],
          isOvernight,
          needsConfirmation: true,
          reasonCode: numericAmbiguous
            ? 'numeric_format_ambiguous'
            : isYearTransition
              ? 'year_transition_inferred'
              : 'year_inferred',
          summary: isYearTransition
            ? `Year missing on flyer; suggested ${upcomingMatch.ymd} (${WEEKDAY_NAMES_EN[upcomingMatch.weekday]}) across year boundary — please confirm.`
            : `Year missing on flyer; suggested ${upcomingMatch.ymd} (${WEEKDAY_NAMES_EN[upcomingMatch.weekday]}) — please confirm.`,
          rawDateText,
          parsedWeekday,
          actualWeekday: upcomingMatch.weekday,
        };
      }

      if (olderExpiredMatch && !upcomingMatch) {
        return {
          status: 'expired',
          scheduleType: 'single',
          suggestedDate: olderExpiredMatch.ymd,
          endDate: computeEndDateForExplicit(olderExpiredMatch.ymd, parsedExplicit, isOvernight),
          recurringDays: [],
          isOvernight,
          needsConfirmation: true,
          reasonCode: 'date_expired',
          summary: `"${rawDateText}" only matches past date ${olderExpiredMatch.ymd} — please confirm or enter the correct year.`,
          rawDateText,
          parsedWeekday,
          actualWeekday: olderExpiredMatch.weekday,
        };
      }

      // Weekday does NOT match any candidate year in [todayYear-1, todayYear, todayYear+1] → conflict!
      const nearest =
        candidates.find((c) => c.delta >= -RECENT_EXPIRED_WINDOW_DAYS && c.delta <= 330) ??
        candidates.find((c) => c.year === todayYear) ??
        candidates[0];
      return {
        status: 'conflict',
        scheduleType: 'single',
        suggestedDate: nearest?.ymd ?? null,
        endDate: nearest ? computeEndDateForExplicit(nearest.ymd, parsedExplicit, isOvernight) : null,
        recurringDays: [],
        isOvernight,
        needsConfirmation: true,
        reasonCode: 'weekday_mismatch',
        summary: nearest
          ? `Flyer says ${WEEKDAY_NAMES_EN[parsedWeekday]}, but ${nearest.ymd} is ${WEEKDAY_NAMES_EN[nearest.weekday]}. Please verify the date.`
          : `Weekday and date on flyer ("${rawDateText}") do not match.`,
        rawDateText,
        parsedWeekday,
        actualWeekday: nearest?.weekday ?? null,
      };
    }

    // 5b. No weekday printed on flyer, only day + month (year missing)
    const currentYearCand = candidates.find((c) => c.year === todayYear);
    const nextYearCand = candidates.find((c) => c.year === todayYear + 1);

    if (currentYearCand && currentYearCand.delta >= 0) {
      return {
        status: numericAmbiguous ? 'ambiguous' : 'inferred_year',
        scheduleType: 'single',
        suggestedDate: currentYearCand.ymd,
        endDate: computeEndDateForExplicit(currentYearCand.ymd, parsedExplicit, isOvernight),
        recurringDays: [],
        isOvernight,
        needsConfirmation: true,
        reasonCode: numericAmbiguous ? 'numeric_format_ambiguous' : 'year_inferred',
        summary: numericAmbiguous
          ? `Numeric date "${rawDateText}" is ambiguous — suggested ${currentYearCand.ymd}, please confirm.`
          : `Year missing on flyer; suggested ${currentYearCand.ymd} — please confirm.`,
        rawDateText,
        parsedWeekday: null,
        actualWeekday: currentYearCand.weekday,
      };
    }

    if (currentYearCand && currentYearCand.delta >= -RECENT_EXPIRED_WINDOW_DAYS && currentYearCand.delta < 0) {
      // Recently passed in current year — NEVER silently bump forward to next year!
      return {
        status: 'expired',
        scheduleType: 'single',
        suggestedDate: currentYearCand.ymd,
        endDate: computeEndDateForExplicit(currentYearCand.ymd, parsedExplicit, isOvernight),
        recurringDays: [],
        isOvernight,
        needsConfirmation: true,
        reasonCode: 'date_expired',
        summary: `Flyer date ("${rawDateText}") appears to have passed (${currentYearCand.ymd}) and was not moved to next year.`,
        rawDateText,
        parsedWeekday: null,
        actualWeekday: currentYearCand.weekday,
      };
    }

    // Natural year-transition window (e.g. Dec 2026 uploading a Jan–May 2027 flyer)
    if (nextYearCand && nextYearCand.delta >= 0 && nextYearCand.delta <= 180) {
      return {
        status: numericAmbiguous ? 'ambiguous' : 'inferred_year',
        scheduleType: 'single',
        suggestedDate: nextYearCand.ymd,
        endDate: computeEndDateForExplicit(nextYearCand.ymd, parsedExplicit, isOvernight),
        recurringDays: [],
        isOvernight,
        needsConfirmation: true,
        reasonCode: numericAmbiguous ? 'numeric_format_ambiguous' : 'year_transition_inferred',
        summary: `Year missing on flyer; suggested ${nextYearCand.ymd} across year boundary — please confirm.`,
        rawDateText,
        parsedWeekday: null,
        actualWeekday: nextYearCand.weekday,
      };
    }

    // Far-past in current year AND > 6 months away in next year → genuinely ambiguous without a year or weekday
    return {
      status: 'ambiguous',
      scheduleType: 'single',
      suggestedDate: null,
      endDate: null,
      recurringDays: [],
      isOvernight,
      needsConfirmation: true,
      reasonCode: 'date_ambiguous',
      summary: `Flyer date ("${rawDateText}") is missing the year and could refer to a past or future year — please select the exact date.`,
      rawDateText,
      parsedWeekday: null,
      actualWeekday: null,
    };
  }

  // 6. Model returned a valid YYYY-MM-DD `extractedDate` even if rawDateText didn't parse explicitly
  if (isValidYmd(input.extractedDate)) {
    const ymd = input.extractedDate;
    const actualWd = getWeekdayKey(ymd);
    const endDate = isValidYmd(input.extractedEndDate) && input.extractedEndDate > ymd
      ? input.extractedEndDate
      : isOvernight
        ? addDaysToDateStr(ymd, 1)
        : null;

    if (parsedWeekday && actualWd && parsedWeekday !== actualWd) {
      return {
        status: 'conflict',
        scheduleType: 'single',
        suggestedDate: ymd,
        endDate,
        recurringDays: [],
        isOvernight,
        needsConfirmation: true,
        reasonCode: 'weekday_mismatch',
        summary: `Flyer states ${WEEKDAY_NAMES_EN[parsedWeekday]}, but ${ymd} falls on ${WEEKDAY_NAMES_EN[actualWd]}. Please confirm the date.`,
        rawDateText,
        parsedWeekday,
        actualWeekday: actualWd,
      };
    }

    if (ymd < todayStr) {
      return {
        status: 'expired',
        scheduleType: 'single',
        suggestedDate: ymd,
        endDate,
        recurringDays: [],
        isOvernight,
        needsConfirmation: true,
        reasonCode: 'date_expired',
        summary: `Flyer date (${ymd}) is in the past and was not automatically changed.`,
        rawDateText,
        parsedWeekday,
        actualWeekday: actualWd,
      };
    }

    return {
      status: 'exact',
      scheduleType: 'single',
      suggestedDate: ymd,
      endDate,
      recurringDays: [],
      isOvernight,
      needsConfirmation: false,
      reasonCode: 'exact_match',
      summary: `Date ${ymd} confirmed from flyer.`,
      rawDateText,
      parsedWeekday,
      actualWeekday: actualWd,
    };
  }

  // 7. Only a weekday printed (e.g. "This Friday", "Próximo sábado", "Ce vendredi", or bare "Saturday")
  if (parsedWeekday) {
    const strictFuture = /\b(?:next|proximo|proxima|prochain|prochaine)\b/.test(normText);
    const suggested = nextOccurrenceOfWeekday(todayStr, parsedWeekday, strictFuture);
    return {
      status: 'inferred_relative',
      scheduleType: 'single',
      suggestedDate: suggested,
      endDate: isOvernight ? addDaysToDateStr(suggested, 1) : null,
      recurringDays: [],
      isOvernight,
      needsConfirmation: true,
      reasonCode: 'relative_confirmed',
      summary: `Only weekday ("${rawDateText}") was found; suggested ${suggested} (${WEEKDAY_NAMES_EN[parsedWeekday]}) — please confirm.`,
      rawDateText,
      parsedWeekday,
      actualWeekday: parsedWeekday,
    };
  }

  // 8. Missing date
  return {
    status: 'missing',
    scheduleType: 'single',
    suggestedDate: null,
    endDate: null,
    recurringDays: [],
    isOvernight,
    needsConfirmation: true,
    reasonCode: 'date_missing',
    summary: 'No event date was found on the flyer — please select the date.',
    rawDateText,
    parsedWeekday: null,
    actualWeekday: null,
  };
}
