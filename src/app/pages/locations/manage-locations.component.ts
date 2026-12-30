import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { BusinessService } from '../../core/services/business.service';
import { LocationsService } from '../../core/services/locations.service';
import { StripeService, StripeSubscription } from '../../core/services/stripe.service';
import { PublishingAccessService, SharedQuotaUsageSummary } from '../../core/services/publishing-access.service';
import { BusinessLocation, locationLabel } from '../../core/models/business-location.model';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

@Component({
  selector: 'app-manage-locations',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslatePipe],
  template: `
    <div class="manage-loc-page" data-testid="manage-locations-page">
      <header class="manage-loc-header">
        <div class="manage-loc-titles">
          <h1 class="page-title">{{ 'PORTAL.LOCATIONS.MANAGE_TITLE' | translate }}</h1>
          <p class="page-subtitle">{{ 'PORTAL.LOCATIONS.MANAGE_SUBTITLE' | translate }}</p>
        </div>

        <div class="manage-loc-header-actions">
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            [disabled]="locationsService.loading()"
            (click)="refresh()"
          >
            ↻ {{ 'PORTAL.LISTINGS.REFRESH_BTN' | translate }}
          </button>
          <a
            *ngIf="locationsService.canAddLocation()"
            routerLink="/app/locations/add"
            class="btn btn-primary"
            data-testid="manage-locations-add-btn"
          >
            + {{ 'PORTAL.LOCATIONS.ADD' | translate }}
          </a>
        </div>
      </header>

      <!-- Shared Subscription & Cross-Location Quota Summary -->
      <section class="card manage-loc-quota-card" aria-label="Shared Subscription & Quota">
        <div class="manage-loc-quota-main">
          <div class="manage-loc-quota-copy">
            <span class="manage-loc-eyebrow">{{ 'PORTAL.LOCATIONS.SHARED_PLAN_HEADING' | translate }}</span>
            <strong *ngIf="subscription() as sub; else noSubTitle">
              {{ sub.plan.productName }}
            </strong>
            <ng-template #noSubTitle>
              <strong>{{ 'PORTAL.LOCATIONS.SHARED_PLAN_NONE' | translate }}</strong>
            </ng-template>
            <p class="manage-loc-quota-note">{{ 'PORTAL.LOCATIONS.SUBSCRIPTION_NOTE' | translate }}</p>
          </div>

          <div class="manage-loc-quota-stat" *ngIf="quotaSummary() as q">
            <span class="manage-loc-quota-num">{{ q.used }} / {{ q.totalLimit }}</span>
            <span class="manage-loc-quota-label">{{ 'PORTAL.LOCATIONS.SHARED_QUOTA_USED' | translate }}</span>
            <span *ngIf="q.extraPosts > 0" class="manage-loc-extra-pill">
              +{{ q.extraPosts }} {{ 'PORTAL.LOCATIONS.EXTRA_CREDITS' | translate }}
            </span>
          </div>

          <div class="manage-loc-quota-stat manage-loc-quota-stat--warn" *ngIf="quotaError()">
            <span>{{ 'PORTAL.LOCATIONS.QUOTA_UNAVAILABLE' | translate }}</span>
          </div>
        </div>

        <div class="manage-loc-quota-footer">
          <a routerLink="/app/billing" class="btn btn-ghost btn-sm">
            {{ 'PORTAL.SHELL.NAV_BILLING' | translate }} →
          </a>
        </div>
      </section>

      <!-- Switch Error Banner -->
      <div *ngIf="switchError()" class="alert alert-error" role="alert">
        <span>{{ switchError() }}</span>
      </div>

      <!-- Loading State -->
      <div *ngIf="locationsService.loading() && displayLocations().length === 0" class="card manage-loc-state" role="status">
        <div class="spinner spinner-primary"></div>
        <p>{{ 'PORTAL.OVERVIEW.LOADING_TITLE' | translate }}</p>
      </div>

      <!-- Locations List -->
      <section class="manage-loc-grid" *ngIf="displayLocations().length > 0" data-testid="manage-locations-list">
        <article
          *ngFor="let loc of displayLocations()"
          class="card manage-loc-card"
          [class.is-active]="isActive(loc)"
          [attr.data-location-id]="loc.id"
        >
          <div class="manage-loc-card-top">
            <div class="manage-loc-avatar" *ngIf="getLogoUrl(loc) as logoUrl; else initialsTpl">
              <img [src]="logoUrl" [alt]="loc.name" />
            </div>
            <ng-template #initialsTpl>
              <div class="manage-loc-avatar manage-loc-avatar--text">{{ getInitials(loc.name) }}</div>
            </ng-template>

            <div class="manage-loc-info">
              <div class="manage-loc-name-row">
                <h2 class="manage-loc-name">{{ formatLabel(loc) }}</h2>
                <span *ngIf="isActive(loc)" class="badge badge-published">
                  {{ 'PORTAL.LOCATIONS.ACTIVE_BADGE' | translate }}
                </span>
              </div>
              <div class="manage-loc-meta">
                <span *ngIf="loc.city">{{ loc.city }}</span>
                <span class="manage-loc-role-pill">
                  {{ (loc.role === 'manager' ? 'PORTAL.LOCATIONS.ROLE_MANAGER' : 'PORTAL.LOCATIONS.ROLE_OWNER') | translate }}
                </span>
              </div>
            </div>
          </div>

          <div class="manage-loc-card-actions">
            <button
              *ngIf="!isActive(loc)"
              type="button"
              class="btn btn-primary btn-sm"
              [disabled]="locationsService.switching()"
              (click)="switchTo(loc)"
            >
              {{ (switchingId() === loc.id ? 'PORTAL.LOCATIONS.SWITCHING' : 'PORTAL.LOCATIONS.SWITCH_BTN') | translate }}
            </button>

            <button
              type="button"
              class="btn btn-secondary btn-sm"
              [disabled]="locationsService.switching()"
              (click)="openLocationPage(loc, '/app/business')"
            >
              {{ 'PORTAL.SHELL.NAV_PROFILE' | translate }}
            </button>

            <button
              type="button"
              class="btn btn-ghost btn-sm"
              [disabled]="locationsService.switching()"
              (click)="openLocationPage(loc, '/app/listings/create')"
            >
              + {{ 'PORTAL.SHELL.NAV_CREATE_LISTING' | translate }}
            </button>
          </div>
        </article>
      </section>

      <!-- Manager Notice -->
      <div *ngIf="locationsService.isManagerOfActive()" class="alert alert-warning" role="status">
        <span>{{ 'PORTAL.LOCATIONS.MANAGER_NO_PUBLISH' | translate }}</span>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; width: 100%; }
    .manage-loc-page {
      max-width: 960px;
      display: flex;
      flex-direction: column;
      gap: 20px;
      padding-bottom: 48px;
    }
    .manage-loc-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .manage-loc-titles { display: flex; flex-direction: column; gap: 4px; max-width: 600px; }
    .manage-loc-header-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .manage-loc-quota-card {
      padding: 18px 20px;
      background: linear-gradient(135deg, rgba(128, 112, 192, 0.08), rgba(249, 60, 173, 0.04));
      border-color: rgba(128, 112, 192, 0.25);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .manage-loc-quota-main {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .manage-loc-quota-copy { display: flex; flex-direction: column; gap: 3px; flex: 1; min-width: 220px; }
    .manage-loc-eyebrow {
      font-size: 0.72rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--vamo-primary, #8070C0);
    }
    .manage-loc-quota-copy strong { font-size: 1.05rem; color: var(--vamo-text); }
    .manage-loc-quota-note { margin: 0; font-size: 0.82rem; color: var(--vamo-text-muted); line-height: 1.4; }
    .manage-loc-quota-stat {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 2px;
      padding: 10px 14px;
      border-radius: 12px;
      background: #ffffff;
      border: 1px solid var(--vamo-border);
    }
    .manage-loc-quota-stat--warn { align-items: flex-start; color: #b45309; background: #fffbeb; border-color: #fde68a; font-size: 0.82rem; font-weight: 600; }
    .manage-loc-quota-num { font-size: 1.35rem; font-weight: 800; color: var(--vamo-text); line-height: 1.1; }
    .manage-loc-quota-label { font-size: 0.74rem; color: var(--vamo-text-muted); font-weight: 600; }
    .manage-loc-extra-pill {
      margin-top: 2px;
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(16, 185, 129, 0.12);
      color: #047857;
      font-size: 0.7rem;
      font-weight: 700;
    }
    .manage-loc-quota-footer { display: flex; justify-content: flex-end; }
    .manage-loc-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      padding: 36px 20px;
      text-align: center;
    }
    .manage-loc-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
      gap: 16px;
    }
    .manage-loc-card {
      padding: 18px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 16px;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .manage-loc-card.is-active {
      border-color: var(--vamo-primary, #8070C0);
      box-shadow: 0 0 0 2px rgba(128, 112, 192, 0.14);
    }
    .manage-loc-card-top { display: flex; align-items: center; gap: 12px; }
    .manage-loc-avatar {
      width: 48px;
      height: 48px;
      border-radius: 12px;
      overflow: hidden;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--vamo-surface-subtle);
      border: 1px solid var(--vamo-border);
    }
    .manage-loc-avatar img { width: 100%; height: 100%; object-fit: cover; }
    .manage-loc-avatar--text {
      background: var(--vamo-gradient-brand);
      color: #ffffff;
      font-weight: 800;
      font-size: 1rem;
      border: none;
    }
    .manage-loc-info { display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1; }
    .manage-loc-name-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .manage-loc-name { margin: 0; font-size: 1rem; font-weight: 700; color: var(--vamo-text); word-break: break-word; }
    .manage-loc-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 0.8rem; color: var(--vamo-text-muted); }
    .manage-loc-role-pill {
      padding: 1px 8px;
      border-radius: 999px;
      background: var(--vamo-surface-subtle);
      border: 1px solid var(--vamo-border);
      font-size: 0.7rem;
      font-weight: 700;
      color: var(--vamo-text);
    }
    .manage-loc-card-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      padding-top: 12px;
      border-top: 1px solid var(--vamo-border);
    }
    @media (max-width: 640px) {
      .manage-loc-grid { grid-template-columns: 1fr; }
      .manage-loc-header-actions { width: 100%; }
      .manage-loc-header-actions .btn-primary { flex: 1; justify-content: center; }
      .manage-loc-quota-stat { width: 100%; align-items: flex-start; }
    }
  `],
})
export class ManageLocationsComponent implements OnInit, OnDestroy {
  readonly authService = inject(AuthService);
  readonly businessService = inject(BusinessService);
  readonly locationsService = inject(LocationsService);
  private readonly stripeService = inject(StripeService);
  private readonly publishingAccess = inject(PublishingAccessService);
  private readonly router = inject(Router);

