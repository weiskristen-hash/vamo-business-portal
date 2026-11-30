import { Injectable, computed, inject, signal } from '@angular/core';
import { OpeningHour, Provider } from '../models/provider.model';
import { BusinessService } from './business.service';

export type ProfileCriterionId =
  | 'name'
  | 'business_type'
  | 'description'
  | 'logo'
  | 'images'
  | 'location'
  | 'contact'
  | 'opening_times'
  | 'online_presence';

export type ProfileCriterionCategory = 'essential' | 'enhancement';

export type ProfileSectionId =
  | 'section-identity'
  | 'section-media'
  | 'section-location'
  | 'section-contact'
  | 'section-social'
  | 'section-hours';

export interface ProfileCompletenessCriterion {
  id: ProfileCriterionId;
  category: ProfileCriterionCategory;
  /** Translation key for the short field/criterion label. */
  labelKey: string;
  /** Translation key for the actionable suggested improvement copy. */
  actionKey: string;
  /** Target route in the Business Portal. */
  route: string;
  /** Target section DOM id on the Business Profile page. */
  sectionId: ProfileSectionId;
  /** Specific field/control DOM id to focus or scroll into view. */
  focusElementId: string;
}

export interface ProfileCompletenessResult {
  percentage: number;
  completedCount: number;
  totalApplicable: number;
  completed: ProfileCompletenessCriterion[];
  missing: ProfileCompletenessCriterion[];
  suggestedImprovements: ProfileCompletenessCriterion[];
  isComplete: boolean;
}

export interface DashboardTodoTask {
  id: 'complete-business-profile';
  titleKey: string;
  descriptionKey: string;
  route: string;
  completeness: ProfileCompletenessResult;
}

interface CriterionCheck extends ProfileCompletenessCriterion {
  isApplicable?: (provider: Provider) => boolean;
  isSatisfied: (provider: Provider) => boolean;
}

const isFilledString = (value: string | null | undefined): boolean =>
  typeof value === 'string' && value.trim().length > 0;

const hasLogo = (provider: Provider): boolean => {
  const logo = provider.logo;
  if (!logo) return false;
  if (typeof logo === 'string') return logo.trim().length > 0;
  return typeof logo === 'object' && isFilledString(logo.id);
};

const hasGalleryImages = (provider: Provider): boolean => {
  if (!Array.isArray(provider.images) || provider.images.length === 0) {
    return false;
  }
  return provider.images.some((img: any) => {
    if (!img) return false;
    if (typeof img === 'string') return img.trim().length > 0;
    const fileRef = img.directus_files_id;
    if (typeof fileRef === 'string') return fileRef.trim().length > 0;
    if (fileRef && typeof fileRef === 'object') return isFilledString(fileRef.id);
    return isFilledString(img.id);
  });
};

const hasOpeningHours = (provider: Provider): boolean => {
  const hours: OpeningHour[] | undefined = provider.opening_times;
  if (!Array.isArray(hours) || hours.length === 0) return false;
  return hours.some(
    (entry) =>
      !!entry &&
      !entry.closed &&
      isFilledString(entry.opens_at) &&
      isFilledString(entry.closes_at)
  );
};

const hasContactInfo = (provider: Provider): boolean =>
  isFilledString(provider.phone) ||
  isFilledString(provider.wa_number) ||
  isFilledString(provider.email);

const hasOnlinePresence = (provider: Provider): boolean =>
  isFilledString(provider.instagram) ||
  isFilledString(provider.facebook) ||
  isFilledString(provider.website) ||
  isFilledString(provider.google_business_link);

/**
 * Deterministic profile completeness criteria aligned with the VAMO mobile app
 * (Isla-Labs-DR/vamo-app `provider-completeness.ts`) and editable Directus `providers` fields.
 *
 * Equivalent contact channels (phone / WhatsApp / email) and equivalent external/social links
 * (Instagram / Facebook / Website / Google Business) are grouped so businesses are not penalized
 * for channels they do not maintain.
 */
