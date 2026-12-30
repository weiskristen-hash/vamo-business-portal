import { Injectable, inject } from '@angular/core';
import { StripeService, StripeSubscription } from './stripe.service';
import { BusinessService } from './business.service';
import { LocationsService } from './locations.service';

export type PublishingDenialReason = 'subscription' | 'quota' | 'manager_restricted';

export type PublishingAccess =
  | { allowed: false; reason: PublishingDenialReason; used?: number; limit?: number; baseLimit?: number; extraPosts?: number }
  | { allowed: true; usesAddonSlot: boolean; used?: number; limit?: number; baseLimit?: number; extraPosts?: number; providerIds?: string[] };

export interface SharedQuotaUsageSummary {
  baseLimit: number;
  extraPosts: number;
  totalLimit: number;
  used: number;
  providerIds: string[];
  periodStart: string;
}

/** Cross-tab + same-tab serialization lock so concurrent publish attempts cannot race past the shared quota. */
let inTabPublishQueue: Promise<unknown> = Promise.resolve();

export async function runWithPublishQuotaLock<T>(fn: () => Promise<T>): Promise<T> {
  const execute = async (): Promise<T> => {
    if (typeof navigator !== 'undefined' && (navigator as any).locks?.request) {
      return (navigator as any).locks.request('vamo_publish_quota_lock', fn);
    }
    return fn();
  };

  const run = inTabPublishQueue.then(execute, execute);
  inTabPublishQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

@Injectable({ providedIn: 'root' })
export class PublishingAccessService {
  private stripe = inject(StripeService);
  private business = inject(BusinessService);
  private locations = inject(LocationsService, { optional: true });

  /**
   * Resolves the canonical shared quota usage across all authorized owned locations for a subscription.
   * Used identically by Billing, manual publishing, saved drafts, and Quick Post.
   * Fails safely (throws) if plan limits, extra posts, or cross-location published counts cannot be verified.
   */
  async resolveSharedQuotaUsage(
    sub: StripeSubscription,
    activeProviderId: string,
  ): Promise<SharedQuotaUsageSummary> {
    if (!activeProviderId) {
      throw new Error('Publishing account information is missing.');
    }

    const limits = await this.stripe.getPlanLimits();
    const name = (sub.plan?.productName ?? '').toLowerCase();
    const limit = limits.find((p) => p.productName && name.includes(p.productName.toLowerCase()))?.max_posts;
    if (
      typeof limit !== 'number' ||
      !Number.isInteger(limit) ||
      limit < 0 ||
      !Number.isFinite(sub.currentPeriodEnd) ||
      sub.currentPeriodEnd <= 0
    ) {
      throw new Error('Publishing quota could not be verified.');
    }

    // Match the existing VAMO create-event billing window and add-on rule.
    const periodStart = new Date((sub.currentPeriodEnd - 32 * 24 * 3600) * 1000).toISOString();

    let extraPosts: number;
    let scopeProviderIds: string[] = [];
    if (typeof (this.stripe as any).getQuotaScope === 'function') {
      const scope = await this.stripe.getQuotaScope();
      extraPosts = scope.extraPosts;
      scopeProviderIds = scope.providerIds;
    } else {
      extraPosts = await this.stripe.getExtraPosts();
    }

    if (!Number.isInteger(extraPosts) || extraPosts < 0) {
      throw new Error('Additional post quota could not be verified.');
    }

    // Include activeProviderId and all owned provider_ids from "Provider - Get Quota"
    const mergedIds = Array.from(
      new Set([
        ...scopeProviderIds.filter((id) => typeof id === 'string' && id.trim().length > 0),
        activeProviderId,
      ]),
    );

    const queryTarget: string | string[] = mergedIds.length > 1 ? mergedIds : activeProviderId;
    const used = await this.business.getPublishedPostCount(queryTarget, periodStart);
    if (!Number.isInteger(used) || used < 0) {
      throw new Error('Post usage could not be verified.');
    }

    return {
      baseLimit: limit,
      extraPosts,
      totalLimit: limit + extraPosts,
      used,
      providerIds: mergedIds,
      periodStart,
    };
  }

  async check(email: string, providerId: string): Promise<PublishingAccess> {
    if (!email || !providerId) throw new Error('Publishing account information is missing.');

    // Ensure multi-location role state is hydrated before allowing publish so managers cannot race past restrictions
    if (this.locations && typeof this.locations.ensureLoaded === 'function' && !this.locations.loaded()) {
      await this.locations.ensureLoaded().catch(() => []);
    }

    // Match existing multi-location restriction: managers cannot publish posts
    if (this.locations?.isManagerOfActive()) {
      return { allowed: false, reason: 'manager_restricted' };
    }

    const sub = await this.stripe.getSubscription(email);
    if (!sub || !['active', 'trialing'].includes(sub.status)) {
      return { allowed: false, reason: 'subscription' };
    }

    const usage = await this.resolveSharedQuotaUsage(sub, providerId);
    if (usage.used >= usage.totalLimit) {
      return { allowed: false, reason: 'quota' };
    }

    return {
      allowed: true,
      usesAddonSlot: usage.used >= usage.baseLimit,
    };
  }

  /** Serializes a publish operation with a cross-tab lock to prevent concurrent quota bypass. */
  runSerializedPublish<T>(fn: () => Promise<T>): Promise<T> {
    return runWithPublishQuotaLock(fn);
  }
}
