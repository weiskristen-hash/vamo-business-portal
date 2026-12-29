import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  QuickPostComponent,
  QuickPostImageUpdate,
  QuickPostSelection,
  normalizeDuplicateTitle,
} from './quick-post.component';
import { AuthService } from '../../../core/services/auth.service';
import { BusinessService } from '../../../core/services/business.service';
import { PublishingAccessService } from '../../../core/services/publishing-access.service';
import { I18nService } from '../../../core/i18n/i18n.service';

describe('QuickPostComponent (direct form auto-populate flow)', () => {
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
    rawDateText: 'Hoy — Domingo 27 de diciembre — Desde las 18:00h',
    startDate: '2026-12-27',
    endDate: null,
    scheduleType: 'single' as const,
    recurringDays: [],
    startTime: '18:00',
    endTime: null,
    priceType: 'paid' as const,
    price: 500,
    currency: 'DOP' as const,
    priceUnit: 'per_person' as const,
    venueText: 'Playa Las Ballenas, Las Terrenas',
    uncertainFields: ['startDate' as const],
    notes: null,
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

  it('directly emits selected upon successful extraction with NO intermediate approval screen', async () => {
    const original = makeJpgFile('1000246084.jpg');
    component.file = original;
    component.consent = true;

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ details: sampleDetails, meta: { model: 'gpt-4.1-mini', processingMs: 1200 } }), {
        status: 200,
      }),
    );

    const emitted: QuickPostSelection[] = [];
    component.selected.subscribe((s) => emitted.push(s));

    await component.analyze();
    fixture.detectChanges();

    expect(emitted.length).toBe(1);
    expect(emitted[0].originalFile).toBe(original);
    expect(emitted[0].details.name).toBe('Noche de Salsa en Vivo');
    expect(emitted[0].duplicateWarning).toBeNull();
    expect(component.applied).toBe(true);

    // Ensure no raw filename or technical model/cost clutter is rendered in the DOM
    const domText = fixture.nativeElement.textContent || '';
    expect(domText).not.toContain('1000246084.jpg');
    expect(domText).not.toContain('gpt-4.1-mini');

    fetchSpy.mockRestore();
  });

  it('attaches duplicateWarning for matching active/draft posts while ignoring archived posts', async () => {
    const original = makeJpgFile();
    component.file = original;
    component.consent = true;

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ details: sampleDetails }), { status: 200 }));
    businessSpy.getEventsForProvider.mockResolvedValueOnce([
      { id: 'ev-dup', name: 'Noche de Salsa en Vivo!', startDate: '2026-12-27', status: 'published' },
    ]);

    const emitted: QuickPostSelection[] = [];
    component.selected.subscribe((s) => emitted.push(s));

    await component.analyze();
    expect(emitted.length).toBe(1);
    expect(emitted[0].duplicateWarning).toContain('Noche de Salsa en Vivo!');

    // Archived event with same name/date does not trigger warning
    component.applied = false;
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ details: sampleDetails }), { status: 200 }));
    businessSpy.getEventsForProvider.mockResolvedValueOnce([
      { id: 'ev-old', name: 'Noche de Salsa en Vivo', startDate: '2026-12-27', status: 'archived' },
    ]);
    await component.analyze();
    expect(emitted.length).toBe(2);
    expect(emitted[1].duplicateWarning).toBeNull();

    fetchSpy.mockRestore();
  });

  it('does not emit selected when the uploaded image is not an event flyer', async () => {
    component.file = makeJpgFile();
    component.consent = true;

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ details: { ...sampleDetails, isEvent: false } }), { status: 200 }),
    );
    const emitted: QuickPostSelection[] = [];
    component.selected.subscribe((s) => emitted.push(s));

    await component.analyze();
    expect(emitted.length).toBe(0);
    expect(component.applied).toBe(false);
    expect(component.error).toContain('single event flyer');

    fetchSpy.mockRestore();
  });

  it('preserves original file and emits imageChanged when adjusting crop after form fill', () => {
    const original = makeJpgFile('poster.jpg');
    const cropped = new File(['cropped-bytes'], 'poster-square.jpg', { type: 'image/jpeg' });
    component.file = original;
    component.applied = true;

    const updates: QuickPostImageUpdate[] = [];
    component.imageChanged.subscribe((u) => updates.push(u));

    component.onCropApplied({ file: cropped, mode: 'crop' });
    expect(component.imageMode).toBe('manual_crop');
    expect(component.activeOutputFile).toBe(cropped);
    expect(component.file).toBe(original);
    expect(updates.length).toBe(1);
    expect(updates[0].file).toBe(cropped);
    expect(updates[0].originalFile).toBe(original);

    component.onCropApplied({ file: original, mode: 'full' });
    expect(component.imageMode).toBe('full_optimized');
    expect(updates.length).toBe(2);
  });

  it('surfaces distinct localized error messages for 403 unauthorized business profile, 429 rate-limit, and 401 auth errors', async () => {
    component.file = makeJpgFile();
    component.consent = true;

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'provider_inactive' }), { status: 403 }));
    await component.analyze();
    expect(component.error).toContain('business profile');

    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429 }));
    await component.analyze();
    expect(component.error).toContain('wait a minute');

    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'authentication_required' }), { status: 401 }));
    await component.analyze();
    expect(component.error).toContain('expired');

    fetchSpy.mockRestore();
  });

  it('shows advisory quota warning without blocking flyer upload', async () => {
    publishingAccessSpy.check.mockResolvedValueOnce({ allowed: false, reason: 'quota' });
    await component.selectFile(makeJpgFile());
    expect(component.quotaWarning).toBe('quota');
  });
});
