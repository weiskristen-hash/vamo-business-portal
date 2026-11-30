import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BusinessProfileComponent } from './business-profile.component';
import { AuthService } from '../../core/services/auth.service';
import { BusinessService } from '../../core/services/business.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { Provider } from '../../core/models/provider.model';
import { provideRouter } from '@angular/router';

describe('BusinessProfileComponent', () => {
  let component: BusinessProfileComponent;
  let fixture: ComponentFixture<BusinessProfileComponent>;
  let authServiceSpy: any;
  let businessServiceSpy: any;
  let i18nService: I18nService;

  const mockPublishedAreas = [
    {
      id: 'area-lt',
      name: 'Las Terrenas',
      slug: 'las-terrenas',
      emoji: '🌴',
      latitude: 19.3175,
      longitude: -69.5422,
    },
    {
      id: 'area-cab',
      name: 'Cabarete',
      slug: 'cabarete',
      emoji: '🪁',
      latitude: 19.7498,
      longitude: -70.4083,
    },
    {
      id: 'area-pc',
      name: 'Punta Cana',
      slug: 'punta-cana',
      emoji: '🏖️',
      latitude: 18.5622,
      longitude: -68.4044,
    },
  ];

  const mockProvider: Provider = {
    id: 'prov-101',
    name: 'Las Terrenas Kitesurf Oasis',
    business_type: 'sports',
    description: 'Premier kitesurfing school and watersports rental on Playa Bonita.',
    address: 'Playa Bonita, Calle Principal #12',
    city: 'Las Terrenas',
    phone: '+18095551234',
    wa_number: '+18095551234',
    email: 'info@kitesurfoasis.com',
    website: 'https://kitesurfoasis.com',
    facebook: 'kitesurfoasis',
    instagram: '@kitesurfoasis',
    google_business_link: 'https://maps.google.com/?cid=123',
    location: { type: 'Point', coordinates: [-69.5422, 19.3175] },
    offerings: [],
    opening_times: [
      { day: 'monday', opens_at: '09:00', closes_at: '18:00', closed: false },
      { day: 'tuesday', opens_at: '09:00', closes_at: '18:00', closed: false },
      { day: 'wednesday', opens_at: '09:00', closes_at: '18:00', closed: false },
      { day: 'thursday', opens_at: '09:00', closes_at: '18:00', closed: false },
      { day: 'friday', opens_at: '09:00', closes_at: '18:00', closed: false },
      { day: 'saturday', opens_at: '10:00', closes_at: '16:00', closed: false },
      { day: 'sunday', opens_at: '', closes_at: '', closed: true },
    ],
    logo: { id: 'file-logo-101' } as any,
    images: [{ directus_files_id: { id: 'file-gallery-1' } } as any],
    subscription_tier: 'advanced',
  };

  const mockUser = {
    id: 'user-test',
    email: 'carlos@kitesurfoasis.com',
    first_name: 'Carlos',
    last_name: 'Mendez',
    provider_link: mockProvider,
  };

  beforeEach(async () => {
    authServiceSpy = {
      waitForInitialAuth: vi.fn().mockResolvedValue(mockUser),
      currentUser: mockUser,
      restoreSession: vi.fn().mockResolvedValue(mockUser),
    };

    businessServiceSpy = {
      getProviderById: vi.fn().mockResolvedValue(mockProvider),
      updateProvider: vi.fn().mockResolvedValue(mockProvider),
      getAreas: vi.fn().mockResolvedValue(mockPublishedAreas),
      getAssetUrl: vi.fn((fileIdOrObj: any) => {
        const id = typeof fileIdOrObj === 'object' ? fileIdOrObj?.id : fileIdOrObj;
        return id ? `https://api.vamo-app.com/assets/${id}` : '';
      }),
      updateProviderLogo: vi.fn().mockResolvedValue('new-logo-id'),
      uploadProviderImage: vi.fn().mockResolvedValue('new-img-id'),
      removeProviderImage: vi.fn().mockResolvedValue(undefined),
    };

    await TestBed.configureTestingModule({
      imports: [BusinessProfileComponent],
      providers: [
        provideRouter([]),
        I18nService,
        { provide: AuthService, useValue: authServiceSpy },
        { provide: BusinessService, useValue: businessServiceSpy },
      ],
    }).compileComponents();

    i18nService = TestBed.inject(I18nService);
    i18nService.setLang('en');

    fixture = TestBed.createComponent(BusinessProfileComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create and load the business profile', async () => {
    expect(component).toBeTruthy();
    await fixture.whenStable();

    expect(businessServiceSpy.getProviderById).toHaveBeenCalledWith('prov-101');
    expect(component.provider()).toEqual(mockProvider);
    expect(component.form().name).toBe('Las Terrenas Kitesurf Oasis');
    expect(component.form().city).toBe('Las Terrenas');
  });

  it('should calculate high completeness for fully filled profile', async () => {
    await fixture.whenStable();
    expect(component.completeness()).toBe(100);
    expect(component.missingItems().length).toBe(0);
  });

  it('should correctly evaluate form validity', async () => {
    await fixture.whenStable();
    expect(component.isFormValid()).toBe(true);

    // Empty name should make form invalid
    component.form.update((f) => ({ ...f, name: '  ' }));
    expect(component.isFormValid()).toBe(false);

    // Restore name
    component.form.update((f) => ({ ...f, name: 'Valid Name' }));
    expect(component.isFormValid()).toBe(true);

    // Invalid email should make form invalid
    component.form.update((f) => ({ ...f, email: 'invalid-email-format' }));
    expect(component.isFormValid()).toBe(false);
  });

  it('should enforce required email and phone, rejecting empty or invalid values', async () => {
    await fixture.whenStable();
    expect(component.isFormValid()).toBe(true);

    // Empty or whitespace email
    component.form.update((f) => ({ ...f, email: '' }));
    expect(component.isEmailValid(component.form().email)).toBe(false);
    expect(component.isFormValid()).toBe(false);

    component.form.update((f) => ({ ...f, email: '   ' }));
    expect(component.isEmailValid(component.form().email)).toBe(false);
    expect(component.isFormValid()).toBe(false);

    // Restore email, test empty or whitespace phone
    component.form.update((f) => ({ ...f, email: 'valid@example.com', phone: '' }));
    expect(component.isPhoneValid(component.form().phone)).toBe(false);
    expect(component.isFormValid()).toBe(false);

    component.form.update((f) => ({ ...f, phone: '   ' }));
    expect(component.isPhoneValid(component.form().phone)).toBe(false);
    expect(component.isFormValid()).toBe(false);

    // Invalid phone number format
    component.form.update((f) => ({ ...f, phone: 'abc1234' }));
    expect(component.isPhoneValid(component.form().phone)).toBe(false);
    expect(component.isFormValid()).toBe(false);

    // Optional WhatsApp: empty is valid, invalid string is invalid
    component.form.update((f) => ({ ...f, phone: '+18095551234', wa_number: '' }));
    expect(component.isFormValid()).toBe(true);

    component.form.update((f) => ({ ...f, wa_number: 'not-a-number' }));
    expect(component.isFormValid()).toBe(false);

    component.form.update((f) => ({ ...f, wa_number: '+18095559999' }));
    expect(component.isFormValid()).toBe(true);
  });

  it('should prevent save and never invoke updateProvider when email or phone is invalid', async () => {
    await fixture.whenStable();
    businessServiceSpy.updateProvider.mockClear();

    // Set invalid phone
    component.form.update((f) => ({ ...f, phone: '' }));
    component.markDirty();

    await component.saveProfile();

    expect(businessServiceSpy.updateProvider).not.toHaveBeenCalled();
    expect(component.isDirty()).toBe(true);
    expect(component.saveError()).toBeTruthy();
    expect(component.touched.phone).toBe(true);
  });

  it('should toggle offerings for supported business types', async () => {
    await fixture.whenStable();
    component.form.update((f) => ({ ...f, business_type: 'restaurant' }));

    expect(component.currentOfferingChoices.length).toBeGreaterThan(0);
    expect(component.isOfferingSelected('breakfast')).toBe(false);

    component.toggleOffering('breakfast');
    expect(component.isOfferingSelected('breakfast')).toBe(true);
    expect(component.isDirty()).toBe(true);

    component.toggleOffering('breakfast');
    expect(component.isOfferingSelected('breakfast')).toBe(false);
  });

  it('should update operating hours correctly with weekday standard preset', async () => {
    await fixture.whenStable();
    component.setWeekdaysStandard();

    const times = component.form().opening_times;
    const mon = times.find((h) => h.day === 'monday');
    expect(mon?.opens_at).toBe('09:00');
    expect(mon?.closes_at).toBe('18:00');
    expect(mon?.closed).toBe(false);
    expect(component.isDirty()).toBe(true);
  });

  it('should save profile changes and call businessService.updateProvider', async () => {
    await fixture.whenStable();

    component.form.update((f) => ({ ...f, name: 'Updated Oasis Name' }));
    component.markDirty();

    await component.saveProfile();

    expect(businessServiceSpy.updateProvider).toHaveBeenCalledWith(
      'prov-101',
      expect.objectContaining({
        name: 'Updated Oasis Name',
        city: 'Las Terrenas',
      }),
      expect.anything()
    );
    expect(component.saveSuccess()).toBe(true);
    expect(component.isDirty()).toBe(false);
  });

  it('should display customer-safe error message and retain unsaved form state when updateProvider throws', async () => {
    await fixture.whenStable();
    businessServiceSpy.updateProvider.mockRejectedValueOnce(
      new Error("You don't have permission to update collection providers")
    );

    component.form.update((f) => ({ ...f, name: 'Failed Save Test' }));
    component.markDirty();

    await component.saveProfile();

    // Verify technical details are NEVER leaked
    expect(component.saveError()).not.toContain('Directus');
    expect(component.saveError()).not.toContain('collection');
    expect(component.saveError()).not.toContain('providers');
    expect(component.saveError()).toBe("We couldn't make that change. This action is not available for your account.");

    // Verify unsaved state is retained for retry
    expect(component.form().name).toBe('Failed Save Test');
    expect(component.saveSuccess()).toBe(false);
  });

  it('should display customer-safe error message when profile loading fails', async () => {
    businessServiceSpy.getProviderById.mockRejectedValueOnce(
      new Error("You don't have permission to access field 'website' in collection 'providers' or it does not exist.")
    );

    await component.loadProfile();

    expect(component.loadError()).not.toContain('Directus');
    expect(component.loadError()).not.toContain('collection');
    expect(component.loadError()).not.toContain('providers');
    expect(component.loadError()).not.toContain('website');
    expect(component.loadError()).toBe("We couldn't load your business profile. Please refresh the page.");
    expect(component.loading()).toBe(false);
  });

  describe('Phase 2C.2: Localization Parity and Form Independence', () => {
    it('renders localized headings, breadcrumbs, action buttons, and labels in English by default', async () => {
      await fixture.whenStable();
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;

      const breadcrumb = compiled.querySelector('.header-breadcrumbs');
      expect(breadcrumb?.textContent).toContain('Manage');
      expect(breadcrumb?.textContent).toContain('Business Profile');

      const subtitle = compiled.querySelector('.header-subtitle');
      expect(subtitle?.textContent).toContain('Manage your business identity, verified contact details');

      const saveBtn = compiled.querySelector('.btn-save');
      expect(saveBtn?.textContent).toContain('Save Changes');

      const identityTitle = compiled.querySelector('#section-identity .card-title');
      expect(identityTitle?.textContent).toContain('Business Identity');

      const identityRequired = compiled.querySelector('#section-identity .section-tag');
      expect(identityRequired?.textContent).toContain('Required');
    });

    it('renders localized headings, breadcrumbs, action buttons, and labels in Spanish when language is es', async () => {
      await fixture.whenStable();
      i18nService.setLang('es');
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;

      const breadcrumb = compiled.querySelector('.header-breadcrumbs');
      expect(breadcrumb?.textContent).toContain('Gestionar');
      expect(breadcrumb?.textContent).toContain('Perfil del negocio');

      const subtitle = compiled.querySelector('.header-subtitle');
      expect(subtitle?.textContent).toContain('Gestiona la identidad de tu negocio, datos de contacto verificados');

      const saveBtn = compiled.querySelector('.btn-save');
      expect(saveBtn?.textContent).toContain('Guardar cambios');

      const identityTitle = compiled.querySelector('#section-identity .card-title');
      expect(identityTitle?.textContent).toContain('Identidad del negocio');

      const identityRequired = compiled.querySelector('#section-identity .section-tag');
      expect(identityRequired?.textContent).toContain('Obligatorio');

      i18nService.setLang('en');
    });

    it('displays canonical English category value and options in both EN and ES with Business Category enabled', async () => {
      await fixture.whenStable();
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;

      const select = compiled.querySelector('#field-type') as HTMLSelectElement;
      expect(select).toBeTruthy();
      expect(select.disabled).toBe(false);
      expect(compiled.textContent).not.toContain('Business category is set during registration and cannot be changed.');

      // Verify the selected value displays canonical English label
      expect(component.getBusinessTypeLabel(component.form().business_type)).toBe('Sports & Outdoor');

      // Switch language to ES
      i18nService.setLang('es');
      fixture.detectChanges();

      // Category options must still use canonical English labels
      const sportsOption = Array.from(select.options).find((o) => o.value === 'sports');
      expect(sportsOption?.text.trim()).toBe('Sports & Outdoor');
      expect(component.getBusinessTypeLabel(component.form().business_type)).toBe('Sports & Outdoor');

      i18nService.setLang('en');
    });

    it('localizes operating hour day names dynamically without altering stored lowercase day values', async () => {
      await fixture.whenStable();

      i18nService.setLang('en');
      expect(component.getDayLabel('monday')).toBe('Monday');
      expect(component.getDayLabel('friday')).toBe('Friday');
      expect(component.getDayLabel('sunday')).toBe('Sunday');

      i18nService.setLang('es');
      expect(component.getDayLabel('monday')).toBe('Lunes');
      expect(component.getDayLabel('friday')).toBe('Viernes');
      expect(component.getDayLabel('sunday')).toBe('Domingo');

      // The stored form values must remain lowercase canonical keys
      expect(component.form().opening_times[0].day).toBe('monday');
      expect(component.form().opening_times[6].day).toBe('sunday');

      i18nService.setLang('en');
    });

    it('enforces canonical offering display labels in both EN and ES while preserving stored offering values', async () => {
      await fixture.whenStable();
      component.form.update((f) => ({ ...f, business_type: 'restaurant_and_bar' }));

      // English renders exact canonical labels
      i18nService.setLang('en');
      const enChoices = component.currentOfferingChoices;
      expect(enChoices.find((c) => c.value === 'breakfast')?.label).toBe('Breakfast');
      expect(enChoices.find((c) => c.value === 'cocktails')?.label).toBe('Cocktails');

      // Spanish ALSO renders exact canonical English labels (matching canonical VAMO offeringMap)
      i18nService.setLang('es');
      const esChoices = component.currentOfferingChoices;
      expect(esChoices.find((c) => c.value === 'breakfast')?.label).toBe('Breakfast');
      expect(esChoices.find((c) => c.value === 'cocktails')?.label).toBe('Cocktails');
      // Verify no invented Spanish labels are used
      expect(esChoices.find((c) => c.value === 'breakfast')?.label).not.toBe('Desayuno');
      expect(esChoices.find((c) => c.value === 'cocktails')?.label).not.toBe('Cócteles');

      // Select an offering - stored value remains canonical identifier
      component.toggleOffering('breakfast');
      expect(component.form().offerings).toContain('breakfast');

      i18nService.setLang('en');
    });

    it('localizes missing completeness items dynamically from saved provider data without mutating on unsaved edits', async () => {
      await fixture.whenStable();
      const initialScore = component.completeness();
      // Unsaved form edits must NOT change saved completeness score
      component.form.update((f) => ({ ...f, logo: null, description: '' }));
      expect(component.completeness()).toBe(initialScore);

      // Saved provider missing logo and contact info updates completeness and localizes dynamically
      const incompleteSaved = { ...component.provider()!, logo: null, phone: '', wa_number: '', email: '' };
      component.provider.set(incompleteSaved);

      i18nService.setLang('en');
      expect(component.missingItems()).toContain('Upload a brand logo');
      expect(component.missingItems()).toContain('Add contact information');

      i18nService.setLang('es');
      expect(component.missingItems()).toContain('Sube el logo de tu negocio');
      expect(component.missingItems()).toContain('Agrega información de contacto');

      i18nService.setLang('en');
    });

    it('syncs ProfileCompletenessService on successful save, logo upload, and gallery removal, but not on failed save', async () => {
      await fixture.whenStable();
      const incompleteSaved = { ...component.provider()!, logo: null, description: '' };
      component.provider.set(incompleteSaved);
      component.profileCompletenessService.syncSavedProvider(incompleteSaved);
      expect(component.profileCompletenessService.completeness()?.percentage).toBe(78);

      // Failed save leaves saved completeness untouched
      businessServiceSpy.updateProvider.mockRejectedValueOnce(new Error('Save failed'));
      component.form.update((f) => ({ ...f, description: 'New valid description for business' }));
      await component.saveProfile();
      expect(component.profileCompletenessService.completeness()?.percentage).toBe(78);

      // Successful logo upload immediately refreshes saved completeness
      businessServiceSpy.updateProviderLogo.mockResolvedValueOnce('new-logo-id');
      const logoFile = new File(['img'], 'logo.png', { type: 'image/png' });
      await component.handleLogoFiles([logoFile]);
      expect(component.profileCompletenessService.completeness()?.percentage).toBe(89);

      // Successful gallery removal recalculates completeness when last image is removed
      businessServiceSpy.removeProviderImage.mockResolvedValueOnce(undefined);
      const firstImg = component.provider()!.images![0];
      component.provider.set({ ...component.provider()!, images: [firstImg] });
      component.form.update((f) => ({ ...f, images: [firstImg] }));
      await component.removeGalleryImage(firstImg, 0);
      expect(component.profileCompletenessService.completeness()?.missing.map((m) => m.id)).toContain('images');
    });

    it('scrolls to and focuses the target field via scrollToProfileSection without marking the form dirty', async () => {
      await fixture.whenStable();
      fixture.detectChanges();
      const descEl = document.getElementById('field-desc') as HTMLTextAreaElement;
      expect(descEl).toBeTruthy();
      const scrollSpy = vi.fn();
      const focusSpy = vi.spyOn(descEl, 'focus');
      descEl.scrollIntoView = scrollSpy;

      component.scrollToProfileSection('section-identity', 'field-desc');
      expect(scrollSpy).toHaveBeenCalled();
      expect(focusSpy).toHaveBeenCalled();
      expect(component.isDirty()).toBe(false);
    });

    it('preserves unsaved form edits, dirty state, and untouched fields when switching language', async () => {
      await fixture.whenStable();

      const userDraftName = 'Mi Kitesurf Exclusivo en Las Terrenas';
      const userDraftDesc = 'Una experiencia inolvidable en las playas de Samaná con instructores certificados.';

      component.form.update((f) => ({
        ...f,
        name: userDraftName,
        description: userDraftDesc,
      }));
      component.markDirty();

      expect(component.isDirty()).toBe(true);
      expect(component.form().name).toBe(userDraftName);
      expect(component.form().description).toBe(userDraftDesc);

      // Switch language to ES
      i18nService.setLang('es');
      fixture.detectChanges();

      // Form state and dirty flag must remain completely intact
      expect(component.isDirty()).toBe(true);
      expect(component.form().name).toBe(userDraftName);
      expect(component.form().description).toBe(userDraftDesc);

      // Switch language back to EN
      i18nService.setLang('en');
      fixture.detectChanges();

      expect(component.isDirty()).toBe(true);
      expect(component.form().name).toBe(userDraftName);
      expect(component.form().description).toBe(userDraftDesc);
    });

    it('displays localized validation error banner when submitting an invalid form', async () => {
      await fixture.whenStable();
      component.form.update((f) => ({ ...f, name: '' }));

      i18nService.setLang('en');
      await component.saveProfile();
      expect(component.saveError()).toBe('Please correct the highlighted fields before saving.');

      i18nService.setLang('es');
      await component.saveProfile();
      expect(component.saveError()).toBe('Por favor corrige los campos resaltados antes de guardar.');

      i18nService.setLang('en');
    });

    it('includes editable business_type while never including images, translations, or translation_status in updateProvider payload', async () => {
      await fixture.whenStable();

      component.onBusinessTypeChange('restaurant');
      component.form.update((f) => ({
        ...f,
        name: 'Parity Verified Name',
      }));
      component.markDirty();

      await component.saveProfile();

      expect(businessServiceSpy.updateProvider).toHaveBeenCalledWith(
        'prov-101',
        expect.objectContaining({
          name: 'Parity Verified Name',
          business_type: 'restaurant',
        }),
        expect.anything()
      );
      const sentPayload = businessServiceSpy.updateProvider.mock.calls[0][1];
      expect(sentPayload.images).toBeUndefined();
      expect(sentPayload.translations).toBeUndefined();
      expect(sentPayload.translation_status).toBeUndefined();
    });
  });

  describe('Final review: localized geolocation feedback', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('shows localized EN/ES geolocation-unsupported alert', () => {
      const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
      vi.stubGlobal('navigator', {});

      i18nService.setLang('en');
      component.detectLocation();
      expect(alertSpy).toHaveBeenLastCalledWith('Geolocation is not supported by your browser.');

      i18nService.setLang('es');
      component.detectLocation();
      expect(alertSpy).toHaveBeenLastCalledWith('La geolocalizaci\u00f3n no es compatible con tu navegador.');
    });

    it('shows localized geolocation failure without exposing raw browser error text', () => {
      const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.stubGlobal('navigator', {
        geolocation: {
          getCurrentPosition: (_ok: any, fail: any) => fail({ code: 1, message: 'User denied Geolocation' }),
        },
      });

      i18nService.setLang('es');
      component.detectLocation();
      const msg = alertSpy.mock.calls.at(-1)?.[0] as string;
      expect(msg).toBe(i18nService.t('PORTAL.PROFILE.GEO_FAILED'));
      expect(msg).not.toContain('User denied');
      expect(component.detectingLocation()).toBe(false);
    });
  });

  describe('Gallery Images Resilience and Persistence (Area 3)', () => {
    it('getGalleryImageUrl resolves URLs for all object, junction, and string formats', () => {
      // 1. Plain string ID
      expect(component.getGalleryImageUrl('file-uuid-1')).toContain('file-uuid-1');

      // 2. Junction object with expanded directus_files_id object
      expect(
        component.getGalleryImageUrl({
          id: 'junc-1',
          directus_files_id: { id: 'file-uuid-expanded' },
        })
      ).toContain('file-uuid-expanded');

      // 3. Junction object with raw string directus_files_id
      expect(
        component.getGalleryImageUrl({
          id: 'junc-2',
          directus_files_id: 'file-uuid-string-id',
        })
      ).toContain('file-uuid-string-id');

      // 4. Direct file object with id
      expect(
        component.getGalleryImageUrl({
          id: 'file-uuid-direct',
        })
      ).toContain('file-uuid-direct');

      // 5. Null or empty
      expect(component.getGalleryImageUrl(null)).toBe('');
      expect(component.getGalleryImageUrl(undefined)).toBe('');
    });

    it('onGalleryImageError replaces broken image with clean fallback SVG', () => {
      const img = document.createElement('img');
      img.src = 'https://api.vamo-app.com/assets/broken-uuid';
      const event = { target: img } as unknown as Event;

      component.onGalleryImageError(event);

      expect(img.src).toContain('data:image/svg+xml');
    });

    it('retains gallery images on save even if updateProvider returns a payload with missing images', async () => {
      await fixture.whenStable();

      // Prepopulate form with 2 gallery images
      const initialImages = [
        { id: 'junc-1', directus_files_id: { id: 'file-1' } },
        { id: 'junc-2', directus_files_id: { id: 'file-2' } },
      ];
      component.form.update((f) => ({ ...f, images: initialImages }));
      component.markDirty();

      // Mock updateProvider returning payload with images omitted or undefined
      businessServiceSpy.updateProvider.mockResolvedValueOnce({
        id: 'prov-101',
        name: 'Updated Name',
        city: 'Las Terrenas',
        images: undefined,
      } as any);

      await component.saveProfile();

      expect(component.saveSuccess()).toBe(true);
      expect(component.form().images).toEqual(initialImages);
      expect(component.provider()?.images).toEqual(initialImages);
    });

    it('uploads gallery photos, updates progress, and refreshes provider to sync junction IDs', async () => {
      await fixture.whenStable();

      const fakeFile1 = new File(['data1'], 'photo1.jpg', { type: 'image/jpeg' });
      const fakeFile2 = new File(['data2'], 'photo2.jpg', { type: 'image/jpeg' });
      const input = document.createElement('input');
      Object.defineProperty(input, 'files', {
        value: [fakeFile1, fakeFile2],
        writable: false,
      });

      businessServiceSpy.uploadProviderImage
        .mockResolvedValueOnce('uploaded-file-1')
        .mockResolvedValueOnce('uploaded-file-2');

      businessServiceSpy.getProviderById.mockResolvedValueOnce({
        ...mockProvider,
        images: [
          { id: 'new-junc-1', directus_files_id: { id: 'uploaded-file-1' } },
          { id: 'new-junc-2', directus_files_id: { id: 'uploaded-file-2' } },
        ],
      });

      await component.onGallerySelected({ target: input } as unknown as Event);

      expect(businessServiceSpy.uploadProviderImage).toHaveBeenCalledTimes(2);
      expect(businessServiceSpy.getProviderById).toHaveBeenCalledWith('prov-101');
      expect(component.form().images.length).toBe(2);
      expect(component.form().images[0].id).toBe('new-junc-1');
      expect(component.uploadingGallery()).toBe(false);
      expect(component.uploadProgressMessage()).toBeNull();
    });

    it('supports drag-and-drop on logo upload area, rejects multi-file drops with clear error, and routes valid single file through updateProviderLogo', async () => {
      await fixture.whenStable();
      i18nService.setLang('en');
      fixture.detectChanges();

      const makeDropEvt = (files: File[]) =>
        ({
          preventDefault: vi.fn(),
          stopPropagation: vi.fn(),
          dataTransfer: {
            types: ['Files'],
            files: files as unknown as FileList,
            dropEffect: 'none',
          },
        }) as unknown as DragEvent;

      // Nested dragenter / dragleave keeps highlight stable
      const enter1 = makeDropEvt([]);
      const enter2 = makeDropEvt([]);
      const leave1 = makeDropEvt([]);
      component.onLogoDragEnter(enter1);
      component.onLogoDragEnter(enter2);
      component.onLogoDragLeave(leave1);
      expect(component.isLogoDragOver()).toBe(true);

      // Reject multiple files for single-image logo control
      const multiDrop = makeDropEvt([
        new File(['1'], 'logo1.png', { type: 'image/png' }),
        new File(['2'], 'logo2.png', { type: 'image/png' }),
      ]);
      await component.onLogoDrop(multiDrop);
      expect(component.isLogoDragOver()).toBe(false);
      expect(businessServiceSpy.updateProviderLogo).not.toHaveBeenCalled();
      expect(component.saveError()).toBe('Please upload only one image for your brand logo.');

      // Valid single file drop routes through updateProviderLogo
      const singleLogo = new File(['svg'], 'brand.svg', { type: 'image/svg+xml' });
      const validDrop = makeDropEvt([singleLogo]);
      await component.onLogoDrop(validDrop);
      expect(validDrop.preventDefault).toHaveBeenCalled();
      expect(businessServiceSpy.updateProviderLogo).toHaveBeenCalledWith('prov-101', singleLogo);
      expect(component.form().logo).toEqual({ id: 'new-logo-id' });
    });

    it('supports drag-and-drop on gallery upload tile, validates formats, and routes dropped images through uploadProviderImage', async () => {
      await fixture.whenStable();
      i18nService.setLang('en');
      fixture.detectChanges();

      const makeGalleryDrop = (files: File[]) =>
        ({
          preventDefault: vi.fn(),
          stopPropagation: vi.fn(),
          dataTransfer: {
            types: ['Files'],
            files: files as unknown as FileList,
            dropEffect: 'none',
          },
        }) as unknown as DragEvent;

      // Highlight on dragenter/dragover
      const overEvt = makeGalleryDrop([]);
      component.onGalleryDragOver(overEvt);
      expect(component.isGalleryDragOver()).toBe(true);

      // Reject SVG in gallery (gallery accepts JPEG, PNG, WebP only)
      const svgDrop = makeGalleryDrop([new File(['<svg></svg>'], 'icon.svg', { type: 'image/svg+xml' })]);
      await component.onGalleryDrop(svgDrop);
      expect(component.isGalleryDragOver()).toBe(false);
      expect(businessServiceSpy.uploadProviderImage).not.toHaveBeenCalled();
      expect(component.saveError()).toBe('Unsupported image format. Please use JPG, PNG, or WebP.');

      // Valid multi-file drop uploads and refreshes provider
      const img1 = new File(['1'], 'beach1.webp', { type: 'image/webp' });
      const img2 = new File(['2'], 'beach2.jpg', { type: 'image/jpeg' });
      await component.onGalleryDrop(makeGalleryDrop([img1, img2]));
      expect(businessServiceSpy.uploadProviderImage).toHaveBeenCalledTimes(2);
      expect(businessServiceSpy.uploadProviderImage).toHaveBeenNthCalledWith(1, 'prov-101', img1);
      expect(businessServiceSpy.uploadProviderImage).toHaveBeenNthCalledWith(2, 'prov-101', img2);
    });

    it('renders separate EN and ES business logo size guidance (1:1 square) without applying event-photo 1200x800 dimensions', async () => {
      await fixture.whenStable();
      i18nService.setLang('en');
      fixture.detectChanges();

      const logoGuidanceEl = fixture.nativeElement.querySelector('.logo-size-guidance') as HTMLElement;
      expect(logoGuidanceEl).toBeTruthy();
      expect(logoGuidanceEl.textContent?.trim()).toBe('Recommended: Square image (1:1).');
      expect(fixture.nativeElement.textContent).not.toContain('1200 × 800');

      i18nService.setLang('es');
      fixture.detectChanges();

      expect(logoGuidanceEl.textContent?.trim()).toBe('Recomendado: Imagen cuadrada (1:1).');
      expect(fixture.nativeElement.textContent).not.toContain('1200 × 800');
      i18nService.setLang('en');
    });
  });

  describe('Interactive Map Picker & Coordinate Synchronization', () => {
    let mockLeaflet: any;
    let mockMapInstance: any;
    let mockMarkerInstance: any;
    let mapClickHandler: ((e: { latlng: { lat: number; lng: number } }) => void) | null;
    let markerDragEndHandler: (() => void) | null;
    let currentMarkerLatLng: { lat: number; lng: number };

    beforeEach(() => {
      mapClickHandler = null;
      markerDragEndHandler = null;
      currentMarkerLatLng = { lat: 0, lng: 0 };

      mockMarkerInstance = {
        setLatLng: vi.fn((coords: [number, number]) => {
          currentMarkerLatLng = { lat: coords[0], lng: coords[1] };
        }),
        getLatLng: vi.fn(() => currentMarkerLatLng),
        addTo: vi.fn().mockReturnThis(),
        on: vi.fn((event: string, cb: () => void) => {
          if (event === 'dragend') {
            markerDragEndHandler = cb;
          }
          return mockMarkerInstance;
        }),
        remove: vi.fn(),
      };

      mockMapInstance = {
        setView: vi.fn().mockReturnThis(),
        getZoom: vi.fn(() => 15),
        invalidateSize: vi.fn(),
        on: vi.fn((event: string, cb: any) => {
          if (event === 'click') {
            mapClickHandler = cb;
          }
          return mockMapInstance;
        }),
        remove: vi.fn(),
      };

      mockLeaflet = {
        map: vi.fn(() => mockMapInstance),
        tileLayer: vi.fn(() => ({ addTo: vi.fn() })),
        divIcon: vi.fn((opts: any) => opts),
        marker: vi.fn((coords: [number, number]) => {
          currentMarkerLatLng = { lat: coords[0], lng: coords[1] };
          return mockMarkerInstance;
        }),
      };

      (window as any).L = mockLeaflet;
    });

    afterEach(() => {
      delete (window as any).L;
    });

    it('initializes map with saved coordinates and positions the pin without reversing [longitude, latitude]', async () => {
      await fixture.whenStable();
      fixture.detectChanges();

      await (component as any).initMap();

      // Saved mockProvider has location.coordinates = [-69.5422, 19.3175] ([lng, lat])
      expect(mockLeaflet.map).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          center: [19.3175, -69.5422],
          zoom: 15,
        })
      );
      expect(mockLeaflet.marker).toHaveBeenCalledWith(
        [19.3175, -69.5422],
        expect.objectContaining({ draggable: true })
      );
      expect(component.lat()).toBe(19.3175);
      expect(component.lng()).toBe(-69.5422);
      expect(component.form().location).toEqual({
        type: 'Point',
        coordinates: [-69.5422, 19.3175],
      });
    });

    it('updates coordinates and Directus GeoJSON [lng, lat] when clicking the map or dragging the pin', async () => {
      await fixture.whenStable();
      fixture.detectChanges();
      await (component as any).initMap();

      expect(mapClickHandler).toBeTruthy();

      // Simulate map click
      mapClickHandler!({ latlng: { lat: 19.3212349, lng: -69.5387654 } });

      expect(component.lat()).toBe(19.321235);
      expect(component.lng()).toBe(-69.538765);
      expect(component.form().location).toEqual({
        type: 'Point',
        coordinates: [-69.538765, 19.321235],
      });
      expect(mockMarkerInstance.setLatLng).toHaveBeenCalledWith([19.321235, -69.538765]);
      expect(component.isDirty()).toBe(true);

      // Simulate pin dragend
      expect(markerDragEndHandler).toBeTruthy();
      currentMarkerLatLng = { lat: 19.3300012, lng: -69.5500098 };
      markerDragEndHandler!();

      expect(component.lat()).toBe(19.330001);
      expect(component.lng()).toBe(-69.55001);
      expect(component.form().location).toEqual({
        type: 'Point',
        coordinates: [-69.55001, 19.330001],
      });
    });

    it('repositions the map pin when manual coordinates are entered and rejects invalid coordinates gracefully', async () => {
      await fixture.whenStable();
      fixture.detectChanges();
      await (component as any).initMap();

      mockMarkerInstance.setLatLng.mockClear();
      mockMapInstance.setView.mockClear();

      component.onLatChange(18.5622);
      expect(component.lat()).toBe(18.5622);
      expect(component.lng()).toBe(-69.5422);
      expect(component.form().location).toEqual({
        type: 'Point',
        coordinates: [-69.5422, 18.5622],
      });
      expect(mockMarkerInstance.setLatLng).toHaveBeenCalledWith([18.5622, -69.5422]);

      component.onLngChange(-68.3725);
      expect(component.form().location).toEqual({
        type: 'Point',
        coordinates: [-68.3725, 18.5622],
      });
      expect(mockMarkerInstance.setLatLng).toHaveBeenCalledWith([18.5622, -68.3725]);

      // Out-of-range latitude should surface locationError without corrupting coordinates
      mockMarkerInstance.setLatLng.mockClear();
      component.onLatChange(125);
      expect(component.locationError()).toContain('Please enter a valid latitude (-90 to 90)');
      expect(component.form().location).toEqual({
        type: 'Point',
        coordinates: [-68.3725, 18.5622],
      });
      expect(mockMarkerInstance.setLatLng).not.toHaveBeenCalled();
    });

    it('updates the map pin and coordinates when Use Current Device Location succeeds', async () => {
      await fixture.whenStable();
      fixture.detectChanges();
      await (component as any).initMap();

      const mockGeolocation = {
        getCurrentPosition: vi.fn((successCb: any) => {
          successCb({
            coords: {
              latitude: 19.7541234,
              longitude: -70.4129876,
            },
          });
        }),
      };
      Object.defineProperty(navigator, 'geolocation', {
        value: mockGeolocation,
        configurable: true,
      });

      mockMarkerInstance.setLatLng.mockClear();
      mockMapInstance.setView.mockClear();

      component.detectLocation();

      expect(component.lat()).toBe(19.754123);
      expect(component.lng()).toBe(-70.412988);
      expect(component.form().location).toEqual({
        type: 'Point',
        coordinates: [-70.412988, 19.754123],
      });
      expect(mockMarkerInstance.setLatLng).toHaveBeenCalledWith([19.754123, -70.412988]);
      expect(mockMapInstance.setView).toHaveBeenCalledWith([19.754123, -70.412988], 15);
    });

    it('centers on the business destination when no coordinates exist without automatically assigning or saving coordinates', async () => {
      await fixture.whenStable();
      // Clear coordinates and set city to Cabarete before initializing map
      component.clearLocation();
      component.setCity('Cabarete');
      fixture.detectChanges();

      mockLeaflet.map.mockClear();
      mockLeaflet.marker.mockClear();

      await (component as any).initMap();

      // Should initialize centered on Cabarete hub [19.7498, -70.4083] at zoom 12 without placing a marker or setting location
      expect(mockLeaflet.map).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          center: [19.7498, -70.4083],
          zoom: 12,
        })
      );
      expect(mockLeaflet.marker).not.toHaveBeenCalled();
      expect(component.form().location).toBeNull();
      expect(component.lat()).toBeNull();
      expect(component.lng()).toBeNull();

      // Changing destination while no coordinates exist re-centers map without assigning coordinates
      mockMapInstance.setView.mockClear();
      component.setCity('Punta Cana');
      expect(mockMapInstance.setView).toHaveBeenCalledWith([18.5622, -68.4044], 12);
      expect(component.form().location).toBeNull();
    });

    it('preserves and restores the saved pin position when resetting or reloading the profile', async () => {
      await fixture.whenStable();
      fixture.detectChanges();
      await (component as any).initMap();

      // Change location to somewhere else
      component.setCoordinates(18.4861, -69.9312);
      expect(component.form().location?.coordinates).toEqual([-69.9312, 18.4861]);

      mockMarkerInstance.setLatLng.mockClear();
      mockMapInstance.setView.mockClear();

      // Reset form back to saved provider state
      component.resetForm();

      expect(component.form().location).toEqual({
        type: 'Point',
        coordinates: [-69.5422, 19.3175],
      });
      expect(mockMarkerInstance.setLatLng).toHaveBeenCalledWith([19.3175, -69.5422]);
      expect(mockMapInstance.setView).toHaveBeenCalledWith([19.3175, -69.5422], 15);
    });

    it('cleans up map, marker, and observers on ngOnDestroy without leaking resources', async () => {
      await fixture.whenStable();
      fixture.detectChanges();
      await (component as any).initMap();

      component.ngOnDestroy();

      expect(mockMarkerInstance.remove).toHaveBeenCalled();
      expect(mockMapInstance.remove).toHaveBeenCalled();
      expect((component as any).map).toBeNull();
      expect((component as any).marker).toBeNull();
    });

    it('sets mapError gracefully when Leaflet fails to load while keeping manual coordinate inputs functional', async () => {
      await fixture.whenStable();
      delete (window as any).L;
      vi.spyOn(component as any, 'loadLeaflet').mockRejectedValueOnce(new Error('CDN blocked'));

      await (component as any).initMap();

      expect(component.mapError()).toBe(true);

      // Manual coordinate updates still work even when map failed to load
      component.onLatChange(19.45);
      component.onLngChange(-70.69);
      expect(component.form().location).toEqual({
        type: 'Point',
        coordinates: [-70.69, 19.45],
      });
    });
  });

  describe('Editable Business Category & Published Areas City Selector', () => {
    it('shares the exact 14 VAMO business category options in order and allows changing and saving business_type', async () => {
      await fixture.whenStable();
      fixture.detectChanges();

      const select = fixture.nativeElement.querySelector('select#field-type') as HTMLSelectElement;
      expect(select).toBeTruthy();
      expect(select.disabled).toBe(false);

      const optionValues = Array.from(select.options)
        .slice(1)
        .map((o) => o.value);
      expect(optionValues).toEqual([
        'restaurant_and_bar',
        'restaurant',
        'bar',
        'disco_club',
        'bakery',
        'wellness',
        'car_rental',
        'excursions',
        'sports',
        'shopping',
        'hair-dresser',
        'arts_and_culture',
        'services',
        'other',
      ]);

      businessServiceSpy.updateProvider.mockResolvedValueOnce({
        ...mockProvider,
        business_type: 'wellness',
      });

      component.onBusinessTypeChange('wellness');
      fixture.detectChanges();
      expect(component.isDirty()).toBe(true);
      expect(component.form().business_type).toBe('wellness');

      await component.saveProfile();
      fixture.detectChanges();

      expect(businessServiceSpy.updateProvider).toHaveBeenCalledWith(
        'prov-101',
        expect.objectContaining({
          business_type: 'wellness',
          name: mockProvider.name,
          address: mockProvider.address,
        }),
        expect.anything()
      );
      expect(component.provider()?.business_type).toBe('wellness');
      expect(component.form().business_type).toBe('wellness');
      expect(component.saveSuccess()).toBe(true);
    });

    it('retains the previously saved provider business_type and shows an error when saving a new business_type fails', async () => {
      await fixture.whenStable();
      fixture.detectChanges();

      businessServiceSpy.updateProvider.mockRejectedValueOnce(new Error('Network error'));

      component.onBusinessTypeChange('bakery');
      await component.saveProfile();

      expect(component.saveSuccess()).toBe(false);
      expect(component.saveError()).toBeTruthy();
      // Previously saved provider record is not corrupted
      expect(component.provider()?.business_type).toBe('sports');
      // Unsaved form selection remains for retry, and resetForm restores saved category
      expect(component.form().business_type).toBe('bakery');
      component.resetForm();
      expect(component.form().business_type).toBe('sports');
    });

    it('replaces free-text City input, datalist, and Popular Hubs buttons with a controlled published-areas select', async () => {
      await fixture.whenStable();
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      const citySelect = compiled.querySelector('select#field-city') as HTMLSelectElement;
      expect(citySelect).toBeTruthy();
      expect(compiled.querySelector('input#field-city')).toBeNull();
      expect(compiled.querySelector('datalist#city-suggestions')).toBeNull();
      expect(compiled.querySelector('.quick-city-chips')).toBeNull();

      const areaOptions = Array.from(citySelect.options)
        .slice(1)
        .map((o) => o.value);
      expect(areaOptions).toEqual(['Las Terrenas', 'Cabarete', 'Punta Cana']);

      // Selecting a published area updates form().city
      component.setCity('Cabarete');
      expect(component.form().city).toBe('Cabarete');

      // Arbitrary non-published string cannot be selected or submitted
      component.setCity('Invented Unpublished Town');
      expect(component.form().city).toBe('Cabarete');
    });

    it('safely displays a legacy/unpublished saved city as a disabled option without silently overwriting it on load', async () => {
      businessServiceSpy.getProviderById.mockResolvedValueOnce({
        ...mockProvider,
        city: 'Legacy Unpublished Hub',
      });

      await component.loadProfile();
      fixture.detectChanges();

      expect(component.form().city).toBe('Legacy Unpublished Hub');
      const citySelect = fixture.nativeElement.querySelector('select#field-city') as HTMLSelectElement;
      const legacyOpt = Array.from(citySelect.options).find((o) => o.value === 'Legacy Unpublished Hub');
      expect(legacyOpt).toBeTruthy();
      expect(legacyOpt?.disabled).toBe(true);
    });

    it('shows a clear status notice with retry button when published areas fail to load instead of falling back to free-text input', async () => {
      businessServiceSpy.getAreas.mockRejectedValueOnce(new Error('Areas fetch error'));
      await component.loadPublishedAreas();
      fixture.detectChanges();

      expect(component.areasError()).toBe(true);
      expect(component.publishedAreas()).toEqual([]);
      expect(fixture.nativeElement.querySelector('input#field-city')).toBeNull();

      const notice = fixture.nativeElement.querySelector('.city-areas-notice') as HTMLElement;
      expect(notice).toBeTruthy();
      expect(notice.textContent).toContain('Could not load published areas. Please retry.');

      // Clicking retry reloads published areas
      businessServiceSpy.getAreas.mockResolvedValueOnce(mockPublishedAreas);
      const retryBtn = notice.querySelector('button') as HTMLButtonElement;
      retryBtn.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.areasError()).toBe(false);
      expect(component.publishedAreas().length).toBe(3);
      expect(fixture.nativeElement.querySelector('.city-areas-notice')).toBeNull();
    });
    it('does not render the Category Offerings & Features UI section for any Business Category while preserving saved offerings data on save', async () => {
      businessServiceSpy.getProviderById.mockResolvedValueOnce({
        ...mockProvider,
        business_type: 'restaurant_and_bar',
        offerings: ['breakfast', 'cocktails'],
      });

      await component.loadProfile();
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      for (const bt of component.businessTypes) {
        component.onBusinessTypeChange(bt.value);
        fixture.detectChanges();
        expect(compiled.querySelector('.chips-container')).toBeNull();
        expect(compiled.querySelector('.chip-btn')).toBeNull();
        expect(compiled.textContent).not.toContain('Category Offerings & Features');
        expect(compiled.textContent).not.toContain('Ofertas y servicios de la categoría');
      }

      // Previously saved offerings on the provider record remain intact when saving profile changes
      expect(component.form().offerings).toEqual(['breakfast', 'cocktails']);
      await component.saveProfile();
      expect(businessServiceSpy.updateProvider).toHaveBeenCalledWith(
        'prov-101',
        expect.objectContaining({
          offerings: ['breakfast', 'cocktails'],
        }),
        expect.anything()
      );
    });
  });

  describe('Website Field Integration (providers.website)', () => {
    it('1. renders Website in #section-social in exact order (Instagram, Facebook, Website, Google) with full-width .span-2 styling', async () => {
      await fixture.whenStable();
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      const socialGroups = Array.from(
        compiled.querySelectorAll('#section-social .form-grid > .form-group')
      );
      expect(socialGroups.length).toBe(4);

      const inputIds = socialGroups.map(
        (group) => (group.querySelector('input') as HTMLInputElement | null)?.id
      );
      expect(inputIds).toEqual(['field-ig', 'field-fb', 'field-website', 'field-google']);

      const websiteGroup = socialGroups[2];
      expect(websiteGroup.classList.contains('span-2')).toBe(true);

      const websiteInput = websiteGroup.querySelector('input#field-website') as HTMLInputElement;
      expect(websiteInput).toBeTruthy();
      expect(websiteInput.getAttribute('maxlength')).toBe('255');
    });

    it('2. loads existing website from provider record and handles null/empty website as optional', async () => {
      await fixture.whenStable();
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      const websiteInput = compiled.querySelector('input#field-website') as HTMLInputElement;
      expect(component.form().website).toBe('https://kitesurfoasis.com');
      expect(websiteInput.value).toBe('https://kitesurfoasis.com');

      businessServiceSpy.getProviderById.mockResolvedValueOnce({
        ...mockProvider,
        website: null,
      });
      await component.loadProfile();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const reloadedWebsiteInput = compiled.querySelector('input#field-website') as HTMLInputElement;
      expect(component.form().website).toBe('');
      expect(reloadedWebsiteInput.value).toBe('');
      expect(component.isFormValid()).toBe(true);
    });

    it('3 & 4. saves a new website to providers.website and updates an existing website on edit', async () => {
      businessServiceSpy.getProviderById.mockResolvedValueOnce({
        ...mockProvider,
        website: null,
      });
      await component.loadProfile();
      fixture.detectChanges();

      const websiteInput = fixture.nativeElement.querySelector(
        'input#field-website'
      ) as HTMLInputElement;

      // Add new website
      websiteInput.value = 'https://www.newkitesurf.com';
      websiteInput.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      businessServiceSpy.updateProvider.mockResolvedValueOnce({
        ...mockProvider,
        website: 'https://www.newkitesurf.com',
      });
      await component.saveProfile();

      expect(businessServiceSpy.updateProvider).toHaveBeenCalledWith(
        'prov-101',
        expect.objectContaining({
          website: 'https://www.newkitesurf.com',
        }),
        expect.anything()
      );
      expect(component.provider()?.website).toBe('https://www.newkitesurf.com');
      expect(component.form().website).toBe('https://www.newkitesurf.com');

      // Edit existing website without unintended mutation
      businessServiceSpy.updateProvider.mockClear();
      websiteInput.value = 'https://booking.newkitesurf.com/lessons?lang=en';
      websiteInput.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      businessServiceSpy.updateProvider.mockResolvedValueOnce({
        ...mockProvider,
        website: 'https://booking.newkitesurf.com/lessons?lang=en',
      });
      await component.saveProfile();

      expect(businessServiceSpy.updateProvider).toHaveBeenCalledWith(
        'prov-101',
        expect.objectContaining({
          website: 'https://booking.newkitesurf.com/lessons?lang=en',
        }),
        expect.anything()
      );
    });

    it('5. clearing the website input sends website: null to remove the stored value', async () => {
      await fixture.whenStable();
      fixture.detectChanges();

      const websiteInput = fixture.nativeElement.querySelector(
        'input#field-website'
      ) as HTMLInputElement;
      expect(component.form().website).toBe('https://kitesurfoasis.com');

      websiteInput.value = '   ';
      websiteInput.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(component.isFormValid()).toBe(true);
      businessServiceSpy.updateProvider.mockResolvedValueOnce({
        ...mockProvider,
        website: null,
      });

      await component.saveProfile();

      expect(businessServiceSpy.updateProvider).toHaveBeenCalledWith(
        'prov-101',
        expect.objectContaining({
          website: null,
        }),
        expect.anything()
      );
      expect(component.provider()?.website).toBeNull();
      expect(component.form().website).toBe('');
      expect(component.saveSuccess()).toBe(true);
    });

    it('6. accepts website inputs with http://, https://, www., and bare domains without https://', async () => {
      await fixture.whenStable();
      fixture.detectChanges();

      for (const candidate of [
        'https://example.com',
        'http://example.com',
        'example.com',
        'www.example.com',
      ]) {
        businessServiceSpy.updateProvider.mockClear();
        businessServiceSpy.updateProvider.mockResolvedValueOnce({
          ...mockProvider,
          website: candidate,
        });

        component.onWebsiteChange(candidate);
        fixture.detectChanges();

        expect(component.isWebsiteValid(candidate)).toBe(true);
        expect(component.isFormValid()).toBe(true);

        await component.saveProfile();
        expect(businessServiceSpy.updateProvider).toHaveBeenCalledWith(
          'prov-101',
          expect.objectContaining({ website: candidate }),
          expect.anything()
        );
      }
    });

    it('7. rejects unsafe URL schemes (javascript:, data:) and >255-character URLs without calling updateProvider', async () => {
      await fixture.whenStable();
      fixture.detectChanges();

      for (const unsafeUrl of [
        'javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        'vbscript:msgbox(1)',
        'https://example.com/' + 'a'.repeat(240),
      ]) {
        businessServiceSpy.updateProvider.mockClear();
        component.onWebsiteChange(unsafeUrl);
        component.touched.website = true;
        fixture.detectChanges();

        expect(component.isWebsiteValid(unsafeUrl)).toBe(false);
        expect(component.isFormValid()).toBe(false);

        const websiteInput = fixture.nativeElement.querySelector(
          'input#field-website'
        ) as HTMLInputElement;
        expect(websiteInput.classList.contains('is-invalid')).toBe(true);

        const fieldError = websiteInput.parentElement?.querySelector('.form-error');
        expect(fieldError?.textContent?.trim()).toBeTruthy();

        await component.saveProfile();
        expect(businessServiceSpy.updateProvider).not.toHaveBeenCalled();
        expect(component.saveError()).toBeTruthy();
      }
    });

    it('8 & 10. preserves Instagram, Facebook, Google Maps, and all unrelated provider fields when updating website', async () => {
      await fixture.whenStable();
      fixture.detectChanges();

      component.onWebsiteChange('https://www.oasisbeachclub.do');
      businessServiceSpy.updateProvider.mockResolvedValueOnce({
        ...mockProvider,
        website: 'https://www.oasisbeachclub.do',
      });

      await component.saveProfile();

      expect(businessServiceSpy.updateProvider).toHaveBeenCalledWith(
        'prov-101',
        {
          name: mockProvider.name,
          business_type: mockProvider.business_type,
          description: mockProvider.description,
          address: mockProvider.address,
          city: mockProvider.city,
          phone: mockProvider.phone,
          wa_number: mockProvider.wa_number,
          email: mockProvider.email,
          facebook: mockProvider.facebook,
          instagram: mockProvider.instagram,
          website: 'https://www.oasisbeachclub.do',
          google_business_link: mockProvider.google_business_link,
          location: mockProvider.location,
          offerings: mockProvider.offerings,
          opening_times: mockProvider.opening_times,
          logo: mockProvider.logo,
        },
        mockProvider
      );
    });

    it('9. renders English and Spanish labels, placeholders, and validation messages accurately', async () => {
      await fixture.whenStable();
      i18nService.setLang('en');
      component.onWebsiteChange('javascript:alert(1)');
      component.touched.website = true;
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      const label = compiled.querySelector('label[for="field-website"]') as HTMLLabelElement;
      const input = compiled.querySelector('input#field-website') as HTMLInputElement;
      let errorEl = input.parentElement?.querySelector('.form-error') as HTMLElement;

      expect(label.textContent?.trim()).toBe('Website');
      expect(input.getAttribute('placeholder')).toBe('https://www.yourbusiness.com');
      expect(errorEl.textContent?.trim()).toBe(
        'Please enter a valid website URL (e.g. https://www.yourbusiness.com).'
      );

      i18nService.setLang('es');
      fixture.detectChanges();

      errorEl = input.parentElement?.querySelector('.form-error') as HTMLElement;
      expect(label.textContent?.trim()).toBe('Sitio web');
      expect(input.getAttribute('placeholder')).toBe('https://www.tunegocio.com');
      expect(errorEl.textContent?.trim()).toBe(
        'Por favor ingresa una dirección web válida (ej. https://www.tunegocio.com).'
      );

      i18nService.setLang('en');
    });
  });

});


