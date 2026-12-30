import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ListingEditorComponent } from './listing-editor.component';
import { AuthService } from '../../../core/services/auth.service';
import { BusinessService } from '../../../core/services/business.service';
import { CustomerErrorService } from '../../../core/services/customer-error.service';
import { PublishingAccessService } from '../../../core/services/publishing-access.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { QuickPostSelection } from '../quick-post/quick-post.component';
import { environment } from '../../../../environments/environment';
import { runtimeConfig } from '../../../core/config/runtime-config';

describe('ListingEditorComponent Quick Post direct auto-population', () => {
  let fixture: ComponentFixture<ListingEditorComponent>;
  let component: ListingEditorComponent;
  let businessSpy: any;
  let publishingAccessSpy: any;

  const makeFile = (name = 'flyer.jpg') => new File(['img'], name, { type: 'image/jpeg' });

  const baseSelection = (overrides: Partial<QuickPostSelection['details']> = {}): QuickPostSelection => ({
    file: makeFile('optimized-square.jpg'),
    originalFile: makeFile('original-story.png'),
    imageMode: 'auto_fit_square',
    duplicateWarning: null,
    screenshotCropped: true,
    details: {
      isEvent: true,
      name: 'Atardecer Acústico',
      description: 'Música acústica frente al mar con cócteles artesanales.',
      category: 'live',
      rawDateText: 'Hoy — Domingo 27 de diciembre — Desde las 18:00h',
      startDate: '2026-12-27',
      endDate: null,
      scheduleType: 'single',
      recurringDays: [],
      startTime: '18:00',
      endTime: null,
      priceType: 'free',
      price: null,
      currency: null,
      priceUnit: null,
      venueText: 'Playa Bonita, Las Terrenas',
      uncertainFields: ['startDate'],
      dateResolution: {
        status: 'inferred_relative',
        scheduleType: 'single',
        suggestedDate: '2026-12-27',
        endDate: null,
        recurringDays: [],
        isOvernight: false,
        needsConfirmation: true,
        reasonCode: 'relative_confirmed',
        summary: 'Suggested 2026-12-27 from "Hoy — Domingo 27 de diciembre"',
        rawDateText: 'Hoy — Domingo 27 de diciembre — Desde las 18:00h',
        parsedWeekday: 'sun',
        actualWeekday: 'sun',
      },
      notes: null,
      ...overrides,
    },
  });

  beforeEach(async () => {
    window.sessionStorage.clear();
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:http://localhost/editor-flyer');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    // Simulate staging origin & backend for quickPostAvailable check
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      ...window.location,
      origin: 'https://staging-business.vamo-app.com',
    } as Location);
    (environment as any).production = false;
    vi.spyOn(runtimeConfig, 'directusUrl', 'get').mockReturnValue('https://quepasa-api.c1oud7.de');

    businessSpy = {
      drTodayStr: vi.fn(() => '2026-12-27'),
      drCurrentTimeStr: vi.fn(() => '12:00'),
      getAreas: vi.fn().mockResolvedValue([{ id: 'area-lt', name: 'Las Terrenas', emoji: '🌴' }]),
      createEvent: vi.fn().mockResolvedValue({ id: 'ev-new-1', status: 'published' }),
    };
    publishingAccessSpy = {
      check: vi.fn().mockResolvedValue({ allowed: true, usesAddonSlot: false }),
    };

    await TestBed.configureTestingModule({
      imports: [ListingEditorComponent],
      providers: [
        I18nService,
        {
          provide: AuthService,
          useValue: {
            currentUser: {
              id: 'user-1',
              email: 'pilot@vamo.do',
              provider_link: {
                id: 'prov-1',
                name: 'Beach Club LT',
                address: 'Calle Principal 42, Las Terrenas',
                location: { type: 'Point', coordinates: [-69.5422, 19.3175] },
              },
            },
          },
        },
        { provide: BusinessService, useValue: businessSpy },
        { provide: PublishingAccessService, useValue: publishingAccessSpy },
        { provide: CustomerErrorService, useValue: { toCustomerMessage: () => 'Error' } },
        { provide: Router, useValue: { navigate: vi.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: () => null },
              queryParamMap: { get: () => null },
            },
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(I18nService).setLang('en');
    fixture = TestBed.createComponent(ListingEditorComponent);
    component = fixture.componentInstance;
    vi.spyOn(component, 'initMap').mockResolvedValue();
    await component.ngOnInit();
    fixture.detectChanges();
  });

  it('auto-populates the form directly, highlights inferred date, preserves business profile defaults, and requires one final review confirmation', async () => {
    const sel = baseSelection();
    component.applyQuickPost(sel);
    fixture.detectChanges();

    expect(component.quickPostApplied).toBe(true);
    expect(component.draft.name).toBe('Atardecer Acústico');
    expect(component.draft.startDate).toBe('2026-12-27');
    expect(component.draft.from).toBe('18:00');
    expect(component.draft.openEnd).toBe(true);

    // Business profile address & map pin preserved; flyer venue offered as 1-tap suggestion
    expect(component.draft.address).toBe('Calle Principal 42, Las Terrenas');
    expect(component.lat).toBe(19.3175);
    expect(component.lng).toBe(-69.5422);
    expect(component.quickPostVenueSuggestion).toBe('Playa Bonita, Las Terrenas');

    // Inferred date is highlighted directly in the form
    expect(component.quickPostAttention['startDate']?.severity).toBe('confirm');
    expect(component.quickPostAttention['startDate']?.confirmable).toBe(true);

    // Confirming the field clears its highlight
    component.confirmQuickPostField('startDate');
    expect(component.quickPostAttention['startDate']).toBeUndefined();

    // Gallery populated with optimized file AND untouched original preserved
    expect(component.galleryItems.length).toBe(1);
    expect(component.galleryItems[0].file).toBe(sel.file);
    expect(component.galleryItems[0].original).toBe(sel.originalFile);

    // Publishing requires the single final review checkbox
    await component.publishListing();
    expect(businessSpy.createEvent).not.toHaveBeenCalled();
    expect(component.errorMessage).toContain('Quick Post');

    // Once confirmed, publishing proceeds cleanly
    component.quickPostReviewConfirmed = true;
    await component.publishListing();
    expect(businessSpy.createEvent).toHaveBeenCalledTimes(1);
  });

  it('prevents overwriting manually entered fields without explicit confirmation', () => {
    component.draft.name = 'My Custom Event Title';
    component.onFieldEdited('name');

    const sel = baseSelection({ name: 'Different Flyer Title' });
    component.applyQuickPost(sel);

    // Holds selection pending user confirmation; manual title untouched
    expect(component.pendingQuickPostOverwrite).not.toBeNull();
    expect(component.draft.name).toBe('My Custom Event Title');

    // Choosing "Keep my edits & fill empty" keeps custom title while filling everything else
    component.confirmQuickPostOverwrite('merge');
    expect(component.pendingQuickPostOverwrite).toBeNull();
    expect(component.draft.name).toBe('My Custom Event Title');
    expect(component.draft.from).toBe('18:00');
    expect(component.quickPostApplied).toBe(true);
  });

  it('handles overnight single events (multiDay + endDate) and recurring schedules cleanly', () => {
    // Overnight event: Dec 31 22:00 -> Jan 1 02:00
    component.applyQuickPost(
      baseSelection({
        startDate: '2026-12-31',
        endDate: '2027-01-01',
        startTime: '22:00',
        endTime: '02:00',
        isOvernight: true,
        dateResolution: {
          status: 'exact',
          scheduleType: 'single',
          suggestedDate: '2026-12-31',
          endDate: '2027-01-01',
          recurringDays: [],
          isOvernight: true,
          needsConfirmation: false,
          reasonCode: 'exact_match',
          summary: 'Exact date',
          rawDateText: '31 dic 2026',
          parsedWeekday: null,
          actualWeekday: 'thu',
        },
      }),
    );
    expect(component.draft.mode).toBe('single');
    expect(component.multiDay).toBe(true);
    expect(component.draft.endDate).toBe('2027-01-01');
    expect(component.validateCurrentSchedule(true)).toBe(true);

    // Recurring event: Every Friday & Saturday
    component.applyQuickPost(
      baseSelection({
        startDate: null,
        endDate: null,
        scheduleType: 'recurring',
        recurringDays: ['fri', 'sat'],
        startTime: '19:00',
        endTime: '23:00',
        isOvernight: false,
        dateResolution: {
          status: 'recurring',
          scheduleType: 'recurring',
          suggestedDate: null,
          endDate: null,
          recurringDays: ['fri', 'sat'],
          isOvernight: false,
          needsConfirmation: true,
          reasonCode: 'recurring_detected',
          summary: 'Recurring',
          rawDateText: 'Every Friday & Saturday',
          parsedWeekday: null,
          actualWeekday: null,
        },
      }),
    );
    expect(component.draft.mode).toBe('recurring');
    expect((component.draft.recurring as any)?.days).toEqual(['fri', 'sat']);
    expect(component.quickPostAttention['recurring']?.severity).toBe('confirm');
    expect(component.validateCurrentSchedule(true)).toBe(true);
  });

  it('auto-populates business address and map pin for manual creation with zero extra confirmation and EN/ES/FR hints', () => {
    // Manual creation (no Quick Post called): saved business location already pre-populated
    expect(component.draft.address).toBe('Calle Principal 42, Las Terrenas');
    expect(component.lat).toBe(19.3175);
    expect(component.lng).toBe(-69.5422);
    expect(component.draft.location_point).toEqual({
      type: 'Point',
      coordinates: [-69.5422, 19.3175],
    });
    expect(component.isDirty).toBe(false);
    expect(component.isUsingSavedBusinessLocation).toBe(true);
    expect(component.quickPostAttention['address']).toBeUndefined();

    // Multilingual EN/ES/FR support for saved location hint and optional venue alternative
    const i18n = TestBed.inject(I18nService);
    i18n.setLang('en');
    expect(component.qpText('usingSavedBusinessLocation')).toContain('saved location');
    i18n.setLang('es');
    expect(component.qpText('usingSavedBusinessLocation')).toContain('ubicación guardada');
    i18n.setLang('fr');
    expect(component.qpText('usingSavedBusinessLocation')).toContain('Lieu enregistré');
    i18n.setLang('en');
  });

  it('preserves manually adjusted address and map pin across Quick Post and never mutates business profile', () => {
    const auth = TestBed.inject(AuthService);
    const originalProfileAddress = auth.currentUser!.provider_link!.address;
    const originalProfileCoords = [...auth.currentUser!.provider_link!.location!.coordinates];

    // User manually adjusts address & moves the pin to an off-site beach location
    component.draft.address = 'Playa Cosón Beachfront';
    component.onFieldEdited('address');
    component.setCoordinates(19.325, -69.58, false);
    expect(component.isUsingSavedBusinessLocation).toBe(false);

    // Quick Post runs with a flyer mentioning yet another venue
    component.applyQuickPost(baseSelection({ venueText: 'Playa Bonita Beach Lounge' }));

    // Must NOT prompt to overwrite address, must preserve manually moved pin & address,
    // and offer flyer venue only as an optional alternative
    expect(component.pendingQuickPostOverwrite).toBeNull();
    expect(component.draft.address).toBe('Playa Cosón Beachfront');
    expect(component.lat).toBe(19.325);
    expect(component.lng).toBe(-69.58);
    expect(component.quickPostAttention['address']).toBeUndefined();
    expect(component.quickPostVenueSuggestion).toBe('Playa Bonita Beach Lounge');

    // Accepting the optional venue updates only the event address — never the business profile!
    component.applyQuickPostVenueSuggestion();
    expect(component.draft.address).toBe('Playa Bonita Beach Lounge');
    expect(auth.currentUser!.provider_link!.address).toBe(originalProfileAddress);
    expect(auth.currentUser!.provider_link!.location!.coordinates).toEqual(originalProfileCoords);
  });

  it('falls back cleanly when business has no valid saved coordinates (missing or [0, 0])', async () => {
    const auth = TestBed.inject(AuthService);
    auth.currentUser!.provider_link = {
      id: 'prov-nocoords',
      name: 'No Coords Cafe',
      address: '',
      location: { type: 'Point', coordinates: [0, 0] },
    } as any;

    const f2 = TestBed.createComponent(ListingEditorComponent);
    const c2 = f2.componentInstance;
    vi.spyOn(c2, 'initMap').mockResolvedValue();
    await c2.ngOnInit();

    expect(c2.providerLat).toBeNull();
    expect(c2.providerLng).toBeNull();
    expect(c2.lat).toBeNull();
    expect(c2.lng).toBeNull();
    expect(c2.draft.location_point).toBeNull();
    expect(c2.draft.address).toBe('');
    expect(c2.isUsingSavedBusinessLocation).toBe(false);
  });

  it('preserves manually adjusted location across draft recovery instead of reverting to business default', async () => {
    window.sessionStorage.removeItem('vamo_editor_recovery_new');
    component.draft.address = 'Custom Rooftop Venue';
    component.onFieldEdited('address');
    component.setCoordinates(19.3311, -69.5511, false);

    // Simulate reopening /app/listings/create with draft recovery present
    const f2 = TestBed.createComponent(ListingEditorComponent);
    const c2 = f2.componentInstance;
    vi.spyOn(c2, 'initMap').mockResolvedValue();
    await c2.ngOnInit();

    expect(c2.draft.address).toBe('Custom Rooftop Venue');
    expect(c2.lat).toBe(19.3311);
    expect(c2.lng).toBe(-69.5511);
    expect(c2.draft.location_point?.coordinates).toEqual([-69.5511, 19.3311]);
    window.sessionStorage.removeItem('vamo_editor_recovery_new');
  });

  it('opens populated form at top without auto-jumping, shows floating review nav only when fields need review, and navigates in natural order on explicit Next taps', () => {
    const scrollTopSpy = vi.spyOn(component, 'scrollToPopulatedFormTop');
    const scrollNextSpy = vi.spyOn(component, 'scrollToNextQuickPostAttention');

    // Case A: Zero flagged fields -> floating review control hidden
    component.applyQuickPost(
      baseSelection({
        startDate: '2027-01-15',
        uncertainFields: [],
        dateResolution: {
          status: 'exact',
          scheduleType: 'single',
          suggestedDate: '2027-01-15',
          endDate: null,
          recurringDays: [],
          isOvernight: false,
          needsConfirmation: false,
          reasonCode: 'exact_match',
          summary: 'Exact date',
          rawDateText: 'January 15, 2027',
          parsedWeekday: 'fri',
          actualWeekday: 'fri',
        },
      }),
    );
    fixture.detectChanges();
    expect(scrollTopSpy).toHaveBeenCalledTimes(1);
    expect(scrollNextSpy).not.toHaveBeenCalled();
    expect(component.quickPostAttentionCount).toBe(0);
    expect(component.showQuickPostFloatingNav).toBe(false);
    expect(fixture.nativeElement.querySelector('#qp-floating-nav')).toBeNull();

    // Case B: Multiple flagged fields (startDate inferred + missing priceType -> 2 fields)
    component.applyQuickPost(
      baseSelection({
        priceType: null,
        uncertainFields: ['startDate', 'priceType'],
      }),
    );
    fixture.detectChanges();
    expect(scrollTopSpy).toHaveBeenCalledTimes(2);
    expect(scrollNextSpy).not.toHaveBeenCalled();
    expect(component.quickPostAttentionCount).toBe(2);
    expect(component.showQuickPostFloatingNav).toBe(true);
    expect(fixture.nativeElement.querySelector('#qp-floating-nav')).not.toBeNull();

    // Verify EN / ES / FR floating nav labels
    const i18n = TestBed.inject(I18nService);
    i18n.setLang('en');
    expect(component.qpFloatingNavCountLabel()).toBe('2 fields to review');
    expect(component.qpText('nextBtn')).toBe('Next');
    i18n.setLang('es');
    expect(component.qpFloatingNavCountLabel()).toBe('2 campos por revisar');
    expect(component.qpText('nextBtn')).toBe('Siguiente');
    i18n.setLang('fr');
    expect(component.qpFloatingNavCountLabel()).toBe('2 champs à vérifier');
    expect(component.qpText('nextBtn')).toBe('Suivant');
    i18n.setLang('en');

    // Explicit Next taps step through unresolved fields in natural form order: startDate -> pricing -> wraps to startDate
    expect(component.scrollToNextQuickPostAttention()).toBe('startDate');
    expect(component.scrollToNextQuickPostAttention()).toBe('pricing');
    expect(component.scrollToNextQuickPostAttention()).toBe('startDate');

    // Confirming a field updates count WITHOUT triggering any scroll
    scrollNextSpy.mockClear();
    scrollTopSpy.mockClear();
    component.confirmQuickPostField('startDate');
    fixture.detectChanges();
    expect(component.quickPostAttentionCount).toBe(1);
    expect(component.qpFloatingNavCountLabel()).toBe('1 field to review');
    expect(scrollNextSpy).not.toHaveBeenCalled();
    expect(scrollTopSpy).not.toHaveBeenCalled();
    expect(component.showQuickPostFloatingNav).toBe(true);

    // Explicit Next tap navigates to remaining unresolved field ('pricing')
    expect(component.scrollToNextQuickPostAttention()).toBe('pricing');

    // Resolving final field hides the floating review control automatically
    component.confirmQuickPostField('pricing');
    fixture.detectChanges();
    expect(component.quickPostAttentionCount).toBe(0);
    expect(component.showQuickPostFloatingNav).toBe(false);
    expect(fixture.nativeElement.querySelector('#qp-floating-nav')).toBeNull();
  });
});
