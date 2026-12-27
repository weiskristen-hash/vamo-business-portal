import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { QuickPostComponent, QuickPostSelection, normalizeDuplicateTitle } from './quick-post.component';
import { AuthService } from '../../../core/services/auth.service';
import { BusinessService } from '../../../core/services/business.service';
import { PublishingAccessService } from '../../../core/services/publishing-access.service';
import { I18nService } from '../../../core/i18n/i18n.service';

describe('QuickPostComponent', () => {
  let fixture: ComponentFixture<QuickPostComponent>;
  let component: QuickPostComponent;
  let authSpy: any;
  let businessSpy: any;
  let publishingAccessSpy: any;
  let i18n: I18nService;

  const sampleDetails = {
    isEvent: true,
    name: 'Noche de Salsa en Vivo',
    description: 'Música en vivo y clases de salsa frente al mar.',
    category: 'live' as const,
    startDate: '2027-02-14',
    startTime: '20:00',
    endTime: '23:30',
    priceType: 'paid' as const,
    price: 500,
    currency: 'DOP' as const,
    priceUnit: 'per_person' as const,
    venueText: 'Playa Las Ballenas, Las Terrenas',
    uncertainFields: ['endTime' as const],
    notes: 'End time was partially obscured.',
  };

  const makeJpgFile = (name = 'flyer.jpg') =>
    new File([new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1])], name, {
      type: 'image/jpeg',
    });

  beforeEach(async () => {
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:http://localhost/mock-flyer');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    authSpy = {
      currentUser: {
        id: 'user-1',
        email: 'pilot@vamo.do',
        provider_link: { id: 'prov-pilot-1', name: 'Pilot Beach Club' },
      },
      getToken: vi.fn().mockResolvedValue('staging-jwt'),
    };
    businessSpy = {
      getEventsForProvider: vi.fn().mockResolvedValue([]),
    };
    publishingAccessSpy = {
      check: vi.fn().mockResolvedValue({ allowed: true, usesAddonSlot: false }),
    };

    await TestBed.configureTestingModule({
      imports: [QuickPostComponent],
      providers: [
        I18nService,
        { provide: AuthService, useValue: authSpy },
        { provide: BusinessService, useValue: businessSpy },
        { provide: PublishingAccessService, useValue: publishingAccessSpy },
      ],
    }).compileComponents();

    i18n = TestBed.inject(I18nService);
    i18n.setLang('en');

    fixture = TestBed.createComponent(QuickPostComponent);
    component = fixture.componentInstance;
    component.today = '2026-12-27';
    component.providerName = 'Pilot Beach Club';
    fixture.detectChanges();
  });

  it('normalizes accents, case, and punctuation for duplicate detection', () => {
    expect(normalizeDuplicateTitle('  Noche de Música & Salsa!!  ')).toBe('noche de musica salsa');
    expect(normalizeDuplicateTitle('Noche de Musica Salsa')).toBe('noche de musica salsa');
  });

  it('rejects spoofed MIME signatures and oversized files before any network call', async () => {
    const fakeJpg = new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])], 'bad.jpg', {
      type: 'image/jpeg',
    });
    await component.selectFile(fakeJpg);
    expect(component.file).toBeNull();
    expect(component.error).toContain('JPG, PNG, or WebP');

    const huge = new File([new Uint8Array(9 * 1024 * 1024)], 'huge.jpg', { type: 'image/jpeg' });
    await component.selectFile(huge);
    expect(component.file).toBeNull();
    expect(component.error).toContain('8 MB');
  });

  it('blocks duplicate active/draft posts scoped to the provider while ignoring archived posts', async () => {
    const original = makeJpgFile();
    component.file = original;
    component.details = { ...sampleDetails };
    component.confirmed = true;

    businessSpy.getEventsForProvider.mockResolvedValueOnce([
      { id: 'ev-dup', name: 'Noche de Salsa en Vivo!', startDate: '2027-02-14', status: 'published' },
    ]);

    const emitted: QuickPostSelection[] = [];
    component.selected.subscribe((s) => emitted.push(s));

    await component.apply();
    expect(emitted.length).toBe(0);
    expect(component.error).toContain('Noche de Salsa en Vivo!');

    // Archived event with same name/date does not block
    businessSpy.getEventsForProvider.mockResolvedValueOnce([
      { id: 'ev-old', name: 'Noche de Salsa en Vivo', startDate: '2027-02-14', status: 'archived' },
    ]);
    await component.apply();
    expect(emitted.length).toBe(1);
    expect(emitted[0].originalFile).toBe(original);
  });

  it('preserves original file when applying a manual crop from ImageEditorComponent', () => {
    const original = makeJpgFile('poster.jpg');
    const cropped = new File(['cropped-bytes'], 'poster-square.jpg', { type: 'image/jpeg' });
    component.file = original;

    component.onCropApplied({ file: cropped, mode: 'crop' });
    expect(component.imageMode).toBe('manual_crop');
    expect(component.activeOutputFile).toBe(cropped);
    expect(component.file).toBe(original);

    // Switching back to full preserves original/detail
    component.onCropApplied({ file: original, mode: 'full' });
    expect(component.imageMode).toBe('full_optimized');
  });

  it('surfaces distinct localized error messages for 403 pilot, 429 rate-limit, and 401 auth errors', async () => {
    component.file = makeJpgFile();
    component.consent = true;

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'not_in_pilot' }), { status: 403 }));
    await component.analyze();
    expect(component.error).toContain('pilot');

    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429 }));
    await component.analyze();
    expect(component.error).toContain('wait a minute');

    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'authentication_required' }), { status: 401 }));
    await component.analyze();
    expect(component.error).toContain('expired');

    fetchSpy.mockRestore();
  });

  it('flags missing and uncertain fields and shows advisory quota warning without blocking form handoff', async () => {
    publishingAccessSpy.check.mockResolvedValueOnce({ allowed: false, reason: 'quota' });
    await component.selectFile(makeJpgFile());
    expect(component.quotaWarning).toBe('quota');

    component.details = {
      ...sampleDetails,
      startDate: null,
      uncertainFields: ['startDate', 'venueText'],
    };
    expect(component.isMissing('startDate')).toBe(true);
    expect(component.isUncertain('venueText')).toBe(true);
    expect(component.hasUncertainOrMissing).toBe(true);
  });
});
