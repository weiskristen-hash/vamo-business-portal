import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ListingEditorComponent } from './listing-editor.component';
import { ListingsComponent } from '../listings.component';
import { AuthService } from '../../../core/services/auth.service';
import { BusinessService } from '../../../core/services/business.service';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { VamoEvent } from '../../../core/models/event.model';
import { I18nService } from '../../../core/i18n/i18n.service';
import { PublishingAccessService } from '../../../core/services/publishing-access.service';

describe('ListingEditorComponent', () => {
  let component: ListingEditorComponent;
  let fixture: ComponentFixture<ListingEditorComponent>;
  let authServiceSpy: any;
  let businessServiceSpy: any;
  let router: Router;
  let i18nService: I18nService;
  let publishingAccessSpy: any;

  const mockUser = {
    id: 'user-1',
    email: 'host@beachbar.com',
    provider_link: {
      id: 'provider-999',
      name: 'Cabarete Beach Lounge',
      address: 'Calle Principal 10',
      location: {
        type: 'Point',
        coordinates: [-70.4074, 19.7521],
      },
    },
  };

  const mockAreas = [
    { id: 'area-1', name: 'Cabarete', slug: 'cabarete', emoji: '🏊', latitude: 19.75, longitude: -70.40 },
    { id: 'area-2', name: 'Las Terrenas', slug: 'las_terrenas', emoji: '🏖️', latitude: 19.31, longitude: -69.54 },
  ];

  const mockExistingEvent: VamoEvent = {
    id: 'ev-existing-1',
    name: 'Sunset Cocktail Happy Hour',
    status: 'published',
    category: 'food',
    description: 'Enjoy 2-for-1 cocktails by the beach with live lounge music.',
    mode: 'recurring',
    recurring: { days: ['wed', 'fri'] },
    from: '17:00',
    to: '20:00',
    allDay: false,
    openEnd: false,
    isFree: false,
    contactForPrice: false,
    price: 12,
    currency: 'USD',
    hasPromotion: true,
    promoText: '2-for-1 drinks before 7 PM',
    address: 'Playa Cabarete 42',
    startDate: '2026-11-01',
    location_point: {
      type: 'Point',
      coordinates: [-70.4074, 19.7521],
    },
    images: [
      { id: 101, directus_files_id: 'file-cocktails-1' },
    ],
    areas: [
      { id: 201, areas_id: 'area-1' },
    ],
  };

  let mockParamId: string | null = null;
  let mockQueryEventId: string | null = null;

  beforeEach(async () => {
    mockParamId = null;
    mockQueryEventId = null;
    publishingAccessSpy = { check: vi.fn().mockResolvedValue({ allowed: true, usesAddonSlot: false }) };

    authServiceSpy = {
      currentUser: mockUser,
      safeRequest: vi.fn((fn) => fn()),
    };

    businessServiceSpy = {
      drTodayStr: vi.fn().mockReturnValue('2026-10-01'),
      isEventUpcomingOrOngoing: vi.fn((ev: any) => {
        const last = ev.endDate || ev.startDate;
        const lastStr = typeof last === 'string' ? last.split('T')[0] : last?.toISOString()?.split('T')[0];
        return !!lastStr && lastStr >= '2026-10-01';
      }),
      getAreas: vi.fn().mockResolvedValue([...mockAreas]),
      getEventById: vi.fn().mockResolvedValue({ ...mockExistingEvent }),
      getAssetUrl: vi.fn((id: string) => `https://api.vamo-app.com/assets/${id}`),
      createEvent: vi.fn().mockResolvedValue({ ...mockExistingEvent, id: 'ev-new-created' }),
      updateEvent: vi.fn().mockResolvedValue({ ...mockExistingEvent }),
      duplicateEventAsDraft: vi.fn().mockResolvedValue('ev-dup-new'),
    };

    await TestBed.configureTestingModule({
      imports: [ListingEditorComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authServiceSpy },
        { provide: BusinessService, useValue: businessServiceSpy },
        { provide: PublishingAccessService, useValue: publishingAccessSpy },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: {
                get: (key: string) => (key === 'id' ? mockParamId : null),
              },
              queryParamMap: {
                get: (key: string) => (key === 'eventId' ? mockQueryEventId : null),
              },
            },
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    i18nService = TestBed.inject(I18nService);
    i18nService.setLang('en');
    sessionStorage.clear();
  });

  it('should initialize in create mode with provider defaults', async () => {
    fixture = TestBed.createComponent(ListingEditorComponent);
    component = fixture.componentInstance;
    await component.ngOnInit();
    fixture.detectChanges();

    expect(component.isEditMode).toBe(false);
    expect(component.draft.startDate).toBe('2026-10-01');
    expect(component.draft.address).toBe('Calle Principal 10');
    expect(component.lat).toBe(19.7521);
    expect(component.lng).toBe(-70.4074);
    expect(component.selectedAreaId).toBe('area-1');
  });

  it('should initialize in edit mode and populate existing data', async () => {
    mockParamId = 'ev-existing-1';

    fixture = TestBed.createComponent(ListingEditorComponent);
    component = fixture.componentInstance;
    await component.ngOnInit();
    fixture.detectChanges();

    expect(component.isEditMode).toBe(true);
    expect(businessServiceSpy.getEventById).toHaveBeenCalledWith('ev-existing-1');
    expect(component.draft.name).toBe('Sunset Cocktail Happy Hour');
    expect(component.draft.category).toBe('food');
    expect(component.draft.price).toBe(12);
    expect(component.draft.hasPromotion).toBe(true);
    expect(component.existingImages.length).toBe(1);
    expect(component.existingImages[0].junctionId).toBe(101);
  });

  it('should NOT lock schedule if published event start date is in less than 24 hours', async () => {
    mockParamId = 'ev-existing-1';

    // Event starts 4 hours from now on DR today
    const startingSoonEvent = {
      ...mockExistingEvent,
      mode: 'single' as const,
      startDate: '2026-10-01',
      from: '18:00',
      to: '21:00',
    };
    businessServiceSpy.getEventById.mockResolvedValueOnce(startingSoonEvent);

    fixture = TestBed.createComponent(ListingEditorComponent);
    component = fixture.componentInstance;
    await component.ngOnInit();
    fixture.detectChanges();

    expect(component.isPastEvent).toBe(false);
    expect(component.datesLocked).toBe(false);
  });

  it('should validate required fields before publishing', async () => {
    fixture = TestBed.createComponent(ListingEditorComponent);
    component = fixture.componentInstance;
    await component.ngOnInit();
    fixture.detectChanges();

    // Empty name
    component.draft.name = '';
    expect(component.validateForm(true)).toBe(false);
    expect(component.errorMessage).toContain('post title');

    // Name filled, short description
    component.draft.name = 'Valid Event Title';
    component.draft.description = 'Short';
    expect(component.validateForm(true)).toBe(false);
    expect(component.errorMessage).toContain('at least 10 characters');

    // No photos
    component.draft.description = 'A fully detailed event description for VAMO.';
    expect(component.validateForm(true)).toBe(false);
    expect(component.errorMessage).toContain('at least one photo');
  });

  it('should save a valid draft without image requirement', async () => {
    fixture = TestBed.createComponent(ListingEditorComponent);
    component = fixture.componentInstance;
    await component.ngOnInit();
    fixture.detectChanges();

    component.draft.name = 'Work-in-progress Draft';
    component.draft.category = 'sports';
    component.draft.description = 'Drafting a new volleyball game for the weekend.';

    await component.saveDraft();

    expect(businessServiceSpy.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Work-in-progress Draft',
        status: 'draft',
      }),
      [],
      ['area-1']
    );
    expect(router.navigate).toHaveBeenCalledWith(['/app/listings']);
  });

  it('should publish a valid listing when all fields are complete', async () => {
    fixture = TestBed.createComponent(ListingEditorComponent);
    component = fixture.componentInstance;
    await component.ngOnInit();
    fixture.detectChanges();

    component.draft.name = 'Live Ocean Music Session';
    component.draft.category = 'live';
    component.draft.description = 'Full oceanfront musical performance with international guests.';
    component.draft.address = 'Beach Boulevard 5';
    component.draft.startDate = '2026-10-30';
    component.draft.from = '20:00';
    component.draft.to = '23:00';
    component.existingImages = [{ junctionId: 55, url: 'https://api.vamo-app.com/assets/img-1' }];

    await component.publishListing();

    expect(businessServiceSpy.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Live Ocean Music Session',
        status: 'published',
      }),
      [],
      ['area-1']
    );
    expect(router.navigate).toHaveBeenCalledWith(['/app/listings']);
  });

  describe('Subscription-gated publishing', () => {
    async function prepareNewPost() {
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      component.draft.name = 'First Business Event';
      component.draft.description = 'A complete description for the first event.';
      component.draft.startDate = '2026-11-20';
      component.draft.address = 'Beach Road 1';
      component.existingImages = [{ junctionId: 55, url: 'image.jpg' }];
      businessServiceSpy.createEvent.mockImplementation(async (payload: any) => ({ ...mockExistingEvent, ...payload, id: 'ev-first-draft' }));
    }

    it('saves the first post as a draft and redirects to subscribe with its ID', async () => {
      await prepareNewPost();
      const file = new File(['image'], 'event.png');
      component.selectedNewFiles = [file];
      publishingAccessSpy.check.mockResolvedValue({ allowed: false, reason: 'subscription' });
      await component.publishListing();
      expect(publishingAccessSpy.check).toHaveBeenCalledWith(mockUser.email, mockUser.provider_link.id);
      expect(businessServiceSpy.createEvent).toHaveBeenCalledOnce();
      expect(businessServiceSpy.createEvent).toHaveBeenCalledWith(expect.objectContaining({ status: 'draft', name: 'First Business Event' }), [file], ['area-1']);
      expect(router.navigate).toHaveBeenCalledWith(['/app/billing'], { queryParams: { returnEventId: 'ev-first-draft', reason: 'subscription' } });
      expect(component.isDirty).toBe(false);
    });

    it('routes exhausted quota through a retained draft without publishing', async () => {
      await prepareNewPost();
      publishingAccessSpy.check.mockResolvedValue({ allowed: false, reason: 'quota' });
      await component.publishListing();
      expect(businessServiceSpy.createEvent.mock.calls[0][0].status).toBe('draft');
      expect(router.navigate).toHaveBeenCalledWith(['/app/billing'], { queryParams: { returnEventId: 'ev-first-draft', reason: 'quota' } });
    });

    it('preserves unsaved content and does not write or redirect if subscription lookup fails', async () => {
      await prepareNewPost();
      component.isDirty = true;
      publishingAccessSpy.check.mockRejectedValue(new TypeError('Failed to fetch'));
      await component.publishListing();
      expect(businessServiceSpy.createEvent).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
      expect(component.isDirty).toBe(true);
      expect(component.errorMessage).toBeTruthy();
    });

    it('does not require a subscription to save a draft', async () => {
      await prepareNewPost();
      await component.saveDraft();
      expect(publishingAccessSpy.check).not.toHaveBeenCalled();
    });

    it('checks subscription again when publishing a saved draft and reuses its ID', async () => {
      await prepareNewPost();
      component.isEditMode = true;
      component.eventId = 'ev-saved-draft';
      businessServiceSpy.getEventById.mockResolvedValue({ ...mockExistingEvent, id: 'ev-saved-draft', status: 'draft' });
      await component.publishListing();
      expect(publishingAccessSpy.check).toHaveBeenCalledOnce();
      expect(businessServiceSpy.createEvent).not.toHaveBeenCalled();
      expect(businessServiceSpy.updateEvent).toHaveBeenCalledWith('ev-saved-draft', expect.objectContaining({ status: 'published' }), [], [], ['area-1'], [], undefined);
    });

    it('does not consume a new publishing slot when editing an already published post', async () => {
      await prepareNewPost();
      component.isEditMode = true;
      component.eventId = mockExistingEvent.id;
      await component.publishListing();
      expect(publishingAccessSpy.check).not.toHaveBeenCalled();
      expect(businessServiceSpy.updateEvent).toHaveBeenCalled();
    });

    it('sets the canonical 30-day expiry for an additional-post slot', async () => {
      await prepareNewPost();
      publishingAccessSpy.check.mockResolvedValue({ allowed: true, usesAddonSlot: true });
      const before = Date.now();
      await component.publishListing();
      const expires = Date.parse(businessServiceSpy.createEvent.mock.calls[0][0].addon_expires_at);
      expect(expires).toBeGreaterThanOrEqual(before + 30 * 86400000);
      expect(expires).toBeLessThanOrEqual(Date.now() + 30 * 86400000);
    });
  });

  it('should show cancel modal if form has dirty edits', async () => {
    fixture = TestBed.createComponent(ListingEditorComponent);
    component = fixture.componentInstance;
    await component.ngOnInit();
    fixture.detectChanges();

    component.markDirty();
    component.onCancel();

    expect(component.showCancelConfirmModal).toBe(true);

    component.confirmDiscardAndExit();
    expect(router.navigate).toHaveBeenCalledWith(['/app/listings']);
  });

  describe('Promote Post Shortcut', () => {
    it('should determine eligibility correctly via canPromotePost', () => {
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;

      // In create mode (default): ineligible
      expect(component.canPromotePost).toBe(false);

      // Draft mode: ineligible
      component.isEditMode = true;
      component.isDraft = true;
      component.eventId = 'event-123';
      component.isPastEvent = false;
      expect(component.canPromotePost).toBe(false);

      // Past event: ineligible
      component.isDraft = false;
      component.isPastEvent = true;
      expect(component.canPromotePost).toBe(false);

      // Missing eventId: ineligible
      component.isPastEvent = false;
      component.eventId = null;
      expect(component.canPromotePost).toBe(false);

      // Eligible: published edit mode event with valid eventId and not past
      component.eventId = 'event-123';
      expect(component.canPromotePost).toBe(true);
    });

    it('should navigate directly to promotions when form is clean', () => {
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      component.isEditMode = true;
      component.isDraft = false;
      component.eventId = 'event-123';
      component.isDirty = false;

      component.onPromotePost();

      expect(router.navigate).toHaveBeenCalledWith(['/app/promotions'], {
        queryParams: { eventId: 'event-123' },
      });
      expect(component.showCancelConfirmModal).toBe(false);
    });

    it('should show discard modal with pendingExitTarget = promotions when form is dirty, then route to promotions on discard', () => {
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      component.isEditMode = true;
      component.isDraft = false;
      component.eventId = 'event-123';
      component.markDirty();

      component.onPromotePost();

      expect(component.showCancelConfirmModal).toBe(true);
      expect(component.pendingExitTarget).toBe('promotions');

      component.confirmDiscardAndExit();

      expect(component.isDirty).toBe(false);
      expect(component.showCancelConfirmModal).toBe(false);
      expect(router.navigate).toHaveBeenCalledWith(['/app/promotions'], {
        queryParams: { eventId: 'event-123' },
      });
    });
  });

  it('should copy business coordinates and address when useBusinessLocation is called', async () => {
    fixture = TestBed.createComponent(ListingEditorComponent);
    component = fixture.componentInstance;
    await component.ngOnInit();
    fixture.detectChanges();

    // Reset coordinates first
    component.clearLocation();
    expect(component.lat).toBeNull();
    expect(component.lng).toBeNull();
    expect(component.draft.location_point).toBeNull();

    component.useBusinessLocation();
    expect(component.lat).toBe(19.7521);
    expect(component.lng).toBe(-70.4074);
    expect(component.draft.location_point?.coordinates).toEqual([-70.4074, 19.7521]);
    expect(component.draft.address).toBe('Calle Principal 10');
  });

  it('should clear coordinates and reset location_point when clearLocation is called', async () => {
    fixture = TestBed.createComponent(ListingEditorComponent);
    component = fixture.componentInstance;
    await component.ngOnInit();
    fixture.detectChanges();

    component.setCoordinates(18.5, -69.9);
    expect(component.lat).toBe(18.5);
    expect(component.draft.location_point?.coordinates).toEqual([-69.9, 18.5]);

    component.clearLocation();
    expect(component.lat).toBeNull();
    expect(component.lng).toBeNull();
    expect(component.draft.location_point).toBeNull();
  });

  it('should update location_point coordinates on manual coordinate change', async () => {
    fixture = TestBed.createComponent(ListingEditorComponent);
    component = fixture.componentInstance;
    await component.ngOnInit();
    fixture.detectChanges();

    component.lat = 19.318554;
    component.lng = -69.539809;
    component.onCoordChange();

    expect(component.draft.location_point?.coordinates).toEqual([-69.539809, 19.318554]);
  });

  it('should render synchronized bottom action buttons and wire click events', async () => {
    fixture = TestBed.createComponent(ListingEditorComponent);
    component = fixture.componentInstance;
    await component.ngOnInit();
    fixture.detectChanges();

    const bottomActionsEl = fixture.nativeElement.querySelector('.bottom-actions');
    expect(bottomActionsEl).toBeTruthy();

    const bottomButtons = bottomActionsEl.querySelectorAll('button');
    expect(bottomButtons.length).toBe(3); // Cancel, Save as Draft, Publish

    const cancelSpy = vi.spyOn(component, 'onCancel');
    bottomButtons[0].click();
    expect(cancelSpy).toHaveBeenCalled();

    const draftSpy = vi.spyOn(component, 'saveDraft').mockImplementation(async () => {});
    bottomButtons[1].click();
    expect(draftSpy).toHaveBeenCalled();

    const publishSpy = vi.spyOn(component, 'publishListing').mockImplementation(async () => {});
    bottomButtons[2].click();
    expect(publishSpy).toHaveBeenCalled();
  });

  it('should display customer-safe error without leaking Directus details when save fails', async () => {
    fixture = TestBed.createComponent(ListingEditorComponent);
    component = fixture.componentInstance;
    await component.ngOnInit();
    fixture.detectChanges();

    businessServiceSpy.createEvent.mockRejectedValueOnce(
      new Error("You don't have permission to access fields 'boost_expires_at' in collection 'events'")
    );

    component.draft.name = 'Test Name';
    component.draft.category = 'sports';
    component.draft.description = 'Test Description for Volleyball';

    await component.saveDraft();

    expect(component.errorMessage).not.toContain('Directus');
    expect(component.errorMessage).not.toContain('collection');
    expect(component.errorMessage).not.toContain('events');
    expect(component.errorMessage).not.toContain('boost_expires_at');
    expect(component.errorMessage).toBe("We couldn't make that change. This action is not available for your account.");
  });

  describe('Phase 2C.3 Event Editor UI Localization', () => {
    beforeEach(async () => {
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();
    });

    it('11. should translate editor page title in create and edit modes', () => {
      component.isEditMode = false;
      i18nService.setLang('en');
      fixture.detectChanges();
      let titleEl = fixture.nativeElement.querySelector('.page-title');
      expect(titleEl.textContent.trim()).toBe('Create New Post');

      i18nService.setLang('es');
      fixture.detectChanges();
      titleEl = fixture.nativeElement.querySelector('.page-title');
      expect(titleEl.textContent.trim()).toBe('Crear Nueva Publicación');

      // Edit mode
      component.isEditMode = true;
      i18nService.setLang('en');
      fixture.detectChanges();
      titleEl = fixture.nativeElement.querySelector('.page-title');
      expect(titleEl.textContent.trim()).toBe('Edit Post');

      i18nService.setLang('es');
      fixture.detectChanges();
      titleEl = fixture.nativeElement.querySelector('.page-title');
      expect(titleEl.textContent.trim()).toBe('Editar Publicación');
    });

    it('12. should translate step/section titles (1 through 5)', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      let titles = Array.from(fixture.nativeElement.querySelectorAll('.section-title'))
        .map((el: any) => el.textContent.trim());
      expect(titles).toContain('Basics');
      expect(titles).toContain('Media & Photos');
      expect(titles).toContain('Schedule & Timing');
      expect(titles).toContain('Location & Area');
      expect(titles).toContain('Pricing & VAMO Secret');

      i18nService.setLang('es');
      fixture.detectChanges();
      titles = Array.from(fixture.nativeElement.querySelectorAll('.section-title'))
        .map((el: any) => el.textContent.trim());
      expect(titles).toContain('Información básica');
      expect(titles).toContain('Fotos y Multimedia');
      expect(titles).toContain('Horario y Fechas');
      expect(titles).toContain('Ubicación y Zona');
      expect(titles).toContain('Precios y VAMO Secret');

      i18nService.setLang('fr');
      fixture.detectChanges();
      titles = Array.from(fixture.nativeElement.querySelectorAll('.section-title'))
        .map((el: any) => el.textContent.trim());
      expect(titles).toContain('Tarifs et VAMO Secret');
    });

    it('13. should translate section descriptions', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      let descs = Array.from(fixture.nativeElement.querySelectorAll('.section-desc'))
        .map((el: any) => el.textContent.trim());
      expect(descs[0]).toBe('Define the title, category, and a compelling description for your post.');

      i18nService.setLang('es');
      fixture.detectChanges();
      descs = Array.from(fixture.nativeElement.querySelectorAll('.section-desc'))
        .map((el: any) => el.textContent.trim());
      expect(descs[0]).toBe('Define el título, la categoría y una descripción atractiva para tu publicación.');
    });

    it('14. should translate form field labels', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      let labels = Array.from(fixture.nativeElement.querySelectorAll('.form-label'))
        .map((el: any) => el.textContent.trim());
      expect(labels.some((l) => l.includes('Post Title'))).toBe(true);
      expect(labels.some((l) => l.includes('Category'))).toBe(true);
      expect(labels.some((l) => l.includes('Description'))).toBe(true);
      expect(labels.some((l) => l.includes('Destination Area'))).toBe(true);

      i18nService.setLang('es');
      fixture.detectChanges();
      labels = Array.from(fixture.nativeElement.querySelectorAll('.form-label'))
        .map((el: any) => el.textContent.trim());
      expect(labels.some((l) => l.includes('Título de la publicación'))).toBe(true);
      expect(labels.some((l) => l.includes('Categoría'))).toBe(true);
      expect(labels.some((l) => l.includes('Descripción'))).toBe(true);
      expect(labels.some((l) => l.includes('Zona de destino'))).toBe(true);
    });

    it('15. should translate placeholders', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      const titleInput = fixture.nativeElement.querySelector('#event-name');
      expect(titleInput.getAttribute('placeholder')).toBe('e.g. Sunset Salsa Night, Samaná Whale Watching Expedition');

      i18nService.setLang('es');
      fixture.detectChanges();
      expect(titleInput.getAttribute('placeholder')).toBe('Ej. Noche de Salsa al Atardecer, Expedición de Ballenas en Samaná');
    });

    it('16. should translate form hint texts', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      let hints = Array.from(fixture.nativeElement.querySelectorAll('.form-hint'))
        .map((el: any) => el.textContent.trim());
      expect(hints.some((h) => h.includes('Make it clear, catchy, and descriptive.'))).toBe(true);

      i18nService.setLang('es');
      fixture.detectChanges();
      hints = Array.from(fixture.nativeElement.querySelectorAll('.form-hint'))
        .map((el: any) => el.textContent.trim());
      expect(hints.some((h) => h.includes('Hazlo claro, llamativo y descriptivo.'))).toBe(true);
    });

    it('17. should format character counts', () => {
      component.draft.name = 'Beach Party';
      fixture.detectChanges();
      const countEl = fixture.nativeElement.querySelector('.char-count');
      expect(countEl.textContent.trim()).toBe('11/100');
    });

    it('18. should translate validation error messages', () => {
      i18nService.setLang('en');
      component.draft.name = '';
      expect(component.validateForm(false)).toBe(false);
      expect(component.errorMessage).toBe('Please provide a post title.');

      i18nService.setLang('es');
      expect(component.validateForm(false)).toBe(false);
      expect(component.errorMessage).toBe('Por favor ingresa un título para la publicación.');
    });

    it('19. should translate schedule type tabs', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      let modeTabs = Array.from(fixture.nativeElement.querySelectorAll('.schedule-type-toggle .type-tab-btn'))
        .map((b: any) => b.textContent.trim());
      expect(modeTabs.some((t) => t.includes('Specific Date'))).toBe(true);
      expect(modeTabs.some((t) => t.includes('Weekly Recurring'))).toBe(true);

      i18nService.setLang('es');
      fixture.detectChanges();
      modeTabs = Array.from(fixture.nativeElement.querySelectorAll('.schedule-type-toggle .type-tab-btn'))
        .map((b: any) => b.textContent.trim());
      expect(modeTabs.some((t) => t.includes('Fecha específica'))).toBe(true);
      expect(modeTabs.some((t) => t.includes('Recurrente semanal'))).toBe(true);
    });

    it('20. should translate multi-day checkbox label', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      let labels = Array.from(fixture.nativeElement.querySelectorAll('.toggle-control .toggle-text'))
        .map((s: any) => s.textContent.trim());
      expect(labels.some((l) => l.includes('Multi-day event'))).toBe(true);

      i18nService.setLang('es');
      fixture.detectChanges();
      labels = Array.from(fixture.nativeElement.querySelectorAll('.toggle-control .toggle-text'))
        .map((s: any) => s.textContent.trim());
      expect(labels.some((l) => l.includes('Evento de varios días'))).toBe(true);
    });

    it('21. should translate all-day checkbox label', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      let labels = Array.from(fixture.nativeElement.querySelectorAll('.toggle-control .toggle-text'))
        .map((s: any) => s.textContent.trim());
      expect(labels.some((l) => l.includes('All Day event'))).toBe(true);

      i18nService.setLang('es');
      fixture.detectChanges();
      labels = Array.from(fixture.nativeElement.querySelectorAll('.toggle-control .toggle-text'))
        .map((s: any) => s.textContent.trim());
      expect(labels.some((l) => l.includes('Evento de todo el día'))).toBe(true);
    });

    it('22. should translate open-end checkbox label', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      let labels = Array.from(fixture.nativeElement.querySelectorAll('.toggle-control .toggle-text'))
        .map((s: any) => s.textContent.trim());
      expect(labels.some((l) => l.includes('Open End'))).toBe(true);

      i18nService.setLang('es');
      fixture.detectChanges();
      labels = Array.from(fixture.nativeElement.querySelectorAll('.toggle-control .toggle-text'))
        .map((s: any) => s.textContent.trim());
      expect(labels.some((l) => l.includes('Sin hora fija'))).toBe(true);
    });

    it('23. should translate canonical category chips using canonical categories', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      let catBtns = Array.from(fixture.nativeElement.querySelectorAll('.category-grid .cat-label'))
        .map((el: any) => el.textContent.trim());
      expect(catBtns).toContain('Live Music & Nightlife');
      expect(catBtns).toContain('Food & Drink');

      i18nService.setLang('es');
      fixture.detectChanges();
      catBtns = Array.from(fixture.nativeElement.querySelectorAll('.category-grid .cat-label'))
        .map((el: any) => el.textContent.trim());
      expect(catBtns).toContain('Música en Vivo y Vida Nocturna');
      expect(catBtns).toContain('Comida y Bebida');
    });

    it('24. should translate weekday selector labels', () => {
      component.draft.mode = 'recurring';
      i18nService.setLang('en');
      fixture.detectChanges();
      let dayChips = Array.from(fixture.nativeElement.querySelectorAll('.weekday-pill-grid .weekday-pill-btn'))
        .map((el: any) => el.textContent.trim());
      expect(dayChips).toContain('Mon');
      expect(dayChips).toContain('Fri');

      i18nService.setLang('es');
      fixture.detectChanges();
      dayChips = Array.from(fixture.nativeElement.querySelectorAll('.weekday-pill-grid .weekday-pill-btn'))
        .map((el: any) => el.textContent.trim());
      expect(dayChips).toContain('Lun');
      expect(dayChips).toContain('Vie');
    });

    it('25. should translate pricing model tabs', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      let priceTabs = Array.from(fixture.nativeElement.querySelectorAll('.pricing-model-selector .pricing-tab-btn'))
        .map((b: any) => b.textContent.trim());
      expect(priceTabs.some((t) => t.includes('Free Admission'))).toBe(true);
      expect(priceTabs.some((t) => t.includes('Fixed Price / Tickets'))).toBe(true);
      expect(priceTabs.some((t) => t.includes('Contact for Price'))).toBe(true);

      i18nService.setLang('es');
      fixture.detectChanges();
      priceTabs = Array.from(fixture.nativeElement.querySelectorAll('.pricing-model-selector .pricing-tab-btn'))
        .map((b: any) => b.textContent.trim());
      expect(priceTabs.some((t) => t.includes('Entrada gratuita'))).toBe(true);
      expect(priceTabs.some((t) => t.includes('Precio fijo / Boletas'))).toBe(true);
      expect(priceTabs.some((t) => t.includes('Consultar precio'))).toBe(true);
    });

    it('26. should translate VAMO Secret toggle, description, label, and tip across EN, ES, and FR', () => {
      component.draft.hasPromotion = true;
      i18nService.setLang('en');
      fixture.detectChanges();
      let promoLabel = fixture.nativeElement.querySelector('.promotion-box .toggle-text');
      expect(promoLabel.textContent.trim()).toBe('Offer a VAMO Secret');
      expect(fixture.nativeElement.querySelector('.secret-description')?.textContent?.trim()).toContain('Reward VAMO users with an exclusive perk');
      expect(fixture.nativeElement.querySelector('label[for="promo-text"]')?.textContent?.trim()).toBe("What's your VAMO Secret?");

      i18nService.setLang('es');
      fixture.detectChanges();
      promoLabel = fixture.nativeElement.querySelector('.promotion-box .toggle-text');
      expect(promoLabel.textContent.trim()).toBe('Ofrece un VAMO Secret');
      expect(fixture.nativeElement.querySelector('label[for="promo-text"]')?.textContent?.trim()).toBe('¿Cuál es tu VAMO Secret?');

      i18nService.setLang('fr');
      fixture.detectChanges();
      promoLabel = fixture.nativeElement.querySelector('.promotion-box .toggle-text');
      expect(promoLabel.textContent.trim()).toBe('Proposer un VAMO Secret');
      expect(fixture.nativeElement.querySelector('label[for="promo-text"]')?.textContent?.trim()).toBe('Quel est votre VAMO Secret ?');
    });

    it('27. should translate image upload dropzone copy', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      let dropzoneLabel = fixture.nativeElement.querySelector('.upload-dropzone-btn .dropzone-label');
      let formats = fixture.nativeElement.querySelector('.upload-dropzone-btn .dropzone-hint');
      expect(dropzoneLabel.textContent.trim()).toBe('+ Add Photos');
      expect(formats.textContent.trim()).toBe('JPEG, PNG, WebP');

      i18nService.setLang('es');
      fixture.detectChanges();
      dropzoneLabel = fixture.nativeElement.querySelector('.upload-dropzone-btn .dropzone-label');
      formats = fixture.nativeElement.querySelector('.upload-dropzone-btn .dropzone-hint');
      expect(dropzoneLabel.textContent.trim()).toBe('+ Agregar fotos');
      expect(formats.textContent.trim()).toBe('JPEG, PNG, WebP');
    });

    it('28. should translate map pin helper copy', () => {
      component.providerLat = 19.75;
      component.providerLng = -70.40;
      i18nService.setLang('en');
      fixture.detectChanges();
      let pinBtn = fixture.nativeElement.querySelector('.lp-quick-actions button');
      expect(pinBtn.textContent.trim()).toContain('Use Business Location');

      i18nService.setLang('es');
      fixture.detectChanges();
      pinBtn = fixture.nativeElement.querySelector('.lp-quick-actions button');
      expect(pinBtn.textContent.trim()).toContain('Usar ubicación del negocio');
    });

    it('29. should translate manual coordinates toggle copy', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      let coordToggle = fixture.nativeElement.querySelector('.coords-toggle-btn');
      expect(coordToggle.textContent.trim()).toBe('Manual Coordinates');

      i18nService.setLang('es');
      fixture.detectChanges();
      coordToggle = fixture.nativeElement.querySelector('.coords-toggle-btn');
      expect(coordToggle.textContent.trim()).toBe('Coordenadas manuales');
    });

    it('30. should translate discard changes dialog copy', () => {
      component.showCancelConfirmModal = true;
      i18nService.setLang('en');
      fixture.detectChanges();
      let modalTitle = fixture.nativeElement.querySelector('.modal-title');
      let keepBtn = fixture.nativeElement.querySelector('.modal-footer .btn-secondary');
      let discardBtn = fixture.nativeElement.querySelector('.modal-footer .btn-danger');
      expect(modalTitle.textContent.trim()).toBe('Discard Unsaved Changes?');
      expect(keepBtn.textContent.trim()).toBe('Keep Editing');
      expect(discardBtn.textContent.trim()).toBe('Discard Changes');

      i18nService.setLang('es');
      fixture.detectChanges();
      modalTitle = fixture.nativeElement.querySelector('.modal-title');
      keepBtn = fixture.nativeElement.querySelector('.modal-footer .btn-secondary');
      discardBtn = fixture.nativeElement.querySelector('.modal-footer .btn-danger');
      expect(modalTitle.textContent.trim()).toBe('¿Descartar cambios no guardados?');
      expect(keepBtn.textContent.trim()).toBe('Seguir editando');
      expect(discardBtn.textContent.trim()).toBe('Descartar cambios');
    });

    it('31. should translate app preview panel header and tags', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      let previewTitle = fixture.nativeElement.querySelector('.preview-header-bar .preview-title');
      let liveSync = fixture.nativeElement.querySelector('.preview-header-bar .live-pill');
      expect(previewTitle.textContent.trim()).toBe('VAMO App Preview');
      expect(liveSync.textContent.trim()).toBe('Live Sync');

      i18nService.setLang('es');
      fixture.detectChanges();
      previewTitle = fixture.nativeElement.querySelector('.preview-header-bar .preview-title');
      liveSync = fixture.nativeElement.querySelector('.preview-header-bar .live-pill');
      expect(previewTitle.textContent.trim()).toBe('Vista previa en VAMO');
      expect(liveSync.textContent.trim()).toBe('En vivo');
    });

    it('32. should translate button labels', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      let backBtn = fixture.nativeElement.querySelector('.back-btn span');
      let draftBtn = fixture.nativeElement.querySelector('.header-actions .btn-secondary:nth-child(2)');
      let publishBtn = fixture.nativeElement.querySelector('.header-actions .btn-primary');
      expect(backBtn.textContent.trim()).toBe('Back to Posts');
      expect(draftBtn.textContent.trim()).toBe('Save as Draft');
      expect(publishBtn.textContent.trim()).toBe('Publish Post');

      i18nService.setLang('es');
      fixture.detectChanges();
      backBtn = fixture.nativeElement.querySelector('.back-btn span');
      draftBtn = fixture.nativeElement.querySelector('.header-actions .btn-secondary:nth-child(2)');
      publishBtn = fixture.nativeElement.querySelector('.header-actions .btn-primary');
      expect(backBtn.textContent.trim()).toBe('Volver a publicaciones');
      expect(draftBtn.textContent.trim()).toBe('Guardar como borrador');
      expect(publishBtn.textContent.trim()).toBe('Publicar publicación');
    });

    it('33. should translate aria-labels', () => {
      i18nService.setLang('en');
      fixture.detectChanges();
      let backBtn = fixture.nativeElement.querySelector('.back-btn');
      expect(backBtn.getAttribute('aria-label')).toBe('Back to Posts');

      i18nService.setLang('es');
      fixture.detectChanges();
      backBtn = fixture.nativeElement.querySelector('.back-btn');
      expect(backBtn.getAttribute('aria-label')).toBe('Volver a publicaciones');
    });

    it('34. should NOT reset form fields when switching language while editing', () => {
      component.draft.name = 'VIP Rooftop Party';
      component.draft.description = 'Exclusive sunset cocktail party with panoramic ocean views.';
      component.draft.price = 45;
      component.draft.address = 'Calle del Sol 21';

      i18nService.setLang('es');
      fixture.detectChanges();

      expect(component.draft.name).toBe('VIP Rooftop Party');
      expect(component.draft.description).toBe('Exclusive sunset cocktail party with panoramic ocean views.');
      expect(component.draft.price).toBe(45);
      expect(component.draft.address).toBe('Calle del Sol 21');

      i18nService.setLang('en');
      fixture.detectChanges();

      expect(component.draft.name).toBe('VIP Rooftop Party');
      expect(component.draft.description).toBe('Exclusive sunset cocktail party with panoramic ocean views.');
    });

    it('35. should preserve dirty state when switching language while editing', () => {
      expect(component.isDirty).toBe(false);
      component.markDirty();
      expect(component.isDirty).toBe(true);

      i18nService.setLang('es');
      fixture.detectChanges();
      expect(component.isDirty).toBe(true);

      i18nService.setLang('en');
      fixture.detectChanges();
      expect(component.isDirty).toBe(true);
    });

    it('36. should preserve selected images when switching language while editing', () => {
      component.newFilePreviews = ['blob:http://localhost/image-test-1'];
      component.selectedNewFiles = [new File([''], 'test.png')];

      i18nService.setLang('es');
      fixture.detectChanges();

      expect(component.newFilePreviews.length).toBe(1);
      expect(component.selectedNewFiles.length).toBe(1);
    });

    it('37. should keep executeSave() payload Phase 2A canonical (promotionStart on create only, no translation JSON)', async () => {
      // 1. Create Mode
      component.isEditMode = false;
      component.draft.name = 'Canonical Create Event';
      component.draft.category = 'sports';
      component.draft.description = 'A detailed description for sports event.';
      component.draft.address = 'Beach court 1';
      component.draft.startDate = '2026-11-15';
      component.existingImages = [{ junctionId: 99, url: 'img.jpg' }];

      await component.publishListing();

      expect(businessServiceSpy.createEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Canonical Create Event',
          promotionStart: expect.any(String),
          status: 'published',
        }),
        expect.anything(),
        expect.anything()
      );
      const createPayload = businessServiceSpy.createEvent.mock.calls[0][0];
      expect(createPayload.translations).toBeUndefined();

      // 2. Edit Mode
      businessServiceSpy.updateEvent.mockClear();
      component.isEditMode = true;
      component.eventId = 'ev-existing-1';
      component.draft.promotionStart = '2026-11-01T00:00:00Z';

      await component.publishListing();

      expect(businessServiceSpy.updateEvent).toHaveBeenCalled();
      const updatePayload = businessServiceSpy.updateEvent.mock.calls[0][1];
      expect(updatePayload.promotionStart).toBeUndefined();
      expect(updatePayload.translations).toBeUndefined();
    });

    it('38. should keep owner-entered content strictly untranslated on language switch', () => {
      component.draft.name = 'Live Jazz & Tapas';
      component.draft.promoText = 'Free Sangria with every 2 tapas';

      i18nService.setLang('es');
      fixture.detectChanges();

      expect(component.draft.name).toBe('Live Jazz & Tapas');
      expect(component.draft.promoText).toBe('Free Sangria with every 2 tapas');

      i18nService.setLang('en');
      fixture.detectChanges();

      expect(component.draft.name).toBe('Live Jazz & Tapas');
      expect(component.draft.promoText).toBe('Free Sangria with every 2 tapas');
    });
  });

  describe('Final review: localized geolocation feedback', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('shows localized EN/ES geolocation failure without raw browser error text', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.stubGlobal('navigator', {
        geolocation: {
          getCurrentPosition: (_ok: any, fail: any) => fail({ code: 1, message: 'User denied Geolocation' }),
        },
      });

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      i18nService.setLang('en');
      component.detectCurrentLocation();
      expect(component.locationError).toBe(
        'Could not detect your device location. Please check location permissions and try again.'
      );

      i18nService.setLang('es');
      component.detectCurrentLocation();
      expect(component.locationError).toBe(i18nService.t('PORTAL.EVENT_EDITOR.VALIDATION.GEO_FAILED'));
      expect(component.locationError).not.toContain('User denied');
      expect(component.locationError).not.toMatch(/:\s*$/);
    });
  });

  describe('Scheduling, Past Events, and Image Requirement', () => {
    it('should calculate minStartDate from drTodayStr() on new listing', () => {
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-15');

      expect(component.minStartDate).toBe('2026-10-15');
    });

    it('should reject start date in the past with inline error and error message', () => {
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-15');

      component.draft.name = 'Test Event';
      component.draft.category = 'sports';
      component.draft.description = 'Valid Description of 10+ characters';
      component.draft.startDate = '2026-10-10'; // In the past
      component.onStartDateChange();

      expect(component.scheduleErrors['startDate']).toBe('PORTAL.LISTINGS.ERRORS.START_DATE_PAST');
      expect(component.validateForm(false)).toBe(false);
      expect(component.errorMessage).toBe('Start date cannot be in the past.');
    });

    it('should validate end date and time together (same-day end time cannot precede start time)', () => {
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-15');

      component.draft.startDate = '2026-10-20';
      component.draft.allDay = false;
      component.draft.openEnd = false;
      component.draft.from = '22:00';
      component.draft.to = '02:00';
      component.multiDay = false;

      component.onTimeChange();

      expect(component.scheduleErrors['to']).toBe('PORTAL.LISTINGS.ERRORS.END_TIME_BEFORE_START');
      expect(component.validateCurrentSchedule(false)).toBe(false);
    });

    it('should allow earlier end clock time when end date is greater than start date', () => {
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-15');

      component.draft.startDate = '2026-10-20';
      component.multiDay = true;
      component.draft.endDate = '2026-10-21';
      component.draft.allDay = false;
      component.draft.openEnd = false;
      component.draft.from = '22:00';
      component.draft.to = '02:00'; // Overnight to next day

      component.onTimeChange();

      expect(component.scheduleErrors['to']).toBeUndefined();
      expect(component.validateCurrentSchedule(false)).toBe(true);
    });

    it('should display required star beside media section title and dropzone button', async () => {
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      const stars = fixture.nativeElement.querySelectorAll('.required-star');
      expect(stars.length).toBeGreaterThanOrEqual(2);

      const sectionTitle = fixture.nativeElement.querySelector('.section-header .section-title');
      expect(sectionTitle).toBeTruthy();
    });

    it('should detect past event, lock dates, show read-only banner, and block edits', async () => {
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-15');
      const pastEvent: VamoEvent = {
        id: 'past-123',
        name: 'Old Beach Party',
        status: 'published',
        startDate: '2026-09-01',
        endDate: '2026-09-02',
      };
      businessServiceSpy.getEventById.mockResolvedValue(pastEvent);

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      component.eventId = 'past-123';
      component.isEditMode = true;

      await component.loadExistingEvent('past-123');
      fixture.detectChanges();

      expect(component.isPastEvent).toBe(true);
      expect(component.datesLocked).toBe(true);

      const pastAlert = fixture.nativeElement.querySelector('.alert-warning');
      expect(pastAlert).toBeTruthy();
      expect(pastAlert.textContent).toContain('Past Event');

      expect(component.validateForm(false)).toBe(false);
      expect(component.errorMessage).toBe('Past events cannot be edited. Please copy as a new post instead.');
    });

    it('should copy past event as new draft and navigate to editor', async () => {
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-15');
      const pastEvent: VamoEvent = {
        id: 'past-123',
        name: 'Old Beach Party',
        status: 'published',
        startDate: '2026-09-01',
      };
      businessServiceSpy.getEventById.mockResolvedValue(pastEvent);
      businessServiceSpy.duplicateEventAsDraft.mockResolvedValue('new-copy-id');

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      component.eventId = 'past-123';
      component.isEditMode = true;

      await component.loadExistingEvent('past-123');
      await component.copyPastEvent();

      expect(businessServiceSpy.duplicateEventAsDraft).toHaveBeenCalledWith(pastEvent);
      expect(router.navigate).toHaveBeenCalledWith(['/app/listings/edit', 'new-copy-id']);
    });
  });

  describe('Draft Minimal Validation & Session Recovery', () => {
    it('should allow saving a draft with only name filled (no category, no description)', async () => {
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();

      component.draft.name = 'Minimal Draft Title';
      component.draft.category = undefined as any;
      component.draft.description = '';

      expect(component.validateForm(false)).toBe(true);

      await component.saveDraft();
      expect(businessServiceSpy.createEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Minimal Draft Title',
          status: 'draft',
        }),
        [],
        ['area-1']
      );
    });

    it('should persist draft recovery data to sessionStorage on edit without credentials', () => {
      sessionStorage.clear();
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;

      component.draft.name = 'Unsaved In-Progress Post';
      component.draft.description = 'Typing some details before session times out';
      component.markDirty();

      const stored = sessionStorage.getItem('vamo_editor_recovery_new');
      expect(stored).toBeTruthy();
      const parsed = JSON.parse(stored!);
      expect(parsed.name).toBe('Unsaved In-Progress Post');
      expect(parsed.description).toBe('Typing some details before session times out');
      // Must NEVER contain passwords, tokens, or credentials
      expect(parsed.password).toBeUndefined();
      expect(parsed.token).toBeUndefined();
      expect(parsed.access_token).toBeUndefined();
      expect(parsed.refresh_token).toBeUndefined();
    });

    it('should restore draft recovery data on reload', async () => {
      sessionStorage.setItem('vamo_editor_recovery_new', JSON.stringify({
        name: 'Recovered Draft',
        description: 'Recovered description text',
        mode: 'single',
      }));

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();

      expect(component.draft.name).toBe('Recovered Draft');
      expect(component.draft.description).toBe('Recovered description text');
      expect(component.isDirty).toBe(true);
      sessionStorage.clear();
    });

    it('should clear draft recovery data on successful save', async () => {
      sessionStorage.setItem('vamo_editor_recovery_new', JSON.stringify({
        name: 'Draft to Save',
      }));

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();

      component.draft.name = 'Draft to Save';
      await component.saveDraft();

      expect(sessionStorage.getItem('vamo_editor_recovery_new')).toBeNull();
    });
  });

  describe('Drag-and-Drop Image Uploads & Event Description Paragraph Preservation', () => {
    const MULTILINE_FIXTURE =
      'First paragraph, first line.\nSecond line.\n\nSecond paragraph with accents: República Dominicana 🌴';

    beforeEach(async () => {
      sessionStorage.clear();
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();
      await fixture.whenStable();
    });

    it('highlights dropzone on file dragenter/dragover, handles nested dragenter/dragleave without flickering, and resets on drop', async () => {
      const fileDragEvent = () => {
        const preventDefault = vi.fn();
        const stopPropagation = vi.fn();
        return {
          preventDefault,
          stopPropagation,
          dataTransfer: {
            types: ['Files'],
            files: [new File(['img'], 'flyer.jpg', { type: 'image/jpeg' })] as unknown as FileList,
            dropEffect: 'none',
          },
        } as unknown as DragEvent;
      };

      const enterOuter = fileDragEvent();
      component.onPhotoDragEnter(enterOuter);
      expect(enterOuter.preventDefault).toHaveBeenCalled();
      expect(component.isPhotoDragOver).toBe(true);

      // Nested child dragenter increments depth to 2
      const enterInner = fileDragEvent();
      component.onPhotoDragEnter(enterInner);
      expect(component.isPhotoDragOver).toBe(true);

      // Leaving inner child decrements depth to 1 -> highlight stays true (no flicker)
      const leaveInner = fileDragEvent();
      component.onPhotoDragLeave(leaveInner);
      expect(component.isPhotoDragOver).toBe(true);

      // Leaving outer container decrements depth to 0 -> highlight resets
      const leaveOuter = fileDragEvent();
      component.onPhotoDragLeave(leaveOuter);
      expect(component.isPhotoDragOver).toBe(false);

      // Dragover sets copy dropEffect and active state
      const overEvt = fileDragEvent();
      component.onPhotoDragOver(overEvt);
      expect(overEvt.preventDefault).toHaveBeenCalled();
      expect(overEvt.dataTransfer!.dropEffect).toBe('copy');
      expect(component.isPhotoDragOver).toBe(true);
      fixture.detectChanges();

      const dropzoneEl = fixture.nativeElement.querySelector('.upload-dropzone-btn');
      expect(dropzoneEl.classList.contains('drag-over')).toBe(true);

      // Drop resets highlight, prevents browser navigation, opens image editor, and adds file on apply
      const dropEvt = fileDragEvent();
      component.onPhotoDrop(dropEvt);
      expect(dropEvt.preventDefault).toHaveBeenCalled();
      expect(dropEvt.stopPropagation).toHaveBeenCalled();
      expect(component.isPhotoDragOver).toBe(false);
      expect(component.activeImageEditor).toBeTruthy();
      component.onImageEditorApplied({ file: component.activeImageEditor!.file, mode: 'full' });
      await Promise.resolve();
      expect(component.selectedNewFiles.length).toBe(1);
      expect(component.selectedNewFiles[0].name).toBe('flyer.jpg');
      expect(component.isDirty).toBe(true);
    });

    it('rejects unsupported file types and oversized files (>10MB) on drop with localized EN/ES validation error', () => {
      i18nService.setLang('en');
      fixture.detectChanges();

      const badTypeDrop = {
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        dataTransfer: {
          types: ['Files'],
          files: [new File(['pdf'], 'flyer.pdf', { type: 'application/pdf' })] as unknown as FileList,
        },
      } as unknown as DragEvent;

      component.onPhotoDrop(badTypeDrop);
      expect(component.selectedNewFiles.length).toBe(0);
      expect(component.errorMessage).toBe('Unsupported image format. Please use JPG, PNG, or WebP.');

      i18nService.setLang('es');
      const oversizedFile = new File(['x'], 'huge.png', { type: 'image/png' });
      Object.defineProperty(oversizedFile, 'size', { value: 11 * 1024 * 1024 });
      const oversizedDrop = {
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        dataTransfer: {
          types: ['Files'],
          files: [oversizedFile] as unknown as FileList,
        },
      } as unknown as DragEvent;

      component.onPhotoDrop(oversizedDrop);
      expect(component.selectedNewFiles.length).toBe(0);
      expect(component.errorMessage).toBe('La imagen supera el límite de 10 MB. Elige un archivo más pequeño.');
      i18nService.setLang('en');
    });

    it('ignores remote URL drops (without local files) and drops when disabled/past event', () => {
      const remoteUrlDrop = {
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        dataTransfer: {
          types: ['text/uri-list'],
          files: [] as unknown as FileList,
        },
      } as unknown as DragEvent;

      component.onPhotoDrop(remoteUrlDrop);
      expect(component.selectedNewFiles.length).toBe(0);

      // Disabled when past event
      component.isPastEvent = true;
      const validDropWhilePast = {
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        dataTransfer: {
          types: ['Files'],
          files: [new File(['img'], 'photo.png', { type: 'image/png' })] as unknown as FileList,
        },
      } as unknown as DragEvent;

      component.onPhotoDrop(validDropWhilePast);
      expect(component.selectedNewFiles.length).toBe(0);
    });

    it('supports keyboard Enter and Space activation on the photo upload dropzone', () => {
      const fileInput = document.createElement('input');
      const clickSpy = vi.spyOn(fileInput, 'click').mockImplementation(() => {});
      const keyEvt = new KeyboardEvent('keydown', { key: 'Enter' });
      const preventSpy = vi.spyOn(keyEvt, 'preventDefault');

      component.onDropzoneKeydown(keyEvt, fileInput);
      expect(preventSpy).toHaveBeenCalled();
      expect(clickSpy).toHaveBeenCalled();
    });

    it('preserves multi-paragraph descriptions and single line breaks across input, CRLF normalization, save payload, reload, and preview', async () => {
      // Simulate pasting text with CRLF line endings and blank lines between paragraphs
      const crlfInput = MULTILINE_FIXTURE.replace(/\n/g, '\r\n');
      component.onDescriptionChange(crlfInput);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.draft.description).toBe(MULTILINE_FIXTURE);

      // Live preview element renders exact multi-paragraph text with pre-wrap styling
      const previewDescEl = fixture.nativeElement.querySelector('.phone-desc') as HTMLElement;
      expect(previewDescEl).toBeTruthy();
      expect(previewDescEl.textContent).toBe(MULTILINE_FIXTURE);

      // Session recovery stores normalized multiline description
      const stored = JSON.parse(sessionStorage.getItem('vamo_editor_recovery_new')!);
      expect(stored.description).toBe(MULTILINE_FIXTURE);

      // Save payload preserves exact paragraph breaks and single line breaks
      component.draft.name = 'Sunset Acoustic Session';
      component.draft.category = 'music';
      component.draft.address = 'Playa Bonita';
      component.draft.startDate = '2026-11-20';
      component.existingImages = [{ junctionId: 1, url: 'https://example.com/1.jpg' }];

      await component.publishListing();

      expect(businessServiceSpy.createEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          description: MULTILINE_FIXTURE,
        }),
        expect.anything(),
        expect.anything()
      );

      // Reloading existing event preserves exact multiline description in textarea and preview
      businessServiceSpy.getEventById.mockResolvedValueOnce({
        id: 'ev-multiline-1',
        name: 'Sunset Acoustic Session',
        category: 'music',
        description: MULTILINE_FIXTURE,
        status: 'published',
        startDate: '2026-11-20',
      });

      await component.loadExistingEvent('ev-multiline-1');
      fixture.detectChanges();
      await fixture.whenStable();

      const textarea = fixture.nativeElement.querySelector('#event-desc') as HTMLTextAreaElement;
      expect(textarea.value).toBe(MULTILINE_FIXTURE);
      const reloadedPreview = fixture.nativeElement.querySelector('.phone-desc') as HTMLElement;
      expect(reloadedPreview.textContent).toBe(MULTILINE_FIXTURE);
    });

    it('renders HTML-like strings in event description safely as literal text without injecting DOM elements', async () => {
      const unsafeText = 'Line 1 <script>alert(1)</script>\n\n<b>Bold tag as plain text</b>';
      component.onDescriptionChange(unsafeText);
      fixture.detectChanges();
      await fixture.whenStable();

      const previewDescEl = fixture.nativeElement.querySelector('.phone-desc') as HTMLElement;
      expect(previewDescEl).toBeTruthy();
      expect(previewDescEl.textContent).toBe(unsafeText);
      expect(previewDescEl.querySelector('script')).toBeNull();
      expect(previewDescEl.querySelector('b')).toBeNull();
    });
  });

  describe('Image Upload Guidance & Simulated Mobile Placement Previews', () => {
    beforeEach(async () => {
      sessionStorage.clear();
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();
      await fixture.whenStable();
    });

    it('renders concise EN and ES event photo size and safe-area guidance without rejecting non-square images', async () => {
      i18nService.setLang('en');
      fixture.detectChanges();

      const sizeEl = fixture.nativeElement.querySelector('.photo-guidance-size') as HTMLElement;
      const safeAreaEl = fixture.nativeElement.querySelector('.photo-guidance-safe-area') as HTMLElement;
      expect(sizeEl).toBeTruthy();
      expect(safeAreaEl).toBeTruthy();
      expect(sizeEl.textContent?.trim()).toBe('Ideal: square photos (1:1), at least 1200 × 1200 px. Other sizes work too.');
      expect(safeAreaEl.textContent?.trim()).toBe(
        'Crop to a square or keep the full image (shown over a blurred copy so text is never cut off). Click the crop button on a new photo to adjust it anytime.'
      );

      i18nService.setLang('es');
      fixture.detectChanges();

      expect(sizeEl.textContent?.trim()).toBe('Ideal: fotos cuadradas (1:1), mínimo 1200 × 1200 px. Otros tamaños también funcionan.');
      expect(safeAreaEl.textContent?.trim()).toBe(
        'Recorta en cuadrado o mantén la imagen completa (se muestra sobre una copia difuminada para no cortar el texto). Haz clic en el botón de recorte de una foto nueva para ajustarla.'
      );

      // Guidance is advisory only: uploading non-square images opens editor and accepts full image
      const portraitOrSquareFile = new File(['img-bytes'], 'portrait-poster.png', { type: 'image/png' });
      const pending = component.handleSelectedFiles([portraitOrSquareFile]);
      expect(component.activeImageEditor).toBeTruthy();
      component.onImageEditorApplied({ file: portraitOrSquareFile, mode: 'full' });
      await pending;
      expect(component.errorMessage).toBeNull();
      expect(component.selectedNewFiles.length).toBe(1);
    });

    it('renders EN/ES placement selector ("Preview image as") and "Approximate mobile preview" label, defaulting to Event Details', () => {
      i18nService.setLang('en');
      fixture.detectChanges();

      expect(component.previewPlacement).toBe('event_details');

      const approxNote = fixture.nativeElement.querySelector('.preview-approx-note') as HTMLElement;
      const placementLabel = fixture.nativeElement.querySelector('.preview-placement-label') as HTMLElement;
      const placementBtns = Array.from(
        fixture.nativeElement.querySelectorAll('.preview-placement-btn')
      ) as HTMLButtonElement[];

      expect(approxNote.textContent?.trim()).toBe('Approximate mobile preview');
      expect(placementLabel.textContent?.trim()).toBe('Preview image as');
      expect(placementBtns.map((b) => b.textContent?.trim())).toEqual([
        'Event Details',
        'Main Feed',
        'Main Banner',
      ]);
      expect(placementBtns[0].classList.contains('active')).toBe(true);
      expect(placementBtns[0].getAttribute('aria-pressed')).toBe('true');

      i18nService.setLang('es');
      fixture.detectChanges();

      expect(approxNote.textContent?.trim()).toBe('Vista previa móvil aproximada');
      expect(placementLabel.textContent?.trim()).toBe('Vista previa de la imagen');
      expect(placementBtns.map((b) => b.textContent?.trim())).toEqual([
        'Detalles del evento',
        'Feed principal',
        'Banner principal',
      ]);
    });

    it('shows an empty image state when no event photo is available and renders the image across all 3 placement modes without altering saved data or dirty state', () => {
      // Initial create state has no images -> empty state rendered instead of broken placeholder img
      expect(component.hasPreviewImage()).toBe(false);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.phone-cover-img')).toBeNull();
      const emptyStateEl = fixture.nativeElement.querySelector('.phone-image-empty-state') as HTMLElement;
      expect(emptyStateEl).toBeTruthy();
      expect(emptyStateEl.textContent).toContain('No photo yet');

      // Add two existing images and reset dirty state to verify mode switching is purely visual
      component.existingImages = [
        { junctionId: 11, url: 'https://api.vamo-app.com/assets/photo-first.jpg' },
        { junctionId: 12, url: 'https://api.vamo-app.com/assets/photo-second.jpg' },
      ];
      component.isDirty = false;
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();

      expect(component.hasPreviewImage()).toBe(true);
      expect(fixture.nativeElement.querySelector('.phone-image-empty-state')).toBeNull();

      let imageWrap = fixture.nativeElement.querySelector('.phone-card-image-wrap') as HTMLElement;
      let coverImg = fixture.nativeElement.querySelector('.phone-cover-img') as HTMLImageElement;
      expect(coverImg).toBeTruthy();
      expect(coverImg.getAttribute('src')).toBe('https://api.vamo-app.com/assets/photo-first.jpg');
      expect(imageWrap.classList.contains('placement-image-event_details')).toBe(true);
      expect(fixture.nativeElement.querySelector('.phone-view-event-details')).toBeTruthy();

      // Switch to What's Hot
      const whatsHotBtn = fixture.nativeElement.querySelector(
        '.preview-placement-btn[data-placement="whats_hot"]'
      ) as HTMLButtonElement;
      whatsHotBtn.click();
      fixture.detectChanges();

      imageWrap = fixture.nativeElement.querySelector('.phone-card-image-wrap') as HTMLElement;
      coverImg = fixture.nativeElement.querySelector('.phone-cover-img') as HTMLImageElement;
      expect(component.previewPlacement).toBe('whats_hot');
      expect(fixture.nativeElement.querySelector('.phone-view-whats-hot')).toBeTruthy();
      expect(imageWrap.classList.contains('placement-image-whats_hot')).toBe(true);
      expect(coverImg.getAttribute('src')).toBe('https://api.vamo-app.com/assets/photo-first.jpg');
      expect(component.isDirty).toBe(false);

      // Switch to Main Banner
      const mainBannerBtn = fixture.nativeElement.querySelector(
        '.preview-placement-btn[data-placement="main_banner"]'
      ) as HTMLButtonElement;
      mainBannerBtn.click();
      fixture.detectChanges();

      imageWrap = fixture.nativeElement.querySelector('.phone-card-image-wrap') as HTMLElement;
      coverImg = fixture.nativeElement.querySelector('.phone-cover-img') as HTMLImageElement;
      expect(component.previewPlacement).toBe('main_banner');
      expect(fixture.nativeElement.querySelector('.phone-view-main-banner')).toBeTruthy();
      expect(imageWrap.classList.contains('placement-image-main_banner')).toBe(true);
      expect(coverImg.getAttribute('src')).toBe('https://api.vamo-app.com/assets/photo-first.jpg');
      expect(component.isDirty).toBe(false);

      // Selecting the second thumbnail updates the previewed image across modes without mutating existingImages order or dirty state
      const photoCards = fixture.nativeElement.querySelectorAll('.photo-preview-card');
      expect(photoCards.length).toBe(2);
      photoCards[1].click();
      fixture.detectChanges();

      coverImg = fixture.nativeElement.querySelector('.phone-cover-img') as HTMLImageElement;
      expect(coverImg.getAttribute('src')).toBe('https://api.vamo-app.com/assets/photo-second.jpg');
      expect(component.existingImages.map((i) => i.junctionId)).toEqual([11, 12]);
      expect(component.isDirty).toBe(false);
    });

    it('renders distinct mobile app structures for Event Details, What’s Hot, and Main Banner placements', () => {
      component.existingImages = [
        { junctionId: 21, url: 'https://api.vamo-app.com/assets/beach-party.jpg' },
      ];
      component.draft.name = 'Sunset Rooftop Sessions';
      component.draft.description = 'First paragraph of event details.\n\nSecond paragraph after blank line.';
      component.draft.address = 'Calle Pedro Clisante, Sosúa';
      component.draft.price = '1500';
      component.draft.hasPromotion = true;
      component.draft.promoText = '2x1 cocktails before 8 PM';
      component.draft.mode = 'recurring';
      component.draft.recurring = { days: ['fri', 'sat'] };
      component.draft.from = '20:00';
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();

      // 1. Event Details mode: full-width hero, meta rows, 3 consumer action buttons, description glass card, promotion glass card
      expect(component.previewPlacement).toBe('event_details');
      expect(fixture.nativeElement.querySelector('.phone-view-event-details')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.phone-details-actions')).toBeTruthy();
      expect(fixture.nativeElement.querySelectorAll('.action-icon-btn').length).toBe(3);
      expect(fixture.nativeElement.querySelector('.phone-desc')?.textContent).toBe(
        'First paragraph of event details.\n\nSecond paragraph after blank line.'
      );
      expect(fixture.nativeElement.querySelector('.phone-promo-glass-card .phone-promo-body')?.textContent?.trim()).toBe(
        '2x1 cocktails before 8 PM'
      );
      // No hero placement badges unless the event actually has banner/what's hot placement
      expect(fixture.nativeElement.querySelector('.phone-hero-badges')).toBeNull();

      component.originalEvent = { id: 'evt-1', is_main_banner: true, is_whats_hot: true } as any;
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
      const heroBadges = fixture.nativeElement.querySelectorAll('.hero-badge');
      expect(heroBadges.length).toBe(1);
      expect(heroBadges[0].textContent).toContain('Fully Featured');

      // 2. What’s Hot mode: home-screen horizontal card with pink title, yellow promo badge, and no full event description body
      component.setPreviewPlacement('whats_hot');
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.phone-view-whats-hot')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.phone-whats-hot-card')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.whats-hot-promo-badge')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.whats-hot-card-title')?.textContent?.trim()).toBe(
        'Sunset Rooftop Sessions'
      );
      expect(fixture.nativeElement.querySelector('.phone-desc')).toBeNull();
      expect(fixture.nativeElement.querySelector('.phone-details-actions')).toBeNull();

      // 3. Main Banner mode: home-screen full-width hero banner with bottom overlay, recurring + promo icons, and no full event description body
      component.setPreviewPlacement('main_banner');
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.phone-view-main-banner')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.phone-banner-overlay')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.phone-banner-title')?.textContent?.trim()).toBe(
        'Sunset Rooftop Sessions'
      );
      expect(fixture.nativeElement.querySelector('.phone-banner-repeat-icon')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.phone-banner-promo-icon')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.phone-desc')).toBeNull();
      expect(fixture.nativeElement.querySelector('.phone-details-actions')).toBeNull();
    });

    it('scales the simulated phone frame uniformly by both width and height so the full phone fits in view', () => {
      expect(component.simulatedPhoneViewportWidth).toBe(330);
      expect(component.simulatedPhoneViewportHeight).toBe(560);
      expect(component.simulatedPhoneFrameWidth).toBe(358);
      expect(component.simulatedPhoneFrameHeight).toBe(624);

      // Width-constrained case (286.4px width = 0.8x of 358px, plenty of height)
      component.updatePhonePreviewScale(286.4, 800);
      fixture.detectChanges();

      expect(component.phoneScale).toBeCloseTo(0.8, 3);
      expect(component.phoneStageWidthPx).toBe(Math.ceil(358 * component.phoneScale));
      expect(component.phoneStageHeightPx).toBe(Math.ceil(624 * component.phoneScale));
      const phoneFrame = fixture.nativeElement.querySelector('.phone-frame') as HTMLElement;
      expect(phoneFrame.style.transform).toContain('scale(0.8)');

      // Height-constrained case (full 358px width, but only 468px vertical space = 0.75x of 624px)
      component.updatePhonePreviewScale(358, 468);
      fixture.detectChanges();

      expect(component.phoneScale).toBeCloseTo(0.75, 3);
      expect(component.phoneStageWidthPx).toBe(Math.ceil(358 * 0.75));
      expect(component.phoneStageHeightPx).toBe(468);

      // Restoring full width and height resets scale to 1
      component.updatePhonePreviewScale(358, 700);
      fixture.detectChanges();
      expect(component.phoneScale).toBe(1);
      expect(component.phoneStageWidthPx).toBe(358);
      expect(component.phoneStageHeightPx).toBe(624);
    });
  });

  describe('Post-Release Alignment: Category Icons, Pricing Units, Image Fitting & Event Links', () => {
    beforeEach(async () => {
      sessionStorage.clear();
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();
      await fixture.whenStable();
    });

    it('renders all 9 supplied PNG category icons in the category selector without emoji placeholders', () => {
      const categoryButtons = Array.from(
        fixture.nativeElement.querySelectorAll('.category-grid .category-card-btn')
      ) as HTMLButtonElement[];
      expect(categoryButtons.length).toBe(9);

      const expectedIcons = [
        '/assets/category-icons/music_nightlife.png',
        '/assets/category-icons/Food_drink.png',
        '/assets/category-icons/excursion.png',
        '/assets/category-icons/Wellness.png',
        '/assets/category-icons/arts_and_culture.png',
        '/assets/category-icons/sports_outdoor.png',
        '/assets/category-icons/personalized.png',
        '/assets/category-icons/celebrations_festivities.png',
        '/assets/category-icons/other.png',
      ];

      const renderedIcons = categoryButtons.map((btn) => {
        const img = btn.querySelector('img.cat-icon-img') as HTMLImageElement | null;
        expect(img).toBeTruthy();
        expect(img?.getAttribute('aria-hidden')).toBe('true');
        expect(btn.querySelector('.cat-emoji')).toBeNull();
        return img?.getAttribute('src');
      });

      expect(renderedIcons).toEqual(expectedIcons);

      // Selecting a category sets aria-pressed="true" and updates draft.category
      categoryButtons[2].click(); // Excursions & Tours ('excursions')
      fixture.detectChanges();
      expect(component.draft.category).toBe('excursions');
      expect(categoryButtons[2].getAttribute('aria-pressed')).toBe('true');
      expect(categoryButtons[0].getAttribute('aria-pressed')).toBe('false');
    });

    it('supports all 4 mobile app pricing units (per_person, per_group, per_week, per_month) with EN/ES labels and suffixes', async () => {
      expect(component.draft.price_unit).toBe('per_person');

      // Switch to paid pricing model
      component.setPricingModel('paid');
      component.draft.price = 60;
      fixture.detectChanges();

      i18nService.setLang('en');
      fixture.detectChanges();

      const unitBtnsEn = Array.from(
        fixture.nativeElement.querySelectorAll('.price-unit-selector .price-unit-btn')
      ) as HTMLButtonElement[];
      expect(unitBtnsEn.map((b) => b.textContent?.trim())).toEqual([
        'Per person',
        'Per group',
        'Per week',
        'Per month',
      ]);
      expect(component.formatPreviewPrice()).toBe('USD $60.00 / person');
      expect(component.formatEventDetailsPrice()).toBe('$60.00 / person');

      // Select 'per_group'
      unitBtnsEn[1].click();
      fixture.detectChanges();
      expect(component.draft.price_unit).toBe('per_group');
      expect(component.formatPreviewPrice()).toBe('USD $60.00 / group');
      expect(component.formatEventDetailsPrice()).toBe('$60.00 / group');

      // Switch to Spanish
      i18nService.setLang('es');
      fixture.detectChanges();
      const unitBtnsEs = Array.from(
        fixture.nativeElement.querySelectorAll('.price-unit-selector .price-unit-btn')
      ) as HTMLButtonElement[];
      expect(unitBtnsEs.map((b) => b.textContent?.trim())).toEqual([
        'Por persona',
        'Por grupo',
        'Por semana',
        'Por mes',
      ]);
      expect(component.formatPreviewPrice()).toBe('USD $60.00 / grupo');
      expect(component.formatEventDetailsPrice()).toBe('$60.00 / grupo');

      // Persist price_unit on save when paid, and null it when free
      i18nService.setLang('en');
      component.draft.name = 'Catamaran Group Charter';
      component.draft.category = 'excursions';
      component.draft.description = 'Private catamaran excursion along Samaná bay.';
      await component.saveDraft();

      expect(businessServiceSpy.createEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          isFree: false,
          contactForPrice: false,
          price: 60,
          price_unit: 'per_group',
        }),
        expect.anything(),
        expect.anything()
      );

      businessServiceSpy.updateEvent.mockClear();
      component.setPricingModel('free');
      await component.saveDraft();
      expect(businessServiceSpy.updateEvent).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          isFree: true,
          price_unit: null,
        }),
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.anything()
      );
    });

    it('uses FitImageComponent to show narrow/portrait flyers uncropped with a blurred backdrop while keeping 3:2 landscape images as cover', () => {
      component.existingImages = [
        { junctionId: 50, url: 'https://api.vamo-app.com/assets/portrait-flyer.jpg' },
      ];
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();

      const fitImageEl = fixture.nativeElement.querySelector(
        '.phone-card-image-wrap app-fit-image'
      ) as HTMLElement;
      expect(fitImageEl).toBeTruthy();

      const mainImg = fitImageEl.querySelector('img.phone-cover-img') as HTMLImageElement;
      expect(mainImg).toBeTruthy();

      // Mock container box as 330x210 (ratio ~1.57) and image as portrait 800x1200 (ratio ~0.67 < 1.57 * 0.85)
      Object.defineProperty(fitImageEl, 'clientWidth', { value: 330, configurable: true });
      Object.defineProperty(fitImageEl, 'clientHeight', { value: 210, configurable: true });
      Object.defineProperty(mainImg, 'naturalWidth', { value: 800, configurable: true });
      Object.defineProperty(mainImg, 'naturalHeight', { value: 1200, configurable: true });

      mainImg.dispatchEvent(new Event('load'));
      fixture.detectChanges();

      expect(fitImageEl.classList.contains('fit-image--contain')).toBe(true);
      expect(fitImageEl.querySelector('.fit-image-backdrop')).toBeTruthy();

      // Now simulate a 3:2 landscape image (1200x800, ratio 1.5 >= 1.57 * 0.85)
      Object.defineProperty(mainImg, 'naturalWidth', { value: 1200, configurable: true });
      Object.defineProperty(mainImg, 'naturalHeight', { value: 800, configurable: true });

      mainImg.dispatchEvent(new Event('load'));
      fixture.detectChanges();

      expect(fitImageEl.classList.contains('fit-image--contain')).toBe(false);
      expect(fitImageEl.querySelector('.fit-image-backdrop')).toBeNull();
    });

    it('resolves the canonical event URL (https://app.vamo-app.com/event/:id) without adding a public-facing View on VAMO button', async () => {
      businessServiceSpy.getEventById.mockResolvedValueOnce({
        id: 'ev-live-99',
        name: 'Published Beach Concert',
        status: 'published',
        category: 'live',
        startDate: '2026-12-15',
        from: '20:00',
        to: '23:30',
      });

      component.isEditMode = true;
      component.eventId = 'ev-live-99';
      await component.loadExistingEvent('ev-live-99');
      fixture.detectChanges();

      expect(component.getPublicEventLink()).toBe('https://app.vamo-app.com/event/ev-live-99');
      expect(fixture.nativeElement.querySelector('.view-on-vamo-btn')).toBeNull();
    });
  });

  describe('Task B — Event Schedule Editing (Published Events Within 24h & DR Timezone)', () => {
    it('1. Published event starting in 2 hours -> date is editable (not locked or disabled)', async () => {
      mockParamId = 'ev-starts-in-2h';
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-01');
      businessServiceSpy.getEventById.mockResolvedValueOnce({
        ...mockExistingEvent,
        id: 'ev-starts-in-2h',
        status: 'published',
        mode: 'single',
        startDate: '2026-10-01',
        from: '16:00',
        to: '19:00',
        provider: 'provider-999',
      });

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      expect(component.isPastEvent).toBe(false);
      expect(component.datesLocked).toBe(false);
      expect(fixture.nativeElement.querySelector('.locked-schedule-notice')).toBeNull();

      component.draft.startDate = '2026-10-02';
      component.onStartDateChange();
      expect(component.draft.startDate).toBe('2026-10-02');
      expect(component.isDirty).toBe(true);
    });

    it('2. Published event starting in 2 hours -> start time and end time are editable', async () => {
      mockParamId = 'ev-starts-in-2h-times';
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-01');
      businessServiceSpy.getEventById.mockResolvedValueOnce({
        ...mockExistingEvent,
        id: 'ev-starts-in-2h-times',
        status: 'published',
        mode: 'single',
        startDate: '2026-10-01',
        from: '16:00',
        to: '19:00',
        provider: 'provider-999',
      });

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      expect(component.datesLocked).toBe(false);

      component.draft.from = '17:30';
      component.onTimeChange();
      expect(component.draft.from).toBe('17:30');
      expect(component.isDirty).toBe(true);

      component.isDirty = false;
      component.draft.to = '21:30';
      component.onTimeChange();
      expect(component.draft.to).toBe('21:30');
      expect(component.isDirty).toBe(true);
    });

    it('3. Published event starting in 1 hour -> date/time changes save to Directus', async () => {
      mockParamId = 'ev-starts-in-1h';
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-01');
      businessServiceSpy.getEventById.mockResolvedValueOnce({
        ...mockExistingEvent,
        id: 'ev-starts-in-1h',
        status: 'published',
        mode: 'single',
        startDate: '2026-10-01',
        from: '15:00',
        to: '18:00',
        provider: 'provider-999',
      });

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      component.draft.startDate = '2026-10-02';
      component.onStartDateChange();
      component.draft.from = '18:30';
      component.draft.to = '22:00';
      component.onTimeChange();

      await component.publishListing();

      expect(businessServiceSpy.updateEvent).toHaveBeenCalledWith(
        'ev-starts-in-1h',
        expect.objectContaining({
          startDate: '2026-10-02',
          from: '18:30',
          to: '22:00',
          status: 'published',
        }),
        [],
        [],
        ['area-1'],
        [201],
        expect.anything()
      );
      expect(router.navigate).toHaveBeenCalledWith(['/app/listings']);
    });

    it('4. Published event starting tomorrow -> date/time editable and saveable', async () => {
      mockParamId = 'ev-starts-tomorrow';
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-01');
      businessServiceSpy.getEventById.mockResolvedValueOnce({
        ...mockExistingEvent,
        id: 'ev-starts-tomorrow',
        status: 'published',
        mode: 'single',
        startDate: '2026-10-02',
        from: '19:00',
        to: '23:00',
        provider: 'provider-999',
      });

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      expect(component.datesLocked).toBe(false);

      component.draft.startDate = '2026-10-03';
      component.onStartDateChange();
      component.draft.from = '20:00';
      component.draft.to = '23:30';
      component.onTimeChange();

      await component.publishListing();

      expect(businessServiceSpy.updateEvent).toHaveBeenCalledWith(
        'ev-starts-tomorrow',
        expect.objectContaining({
          startDate: '2026-10-03',
          from: '20:00',
          to: '23:30',
          status: 'published',
        }),
        [],
        [],
        ['area-1'],
        [201],
        expect.anything()
      );
    });

    it('5. Draft event -> date/time editable and saveable', async () => {
      mockParamId = 'ev-draft-1';
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-01');
      businessServiceSpy.getEventById.mockResolvedValueOnce({
        ...mockExistingEvent,
        id: 'ev-draft-1',
        status: 'draft',
        mode: 'single',
        startDate: '2026-10-01',
        from: '14:00',
        to: '16:00',
        provider: 'provider-999',
      });

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      expect(component.isDraft).toBe(true);
      expect(component.datesLocked).toBe(false);

      component.draft.startDate = '2026-10-05';
      component.onStartDateChange();
      component.draft.from = '15:30';
      component.draft.to = '18:30';
      component.onTimeChange();

      await component.saveDraft();

      expect(businessServiceSpy.updateEvent).toHaveBeenCalledWith(
        'ev-draft-1',
        expect.objectContaining({
          startDate: '2026-10-05',
          from: '15:30',
          to: '18:30',
          status: 'draft',
        }),
        [],
        [],
        ['area-1'],
        [201],
        expect.anything()
      );
    });

    it('6. Past event -> existing past-event restriction remains enforced (datesLocked = true, save blocked)', async () => {
      mockParamId = 'ev-past-1';
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-01');
      businessServiceSpy.getEventById.mockResolvedValueOnce({
        ...mockExistingEvent,
        id: 'ev-past-1',
        status: 'published',
        mode: 'single',
        startDate: '2026-09-20',
        from: '18:00',
        to: '21:00',
        provider: 'provider-999',
      });

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      expect(component.isPastEvent).toBe(true);
      expect(component.datesLocked).toBe(true);

      // Attempting to change date or save a past event is blocked
      component.onStartDateChange();
      expect(component.isDirty).toBe(false);

      await component.publishListing();
      expect(businessServiceSpy.updateEvent).not.toHaveBeenCalled();
    });

    it('7. Recurring event -> recurring schedule editing remains intact', async () => {
      mockParamId = 'ev-recurring-1';
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-01');
      businessServiceSpy.getEventById.mockResolvedValueOnce({
        ...mockExistingEvent,
        id: 'ev-recurring-1',
        status: 'published',
        mode: 'recurring',
        recurring: { days: ['wed', 'fri'] },
        from: '17:00',
        to: '20:00',
        provider: 'provider-999',
      });

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      expect(component.isPastEvent).toBe(false);
      expect(component.datesLocked).toBe(false);

      component.toggleDay('sat');
      component.draft.from = '18:00';
      component.draft.to = '22:00';
      component.onTimeChange();

      await component.publishListing();

      expect(businessServiceSpy.updateEvent).toHaveBeenCalledWith(
        'ev-recurring-1',
        expect.objectContaining({
          mode: 'recurring',
          recurring: { days: ['wed', 'fri', 'sat'] },
          from: '18:00',
          to: '22:00',
          status: 'published',
        }),
        [],
        [],
        ['area-1'],
        [201],
        expect.anything()
      );
    });

    it('8. Invalid schedule (end before start) -> validation blocks save', async () => {
      mockParamId = 'ev-invalid-schedule';
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-01');
      businessServiceSpy.getEventById.mockResolvedValueOnce({
        ...mockExistingEvent,
        id: 'ev-invalid-schedule',
        status: 'published',
        mode: 'single',
        startDate: '2026-10-05',
        endDate: '2026-10-06',
        from: '18:00',
        to: '21:00',
        provider: 'provider-999',
      });

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      // Multi-day event with endDate earlier than startDate
      component.multiDay = true;
      component.draft.startDate = '2026-10-05';
      component.draft.endDate = '2026-10-02';

      await component.publishListing();

      expect(businessServiceSpy.updateEvent).not.toHaveBeenCalled();
      expect(component.errorMessage).toBe('End date cannot be before start date.');

      // Same-day event with end time earlier than start time (when not allDay / openEnd)
      component.multiDay = false;
      component.draft.endDate = null;
      component.draft.allDay = false;
      component.draft.openEnd = false;
      component.draft.from = '20:00';
      component.draft.to = '19:00';

      await component.publishListing();
      expect(businessServiceSpy.updateEvent).not.toHaveBeenCalled();
      expect(component.errorMessage).toBe('End time cannot be earlier than start time on the same date.');
    });

    it('9. Timezone edge case near midnight in Dominican Republic (America/Santo_Domingo, UTC-4) -> no false lock or day shift', async () => {
      mockParamId = 'ev-dr-midnight';
      // Simulate 10:00 PM in Dominican Republic on 2026-10-01 (which is already 2026-10-02T02:00:00Z in UTC)
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-01');
      businessServiceSpy.getEventById.mockResolvedValue({
        ...mockExistingEvent,
        id: 'ev-dr-midnight',
        status: 'published',
        mode: 'single',
        startDate: '2026-10-01T00:00:00.000Z',
        from: '22:30',
        to: '23:45',
        provider: 'provider-999',
      });

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      expect(component.draft.startDate).toBe('2026-10-01');
      expect(component.isPastEvent).toBe(false);
      expect(component.datesLocked).toBe(false);

      await component.publishListing();

      expect(businessServiceSpy.updateEvent).toHaveBeenCalledWith(
        'ev-dr-midnight',
        expect.objectContaining({
          startDate: '2026-10-01',
          from: '22:30',
          to: '23:45',
          status: 'published',
        }),
        [],
        [],
        ['area-1'],
        [201],
        expect.anything()
      );
    });

    it('10. Non-owner / unauthorized user -> cannot load or edit another business’s event', async () => {
      mockParamId = 'ev-other-business';
      businessServiceSpy.getEventById.mockResolvedValueOnce({
        ...mockExistingEvent,
        id: 'ev-other-business',
        status: 'published',
        provider: 'provider-other-888', // belongs to a different business than mockUser.provider_link.id ('provider-999')
      });

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      expect(component.originalEvent).toBeNull();
      expect(component.errorMessage).toBe(
        "We couldn't make that change. This action is not available for your account."
      );

      // Even if originalEvent were tampered with in memory, executeSave blocks saving another business's event
      component.originalEvent = {
        ...mockExistingEvent,
        id: 'ev-other-business',
        provider: { id: 'provider-other-888' } as any,
      };
      await component.publishListing();
      expect(businessServiceSpy.updateEvent).not.toHaveBeenCalled();
    });

    it('11. Edited published event remains published unless the user explicitly pauses/unpublishes it', async () => {
      mockParamId = 'ev-stay-published';
      businessServiceSpy.drTodayStr.mockReturnValue('2026-10-01');
      businessServiceSpy.getEventById.mockResolvedValueOnce({
        ...mockExistingEvent,
        id: 'ev-stay-published',
        status: 'published',
        mode: 'single',
        startDate: '2026-10-01',
        from: '18:00',
        to: '21:00',
        provider: 'provider-999',
      });

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      component.draft.from = '19:00';
      component.onTimeChange();

      await component.publishListing();

      expect(businessServiceSpy.updateEvent).toHaveBeenCalledWith(
        'ev-stay-published',
        expect.objectContaining({
          status: 'published',
          from: '19:00',
        }),
        [],
        [],
        ['area-1'],
        [201],
        expect.anything()
      );
    });
  });

  describe('All-Day, Open-End, Multiday Clearing & Draft Recovery Regressions', () => {
    it('submits allDay: true, from: null, to: null when creating a new All-Day event without leaking 19:00/22:00 defaults', async () => {
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      component.draft.name = 'All-Day Catamaran Tour';
      component.draft.category = 'excursions';
      component.draft.description = 'Full-day catamaran adventure around Samaná Bay.';
      component.draft.startDate = '2026-10-20';
      component.existingImages = [{ junctionId: 10, url: 'https://api.vamo-app.com/assets/img-1' }];

      // Enable Open End first, then switch All Day ON -> openEnd must become inactive and times null
      component.toggleOpenEnd();
      expect(component.draft.openEnd).toBe(true);

      component.toggleAllDay();
      expect(component.draft.allDay).toBe(true);
      expect(component.draft.openEnd).toBe(false);
      expect(component.draft.from).toBeNull();
      expect(component.draft.to).toBeNull();

      await component.publishListing();

      expect(businessServiceSpy.createEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'All-Day Catamaran Tour',
          status: 'published',
          startDate: '2026-10-20',
          endDate: null,
          allDay: true,
          openEnd: false,
          from: null,
          to: null,
        }),
        [],
        ['area-1']
      );
    });

    it('loads an existing All-Day event without injecting hidden 19:00/22:00 times and preserves from: null, to: null on unrelated edits or draft->publish', async () => {
      mockParamId = 'ev-allday-draft-1';
      businessServiceSpy.getEventById.mockResolvedValue({
        ...mockExistingEvent,
        id: 'ev-allday-draft-1',
        status: 'draft',
        mode: 'single',
        startDate: '2026-10-25',
        endDate: null,
        allDay: true,
        openEnd: false,
        from: null,
        to: null,
      });

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();

      expect(component.draft.allDay).toBe(true);
      expect(component.draft.openEnd).toBe(false);
      expect(component.draft.from).toBeNull();
      expect(component.draft.to).toBeNull();

      // Edit an unrelated field and publish the draft
      component.draft.price = 35;
      await component.publishListing();

      expect(businessServiceSpy.updateEvent).toHaveBeenCalledWith(
        'ev-allday-draft-1',
        expect.objectContaining({
          status: 'published',
          price: 35,
          allDay: true,
          openEnd: false,
          from: null,
          to: null,
          endDate: null,
        }),
        [],
        [],
        ['area-1'],
        [201],
        expect.anything()
      );
    });

    it('preserves user-entered times across All-Day toggle on/off and restores sensible defaults when switching an All-Day event to Timed or Open-End', async () => {
      mockParamId = 'ev-allday-existing';
      businessServiceSpy.getEventById.mockResolvedValue({
        ...mockExistingEvent,
        id: 'ev-allday-existing',
        status: 'published',
        mode: 'single',
        startDate: '2026-10-25',
        endDate: null,
        allDay: true,
        openEnd: false,
        from: null,
        to: '22:00:00', // legacy stale time on record must not leak
      });

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      expect(component.draft.from).toBeNull();
      expect(component.draft.to).toBeNull();

      // Switch All Day OFF -> restores clean defaults 19:00 - 22:00
      component.toggleAllDay();
      expect(component.draft.allDay).toBe(false);
      expect(component.draft.from).toBe('19:00');
      expect(component.draft.to).toBe('22:00');

      // User customizes times, toggles All Day ON then OFF -> custom times preserved
      component.draft.from = '16:30';
      component.draft.to = '20:45';
      component.onTimeChange();
      component.toggleAllDay();
      expect(component.draft.from).toBeNull();
      expect(component.draft.to).toBeNull();
      component.toggleAllDay();
      expect(component.draft.from).toBe('16:30');
      expect(component.draft.to).toBe('20:45');

      // Enable Open End -> submits allDay: false, openEnd: true, to: null
      component.toggleOpenEnd();
      expect(component.draft.openEnd).toBe(true);
      expect(component.draft.to).toBeNull();

      await component.publishListing();
      expect(businessServiceSpy.updateEvent).toHaveBeenCalledWith(
        'ev-allday-existing',
        expect.objectContaining({
          allDay: false,
          openEnd: true,
          from: '16:30',
          to: null,
        }),
        [],
        [],
        ['area-1'],
        [201],
        expect.anything()
      );
    });

    it('clears endDate with explicit null when converting a multiday event to single-day', async () => {
      mockParamId = 'ev-multiday-1';
      businessServiceSpy.getEventById.mockResolvedValue({
        ...mockExistingEvent,
        id: 'ev-multiday-1',
        status: 'published',
        mode: 'single',
        startDate: '2026-10-20',
        endDate: '2026-10-22',
        allDay: true,
        openEnd: false,
        from: null,
        to: null,
      });

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      expect(component.multiDay).toBe(true);
      expect(component.draft.endDate).toBe('2026-10-22');

      component.toggleMultiDay();
      expect(component.multiDay).toBe(false);
      expect(component.draft.endDate).toBeNull();

      await component.publishListing();
      expect(businessServiceSpy.updateEvent).toHaveBeenCalledWith(
        'ev-multiday-1',
        expect.objectContaining({
          startDate: '2026-10-20',
          endDate: null,
          allDay: true,
          from: null,
          to: null,
        }),
        [],
        [],
        ['area-1'],
        [201],
        expect.anything()
      );
    });

    it('restores allDay and openEnd from sessionStorage draft recovery with All Day taking precedence over Open End', async () => {
      sessionStorage.setItem('vamo_editor_recovery_new', JSON.stringify({
        name: 'Recovered All-Day Surf Jam',
        category: 'sports',
        description: 'Recovered full-day surf competition on Cabarete beach.',
        mode: 'single',
        startDate: '2026-10-28',
        endDate: '2026-10-29',
        multiDay: true,
        allDay: true,
        openEnd: true, // All Day must take precedence and deactivate openEnd
        from: '19:00',
        to: '22:00',
        address: 'Playa Encuentro',
      }));

      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();

      expect(component.draft.name).toBe('Recovered All-Day Surf Jam');
      expect(component.draft.startDate).toBe('2026-10-28');
      expect(component.draft.endDate).toBe('2026-10-29');
      expect(component.multiDay).toBe(true);
      expect(component.draft.allDay).toBe(true);
      expect(component.draft.openEnd).toBe(false);
      expect(component.draft.from).toBeNull();
      expect(component.draft.to).toBeNull();

      component.existingImages = [{ junctionId: 88, url: 'https://api.vamo-app.com/assets/surf.jpg' }];
      expect(component.validateForm(true)).toBe(true);

      // Also verify Open-End timed recovery when allDay is false
      sessionStorage.setItem('vamo_editor_recovery_new', JSON.stringify({
        name: 'Recovered Open-End Jam',
        mode: 'single',
        startDate: '2026-10-28',
        multiDay: false,
        allDay: false,
        openEnd: true,
        from: '20:30',
        to: null,
      }));

      const fixture2 = TestBed.createComponent(ListingEditorComponent);
      const comp2 = fixture2.componentInstance;
      await comp2.ngOnInit();
      expect(comp2.draft.allDay).toBe(false);
      expect(comp2.draft.openEnd).toBe(true);
      expect(comp2.draft.from).toBe('20:30');
      expect(comp2.draft.to).toBeNull();
      sessionStorage.clear();
    });
  });

  describe('Category Example Tooltips & Personalized Services Label', () => {
    beforeEach(async () => {
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();
    });

    afterEach(() => {
      i18nService.setLang('en');
    });

    it('displays the updated Category subheadline and "Personalized Services" label while keeping internal value "personalized"', () => {
      i18nService.setLang('en');
      fixture.detectChanges();

      const subheadline = fixture.nativeElement.querySelector('.category-subheadline') as HTMLElement;
      expect(subheadline).toBeTruthy();
      expect(subheadline.textContent?.trim()).toBe(
        'Select the category that best matches your event or activity. Hover over a category to see examples.'
      );

      const labelsEn = Array.from(fixture.nativeElement.querySelectorAll('.category-grid .cat-label')).map(
        (el: any) => el.textContent.trim()
      );
      expect(labelsEn).toContain('Personalized Services');
      expect(labelsEn).not.toContain('Personalized');

      // Clicking Personalized Services sets internal value 'personalized'
      const personalizedIndex = component.categories.findIndex((c) => c.value === 'personalized');
      const cardButtons = Array.from(
        fixture.nativeElement.querySelectorAll('.category-grid .category-card-btn')
      ) as HTMLButtonElement[];
      cardButtons[personalizedIndex].click();
      fixture.detectChanges();
      expect(component.draft.category).toBe('personalized');

      // Spanish translation
      i18nService.setLang('es');
      fixture.detectChanges();
      expect(subheadline.textContent?.trim()).toBe(
        'Selecciona la categoría que mejor describa tu evento o actividad. Pasa el cursor sobre una categoría para ver ejemplos.'
      );
      const labelsEs = Array.from(fixture.nativeElement.querySelectorAll('.category-grid .cat-label')).map(
        (el: any) => el.textContent.trim()
      );
      expect(labelsEs).toContain('Servicios personalizados');
    });

    it('renders accessible role="tooltip" popovers linked via aria-describedby for all 9 categories with exact examples in EN and ES', () => {
      i18nService.setLang('en');
      fixture.detectChanges();

      const expectedExamplesEn: Record<string, string> = {
        live: 'Live bands, DJs, karaoke, dance nights',
        food: 'Brunch, happy hours, tastings, dining & drink specials',
        excursions: 'Boat trips, guided tours, ATV rentals, equipment rentals',
        wellness: 'Yoga, massages, spa treatments, meditation, wellness workshops',
        arts: 'Art classes, exhibitions, cultural tours, craft workshops',
        sports: 'Padel, fitness classes, hikes, tournaments',
        personalized: 'Photography sessions, wedding/event planning, private chefs, custom experiences',
        celebrations: 'Holiday events, festivals, themed parties, community celebrations',
        other: "Events, activities, or services that don't fit another category",
      };

      const cardButtons = Array.from(
        fixture.nativeElement.querySelectorAll('.category-grid .category-card-btn')
      ) as HTMLButtonElement[];
      expect(cardButtons.length).toBe(9);

      component.categories.forEach((cat, idx) => {
        const btn = cardButtons[idx];
        const tooltipId = `cat-tooltip-${cat.value}`;
        expect(btn.getAttribute('aria-describedby')).toBe(tooltipId);

        const tooltip = fixture.nativeElement.querySelector(`#${tooltipId}`) as HTMLElement;
        expect(tooltip).toBeTruthy();
        expect(tooltip.getAttribute('role')).toBe('tooltip');
        const examplesEl = tooltip.querySelector('.category-tooltip-examples') as HTMLElement;
        expect(examplesEl.textContent?.trim()).toBe(expectedExamplesEn[cat.value]);
      });

      // Switch to Spanish and verify translated examples
      i18nService.setLang('es');
      fixture.detectChanges();
      const personalizedTooltip = fixture.nativeElement.querySelector(
        '#cat-tooltip-personalized .category-tooltip-examples'
      ) as HTMLElement;
      expect(personalizedTooltip.textContent?.trim()).toBe(
        'Sesiones de fotografía, planificación de bodas y eventos, chefs privados, experiencias a medida'
      );
    });

    it('removes visible question-mark icons and opens/closes category tooltips on hover, keyboard focus, Escape key, touch, and outside click without blocking category selection', () => {
      fixture.detectChanges();

      // Verify no question-mark trigger icons exist on any of the 9 category cards
      expect(fixture.nativeElement.querySelectorAll('.cat-info-trigger').length).toBe(0);

      const wraps = Array.from(
        fixture.nativeElement.querySelectorAll('.category-grid .category-card-wrap')
      ) as HTMLElement[];
      expect(wraps.length).toBe(9);
      wraps.forEach((w) => {
        expect(w.querySelector('.category-card-btn')?.textContent).not.toContain('?');
      });

      const firstWrap = wraps[0]; // 'live'
      const firstBtn = firstWrap.querySelector('.category-card-btn') as HTMLButtonElement;
      const firstTooltip = firstWrap.querySelector('.category-tooltip') as HTMLElement;

      expect(component.activeCategoryTooltip).toBeNull();
      expect(firstTooltip.classList.contains('visible')).toBe(false);

      // 1. Desktop hover
      firstWrap.dispatchEvent(new Event('mouseenter'));
      fixture.detectChanges();
      expect(component.activeCategoryTooltip).toBe('live');
      expect(firstTooltip.classList.contains('visible')).toBe(true);
      expect(firstTooltip.getAttribute('aria-hidden')).toBe('false');

      firstWrap.dispatchEvent(new Event('mouseleave'));
      fixture.detectChanges();
      expect(component.activeCategoryTooltip).toBeNull();
      expect(firstTooltip.classList.contains('visible')).toBe(false);

      // 2. Keyboard focus & Escape dismissal
      firstBtn.dispatchEvent(new Event('focus'));
      fixture.detectChanges();
      expect(component.activeCategoryTooltip).toBe('live');
      expect(firstTooltip.classList.contains('visible')).toBe(true);

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      expect(component.activeCategoryTooltip).toBeNull();
      expect(firstTooltip.classList.contains('visible')).toBe(false);

      // 3. Touch interaction opens examples without question-mark icons and selecting category remains responsive
      const sportsWrap = wraps[5]; // 'sports'
      const sportsBtn = sportsWrap.querySelector('.category-card-btn') as HTMLButtonElement;
      const sportsTooltip = sportsWrap.querySelector('.category-tooltip') as HTMLElement;

      sportsBtn.dispatchEvent(new Event('touchstart'));
      fixture.detectChanges();
      expect(component.activeCategoryTooltip).toBe('sports');
      expect(sportsTooltip.classList.contains('visible')).toBe(true);
      expect(sportsTooltip.textContent).toContain('Padel, fitness classes, hikes, tournaments');

      sportsBtn.click();
      fixture.detectChanges();
      expect(component.draft.category).toBe('sports');
      expect(component.activeCategoryTooltip).toBe('sports');

      // Outside click dismisses tooltip
      document.body.click();
      fixture.detectChanges();
      expect(component.activeCategoryTooltip).toBeNull();
    });

    it('renders accessible EN/ES info popovers for Post Definition, Post Title, Description, and Weekly Recurring without triggering unrelated controls', () => {
      i18nService.setLang('en');
      component.draft.mode = 'single';
      component.isDirty = false;
      fixture.detectChanges();

      // 1. Post Definition info button beside Create New Post heading
      const postDefBtn = fixture.nativeElement.querySelector(
        '.post-def-info .info-popover-trigger'
      ) as HTMLButtonElement;
      expect(postDefBtn).toBeTruthy();
      expect(postDefBtn.getAttribute('aria-label')).toBe('What is a VAMO Post?');
      postDefBtn.click();
      fixture.detectChanges();
      let panel = fixture.nativeElement.querySelector('.post-def-info .info-popover-panel') as HTMLElement;
      expect(panel).toBeTruthy();
      expect(panel.textContent).toContain('What is a VAMO Post?');
      expect(panel.textContent).toContain(
        'A post is how you promote something happening at your business on VAMO.'
      );
      expect(panel.textContent).toContain(
        'For example: A restaurant can create a post for Friday night live music or a weekly happy hour.'
      );

      // 2. Post Title info button opens and auto-closes previous popover while preserving 100-char maxlength
      const titleInfoBtn = fixture.nativeElement.querySelector(
        '.post-title-info .info-popover-trigger'
      ) as HTMLButtonElement;
      const titleInput = fixture.nativeElement.querySelector('#event-name') as HTMLInputElement;
      expect(titleInput.getAttribute('maxlength')).toBe('100');
      titleInfoBtn.click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.post-def-info .info-popover-panel')).toBeNull();
      panel = fixture.nativeElement.querySelector('.post-title-info .info-popover-panel') as HTMLElement;
      expect(panel.textContent).toContain('VAMO Tip: Choosing a Post Title');
      expect(panel.textContent).toContain(
        'Examples: Friday Night Live Music; Sunset Happy Hour; Samaná Whale Watching Tour.'
      );
      expect(panel.textContent).toContain('Avoid generic titles like “Special Event” or “Great Offer.”');

      // 3. Description info button
      const descInfoBtn = fixture.nativeElement.querySelector(
        '.post-desc-info .info-popover-trigger'
      ) as HTMLButtonElement;
      descInfoBtn.click();
      fixture.detectChanges();
      panel = fixture.nativeElement.querySelector('.post-desc-info .info-popover-panel') as HTMLElement;
      expect(panel.textContent).toContain('VAMO Tip: Writing a Great Description');
      expect(panel.textContent).toContain(
        'Example: Join us every Friday for live music by the beach! Enjoy tropical cocktails, great food, and sunset views. Music starts at 6 PM. Everyone is welcome!'
      );

      // 4. Weekly Recurring info button opens WITHOUT switching mode from single to recurring or marking dirty
      const recInfoBtn = fixture.nativeElement.querySelector(
        '.recurring-info .info-popover-trigger'
      ) as HTMLButtonElement;
      recInfoBtn.click();
      fixture.detectChanges();
      expect(component.draft.mode).toBe('single');
      expect(component.isDirty).toBe(false);
      panel = fixture.nativeElement.querySelector('.recurring-info .info-popover-panel') as HTMLElement;
      expect(panel.textContent).toContain('VAMO Tip: Weekly Recurring Posts');
      expect(panel.textContent).toContain(
        'Examples: Happy Hour every Friday; Yoga classes every Monday and Wednesday; Live music every Saturday night.'
      );

      // Switch to Spanish while open and verify localized Spanish copy
      i18nService.setLang('es');
      fixture.detectChanges();
      expect(panel.textContent).toContain('Consejo VAMO: Publicaciones recurrentes semanales');
      expect(panel.textContent).toContain(
        'Ejemplos: Happy Hour todos los viernes; Clases de yoga todos los lunes y miércoles; Música en vivo todos los sábados por la noche.'
      );

      // Dismiss with Escape
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.recurring-info .info-popover-panel')).toBeNull();

      // Clicking the Weekly Recurring tab button itself still switches mode normally
      const recurringTabBtn = fixture.nativeElement.querySelector(
        '.type-tab-with-info .type-tab-btn'
      ) as HTMLButtonElement;
      recurringTabBtn.click();
      fixture.detectChanges();
      expect(component.draft.mode).toBe('recurring');
    });

    it('renders the Media & Photos VAMO Tip above uploads and supports mouse, touch, keyboard, and button image reordering with immediate Cover Photo sync and persistence', async () => {
      i18nService.setLang('en');
      fixture.detectChanges();

      // Req 7: Media & Photos Tip + Req 8 helper text
      const photoTip = fixture.nativeElement.querySelector('.photo-attention-tip') as HTMLElement;
      const reorderHint = fixture.nativeElement.querySelector('.photo-reorder-hint') as HTMLElement;
      expect(photoTip).toBeTruthy();
      expect(photoTip.textContent).toContain('VAMO Tip: Great Photos Get More Attention!');
      expect(photoTip.textContent).toContain(
        'Upload your best, high-quality photos that showcase your event, activity, or experience.'
      );
      expect(reorderHint.textContent?.trim()).toBe(
        'Drag photos to rearrange their order. The first photo will be your cover image.'
      );

      i18nService.setLang('es');
      fixture.detectChanges();
      expect(photoTip.textContent).toContain('Consejo VAMO: ¡Las buenas fotos llaman más la atención!');
      expect(reorderHint.textContent?.trim()).toBe(
        'Arrastra las fotos para cambiar su orden. La primera foto será tu imagen de portada.'
      );
      i18nService.setLang('en');

      // Load existing event with 2 images
      component.isEditMode = true;
      component.eventId = 'ev-gallery-reorder';
      component.draft.name = 'Beach Bonfire Night';
      component.draft.category = 'live';
      component.draft.description = 'Live acoustic music and cocktails under the stars.';
      component.draft.address = 'Playa Bonita';
      component.draft.startDate = '2026-11-20';
      component.existingImages = [
        { junctionId: 101, url: 'https://api.vamo-app.com/assets/photo-1.jpg' },
        { junctionId: 102, url: 'https://api.vamo-app.com/assets/photo-2.jpg' },
      ];
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();

      // Initially photo-1 is Cover Photo and phone preview cover
      let cards = fixture.nativeElement.querySelectorAll('.photo-preview-card') as NodeListOf<HTMLElement>;
      expect(cards.length).toBe(2);
      expect(cards[0].querySelector('.cover-badge')?.textContent?.trim()).toBe('Cover Photo');
      expect(cards[1].querySelector('.cover-badge')).toBeNull();
      expect(component.getPreviewImageUrl()).toBe('https://api.vamo-app.com/assets/photo-1.jpg');

      // 1. Mouse Drag-and-Drop: drag index 1 -> drop on index 0
      const dragStartEvt = {
        preventDefault: vi.fn(),
        dataTransfer: { effectAllowed: '', setData: vi.fn(), types: ['application/x-vamo-gallery-index'] },
      } as unknown as DragEvent;
      const dragOverEvt = {
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        dataTransfer: { dropEffect: '', types: ['application/x-vamo-gallery-index'] },
      } as unknown as DragEvent;
      const dropEvt = {
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        dataTransfer: { types: ['application/x-vamo-gallery-index'] },
      } as unknown as DragEvent;

      component.onGalleryItemDragStart(dragStartEvt, 1);
      component.onGalleryItemDragOver(dragOverEvt, 0);
      component.onGalleryItemDrop(dropEvt, 0);
      fixture.detectChanges();

      expect(component.existingImages.map((i) => i.junctionId)).toEqual([102, 101]);
      expect(component.getPreviewImageUrl()).toBe('https://api.vamo-app.com/assets/photo-2.jpg');
      cards = fixture.nativeElement.querySelectorAll('.photo-preview-card');
      expect(cards[0].querySelector('.cover-badge')?.textContent?.trim()).toBe('Cover Photo');
      expect(cards[1].querySelector('.cover-badge')).toBeNull();

      // 2. Keyboard ArrowRight on index 0 moves photo-2 back to index 1 (photo-1 becomes Cover again)
      const keyRight = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true });
      cards[0].dispatchEvent(keyRight);
      fixture.detectChanges();
      cards = fixture.nativeElement.querySelectorAll('.photo-preview-card');
      expect(component.existingImages.map((i) => i.junctionId)).toEqual([101, 102]);
      expect(component.getPreviewImageUrl()).toBe('https://api.vamo-app.com/assets/photo-1.jpg');

      // 3. Touch reorder: long-press on index 1 and drag onto index 0
      vi.useFakeTimers();
      try {
        const origElementFromPoint = document.elementFromPoint;
        (document as any).elementFromPoint = vi.fn().mockReturnValue(cards[0]);
        component.onGalleryTouchStart({ touches: [{ clientX: 120, clientY: 50 }], target: cards[1] } as any, 1);
        vi.advanceTimersByTime(200);
        component.onGalleryTouchMove({
          cancelable: true,
          preventDefault: vi.fn(),
          touches: [{ clientX: 20, clientY: 50 }],
        } as any);
        component.onGalleryTouchEnd();
        (document as any).elementFromPoint = origElementFromPoint;
      } finally {
        vi.useRealTimers();
      }
      fixture.detectChanges();
      expect(component.existingImages.map((i) => i.junctionId)).toEqual([102, 101]);
      expect(component.getPreviewImageUrl()).toBe('https://api.vamo-app.com/assets/photo-2.jpg');

      // 4. Add a new local photo through the editor, then move it to cover (index 0), then delete it and verify next image becomes Cover
      const newFile = new File(['bytes'], 'fresh.png', { type: 'image/png' });
      const pendingAdd = component.handleSelectedFiles([newFile]);
      expect(component.activeImageEditor).toBeTruthy();
      component.onImageEditorApplied({ file: newFile, mode: 'full' });
      await pendingAdd;
      fixture.detectChanges();
      expect(component.galleryItems.length).toBe(3);
      component.moveGalleryItem(2, 0);
      fixture.detectChanges();
      expect(component.galleryItems[0].kind).toBe('new');
      expect(component.getPreviewImageUrl()).toBe(component.newFilePreviews[0]);

      // Removing the cover photo immediately promotes index 1 (junctionId 102) back to Cover
      component.removeGalleryItem(0);
      fixture.detectChanges();
      expect(component.selectedNewFiles.length).toBe(0);
      expect(component.galleryItems.length).toBe(2);
      expect(component.existingImages.map((i) => i.junctionId)).toEqual([102, 101]);
      expect(component.getPreviewImageUrl()).toBe('https://api.vamo-app.com/assets/photo-2.jpg');

      // 5. Saving passes orderedImages to updateEvent without re-uploading existing files
      businessServiceSpy.getEventById.mockResolvedValueOnce({
        ...mockExistingEvent,
        id: 'ev-gallery-reorder',
        status: 'published',
        images: [
          { id: 101, sort: 0, directus_files_id: 'photo-1.jpg' },
          { id: 102, sort: 1, directus_files_id: 'photo-2.jpg' },
        ],
      });
      businessServiceSpy.updateEvent.mockResolvedValueOnce({
        ...mockExistingEvent,
        id: 'ev-gallery-reorder',
        images: [
          { id: 102, sort: 0, directus_files_id: 'photo-2.jpg' },
          { id: 101, sort: 1, directus_files_id: 'photo-1.jpg' },
        ],
      });

      await component.publishListing();
      expect(businessServiceSpy.updateEvent).toHaveBeenCalledWith(
        'ev-gallery-reorder',
        expect.objectContaining({ name: 'Beach Bonfire Night', status: 'published' }),
        [],
        [],
        ['area-1'],
        [],
        undefined,
        [
          { junctionId: 102, url: 'https://api.vamo-app.com/assets/photo-2.jpg' },
          { junctionId: 101, url: 'https://api.vamo-app.com/assets/photo-1.jpg' },
        ]
      );
    });

    it('renames Wellness & Beauty to Yoga & Wellness with updated tooltip examples in EN and ES while preserving wellness ID, lotus icon, position, and other categories', () => {
      i18nService.setLang('en');
      fixture.detectChanges();

      // Category position (index 3, between excursions and arts), stored ID ('wellness'), and lotus icon preserved
      expect(component.categories.map((c) => c.value)).toEqual([
        'live',
        'food',
        'excursions',
        'wellness',
        'arts',
        'sports',
        'personalized',
        'celebrations',
        'other',
      ]);
      expect(component.categories[3]).toEqual({
        value: 'wellness',
        label: 'Yoga & Wellness',
        emoji: '💆',
        icon: '/assets/category-icons/Wellness.png',
      });

      const cardButtons = Array.from(
        fixture.nativeElement.querySelectorAll('.category-grid .category-card-btn')
      ) as HTMLButtonElement[];
      const wellnessBtn = cardButtons[3];
      const wellnessIcon = wellnessBtn.querySelector('img.cat-icon-img') as HTMLImageElement;
      const wellnessLabel = wellnessBtn.querySelector('.cat-label') as HTMLElement;
      const wellnessTitle = fixture.nativeElement.querySelector(
        '#cat-tooltip-wellness .category-tooltip-title'
      ) as HTMLElement;
      const wellnessExamples = fixture.nativeElement.querySelector(
        '#cat-tooltip-wellness .category-tooltip-examples'
      ) as HTMLElement;
      const sportsExamples = fixture.nativeElement.querySelector(
        '#cat-tooltip-sports .category-tooltip-examples'
      ) as HTMLElement;

      expect(wellnessIcon.getAttribute('src')).toBe('/assets/category-icons/Wellness.png');
      expect(wellnessLabel.textContent?.trim()).toBe('Yoga & Wellness');
      expect(wellnessTitle.textContent?.trim()).toBe('Yoga & Wellness');
      expect(wellnessExamples.textContent?.trim()).toBe(
        'Yoga, massages, spa treatments, meditation, wellness workshops'
      );
      expect(component.getCategoryLabel('wellness')).toBe('Yoga & Wellness');
      expect(fixture.nativeElement.textContent).not.toContain('Wellness & Beauty');
      // Sports & Outdoor removes Yoga while keeping all other examples unchanged
      expect(sportsExamples.textContent?.trim()).toBe(
        'Padel, fitness classes, hikes, tournaments'
      );
      expect(sportsExamples.textContent?.toLowerCase()).not.toContain('yoga');

      // Selecting Yoga & Wellness stores canonical 'wellness' category ID
      wellnessBtn.click();
      fixture.detectChanges();
      expect(component.draft.category).toBe('wellness');
      expect(wellnessBtn.getAttribute('aria-pressed')).toBe('true');

      // Spanish label and tooltip examples
      i18nService.setLang('es');
      fixture.detectChanges();

      expect(wellnessLabel.textContent?.trim()).toBe('Yoga y Bienestar');
      expect(wellnessTitle.textContent?.trim()).toBe('Yoga y Bienestar');
      expect(wellnessExamples.textContent?.trim()).toBe(
        'Yoga, masajes, tratamientos de spa, meditación, talleres de bienestar'
      );
      expect(component.getCategoryLabel('wellness')).toBe('Yoga y Bienestar');
      expect(fixture.nativeElement.textContent).not.toContain('Bienestar y Belleza');
      expect(sportsExamples.textContent?.trim()).toBe(
        'Pádel, clases de fitness, senderismo, torneos'
      );
      expect(sportsExamples.textContent?.toLowerCase()).not.toContain('yoga');
    });
  });

  describe('Image Editor Parity & Sequential Gallery Workflow', () => {
    beforeEach(async () => {
      sessionStorage.clear();
      fixture = TestBed.createComponent(ListingEditorComponent);
      component = fixture.componentInstance;
      await component.ngOnInit();
      fixture.detectChanges();
      await fixture.whenStable();
    });

    it('processes multiple selected images sequentially and skips individually cancelled images without cancelling remaining selections', async () => {
      const f1 = new File(['a'], 'first.jpg', { type: 'image/jpeg' });
      const f2 = new File(['b'], 'second.png', { type: 'image/png' });
      const f3 = new File(['c'], 'third.webp', { type: 'image/webp' });
      const croppedFirst = new File(['a-crop'], 'first-square.jpg', { type: 'image/jpeg' });

      const editSpy = vi.spyOn(component as any, 'editImageWithModal')
        .mockResolvedValueOnce({ file: croppedFirst, mode: 'crop' })
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ file: f3, mode: 'full' });

      await component.handleSelectedFiles([f1, f2, f3]);
      fixture.detectChanges();

      expect(editSpy).toHaveBeenCalledTimes(3);
      expect(editSpy).toHaveBeenNthCalledWith(1, f1, undefined, 1, 3);
      expect(editSpy).toHaveBeenNthCalledWith(2, f2, undefined, 2, 3);
      expect(editSpy).toHaveBeenNthCalledWith(3, f3, undefined, 3, 3);
      expect(component.galleryItems.length).toBe(2);
      expect(component.galleryItems[0].file).toBe(croppedFirst);
      expect(component.galleryItems[0].original).toBe(f1);
      expect(component.galleryItems[0].fit).toBe('crop');
      expect(component.galleryItems[1].file).toBe(f3);
      expect(component.galleryItems[1].original).toBe(f3);
      expect(component.galleryItems[1].fit).toBe('full');
    });

    it('allows re-editing a pending local image from its original file while preserving gallery position and never editing existing Directus images', async () => {
      const existing = { junctionId: 77, url: 'https://api.vamo-app.com/assets/stored.jpg' };
      component.existingImages = [existing];
      const orig = new File(['orig'], 'flyer.png', { type: 'image/png' });
      const cropped = new File(['crop'], 'flyer-square.jpg', { type: 'image/jpeg' });

      const editSpy = vi.spyOn(component as any, 'editImageWithModal')
        .mockResolvedValueOnce({ file: orig, mode: 'full' })
        .mockResolvedValueOnce({ file: cropped, mode: 'crop' });

      await component.handleSelectedFiles([orig]);
      fixture.detectChanges();
      expect(component.galleryItems.length).toBe(2);
      const oldBlobUrl = component.galleryItems[1].url;
      component.selectPreviewImage(oldBlobUrl);

      // Existing image at index 0 has no edit button and ignores editGalleryItem(0)
      const editButtons = fixture.nativeElement.querySelectorAll('.edit-photo-btn');
      expect(editButtons.length).toBe(1);
      await component.editGalleryItem(0);
      expect(editSpy).toHaveBeenCalledTimes(1);

      // Re-edit pending image at index 1
      const revokeSpy = vi.spyOn(URL, 'revokeObjectURL');
      await component.editGalleryItem(1);
      fixture.detectChanges();

      expect(editSpy).toHaveBeenNthCalledWith(2, orig, 'full');
      expect(component.galleryItems.length).toBe(2);
      expect(component.galleryItems[0].junctionId).toBe(77);
      expect(component.galleryItems[1].file).toBe(cropped);
      expect(component.galleryItems[1].original).toBe(orig);
      expect(component.galleryItems[1].fit).toBe('crop');
      expect(revokeSpy).toHaveBeenCalledWith(oldBlobUrl);
      expect(component.selectedPreviewImageUrl).toBe(component.galleryItems[1].url);
    });
  });

});

