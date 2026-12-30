import { describe, it, expect } from 'vitest';
import { resolveFlyerDate, getWeekdayKey, isOvernightTimeRange } from './flyer-date-resolver';

describe('resolveFlyerDate (deterministic multilingual DR date resolution)', () => {
  // Reference date: Sunday, December 27, 2026 (DR local date)
  const TODAY = '2026-12-27';

  it('passes the exact acceptance example: "Hoy — Domingo 27 de diciembre — Desde las 18:00h" on 2026-12-27', () => {
    const res = resolveFlyerDate({
      rawDateText: 'Hoy — Domingo 27 de diciembre — Desde las 18:00h',
      extractedDate: null,
      startTime: '18:00',
      endTime: null,
      todayStr: TODAY,
    });
    expect(res.status).toBe('inferred_relative');
    expect(res.scheduleType).toBe('single');
    expect(res.suggestedDate).toBe('2026-12-27');
    expect(res.parsedWeekday).toBe('sun');
    expect(res.actualWeekday).toBe('sun');
    expect(res.needsConfirmation).toBe(true);
    expect(res.isOvernight).toBe(false);
  });

  it('resolves English, Spanish, and French relative dates (Today, Tonight, Tomorrow, Hoy, Mañana, Aujourd’hui, Demain)', () => {
    expect(
      resolveFlyerDate({ rawDateText: 'Tonight at 8 PM', todayStr: TODAY }).suggestedDate,
    ).toBe('2026-12-27');
    expect(
      resolveFlyerDate({ rawDateText: 'Tomorrow — Dec 28', todayStr: TODAY }).suggestedDate,
    ).toBe('2026-12-28');
    expect(
      resolveFlyerDate({ rawDateText: 'Mañana lunes 28 de diciembre', todayStr: TODAY }).suggestedDate,
    ).toBe('2026-12-28');
    expect(
      resolveFlyerDate({ rawDateText: "Aujourd'hui dès 19h", todayStr: TODAY }).suggestedDate,
    ).toBe('2026-12-27');
    expect(
      resolveFlyerDate({ rawDateText: 'Demain soir · 28 décembre', todayStr: TODAY }).suggestedDate,
    ).toBe('2026-12-28');
  });

  it('handles year transitions when year is missing (Dec 27, 2026 -> Jan 8, 2027)', () => {
    const res = resolveFlyerDate({
      rawDateText: 'Viernes 8 de enero',
      todayStr: TODAY,
    });
    expect(res.status).toBe('inferred_year');
    expect(res.suggestedDate).toBe('2027-01-08');
    expect(res.actualWeekday).toBe('fri');
    expect(res.reasonCode).toBe('year_transition_inferred');
    expect(res.needsConfirmation).toBe(true);

    const frNoWeekday = resolveFlyerDate({
      rawDateText: '15 janvier',
      todayStr: TODAY,
    });
    expect(frNoWeekday.status).toBe('inferred_year');
    expect(frNoWeekday.suggestedDate).toBe('2027-01-15');
    expect(frNoWeekday.needsConfirmation).toBe(true);
  });

  it('NEVER silently changes recently expired dates to future dates (with or without year)', () => {
    // Explicit past year
    const explicitPast = resolveFlyerDate({
      rawDateText: '15 de noviembre de 2025',
      extractedDate: '2025-11-15',
      todayStr: TODAY,
    });
    expect(explicitPast.status).toBe('expired');
    expect(explicitPast.suggestedDate).toBe('2025-11-15');
    expect(explicitPast.needsConfirmation).toBe(true);

    // Missing year, 7 days ago, with matching weekday (Sunday Dec 20, 2026)
    const missingYearRecentWithWd = resolveFlyerDate({
      rawDateText: 'Domingo 20 de diciembre',
      todayStr: TODAY,
    });
    expect(missingYearRecentWithWd.status).toBe('expired');
    expect(missingYearRecentWithWd.suggestedDate).toBe('2026-12-20');
    expect(missingYearRecentWithWd.needsConfirmation).toBe(true);

    // Missing year, 7 days ago, without weekday
    const missingYearRecent = resolveFlyerDate({
      rawDateText: 'December 20',
      todayStr: TODAY,
    });
    expect(missingYearRecent.status).toBe('expired');
    expect(missingYearRecent.suggestedDate).toBe('2026-12-20');
    expect(missingYearRecent.needsConfirmation).toBe(true);
  });

  it('flags weekday vs. calendar date conflicts clearly', () => {
    // 2027-01-08 is Friday, not Saturday
    const conflictExplicit = resolveFlyerDate({
      rawDateText: 'Saturday, January 8, 2027',
      todayStr: TODAY,
    });
    expect(conflictExplicit.status).toBe('conflict');
    expect(conflictExplicit.reasonCode).toBe('weekday_mismatch');
    expect(conflictExplicit.parsedWeekday).toBe('sat');
    expect(conflictExplicit.actualWeekday).toBe('fri');
    expect(conflictExplicit.needsConfirmation).toBe(true);

    // Relative vs explicit date conflict ("Hoy — 28 de diciembre" uploaded on Dec 27)
    const conflictRelative = resolveFlyerDate({
      rawDateText: 'Hoy — Lunes 28 de diciembre',
      todayStr: TODAY,
    });
    expect(conflictRelative.status).toBe('conflict');
    expect(conflictRelative.reasonCode).toBe('relative_mismatch');
    expect(conflictRelative.needsConfirmation).toBe(true);
  });

  it('handles overnight events by computing endDate = startDate + 1 day', () => {
    expect(isOvernightTimeRange('22:00', '02:00')).toBe(true);
    expect(isOvernightTimeRange('18:00', '23:00')).toBe(false);

    const res = resolveFlyerDate({
      rawDateText: '31 de diciembre de 2026',
      startTime: '22:00',
      endTime: '03:00',
      todayStr: TODAY,
    });
    expect(res.status).toBe('exact');
    expect(res.suggestedDate).toBe('2026-12-31');
    expect(res.endDate).toBe('2027-01-01');
    expect(res.isOvernight).toBe(true);
    expect(res.needsConfirmation).toBe(false);
  });

  it('handles explicit multi-day ranges across year boundary', () => {
    const res = resolveFlyerDate({
      rawDateText: 'Dec 31 - Jan 2',
      todayStr: TODAY,
    });
    expect(res.suggestedDate).toBe('2026-12-31');
    expect(res.endDate).toBe('2027-01-02');
    expect(res.status).toBe('inferred_year');
    expect(res.needsConfirmation).toBe(true);
  });

  it('detects recurring events in EN, ES, and FR', () => {
    const en = resolveFlyerDate({ rawDateText: 'Every Friday & Saturday', todayStr: TODAY });
    expect(en.status).toBe('recurring');
    expect(en.scheduleType).toBe('recurring');
    expect(en.recurringDays).toEqual(['fri', 'sat']);
    expect(en.needsConfirmation).toBe(true);

    const es = resolveFlyerDate({ rawDateText: 'Todos los miércoles y domingos', todayStr: TODAY });
    expect(es.status).toBe('recurring');
    expect(es.recurringDays).toEqual(['wed', 'sun']);

    const fr = resolveFlyerDate({ rawDateText: 'Chaque jeudi', todayStr: TODAY });
    expect(fr.status).toBe('recurring');
    expect(fr.recurringDays).toEqual(['thu']);

    const daily = resolveFlyerDate({ rawDateText: 'Todos los días', todayStr: TODAY });
    expect(daily.status).toBe('recurring');
    expect(daily.recurringDays).toEqual(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
  });

  it('flags ambiguous numeric DD/MM dates and ambiguous far-away missing-year dates', () => {
    const numAmbiguous = resolveFlyerDate({ rawDateText: '05/06/2027', todayStr: TODAY });
    expect(numAmbiguous.status).toBe('ambiguous');
    expect(numAmbiguous.reasonCode).toBe('numeric_format_ambiguous');
    expect(numAmbiguous.needsConfirmation).toBe(true);

    // Disambiguated when weekday matches: 2027-06-05 is Saturday!
    expect(getWeekdayKey('2027-06-05')).toBe('sat');
    const numDisambiguated = resolveFlyerDate({ rawDateText: 'Saturday 05/06/2027', todayStr: TODAY });
    expect(numDisambiguated.status).toBe('exact');
    expect(numDisambiguated.suggestedDate).toBe('2027-06-05');
    expect(numDisambiguated.needsConfirmation).toBe(false);

    // Missing year > 45 days in past AND > 180 days in future (e.g. August 5 when today is Dec 27)
    const farAmbiguous = resolveFlyerDate({ rawDateText: '5 de agosto', todayStr: TODAY });
    expect(farAmbiguous.status).toBe('ambiguous');
    expect(farAmbiguous.suggestedDate).toBeNull();
    expect(farAmbiguous.needsConfirmation).toBe(true);
  });

  it('handles exact future dates cleanly without requiring extra date confirmation', () => {
    const exact = resolveFlyerDate({
      rawDateText: 'Sábado 16 de enero de 2027',
      todayStr: TODAY,
    });
    expect(exact.status).toBe('exact');
    expect(exact.suggestedDate).toBe('2027-01-16');
    expect(exact.actualWeekday).toBe('sat');
    expect(exact.needsConfirmation).toBe(false);
  });

  it('flags missing dates cleanly', () => {
    const missing = resolveFlyerDate({ rawDateText: null, extractedDate: null, todayStr: TODAY });
    expect(missing.status).toBe('missing');
    expect(missing.suggestedDate).toBeNull();
    expect(missing.needsConfirmation).toBe(true);
  });
});