  readonly subscription = signal<StripeSubscription | null>(null);
  readonly quotaSummary = signal<SharedQuotaUsageSummary | null>(null);
  readonly quotaError = signal<boolean>(false);
  readonly switchError = signal<string | null>(null);
  readonly switchingId = signal<string | null>(null);

  private locSub?: Subscription;

  readonly displayLocations = computed<BusinessLocation[]>(() => {
    const loaded = this.locationsService.locations();
    if (loaded.length > 0) return loaded;
    const active = this.authService.currentUser?.provider_link;
    if (!active?.id) return [];
    const logoId = typeof active.logo === 'object' ? (active.logo as any)?.id ?? null : active.logo ?? null;
    return [
      {
        id: active.id,
        name: active.name || '',
        logo: logoId,
        city: active.city ?? null,
        status: active.status ?? null,
        role: 'owner',
      },
    ];
  });

  async ngOnInit(): Promise<void> {
    this.locSub = this.locationsService.locationChanged$.subscribe(() => {
      void this.loadSharedQuota();
    });
    await this.refresh();
  }

  ngOnDestroy(): void {
    this.locSub?.unsubscribe();
  }

  async refresh(): Promise<void> {
    this.switchError.set(null);
    await this.locationsService.load();
    await this.loadSharedQuota();
  }

