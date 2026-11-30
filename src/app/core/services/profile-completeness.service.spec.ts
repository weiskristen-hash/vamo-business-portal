import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  ProfileCompletenessService,
  evaluateProfileCompleteness,
} from './profile-completeness.service';
import { BusinessService } from './business.service';
import { Provider } from '../models/provider.model';

describe('ProfileCompletenessService & evaluateProfileCompleteness', () => {
  const fullProvider = (): Provider => ({
    id: 'prov-1',
    name: 'Playa Bonita Beach Club',
    business_type: 'bar',
    description: 'Oceanfront cocktails, live music, and sunset dining.',
    address: 'Playa Bonita, Las Terrenas',
    phone: '+18095550101',
    wa_number: '',
    email: '',
    instagram: '@playabonitaclub',
    facebook: '',
    website: '',
    google_business_link: '',
    logo: { id: 'logo-1' },
    images: [{ directus_files_id: { id: 'img-1' } }],
    opening_times: [
      { day: 'friday', opens_at: '10:00', closes_at: '23:00', closed: false },
    ],
  });

  describe('evaluateProfileCompleteness (pure calculation)', () => {
    it('returns null when provider is null or undefined (unloaded data is never treated as missing)', () => {
      expect(evaluateProfileCompleteness(null)).toBeNull();
      expect(evaluateProfileCompleteness(undefined)).toBeNull();
    });

    it('evaluates an empty / whitespace-only profile as 0% with all 9 criteria missing', () => {
      const empty: Provider = {
        id: 'prov-empty',
        name: '   ',
        business_type: '',
        description: '  \n\t ',
        address: '',
        phone: '',
        wa_number: '   ',
        email: '',
        instagram: '',
        facebook: ' ',
        website: null,
        google_business_link: '',
        logo: null,
        images: [],
        opening_times: [],
      };
      const result = evaluateProfileCompleteness(empty)!;
      expect(result.percentage).toBe(0);
      expect(result.completedCount).toBe(0);
      expect(result.totalApplicable).toBe(9);
      expect(result.isComplete).toBe(false);
      expect(result.missing.map((m) => m.id)).toEqual([
        'logo',
        'images',
        'name',
        'business_type',
        'description',
        'location',
        'contact',
        'opening_times',
        'online_presence',
      ]);
      expect(result.suggestedImprovements.length).toBe(9);
    });

    it('evaluates a fully completed profile as 100% without penalizing omitted optional fields (city, offerings, map pin)', () => {
      const p = fullProvider();
      // Optional / non-applicable fields intentionally omitted
      delete p.city;
      delete p.offerings;
      p.location = null;

      const result = evaluateProfileCompleteness(p)!;
      expect(result.percentage).toBe(100);
      expect(result.completedCount).toBe(9);
      expect(result.totalApplicable).toBe(9);
      expect(result.missing).toEqual([]);
      expect(result.suggestedImprovements).toEqual([]);
      expect(result.isComplete).toBe(true);
    });

    it('computes exact deterministic percentages for partially completed profiles', () => {
      const partial: Provider = {
        ...fullProvider(),
        logo: null,
        images: [],
        description: '   ',
        opening_times: [{ day: 'monday', opens_at: '', closes_at: '', closed: true }],
      };
      // 5 of 9 completed => Math.round(5/9 * 100) = 56%
      const result = evaluateProfileCompleteness(partial)!;
      expect(result.percentage).toBe(56);
      expect(result.completedCount).toBe(5);
      expect(result.totalApplicable).toBe(9);
      expect(result.isComplete).toBe(false);
      expect(result.missing.map((m) => m.id)).toEqual([
        'logo',
        'images',
        'description',
        'opening_times',
      ]);
    });

    it('accepts string or object logo IDs and string or object gallery file references', () => {
      const withStrings: Provider = {
        ...fullProvider(),
        logo: 'logo-file-uuid',
        images: [{ directus_files_id: 'gallery-file-uuid' }],
      };
      expect(evaluateProfileCompleteness(withStrings)!.isComplete).toBe(true);

      const withEmptyLogoObj: Provider = {
        ...fullProvider(),
        logo: { id: '  ' },
        images: [{ directus_files_id: '' }],
      };
      expect(evaluateProfileCompleteness(withEmptyLogoObj)!.missing.map((m) => m.id)).toEqual([
        'logo',
        'images',
      ]);
    });

    it('groups equivalent contact channels (phone, WhatsApp, email) so any one satisfies contact', () => {
      const phoneOnly = { ...fullProvider(), phone: '+18095551111', wa_number: '', email: '' };
      const waOnly = { ...fullProvider(), phone: '', wa_number: '+18095552222', email: '' };
      const emailOnly = { ...fullProvider(), phone: '', wa_number: '', email: 'hi@club.do' };
      const none = { ...fullProvider(), phone: ' ', wa_number: '', email: '  ' };

      expect(evaluateProfileCompleteness(phoneOnly)!.isComplete).toBe(true);
      expect(evaluateProfileCompleteness(waOnly)!.isComplete).toBe(true);
      expect(evaluateProfileCompleteness(emailOnly)!.isComplete).toBe(true);
      expect(evaluateProfileCompleteness(none)!.missing.map((m) => m.id)).toEqual(['contact']);
    });

    it('groups equivalent social/external links (Instagram, Facebook, website, Google Business)', () => {
      const base = {
        ...fullProvider(),
        instagram: '',
        facebook: '',
        website: '',
        google_business_link: '',
      };
      expect(evaluateProfileCompleteness({ ...base, instagram: '@vamo' })!.isComplete).toBe(true);
      expect(evaluateProfileCompleteness({ ...base, facebook: 'https://fb.com/vamo' })!.isComplete).toBe(true);
      expect(evaluateProfileCompleteness({ ...base, website: 'https://vamo.do' })!.isComplete).toBe(true);
      expect(evaluateProfileCompleteness({ ...base, google_business_link: 'https://g.page/vamo' })!.isComplete).toBe(true);
      expect(evaluateProfileCompleteness(base)!.missing.map((m) => m.id)).toEqual(['online_presence']);
    });

    it('requires at least one open day with both opens_at and closes_at for business hours', () => {
      const closedOnly: Provider = {
        ...fullProvider(),
        opening_times: [
          { day: 'monday', opens_at: '09:00', closes_at: '18:00', closed: true },
          { day: 'tuesday', opens_at: '09:00', closes_at: '', closed: false },
        ],
      };
      expect(evaluateProfileCompleteness(closedOnly)!.missing.map((m) => m.id)).toEqual([
        'opening_times',
      ]);
    });
  });

  describe('ProfileCompletenessService (reactive state & dashboard To-Do)', () => {
    let service: ProfileCompletenessService;
    let businessServiceSpy: { getProviderById: ReturnType<typeof vi.fn> };

    beforeEach(() => {
      businessServiceSpy = {
        getProviderById: vi.fn(),
      };

      TestBed.configureTestingModule({
        providers: [
          ProfileCompletenessService,
          { provide: BusinessService, useValue: businessServiceSpy },
        ],
      });

      service = TestBed.inject(ProfileCompletenessService);
    });

    it('does not treat unloaded or loading state as incomplete', async () => {
      expect(service.completeness()).toBeNull();
      expect(service.dashboardTodos()).toEqual([]);

      let resolveFetch!: (p: Provider) => void;
      businessServiceSpy.getProviderById.mockReturnValueOnce(
        new Promise<Provider>((res) => (resolveFetch = res))
      );

      const loadPromise = service.loadForProvider('prov-1');
      expect(service.loading()).toBe(true);
      expect(service.completeness()).toBeNull();
      expect(service.dashboardTodos()).toEqual([]);

      resolveFetch({ ...fullProvider(), logo: null });
      await loadPromise;

      expect(service.loading()).toBe(false);
      expect(service.completeness()?.percentage).toBe(89);
      expect(service.dashboardTodos().length).toBe(1);
    });

    it('does not generate a To-Do task when loading fails with an API error', async () => {
      businessServiceSpy.getProviderById.mockRejectedValueOnce(new Error('Network error'));

      await service.loadForProvider('prov-err');

      expect(service.loaded()).toBe(false);
      expect(service.error()).toBeTruthy();
      expect(service.completeness()).toBeNull();
      expect(service.dashboardTodos()).toEqual([]);
    });

    it('prevents duplicate To-Do tasks, removes at 100%, and restores if profile becomes incomplete again', () => {
      const incomplete = { ...fullProvider(), logo: null };
      service.syncSavedProvider(incomplete);
      service.syncSavedProvider(incomplete);

      expect(service.dashboardTodos().length).toBe(1);
      expect(service.dashboardTodos()[0].id).toBe('complete-business-profile');

      // Reach 100% -> To-Do automatically removed
      service.syncSavedProvider(fullProvider());
      expect(service.completeness()?.percentage).toBe(100);
      expect(service.dashboardTodos()).toEqual([]);

      // Become incomplete again (e.g. gallery image removed) -> To-Do automatically restored
      service.syncSavedProvider({ ...fullProvider(), images: [] });
      expect(service.completeness()?.percentage).toBe(89);
      expect(service.dashboardTodos().length).toBe(1);
      expect(service.dashboardTodos()[0].completeness.missing.map((m) => m.id)).toEqual(['images']);
    });

    it('resets stale state and recalculates when switching between businesses', async () => {
      const bizA = { ...fullProvider(), id: 'biz-a', logo: null, description: '' };
      const bizB = { ...fullProvider(), id: 'biz-b' };

      businessServiceSpy.getProviderById
        .mockResolvedValueOnce(bizA)
        .mockResolvedValueOnce(bizB);

      await service.loadForProvider('biz-a');
      expect(service.completeness()?.percentage).toBe(78);
      expect(service.dashboardTodos().length).toBe(1);

      await service.loadForProvider('biz-b');
      expect(service.activeProviderId()).toBe('biz-b');
      expect(service.completeness()?.percentage).toBe(100);
      expect(service.dashboardTodos()).toEqual([]);
    });
  });
});
