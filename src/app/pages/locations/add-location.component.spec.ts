import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { signal } from '@angular/core';
import { AddLocationComponent } from './add-location.component';
import { AuthService } from '../../core/services/auth.service';
import { BusinessService } from '../../core/services/business.service';
import { LocationsService } from '../../core/services/locations.service';
import { I18nService } from '../../core/i18n/i18n.service';

describe('AddLocationComponent', () => {
  let fixture: ComponentFixture<AddLocationComponent>;
  let component: AddLocationComponent;
  let locationsMock: any;
  let router: Router;

  const sourceProvider = {
    id: 'prov-1',
    name: 'Mosquito · Las Terrenas',
    city: 'Las Terrenas',
    business_type: 'restaurant_and_bar',
    description: 'Beachfront cocktails & live music',
    offerings: ['Cocktails', 'Live DJ'],
    website: 'https://mosquito.do',
    instagram: '@mosquitolt',
    facebook: 'mosquitolt',
    email: 'hello@mosquito.do',
    google_business_link: 'https://maps.google.com/?q=mosquito',
    phone: '+1 809 555 0100',
    wa_number: '+1 809 555 0100',
    logo: { id: 'logo-file-1' },
    location: { type: 'Point', coordinates: [-69.5422, 19.3175] },
    opening_times: [
      { day: 'monday', opens_at: '10:00', closes_at: '23:00', closed: false },
    ],
  };

  const areas = [
    { id: 'area-lt', name: 'Las Terrenas', latitude: 19.3175, longitude: -69.5422 },
    { id: 'area-cab', name: 'Cabarete', latitude: 19.7498, longitude: -70.4083 },
  ];

  beforeEach(async () => {
    const canAddSig = signal(true);
    locationsMock = {
      load: vi.fn().mockResolvedValue([]),
      canAddLocation: canAddSig,
      isDuplicateLocationName: vi.fn((n: string) => n.trim().toLowerCase() === 'mosquito · las terrenas'),
      createLocationAndVerifyActive: vi.fn().mockResolvedValue({
        providerId: 'prov-2',
        user: { id: 'u1', provider_link: { id: 'prov-2', name: 'Mosquito Cabarete' } },
      }),
    };

    const authMock = {
      currentUser: { id: 'u1', email: 'owner@mosquito.do', provider_link: { id: 'prov-1' } },
    };

    const businessMock = {
      getProviderById: vi.fn().mockResolvedValue(sourceProvider),
      getAreas: vi.fn().mockResolvedValue(areas),
      getAssetUrl: vi.fn((id: any) => `https://cdn/${typeof id === 'object' ? id.id : id}`),
    };

    await TestBed.configureTestingModule({
      imports: [AddLocationComponent],
      providers: [
        provideRouter([]),
        I18nService,
        { provide: AuthService, useValue: authMock },
        { provide: BusinessService, useValue: businessMock },
        { provide: LocationsService, useValue: locationsMock },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(AddLocationComponent);
    component = fixture.componentInstance;
    await component.ngOnInit();
    fixture.detectChanges();
  });

  it('prefills brand prefix, copies branding fields, and rejects duplicate location names', () => {
    expect(component.name).toBe('Mosquito ');
    expect(component.phone).toBe('+1 809 555 0100');
    expect(component.waSameAsPhone).toBe(true);
    expect(component.copyOpeningTimes).toBe(true);

    component.name = 'Mosquito · Las Terrenas';
    expect(component.nameTaken()).toBe(true);
    expect(component.nameValid()).toBe(false);
    expect(component.isValid()).toBe(false);
  });

  it('auto-selects nearest destination when pin moves and builds payload copying branding without triggering checkout', async () => {
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    component.name = 'Mosquito Cabarete';
    component.address = 'Calle Principal 10, Cabarete';
    component.setPin(19.75, -70.41);

    expect(component.selectedAreaId).toBe('area-cab');
    expect(component.isValid()).toBe(true);

    await component.createLocation();

    expect(locationsMock.createLocationAndVerifyActive).toHaveBeenCalledTimes(1);
    const payload = locationsMock.createLocationAndVerifyActive.mock.calls[0][0];
    expect(payload.name).toBe('Mosquito Cabarete');
    expect(payload.city).toBe('Cabarete');
    expect(payload.area).toBe('area-cab');
    expect(payload.logo).toBe('logo-file-1');
    expect(payload.business_type).toBe('restaurant_and_bar');
    expect(payload.website).toBe('https://mosquito.do');
    expect(payload.instagram).toBe('@mosquitolt');
    expect(payload.status).toBe('published');
    // Navigates straight to Business Profile (NEVER to /app/billing checkout!)
    expect(navSpy).toHaveBeenCalledWith(['/app/business'], {
      replaceUrl: true,
      queryParams: { locationCreated: '1' },
    });
  });

  it('hides the form when user is not an owner (manager or unavailable backend)', async () => {
    locationsMock.canAddLocation.set(false);
    await component.ngOnInit();
    fixture.detectChanges();
    expect(component.canAdd()).toBe(false);
    expect(fixture.nativeElement.querySelector('form')).toBeFalsy();
  });

  it('never silently inherits Google Maps link or address in Copy mode, supports identical brand names at distinct addresses, and provides independent Quick Setup mode', async () => {
    // Copy mode never inherits google_business_link or address
    expect(component.googleMapsLink).toBe('');
    expect(component.address).toBe('');
    expect(component.location).toBeNull();

    // Identical brand name "Mosquito · Las Terrenas" IS allowed when given a distinct address, unique pin, and different Instagram/hours
    component.name = 'Mosquito · Las Terrenas';
    component.address = 'Playa Bonita 88, Las Terrenas';
    component.setPin(19.325, -69.575);
    component.instagram = '@mosquito.playabonita';
    component.copyOpeningTimes = false;
    component.customOpeningHours[0].opens_at = '16:00';
    component.customOpeningHours[0].closes_at = '01:00';

    expect(component.samePhysicalLocationAsSource()).toBe(false);
    expect(component.sameBrandDistinctAddress()).toBe(true);
    expect(component.nameTaken()).toBe(false);
    expect(component.isValid()).toBe(true);

    const copyPayload = component.buildCreatePayload();
    expect(copyPayload?.['google_business_link']).toBeUndefined();
    expect(copyPayload?.['instagram']).toBe('@mosquito.playabonita');
    expect(copyPayload?.['opening_times'][0].opens_at).toBe('16:00');

    // Exact same physical pin as source is blocked
    component.setPin(19.3175, -69.5422);
    expect(component.samePhysicalLocationAsSource()).toBe(true);
    expect(component.isValid()).toBe(false);

    // Switching to Quick Setup mode starts a 100% independent profile without inheriting parent socials/logo
    component.setCreationMode('quick-setup');
    expect(component.instagram).toBe('');
    expect(component.website).toBe('');
    expect(component.inheritSourceLogo).toBe(false);
    expect(component.googleMapsLink).toBe('');
  });
});