describe('Listings Screen Yoga & Wellness Category Consistency', () => {
  it('renders Yoga & Wellness (EN) and Yoga y Bienestar (ES) consistently in Listings category filter and event badges while preserving wellness value', async () => {
    const wellnessEvent: VamoEvent = {
      id: 'ev-wellness-1',
      name: 'Morning Beach Yoga & Meditation',
      category: 'wellness',
      status: 'published',
      mode: 'recurring',
      recurring: { days: ['mon', 'wed', 'fri'] },
      isFree: true,
    };
    const authSpy = {
      currentUser: { id: 'user-1', email: 'host@beachbar.com', provider_link: { id: 'provider-999' } },
      safeRequest: vi.fn((fn: () => unknown) => fn()),
    };
    const businessSpy = {
      getEventsForProvider: vi.fn().mockResolvedValue([wellnessEvent]),
      isEventUpcomingOrOngoing: vi.fn().mockReturnValue(true),
      getAssetUrl: vi.fn((id: string) => `https://api.vamo-app.com/assets/${id}`),
    };
    const accessSpy = {
      check: vi.fn().mockResolvedValue({ allowed: true, usesAddonSlot: false }),
    };

    await TestBed.configureTestingModule({
      imports: [ListingsComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authSpy },
        { provide: BusinessService, useValue: businessSpy },
        { provide: PublishingAccessService, useValue: accessSpy },
      ],
    }).compileComponents();

    const i18nService = TestBed.inject(I18nService);
    i18nService.setLang('en');

    const listingsFixture = TestBed.createComponent(ListingsComponent);
    const listingsComponent = listingsFixture.componentInstance;
    listingsFixture.detectChanges();
    await listingsFixture.whenStable();
    listingsFixture.detectChanges();

    const wellnessOption = listingsFixture.nativeElement.querySelector(
      'select.filter-select option[value="wellness"]'
    ) as HTMLOptionElement;
    expect(wellnessOption).toBeTruthy();
    expect(wellnessOption.textContent?.trim()).toBe('Yoga & Wellness');

    const badgeIcon = listingsFixture.nativeElement.querySelector(
      '.category-badge img.cat-badge-icon'
    ) as HTMLImageElement;
    const badgeLabel = listingsFixture.nativeElement.querySelector(
      '.category-badge span'
    ) as HTMLElement;
    expect(badgeIcon.getAttribute('src')).toBe('/assets/category-icons/Wellness.png');
    expect(badgeLabel.textContent?.trim()).toBe('Yoga & Wellness');
    expect(listingsComponent.getCategoryLabel('wellness')).toBe('Yoga & Wellness');

    // Filtering by 'wellness' continues to match stored 'wellness' events
    listingsComponent.categoryFilter = 'wellness';
    listingsComponent.applyFilters();
    expect(listingsComponent.filteredEvents.length).toBe(1);
    expect(listingsComponent.filteredEvents[0].category).toBe('wellness');

    // Switch to Spanish
    i18nService.setLang('es');
    listingsFixture.detectChanges();
    expect(wellnessOption.textContent?.trim()).toBe('Yoga y Bienestar');
    expect(badgeLabel.textContent?.trim()).toBe('Yoga y Bienestar');
    expect(listingsComponent.getCategoryLabel('wellness')).toBe('Yoga y Bienestar');
  });
});