export const PROFILE_COMPLETENESS_CRITERIA: readonly CriterionCheck[] = [
  {
    id: 'logo',
    category: 'essential',
    labelKey: 'PORTAL.COMPLETENESS.ITEMS.LOGO',
    actionKey: 'PORTAL.COMPLETENESS.SUGGESTIONS.LOGO',
    route: '/app/business',
    sectionId: 'section-media',
    focusElementId: 'field-logo',
    isSatisfied: hasLogo,
  },
  {
    id: 'images',
    category: 'essential',
    labelKey: 'PORTAL.COMPLETENESS.ITEMS.IMAGES',
    actionKey: 'PORTAL.COMPLETENESS.SUGGESTIONS.IMAGES',
    route: '/app/business',
    sectionId: 'section-media',
    focusElementId: 'field-gallery',
    isSatisfied: hasGalleryImages,
  },
  {
    id: 'name',
    category: 'essential',
    labelKey: 'PORTAL.COMPLETENESS.ITEMS.NAME',
    actionKey: 'PORTAL.COMPLETENESS.SUGGESTIONS.NAME',
    route: '/app/business',
    sectionId: 'section-identity',
    focusElementId: 'field-name',
    isSatisfied: (p) => isFilledString(p.name),
  },
  {
    id: 'business_type',
    category: 'essential',
    labelKey: 'PORTAL.COMPLETENESS.ITEMS.BUSINESS_TYPE',
    actionKey: 'PORTAL.COMPLETENESS.SUGGESTIONS.BUSINESS_TYPE',
    route: '/app/business',
    sectionId: 'section-identity',
    focusElementId: 'field-type',
    isSatisfied: (p) => isFilledString(p.business_type),
  },
  {
    id: 'description',
    category: 'essential',
    labelKey: 'PORTAL.COMPLETENESS.ITEMS.DESCRIPTION',
    actionKey: 'PORTAL.COMPLETENESS.SUGGESTIONS.DESCRIPTION',
    route: '/app/business',
    sectionId: 'section-identity',
    focusElementId: 'field-desc',
    isSatisfied: (p) => isFilledString(p.description),
  },
  {
    id: 'location',
    category: 'essential',
    labelKey: 'PORTAL.COMPLETENESS.ITEMS.LOCATION',
    actionKey: 'PORTAL.COMPLETENESS.SUGGESTIONS.LOCATION',
    route: '/app/business',
    sectionId: 'section-location',
    focusElementId: 'field-address',
    isSatisfied: (p) => isFilledString(p.address),
  },
  {
    id: 'contact',
    category: 'essential',
    labelKey: 'PORTAL.COMPLETENESS.ITEMS.CONTACT',
    actionKey: 'PORTAL.COMPLETENESS.SUGGESTIONS.CONTACT',
    route: '/app/business',
    sectionId: 'section-contact',
    focusElementId: 'field-phone',
    isSatisfied: hasContactInfo,
  },
  {
    id: 'opening_times',
    category: 'enhancement',
    labelKey: 'PORTAL.COMPLETENESS.ITEMS.OPENING_TIMES',
    actionKey: 'PORTAL.COMPLETENESS.SUGGESTIONS.OPENING_TIMES',
    route: '/app/business',
    sectionId: 'section-hours',
    focusElementId: 'section-hours',
    isSatisfied: hasOpeningHours,
  },
  {
    id: 'online_presence',
    category: 'enhancement',
    labelKey: 'PORTAL.COMPLETENESS.ITEMS.ONLINE_PRESENCE',
    actionKey: 'PORTAL.COMPLETENESS.SUGGESTIONS.ONLINE_PRESENCE',
    route: '/app/business',
    sectionId: 'section-social',
    focusElementId: 'field-ig',
    isSatisfied: hasOnlinePresence,
  },
];

function stripCheckFn(check: CriterionCheck): ProfileCompletenessCriterion {
  return {
    id: check.id,
    category: check.category,
    labelKey: check.labelKey,
    actionKey: check.actionKey,
    route: check.route,
    sectionId: check.sectionId,
    focusElementId: check.focusElementId,
  };
}

/**
 * Pure deterministic calculation of a business provider's profile completeness.
 * Returns null when provider data is not yet available so unloaded records are never
 * falsely treated as 0% incomplete.
 */
export function evaluateProfileCompleteness(
  provider: Provider | null | undefined
): ProfileCompletenessResult | null {
  if (!provider) return null;

  const applicable = PROFILE_COMPLETENESS_CRITERIA.filter(
    (c) => !c.isApplicable || c.isApplicable(provider)
  );
  const completed: ProfileCompletenessCriterion[] = [];
  const missing: ProfileCompletenessCriterion[] = [];

  for (const criterion of applicable) {
    if (criterion.isSatisfied(provider)) {
      completed.push(stripCheckFn(criterion));
    } else {
      missing.push(stripCheckFn(criterion));
    }
  }

  const totalApplicable = applicable.length;
  const completedCount = completed.length;
  const percentage =
    totalApplicable === 0 ? 100 : Math.round((completedCount / totalApplicable) * 100);
  const isComplete = totalApplicable > 0 && missing.length === 0;

  return {
    percentage,
    completedCount,
    totalApplicable,
    completed,
    missing,
    suggestedImprovements: missing,
    isComplete,
  };
}

