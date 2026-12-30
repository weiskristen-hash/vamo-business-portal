import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { BusinessService } from '../../core/services/business.service';
import { CustomerErrorService } from '../../core/services/customer-error.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import {
  StripeService,
  StripeAddonPlan,
  AddonType,
  BoostAvailability,
  SavedPaymentMethod,
  PromoResult,
} from '../../core/services/stripe.service';
import { VamoEvent, Area } from '../../core/models/event.model';
import type { Stripe, StripeElements } from '@stripe/stripe-js';

interface MessageDescriptor {
  key?: string;
  params?: Record<string, any>;
  raw?: string;
}

interface PartialSuccessState {
  completedTypes: AddonType[];
  failedTypes: AddonType[];
}

@Component({
  selector: 'app-promotions',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslatePipe, DatePipe],
  template: `
<div class="promotions-page">
  <!-- Header -->
  <header class="page-header">
    <div class="header-back-wrap" style="margin-bottom: 12px;">
      <a routerLink="/app/listings" class="back-link" style="display: inline-flex; align-items: center; gap: 6px; text-decoration: none; color: var(--vamo-primary); font-size: 0.875rem; font-weight: 500;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="19" y1="12" x2="5" y2="12"></line>
          <polyline points="12 19 5 12 12 5"></polyline>
        </svg>
        <span>{{ 'PORTAL.PROMOTIONS.VIEW_LISTINGS_BTN' | translate }}</span>
      </a>
    </div>
    <div class="header-titles">
      <h1 class="page-title">{{ 'PORTAL.PROMOTIONS.TITLE' | translate }}</h1>
      <p class="page-subtitle">{{ 'PORTAL.PROMOTIONS.SUBTITLE' | translate }}</p>
    </div>
  </header>

  <!-- Global Feedback Banners -->
  <div *ngIf="activationPendingMessage()" class="alert alert-warning" role="alert">
    <span class="alert-icon">⚠️</span>
    <div class="alert-content">
      <strong>{{ 'PORTAL.PROMOTIONS.ACTIVATION_PENDING_TITLE' | translate }}</strong>
      <p>{{ activationPendingMessage() }}</p>
    </div>
    <button type="button" class="alert-close" (click)="clearActivationPending()" [attr.aria-label]="'PORTAL.PROMOTIONS.DISMISS' | translate">✕</button>
  </div>

  <div *ngIf="errorMessage()" class="alert alert-danger" role="alert">
    <span class="alert-icon">⚠️</span>
    <span class="alert-text">{{ errorMessage() }}</span>
    <button type="button" class="alert-close" (click)="errorDescriptor.set(null)" [attr.aria-label]="'PORTAL.PROMOTIONS.DISMISS' | translate">✕</button>
  </div>

  <div *ngIf="partialSuccessMessage()" class="alert alert-warning" role="alert">
    <span class="alert-icon">⚠️</span>
    <div class="alert-content">
      <strong>{{ 'PORTAL.PROMOTIONS.PARTIAL_SUCCESS_TITLE' | translate }}</strong>
      <p>{{ partialSuccessMessage() }}</p>
    </div>
    <button type="button" class="alert-close" (click)="partialSuccessState.set(null)" [attr.aria-label]="'PORTAL.PROMOTIONS.DISMISS' | translate">✕</button>
  </div>

  <div *ngIf="successMessage()" class="alert alert-success" role="alert">
    <span class="alert-icon">✓</span>
    <div class="alert-content">
      <strong>{{ 'PORTAL.PROMOTIONS.SUCCESS_TITLE' | translate }}</strong>
      <p>{{ successMessage() }}</p>
      <div class="alert-actions" style="margin-top: 8px;">
        <a routerLink="/app/listings" class="btn btn-sm btn-primary return-to-listings-btn" style="text-decoration: none; display: inline-flex; align-items: center; gap: 6px;">
          <span>{{ 'PORTAL.PROMOTIONS.VIEW_LISTINGS_BTN' | translate }}</span>
        </a>
      </div>
    </div>
    <button type="button" class="alert-close" (click)="successDescriptor.set(null)" [attr.aria-label]="'PORTAL.PROMOTIONS.DISMISS' | translate">✕</button>
  </div>

  <!-- Loading State -->
  <div *ngIf="isLoading()" class="loading-container">
    <div class="spinner"></div>
    <p>{{ 'PORTAL.PROMOTIONS.LOADING' | translate }}</p>
  </div>

  <div *ngIf="!isLoading()" class="promotions-content">

    <!-- ── PROMOTIONS OVERVIEW (INFORMATIONAL) ────────────────────────── -->
    <section class="card promotions-overview-card" aria-labelledby="promotions-overview-title">
      <div class="card-header">
        <div>
          <h2 id="promotions-overview-title" class="card-title">{{ 'PORTAL.PROMOTIONS.OVERVIEW_TITLE' | translate }}</h2>
          <p class="card-subtitle">{{ 'PORTAL.PROMOTIONS.OVERVIEW_SUBTITLE' | translate }}</p>
        </div>
      </div>
      <div class="card-body">
        <div class="overview-grid">
          <!-- Main Banner Overview -->
          <div class="overview-item">
            <div class="overview-icon overview-icon--banner">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="m3 11 18-5v12L3 14v-3z"></path>
                <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"></path>
              </svg>
            </div>
            <div class="overview-details">
              <div class="overview-header-row">
                <h3 class="overview-title">{{ 'PORTAL.PROMOTIONS.MAIN_BANNER_TITLE' | translate }} · {{ mainBannerDisplayPrice() }}</h3>
              </div>
              <p class="overview-desc">{{ 'PORTAL.PROMOTIONS.MAIN_BANNER_DESC' | translate }}</p>
            </div>
          </div>

          <!-- What's Hot Overview -->
          <div class="overview-item">
            <div class="overview-icon overview-icon--hot">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"></path>
              </svg>
            </div>
            <div class="overview-details">
              <div class="overview-header-row">
                <h3 class="overview-title">{{ 'PORTAL.PROMOTIONS.WHATS_HOT_TITLE' | translate }} · {{ whatsHotDisplayPrice() }}</h3>
              </div>
              <p class="overview-desc">{{ 'PORTAL.PROMOTIONS.WHATS_HOT_DESC' | translate }}</p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ── ACTIVE PROMOTIONS SECTION ───────────────────────────────── -->
    <section *ngIf="activeEvents().length > 0" class="card active-placements-card">
      <div class="card-header">
        <div>
          <h2 class="card-title">{{ 'PORTAL.PROMOTIONS.ACTIVE_PLACEMENTS_TITLE' | translate }}</h2>
          <p class="card-subtitle">{{ 'PORTAL.PROMOTIONS.ACTIVE_PLACEMENTS_SUBTITLE' | translate }}</p>
        </div>
      </div>
      <div class="card-body">
        <div class="active-events-grid">
          <div *ngFor="let ev of activeEvents()" class="active-event-card">
            <div class="active-event-media">
              <img
                *ngIf="hasEventImage(ev)"
                [src]="getEventImageUrl(ev)"
                [alt]="getEventImageAlt(ev)"
                class="active-event-img"
                (error)="onImageError(ev.id)"
                loading="lazy"
              />
              <div *ngIf="!hasEventImage(ev)" class="active-event-img-fallback" aria-hidden="true">
                <span class="fallback-icon">📅</span>
              </div>
            </div>
            <div class="active-event-content">
              <div class="active-event-info">
                <h3 class="active-event-title">{{ ev.name }}</h3>
                <div class="active-event-meta-row">
                  <span class="active-event-meta" *ngIf="ev.startDate">
                    {{ ev.startDate | date:'mediumDate' }}
                  </span>
                  <span class="active-event-meta-dot" *ngIf="ev.startDate && getEventAreaName(ev)">•</span>
                  <span class="active-event-area" *ngIf="getEventAreaName(ev)">
                    {{ getEventAreaName(ev) }}
                  </span>
                </div>
              </div>
              <div class="active-event-badges">
                <span *ngIf="ev.is_main_banner" class="badge badge-banner">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 11 18-5v12L3 14v-3z"></path><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"></path></svg>
                  {{ 'PORTAL.PROMOTIONS.BANNER_BADGE' | translate }} — {{ 'PORTAL.PROMOTIONS.STATUS_ACTIVE' | translate }}
                </span>
                <span *ngIf="ev.is_whats_hot" class="badge badge-hot">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"></path></svg>
                  {{ 'PORTAL.PROMOTIONS.HOT_BADGE' | translate }} — {{ 'PORTAL.PROMOTIONS.STATUS_ACTIVE' | translate }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ── PURCHASE PROMOTIONS SECTION ──────────────────────────────── -->
    <section class="card purchase-card">
      <div class="card-header">
        <div>
          <h2 class="card-title">{{ 'PORTAL.PROMOTIONS.AVAILABLE_OPTIONS_TITLE' | translate }}</h2>
          <p class="card-subtitle">{{ 'PORTAL.PROMOTIONS.SUBTITLE' | translate }}</p>
        </div>
      </div>

      <div class="card-body">
        <!-- Zero Published Events Empty State -->
        <div *ngIf="publishedEvents().length === 0" class="no-events-box">
          <span class="no-events-icon">📋</span>
          <h3>{{ 'PORTAL.PROMOTIONS.NO_PUBLISHED_EVENTS' | translate }}</h3>
          <a routerLink="/app/listings/create" class="btn btn-primary btn-sm">
            {{ 'PORTAL.PROMOTIONS.CREATE_LISTING_BTN' | translate }}
          </a>
        </div>

        <div *ngIf="publishedEvents().length > 0" class="purchase-workflow">

          <!-- STEP 1: Select Event -->
          <div class="form-step">
            <label class="step-label" for="event-select">
              <span class="step-number">1</span>
              <div>
                <strong>{{ 'PORTAL.PROMOTIONS.STEP_EVENT_TITLE' | translate }}</strong>
                <p class="step-desc">{{ 'PORTAL.PROMOTIONS.STEP_EVENT_SUBTITLE' | translate }}</p>
              </div>
            </label>

            <select
              id="event-select"
              class="form-control select-event-input"
              [ngModel]="selectedEventId()"
              (ngModelChange)="onEventSelected($event)"
              [disabled]="isProcessingPayment() || paymentActive()"
            >
              <option [ngValue]="null" disabled>{{ 'PORTAL.PROMOTIONS.EVENT_SELECT_PLACEHOLDER' | translate }}</option>
              <option *ngFor="let ev of publishedEvents()" [value]="ev.id">
                {{ ev.name }} {{ (ev.is_main_banner || ev.is_whats_hot) ? ('(' + ('PORTAL.PROMOTIONS.STATUS_ACTIVE' | translate) + ')') : '' }}
              </option>
            </select>
          </div>

          <!-- Area Missing Warning -->
          <div *ngIf="selectedEventId() && hasNoAreaError()" class="alert alert-warning" role="alert">
            <span class="alert-icon">⚠️</span>
            <div class="alert-content">
              <p>{{ 'PORTAL.PROMOTIONS.ERROR_NO_AREA' | translate }}</p>
              <a [routerLink]="['/app/listings/edit', selectedEventId()]" class="btn btn-secondary btn-sm edit-listing-btn">
                {{ 'PORTAL.PROMOTIONS.EDIT_LISTING_BTN' | translate }}
              </a>
            </div>
          </div>

          <!-- STEP 2: Choose Placements -->
          <div class="form-step" *ngIf="selectedEventId()">
            <div class="step-label">
              <span class="step-number">2</span>
              <div>
                <strong>{{ 'PORTAL.PROMOTIONS.STEP_PLACEMENT_TITLE' | translate }}</strong>
                <p class="step-desc">{{ 'PORTAL.PROMOTIONS.STEP_PLACEMENT_SUBTITLE' | translate }}</p>
              </div>
            </div>

            <!-- Availability Loading Indicator -->
            <div *ngIf="availabilityLoading()" class="availability-loading">
              <span class="spinner-sm"></span>
              <span>{{ 'PORTAL.PROMOTIONS.LOADING_AVAILABILITY' | translate }}</span>
            </div>

            <div class="placements-grid">

              <!-- Main Banner Card -->
              <div
                class="placement-option"
                [class.placement-option--selected]="selectedPlacements().has('main_banner')"
                [class.placement-option--disabled]="isMainBannerDisabled()"
                (click)="togglePlacement('main_banner')"
                role="checkbox"
                [attr.aria-checked]="selectedPlacements().has('main_banner')"
                tabindex="0"
              >
                <div class="placement-icon placement-icon--banner">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 11 18-5v12L3 14v-3z"></path><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"></path></svg>
                </div>
                <div class="placement-details">
                  <div class="placement-header-row">
                    <h3 class="placement-title">{{ 'PORTAL.PROMOTIONS.MAIN_BANNER_TITLE' | translate }}</h3>
                    <span class="placement-price" *ngIf="mainBannerPrice() as mb">
                      {{ formatPrice(mb.amount, mb.currency) }} / 7 {{ 'PORTAL.PROMOTIONS.INTERVAL_DAYS' | translate }}
                    </span>
                  </div>
                  <p class="placement-desc">{{ 'PORTAL.PROMOTIONS.MAIN_BANNER_DESC' | translate }}</p>
                  
                  <div class="placement-footer-row">
                    <span *ngIf="selectedEventHasFeaturedPackage()" class="status-chip chip-active" data-testid="main-banner-featured-package-chip">
                      ✓ {{ 'PORTAL.PROMOTIONS.INCLUDED_IN_FEATURED_PACKAGE' | translate }}
                    </span>
                    <span *ngIf="!selectedEventHasFeaturedPackage() && selectedEventHasMainBanner()" class="status-chip chip-active">
                      ✓ {{ 'PORTAL.PROMOTIONS.ALREADY_ACTIVE_ON_EVENT' | translate }}
                    </span>
                    <span *ngIf="!selectedEventHasFeaturedPackage() && !selectedEventHasMainBanner() && (isPaymentConfirmed('main_banner') || isActivationPending('main_banner'))" class="status-chip chip-warning">
                      ⏳ {{ 'PORTAL.PROMOTIONS.STATUS_ACTIVATION_PENDING' | translate }}
                    </span>
                    <span *ngIf="!selectedEventHasFeaturedPackage() && !selectedEventHasMainBanner() && !isPaymentConfirmed('main_banner') && !isActivationPending('main_banner') && mainBannerFull()" class="status-chip chip-sold-out">
                      {{ 'PORTAL.PROMOTIONS.SOLD_OUT' | translate }}
                      <span *ngIf="mainBannerNextDate()" class="sold-out-date">
                        ({{ 'PORTAL.PROMOTIONS.SOLD_OUT_NEXT_DATE' | translate: { date: (mainBannerNextDate() | date:'mediumDate') } }})
                      </span>
                    </span>
                    <span *ngIf="!selectedEventHasFeaturedPackage() && !selectedEventHasMainBanner() && !isPaymentConfirmed('main_banner') && !isActivationPending('main_banner') && !mainBannerFull() && mainBannerSlotsLeft() !== null" class="status-chip chip-slots">
                      {{ 'PORTAL.PROMOTIONS.SLOTS_LEFT' | translate: { count: mainBannerSlotsLeft() } }}
                    </span>
                  </div>
                </div>
                <div class="placement-checkbox">
                  <input
                    type="checkbox"
                    [checked]="selectedPlacements().has('main_banner')"
                    [disabled]="isMainBannerDisabled()"
                    tabindex="-1"
                    [attr.aria-label]="'PORTAL.PROMOTIONS.MAIN_BANNER_TITLE' | translate"
                  />
                </div>
              </div>

              <!-- What's Hot Card -->
              <div
                class="placement-option"
                [class.placement-option--selected]="selectedPlacements().has('whats_hot')"
                [class.placement-option--disabled]="isWhatsHotDisabled()"
                (click)="togglePlacement('whats_hot')"
                role="checkbox"
                [attr.aria-checked]="selectedPlacements().has('whats_hot')"
                tabindex="0"
              >
                <div class="placement-icon placement-icon--hot">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"></path></svg>
                </div>
                <div class="placement-details">
                  <div class="placement-header-row">
                    <h3 class="placement-title">{{ 'PORTAL.PROMOTIONS.WHATS_HOT_TITLE' | translate }}</h3>
                    <span class="placement-price" *ngIf="whatsHotPrice() as wh">
                      {{ formatPrice(wh.amount, wh.currency) }} / 7 {{ 'PORTAL.PROMOTIONS.INTERVAL_DAYS' | translate }}
                    </span>
                  </div>
                  <p class="placement-desc">{{ 'PORTAL.PROMOTIONS.WHATS_HOT_DESC' | translate }}</p>
                  
                  <div class="placement-footer-row">
                    <span *ngIf="selectedEventHasWhatsHot()" class="status-chip chip-active">
                      ✓ {{ 'PORTAL.PROMOTIONS.ALREADY_ACTIVE_ON_EVENT' | translate }}
                    </span>
                    <span *ngIf="!selectedEventHasWhatsHot() && (isPaymentConfirmed('whats_hot') || isActivationPending('whats_hot'))" class="status-chip chip-warning">
                      ⏳ {{ 'PORTAL.PROMOTIONS.STATUS_ACTIVATION_PENDING' | translate }}
                    </span>
                    <span *ngIf="!selectedEventHasWhatsHot() && !isPaymentConfirmed('whats_hot') && !isActivationPending('whats_hot') && whatsHotFull()" class="status-chip chip-sold-out">
                      {{ 'PORTAL.PROMOTIONS.SOLD_OUT' | translate }}
                      <span *ngIf="whatsHotNextDate()" class="sold-out-date">
                        ({{ 'PORTAL.PROMOTIONS.SOLD_OUT_NEXT_DATE' | translate: { date: (whatsHotNextDate() | date:'mediumDate') } }})
                      </span>
                    </span>
                    <span *ngIf="!selectedEventHasWhatsHot() && !isPaymentConfirmed('whats_hot') && !isActivationPending('whats_hot') && !whatsHotFull() && whatsHotSlotsLeft() !== null" class="status-chip chip-slots">
                      {{ 'PORTAL.PROMOTIONS.SLOTS_LEFT' | translate: { count: whatsHotSlotsLeft() } }}
                    </span>
                  </div>
                </div>
                <div class="placement-checkbox">
                  <input
                    type="checkbox"
                    [checked]="selectedPlacements().has('whats_hot')"
                    [disabled]="isWhatsHotDisabled()"
                    tabindex="-1"
                    [attr.aria-label]="'PORTAL.PROMOTIONS.WHATS_HOT_TITLE' | translate"
                  />
                </div>
              </div>

            </div>
          </div>

          <!-- STEP 3: Summary & Payment -->
          <div class="form-step" *ngIf="selectedEventId() && hasSelection()">
            <div class="step-label">
              <span class="step-number">3</span>
              <div>
                <strong>{{ 'PORTAL.PROMOTIONS.STEP_SUMMARY_TITLE' | translate }}</strong>
              </div>
            </div>

            <div class="order-summary-box">
              <div class="summary-line">
                <span class="summary-key">{{ 'PORTAL.PROMOTIONS.SUMMARY_LISTING' | translate }}</span>
                <span class="summary-val font-semibold">{{ selectedEvent()?.name }}</span>
              </div>
              <div class="summary-line">
                <span class="summary-key">{{ 'PORTAL.PROMOTIONS.SUMMARY_PLACEMENTS' | translate }}</span>
                <div class="summary-val">
                  <span *ngIf="selectedPlacements().has('main_banner')" class="summary-pill">
                    {{ 'PORTAL.PROMOTIONS.MAIN_BANNER_TITLE' | translate }} ({{ formatPrice(mainBannerPrice()?.amount ?? 0, mainBannerPrice()?.currency ?? 'usd') }})
                  </span>
                  <span *ngIf="selectedPlacements().has('whats_hot')" class="summary-pill">
                    {{ 'PORTAL.PROMOTIONS.WHATS_HOT_TITLE' | translate }} ({{ formatPrice(whatsHotPrice()?.amount ?? 0, whatsHotPrice()?.currency ?? 'usd') }})
                  </span>
                </div>
              </div>
              <div class="summary-line">
                <span class="summary-key">{{ 'PORTAL.PROMOTIONS.SUMMARY_DURATION' | translate }}</span>
                <span class="summary-val">{{ 'PORTAL.PROMOTIONS.SUMMARY_DURATION_VAL' | translate }}</span>
              </div>
              <div class="summary-line" *ngIf="hasSameCurrency() && promoResult()?.valid && discountAmount() > 0">
                <span class="summary-key">{{ 'PORTAL.PROMOTIONS.SUMMARY_SUBTOTAL' | translate }}</span>
                <span class="summary-val">{{ formattedSubtotal() }}</span>
              </div>
              <div class="summary-line" *ngIf="hasSameCurrency() && promoResult()?.valid && discountAmount() > 0">
                <span class="summary-key">{{ 'PORTAL.PROMOTIONS.SUMMARY_DISCOUNT' | translate }}</span>
                <span class="summary-val" style="color: var(--vamo-success, #16a34a);">-{{ formattedDiscount() }}</span>
              </div>
              <div class="summary-total-line" *ngIf="hasSameCurrency()">
                <span class="total-key">{{ 'PORTAL.PROMOTIONS.SUMMARY_TOTAL' | translate }}</span>
                <span class="total-val">{{ formattedTotal() }}</span>
              </div>
              <p class="separate-charges-note" *ngIf="selectedPlacements().size > 1">
                {{ 'PORTAL.PROMOTIONS.SEPARATE_CHARGES_NOTE' | translate }}
              </p>

              <!-- Promotional Code Row (Mobile Step-Boost Parity F-10) -->
              <div class="boost-coupon-section" data-testid="boost-coupon-section" style="margin-top: 0.875rem; padding-top: 0.875rem; border-top: 1px solid var(--vamo-border, #e2e8f0);">
                <div *ngIf="promoResult() as promo" class="boost-applied-promo" data-testid="boost-applied-promo" style="display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.375rem 0.75rem; border-radius: 999px; background: rgba(22, 163, 74, 0.1); color: #15803d; font-size: 0.875rem; font-weight: 600;">
                  <span>🎟 {{ promo.name }}</span>
                  <span *ngIf="discountedTotalAmount() === 0">{{ 'PORTAL.PROMOTIONS.PROMO_FREE' | translate }}</span>
                  <span *ngIf="promo.percentOff && promo.percentOff < 100 && discountedTotalAmount() > 0">{{ 'PORTAL.PROMOTIONS.PROMO_OFF' | translate: { percent: promo.percentOff } }}</span>
                  <span *ngIf="!promo.percentOff && promo.amountOff && discountedTotalAmount() > 0">{{ 'PORTAL.PROMOTIONS.PROMO_AMOUNT_OFF' | translate: { amount: formatPrice(promo.amountOff, promo.currency || primaryCurrency()) } }}</span>
                  <button type="button" data-testid="boost-promo-remove-btn" (click)="removePromoCode()" [attr.aria-label]="'PORTAL.PROMOTIONS.PROMO_REMOVE' | translate" style="background: none; border: none; cursor: pointer; color: inherit; font-weight: 700;">✕</button>
                </div>
                <div *ngIf="!promoResult()" style="display: flex; gap: 0.5rem; align-items: center;">
                  <input
                    type="text"
                    class="form-control"
                    data-testid="boost-coupon-input"
                    [placeholder]="'PORTAL.PROMOTIONS.COUPON_PLACEHOLDER' | translate"
                    [ngModel]="couponCode()"
                    (ngModelChange)="onCouponCodeChange($event)"
                    [disabled]="couponLoading() || isProcessingPayment() || paymentActive()"
                  />
                  <button
                    *ngIf="couponCode().trim()"
                    type="button"
                    class="btn btn-secondary btn-sm"
                    [disabled]="couponLoading() || isProcessingPayment() || paymentActive()"
                    (click)="removePromoCode()"
                    [attr.aria-label]="'PORTAL.PROMOTIONS.PROMO_REMOVE' | translate"
                  >✕</button>
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    data-testid="boost-coupon-apply-btn"
                    [disabled]="couponLoading() || isProcessingPayment() || paymentActive() || !couponCode().trim()"
                    (click)="applyPromoCode()"
                  >
                    {{ (couponLoading() ? 'PORTAL.PROMOTIONS.COUPON_APPLYING' : 'PORTAL.PROMOTIONS.COUPON_APPLY') | translate }}
                  </button>
                </div>
                <p *ngIf="hasUnappliedCoupon()" style="margin: 0.375rem 0 0; font-size: 0.8125rem; color: #b45309;">
                  {{ 'PORTAL.PROMOTIONS.COUPON_UNAPPLIED_HINT' | translate }}
                </p>
                <p *ngIf="couponError()" data-testid="boost-coupon-error" role="alert" style="margin: 0.375rem 0 0; font-size: 0.8125rem; color: #dc2626;">
                  {{ couponError() }}
                </p>
              </div>
            </div>

            <!-- Payment Options -->
            <div class="payment-step-container">
              <h3 class="payment-heading">{{ 'PORTAL.PROMOTIONS.STEP_PAYMENT_TITLE' | translate }}</h3>

              <!-- Saved cards list if available -->
              <div *ngIf="savedMethods().length > 0 && !paymentActive()" class="saved-methods-block">
                <div
                  *ngFor="let card of savedMethods()"
                  class="saved-card-choice"
                  [class.saved-card-choice--selected]="selectedSavedMethod()?.id === card.id && !useNewCard()"
                  (click)="selectSavedCard(card)"
                >
                  <input
                    type="radio"
                    name="paymentMethodChoice"
                    [checked]="selectedSavedMethod()?.id === card.id && !useNewCard()"
                    tabindex="-1"
                  />
                  <div class="card-brand-badge">{{ card.brand | uppercase }}</div>
                  <span class="card-digits font-mono">•••• •••• •••• {{ card.last4 }}</span>
                  <span class="card-exp">{{ card.expMonth }}/{{ card.expYear }}</span>
                </div>

                <div
                  class="saved-card-choice"
                  [class.saved-card-choice--selected]="useNewCard()"
                  (click)="selectUseNewCard()"
                >
                  <input
                    type="radio"
                    name="paymentMethodChoice"
                    [checked]="useNewCard()"
                    tabindex="-1"
                  />
                  <span class="new-card-label">{{ 'PORTAL.PROMOTIONS.NEW_CARD_TITLE' | translate }}</span>
                </div>
              </div>

              <!-- Inline Stripe Payment Element Mount Container -->
              <div *ngIf="paymentActive()" class="stripe-mount-wrapper">
                <div id="boost-payment-element" class="stripe-mount-box"></div>
              </div>

              <!-- CTA Actions -->
              <div class="checkout-actions">
                <button
                  type="button"
                  class="btn btn-primary"
                  *ngIf="!paymentActive()"
                  [disabled]="isProcessingPayment() || couponLoading() || hasUnappliedCoupon() || !hasSelection() || hasNoAreaError() || availabilityLoading() || !boostAvailability() || hasActivationPending()"
                  (click)="proceedToPayment()"
                >
                  <span *ngIf="isProcessingPayment()">{{ 'PORTAL.PROMOTIONS.PROCESSING' | translate }}</span>
                  <span *ngIf="!isProcessingPayment()">
                    {{ getPayButtonLabel() }}
                  </span>
                </button>

                <button
                  type="button"
                  class="btn btn-primary"
                  *ngIf="paymentActive()"
                  [disabled]="!stripeReady() || isProcessingPayment()"
                  (click)="confirmInlinePayment()"
                >
                  <span *ngIf="isProcessingPayment()">{{ 'PORTAL.PROMOTIONS.PROCESSING' | translate }}</span>
                  <span *ngIf="!isProcessingPayment()">
                    {{ getConfirmButtonLabel() }}
                  </span>
                </button>

                <button
                  type="button"
                  class="btn btn-secondary"
                  *ngIf="paymentActive()"
                  [disabled]="isProcessingPayment()"
                  (click)="cancelPayment()"
                >
                  {{ 'PORTAL.PROMOTIONS.CANCEL_PAYMENT' | translate }}
                </button>
                <a
                  routerLink="/app/listings"
                  class="btn btn-secondary return-to-listings-btn"
                  *ngIf="!paymentActive()"
                >
                  {{ 'PORTAL.PROMOTIONS.VIEW_LISTINGS_BTN' | translate }}
                </a>
              </div>

            </div>

          </div>

        </div>
      </div>
    </section>

  </div>
</div>
  `,
  styles: [`
.promotions-page {
  padding: 1.5rem;
  max-width: 1200px;
  margin: 0 auto;
  color: var(--vamo-text, #0f172a);
}

.page-header {
  margin-bottom: 2rem;
}

.page-title {
  font-size: 1.875rem;
  font-weight: 700;
  color: var(--vamo-text, #0f172a);
  margin: 0 0 0.5rem 0;
  letter-spacing: -0.025em;
}

.page-subtitle {
  font-size: 1rem;
  color: var(--vamo-text-muted, #475569);
  margin: 0;
  max-width: 700px;
}

/* Feedback Alerts */
.alert {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  padding: 1rem 1.25rem;
  border-radius: 12px;
  margin-bottom: 1.5rem;
  font-size: 0.9375rem;
}

.alert-danger {
  background: rgba(239, 68, 68, 0.08);
  border: 1px solid rgba(239, 68, 68, 0.3);
  color: #991b1b;
}

.alert-warning {
  background: rgba(245, 158, 11, 0.08);
  border: 1px solid rgba(245, 158, 11, 0.3);
  color: #92400e;
}

.alert-success {
  background: rgba(16, 185, 129, 0.08);
  border: 1px solid rgba(16, 185, 129, 0.3);
  color: #065f46;
}

/* Promotions Overview Card */
.promotions-overview-card {
  margin-bottom: 0;
}

.overview-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 1.25rem;
}

.overview-item {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  padding: 1.25rem;
  display: flex;
  align-items: flex-start;
  gap: 1rem;
}

.overview-icon {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.overview-icon--banner {
  background: rgba(249, 60, 173, 0.15);
  color: var(--vamo-pink, #F93CAD);
}

.overview-icon--hot {
  background: rgba(245, 158, 11, 0.15);
  color: #f59e0b;
}

.overview-details {
  flex: 1;
  min-width: 0;
}

.overview-header-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.75rem;
  margin-bottom: 0.4rem;
}

.overview-title {
  font-size: 1.05rem;
  font-weight: 700;
  color: #ffffff;
  margin: 0;
}

.overview-desc {
  font-size: 0.875rem;
  color: #a0a0b8;
  margin: 0;
  line-height: 1.5;
}

.alert-icon {
  font-size: 1.25rem;
  line-height: 1;
}

.alert-content strong {
  display: block;
  font-size: 1rem;
  margin-bottom: 0.25rem;
}

.alert-content p {
  margin: 0;
}

.alert-close {
  background: transparent;
  border: none;
  color: currentColor;
  margin-left: auto;
  font-size: 1.25rem;
  cursor: pointer;
  opacity: 0.7;
  padding: 0 0.25rem;
}

.alert-close:hover {
  opacity: 1;
}

.edit-listing-btn {
  margin-top: 0.5rem;
  display: inline-block;
}

/* Loading */
.loading-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 4rem 1rem;
  gap: 1rem;
  color: #a0a0b8;
}

.spinner {
  width: 2.5rem;
  height: 2.5rem;
  border: 3px solid rgba(255, 255, 255, 0.1);
  border-top-color: var(--vamo-pink, #F93CAD);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.spinner-sm {
  width: 1rem;
  height: 1rem;
  border: 2px solid rgba(255, 255, 255, 0.2);
  border-top-color: var(--vamo-pink, #F93CAD);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  display: inline-block;
}

.availability-loading {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
  color: #a0a0b8;
  margin-bottom: 0.75rem;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.promotions-content {
  display: flex;
  flex-direction: column;
  gap: 2rem;
}

/* Cards */
.card {
  background: #181826;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 16px;
  overflow: hidden;
}

.card-header {
  padding: 1.5rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.card-title {
  font-size: 1.25rem;
  font-weight: 600;
  color: #ffffff;
  margin: 0 0 0.25rem 0;
}

.card-subtitle {
  font-size: 0.875rem;
  color: #a0a0b8;
  margin: 0;
}

.card-body {
  padding: 1.5rem;
}

/* Active Events Grid */
.active-events-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 1rem;
}

.active-event-card {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  padding: 0.875rem;
  display: flex;
  flex-direction: row;
  align-items: stretch;
  gap: 1rem;
  overflow: hidden;
  transition: border-color 0.15s ease;
}

.active-event-card:hover {
  border-color: rgba(255, 255, 255, 0.12);
}

.active-event-media {
  width: 120px;
  min-width: 120px;
  height: 90px;
  border-radius: 8px;
  overflow: hidden;
  position: relative;
  background: rgba(255, 255, 255, 0.04);
  flex-shrink: 0;
}

.active-event-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.active-event-img-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, rgba(249, 60, 173, 0.12), rgba(128, 112, 192, 0.12));
  border: 1px dashed rgba(255, 255, 255, 0.1);
  border-radius: 8px;
}

.fallback-icon {
  font-size: 1.5rem;
  opacity: 0.75;
}

.active-event-content {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 0.625rem;
  flex: 1;
  min-width: 0;
}

.active-event-info {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.active-event-title {
  font-size: 0.95rem;
  font-weight: 600;
  color: #ffffff;
  margin: 0;
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.active-event-meta-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.8125rem;
  flex-wrap: wrap;
}

.active-event-meta {
  color: #a0a0b8;
  margin: 0;
}

.active-event-meta-dot {
  color: #6b6b80;
}

.active-event-area {
  color: #c4c4dc;
  font-weight: 500;
  margin: 0;
}

.active-event-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

@media (max-width: 520px) {
  .active-event-card {
    flex-direction: column;
  }
  .active-event-media {
    width: 100%;
    min-width: 100%;
    height: 140px;
  }
}

.badge {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.3rem 0.65rem;
  border-radius: 6px;
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.badge-banner {
  background: rgba(249, 60, 173, 0.15);
  color: var(--vamo-pink, #F93CAD);
  border: 1px solid rgba(249, 60, 173, 0.3);
}

.badge-hot {
  background: rgba(245, 158, 11, 0.15);
  color: #f59e0b;
  border: 1px solid rgba(245, 158, 11, 0.3);
}

.empty-state {
  text-align: center;
  padding: 2.5rem 1rem;
  color: #a0a0b8;
}

.empty-icon {
  font-size: 2.5rem;
  display: block;
  margin-bottom: 0.5rem;
}

.empty-text {
  margin: 0;
  font-size: 0.9375rem;
}

/* Purchase Workflow */
.purchase-workflow {
  display: flex;
  flex-direction: column;
  gap: 2rem;
}

.form-step {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.step-label {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  cursor: pointer;
}

.step-number {
  background: var(--vamo-pink, #F93CAD);
  color: #ffffff;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.8125rem;
  font-weight: 700;
  flex-shrink: 0;
  margin-top: 2px;
}

.step-label strong {
  font-size: 1rem;
  color: #ffffff;
  display: block;
}

.step-desc {
  font-size: 0.8125rem;
  color: #a0a0b8;
  margin: 0.15rem 0 0 0;
}

.select-event-input {
  max-width: 480px;
}

/* Form Controls */
.form-control {
  background: #12121c;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  color: #ffffff;
  padding: 0.65rem 0.85rem;
  font-size: 0.9375rem;
  outline: none;
  transition: border-color 0.15s;
}

.form-control:focus {
  border-color: var(--vamo-pink, #F93CAD);
}

.form-control:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Placements Grid */
.placements-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 1rem;
  margin-top: 0.5rem;
}

.placement-option {
  background: rgba(255, 255, 255, 0.02);
  border: 2px solid rgba(255, 255, 255, 0.08);
  border-radius: 14px;
  padding: 1.25rem;
  display: flex;
  align-items: flex-start;
  gap: 1rem;
  cursor: pointer;
  transition: all 0.2s ease;
  position: relative;
}

.placement-option:hover:not(.placement-option--disabled) {
  border-color: rgba(249, 60, 173, 0.4);
  background: rgba(255, 255, 255, 0.04);
}

.placement-option--selected {
  border-color: var(--vamo-pink, #F93CAD) !important;
  background: rgba(249, 60, 173, 0.06) !important;
}

.placement-option--disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.placement-icon {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.placement-icon--banner {
  background: rgba(249, 60, 173, 0.15);
  color: var(--vamo-pink, #F93CAD);
}

.placement-icon--hot {
  background: rgba(245, 158, 11, 0.15);
  color: #f59e0b;
}

.placement-details {
  flex: 1;
}

.placement-header-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.5rem;
  margin-bottom: 0.35rem;
}

.placement-title {
  font-size: 1.05rem;
  font-weight: 600;
  color: #ffffff;
  margin: 0;
}

.placement-price {
  font-size: 0.9375rem;
  font-weight: 700;
  color: var(--vamo-pink, #F93CAD);
}

.placement-desc {
  font-size: 0.8125rem;
  color: #a0a0b8;
  margin: 0 0 0.75rem 0;
  line-height: 1.4;
}

.placement-footer-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.status-chip {
  font-size: 0.75rem;
  padding: 0.2rem 0.5rem;
  border-radius: 4px;
  font-weight: 500;
}

.chip-active {
  background: rgba(16, 185, 129, 0.15);
  color: #6ee7b7;
}

.chip-warning {
  background: rgba(245, 158, 11, 0.15);
  color: #fcd34d;
}

.chip-sold-out {
  background: rgba(239, 68, 68, 0.15);
  color: #fca5a5;
}

.sold-out-date {
  opacity: 0.85;
}

.chip-slots {
  background: rgba(255, 255, 255, 0.08);
  color: #cbd5e1;
}

.placement-checkbox input[type="checkbox"] {
  accent-color: var(--vamo-pink, #F93CAD);
  width: 18px;
  height: 18px;
  cursor: pointer;
}

/* Order Summary */
.order-summary-box {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  padding: 1.25rem 1.5rem;
  max-width: 600px;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.summary-line {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 0.9375rem;
}

.summary-key {
  color: #a0a0b8;
}

.summary-pill {
  display: inline-block;
  background: rgba(249, 60, 173, 0.15);
  color: var(--vamo-pink, #F93CAD);
  padding: 0.2rem 0.5rem;
  border-radius: 6px;
  font-size: 0.8125rem;
  margin-left: 0.35rem;
}

.summary-total-line {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  padding-top: 0.75rem;
  margin-top: 0.25rem;
}

.total-key {
  font-size: 1.125rem;
  font-weight: 700;
  color: #ffffff;
}

.total-val {
  font-size: 1.25rem;
  font-weight: 800;
  color: var(--vamo-pink, #F93CAD);
}

.separate-charges-note {
  margin: 0.5rem 0 0 0;
  font-size: 0.8125rem;
  color: #a0a0b8;
  font-style: italic;
}

/* Payment Step */
.payment-step-container {
  margin-top: 1.75rem;
  max-width: 600px;
}

.payment-heading {
  font-size: 1.125rem;
  font-weight: 600;
  color: #ffffff;
  margin: 0 0 1rem 0;
}

.saved-methods-block {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  margin-bottom: 1.25rem;
}

.saved-card-choice {
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  padding: 0.75rem 1rem;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  cursor: pointer;
  transition: all 0.15s;
}

.saved-card-choice:hover {
  background: rgba(255, 255, 255, 0.04);
}

.saved-card-choice--selected {
  border-color: var(--vamo-pink, #F93CAD);
  background: rgba(249, 60, 173, 0.05);
}

.saved-card-choice input[type="radio"] {
  accent-color: var(--vamo-pink, #F93CAD);
}

.card-brand-badge {
  background: rgba(255, 255, 255, 0.1);
  padding: 0.2rem 0.4rem;
  border-radius: 4px;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.05em;
}

.card-digits {
  font-size: 0.9375rem;
  letter-spacing: 0.05em;
}

.card-exp {
  font-size: 0.8125rem;
  color: #a0a0b8;
  margin-left: auto;
}

.new-card-label {
  font-size: 0.9375rem;
  color: #ffffff;
}

.stripe-mount-wrapper {
  margin: 1.25rem 0;
  background: #1c1c2e;
  padding: 1.25rem;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.checkout-actions {
  display: flex;
  gap: 0.75rem;
  margin-top: 1.25rem;
}

/* Buttons */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
  border-radius: 10px;
  padding: 0.7rem 1.25rem;
  font-size: 0.9375rem;
  cursor: pointer;
  border: none;
  transition: all 0.15s ease;
  text-decoration: none;
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-primary {
  background: var(--vamo-pink, #F93CAD);
  color: #ffffff;
}

.btn-primary:hover:not(:disabled) {
  background: var(--vamo-pink-hover, #e0289a);
}

.btn-secondary {
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
}

.btn-secondary:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.12);
}

.btn-sm {
  padding: 0.4rem 0.85rem;
  font-size: 0.8125rem;
}

.no-events-box {
  text-align: center;
  padding: 3rem 1rem;
}

.no-events-icon {
  font-size: 3rem;
  display: block;
  margin-bottom: 0.75rem;
}
  `]
})
export class PromotionsComponent implements OnInit, OnDestroy {
  private authService = inject(AuthService);
  private businessService = inject(BusinessService);
  private stripeService = inject(StripeService);
  private errorService = inject(CustomerErrorService);
  private i18n = inject(I18nService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  // State Signals
  events = signal<VamoEvent[]>([]);
  addonPrices = signal<StripeAddonPlan[]>([]);
  savedMethods = signal<SavedPaymentMethod[]>([]);
  boostAvailability = signal<BoostAvailability | null>(null);

  selectedEventId = signal<string | null>(null);
  selectedPlacements = signal<Set<AddonType>>(new Set());

  selectedSavedMethod = signal<SavedPaymentMethod | null>(null);
  useNewCard = signal<boolean>(false);

  isLoading = signal<boolean>(true);
  availabilityLoading = signal<boolean>(false);
  hasNoAreaError = signal<boolean>(false);
  hasAvailabilityError = signal<boolean>(false);
  isProcessingPayment = signal<boolean>(false);

  // Reactive message descriptors & states
  errorDescriptor = signal<MessageDescriptor | null>(null);
  successDescriptor = signal<MessageDescriptor | null>(null);
  partialSuccessState = signal<PartialSuccessState | null>(null);

  paymentActive = signal<boolean>(false);
  stripeReady = signal<boolean>(false);
  currentMountedType = signal<AddonType | null>(null);

  // Promotional Code State (Event Boost Parity F-10)
  couponCode = signal<string>('');
  promoResult = signal<PromoResult | null>(null);
  couponLoading = signal<boolean>(false);
  couponError = signal<string | null>(null);
  redirectRecoveryState = signal<'idle' | 'auth_pending' | 'payment_verified' | 'activation_pending' | 'completed' | 'verification_failed'>('idle');
  private boostRedirectHandled = false;
  private boostRedirectInFlight = false;
  private processedBoostRedirects = new Set<string>();
  private currentPaymentIntentId: string | null = null;
  private currentApprovedAmount: number | null = null;
  private currentApprovedCurrency: string | null = null;
  private currentPriceId: string | null = null;

  // Payment Confirmation & Activation Protection (Event-Scoped)
  paymentConfirmedByEvent = signal<Map<string, Set<AddonType>>>(new Map());
  activationPendingByEvent = signal<Map<string, Set<AddonType>>>(new Map());
  activationPendingDismissedByEvent = signal<Map<string, boolean>>(new Map());
  completedAddonsByEvent = signal<Map<string, Set<AddonType>>>(new Map());
  failedImageEventIds = signal<Set<string>>(new Set());

  // Current Event Scoped Computeds
  paymentConfirmedTypes = computed(() => {
    const eventId = this.selectedEventId();
    if (!eventId) return new Set<AddonType>();
    return this.paymentConfirmedByEvent().get(eventId) ?? new Set<AddonType>();
  });

  activationPendingTypes = computed(() => {
    const eventId = this.selectedEventId();
    if (!eventId) return new Set<AddonType>();
    return this.activationPendingByEvent().get(eventId) ?? new Set<AddonType>();
  });

  completedAddons = computed(() => {
    const eventId = this.selectedEventId();
    if (!eventId) return [] as AddonType[];
    return Array.from(this.completedAddonsByEvent().get(eventId) ?? []);
  });

  private stripeInstance: Stripe | null = null;
  private stripeElements: StripeElements | null = null;
  private pendingQueue: AddonType[] = [];
  private routeSub: Subscription | null = null;
  private availabilitySeq = 0;

  hasActivationPending = computed(() => this.activationPendingTypes().size > 0);

  activationPendingMessage = computed(() => {
    const eventId = this.selectedEventId();
    if (!eventId) return null;
    if (this.activationPendingTypes().size === 0) return null;
    if (this.activationPendingDismissedByEvent().get(eventId)) return null;
    this.i18n.lang(); // reactive tracking
    return this.i18n.t('PORTAL.PROMOTIONS.ACTIVATION_PENDING_DESC');
  });

  // Computed Values
  publishedEvents = computed(() =>
    this.events().filter(e => e.status === 'published')
  );

  activeEvents = computed(() =>
    this.events().filter(e => e.is_main_banner || e.is_whats_hot)
  );

  selectedEvent = computed(() =>
    this.events().find(e => e.id === this.selectedEventId()) ?? null
  );

  mainBannerPrice = computed(() =>
    this.addonPrices().find(p => this.normalize(p.name).includes('main banner'))
  );

  whatsHotPrice = computed(() =>
    this.addonPrices().find(p => this.normalize(p.name).includes('whats hot'))
  );

  mainBannerDisplayPrice = computed(() => {
    const mb = this.mainBannerPrice();
    return mb ? this.formatPrice(mb.amount, mb.currency) : '$30';
  });

  whatsHotDisplayPrice = computed(() => {
    const wh = this.whatsHotPrice();
    return wh ? this.formatPrice(wh.amount, wh.currency) : '$15';
  });

  mainBannerSlotsLeft = computed(() => {
    const avail = this.boostAvailability();
    if (!avail?.mainBanner) return null;
    return Math.max(0, avail.mainBanner.limit - avail.mainBanner.count);
  });

  whatsHotSlotsLeft = computed(() => {
    const avail = this.boostAvailability();
    if (!avail?.whatsHot) return null;
    return Math.max(0, avail.whatsHot.limit - avail.whatsHot.count);
  });

  mainBannerFull = computed(() => {
    const avail = this.boostAvailability();
    return !!avail?.mainBanner && avail.mainBanner.count >= avail.mainBanner.limit;
  });

  whatsHotFull = computed(() => {
    const avail = this.boostAvailability();
    return !!avail?.whatsHot && avail.whatsHot.count >= avail.whatsHot.limit;
  });

  mainBannerNextDate = computed(() =>
    this.boostAvailability()?.mainBanner?.nextAvailableDate ?? null
  );

  whatsHotNextDate = computed(() =>
    this.boostAvailability()?.whatsHot?.nextAvailableDate ?? null
  );

  selectedEventHasFeaturedPackage = computed(() =>
    !!this.selectedEvent()?.featured_package
  );

  selectedEventHasMainBanner = computed(() =>
    !!this.selectedEvent()?.is_main_banner
  );

  selectedEventHasWhatsHot = computed(() =>
    !!this.selectedEvent()?.is_whats_hot
  );

  isMainBannerDisabled = computed(() =>
    this.selectedEventHasFeaturedPackage() ||
    this.selectedEventHasMainBanner() ||
    this.mainBannerFull() ||
    this.hasNoAreaError() ||
    this.availabilityLoading() ||
    !this.boostAvailability() ||
    this.hasAvailabilityError() ||
    this.paymentConfirmedTypes().has('main_banner') ||
    this.activationPendingTypes().has('main_banner')
  );

  isWhatsHotDisabled = computed(() =>
    this.selectedEventHasWhatsHot() ||
    this.whatsHotFull() ||
    this.hasNoAreaError() ||
    this.availabilityLoading() ||
    !this.boostAvailability() ||
    this.hasAvailabilityError() ||
    this.paymentConfirmedTypes().has('whats_hot') ||
    this.activationPendingTypes().has('whats_hot')
  );

  totalAmount = computed(() => {
    let total = 0;
    if (this.selectedPlacements().has('main_banner') && this.mainBannerPrice()) {
      total += this.mainBannerPrice()!.amount;
    }
    if (this.selectedPlacements().has('whats_hot') && this.whatsHotPrice()) {
      total += this.whatsHotPrice()!.amount;
    }
    return total;
  });

  hasSameCurrency = computed(() => {
    const currencies = new Set<string>();
    if (this.selectedPlacements().has('main_banner') && this.mainBannerPrice()) {
      currencies.add(this.mainBannerPrice()!.currency.toLowerCase());
    }
    if (this.selectedPlacements().has('whats_hot') && this.whatsHotPrice()) {
      currencies.add(this.whatsHotPrice()!.currency.toLowerCase());
    }
    return currencies.size <= 1;
  });

  primaryCurrency = computed(() => {
    if (this.selectedPlacements().has('main_banner') && this.mainBannerPrice()) {
      return this.mainBannerPrice()!.currency;
    }
    if (this.selectedPlacements().has('whats_hot') && this.whatsHotPrice()) {
      return this.whatsHotPrice()!.currency;
    }
    return 'usd';
  });

  discountAmount = computed(() => {
    const promo = this.promoResult();
    if (!promo?.valid) return 0;
    let discount = 0;
    if (this.selectedPlacements().has('main_banner') && this.mainBannerPrice()) {
      discount += this.computePlacementDiscount(this.mainBannerPrice()!.amount, promo);
    }
    if (this.selectedPlacements().has('whats_hot') && this.whatsHotPrice()) {
      discount += this.computePlacementDiscount(this.whatsHotPrice()!.amount, promo);
    }
    return Math.min(this.totalAmount(), discount);
  });

  discountedTotalAmount = computed(() =>
    Math.max(0, this.totalAmount() - this.discountAmount())
  );

  formattedSubtotal = computed(() => {
    this.i18n.lang();
    if (!this.hasSameCurrency()) return '';
    return this.formatPrice(this.totalAmount(), this.primaryCurrency());
  });

  formattedDiscount = computed(() => {
    this.i18n.lang();
    if (!this.hasSameCurrency()) return '';
    return this.formatPrice(this.discountAmount(), this.primaryCurrency());
  });

  formattedTotal = computed(() => {
    this.i18n.lang();
    if (!this.hasSameCurrency()) return '';
    return this.formatPrice(this.discountedTotalAmount(), this.primaryCurrency());
  });

  isRetrying = computed(() =>
    this.completedAddons().length > 0 && this.selectedPlacements().size > 0
  );

  currentPlacementPrice = computed(() => {
    const type = this.currentMountedType();
    if (!type) return null;
    return type === 'main_banner' ? this.mainBannerPrice() : this.whatsHotPrice();
  });

  // Reactive message strings
  errorMessage = computed(() => {
    const d = this.errorDescriptor();
    if (!d) return null;
    this.i18n.lang();
    if (d.key) {
      return this.i18n.t(d.key, d.params);
    }
    return d.raw ?? null;
  });

  successMessage = computed(() => {
    const d = this.successDescriptor();
    if (!d) return null;
    this.i18n.lang();
    if (d.key) {
      return this.i18n.t(d.key, d.params);
    }
    return d.raw ?? null;
  });

  partialSuccessMessage = computed(() => {
    const state = this.partialSuccessState();
    if (!state) return null;
    this.i18n.lang(); // reactive dependency on current active language

    const completedNames = state.completedTypes
      .map((t) =>
        this.i18n.t(
          t === 'main_banner'
            ? 'PORTAL.PROMOTIONS.MAIN_BANNER_TITLE'
            : 'PORTAL.PROMOTIONS.WHATS_HOT_TITLE'
        )
      )
      .join(', ');

    const failedNames = state.failedTypes
      .map((t) =>
        this.i18n.t(
          t === 'main_banner'
            ? 'PORTAL.PROMOTIONS.MAIN_BANNER_TITLE'
            : 'PORTAL.PROMOTIONS.WHATS_HOT_TITLE'
        )
      )
      .join(', ');

    return this.i18n.t('PORTAL.PROMOTIONS.PARTIAL_SUCCESS_DESC', {
      completed: completedNames,
      failed: failedNames,
    });
  });

  private userSub?: Subscription;
  private loadedProviderId: string | null = null;
  private promotionsLoadSeq = 0;

  ngOnInit(): void {
    if (this.authService?.user$ && typeof this.authService.user$.subscribe === 'function') {
      this.userSub = this.authService.user$.subscribe((user) => {
        const nextProviderId = user?.provider_link?.id ?? null;
        if (nextProviderId && this.loadedProviderId && nextProviderId !== this.loadedProviderId) {
          this.selectedEventId.set(null);
          this.events.set([]);
          this.cleanupStripe();
          void this.loadData();
        }
      });
    }
    void this.loadData();
    this.routeSub = this.route.queryParamMap.subscribe((params) => {
      const qEventId = params.get('eventId');
      if (qEventId && !this.isLoading()) {
        const found = this.publishedEvents().find((e) => e.id === qEventId);
        if (found) {
          void this.onEventSelected(found.id);
        } else {
          this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_INVALID_EVENT' });
        }
      }
    });
  }

  ngOnDestroy(): void {
    this.userSub?.unsubscribe();
    this.routeSub?.unsubscribe();
    this.cleanupStripe();
  }

  async loadData(): Promise<void> {
    const seq = ++this.promotionsLoadSeq;
    this.isLoading.set(true);
    this.errorDescriptor.set(null);

    const user = this.authService.currentUser;
    const providerId = user?.provider_link?.id ?? null;
    this.loadedProviderId = providerId;

    try {
      const [events, prices, methods] = await Promise.all([
        providerId ? this.businessService.getEventsForProvider(providerId) : Promise.resolve([]),
        this.stripeService.getAddonPrices().catch(() => []),
        this.stripeService.getSavedPaymentMethods().catch(() => []),
      ]);
      if (seq !== this.promotionsLoadSeq) return;

      this.events.set(events);
      this.addonPrices.set(prices);
      this.savedMethods.set(methods);

      if (methods.length > 0) {
        this.selectedSavedMethod.set(methods[0]);
        this.useNewCard.set(false);
      } else {
        this.useNewCard.set(true);
      }

      // Check query params for event preselection
      const queryEventId = this.route.snapshot.queryParamMap.get('eventId');
      if (queryEventId) {
        const found = this.publishedEvents().find((e) => e.id === queryEventId);
        if (found) {
          await this.onEventSelected(found.id);
        } else {
          this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_INVALID_EVENT' });
        }
      }

      if (!this.boostRedirectHandled) {
        this.boostRedirectHandled = true;
        await this.handleBoostRedirectIfPresent();
      }
    } catch (err) {
      this.errorDescriptor.set(this.errorService.toCustomerErrorKey(err, 'load'));
    } finally {
      this.isLoading.set(false);
    }
  }

  getEventAreaId(event: VamoEvent | null | undefined): string | null {
    if (!event || !event.areas || event.areas.length === 0) return null;
    const first = event.areas[0];
    if (!first) return null;
    if (typeof first.areas_id === 'string' && first.areas_id.trim()) {
      return first.areas_id.trim();
    }
    if (first.areas_id && typeof first.areas_id === 'object' && 'id' in first.areas_id) {
      const id = (first.areas_id as Area).id;
      return typeof id === 'string' && id.trim() ? id.trim() : null;
    }
    return null;
  }

  getEventAreaName(event: VamoEvent | null | undefined): string | null {
    if (!event || !event.areas || event.areas.length === 0) return null;
    const first = event.areas[0];
    if (!first || !first.areas_id) return null;
    if (typeof first.areas_id === 'object' && 'name' in first.areas_id) {
      const name = (first.areas_id as Area).name;
      return typeof name === 'string' && name.trim() ? name.trim() : null;
    }
    return null;
  }

  getEventImageFileId(event: VamoEvent | null | undefined): string | null {
    if (!event || !event.images || event.images.length === 0) return null;
    const raw = event.images[0]?.directus_files_id;
    if (!raw) return null;
    if (typeof raw === 'string' && raw.trim()) return raw.trim();
    if (typeof raw === 'object' && 'id' in raw && (raw as any).id) {
      const id = (raw as any).id;
      return typeof id === 'string' && id.trim() ? id.trim() : null;
    }
    return null;
  }

  hasEventImage(event: VamoEvent): boolean {
    if (this.failedImageEventIds().has(event.id)) return false;
    return !!this.getEventImageFileId(event);
  }

  getEventImageUrl(event: VamoEvent): string | null {
    const fileId = this.getEventImageFileId(event);
    if (!fileId || this.failedImageEventIds().has(event.id)) return null;
    return this.businessService.getAssetUrl(fileId, 'width=480&height=300&fit=cover&quality=80');
  }

  onImageError(eventId: string): void {
    const next = new Set(this.failedImageEventIds());
    next.add(eventId);
    this.failedImageEventIds.set(next);
  }

  getEventImageAlt(event: VamoEvent): string {
    return this.i18n.t('PORTAL.PROMOTIONS.IMAGE_ALT', { name: event.name || '' });
  }

  async onEventSelected(eventId: string | null): Promise<void> {
    this.availabilitySeq++;
    const currentSeq = this.availabilitySeq;

    this.selectedEventId.set(eventId);
    this.errorDescriptor.set(null);
    this.partialSuccessState.set(null);
    this.hasAvailabilityError.set(false);
    this.boostAvailability.set(null);
    this.activationPendingDismissedByEvent.update((map) => {
      if (!eventId) return map;
      const next = new Map(map);
      next.delete(eventId);
      return next;
    });
    this.cancelPayment();

    if (!eventId) {
      this.hasNoAreaError.set(false);
      this.availabilityLoading.set(false);
      return;
    }

    const ev = this.events().find((e) => e.id === eventId);
    if (!ev) {
      this.hasNoAreaError.set(false);
      this.availabilityLoading.set(false);
      return;
    }

    // Prune active placements already on event (or covered by Featured Event Package)
    const next = new Set(this.selectedPlacements());
    if (ev.is_main_banner || ev.featured_package) next.delete('main_banner');
    if (ev.is_whats_hot) next.delete('whats_hot');
    this.selectedPlacements.set(next);

    // Validate area
    const areaId = this.getEventAreaId(ev);
    if (!areaId) {
      this.hasNoAreaError.set(true);
      this.availabilityLoading.set(false);
      return;
    }

    this.hasNoAreaError.set(false);
    this.availabilityLoading.set(true);
    try {
      const avail = await this.stripeService.getBoostAvailability(areaId);
      if (currentSeq !== this.availabilitySeq || this.selectedEventId() !== eventId) {
        return; // Discard stale async response
      }
      this.boostAvailability.set(avail);
      this.hasAvailabilityError.set(false);
    } catch {
      if (currentSeq !== this.availabilitySeq || this.selectedEventId() !== eventId) {
        return; // Discard stale error
      }
      this.boostAvailability.set(null);
      this.hasAvailabilityError.set(true);
      this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_AVAILABILITY' });
    } finally {
      if (currentSeq === this.availabilitySeq) {
        this.availabilityLoading.set(false);
      }
    }
  }

  togglePlacement(type: AddonType): void {
    if (type === 'main_banner' && this.isMainBannerDisabled()) return;
    if (type === 'whats_hot' && this.isWhatsHotDisabled()) return;
    if (this.paymentConfirmedTypes().has(type) || this.activationPendingTypes().has(type)) return;

    const current = new Set(this.selectedPlacements());
    if (current.has(type)) {
      current.delete(type);
    } else {
      current.add(type);
    }
    this.selectedPlacements.set(current);
    this.cancelPayment();
  }

  hasSelection(): boolean {
    return this.selectedPlacements().size > 0;
  }

  selectSavedCard(card: SavedPaymentMethod): void {
    this.selectedSavedMethod.set(card);
    this.useNewCard.set(false);
    this.cancelPayment();
  }

  selectUseNewCard(): void {
    this.selectedSavedMethod.set(null);
    this.useNewCard.set(true);
  }

  private computePlacementDiscount(amount: number, promo: PromoResult, currency: string = 'usd'): number {
    if (!promo?.valid || amount <= 0) return 0;
    if (typeof promo.promoCodeId !== 'string' || !/^promo_[A-Za-z0-9_]+$/.test(promo.promoCodeId.trim())) {
      return 0;
    }
    if (typeof promo.percentOff === 'number' && promo.percentOff > 0) {
      const finalAmount = Math.round(amount * (1 - promo.percentOff / 100));
      return Math.max(0, Math.min(amount, amount - finalAmount));
    }
    if (typeof promo.amountOff === 'number' && promo.amountOff > 0) {
      if (promo.currency && promo.currency.toLowerCase() !== (currency || 'usd').toLowerCase()) return 0;
      return Math.min(amount, Math.round(promo.amountOff));
    }
    return 0;
  }

  hasUnappliedCoupon(): boolean {
    const trimmed = this.couponCode().trim();
    if (!trimmed) return false;
    return !this.promoResult()?.valid;
  }

  private boostCouponErrorKey(code?: string | null): string {
    switch (code) {
      case 'FIRST_TIME_ONLY':
        return 'PORTAL.PROMOTIONS.COUPON_FIRST_TIME_ONLY';
      case 'EXPIRED':
        return 'PORTAL.PROMOTIONS.COUPON_EXPIRED';
      case 'MINIMUM_AMOUNT':
      case 'NOT_REDEEMABLE':
        return 'PORTAL.PROMOTIONS.COUPON_NOT_APPLICABLE';
      case 'NOT_VERIFIED':
        return 'PORTAL.PROMOTIONS.COUPON_ERROR';
      default:
        return 'PORTAL.PROMOTIONS.COUPON_INVALID';
    }
  }

  onCouponCodeChange(value: string): void {
    this.couponCode.set(value ?? '');
    if (this.couponError()) {
      this.couponError.set(null);
    }
    if (this.promoResult() !== null) {
      this.promoResult.set(null);
      if (this.paymentActive()) {
        this.cancelPayment();
      }
    }
  }

  async applyPromoCode(): Promise<void> {
    const code = this.couponCode().trim();
    if (!code) return;
    if (this.paymentActive()) {
      this.cancelPayment();
    }
    this.couponLoading.set(true);
    this.couponError.set(null);
    this.promoResult.set(null);
    try {
      if (typeof (this.stripeService as any).validatePromoCode !== 'function') {
        this.couponError.set(this.i18n.t('PORTAL.PROMOTIONS.COUPON_ERROR'));
        return;
      }
      const selected = Array.from(this.selectedPlacements());
      const singlePriceId =
        selected.length === 1
          ? (selected[0] === 'main_banner' ? this.mainBannerPrice()?.id : this.whatsHotPrice()?.id)
          : undefined;
      const result = singlePriceId
        ? await this.stripeService.validatePromoCode(code, singlePriceId)
        : await this.stripeService.validatePromoCode(code);
      const cleanPromoId = typeof result?.promoCodeId === 'string' ? result.promoCodeId.trim() : '';
      const targetCurrency = this.primaryCurrency().toLowerCase();
      const hasCurrencyMismatch = Boolean(
        result?.amountOff && result?.currency && result.currency.toLowerCase() !== targetCurrency,
      );
      const hasDiscountEvidence = Boolean(
        (typeof result?.percentOff === 'number' && result.percentOff > 0) ||
          (typeof result?.amountOff === 'number' && result.amountOff > 0),
      );
      if (result?.valid && /^promo_[A-Za-z0-9_]+$/.test(cleanPromoId) && hasDiscountEvidence && !hasCurrencyMismatch) {
        this.promoResult.set({
          ...result,
          promoCodeId: cleanPromoId,
          name: result.name ?? code,
        });
      } else if (result?.valid) {
        this.couponError.set(
          hasCurrencyMismatch
            ? this.i18n.t('PORTAL.PROMOTIONS.COUPON_NOT_APPLICABLE')
            : this.i18n.t('PORTAL.PROMOTIONS.COUPON_ERROR'),
        );
      } else {
        this.couponError.set(this.i18n.t(this.boostCouponErrorKey(result?.code ?? result?.error ?? null)));
      }
    } catch {
      this.couponError.set(this.i18n.t('PORTAL.PROMOTIONS.COUPON_ERROR'));
    } finally {
      this.couponLoading.set(false);
    }
  }

  removePromoCode(): void {
    this.promoResult.set(null);
    this.couponCode.set('');
    this.couponError.set(null);
    if (this.paymentActive()) {
      this.cancelPayment();
    }
  }

  getPayButtonLabel(): string {
    if (this.completedAddons().length > 0 && this.selectedPlacements().size > 0) {
      const remainingType = Array.from(this.selectedPlacements())[0];
      const placementName = remainingType
        ? this.i18n.t(
            remainingType === 'main_banner'
              ? 'PORTAL.PROMOTIONS.MAIN_BANNER_TITLE'
              : 'PORTAL.PROMOTIONS.WHATS_HOT_TITLE'
          )
        : '';
      return this.i18n.t('PORTAL.PROMOTIONS.RETRY_BTN', { placement: placementName });
    }
    if (this.promoResult()?.valid && this.discountedTotalAmount() === 0) {
      return this.i18n.t('PORTAL.PROMOTIONS.ACTIVATE_FREE_BTN');
    }
    const priceStr = this.hasSameCurrency() ? this.formattedTotal() : '';
    return this.i18n.t('PORTAL.PROMOTIONS.PAY_BTN', { price: priceStr });
  }

  getConfirmButtonLabel(): string {
    const type = this.currentMountedType();
    const price = this.currentPlacementPrice();
    if (type && price) {
      const promo = this.promoResult();
      const effectiveAmount = promo?.valid
        ? Math.max(0, price.amount - this.computePlacementDiscount(price.amount, promo))
        : price.amount;
      const formattedPrice = this.formatPrice(effectiveAmount, price.currency);
      const placementName = this.i18n.t(
        type === 'main_banner'
          ? 'PORTAL.PROMOTIONS.MAIN_BANNER_TITLE'
          : 'PORTAL.PROMOTIONS.WHATS_HOT_TITLE'
      );
      return this.i18n.t('PORTAL.PROMOTIONS.PAY_CURRENT_BTN', {
        price: formattedPrice,
        placement: placementName,
      });
    }
    return this.i18n.t('PORTAL.PROMOTIONS.PAY_BTN');
  }

  async proceedToPayment(): Promise<void> {
    const event = this.selectedEvent();
    if (!event) {
      this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_SELECT_EVENT' });
      return;
    }
    if (this.hasNoAreaError()) {
      return;
    }
    if (this.availabilityLoading() || !this.boostAvailability() || this.hasAvailabilityError()) {
      this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_AVAILABILITY' });
      return;
    }
    if (!this.hasSelection()) {
      this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_SELECT_PLACEMENT' });
      return;
    }
    if (this.hasUnappliedCoupon()) {
      this.couponError.set(this.i18n.t('PORTAL.PROMOTIONS.COUPON_UNAPPLIED_HINT'));
      return;
    }

    const user = this.authService.currentUser;
    const providerId = user?.provider_link?.id;
    if (!providerId) {
      this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_SELECT_EVENT' });
      return;
    }

    this.errorDescriptor.set(null);
    // Queue only remaining uncompleted and unconfirmed placements to prevent duplicate charges
    this.pendingQueue = Array.from(this.selectedPlacements()).filter(
      (t) =>
        !this.completedAddons().includes(t) &&
        !this.isPaymentConfirmed(t) &&
        !this.isActivationPending(t)
    );
    if (this.pendingQueue.length === 0) {
      return;
    }
    await this.processQueue(providerId, event.id);
  }

  private async processQueue(providerId: string, eventId: string): Promise<void> {
    if (this.pendingQueue.length === 0) {
      // All selected placements completed successfully
      this.successDescriptor.set({ key: 'PORTAL.PROMOTIONS.SUCCESS_DESC' });
      this.partialSuccessState.set(null);
      this.selectedPlacements.set(new Set());
      this.promoResult.set(null);
      this.couponCode.set('');
      this.couponError.set(null);
      this.completedAddonsByEvent.update((map) => {
        const next = new Map(map);
        next.delete(eventId);
        return next;
      });
      this.cleanupStripe();
      await this.loadData();
      return;
    }

    const type = this.pendingQueue[0];
    if (
      !type ||
      this.isPaymentConfirmed(type) ||
      this.isActivationPending(type) ||
      this.completedAddons().includes(type)
    ) {
      this.pendingQueue.shift();
      await this.processQueue(providerId, eventId);
      return;
    }

    const price = type === 'main_banner' ? this.mainBannerPrice() : this.whatsHotPrice();
    if (!price) {
      this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_PRICE_NOT_FOUND' });
      return;
    }

    const ev = this.events().find((e) => e.id === eventId) ?? this.selectedEvent();
    const areaId = this.getEventAreaId(ev);
    if (!areaId) {
      this.hasNoAreaError.set(true);
      this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_NO_AREA' });
      return;
    }

    this.isProcessingPayment.set(true);

    // Re-check availability at the latest safe frontend point before creating payment
    let latestAvail: BoostAvailability;
    try {
      latestAvail = await this.stripeService.getBoostAvailability(areaId);
      this.boostAvailability.set(latestAvail);
      this.hasAvailabilityError.set(false);
    } catch {
      this.boostAvailability.set(null);
      this.hasAvailabilityError.set(true);
      if (this.completedAddons().length > 0) {
        this.partialSuccessState.set({
          completedTypes: [...this.completedAddons()],
          failedTypes: [...this.pendingQueue],
        });
      }
      this.pendingQueue = [];
      this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_AVAILABILITY' });
      this.cleanupStripe();
      this.isProcessingPayment.set(false);
      return;
    }

    const isSoldOut =
      type === 'main_banner'
        ? latestAvail.mainBanner.count >= latestAvail.mainBanner.limit
        : latestAvail.whatsHot.count >= latestAvail.whatsHot.limit;

    if (isSoldOut) {
      const nextSelection = new Set(this.selectedPlacements());
      nextSelection.delete(type);
      this.selectedPlacements.set(nextSelection);

      if (this.completedAddons().length > 0) {
        this.partialSuccessState.set({
          completedTypes: [...this.completedAddons()],
          failedTypes: [type],
        });
      }

      this.pendingQueue = [];
      this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_AVAILABILITY_CHANGED' });
      this.cleanupStripe();
      this.isProcessingPayment.set(false);
      return;
    }

    try {
      const activePromo = this.promoResult();
      const expectedPlacementAmount = activePromo?.valid
        ? Math.max(0, price.amount - this.computePlacementDiscount(price.amount, activePromo, price.currency))
        : price.amount;
      if (activePromo?.valid && (!activePromo.promoCodeId || !/^promo_[A-Za-z0-9_]+$/.test(activePromo.promoCodeId))) {
        this.promoResult.set(null);
        this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.COUPON_ERROR' });
        this.pendingQueue = [];
        return;
      }
      const promoCodeId = activePromo?.valid ? activePromo.promoCodeId : undefined;
      const result = promoCodeId
        ? await this.stripeService.createAddonPayment(
            price.id,
            type,
            providerId,
            eventId,
            undefined,
            promoCodeId
          )
        : await this.stripeService.createAddonPayment(
            price.id,
            type,
            providerId,
            eventId,
            undefined
          );

      // Hard stop if customer approved a $0 promotional boost but backend returned a chargeable PaymentIntent
      if (activePromo?.valid && expectedPlacementAmount === 0 && !('free' in result && result.free === true)) {
        this.promoResult.set(null);
        this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_UNEXPECTED_CHARGE_FOR_FREE' });
        this.pendingQueue = [];
        return;
      }

      // If 100% coupon / free verified by backend
      if ('free' in result && result.free) {
        if (
          (result as any).clientSecret ||
          (result as any).paymentIntentId ||
          (activePromo !== null && (!promoCodeId || expectedPlacementAmount !== 0))
        ) {
          this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_VERIFICATION_MISMATCH' });
          this.pendingQueue = [];
          return;
        }
        try {
          await this.stripeService.applyAddon(type, undefined, eventId, undefined);
          this.recordPlacementSuccess(type, eventId);
          this.pendingQueue.shift();
          await this.processQueue(providerId, eventId);
          return;
        } catch (freeErr: any) {
          if (String(freeErr?.message || freeErr?.code || '').includes('ADDON_ALREADY_APPLIED')) {
            this.recordPlacementSuccess(type, eventId);
            this.pendingQueue.shift();
            await this.processQueue(providerId, eventId);
            return;
          }
          this.handlePaymentFailure(freeErr);
          return;
        }
      }

      const paidResult = result as { clientSecret: string; paymentIntentId: string };
      const resolvedPiId =
        paidResult.paymentIntentId ||
        (paidResult.clientSecret?.includes('_secret_') ? paidResult.clientSecret.split('_secret_')[0] : null);
      this.currentPaymentIntentId = resolvedPiId;
      this.currentApprovedAmount = expectedPlacementAmount;
      this.currentApprovedCurrency = (price.currency || 'usd').toLowerCase();
      this.currentPriceId = price.id;
      const savedCard = this.selectedSavedMethod();

      if (savedCard && !this.useNewCard()) {
        const { error } = await this.stripeService.confirmWithSavedMethod(
          paidResult.clientSecret,
          savedCard.id
        );
        if (error) {
          this.handlePaymentFailure(error);
          return;
        }

        // Mark payment confirmed BEFORE calling applyAddon
        this.markPaymentConfirmed(type, eventId);

        try {
          await this.stripeService.applyAddon(type, undefined, eventId, undefined);
          this.clearPaymentConfirmed(type, eventId);
          this.recordPlacementSuccess(type, eventId);
          this.pendingQueue.shift();
          await this.processQueue(providerId, eventId);
        } catch (applyErr: any) {
          this.handleActivationFailure(type, eventId, applyErr);
          return;
        }
      } else {
        // Mount PaymentElement for new card
        this.currentMountedType.set(type);
        this.paymentActive.set(true);
        setTimeout(() => this.mountPayment(paidResult.clientSecret), 150);
      }
    } catch (err: any) {
      this.handlePaymentFailure(err);
    } finally {
      this.isProcessingPayment.set(false);
    }
  }

  private async mountPayment(clientSecret: string): Promise<void> {
    try {
      const { stripe, elements } = await this.stripeService.mountPaymentElement(
        clientSecret,
        'boost-payment-element'
      );
      this.stripeInstance = stripe;
      this.stripeElements = elements;
      this.stripeReady.set(true);
    } catch (err: any) {
      this.errorDescriptor.set(this.errorService.toCustomerErrorKey(err, 'load'));
    }
  }

  async confirmInlinePayment(): Promise<void> {
    if (!this.stripeInstance || !this.stripeElements || this.pendingQueue.length === 0) return;

    const event = this.selectedEvent();
    const user = this.authService.currentUser;
    const providerId = user?.provider_link?.id;
    if (!event || !providerId) return;

    this.isProcessingPayment.set(true);
    this.errorDescriptor.set(null);

    const type = this.pendingQueue[0];

    try {
      const returnUrl = this.buildBoostReturnUrl(event.id, type);
      const { error } = await this.stripeInstance.confirmPayment({
        elements: this.stripeElements,
        redirect: 'if_required',
        confirmParams: { return_url: returnUrl },
      });

      if (error) {
        this.handlePaymentFailure(error);
        return;
      }

      // Mark payment confirmed BEFORE calling applyAddon
      this.markPaymentConfirmed(type, event.id);

      try {
        await this.stripeService.applyAddon(type, undefined, event.id, undefined);
        this.clearPaymentConfirmed(type, event.id);
        this.recordPlacementSuccess(type, event.id);
        this.pendingQueue.shift();

        this.cleanupStripe();
        await this.processQueue(providerId, event.id);
      } catch (applyErr: any) {
        this.handleActivationFailure(type, event.id, applyErr);
        return;
      }
    } catch (err: any) {
      if (this.isPaymentConfirmed(type)) {
        this.handleActivationFailure(type, event.id, err);
      } else {
        this.handlePaymentFailure(err);
      }
    } finally {
      this.isProcessingPayment.set(false);
    }
  }

  private recordPlacementSuccess(type: AddonType, eventId: string): void {
    this.completedAddonsByEvent.update((map) => {
      const next = new Map(map);
      const set = new Set(next.get(eventId) ?? []);
      set.add(type);
      next.set(eventId, set);
      return next;
    });

    // Update local event object so UI immediately reflects active boost
    const ev = this.events().find((e) => e.id === eventId);
    if (ev) {
      if (type === 'main_banner') ev.is_main_banner = true;
      if (type === 'whats_hot') ev.is_whats_hot = true;
      this.events.set([...this.events()]);
    }

    // Remove from selected placements so retry cannot charge it again
    const next = new Set(this.selectedPlacements());
    next.delete(type);
    this.selectedPlacements.set(next);
  }

  private handleActivationFailure(type: AddonType, eventId: string, err: any): void {
    // Mark placement in activation pending state for this event
    this.activationPendingByEvent.update((map) => {
      const next = new Map(map);
      const set = new Set(next.get(eventId) ?? []);
      set.add(type);
      next.set(eventId, set);
      return next;
    });
    this.paymentConfirmedByEvent.update((map) => {
      const next = new Map(map);
      const set = new Set(next.get(eventId) ?? []);
      set.add(type);
      next.set(eventId, set);
      return next;
    });
    this.activationPendingDismissedByEvent.update((map) => {
      const next = new Map(map);
      next.delete(eventId);
      return next;
    });

    // Stop automatic processing immediately (do not charge subsequent queued placements)
    this.pendingQueue = [];

    // Remove from selected placements so user cannot pay for it again
    const next = new Set(this.selectedPlacements());
    next.delete(type);
    this.selectedPlacements.set(next);

    // Clear any generic error or partial success descriptors
    this.errorDescriptor.set(null);
    this.partialSuccessState.set(null);

    // Clean up Stripe element
    this.cleanupStripe();
  }

  private handlePaymentFailure(err: any): void {
    if (this.completedAddons().length > 0) {
      this.partialSuccessState.set({
        completedTypes: [...this.completedAddons()],
        failedTypes: [...this.pendingQueue],
      });
    }

    this.errorDescriptor.set(this.errorService.toCustomerErrorKey(err, 'save'));
    this.pendingQueue = [];
    this.cleanupStripe();
  }

  getPlacementState(type: AddonType): 'not_started' | 'payment_confirmed' | 'activation_pending' | 'completed' {
    if (this.completedAddons().includes(type)) return 'completed';
    if (this.isActivationPending(type)) return 'activation_pending';
    if (this.isPaymentConfirmed(type)) return 'payment_confirmed';
    return 'not_started';
  }

  isPaymentConfirmed(type: AddonType): boolean {
    return this.paymentConfirmedTypes().has(type);
  }

  isActivationPending(type: AddonType): boolean {
    return this.activationPendingTypes().has(type);
  }

  clearActivationPending(): void {
    const eventId = this.selectedEventId();
    if (!eventId) return;
    this.activationPendingDismissedByEvent.update((map) => {
      const next = new Map(map);
      next.set(eventId, true);
      return next;
    });
  }

  private markPaymentConfirmed(type: AddonType, eventId: string): void {
    this.paymentConfirmedByEvent.update((map) => {
      const next = new Map(map);
      const set = new Set(next.get(eventId) ?? []);
      set.add(type);
      next.set(eventId, set);
      return next;
    });
  }

  private clearPaymentConfirmed(type: AddonType, eventId: string): void {
    this.paymentConfirmedByEvent.update((map) => {
      const next = new Map(map);
      const set = new Set(next.get(eventId) ?? []);
      set.delete(type);
      next.set(eventId, set);
      return next;
    });
  }

  private static readonly BOOST_3DS_CTX_KEY = 'vamo_boost_3ds_ctx';
  private static readonly PROCESSED_BOOST_3DS_KEY = 'vamo_processed_boost_3ds_intents';

  private readStoredBoostRedirectContext(): any | null {
    try {
      if (typeof sessionStorage !== 'undefined') {
        const raw = sessionStorage.getItem(PromotionsComponent.BOOST_3DS_CTX_KEY);
        return raw ? JSON.parse(raw) : null;
      }
    } catch {
      // Ignore malformed storage
    }
    return null;
  }

  private writeStoredBoostRedirectContext(ctx: Record<string, any>): void {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(PromotionsComponent.BOOST_3DS_CTX_KEY, JSON.stringify(ctx));
      }
    } catch {
      // Ignore storage write errors
    }
  }

  private removeStoredBoostRedirectContext(): void {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(PromotionsComponent.BOOST_3DS_CTX_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }

  private hasProcessedBoostIntent(intentId: string): boolean {
    if (this.processedBoostRedirects.has(intentId)) return true;
    try {
      if (typeof sessionStorage !== 'undefined') {
        const raw = sessionStorage.getItem(PromotionsComponent.PROCESSED_BOOST_3DS_KEY);
        const list: string[] = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) && list.includes(intentId);
      }
    } catch {
      // Ignore storage errors
    }
    return false;
  }

  private markBoostIntentProcessed(intentId: string): void {
    this.processedBoostRedirects.add(intentId);
    try {
      if (typeof sessionStorage !== 'undefined') {
        const raw = sessionStorage.getItem(PromotionsComponent.PROCESSED_BOOST_3DS_KEY);
        const list: string[] = raw ? JSON.parse(raw) : [];
        const next = Array.isArray(list) ? [...new Set([...list, intentId])].slice(-20) : [intentId];
        sessionStorage.setItem(PromotionsComponent.PROCESSED_BOOST_3DS_KEY, JSON.stringify(next));
      }
    } catch {
      // Ignore storage errors
    }
  }

  private buildBoostReturnUrl(eventId: string, type: AddonType): string {
    const user = this.authService.currentUser;
    const providerId = user?.provider_link?.id ?? null;
    const price = type === 'main_banner' ? this.mainBannerPrice() : this.whatsHotPrice();
    const promo = this.promoResult();
    const fallbackAmount = price
      ? (promo?.valid ? Math.max(0, price.amount - this.computePlacementDiscount(price.amount, promo, price.currency)) : price.amount)
      : null;
    if (user?.id && providerId && (this.currentPriceId || price?.id)) {
      this.writeStoredBoostRedirectContext({
        userId: user.id,
        providerId,
        eventId,
        boostType: type,
        priceId: this.currentPriceId ?? price?.id ?? null,
        expectedPaymentIntentId: this.currentPaymentIntentId,
        approvedAmountDue: this.currentApprovedAmount ?? fallbackAmount,
        approvedCurrency: this.currentApprovedCurrency ?? (price?.currency || 'usd').toLowerCase(),
        promoCodeId: promo?.valid ? (promo.promoCodeId ?? null) : null,
        stage: 'auth_pending',
        createdAt: Date.now(),
      });
    }
    if (typeof (this.stripeService as any).buildPortalReturnUrl === 'function') {
      return this.stripeService.buildPortalReturnUrl('/app/promotions', {
        boost_redirect: '1',
      });
    }
    const origin =
      typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
        ? window.location.origin
        : 'https://business.vamo-app.com';
    return `${origin}/app/promotions?boost_redirect=1`;
  }

  private async handleBoostRedirectIfPresent(): Promise<void> {
    if (this.boostRedirectInFlight) return;
    const qMap = this.route.snapshot?.queryParamMap;
    const boostRedirect = qMap?.get('boost_redirect');
    const boostTypeParam = qMap?.get('boost_type');
    const eventIdParam = qMap?.get('eventId');
    const piId = qMap?.get('payment_intent');
    const piSecret = qMap?.get('payment_intent_client_secret');
    const redirectStatus = qMap?.get('redirect_status');

    const hasRedirectUrlParams = Boolean(boostRedirect || piId || piSecret);
    const storedCtx = this.readStoredBoostRedirectContext();
    const isResumingPendingRecovery = Boolean(
      !hasRedirectUrlParams &&
        storedCtx &&
        (storedCtx.stage === 'payment_verified' || storedCtx.stage === 'activation_pending'),
    );

    if (!hasRedirectUrlParams && !isResumingPendingRecovery) return;

    if (hasRedirectUrlParams) {
      try {
        if (typeof this.router?.navigate === 'function') {
          void this.router.navigate([], {
            relativeTo: this.route,
            queryParams: {
              boost_redirect: null,
              boost_type: null,
              payment_intent: null,
              payment_intent_client_secret: null,
              redirect_status: null,
            },
            queryParamsHandling: 'merge',
            replaceUrl: true,
          });
        }
      } catch {
        // Ignore partial router mock errors
      }
    }

    const user = this.authService.currentUser;
    const currentProviderId = user?.provider_link?.id ?? null;
    if (!storedCtx || typeof storedCtx !== 'object' || !user?.id || !currentProviderId) {
      this.redirectRecoveryState.set('verification_failed');
      this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_VERIFICATION_MISMATCH' });
      return;
    }

    // Enforce authenticated business & user binding (block cross-business recovery without deleting other user context)
    if (storedCtx.userId !== user.id || storedCtx.providerId !== currentProviderId) {
      this.redirectRecoveryState.set('verification_failed');
      this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_VERIFICATION_MISMATCH' });
      return;
    }

    const boundEventId = typeof storedCtx.eventId === 'string' ? storedCtx.eventId : null;
    const boundBoostType: AddonType | null =
      storedCtx.boostType === 'main_banner' || storedCtx.boostType === 'whats_hot'
        ? storedCtx.boostType
        : null;
    const expectedPiId =
      typeof storedCtx.expectedPaymentIntentId === 'string' && storedCtx.expectedPaymentIntentId.startsWith('pi_')
        ? storedCtx.expectedPaymentIntentId
        : null;

    // Reject missing context fields, unowned/unpublished target event, or modified URL eventId / boost_type params
    const ownedEvent = boundEventId ? this.publishedEvents().find((e) => e.id === boundEventId) : null;
    if (
      !boundEventId ||
      !boundBoostType ||
      !expectedPiId ||
      !ownedEvent ||
      typeof storedCtx.priceId !== 'string' ||
      typeof storedCtx.approvedAmountDue !== 'number' ||
      typeof storedCtx.approvedCurrency !== 'string' ||
      (eventIdParam && eventIdParam !== boundEventId) ||
      (boostTypeParam && boostTypeParam !== boundBoostType)
    ) {
      this.redirectRecoveryState.set('verification_failed');
      this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_VERIFICATION_MISMATCH' });
      return;
    }

    if (this.hasProcessedBoostIntent(expectedPiId)) {
      this.redirectRecoveryState.set('completed');
      this.removeStoredBoostRedirectContext();
      return;
    }

    this.boostRedirectInFlight = true;
    try {
      // ── STAGE 1: Verify PaymentIntent ID, Status, Amount & Currency ──
      if (!isResumingPendingRecovery && storedCtx.stage === 'auth_pending') {
        const callbackPiId =
          (typeof piId === 'string' && piId.trim() ? piId.trim() : null) ??
          (typeof piSecret === 'string' && piSecret.includes('_secret_') ? piSecret.split('_secret_')[0] : null);
        const secretMatchesExpected = Boolean(
          typeof piSecret === 'string' && piSecret.startsWith(`${expectedPiId}_secret_`),
        );
        if (!callbackPiId || callbackPiId !== expectedPiId || (piSecret && !secretMatchesExpected)) {
          this.redirectRecoveryState.set('verification_failed');
          this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_VERIFICATION_MISMATCH' });
          return;
        }

        if (!piSecret) {
          if (redirectStatus === 'canceled') {
            this.removeStoredBoostRedirectContext();
            this.redirectRecoveryState.set('verification_failed');
            this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_CANCELED' });
            return;
          }
          this.redirectRecoveryState.set('auth_pending');
          this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_STATUS_UNKNOWN' });
          return;
        }

        if (typeof (this.stripeService as any).retrievePaymentIntentStatus !== 'function') {
          this.redirectRecoveryState.set('auth_pending');
          this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_STATUS_UNKNOWN' });
          return;
        }

        let piState: Awaited<ReturnType<StripeService['retrievePaymentIntentStatus']>>;
        try {
          piState = await this.stripeService.retrievePaymentIntentStatus(piSecret);
        } catch {
          this.redirectRecoveryState.set('auth_pending');
          this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_STATUS_UNKNOWN' });
          return;
        }

        if (piState.error || !piState.status) {
          this.redirectRecoveryState.set('auth_pending');
          this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_STATUS_UNKNOWN' });
          return;
        }
        if (piState.id && piState.id !== expectedPiId) {
          this.redirectRecoveryState.set('verification_failed');
          this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_VERIFICATION_MISMATCH' });
          return;
        }
        if (piState.status === 'processing') {
          this.redirectRecoveryState.set('auth_pending');
          this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_STATUS_UNKNOWN' });
          return;
        }
        if (piState.status === 'canceled') {
          this.removeStoredBoostRedirectContext();
          this.redirectRecoveryState.set('verification_failed');
          this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_CANCELED' });
          return;
        }
        if (piState.status !== 'succeeded') {
          this.removeStoredBoostRedirectContext();
          this.redirectRecoveryState.set('verification_failed');
          this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_FAILED' });
          return;
        }

        if (
          typeof piState.amount !== 'number' ||
          piState.amount !== storedCtx.approvedAmountDue ||
          typeof piState.currency !== 'string' ||
          piState.currency.toLowerCase() !== storedCtx.approvedCurrency.toLowerCase()
        ) {
          this.removeStoredBoostRedirectContext();
          this.redirectRecoveryState.set('verification_failed');
          this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_VERIFICATION_MISMATCH' });
          return;
        }

        storedCtx.stage = 'payment_verified';
        this.writeStoredBoostRedirectContext(storedCtx);
        this.redirectRecoveryState.set('payment_verified');
      }

      if (storedCtx.stage !== 'payment_verified' && storedCtx.stage !== 'activation_pending') {
        this.redirectRecoveryState.set('verification_failed');
        this.errorDescriptor.set({ key: 'PORTAL.PROMOTIONS.ERROR_3DS_VERIFICATION_MISMATCH' });
        return;
      }

      // ── STAGE 2: Activate Bound Event Boost Placement ──
      this.selectedEventId.set(boundEventId);
      const alreadyActiveOnEvent =
        boundBoostType === 'main_banner' ? Boolean(ownedEvent.is_main_banner) : Boolean(ownedEvent.is_whats_hot);
      if (alreadyActiveOnEvent) {
        this.markBoostIntentProcessed(expectedPiId);
        this.removeStoredBoostRedirectContext();
        this.redirectRecoveryState.set('completed');
        this.successDescriptor.set({ key: 'PORTAL.PROMOTIONS.SUCCESS_DESC' });
        return;
      }

      this.markPaymentConfirmed(boundBoostType, boundEventId);
      storedCtx.stage = 'activation_pending';
      this.writeStoredBoostRedirectContext(storedCtx);
      this.redirectRecoveryState.set('activation_pending');

      try {
        await this.stripeService.applyAddon(boundBoostType, undefined, boundEventId, undefined);
        this.clearPaymentConfirmed(boundBoostType, boundEventId);
        this.recordPlacementSuccess(boundBoostType, boundEventId);
        this.markBoostIntentProcessed(expectedPiId);
        this.removeStoredBoostRedirectContext();
        this.redirectRecoveryState.set('completed');
        this.successDescriptor.set({ key: 'PORTAL.PROMOTIONS.SUCCESS_DESC' });
      } catch (applyErr: any) {
        if (String(applyErr?.message || applyErr?.code || '').includes('ADDON_ALREADY_APPLIED')) {
          this.clearPaymentConfirmed(boundBoostType, boundEventId);
          this.recordPlacementSuccess(boundBoostType, boundEventId);
          this.markBoostIntentProcessed(expectedPiId);
          this.removeStoredBoostRedirectContext();
          this.redirectRecoveryState.set('completed');
          this.successDescriptor.set({ key: 'PORTAL.PROMOTIONS.SUCCESS_DESC' });
          return;
        }
        // Keep storedCtx at activation_pending (NOT marked completed) so browser refresh can reconcile
        this.handleActivationFailure(boundBoostType, boundEventId, applyErr);
      }
    } finally {
      this.boostRedirectInFlight = false;
    }
  }

  cancelPayment(): void {
    this.cleanupStripe();
    this.pendingQueue = [];
  }

  private cleanupStripe(): void {
    this.paymentActive.set(false);
    this.stripeReady.set(false);
    this.stripeInstance = null;
    this.stripeElements = null;
    this.currentMountedType.set(null);
    this.currentPaymentIntentId = null;
    this.currentApprovedAmount = null;
    this.currentApprovedCurrency = null;
    this.currentPriceId = null;
    this.stripeService.cleanup();
  }

  formatPrice(amount: number, currency: string): string {
    const lang = this.i18n.lang();
    return new Intl.NumberFormat(lang === 'es' ? 'es-DO' : 'en-US', {
      style: 'currency',
      currency: (currency || 'usd').toUpperCase(),
      minimumFractionDigits: 0,
    }).format(amount / 100);
  }

  private normalize(s: string): string {
    return (s || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
  }
}