  private async loadSharedQuota(): Promise<void> {
    const user = this.authService.currentUser;
    const activeId = user?.provider_link?.id ?? this.locationsService.activeProviderId();
    if (!user?.email || !activeId) return;

    this.quotaError.set(false);
    try {
      const sub = await this.stripeService.getSubscription(user.email);
      this.subscription.set(sub);
      if (sub && ['active', 'trialing'].includes(String(sub.status || '').toLowerCase())) {
        const summary = await this.publishingAccess.resolveSharedQuotaUsage(sub, activeId);
        this.quotaSummary.set(summary);
      } else {
        this.quotaSummary.set(null);
      }
    } catch {
      this.quotaError.set(true);
      this.quotaSummary.set(null);
    }
  }

  isActive(loc: BusinessLocation): boolean {
    const activeId = this.authService.currentUser?.provider_link?.id ?? this.locationsService.activeProviderId();
    return Boolean(activeId && loc.id === activeId);
  }

  formatLabel(loc: BusinessLocation): string {
    return locationLabel(loc);
  }

  getLogoUrl(loc: BusinessLocation): string | null {
    if (!loc.logo) return null;
    return this.businessService.getAssetUrl(loc.logo, 'width=96&height=96&fit=cover');
  }

  getInitials(name: string): string {
    return (name || 'VB').trim().slice(0, 2).toUpperCase();
  }

  async switchTo(loc: BusinessLocation): Promise<void> {
    if (this.isActive(loc) || this.locationsService.switching()) return;
    this.switchError.set(null);
    this.switchingId.set(loc.id);
    try {
      await this.locationsService.requestSwitch(loc);
    } catch {
      this.switchError.set(this.locationsService.lastError() || 'Unable to switch location right now.');
    } finally {
      this.switchingId.set(null);
    }
  }

  async openLocationPage(loc: BusinessLocation, route: string): Promise<void> {
    if (!this.isActive(loc)) {
      await this.switchTo(loc);
      if (!this.isActive(loc)) return;
    }
    await this.router.navigate([route]);
  }
}