/**
 * Reactive store for the selected business's saved profile completeness.
 * Synchronizes automatically on dashboard load, business profile save, logo/gallery upload or removal,
 * and business switching without introducing polling or redundant Directus requests.
 */
@Injectable({
  providedIn: 'root',
})
export class ProfileCompletenessService {
  private businessService = inject(BusinessService);

  private readonly _provider = signal<Provider | null>(null);
  private readonly _activeProviderId = signal<string | null>(null);
  private readonly _loading = signal<boolean>(false);
  private readonly _loaded = signal<boolean>(false);
  private readonly _error = signal<string | null>(null);

  private inFlightPromise: Promise<Provider | null> | null = null;
  private inFlightProviderId: string | null = null;

  readonly provider = this._provider.asReadonly();
  readonly activeProviderId = this._activeProviderId.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly loaded = this._loaded.asReadonly();
  readonly error = this._error.asReadonly();

  /**
   * Current completeness evaluation derived strictly from saved provider data.
   * Returns null while loading, on load error, or when no provider is loaded.
   */
  readonly completeness = computed<ProfileCompletenessResult | null>(() => {
    if (!this._loaded() || this._error()) return null;
    return evaluateProfileCompleteness(this._provider());
  });

  /**
   * Automatically generated dashboard To-Do tasks derived from actual saved profile data.
   * Contains at most one profile completeness task (never duplicates) and empties automatically at 100%.
   */
  readonly dashboardTodos = computed<DashboardTodoTask[]>(() => {
    const result = this.completeness();
    if (!result || result.isComplete) return [];
    return [
      {
        id: 'complete-business-profile',
        titleKey: 'PORTAL.COMPLETENESS.TODO_TITLE',
        descriptionKey: 'PORTAL.COMPLETENESS.TODO_DESC',
        route: '/app/business',
        completeness: result,
      },
    ];
  });

  /**
   * Loads the full provider record for completeness evaluation.
   * Reuses cached saved provider state if already loaded for the same providerId unless force=true.
   */
  async loadForProvider(providerId: string | null | undefined, force = false): Promise<Provider | null> {
    if (!providerId) {
      this.reset();
      return null;
    }

    // Switching businesses: clear stale provider state immediately so we never show another business's score
    if (this._activeProviderId() !== providerId) {
      this._activeProviderId.set(providerId);
      this._provider.set(null);
      this._loaded.set(false);
      this._error.set(null);
      this.inFlightPromise = null;
      this.inFlightProviderId = null;
    }

    if (!force && this._loaded() && this._provider()?.id === providerId) {
      return this._provider();
    }

    if (this.inFlightPromise && this.inFlightProviderId === providerId) {
      return this.inFlightPromise;
    }

    if (typeof this.businessService.getProviderById !== 'function') {
      return null;
    }

    this._loading.set(true);
    this._error.set(null);
    this.inFlightProviderId = providerId;

    const req = this.businessService
      .getProviderById(providerId)
      .then((fullProvider) => {
        // Ignore stale response if business switched while request was in-flight
        if (this._activeProviderId() !== providerId) {
          return null;
        }
        this._provider.set(fullProvider);
        this._loaded.set(true);
        this._error.set(null);
        return fullProvider;
      })
      .catch((err: any) => {
        if (this._activeProviderId() === providerId) {
          this._loaded.set(false);
          this._error.set(err?.message || 'Failed to load business profile');
        }
        return null;
      })
      .finally(() => {
        if (this.inFlightProviderId === providerId) {
          this.inFlightPromise = null;
          this.inFlightProviderId = null;
          this._loading.set(false);
        }
      });

    this.inFlightPromise = req;
    return req;
  }

  /**
   * Synchronizes saved provider data immediately after a successful profile load, save,
   * logo upload, gallery upload, or gallery image removal.
   * Must NEVER be called with unsaved draft edits or after a failed mutation.
   */
  syncSavedProvider(provider: Provider | null | undefined): void {
    if (!provider?.id) return;
    this._activeProviderId.set(provider.id);
    this._provider.set(provider);
    this._loaded.set(true);
    this._loading.set(false);
    this._error.set(null);
  }

  reset(): void {
    this._activeProviderId.set(null);
    this._provider.set(null);
    this._loaded.set(false);
    this._loading.set(false);
    this._error.set(null);
    this.inFlightPromise = null;
    this.inFlightProviderId = null;
  }
}
