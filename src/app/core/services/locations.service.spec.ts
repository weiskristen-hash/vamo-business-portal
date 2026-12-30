import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { ACTIVE_LOCATION_SYNC_KEY, LocationsService } from './locations.service';
import { AuthService } from './auth.service';
import { I18nService } from '../i18n/i18n.service';
import { runtimeConfig } from '../config/runtime-config';
import { BusinessLocation, brandPrefix, locationLabel, nearestArea } from '../models/business-location.model';

describe('Multi-Location Helpers & LocationsService', () => {
  const locA: BusinessLocation = {
    id: 'prov-a',
    name: 'Mosquito · Las Terrenas',
    logo: 'logo-a',
    city: 'Las Terrenas',
    status: 'published',
    role: 'owner',
  };
  const locB: BusinessLocation = {
    id: 'prov-b',
    name: 'Mosquito Cabarete',
    logo: null,
    city: 'Cabarete',
    status: 'published',
    role: 'owner',
  };
  const locManaged: BusinessLocation = {
    id: 'prov-m',
    name: 'Partner Beach Club',
    logo: null,
    city: 'Sosúa',
    status: 'published',
    role: 'manager',
  };

  let userSubject: BehaviorSubject<any>;
  let authMock: any;
  let service: LocationsService;
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    localStorage.clear();
    runtimeConfig.updateConfig({
      directusUrl: 'https://quepasa-api.c1oud7.de',
      providerListLocationsFlow: 'a10c0001-0000-4000-8000-000000000000',
      providerSwitchLocationFlow: 'a10c0002-0000-4000-8000-000000000000',
    });

    userSubject = new BehaviorSubject<any>({
      id: 'user-1',
      email: 'owner@example.com',
      provider_link: { id: 'prov-a', name: locA.name, city: locA.city },
    });

    authMock = {
      user$: userSubject.asObservable(),
      get currentUser() {
        return userSubject.value;
      },
      getToken: vi.fn().mockResolvedValue('tok-123'),
      safeRequest: vi.fn((fn: () => Promise<any>) => fn()),
      reloadCurrentUser: vi.fn(),
      createProviderAndLinkDetailed: vi.fn(),
    };

    fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(JSON.stringify({ active: 'prov-a', locations: [locA, locB] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    TestBed.configureTestingModule({
      providers: [
        LocationsService,
        I18nService,
        { provide: AuthService, useValue: authMock },
      ],
    });
    service = TestBed.inject(LocationsService);
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    localStorage.clear();
    runtimeConfig.reset();
  });

  describe('Pure helpers', () => {
    it('formats locationLabel with city only when not already part of the name', () => {
      expect(locationLabel({ name: 'Mosquito', city: 'Cabarete' })).toBe('Mosquito · Cabarete');
      expect(locationLabel({ name: 'Mosquito Cabarete', city: 'Cabarete' })).toBe('Mosquito Cabarete');
      expect(locationLabel({ name: 'Beach Bar', city: 'Las Terrenas/Samaná' })).toBe('Beach Bar · Las Terrenas');
    });

    it('extracts brandPrefix cleanly for new branches', () => {
      expect(brandPrefix('Mosquito · Las Terrenas', 'Las Terrenas')).toBe('Mosquito ');
      expect(brandPrefix('Mosquito Cabarete', 'Cabarete')).toBe('Mosquito ');
      expect(brandPrefix('Casa Luna', null)).toBe('Casa Luna ');
    });

    it('resolves nearestArea from coordinates', () => {
      const areas: any[] = [
        { id: 'lt', name: 'Las Terrenas', latitude: 19.3175, longitude: -69.5422 },
        { id: 'cab', name: 'Cabarete', latitude: 19.7498, longitude: -70.4083 },
      ];
      expect(nearestArea(areas, 19.75, -70.41)?.id).toBe('cab');
      expect(nearestArea(areas, 19.32, -69.54)?.id).toBe('lt');
    });
  });

  describe('Listing, switching, permissions & cross-tab sync', () => {
    it('loads managed locations via Provider - List Locations flow and allows owners to add', async () => {
      const list = await service.load();
      expect(list.length).toBe(2);
      expect(service.locationCount()).toBe(2);
      expect(service.hasMultipleLocations()).toBe(true);
      expect(service.canAddLocation()).toBe(true);
      expect(service.canPublish()).toBe(true);
      expect(service.isDuplicateLocationName('  mosquito cabarete  ')).toBe(true);
      expect(service.isDuplicateLocationName('Mosquito Punta Cana')).toBe(false);
    });

    it('restricts managers from adding locations and publishing', async () => {
      fetchSpy.mockResolvedValueOnce(
        new Response(JSON.stringify({ active: 'prov-m', locations: [locManaged] }), { status: 200 }),
      );
      userSubject.next({
        id: 'user-1',
        email: 'mgr@example.com',
        provider_link: { id: 'prov-m', name: locManaged.name },
      });
      await service.load();

      expect(service.isManagerOfActive()).toBe(true);
      expect(service.canAddLocation()).toBe(false);
      expect(service.canPublish()).toBe(false);
    });

    it('disables add-location safely when Provider - List Locations fails', async () => {
      fetchSpy.mockRejectedValueOnce(new Error('Network down'));
      const list = await service.load();
      expect(list).toEqual([]);
      expect(service.loaded()).toBe(false);
      expect(service.membershipLoadFailed()).toBe(true);
      // Never infer owner permissions from failed membership lookups
      expect(service.canAddLocation()).toBe(false);
      expect(service.canPublish()).toBe(false);
    });

    it('never infers synthetic owner role when active provider is absent from Provider - List Locations membership', async () => {
      fetchSpy.mockResolvedValueOnce(
        new Response(JSON.stringify({ active: 'prov-unverified', locations: [locB] }), { status: 200 }),
      );
      userSubject.next({
        id: 'user-1',
        email: 'owner@example.com',
        provider_link: { id: 'prov-unverified', name: 'Unverified Venue' },
      });
      await service.load();

      expect(service.activeMissingFromMembers()).toBe(true);
      expect(service.canAddLocation()).toBe(false);
      expect(service.canPublish()).toBe(false);
    });

    it('switches active location via Provider - Switch Location, verifies provider_link, and broadcasts cross-tab sync', async () => {
      await service.load();
      fetchSpy.mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, active: 'prov-b' }), { status: 200 }),
      );
      fetchSpy.mockResolvedValueOnce(
        new Response(JSON.stringify({ active: 'prov-b', locations: [locA, locB] }), { status: 200 }),
      );
      authMock.reloadCurrentUser.mockImplementation(async () => {
        const nextUser = { id: 'user-1', email: 'owner@example.com', provider_link: { id: 'prov-b', name: locB.name } };
        userSubject.next(nextUser);
        return nextUser;
      });

      const events: any[] = [];
      service.locationChanged$.subscribe((e) => events.push(e));

      const ok = await service.switchTo('prov-b');
      expect(ok).toBe(true);
      expect(service.activeProviderId()).toBe('prov-b');
      expect(events.some((e) => e.currentId === 'prov-b' && e.source === 'local')).toBe(true);
      const syncRaw = localStorage.getItem(ACTIVE_LOCATION_SYNC_KEY);
      expect(syncRaw).toContain('prov-b');
    });

    it('rejects unauthorized location switch (NOT_A_MEMBER) without changing active location', async () => {
      await service.load();
      fetchSpy.mockResolvedValueOnce(
        new Response(JSON.stringify({ name: 'DirectusError', code: 'NOT_A_MEMBER', status: 403 }), { status: 200 }),
      );

      await expect(service.switchTo('prov-unauthorized')).rejects.toThrow('NOT_A_MEMBER');
      expect(service.activeProviderId()).toBe('prov-a');
      expect(authMock.reloadCurrentUser).not.toHaveBeenCalled();
    });

    it('blocks header switch until unsaved-work guard confirms', async () => {
      await service.load();
      const confirmSpy = vi.fn().mockResolvedValue(false);
      const guard = { hasUnsavedWork: () => true, confirmSwitch: confirmSpy };
      service.registerSwitchGuard(guard);

      const switched = await service.requestSwitch(locB);
      expect(confirmSpy).toHaveBeenCalledWith(locB);
      expect(switched).toBe(false);
      expect(service.activeProviderId()).toBe('prov-a');
      service.unregisterSwitchGuard(guard);
    });

    it('syncs active location when another browser tab writes ACTIVE_LOCATION_SYNC_KEY', async () => {
      await service.load();
      authMock.reloadCurrentUser.mockImplementation(async () => {
        const nextUser = { id: 'user-1', email: 'owner@example.com', provider_link: { id: 'prov-b', name: locB.name } };
        userSubject.next(nextUser);
        return nextUser;
      });
      fetchSpy.mockResolvedValueOnce(
        new Response(JSON.stringify({ active: 'prov-b', locations: [locA, locB] }), { status: 200 }),
      );

      const remoteEvents: any[] = [];
      service.locationChanged$.subscribe((e) => {
        if (e.source === 'remote_tab') remoteEvents.push(e);
      });

      window.dispatchEvent(
        new StorageEvent('storage', {
          key: ACTIVE_LOCATION_SYNC_KEY,
          newValue: JSON.stringify({ providerId: 'prov-b', userId: 'user-1', ts: Date.now() }),
        }),
      );

      await new Promise((r) => setTimeout(r, 20));
      expect(authMock.reloadCurrentUser).toHaveBeenCalled();
      expect(service.activeProviderId()).toBe('prov-b');
    });

    it('verifies newly created location becomes active provider_link before reporting success', async () => {
      await service.load();
      const createdUser = {
        id: 'user-1',
        email: 'owner@example.com',
        provider_link: { id: 'prov-new', name: 'Mosquito Sosúa' },
      };
      authMock.createProviderAndLinkDetailed.mockResolvedValue({
        user: createdUser,
        createdProviderId: 'prov-new',
      });
      fetchSpy.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            active: 'prov-new',
            locations: [locA, locB, { id: 'prov-new', name: 'Mosquito Sosúa', logo: null, city: 'Sosúa', status: 'published', role: 'owner' }],
          }),
          { status: 200 },
        ),
      );

      const res = await service.createLocationAndVerifyActive({ name: 'Mosquito Sosúa' });
      expect(res.providerId).toBe('prov-new');
      expect(service.activeProviderId()).toBe('prov-new');
    });

    it('throws NEW_LOCATION_NOT_ACTIVE if newly created provider does not become active', async () => {
      await service.load();
      authMock.createProviderAndLinkDetailed.mockResolvedValue({
        user: { id: 'user-1', email: 'owner@example.com', provider_link: { id: 'prov-a', name: locA.name } },
        createdProviderId: 'prov-new',
      });
      // Fallback switch fails
      fetchSpy.mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 'NOT_A_MEMBER', status: 403 }), { status: 200 }),
      );

      await expect(service.createLocationAndVerifyActive({ name: 'Mosquito Sosúa' })).rejects.toThrow(
        'NEW_LOCATION_NOT_ACTIVE',
      );
    });
  });
});
