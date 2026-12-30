import { describe, expect, it } from 'vitest';
import { resolveFlyerDate } from './flyer-date-resolver';

describe('Contextual Date Resolution (Quick Post Intelligence)', () => {
  it('resolves "Last Day of 2026" to 2026-12-31', () => {
    const res = resolveFlyerDate({
      rawDateText: 'Last Day of 2026',
      todayStr: '2026-12-30',
    });
    expect(res.suggestedDate).toBe('2026-12-31');
    expect(res.status).toBe('exact');
  });

  it('resolves Spanish and French New Year Eve contextual phrases with year', () => {
    const es = resolveFlyerDate({
      rawDateText: 'Fin de Año 2026 — Nochevieja',
      todayStr: '2026-12-30',
    });
    expect(es.suggestedDate).toBe('2026-12-31');

    const fr = resolveFlyerDate({
      rawDateText: 'Dernier jour de 2026 · Réveillon',
      todayStr: '2026-12-30',
    });
    expect(fr.suggestedDate).toBe('2026-12-31');
  });

  it('resolves "Last Day of the Year" without explicit year and flags for confirmation', () => {
    const res = resolveFlyerDate({
      rawDateText: 'Last Day of the Year',
      todayStr: '2026-12-30',
    });
    expect(res.suggestedDate).toBe('2026-12-31');
    expect(res.needsConfirmation).toBe(true);
    expect(res.status).toBe('inferred_year');
  });

  it('resolves "New Year\'s Day 2027" to 2027-01-01', () => {
    const res = resolveFlyerDate({
      rawDateText: "New Year's Day 2027",
      todayStr: '2026-12-30',
    });
    expect(res.suggestedDate).toBe('2027-01-01');
  });
});
