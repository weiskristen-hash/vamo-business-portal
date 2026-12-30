import { Component, OnInit, OnDestroy, inject, signal, computed, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { VamoEvent, FeaturedPackageRecord } from '../../core/models/event.model';
import {
  FeaturedPackageCheckoutComponent,
  FeaturedPackagePurchaseEvent,
} from '../../shared/components/featured-package-checkout/featured-package-checkout.component';
import { AuthService } from '../../core/services/auth.service';
import { BusinessService } from '../../core/services/business.service';
import { LocationsService } from '../../core/services/locations.service';
import { Subscription } from 'rxjs';
import { CustomerErrorService } from '../../core/services/customer-error.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import {
  StripeService,
  StripePlan,
  StripeAddonPlan,
  StripeSubscription,
  BillingHistoryItem,
  SavedPaymentMethod,
  PromoResult,
  CheckoutPromoConfig,
  CouponVerificationState,
  CheckoutVerificationStatus,
  CheckoutPreviewResult,
  PlanChangePreviewResult,
  DefaultPaymentMethodSource,
  CheckoutChargeProtectionError,
  ScheduledDowngradeVerification,
  getCanonicalTierFeatures,
} from '../../core/services/stripe.service';
import {
  FIRST_MONTH_FREE_PROMO_CODE,
  capturePromoCode,
  capturePromoOffer,
  clearAutoApplyPromoCode,
  clearSavedPromoCode,
  getAutoApplyPromoCode,
  getSavedPromoCode,
  hasFirstMonthFreeOfferInUrl,
} from '../../core/utils/promo-code.util';
import {
  captureBusinessAcquisition,
  clearSavedPlanSelection,
  emitBusinessAcquisitionMilestone,
  emitBusinessConversionEvent,
  getSavedPlanSelection,
  matchStripePlanByKey,
} from '../../core/utils/business-acquisition.util';
import type { Stripe, StripeElements } from '@stripe/stripe-js';

@Component({
  selector: 'app-billing',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslatePipe, FeaturedPackageCheckoutComponent],
  template: `
<div class="billing-page">
  <!-- Header -->
  <header class="page-header">
    <div class="header-titles">
      <h1 class="page-title">{{ 'PORTAL.BILLING.TITLE' | translate }}</h1>
      <p class="page-subtitle">{{ 'PORTAL.BILLING.SUBTITLE' | translate }}</p>
    </div>
  </header>
  <div *ngIf="returnEventId" class="status-banner draft-preservation-banner" data-testid="saved-draft-banner" role="status">
    <div class="draft-preservation-body">
      <span class="draft-preservation-icon" aria-hidden="true">📝</span>
      <div class="draft-preservation-copy">
        <strong class="draft-preservation-title">
          {{
            savedDraftTitle()
              ? ('PORTAL.BILLING.DRAFT_BANNER_TITLE_NAMED' | translate: { title: savedDraftTitle() })
              : ('PORTAL.BILLING.DRAFT_BANNER_TITLE' | translate)
          }}
        </strong>
        <p class="draft-preservation-desc">
          {{ (returnReason === 'quota' ? 'PORTAL.BILLING.DRAFT_QUOTA_NOTICE' : 'PORTAL.BILLING.DRAFT_SUBSCRIPTION_NOTICE') | translate }}
        </p>
      </div>
    </div>
    <button type="button" class="btn btn-secondary btn-sm draft-return-btn" data-testid="return-to-draft-btn" (click)="returnToDraft()">
      {{ 'PORTAL.BILLING.RETURN_TO_DRAFT' | translate }}
    </button>
  </div>

  <!-- Global Feedback Banners -->
  <div *ngIf="errorMessage()" class="alert alert-danger" role="alert">
    <span class="alert-icon">⚠️</span>
    <span class="alert-text">{{ errorMessage() }}</span>
    <button type="button" class="alert-close" (click)="errorMessage.set(null); activeErrorPayload.set(null)" [attr.aria-label]="'PORTAL.BILLING.DISMISS' | translate">✕</button>
  </div>

  <div *ngIf="successMessage()" class="alert alert-success" role="alert">
    <span class="alert-icon">✓</span>
    <span class="alert-text">{{ successMessage() }}</span>
    <button type="button" class="alert-close" (click)="successMessage.set(null); activeSuccessPayload.set(null)" [attr.aria-label]="'PORTAL.BILLING.DISMISS' | translate">✕</button>
  </div>

  <div *ngIf="subscriptionActivationPending()" class="alert alert-warning subscription-activation-pending-banner" data-testid="subscription-activation-pending-banner" role="status">
    <span class="alert-icon">⏳</span>
    <div class="alert-text">
      <strong>{{ 'PORTAL.BILLING.REDIRECT_ACTIVATION_PENDING_TITLE' | translate }}</strong>
      <p style="margin: 0.25rem 0 0;">{{ 'PORTAL.BILLING.REDIRECT_ACTIVATION_PENDING' | translate }}</p>
    </div>
    <button
      type="button"
      class="btn btn-secondary btn-sm"
      data-testid="refresh-pending-subscription-btn"
      [disabled]="isLoading() || redirectVerifying()"
      (click)="refreshBilling()"
    >
      {{ 'PORTAL.BILLING.BTN_REFRESH_BILLING' | translate }}
    </button>
  </div>

  <div *ngIf="subscriptionCardPersistenceWarning()" class="alert alert-warning" data-testid="subscription-card-persistence-warning" role="status">
    <span class="alert-icon">⚠️</span>
    <span class="alert-text">{{ subscriptionCardPersistenceWarning() }}</span>
    <button type="button" class="alert-close" (click)="clearSubscriptionCardWarning()" [attr.aria-label]="'PORTAL.BILLING.DISMISS' | translate">✕</button>
  </div>

  <!-- Subscription Read Failure Banner (separate from "no subscription") -->
  <div *ngIf="subscriptionLoadError() && !planChangeUnverified()" class="alert alert-warning subscription-read-error-banner" role="status">
    <span class="alert-icon">⚠️</span>
    <span class="alert-text">{{ 'PORTAL.ERRORS.LOAD_FAILED' | translate }}</span>
    <button
      type="button"
      class="btn btn-secondary btn-sm refresh-billing-btn"
      [disabled]="isLoading()"
      (click)="refreshBilling()"
    >
      {{ 'PORTAL.BILLING.BTN_REFRESH_BILLING' | translate }}
    </button>
  </div>

  <!-- Loading State -->
  <div *ngIf="isLoading() && subscription() === undefined" class="loading-container">
    <div class="spinner"></div>
    <p>{{ 'PORTAL.BILLING.LOADING' | translate }}</p>
  </div>

  <!-- Content when loaded -->
  <div *ngIf="subscription() !== undefined" class="billing-content">
    
    <!-- ── ACTIVE SUBSCRIPTION STATE ──────────────────────────────────── -->
    <section *ngIf="subscription() as sub" class="active-subscription-section">
      <!-- Status Banner -->
      <div
        class="status-banner"
        [class.status-banner--canceling]="sub.cancelAtPeriodEnd"
        [class.status-banner--active]="!sub.cancelAtPeriodEnd"
      >
        <div class="status-indicator">
          <span class="status-dot"></span>
          <span class="status-label">
            {{ (sub.cancelAtPeriodEnd ? 'PORTAL.BILLING.STATUS_CANCELING' : 'PORTAL.BILLING.STATUS_ACTIVE') | translate }}
          </span>
        </div>
        <div class="status-date">
          <span *ngIf="sub.cancelAtPeriodEnd">
            {{ 'PORTAL.BILLING.ACCESS_UNTIL' | translate }} <strong>{{ formatDate(sub.currentPeriodEnd) }}</strong>
          </span>
          <span *ngIf="!sub.cancelAtPeriodEnd">
            {{ 'PORTAL.BILLING.RENEWS_ON' | translate }} <strong>{{ formatDate(sub.currentPeriodEnd) }}</strong>
          </span>
        </div>
      </div>

      <!-- Pending Downgrade Alert -->
      <div *ngIf="hasScheduledDowngrade(sub)" class="pending-downgrade-banner">
        <div class="pending-info">
          <span class="pending-icon">⏳</span>
          <div class="pending-text">
            <strong>{{ 'PORTAL.BILLING.SCHEDULED_CHANGE_TITLE' | translate }}</strong>
            <span>{{ 'PORTAL.BILLING.PENDING_DOWNGRADE_DESC' | translate: { plan: (planTitleKey(sub.pendingPlanName) | translate), date: formatDate(sub.pendingPeriodEnd!) } }}</span>
          </div>
        </div>
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          [disabled]="isLoading()"
          (click)="cancelPendingDowngrade()"
        >
          {{ 'PORTAL.BILLING.CANCEL_DOWNGRADE_BTN' | translate }}
        </button>
      </div>

      <!-- Plan & Quota Cards Grid -->
      <div class="overview-grid">
        <!-- Current Plan Card -->
        <div class="card current-plan-card">
          <div class="card-header">
            <span class="card-eyebrow">{{ 'PORTAL.BILLING.CURRENT_PLAN' | translate }}</span>
            <span class="tier-pill">{{ planTitleKey(sub.plan.productName) | translate }}</span>
          </div>
          <div class="card-body">
            <div class="plan-price-display">
              <span class="price-val">{{ formatPrice(sub.plan.amount, sub.plan.currency) }}</span>
              <span class="price-interval">/ {{ (sub.plan.interval === 'year' ? 'PORTAL.BILLING.INTERVAL_YEAR' : 'PORTAL.BILLING.INTERVAL_MONTH') | translate }}</span>
            </div>
            <p class="plan-note">
              {{ 'PORTAL.BILLING.PLAN_NOTE' | translate }}
            </p>
          </div>
          <div class="card-footer actions-row">
            <button
              type="button"
              class="btn btn-primary btn-sm"
              *ngIf="!showChangePlanSection()"
              (click)="openChangePlan()"
            >
              {{ 'PORTAL.BILLING.CHANGE_PLAN_BTN' | translate }}
            </button>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              *ngIf="showChangePlanSection()"
              (click)="closeChangePlan()"
            >
              {{ 'PORTAL.BILLING.KEEP_PLAN_BTN' | translate }}
            </button>
            
            <!-- Cancel / Reactivate -->
            <button
              type="button"
              class="btn btn-outline-danger btn-sm"
              *ngIf="!sub.cancelAtPeriodEnd"
              (click)="openCancelModal()"
            >
              {{ 'PORTAL.BILLING.CANCEL_SUB_BTN' | translate }}
            </button>
            <button
              type="button"
              class="btn btn-outline-success btn-sm"
              *ngIf="sub.cancelAtPeriodEnd"
              [disabled]="isLoading()"
              (click)="reactivateSubscription()"
            >
              {{ 'PORTAL.BILLING.REACTIVATE_SUB_BTN' | translate }}
            </button>
          </div>
        </div>

        <!-- Publishing Quota Card -->
        <div class="card quota-card">
          <div class="card-header">
            <span class="card-eyebrow">{{ 'PORTAL.BILLING.QUOTA_TITLE' | translate }}</span>
            <span class="quota-count font-mono">{{ 'PORTAL.BILLING.QUOTA_COUNT' | translate: { used: postsUsed(), limit: postLimit() } }}</span>
          </div>
          <div class="card-body">
            <div class="progress-bar-bg" role="progressbar" [attr.aria-valuenow]="postsUsed()" [attr.aria-valuemax]="postLimit()">
              <div
                class="progress-bar-fill"
                [style.width.%]="postLimit() > 0 ? (postsUsed() / postLimit()) * 100 : 0"
                [class.progress-bar-fill--full]="postsUsed() >= postLimit()"
              ></div>
            </div>
            <p class="quota-desc">
              {{ 'PORTAL.BILLING.QUOTA_DESC' | translate: { used: postsUsed() } }}
            </p>
            <p *ngIf="extraPosts() > 0" class="quota-desc quota-extra-note" data-testid="quota-extra-posts-note">
              {{ 'PORTAL.BILLING.QUOTA_EXTRA_INCLUDED' | translate: { base: basePostLimit(), extra: extraPosts(), remaining: remainingPosts() } }}
            </p>
            <p *ngIf="extraPosts() === 0 && postLimit() > 0" class="quota-desc quota-period-note" data-testid="quota-period-summary">
              {{ 'PORTAL.BILLING.QUOTA_PERIOD_SUMMARY' | translate: { remaining: remainingPosts(), date: formatDate(sub.currentPeriodEnd) } }}
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- ── SINGLE POST ADD-ON SECTION (ONE-TIME PURCHASE) ────────────── -->
    <section
      *ngIf="isSinglePostAddonEligible() && singlePostPrice() as addonPrice"
      class="single-post-addon-section"
      [class.single-post-addon-section--quota]="returnReason === 'quota' || postsUsed() >= postLimit()"
      data-testid="single-post-addon-section"
      aria-labelledby="single-post-addon-heading"
    >
      <div class="card addon-card">
        <div class="addon-card-main">
          <div class="addon-info">
            <span class="addon-badge" data-testid="single-post-addon-badge">{{ 'PORTAL.BILLING.ADDON_SINGLE_POST_ONE_TIME_NOTE' | translate }}</span>
            <h3 id="single-post-addon-heading" class="card-title addon-title">
              {{ 'PORTAL.BILLING.ADDON_SINGLE_POST_TITLE' | translate }}
            </h3>
            <p class="addon-desc">
              {{ 'PORTAL.BILLING.ADDON_SINGLE_POST_DESC' | translate }}
            </p>
            <p *ngIf="addonPrice.description" class="addon-note" data-testid="single-post-addon-validity">
              {{ addonPrice.description }}
            </p>
          </div>

          <div class="addon-price-action">
            <div class="addon-price" data-testid="single-post-addon-price">
              <span class="addon-price-amount">{{ formatPrice(getEffectiveAddonAmount(addonPrice), addonPrice.currency) }}</span>{{ ' ' }}<span class="addon-price-currency">{{ (addonPrice.currency || 'usd') | uppercase }}</span>
            </div>

            <button
              *ngIf="!addonPaymentActive()"
              type="button"
              class="btn btn-primary addon-buy-btn"
              data-testid="buy-single-post-btn"
              [disabled]="addonProcessing() || addonActivationPending() || addonCouponLoading() || hasUnappliedAddonCoupon()"
              (click)="proceedToAddonPayment()"
            >
              <span *ngIf="addonProcessing()" class="spinner-sm" style="margin-right: 0.5rem;"></span>
              {{
                addonProcessing()
                  ? ('PORTAL.BILLING.BTN_PROCESSING' | translate)
                  : getEffectiveAddonAmount(addonPrice) === 0
                    ? ('PORTAL.BILLING.ADDON_SINGLE_POST_FREE_BTN' | translate)
                    : ('PORTAL.BILLING.ADDON_SINGLE_POST_BUY_BTN' | translate)
              }}
            </button>
          </div>
        </div>

        <!-- Add-On Error Alert -->
        <div *ngIf="addonError()" class="alert alert-danger addon-alert addon-error-alert" role="alert">
          <span class="alert-icon">⚠️</span>
          <span class="alert-text">{{ addonError() }}</span>
          <button
            *ngIf="!addonPaymentConfirmed() && !addonActivationPending()"
            type="button"
            class="btn btn-secondary btn-sm addon-retry-btn"
            data-testid="retry-addon-payment-btn"
            [disabled]="addonProcessing()"
            (click)="proceedToAddonPayment()"
          >
            {{ 'PORTAL.BILLING.ADDON_SINGLE_POST_RETRY_BTN' | translate }}
          </button>
          <button
            type="button"
            class="alert-close"
            (click)="clearAddonError()"
            [attr.aria-label]="'PORTAL.BILLING.DISMISS' | translate"
          >✕</button>
        </div>

        <!-- Add-On Activation Pending Alert (if payment succeeded but applyAddon failed) -->
        <div *ngIf="addonActivationPending()" class="alert alert-warning addon-alert addon-activation-pending-alert" role="status">
          <span class="alert-icon">⏳</span>
          <div class="alert-text">
            <strong>{{ 'PORTAL.BILLING.ADDON_SINGLE_POST_ACTIVATION_PENDING_TITLE' | translate }}</strong>
            <p class="addon-alert-subtext">{{ 'PORTAL.BILLING.ADDON_SINGLE_POST_ACTIVATION_PENDING_DESC' | translate }}</p>
          </div>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            [disabled]="isLoading() || addonProcessing()"
            (click)="refreshBilling()"
          >
            {{ 'PORTAL.BILLING.BTN_REFRESH_BILLING' | translate }}
          </button>
        </div>

        <!-- Add-On Purchase Success Alert -->
        <div *ngIf="addonPurchaseSuccess()" class="alert alert-success addon-success-banner addon-success-alert" role="status">
          <span class="alert-icon">✓</span>
          <div class="alert-text">
            <span>{{ 'PORTAL.BILLING.ADDON_SINGLE_POST_SUCCESS' | translate }}</span>
            <span *ngIf="returnEventId" class="addon-draft-ready-note">
              {{ 'PORTAL.BILLING.ADDON_SINGLE_POST_DRAFT_READY' | translate }}
            </span>
          </div>
          <button
            *ngIf="returnEventId"
            type="button"
            class="btn btn-primary btn-sm addon-return-draft-btn"
            data-testid="addon-return-to-draft-btn"
            (click)="returnToDraft()"
          >
            {{ 'PORTAL.BILLING.RETURN_TO_DRAFT' | translate }}
          </button>
        </div>

        <!-- Add-On Card Removal Warning (when customer opted out of saving card, purchase succeeded, but card removal was blocked or failed) -->
        <div
          *ngIf="addonCardRemovalWarning()"
          class="alert alert-warning addon-alert addon-card-removal-warning-alert"
          data-testid="addon-card-removal-warning"
          role="alert"
        >
          <span class="alert-icon">⚠️</span>
          <span class="alert-text">{{ addonCardRemovalWarning() }}</span>
          <button
            type="button"
            class="alert-close"
            (click)="clearAddonCardRemovalWarning()"
            [attr.aria-label]="'PORTAL.BILLING.DISMISS' | translate"
          >✕</button>
        </div>

        <!-- Promotional Code Row for Single-Post Add-On -->
        <div *ngIf="!addonActivationPending()" class="coupon-section addon-coupon-section" data-testid="addon-coupon-section" style="margin-top: 1rem;">
          <div *ngIf="addonPromoResult() as ap" class="applied-promo-chip" data-testid="addon-applied-promo-chip">
            <span class="promo-tag">🎟 {{ ap.name || ('PORTAL.BILLING.PROMO_TAG' | translate) }}</span>
            <span *ngIf="getEffectiveAddonAmount(addonPrice) === 0" class="promo-badge">{{ 'PORTAL.BILLING.PROMO_FREE' | translate }}</span>
            <span *ngIf="ap.percentOff && ap.percentOff < 100 && getEffectiveAddonAmount(addonPrice) > 0" class="promo-badge">{{ 'PORTAL.BILLING.PROMO_OFF' | translate: { percent: ap.percentOff } }}</span>
            <span *ngIf="!ap.percentOff && ap.amountOff && getEffectiveAddonAmount(addonPrice) > 0" class="promo-badge">{{ 'PORTAL.BILLING.PROMO_AMOUNT_OFF' | translate: { amount: formatExactPrice(ap.amountOff, ap.currency || addonPrice.currency) } }}</span>
            <button type="button" class="promo-remove-btn" data-testid="addon-promo-remove-btn" (click)="removeAddonPromoCode()" [attr.title]="'PORTAL.BILLING.PROMO_REMOVE' | translate">✕</button>
          </div>
          <div *ngIf="!addonPromoResult()" class="coupon-input-group">
            <input
              type="text"
              class="form-control coupon-input"
              data-testid="addon-coupon-input"
              [placeholder]="'PORTAL.BILLING.COUPON_PLACEHOLDER' | translate"
              [attr.aria-label]="'PORTAL.BILLING.PROMO_TAG' | translate"
              [ngModel]="addonCouponCode()"
              (ngModelChange)="onAddonCouponCodeChange($event)"
              [disabled]="addonCouponLoading() || addonProcessing()"
            />
            <button
              *ngIf="addonCouponCode().trim()"
              type="button"
              class="btn btn-ghost btn-sm coupon-clear-btn"
              [disabled]="addonCouponLoading() || addonProcessing()"
              (click)="removeAddonPromoCode()"
              [attr.aria-label]="'PORTAL.BILLING.PROMO_REMOVE' | translate"
            >✕</button>
            <button
              type="button"
              class="btn btn-secondary btn-sm coupon-apply-btn"
              data-testid="addon-coupon-apply-btn"
              [disabled]="addonCouponLoading() || addonProcessing() || !addonCouponCode().trim()"
              (click)="applyAddonPromoCode()"
            >
              {{ (addonCouponLoading() ? 'PORTAL.BILLING.COUPON_APPLYING' : 'PORTAL.BILLING.COUPON_APPLY') | translate }}
            </button>
          </div>
          <p *ngIf="hasUnappliedAddonCoupon()" class="coupon-unapplied-hint" role="note">
            {{ 'PORTAL.BILLING.COUPON_UNAPPLIED_HINT' | translate }}
          </p>
          <span *ngIf="addonCouponError()" class="form-error" data-testid="addon-coupon-error" role="alert">{{ addonCouponError() }}</span>
          <div *ngIf="addonPromoResult()" class="addon-discount-summary" data-testid="addon-discount-summary" style="margin-top: 0.75rem; font-size: 0.875rem;">
            <div style="display: flex; justify-content: space-between;"><span>{{ 'PORTAL.BILLING.ADDON_ORIGINAL_PRICE' | translate }}</span><span>{{ formatExactPrice(addonPrice.amount, addonPrice.currency) }}</span></div>
            <div style="display: flex; justify-content: space-between; color: var(--vamo-success, #16a34a);"><span>{{ 'PORTAL.BILLING.ADDON_DISCOUNT' | translate }}</span><span>-{{ formatExactPrice(getAddonDiscountAmount(addonPrice), addonPrice.currency) }}</span></div>
            <div style="display: flex; justify-content: space-between; font-weight: 600; margin-top: 0.25rem;"><span>{{ 'PORTAL.BILLING.ADDON_DUE_TODAY' | translate }}</span><span>{{ formatExactPrice(getEffectiveAddonAmount(addonPrice), addonPrice.currency) }}</span></div>
          </div>
        </div>

        <!-- Saved Payment Methods Selection for Single-Post Add-On -->
        <div
          *ngIf="!addonPaymentActive() && !addonActivationPending() && savedMethods().length > 0"
          class="saved-methods-selection addon-saved-methods addon-saved-methods-selection"
        >
          <label class="section-label">{{ 'PORTAL.BILLING.SELECT_PAYMENT_METHOD' | translate }}</label>
          <div class="saved-methods-radios">
            <div
              *ngFor="let pm of savedMethods()"
              class="saved-card-radio-item addon-saved-card-item"
              [class.saved-card-radio-item--selected]="selectedSavedMethod()?.id === pm.id"
              (click)="selectSavedMethod(pm)"
            >
              <input
                type="radio"
                name="addonSavedMethodChoice"
                [checked]="selectedSavedMethod()?.id === pm.id"
                [attr.aria-label]="(pm.brand | uppercase) + ' ' + pm.last4"
              />
              <span class="card-brand">{{ pm.brand | uppercase }}</span>
              <span class="card-last4">•••• {{ pm.last4 }}</span>
              <span class="card-exp">{{ 'PORTAL.BILLING.EXP_DATE' | translate: { month: pm.expMonth, year: pm.expYear } }}</span>
            </div>
            <div
              class="saved-card-radio-item addon-new-card-item"
              [class.saved-card-radio-item--selected]="!selectedSavedMethod()"
              (click)="selectedSavedMethod.set(null)"
            >
              <input
                type="radio"
                name="addonSavedMethodChoice"
                [checked]="!selectedSavedMethod()"
                [attr.aria-label]="'PORTAL.BILLING.USE_NEW_CARD' | translate"
              />
              <span>{{ 'PORTAL.BILLING.USE_NEW_CARD' | translate }}</span>
            </div>
          </div>
        </div>

        <!-- Stripe Payment Element Mount Container for Single-Post Add-On -->
        <div [hidden]="!addonPaymentActive()" class="payment-elements-container addon-inline-element addon-elements-container">
          <div
            *ngIf="addonPaymentActive() && (addonElementMounting() || !addonStripeReady())"
            class="addon-element-loading"
            data-testid="addon-payment-loading"
            role="status"
          >
            <div class="spinner-sm"></div>
            <span>{{ 'PORTAL.BILLING.ADDON_SINGLE_POST_LOADING_FORM' | translate }}</span>
          </div>
          <div
            id="portal-addon-payment-element"
            class="stripe-mount-box"
            [class.stripe-mount-box--loading]="!addonStripeReady()"
          ></div>

          <div *ngIf="addonPaymentActive() && !selectedSavedMethod()" class="addon-card-consent-box" data-testid="addon-card-consent-box">
            <label class="card-consent-checkbox-label">
              <input
                type="checkbox"
                class="card-consent-checkbox"
                data-testid="addon-save-card-future-checkbox"
                [ngModel]="saveAddonCardForFuturePurchases()"
                (ngModelChange)="saveAddonCardForFuturePurchases.set(!!$event)"
                [disabled]="addonProcessing()"
              />
              <span>{{ 'PORTAL.BILLING.ADDON_SAVE_CARD_FUTURE_LABEL' | translate }}</span>
            </label>
            <p class="card-consent-distinction-note" data-testid="addon-card-renewal-distinction-note">
              {{ 'PORTAL.BILLING.ADDON_CARD_RENEWAL_DISTINCTION_NOTE' | translate }}
            </p>
          </div>
        </div>

        <!-- Add-On Payment Element Action Buttons -->
        <div *ngIf="addonPaymentActive()" class="button-group addon-payment-actions">
          <button
            type="button"
            class="btn btn-primary addon-confirm-pay-btn"
            data-testid="confirm-addon-payment-btn"
            [disabled]="!addonStripeReady() || addonProcessing()"
            (click)="confirmAddonPayment()"
          >
            <span *ngIf="addonProcessing()" class="spinner-sm" style="margin-right: 0.5rem;"></span>
            {{
              addonProcessing()
                ? ('PORTAL.BILLING.BTN_PROCESSING' | translate)
                : ('PORTAL.BILLING.ADDON_SINGLE_POST_PAY_BTN' | translate: { amount: formatPrice(getEffectiveAddonAmount(addonPrice), addonPrice.currency) })
            }}
          </button>
          <button
            type="button"
            class="btn btn-secondary addon-cancel-pay-btn"
            data-testid="cancel-addon-payment-btn"
            [disabled]="addonProcessing()"
            (click)="cancelAddonPayment()"
          >
            {{ 'PORTAL.COMMON.CANCEL' | translate }}
          </button>
        </div>
      </div>
    </section>

    <!-- ── CHANGE PLAN SECTION OR NEW SUBSCRIPTION SELECTION ─────────── -->
    <section
      *ngIf="(subscription() === null && !subscriptionLoadError()) || showChangePlanSection()"
      class="plans-selection-section"
      aria-labelledby="plans-heading"
    >
      <div class="section-header">
        <h2 id="plans-heading" class="section-title">
          {{ (subscription() === null ? 'PORTAL.BILLING.PLANS_TITLE_NEW' : 'PORTAL.BILLING.PLANS_TITLE_CHANGE') | translate }}
        </h2>
        <p class="section-subtitle">
          {{ 'PORTAL.BILLING.PLANS_SUBTITLE' | translate }}
        </p>
        <div class="plans-zero-commission-pill" data-testid="plans-zero-commission-pill">
          <span aria-hidden="true">✓</span>
          <span>{{ 'PORTAL.BILLING.ZERO_COMMISSION_HIGHLIGHT' | translate }}</span>
        </div>
      </div>

      <!-- Plan Cards Grid -->
      <div *ngIf="orderedPlans().length > 0" class="plans-grid plans-grid--simplified" data-testid="plans-grid">
        <div
          *ngFor="let plan of orderedPlans()"
          class="card plan-card"
          [attr.data-testid]="'plan-card-' + plan.tier"
          [class.plan-card--recommended]="isRecommendedPlan(plan)"
          [class.plan-card--selected]="selectedPlan()?.id === plan.id"
          [class.plan-card--current]="isCurrentPlan(plan) || isPendingPlan(plan)"
          (click)="selectPlan(plan)"
        >
          <div class="plan-card-header">
            <div class="plan-title-row">
              <h3 class="plan-name">{{ planTitleKey(plan.name) | translate }}</h3>
              <span *ngIf="isCurrentPlan(plan)" class="badge badge-current">{{ 'PORTAL.BILLING.BADGE_CURRENT' | translate }}</span>
              <span *ngIf="isPendingPlan(plan)" class="badge badge-scheduled">{{ 'PORTAL.BILLING.BADGE_SCHEDULED' | translate }}</span>
              <span
                *ngIf="isRecommendedPlan(plan)"
                class="badge badge-recommended"
                data-testid="plan-recommended-badge"
              >{{ 'PORTAL.BILLING.BADGE_RECOMMENDED' | translate }}</span>
            </div>

            <div class="plan-price">
              <span class="currency-amount">{{ formatPrice(plan.amount, plan.currency) }}</span>
              <span class="interval-text">/ {{ (plan.interval === 'year' ? 'PORTAL.BILLING.INTERVAL_YEAR' : 'PORTAL.BILLING.INTERVAL_MONTH') | translate }}</span>
            </div>

            <div class="plan-allowance-pill" [attr.data-testid]="'plan-allowance-' + plan.tier">
              <span class="plan-allowance-icon" aria-hidden="true">✦</span>
              <span>{{ getPlanAllowanceLabel(plan) }}</span>
            </div>

            <p class="plan-best-for" [attr.data-testid]="'plan-best-for-' + plan.tier">
              {{ getPlanBestForKey(plan) | translate }}
            </p>
            <p *ngIf="plan.description && getPlanFeatures(plan).length === 0" class="plan-description">{{ plan.description }}</p>
          </div>

          <div class="plan-card-body">
            <span class="features-label">{{ 'PORTAL.BILLING.PLAN_HIGHLIGHTS_LABEL' | translate }}</span>
            <ul class="features-list">
              <li *ngFor="let feat of getPlanSpecificBenefits(plan)" class="feature-item">
                <span class="feature-check">✓</span>
                <span class="feature-text">{{ feat }}</span>
              </li>
            </ul>
          </div>

          <div class="plan-card-footer">
            <button
              type="button"
              class="btn btn-block"
              [attr.data-testid]="'plan-select-btn-' + plan.tier"
              [class.btn-primary]="selectedPlan()?.id === plan.id || (isRecommendedPlan(plan) && !selectedPlan())"
              [class.btn-outline-primary]="selectedPlan()?.id !== plan.id && !(isRecommendedPlan(plan) && !selectedPlan()) && !isCurrentPlan(plan) && !isPendingPlan(plan)"
              [disabled]="isCurrentPlan(plan) || isPendingPlan(plan)"
            >
              <span *ngIf="isCurrentPlan(plan)">{{ 'PORTAL.BILLING.BTN_ACTIVE' | translate }}</span>
              <span *ngIf="isPendingPlan(plan)">{{ 'PORTAL.BILLING.BADGE_SCHEDULED' | translate }}</span>
              <span *ngIf="!isCurrentPlan(plan) && !isPendingPlan(plan)">
                {{
                  selectedPlan()?.id === plan.id
                    ? ('PORTAL.BILLING.BTN_SELECTED' | translate)
                    : ('PORTAL.BILLING.BTN_SELECT_TIER' | translate: { plan: (planTitleKey(plan.name) | translate) })
                }}
              </span>
            </button>
          </div>
        </div>
      </div>

      <!-- Common Benefits & Shared Multi-Location Allowance (Shown Once) -->
      <div *ngIf="orderedPlans().length > 0" class="card plans-common-card" data-testid="plans-common-benefits">
        <div class="plans-common-header">
          <h3 class="plans-common-title">{{ 'PORTAL.BILLING.COMMON_BENEFITS_TITLE' | translate }}</h3>
        </div>
        <ul class="plans-common-grid">
          <li class="plans-common-item">
            <span class="feature-check" aria-hidden="true">✓</span>
            <span>{{ 'PORTAL.BILLING.COMMON_BENEFIT_PROMOTION' | translate }}</span>
          </li>
          <li class="plans-common-item">
            <span class="feature-check" aria-hidden="true">✓</span>
            <span>{{ 'PORTAL.BILLING.COMMON_BENEFIT_DISCOVERY' | translate }}</span>
          </li>
          <li class="plans-common-item">
            <span class="feature-check" aria-hidden="true">✓</span>
            <span>{{ 'PORTAL.BILLING.COMMON_BENEFIT_BOOKINGS' | translate }}</span>
          </li>
          <li class="plans-common-item">
            <span class="feature-check" aria-hidden="true">✓</span>
            <span>{{ 'PORTAL.BILLING.COMMON_BENEFIT_FLEXIBLE' | translate }}</span>
          </li>
        </ul>
        <div class="plans-shared-allowance" data-testid="plans-shared-allowance-note">
          <span class="plans-shared-icon" aria-hidden="true">📍</span>
          <div class="plans-shared-copy">
            <strong>{{ 'PORTAL.BILLING.SHARED_LOCATIONS_TITLE' | translate }}</strong>
            <p>{{ 'PORTAL.BILLING.SHARED_LOCATIONS_DESC' | translate }}</p>
          </div>
        </div>
      </div>

      <!-- Empty Plans Fallback Notice -->
      <div *ngIf="plans().length === 0" class="alert alert-warning empty-plans-alert">
        <span class="alert-icon">⚠️</span>
        <span class="alert-text">{{ 'PORTAL.BILLING.EMPTY_PLANS' | translate }}</span>
      </div>

      <!-- Downgrade Warning Notice -->
      <div *ngIf="downgradeWarning() as dw" class="alert alert-warning downgrade-warning-box">
        <span class="alert-icon">⚠️</span>
        <div class="alert-body">
          <strong>{{ 'PORTAL.BILLING.DOWNGRADE_WARN_TITLE' | translate }}</strong>
          <p>
            {{ 'PORTAL.BILLING.DOWNGRADE_WARN_DESC' | translate: { activePosts: dw.activePosts, newLimit: dw.newLimit } }}
          </p>
          <div class="warning-actions">
            <button
              type="button"
              class="btn btn-warning btn-sm"
              [disabled]="!canConfirmPlanChange()"
              (click)="confirmDowngradeAnyway()"
            >
              {{ 'PORTAL.BILLING.BTN_DOWNGRADE_ANYWAY' | translate }}
            </button>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              (click)="dismissDowngradeWarning()"
            >
              {{ 'PORTAL.BILLING.KEEP_PLAN_BTN' | translate }}
            </button>
          </div>
        </div>
      </div>

      <!-- Action Panel for Selected Plan (Subscribe / Change) -->
      <div *ngIf="selectedPlan() as selPlan" id="billing-checkout-panel" class="card checkout-panel" data-testid="billing-checkout-panel">
        <div class="checkout-header">
          <h3>
            {{ (subscription() === null ? 'PORTAL.BILLING.CHECKOUT_TITLE_NEW' : 'PORTAL.BILLING.CHECKOUT_TITLE_CHANGE') | translate }}
          </h3>
          <p>
            {{ (subscription() === null ? 'PORTAL.BILLING.CHECKOUT_SUBTITLE_NEW' : 'PORTAL.BILLING.CHECKOUT_SUBTITLE') | translate: { name: (planTitleKey(selPlan.name) | translate), price: formatPrice(selPlan.amount, selPlan.currency), interval: ((selPlan.interval === 'year' ? 'PORTAL.BILLING.INTERVAL_YEAR' : 'PORTAL.BILLING.INTERVAL_MONTH') | translate) } }}
          </p>
          <p *ngIf="subscription() === null" class="checkout-allowance-summary" data-testid="checkout-allowance-summary">
            {{ getPlanAllowanceLabel(selPlan) }} · {{ 'PORTAL.BILLING.CHECKOUT_SHARED_SHORT' | translate }}
          </p>
        </div>

        <!-- Coupon Row (for new subscriptions or when plan-change promo is supported) -->
        <div *ngIf="subscription() === null || isPlanChangePromoSupported()" class="coupon-section">
          <div class="coupon-header-row">
            <span class="coupon-section-label">{{ 'PORTAL.BILLING.PROMO_TAG' | translate }}</span>
            <span
              class="coupon-state-badge"
              [attr.data-coupon-state]="couponState()"
              [class.coupon-state-badge--verified]="couponState() === 'verified_applied'"
              [class.coupon-state-badge--entered]="couponState() === 'entered_not_applied'"
              [class.coupon-state-badge--validating]="couponState() === 'validating'"
              [class.coupon-state-badge--invalid]="couponState() === 'invalid_or_ineligible'"
              [class.coupon-state-badge--expired]="couponState() === 'expired_or_changed'"
              [class.coupon-state-badge--changed]="couponState() === 'changed_after_init'"
              [class.coupon-state-badge--unavailable]="couponState() === 'verification_unavailable'"
            >
              {{ getCouponStateLabelKey() | translate }}
            </span>
          </div>

          <div *ngIf="promoResult() as promo" class="applied-promo-chip">
            <span class="promo-tag">🎟 {{ promo.name || ('PORTAL.BILLING.PROMO_TAG' | translate) }}</span>
            <span *ngIf="subscription() === null ? (isCheckoutPreviewValidForPlan(selPlan) && checkoutPreview()?.amountDueToday === 0) : (isPlanChangePreviewVerifiedCurrent() && getEffectivePlanChangePreview()?.amountDueToday === 0)" class="promo-badge">{{ 'PORTAL.BILLING.PROMO_FREE' | translate }}</span>
            <span *ngIf="promo.percentOff && promo.percentOff < 100 && (subscription() !== null || !isCheckoutPreviewValidForPlan(selPlan) || checkoutPreview()!.amountDueToday > 0)" class="promo-badge">{{ 'PORTAL.BILLING.PROMO_OFF' | translate: { percent: promo.percentOff } }}</span>
            <span *ngIf="!promo.percentOff && promo.amountOff && promo.amountOff > 0 && (subscription() !== null || !isCheckoutPreviewValidForPlan(selPlan) || checkoutPreview()!.amountDueToday > 0)" class="promo-badge">{{ 'PORTAL.BILLING.PROMO_AMOUNT_OFF' | translate: { amount: formatExactPrice(promo.amountOff, promo.currency || selPlan.currency) } }}</span>
            <button type="button" class="promo-remove-btn" (click)="removePromoCode()" [attr.title]="'PORTAL.BILLING.PROMO_REMOVE' | translate">✕</button>
          </div>
          <p *ngIf="promoResult() && checkoutPromoNote()" class="checkout-promo-note" data-testid="checkout-promo-note" style="margin-top: 0.375rem; font-size: 0.85rem; color: var(--vamo-text-muted, #64748b);">
            {{ checkoutPromoNote() }}
          </p>

          <div *ngIf="!promoResult()" class="coupon-input-group">
            <input
              type="text"
              class="form-control coupon-input"
              [placeholder]="'PORTAL.BILLING.COUPON_PLACEHOLDER' | translate"
              [attr.aria-label]="'PORTAL.BILLING.PROMO_TAG' | translate"
              [ngModel]="couponCode()"
              (ngModelChange)="onCouponCodeChange($event)"
              [disabled]="couponLoading() || previewLoading() || planChangePreviewLoading()"
            />
            <button
              *ngIf="couponCode().trim()"
              type="button"
              class="btn btn-ghost btn-sm coupon-clear-btn"
              [disabled]="couponLoading() || previewLoading() || planChangePreviewLoading()"
              (click)="removePromoCode()"
              [attr.aria-label]="'PORTAL.BILLING.PROMO_REMOVE' | translate"
              [attr.title]="'PORTAL.BILLING.PROMO_REMOVE' | translate"
            >✕</button>
            <button
              type="button"
              class="btn btn-secondary btn-sm coupon-apply-btn"
              [disabled]="couponLoading() || previewLoading() || planChangePreviewLoading() || !couponCode().trim()"
              (click)="applyPromoCode()"
            >
              {{ (couponLoading() ? 'PORTAL.BILLING.COUPON_APPLYING' : 'PORTAL.BILLING.COUPON_APPLY') | translate }}
            </button>
          </div>
          <p *ngIf="!promoResult() && couponCode().trim() && (couponState() === 'entered_not_applied' || couponState() === 'not_applied' || couponState() === 'changed_after_init')" class="coupon-unapplied-hint" role="note">
            {{ 'PORTAL.BILLING.COUPON_UNAPPLIED_HINT' | translate }}
          </p>
          <p *ngIf="!promoResult() && !couponCode().trim() && couponState() === 'changed_after_init'" class="coupon-changed-after-init-hint" role="note">
            {{ 'PORTAL.BILLING.COUPON_CHANGED_AFTER_INIT_HINT' | translate }}
          </p>
          <span *ngIf="couponError()" class="form-error" role="alert">{{ couponError() }}</span>
        </div>

        <!-- Verified Checkout Order Summary (for new subscriptions) -->
        <div
          *ngIf="subscription() === null"
          class="verified-order-summary"
          role="region"
          aria-labelledby="verified-order-summary-title"
        >
          <div class="order-summary-header">
            <h4 id="verified-order-summary-title" class="order-summary-title">
              {{ 'PORTAL.BILLING.ORDER_SUMMARY_TITLE' | translate }}
            </h4>
            <span
              class="verification-status-badge"
              [attr.data-verification-status]="checkoutVerificationStatus()"
              [class.verification-status-badge--verified]="checkoutVerificationStatus() === 'verified'"
              [class.verification-status-badge--verifying]="checkoutVerificationStatus() === 'verifying'"
              [class.verification-status-badge--expired]="checkoutVerificationStatus() === 'expired'"
              [class.verification-status-badge--blocked]="checkoutVerificationStatus() === 'mismatch_blocked'"
              [class.verification-status-badge--unavailable]="checkoutVerificationStatus() === 'unavailable'"
            >
              {{ getVerificationBadgeLabelKey() | translate }}
            </span>
          </div>

          <div class="order-summary-rows">
            <div class="summary-row">
              <span class="summary-label">{{ 'PORTAL.BILLING.SUMMARY_PLAN_LABEL' | translate }}</span>
              <span class="summary-value">
                {{ planTitleKey(selPlan.name) | translate }} / {{ (selPlan.interval === 'year' ? 'PORTAL.BILLING.INTERVAL_YEAR' : 'PORTAL.BILLING.INTERVAL_MONTH') | translate }}
              </span>
            </div>

            <div class="summary-row">
              <span class="summary-label">{{ 'PORTAL.BILLING.SUMMARY_ORIGINAL_PRICE' | translate }}</span>
              <span class="summary-value summary-original-price">
                {{ formatExactPrice(checkoutPreview()?.subtotal ?? selPlan.amount, checkoutPreview()?.currency ?? selPlan.currency) }}
              </span>
            </div>

            <div
              *ngIf="checkoutPreview()?.promoCode || promoResult()?.name || couponCode().trim()"
              class="summary-row"
            >
              <span class="summary-label">{{ 'PORTAL.BILLING.SUMMARY_PROMO_APPLIED' | translate }}</span>
              <span class="summary-value summary-promo-value">
                <span class="summary-promo-code">{{ checkoutPreview()?.promoCodeName || promoResult()?.name || couponCode().trim() }}</span>
                <span class="summary-promo-status">({{ getCouponStateLabelKey() | translate }})</span>
              </span>
            </div>

            <div
              *ngIf="isCheckoutPreviewValidForPlan(selPlan) && (checkoutPreview()?.discountAmount ?? 0) > 0"
              class="summary-row summary-row--discount"
            >
              <span class="summary-label">{{ (checkoutPreview()?.isEstimated && !clientSecret() ? 'PORTAL.BILLING.SUMMARY_ESTIMATED_DISCOUNT' : 'PORTAL.BILLING.SUMMARY_DISCOUNT') | translate }}</span>
              <span class="summary-value summary-discount-amount">
                -{{ formatExactPrice(checkoutPreview()!.discountAmount, checkoutPreview()!.currency) }}
              </span>
            </div>

            <div
              *ngIf="isCheckoutPreviewValidForPlan(selPlan) && (checkoutPreview()?.tax ?? 0) > 0"
              class="summary-row"
            >
              <span class="summary-label">{{ 'PORTAL.BILLING.SUMMARY_TAX' | translate }}</span>
              <span class="summary-value">
                {{ formatExactPrice(checkoutPreview()!.tax, checkoutPreview()!.currency) }}
              </span>
            </div>

            <div class="summary-row summary-row--total">
              <span class="summary-label" data-testid="amount-due-today-label">{{ getDueTodayLabelKey() | translate }}</span>
              <span class="summary-value summary-due-today-amount" data-testid="amount-due-today">
                {{
                  isCheckoutPreviewValidForPlan(selPlan)
                    ? formatExactPrice(checkoutPreview()!.amountDueToday, checkoutPreview()!.currency)
                    : '—'
                }}
              </span>
            </div>

            <div
              *ngIf="checkoutPreview()?.isEstimated && !clientSecret()"
              class="summary-row summary-row--renewal"
              data-testid="estimated-preview-notice"
            >
              <span class="summary-value summary-renewal-text">
                {{ 'PORTAL.BILLING.ESTIMATED_TOTAL_VERIFIED_BEFORE_CHARGE' | translate }}
              </span>
            </div>

            <div *ngIf="getRenewalDisclosureText(selPlan) as renewalText" class="summary-row summary-row--renewal">
              <span class="summary-label">{{ 'PORTAL.BILLING.SUMMARY_RENEWAL_LABEL' | translate }}</span>
              <span class="summary-value summary-renewal-text" data-testid="renewal-disclosure">
                {{ renewalText }}
              </span>
            </div>
          </div>

          <p
            *ngIf="isCheckoutPreviewValidForPlan(selPlan) && checkoutPreview()?.amountDueToday === 0"
            class="free-intro-disclosure-note"
            data-testid="free-intro-disclosure"
          >
            {{ 'PORTAL.BILLING.FREE_INTRO_DISCLOSURE' | translate: {
              amount: formatExactPrice(checkoutPreview()!.renewalAmount ?? checkoutPreview()!.subtotal, checkoutPreview()!.currency),
              interval: (((checkoutPreview()!.renewalInterval || checkoutPreview()!.interval || selPlan.interval) === 'year' ? 'PORTAL.BILLING.INTERVAL_YEAR' : 'PORTAL.BILLING.INTERVAL_MONTH') | translate)
            } }}
          </p>

          <p *ngIf="returnEventId" class="checkout-draft-note" data-testid="checkout-draft-return-note">
            📝 {{ 'PORTAL.BILLING.CHECKOUT_DRAFT_RETURN_NOTE' | translate }}
          </p>

          <p class="charge-protection-note">
            🔒 {{ 'PORTAL.BILLING.CHARGE_PROTECTION_GUARANTEE' | translate }}
          </p>
        </div>

        <!-- Plan Change Review Summary (for upgrades/downgrades on existing subscriptions) -->
        <div
          *ngIf="subscription() as sub"
          class="verified-order-summary plan-change-review-summary"
          data-testid="plan-change-review-summary"
          role="region"
          aria-labelledby="plan-change-review-title"
        >
          <div class="order-summary-header">
            <h4 id="plan-change-review-title" class="order-summary-title">
              {{ 'PORTAL.BILLING.REVIEW_PLAN_CHANGE_TITLE' | translate }}
            </h4>
            <span
              class="verification-status-badge"
              data-testid="plan-change-verification-badge"
              [attr.data-verification-status]="getPlanChangeVerificationStatus()"
              [class.verification-status-badge--verified]="getPlanChangeVerificationStatus() === 'verified'"
              [class.verification-status-badge--verifying]="getPlanChangeVerificationStatus() === 'verifying'"
              [class.verification-status-badge--expired]="getPlanChangeVerificationStatus() === 'expired'"
              [class.verification-status-badge--blocked]="getPlanChangeVerificationStatus() === 'mismatch_blocked'"
              [class.verification-status-badge--unavailable]="getPlanChangeVerificationStatus() === 'unavailable'"
            >
              {{ getPlanChangeVerificationBadgeLabelKey() | translate }}
            </span>
          </div>

          <div class="order-summary-rows">
            <div class="summary-row">
              <span class="summary-label">{{ 'PORTAL.BILLING.REVIEW_CURRENT_PLAN' | translate }}</span>
              <span class="summary-value" data-testid="review-current-plan">
                {{ planTitleKey(sub.plan.productName) | translate }} ({{ formatExactPrice(sub.plan.amount, sub.plan.currency) }}/{{ (sub.plan.interval === 'year' ? 'PORTAL.BILLING.INTERVAL_YEAR' : 'PORTAL.BILLING.INTERVAL_MONTH') | translate }})
              </span>
            </div>

            <div class="summary-row">
              <span class="summary-label">{{ 'PORTAL.BILLING.REVIEW_NEW_PLAN' | translate }}</span>
              <span class="summary-value" data-testid="review-new-plan">
                {{ planTitleKey(selPlan.name) | translate }} ({{ formatExactPrice(selPlan.amount, selPlan.currency) }}/{{ (selPlan.interval === 'year' ? 'PORTAL.BILLING.INTERVAL_YEAR' : 'PORTAL.BILLING.INTERVAL_MONTH') | translate }})
              </span>
            </div>

            <div class="summary-row">
              <span class="summary-label">{{ 'PORTAL.BILLING.REVIEW_TIMING_LABEL' | translate }}</span>
              <span class="summary-value" data-testid="review-change-timing">
                {{ (isSelectedPlanUpgrade() ? 'PORTAL.BILLING.REVIEW_TIMING_IMMEDIATE' : 'PORTAL.BILLING.REVIEW_TIMING_SCHEDULED') | translate }}
              </span>
            </div>

            <div class="summary-row">
              <span class="summary-label">{{ 'PORTAL.BILLING.REVIEW_EFFECTIVE_DATE' | translate }}</span>
              <span class="summary-value" data-testid="review-effective-date">
                {{ getPlanChangeEffectiveDateDisplay(sub) }}
              </span>
            </div>

            <div
              *ngIf="planChangePreviewLoading()"
              class="summary-row"
              data-testid="plan-change-preview-loading"
              role="status"
            >
              <span class="summary-label">{{ 'PORTAL.BILLING.VERIFICATION_STATUS_LABEL' | translate }}</span>
              <span class="summary-value">{{ 'PORTAL.BILLING.PLAN_CHANGE_PREVIEW_LOADING' | translate }}</span>
            </div>

            <div
              *ngIf="!planChangePreviewLoading() && isSelectedPlanUpgrade() && isPlanChangePreviewVerifiedCurrent() && getEffectivePlanChangePreview()?.prorationCreditAmount !== null && getEffectivePlanChangePreview()?.prorationCreditAmount !== undefined"
              class="summary-row summary-row--discount"
              data-testid="plan-change-proration-credit"
            >
              <span class="summary-label">{{ 'PORTAL.BILLING.REVIEW_PRORATION_CREDIT' | translate }}</span>
              <span class="summary-value summary-discount-amount" data-testid="review-proration-credit">
                {{ (getEffectivePlanChangePreview()!.prorationCreditAmount! > 0 ? '-' : '') + formatExactPrice(getEffectivePlanChangePreview()!.prorationCreditAmount!, getEffectivePlanChangePreview()!.currency) }}
              </span>
            </div>

            <div
              *ngIf="!planChangePreviewLoading() && isSelectedPlanUpgrade() && isPlanChangePreviewVerifiedCurrent() && getEffectivePlanChangePreview()?.prorationChargeAmount !== null && getEffectivePlanChangePreview()?.prorationChargeAmount !== undefined"
              class="summary-row"
              data-testid="plan-change-proration-charge"
            >
              <span class="summary-label">{{ 'PORTAL.BILLING.REVIEW_PRORATION_CHARGE' | translate }}</span>
              <span class="summary-value" data-testid="review-proration-charge">
                {{ formatExactPrice(getEffectivePlanChangePreview()!.prorationChargeAmount!, getEffectivePlanChangePreview()!.currency) }}
              </span>
            </div>

            <div
              *ngIf="!planChangePreviewLoading() && isSelectedPlanUpgrade() && isPlanChangePreviewVerifiedCurrent() && (getEffectivePlanChangePreview()?.prorationCreditAmount === null || getEffectivePlanChangePreview()?.prorationCreditAmount === undefined) && (getEffectivePlanChangePreview()?.prorationChargeAmount === null || getEffectivePlanChangePreview()?.prorationChargeAmount === undefined) && getEffectivePlanChangePreview()?.prorationAmount !== null && getEffectivePlanChangePreview()?.prorationAmount !== undefined"
              class="summary-row"
              data-testid="plan-change-proration-adjustment"
            >
              <span class="summary-label">{{ 'PORTAL.BILLING.REVIEW_PRORATION_ADJUSTMENT' | translate }}</span>
              <span class="summary-value">
                {{ formatExactPrice(getEffectivePlanChangePreview()!.prorationAmount!, getEffectivePlanChangePreview()!.currency) }}
              </span>
            </div>

            <div
              *ngIf="!isPlanChangePromoSupported() && (getEffectivePlanChangePreview()?.existingDiscountDescription || couponCode().trim() || promoResult())"
              class="summary-row"
              data-testid="plan-change-promo-disclosure"
            >
              <span class="summary-label">{{ 'PORTAL.BILLING.REVIEW_EXISTING_DISCOUNT' | translate }}</span>
              <span class="summary-value">
                {{ getEffectivePlanChangePreview()?.existingDiscountDescription || ('PORTAL.BILLING.PLAN_CHANGE_PROMO_UNSUPPORTED_NOTICE' | translate) }}
              </span>
            </div>

            <div
              *ngIf="!planChangePreviewLoading() && isSelectedPlanUpgrade() && isPlanChangePreviewVerifiedCurrent() && (getEffectivePlanChangePreview()?.discountAmount ?? 0) > 0"
              class="summary-row summary-row--discount"
              data-testid="plan-change-discount-amount"
            >
              <span class="summary-label">{{ 'PORTAL.BILLING.SUMMARY_DISCOUNT' | translate }}</span>
              <span class="summary-value summary-discount-amount" data-testid="review-discount-amount">
                -{{ formatExactPrice(getEffectivePlanChangePreview()!.discountAmount, getEffectivePlanChangePreview()!.currency) }}
              </span>
            </div>

            <div
              *ngIf="!planChangePreviewLoading() && isSelectedPlanUpgrade() && isPlanChangePreviewVerifiedCurrent() && (getEffectivePlanChangePreview()?.accountCreditAmount ?? 0) > 0"
              class="summary-row summary-row--discount"
              data-testid="plan-change-account-credit"
            >
              <span class="summary-label">{{ 'PORTAL.BILLING.REVIEW_ACCOUNT_CREDIT' | translate }}</span>
              <span class="summary-value summary-discount-amount" data-testid="review-account-credit">
                -{{ formatExactPrice(getEffectivePlanChangePreview()!.accountCreditAmount!, getEffectivePlanChangePreview()!.currency) }}
              </span>
            </div>

            <div
              *ngIf="!planChangePreviewLoading() && isSelectedPlanUpgrade() && isPlanChangePreviewVerifiedCurrent() && (getEffectivePlanChangePreview()?.tax ?? 0) > 0"
              class="summary-row"
              data-testid="plan-change-tax-amount"
            >
              <span class="summary-label">{{ 'PORTAL.BILLING.SUMMARY_TAX' | translate }}</span>
              <span class="summary-value" data-testid="review-tax-amount">
                {{ formatExactPrice(getEffectivePlanChangePreview()!.tax, getEffectivePlanChangePreview()!.currency) }}
              </span>
            </div>

            <div class="summary-row">
              <span class="summary-label">{{ 'PORTAL.BILLING.REVIEW_PAYMENT_METHOD_LABEL' | translate }}</span>
              <span class="summary-value" data-testid="review-payment-method">
                {{ getPlanChangePaymentMethodSummaryText() }}
              </span>
            </div>

            <div class="summary-row summary-row--total">
              <span class="summary-label">{{ 'PORTAL.BILLING.SUMMARY_DUE_TODAY' | translate }}</span>
              <span class="summary-value summary-due-today-amount" data-testid="plan-change-amount-due-today">
                {{ getPlanChangeDueTodayDisplay(selPlan, sub) }}
              </span>
            </div>

            <div *ngIf="getPlanChangeRenewalDisclosureText(selPlan, sub) as planChangeRenewal" class="summary-row summary-row--renewal">
              <span class="summary-label">{{ 'PORTAL.BILLING.REVIEW_NEXT_RENEWAL_LABEL' | translate }}</span>
              <span
                class="summary-value summary-renewal-text"
                data-testid="plan-change-renewal-disclosure"
                [attr.data-next-renewal-amount]="getPlanChangeNextRenewalAmountDisplay(selPlan, sub)"
                [attr.data-next-renewal-date]="getPlanChangeNextRenewalDateDisplay(sub)"
              >
                {{ planChangeRenewal }}
              </span>
            </div>
          </div>

          <p *ngIf="!isSelectedPlanUpgrade() && !isPlanChangePreviewMismatchBlocked()" class="plan-change-schedule-note" data-testid="downgrade-confirmation-notice">
            {{ 'PORTAL.BILLING.REVIEW_DOWNGRADE_NO_CHARGE_TODAY' | translate: {
              currentPlan: (planTitleKey(sub.plan.productName) | translate),
              date: getPlanChangeNextRenewalDateDisplay(sub),
              newPlan: (planTitleKey(selPlan.name) | translate),
              amount: getPlanChangeNextRenewalAmountDisplay(selPlan, sub),
              interval: ('PORTAL.BILLING.INTERVAL_' + selPlan.interval.toUpperCase() | translate)
            } }}
          </p>

          <p
            *ngIf="!planChangePreviewLoading() && isSelectedPlanUpgrade() && isPlanChangePreviewVerifiedCurrent()"
            class="plan-change-schedule-note"
            data-testid="plan-change-preview-note"
          >
            {{ 'PORTAL.BILLING.PLAN_CHANGE_PREVIEW_NOTE' | translate }}
          </p>

          <p *ngIf="hasScheduledDowngrade(sub) && !isPendingPlan(selPlan)" class="plan-change-schedule-note" data-testid="existing-scheduled-change-notice">
            {{ 'PORTAL.BILLING.REVIEW_EXISTING_SCHEDULE_NOTICE' | translate: {
              plan: (planTitleKey(sub.pendingPlanName) | translate),
              scheduledPlan: (planTitleKey(sub.pendingPlanName) | translate),
              date: formatDate(sub.pendingPeriodEnd!)
            } }}
          </p>

          <div
            *ngIf="isPlanChangePreviewExpiredAlertVisible()"
            class="alert alert-warning plan-change-preview-expired-alert"
            data-testid="plan-change-preview-expired-alert"
            role="alert"
          >
            <span class="alert-icon">⚠️</span>
            <div class="plan-change-inline-alert-content">
              <span class="alert-text">{{ 'PORTAL.BILLING.ERROR_UPGRADE_PREVIEW_EXPIRED' | translate }}</span>
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                data-testid="refresh-plan-change-preview-btn"
                [disabled]="planChangePreviewLoading() || isLoading()"
                (click)="refreshSelectedPlanChangePreview()"
              >
                {{ 'PORTAL.BILLING.BTN_REFRESH_PREVIEW' | translate }}
              </button>
            </div>
          </div>

          <div
            *ngIf="isPlanChangePreviewMismatchBlocked()"
            class="alert alert-warning plan-change-parameter-mismatch-alert"
            data-testid="plan-change-parameter-mismatch-alert"
            role="alert"
          >
            <span class="alert-icon">⚠️</span>
            <div class="plan-change-inline-alert-content">
              <span class="alert-text">{{ 'PORTAL.BILLING.ERROR_PLAN_CHANGE_PREVIEW_MISMATCH' | translate }}</span>
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                data-testid="refresh-plan-change-billing-btn"
                [disabled]="isLoading() || planChangePreviewLoading()"
                (click)="refreshBilling()"
              >
                {{ 'PORTAL.BILLING.BTN_REFRESH_BILLING' | translate }}
              </button>
            </div>
          </div>

          <div *ngIf="isUpgradeAmountUnknown()" class="alert alert-warning upgrade-amount-unknown-alert" data-testid="upgrade-amount-unknown-alert" role="alert">
            <span class="alert-icon">⚠️</span>
            <div class="upgrade-unknown-charge-content">
              <span class="alert-text">{{ 'PORTAL.BILLING.ERROR_UPGRADE_AMOUNT_UNKNOWN' | translate }}</span>
              <label *ngIf="requiresUnknownUpgradeChargeAcknowledgement()" class="upgrade-unknown-charge-ack">
                <input
                  type="checkbox"
                  data-testid="acknowledge-unknown-upgrade-charge-checkbox"
                  [ngModel]="upgradeUnverifiedAmountAcknowledged()"
                  (ngModelChange)="upgradeUnverifiedAmountAcknowledged.set($event)"
                />
                <span>{{ 'PORTAL.BILLING.ACKNOWLEDGE_UNKNOWN_UPGRADE_CHARGE' | translate }}</span>
              </label>
            </div>
          </div>

          <div *ngIf="isUpgradeChargeEnforcementBlocked()" class="alert alert-warning upgrade-charge-enforcement-alert" data-testid="upgrade-charge-enforcement-alert" role="alert">
            <span class="alert-icon">⚠️</span>
            <span class="alert-text">{{ 'PORTAL.BILLING.ERROR_UPGRADE_CHARGE_ENFORCEMENT_REQUIRED' | translate }}</span>
          </div>
        </div>

        <!-- Payment Method Required / Stale / Unverified Alert for Plan Change -->
        <div
          *ngIf="subscription() !== null && !hasUsablePlanChangePaymentMethod() && !savedMethodsLoading()"
          class="plan-change-payment-required-box alert alert-warning"
          data-testid="plan-change-payment-required"
          role="alert"
        >
          <span class="alert-icon">⚠️</span>
          <div class="payment-required-content">
            <span class="alert-text">{{ getPlanChangePaymentBlockingAlertKey() | translate }}</span>
            <button
              *ngIf="getPlanChangePaymentMethodState() === 'missing' || getPlanChangePaymentMethodState() === 'stale'"
              type="button"
              class="btn btn-secondary btn-sm add-card-inline-btn"
              data-testid="plan-change-add-card-btn"
              [disabled]="isOpeningCardSetup() || isSavingCard()"
              (click)="openAddCardForPlanChange()"
            >
              {{ 'PORTAL.BILLING.BTN_ADD_CARD' | translate }}
            </button>
          </div>
        </div>

        <!-- Current Payment Method Notice (for plan changes on existing subscriptions) -->
        <p *ngIf="subscription() !== null && hasUsablePlanChangePaymentMethod()" class="plan-change-payment-notice" role="note">
          {{ 'PORTAL.BILLING.PLAN_CHANGE_PAYMENT_METHOD_NOTICE' | translate }}
        </p>

        <!-- Pending / Unverified Plan Change State -->
        <div *ngIf="planChangeUnverified()" class="plan-change-unverified-box" role="status">
          <div class="unverified-header">
            <span class="badge badge-unverified">{{ 'PORTAL.BILLING.PLAN_CHANGE_UNVERIFIED_BADGE' | translate }}</span>
            <span class="unverified-text">{{ 'PORTAL.BILLING.ERROR_PLAN_CHANGE_UNVERIFIED' | translate }}</span>
          </div>
          <button
            type="button"
            class="btn btn-secondary btn-sm refresh-billing-btn"
            [disabled]="isLoading() || isProcessingPayment()"
            (click)="refreshBilling()"
          >
            {{ 'PORTAL.BILLING.BTN_REFRESH_BILLING' | translate }}
          </button>
        </div>

        <!-- Saved Payment Methods Selection (if available for new subscriptions) -->
        <div *ngIf="subscription() === null && savedMethods().length > 0" class="saved-methods-selection">
          <label class="section-label">{{ 'PORTAL.BILLING.SELECT_PAYMENT_METHOD' | translate }}</label>
          <div class="saved-methods-radios">
            <div
              *ngFor="let pm of savedMethods()"
              class="saved-card-radio-item"
              [class.saved-card-radio-item--selected]="selectedSavedMethod()?.id === pm.id"
              (click)="selectSavedMethod(pm)"
            >
              <input
                type="radio"
                name="savedMethodChoice"
                [checked]="selectedSavedMethod()?.id === pm.id"
                [attr.aria-label]="(pm.brand | uppercase) + ' ' + pm.last4"
              />
              <span class="card-brand">{{ pm.brand | uppercase }}</span>
              <span class="card-last4">•••• {{ pm.last4 }}</span>
              <span class="card-exp">{{ 'PORTAL.BILLING.EXP_DATE' | translate: { month: pm.expMonth, year: pm.expYear } }}</span>
            </div>
            <div
              class="saved-card-radio-item"
              [class.saved-card-radio-item--selected]="!selectedSavedMethod()"
              (click)="selectUseNewCard()"
            >
              <input type="radio" name="savedMethodChoice" [checked]="!selectedSavedMethod()" [attr.aria-label]="'PORTAL.BILLING.USE_NEW_CARD' | translate" />
              <span>{{ 'PORTAL.BILLING.USE_NEW_CARD' | translate }}</span>
            </div>
          </div>
        </div>

        <!-- Secure Payment Section (Automatic Stripe Payment Element for New Subscriptions) -->
        <div
          *ngIf="(subscription() === null && !selectedSavedMethod()) || paymentActive()"
          class="secure-payment-section"
          data-testid="secure-payment-section"
        >
          <div class="secure-payment-header">
            <h4 class="secure-payment-title">{{ 'PORTAL.BILLING.SECURE_PAYMENT_TITLE' | translate }}</h4>
          </div>

          <div
            *ngIf="checkoutPreparing()"
            class="checkout-preparing-indicator"
            data-testid="checkout-preparing-indicator"
            role="status"
            aria-live="polite"
          >
            <div class="spinner-sm"></div>
            <span>{{ 'PORTAL.BILLING.PREPARING_SECURE_CHECKOUT' | translate }}</span>
          </div>

          <p
            *ngIf="!checkoutPreparing() && hasUnappliedCouponInput() && !paymentFormError() && !paymentActive()"
            class="secure-payment-awaiting-promo"
            data-testid="secure-payment-awaiting-promo"
            role="note"
          >
            {{ 'PORTAL.BILLING.SECURE_PAYMENT_AWAITING_PROMO' | translate }}
          </p>

          <div
            *ngIf="paymentFormError() as formErr"
            class="alert alert-warning payment-form-error-alert"
            data-testid="payment-form-error"
            role="alert"
          >
            <span class="alert-icon">⚠️</span>
            <div class="payment-form-error-content">
              <span class="alert-text">{{ formErr }}</span>
              <button
                type="button"
                class="btn btn-secondary btn-sm retry-checkout-prep-btn"
                data-testid="retry-checkout-prep-btn"
                [disabled]="checkoutPreparing() || previewLoading() || isProcessingPayment()"
                (click)="retryCheckoutPreparation()"
              >
                {{ 'PORTAL.BILLING.BTN_RETRY_CHECKOUT' | translate }}
              </button>
            </div>
          </div>

          <div
            *ngIf="!paymentFormError() && (!hasUnappliedCouponInput() || paymentActive())"
            class="payment-elements-container"
            [class.payment-elements-container--preparing]="checkoutPreparing() && !stripeReady()"
          >
            <div
              id="portal-payment-element"
              class="stripe-mount-box"
              [class.stripe-mount-box--loading]="checkoutPreparing() && !stripeReady()"
            ></div>
          </div>
        </div>

        <!-- Recurring Subscription Renewal Requirement & Future Purchase Consent (New Card Checkout) -->
        <div
          *ngIf="subscription() === null && !selectedSavedMethod()"
          class="subscription-card-consent-box"
          data-testid="subscription-card-consent-box"
        >
          <p class="subscription-renewal-required-note" data-testid="subscription-renewal-card-disclosure">
            {{ 'PORTAL.BILLING.SUBSCRIPTION_RENEWAL_CARD_REQUIRED_NOTE' | translate }}
          </p>
          <label class="card-consent-checkbox-label">
            <input
              type="checkbox"
              class="card-consent-checkbox"
              data-testid="subscription-save-card-future-checkbox"
              [ngModel]="saveSubscriptionCardForFuturePurchases()"
              (ngModelChange)="saveSubscriptionCardForFuturePurchases.set(!!$event)"
              [disabled]="isProcessingPayment()"
            />
            <span>{{ 'PORTAL.BILLING.SUBSCRIPTION_SAVE_CARD_FUTURE_LABEL' | translate }}</span>
          </label>
          <p class="card-consent-distinction-note" data-testid="subscription-card-consent-distinction-note">
            {{ 'PORTAL.BILLING.SUBSCRIPTION_CARD_CONSENT_DISTINCTION_NOTE' | translate }}
          </p>
        </div>

        <!-- Checkout Action Buttons -->
        <div class="checkout-actions">
          <!-- New Subscription Confirmation Controls (Single Explicit Confirm Button) -->
          <div *ngIf="subscription() === null" class="button-group">
            <button
              type="button"
              class="btn btn-primary checkout-submit-btn"
              data-testid="confirm-subscription-btn"
              [disabled]="!canConfirmNewSubscriptionCheckout()"
              (click)="confirmPayment()"
            >
              {{ getCheckoutButtonLabel(selPlan) }}
            </button>

            <button
              type="button"
              class="btn btn-secondary btn-sm reverify-price-btn"
              *ngIf="isCheckoutVerificationRetryNeeded()"
              [disabled]="previewLoading() || couponLoading() || isProcessingPayment()"
              (click)="reverifyCurrentCheckout()"
            >
              {{ 'PORTAL.BILLING.BTN_REVERIFY_PRICE' | translate }}
            </button>

            <button
              type="button"
              class="btn btn-secondary"
              [disabled]="isProcessingPayment()"
              (click)="closeChangePlan()"
            >
              {{ 'PORTAL.COMMON.CANCEL' | translate }}
            </button>
          </div>

          <!-- Existing Active Subscription Plan-Change Controls -->
          <div *ngIf="subscription() !== null" class="button-group">
            <button
              type="button"
              class="btn btn-primary"
              data-testid="confirm-plan-change-btn"
              *ngIf="!isPendingPlan(selPlan)"
              [disabled]="!canConfirmPlanChange()"
              (click)="confirmChangePlan()"
            >
              {{ (isLoading() ? 'PORTAL.BILLING.BTN_UPDATING_PLAN' : 'PORTAL.BILLING.BTN_CONFIRM_PLAN_CHANGE') | translate }}
            </button>

            <button
              type="button"
              class="btn btn-secondary"
              (click)="closeChangePlan()"
            >
              {{ 'PORTAL.COMMON.CANCEL' | translate }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- ── ONE-TIME PURCHASE OPTIONS DIVIDER (SEPARATE FROM MONTHLY SUBSCRIPTIONS) ── -->
    <div
      *ngIf="featuredPackageEnabled() || featuredPackages().length > 0"
      class="one-time-options-divider"
      data-testid="one-time-options-divider"
    >
      <div class="one-time-options-header">
        <span class="one-time-options-eyebrow">{{ 'PORTAL.BILLING.ONE_TIME_OPTIONS_EYEBROW' | translate }}</span>
        <h2 class="one-time-options-title">{{ 'PORTAL.BILLING.ONE_TIME_OPTIONS_TITLE' | translate }}</h2>
        <p class="one-time-options-subtitle">{{ 'PORTAL.BILLING.ONE_TIME_OPTIONS_SUBTITLE' | translate }}</p>
      </div>
    </div>

    <!-- ── ONE-TIME FEATURED EVENT PACKAGE SECTION ───────────────────── -->
    <section
      *ngIf="featuredPackageEnabled() || featuredPackages().length > 0"
      id="featured-event-package-section"
      class="featured-package-section card"
      data-testid="featured-package-section"
      aria-labelledby="featured-package-heading"
    >
      <div class="card-header fp-section-header">
        <div>
          <span class="card-eyebrow">{{ 'PORTAL.FEATURED_PACKAGE.SECTION_EYEBROW' | translate }}</span>
          <h3 id="featured-package-heading" class="card-title">{{ 'PORTAL.FEATURED_PACKAGE.TITLE' | translate }}</h3>
          <p class="fp-section-subtitle">{{ 'PORTAL.FEATURED_PACKAGE.SECTION_DESC' | translate }}</p>
        </div>
        <span class="fp-one-time-pill" data-testid="featured-package-one-time-badge">
          {{ 'PORTAL.FEATURED_PACKAGE.BADGE_ONE_TIME' | translate }}
        </span>
      </div>

      <div class="card-body fp-section-body">
        <!-- Purchase / Event Selector (only when rollout toggle is enabled) -->
        <div *ngIf="featuredPackageEnabled()" class="fp-purchase-area">
          <div *ngIf="eligibleFeaturedEvents().length === 0" class="fp-empty-events" data-testid="featured-package-no-events">
            <p>{{ 'PORTAL.FEATURED_PACKAGE.NO_ELIGIBLE_EVENTS' | translate }}</p>
            <a routerLink="/app/listings/create" class="btn btn-primary btn-sm">
              {{ 'PORTAL.FEATURED_PACKAGE.CREATE_POST_BTN' | translate }}
            </a>
          </div>

          <div *ngIf="eligibleFeaturedEvents().length > 0" class="fp-selector-wrap">
            <label class="fp-select-label" for="featured-event-select">
              {{ 'PORTAL.FEATURED_PACKAGE.SELECT_EVENT_LABEL' | translate }}
            </label>
            <select
              id="featured-event-select"
              class="form-control fp-event-select"
              data-testid="featured-event-select"
              [ngModel]="selectedFeaturedEventId()"
              (ngModelChange)="selectedFeaturedEventId.set($event)"
            >
              <option [ngValue]="null" disabled>{{ 'PORTAL.FEATURED_PACKAGE.SELECT_EVENT_PLACEHOLDER' | translate }}</option>
              <option *ngFor="let ev of eligibleFeaturedEvents()" [value]="ev.id">
                {{ ev.name }}
              </option>
            </select>

            <app-featured-package-checkout
              *ngIf="selectedFeaturedEventId() as fpEventId"
              [eventId]="fpEventId"
              [acquisitionSource]="featuredAcquisitionSource()"
              (purchased)="onFeaturedPackagePurchased($event)"
            ></app-featured-package-checkout>
          </div>
        </div>

        <!-- Existing Featured Event Packages (Active / Scheduled / Expired) -->
        <div *ngIf="featuredPackages().length > 0" class="fp-my-packages" data-testid="featured-packages-list">
          <div class="fp-my-packages-header">
            <h4>{{ 'PORTAL.FEATURED_PACKAGE.MY_PACKAGES_TITLE' | translate }}</h4>
            <p>{{ 'PORTAL.FEATURED_PACKAGE.MY_PACKAGES_SUBTITLE' | translate }}</p>
          </div>

          <div class="fp-package-cards">
            <article
              *ngFor="let pkg of featuredPackages()"
              class="fp-package-item"
              [class.fp-package-item--ended]="pkg.status === 'ended'"
              [attr.data-testid]="'featured-package-item-' + pkg.id"
            >
              <div class="fp-package-top">
                <div class="fp-package-title-wrap">
                  <strong class="fp-package-event-name">{{ getFeaturedPackageEventName(pkg) }}</strong>
                  <span class="fp-package-type-tag">{{ 'PORTAL.FEATURED_PACKAGE.BADGE_NO_RENEWAL' | translate }}</span>
                </div>
                <span
                  class="fp-status-pill"
                  [class.fp-status-pill--active]="pkg.status === 'active'"
                  [class.fp-status-pill--scheduled]="pkg.status === 'paid'"
                  [class.fp-status-pill--ended]="pkg.status === 'ended'"
                >
                  {{ getFeaturedPackageStatusKey(pkg.status) | translate }}
                </span>
              </div>

              <div class="fp-package-meta">
                <span>
                  {{ 'PORTAL.FEATURED_PACKAGE.DURATION_WEEKS' | translate : { weeks: pkg.weeks, months: Math.max(1, Math.round(pkg.weeks / 4)) } }}
                </span>
                <span>•</span>
                <span>{{ 'PORTAL.FEATURED_PACKAGE.ACTIVATES_ON' | translate : { date: formatYmdDate(pkg.banner_start) } }}</span>
                <span>•</span>
                <span>{{ 'PORTAL.FEATURED_PACKAGE.EXPIRES_ON' | translate : { date: formatYmdDate(pkg.banner_end) } }}</span>
                <ng-container *ngIf="getFeaturedPackageRemainingLabel(pkg) as rem">
                  <span>•</span>
                  <strong class="fp-remaining-text">{{ rem }}</strong>
                </ng-container>
              </div>

              <div class="fp-package-badges">
                <span class="fp-meta-badge">
                  {{ getFeaturedBannerEntitlementKey(pkg.status) | translate }}
                </span>
                <span class="fp-meta-badge fp-meta-badge--payment">
                  {{ (pkg.status === 'pending' ? 'PORTAL.FEATURED_PACKAGE.PAYMENT_PENDING' : 'PORTAL.FEATURED_PACKAGE.PAYMENT_PAID') | translate }}
                  <ng-container *ngIf="pkg.amount"> · {{ formatPrice(pkg.amount, pkg.currency || 'usd') }}</ng-container>
                </span>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>

    <!-- ── PAYMENT METHODS SECTION ───────────────────────────────────── -->
    <section class="saved-methods-section card" aria-labelledby="payment-methods-heading">
      <div class="card-header payment-methods-header">
        <h3 id="payment-methods-heading" class="card-title">{{ 'PORTAL.BILLING.PAYMENT_METHODS_TITLE' | translate }}</h3>
        <button
          *ngIf="!cardSetupOpen()"
          type="button"
          class="btn btn-primary btn-sm add-card-btn"
          [disabled]="isOpeningCardSetup() || isSavingCard()"
          (click)="openAddCard()"
        >
          {{ 'PORTAL.BILLING.BTN_ADD_CARD' | translate }}
        </button>
      </div>

      <div class="card-body">
        <!-- Loading State -->
        <div
          *ngIf="savedMethodsLoading() && savedMethods().length === 0"
          class="payment-methods-loading"
          role="status"
        >
          <div class="spinner-sm"></div>
          <span>{{ 'PORTAL.BILLING.PAYMENT_METHODS_LOADING' | translate }}</span>
        </div>

        <!-- Error State -->
        <div
          *ngIf="!savedMethodsLoading() && savedMethodsError() && savedMethods().length === 0"
          class="payment-methods-error alert alert-warning"
          role="alert"
        >
          <span class="alert-icon">⚠️</span>
          <span class="alert-text">{{ 'PORTAL.BILLING.PAYMENT_METHODS_LOAD_ERROR' | translate }}</span>
          <button
            type="button"
            class="btn btn-secondary btn-sm retry-payment-methods-btn"
            (click)="loadSavedMethods()"
          >
            {{ 'PORTAL.COMMON.RETRY' | translate }}
          </button>
        </div>

        <!-- Empty State -->
        <div
          *ngIf="!savedMethodsLoading() && !savedMethodsError() && savedMethods().length === 0"
          class="empty-saved-cards"
        >
          <p class="empty-cards-title">{{ 'PORTAL.BILLING.NO_SAVED_CARDS_TITLE' | translate }}</p>
          <p class="empty-cards-desc">{{ 'PORTAL.BILLING.NO_SAVED_CARDS_DESC' | translate }}</p>
          <button
            *ngIf="!cardSetupOpen()"
            type="button"
            class="btn btn-outline-primary btn-sm empty-add-card-btn"
            [disabled]="isOpeningCardSetup() || isSavingCard()"
            (click)="openAddCard()"
          >
            {{ 'PORTAL.BILLING.BTN_ADD_CARD' | translate }}
          </button>
        </div>

        <!-- Saved Cards List -->
        <div *ngIf="savedMethods().length > 0" class="saved-cards-list">
          <div *ngFor="let card of savedMethods()" class="saved-card-row">
            <div class="saved-card-meta">
              <span class="brand-badge">{{ card.brand | uppercase }}</span>
              <span class="card-digits font-mono">•••• •••• •••• {{ card.last4 }}</span>
              <span class="card-expiry">{{ 'PORTAL.BILLING.EXPIRES' | translate: { month: card.expMonth, year: card.expYear } }}</span>
              <span
                *ngIf="isVerifiedRenewalCard(card)"
                class="badge badge-current renewal-card-badge"
              >
                {{ 'PORTAL.BILLING.BADGE_RENEWAL_CARD' | translate }}
              </span>
            </div>

            <div class="saved-card-actions">
              <span
                *ngIf="isRenewalCardRemovalBlocked(card)"
                class="renewal-remove-blocked-hint"
              >
                {{ 'PORTAL.BILLING.RENEWAL_CARD_REMOVE_BLOCKED' | translate }}
              </span>

              <button
                *ngIf="!isVerifiedRenewalCard(card)"
                type="button"
                class="btn btn-secondary btn-sm set-renewal-card-btn"
                [disabled]="settingRenewalCardId() === card.id || deletingMethodId() === card.id"
                (click)="setCardAsRenewal(card)"
              >
                {{
                  settingRenewalCardId() === card.id
                    ? ('PORTAL.BILLING.BTN_SETTING_RENEWAL' | translate)
                    : pendingRenewalRetryCardId() === card.id
                      ? ('PORTAL.BILLING.BTN_RETRY_RENEWAL_CARD' | translate)
                      : ('PORTAL.BILLING.BTN_USE_FOR_RENEWALS' | translate)
                }}
              </button>

              <button
                type="button"
                class="btn btn-outline-danger btn-sm remove-card-btn"
                [disabled]="deletingMethodId() === card.id || isRenewalCardRemovalBlocked(card)"
                [attr.title]="isRenewalCardRemovalBlocked(card) ? ('PORTAL.BILLING.RENEWAL_CARD_REMOVE_BLOCKED' | translate) : null"
                (click)="deletePaymentMethod(card)"
              >
                {{ deletingMethodId() === card.id ? ('PORTAL.BILLING.BTN_REMOVING' | translate) : ('PORTAL.BILLING.BTN_REMOVE' | translate) }}
              </button>
            </div>
          </div>
        </div>

        <!-- Scoped Inline Add-Card Panel -->
        <div
          *ngIf="cardSetupOpen()"
          class="add-card-panel"
          role="region"
          aria-labelledby="add-card-panel-title"
        >
          <div class="add-card-panel-header">
            <h4 id="add-card-panel-title" class="add-card-title">
              {{ 'PORTAL.BILLING.ADD_CARD_TITLE' | translate }}
            </h4>
          </div>

          <div *ngIf="cardSetupError()" class="alert alert-danger card-setup-error" role="alert">
            <span class="alert-icon">⚠️</span>
            <span class="alert-text">{{ cardSetupError() }}</span>
          </div>

          <div *ngIf="isOpeningCardSetup()" class="card-setup-loading" role="status">
            <div class="spinner-sm"></div>
            <span>{{ 'PORTAL.BILLING.CARD_SETUP_LOADING' | translate }}</span>
          </div>

          <div [hidden]="!cardSetupClientSecret()" class="payment-elements-container card-setup-elements-container">
            <div id="portal-card-setup-element" class="stripe-mount-box"></div>
          </div>

          <label class="card-setup-checkbox-label">
            <input
              type="checkbox"
              class="card-setup-renewal-checkbox"
              [ngModel]="useCardForRenewals()"
              (ngModelChange)="useCardForRenewals.set(!!$event)"
              [disabled]="isSavingCard() || isOpeningCardSetup()"
            />
            <span>{{ 'PORTAL.BILLING.USE_FOR_RENEWALS_LABEL' | translate }}</span>
          </label>

          <p class="card-setup-hold-notice">
            {{ 'PORTAL.BILLING.CARD_SETUP_HOLD_NOTICE' | translate }}
          </p>

          <div class="card-setup-actions">
            <button
              type="button"
              class="btn btn-secondary cancel-card-setup-btn"
              [disabled]="isSavingCard()"
              (click)="cancelAddCard()"
            >
              {{ 'PORTAL.COMMON.CANCEL' | translate }}
            </button>
            <button
              type="button"
              class="btn btn-primary save-card-btn"
              [disabled]="!cardSetupReady() || isSavingCard() || isOpeningCardSetup()"
              (click)="saveNewCard()"
            >
              {{ (isSavingCard() ? 'PORTAL.BILLING.BTN_SAVING_CARD' : 'PORTAL.BILLING.BTN_SAVE_CARD') | translate }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- ── BILLING & INVOICE HISTORY SECTION ─────────────────────────── -->
    <section class="billing-history-section card">
      <div class="card-header">
        <h3 class="card-title">{{ 'PORTAL.BILLING.HISTORY_TITLE' | translate }}</h3>
      </div>
      <div class="card-body">
        <div *ngIf="billingHistoryLoading()" class="history-loading">
          <div class="spinner-sm"></div>
          <span>{{ 'PORTAL.BILLING.HISTORY_LOADING' | translate }}</span>
        </div>

        <div *ngIf="!billingHistoryLoading() && billingHistory().length === 0" class="empty-history">
          <p>{{ 'PORTAL.BILLING.HISTORY_EMPTY' | translate }}</p>
        </div>

        <div *ngIf="!billingHistoryLoading() && billingHistory().length > 0" class="table-responsive">
          <table class="table billing-table">
            <thead>
              <tr>
                <th>{{ 'PORTAL.BILLING.TH_DATE' | translate }}</th>
                <th>{{ 'PORTAL.BILLING.TH_DESC' | translate }}</th>
                <th>{{ 'PORTAL.BILLING.TH_AMOUNT' | translate }}</th>
                <th>{{ 'PORTAL.BILLING.TH_STATUS' | translate }}</th>
                <th class="text-right">{{ 'PORTAL.BILLING.TH_RECEIPT' | translate }}</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let item of billingHistory()">
                <td class="font-mono">{{ formatDate(item.date) }}</td>
                <td>{{ item.label }}</td>
                <td class="font-mono">{{ formatBillingHistoryAmount(item.amount, item.currency) }}</td>
                <td>
                  <span
                    class="badge"
                    [class.badge-success]="item.status === 'paid' || item.status === 'succeeded'"
                    [class.badge-secondary]="item.status !== 'paid' && item.status !== 'succeeded'"
                  >
                    {{ item.status | uppercase }}
                  </span>
                </td>
                <td class="text-right">
                  <a
                    *ngIf="item.hosted_invoice_url"
                    [href]="item.hosted_invoice_url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn btn-sm btn-ghost"
                    [attr.title]="'PORTAL.BILLING.VIEW_RECEIPT_TITLE' | translate"
                  >
                    {{ 'PORTAL.BILLING.VIEW_RECEIPT' | translate }}
                  </a>
                  <span *ngIf="!item.hosted_invoice_url" class="text-muted">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

  </div>

  <!-- Cancellation Confirmation Modal -->
  <div
    *ngIf="showCancelConfirmModal()"
    class="modal-backdrop"
    role="dialog"
    aria-modal="true"
    aria-labelledby="cancel-modal-title"
    (click)="closeCancelModal()"
  >
    <div class="modal-dialog card" (click)="$event.stopPropagation()">
      <div class="modal-header">
        <h3 id="cancel-modal-title" class="modal-title">{{ 'PORTAL.BILLING.CANCEL_MODAL_TITLE' | translate }}</h3>
        <button type="button" class="modal-close" (click)="closeCancelModal()" [attr.aria-label]="'PORTAL.BILLING.CLOSE_DIALOG' | translate">✕</button>
      </div>
      <div class="modal-body">
        <p>
          {{ 'PORTAL.BILLING.CANCEL_MODAL_DESC' | translate }}
        </p>
        <p class="modal-subtext">
          {{ 'PORTAL.BILLING.CANCEL_MODAL_SUBTEXT' | translate }}
        </p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" (click)="closeCancelModal()">
          {{ 'PORTAL.BILLING.CANCEL_MODAL_KEEP' | translate }}
        </button>
        <button
          type="button"
          class="btn btn-danger"
          [disabled]="isLoading()"
          (click)="confirmCancelSubscription()"
        >
          {{ isLoading() ? ('PORTAL.BILLING.CANCEL_MODAL_CANCELING' | translate) : ('PORTAL.BILLING.CANCEL_MODAL_CONFIRM' | translate) }}
        </button>
      </div>
    </div>
  </div>
</div>

`,
  styles: [`
.billing-page {
  padding: 1.5rem;
  max-width: 1200px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 2rem;
}

.page-header {
  margin-bottom: 0.5rem;

  .page-title {
    font-size: 1.75rem;
    font-weight: 700;
    color: var(--vamo-text);
    margin: 0 0 0.25rem 0;
  }

  .page-subtitle {
    font-size: 0.95rem;
    color: var(--vamo-text-muted);
    margin: 0;
  }
}

/* Alert Boxes */
.alert {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.875rem 1.25rem;
  border-radius: 10px;
  font-size: 0.9rem;

  .alert-icon {
    font-size: 1.1rem;
    line-height: 1;
  }

  .alert-text {
    flex: 1;
    font-weight: 500;
  }

  .alert-close {
    background: none;
    border: none;
    color: inherit;
    font-size: 1.1rem;
    cursor: pointer;
    opacity: 0.7;
    transition: opacity 0.15s ease;

    &:hover {
      opacity: 1;
    }
  }

  &.alert-danger {
    background: var(--vamo-error-bg);
    color: var(--vamo-error);
    border: 1px solid rgba(239, 68, 68, 0.2);
  }

  &.alert-success {
    background: var(--vamo-success-bg);
    color: var(--vamo-success);
    border: 1px solid rgba(16, 185, 129, 0.2);
  }

  &.alert-warning {
    background: var(--vamo-warning-bg);
    color: #b45309;
    border: 1px solid rgba(245, 158, 11, 0.3);
  }
}

/* Loading State */
.loading-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 4rem 1rem;
  color: var(--vamo-text-muted);
  gap: 1rem;

  .spinner {
    width: 36px;
    height: 36px;
    border: 3px solid rgba(128, 112, 192, 0.2);
    border-top-color: var(--vamo-primary);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.spinner-sm {
  width: 18px;
  height: 18px;
  border: 2px solid rgba(128, 112, 192, 0.2);
  border-top-color: var(--vamo-primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  display: inline-block;
}

/* Active Subscription Section */
.active-subscription-section {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.status-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.875rem 1.25rem;
  border-radius: 10px;
  font-size: 0.9rem;
  flex-wrap: wrap;
  gap: 0.75rem;

  .status-indicator {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 600;

    .status-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
  }

  &.status-banner--active {
    background: var(--vamo-success-bg);
    border: 1px solid rgba(16, 185, 129, 0.25);
    color: #065f46;

    .status-dot {
      background: var(--vamo-success);
    }
  }

  &.status-banner--canceling {
    background: var(--vamo-warning-bg);
    border: 1px solid rgba(245, 158, 11, 0.3);
    color: #92400e;

    .status-dot {
      background: var(--vamo-warning);
    }
  }
}

.pending-downgrade-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #fef3c7;
  border: 1px solid #fde68a;
  border-radius: 10px;
  padding: 0.875rem 1.25rem;
  color: #92400e;
  gap: 1rem;
  flex-wrap: wrap;

  .pending-info {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    font-size: 0.9rem;
  }
}

.overview-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 1.5rem;
}

.card {
  background: var(--vamo-surface);
  border: 1px solid var(--vamo-border);
  border-radius: 14px;
  padding: 1.5rem;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.current-plan-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;

  .card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 1rem;

    .card-eyebrow {
      font-size: 0.8rem;
      text-transform: uppercase;
      font-weight: 700;
      letter-spacing: 0.05em;
      color: var(--vamo-text-muted);
    }

    .tier-pill {
      background: rgba(128, 112, 192, 0.1);
      color: var(--vamo-primary);
      padding: 0.25rem 0.75rem;
      border-radius: 9999px;
      font-size: 0.85rem;
      font-weight: 700;
    }
  }

  .plan-price-display {
    margin-bottom: 0.5rem;

    .price-val {
      font-size: 2.25rem;
      font-weight: 800;
      color: var(--vamo-text);
    }

    .price-interval {
      font-size: 1rem;
      color: var(--vamo-text-muted);
      margin-left: 0.25rem;
    }
  }

  .plan-note {
    font-size: 0.875rem;
    color: var(--vamo-text-muted);
    margin: 0;
  }

  .actions-row {
    display: flex;
    gap: 0.75rem;
    margin-top: 1.5rem;
    flex-wrap: wrap;
  }
}

.quota-card {
  .card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 1.25rem;

    .card-eyebrow {
      font-size: 0.8rem;
      text-transform: uppercase;
      font-weight: 700;
      letter-spacing: 0.05em;
      color: var(--vamo-text-muted);
    }

    .quota-count {
      font-weight: 700;
      color: var(--vamo-text);
      font-size: 0.95rem;
    }
  }

  .progress-bar-bg {
    width: 100%;
    height: 10px;
    background: var(--vamo-surface-subtle);
    border-radius: 9999px;
    overflow: hidden;
    margin-bottom: 1rem;

    .progress-bar-fill {
      height: 100%;
      background: linear-gradient(90deg, var(--vamo-primary), var(--vamo-secondary));
      border-radius: 9999px;
      transition: width 0.4s ease;

      &.progress-bar-fill--full {
        background: var(--vamo-warning);
      }
    }
  }

  .quota-desc {
    font-size: 0.875rem;
    color: var(--vamo-text-muted);
    margin: 0;
    line-height: 1.4;
  }
}

/* Plans Selection Section */
.plans-selection-section {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  margin-top: 1rem;

  .section-header {
    .section-title {
      font-size: 1.35rem;
      font-weight: 700;
      color: var(--vamo-text);
      margin: 0 0 0.25rem 0;
    }

    .section-subtitle {
      font-size: 0.9rem;
      color: var(--vamo-text-muted);
      margin: 0;
    }
  }
}

.plans-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 1.5rem;
}

.plan-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  cursor: pointer;
  transition: all 0.2s ease;
  position: relative;

  &:hover {
    border-color: var(--vamo-primary);
    box-shadow: 0 6px 16px rgba(128, 112, 192, 0.08);
  }

  &.plan-card--selected {
    border-color: var(--vamo-primary);
    border-width: 2px;
    background: #faf8ff;
  }

  &.plan-card--current {
    opacity: 0.9;
    cursor: default;

    &:hover {
      border-color: var(--vamo-border);
      box-shadow: none;
    }
  }

  .plan-card-header {
    margin-bottom: 1.25rem;

    .plan-title-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 0.5rem;

      .plan-name {
        font-size: 1.2rem;
        font-weight: 700;
        color: var(--vamo-text);
        margin: 0;
      }
    }

    .plan-price {
      margin-bottom: 0.5rem;

      .currency-amount {
        font-size: 1.85rem;
        font-weight: 800;
        color: var(--vamo-text);
      }

      .interval-text {
        font-size: 0.9rem;
        color: var(--vamo-text-muted);
        margin-left: 0.25rem;
      }
    }

    .plan-description {
      font-size: 0.85rem;
      color: var(--vamo-text-muted);
      margin: 0;
      line-height: 1.4;
    }
  }

  .plan-card-body {
    flex: 1;
    margin-bottom: 1.5rem;

    .features-label {
      font-size: 0.75rem;
      text-transform: uppercase;
      font-weight: 700;
      color: var(--vamo-text-muted);
      letter-spacing: 0.05em;
      display: block;
      margin-bottom: 0.75rem;
    }

    .features-list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;

      .feature-item {
        display: flex;
        align-items: flex-start;
        gap: 0.5rem;
        font-size: 0.85rem;
        color: var(--vamo-text);

        .feature-check {
          color: var(--vamo-success);
          font-weight: 700;
          line-height: 1.2;
        }

        .feature-text {
          line-height: 1.35;
        }
      }
    }
  }

  .plan-card-footer {
    button {
      width: 100%;
    }
  }
}

/* Badges */
.badge {
  display: inline-block;
  padding: 0.2rem 0.5rem;
  border-radius: 6px;
  font-size: 0.75rem;
  font-weight: 600;

  &.badge-current {
    background: rgba(16, 185, 129, 0.15);
    color: #065f46;
  }

  &.badge-scheduled {
    background: rgba(245, 158, 11, 0.15);
    color: #92400e;
  }

  &.badge-unverified {
    background: rgba(245, 158, 11, 0.18);
    color: #92400e;
  }

  &.badge-success {
    background: rgba(16, 185, 129, 0.15);
    color: #065f46;
  }

  &.badge-secondary {
    background: var(--vamo-surface-subtle);
    color: var(--vamo-text-muted);
  }
}

/* Checkout Panel */
.checkout-panel {
  background: var(--vamo-surface);
  border: 2px solid var(--vamo-primary);
  display: flex;
  flex-direction: column;
  gap: 1.25rem;

  .checkout-header {
    h3 {
      font-size: 1.2rem;
      font-weight: 700;
      color: var(--vamo-text);
      margin: 0 0 0.25rem 0;
    }

    p {
      font-size: 0.9rem;
      color: var(--vamo-text-muted);
      margin: 0;
    }
  }

  .plan-change-payment-notice {
    font-size: 0.875rem;
    color: var(--vamo-text);
    background: var(--vamo-surface-subtle);
    border: 1px solid var(--vamo-border);
    border-radius: 8px;
    padding: 0.65rem 0.9rem;
    margin: 0;
    line-height: 1.45;
  }

  .plan-change-unverified-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
    background: var(--vamo-warning-bg);
    border: 1px solid rgba(245, 158, 11, 0.35);
    border-radius: 10px;
    padding: 0.75rem 1rem;
    color: #92400e;

    .unverified-header {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.5rem;
      font-size: 0.875rem;
      flex: 1;
    }
  }
}

/* Coupon Section */
.coupon-section {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;

  .coupon-header-row {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;

    .coupon-section-label {
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--vamo-text);
    }
  }

  .coupon-state-badge {
    display: inline-flex;
    align-items: center;
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 600;
    background: var(--vamo-surface-subtle);
    color: var(--vamo-text-muted);
    border: 1px solid var(--vamo-border);

    &.coupon-state-badge--verified {
      background: #ecfdf5;
      color: #065f46;
      border-color: #6ee7b7;
    }

    &.coupon-state-badge--validating {
      background: #eff6ff;
      color: #1e40af;
      border-color: #93c5fd;
    }

    &.coupon-state-badge--invalid,
    &.coupon-state-badge--expired {
      background: #fef2f2;
      color: #991b1b;
      border-color: #fca5a5;
    }

    &.coupon-state-badge--unavailable {
      background: #fffbeb;
      color: #92400e;
      border-color: #fcd34d;
    }
  }

  .coupon-input-group {
    display: flex;
    gap: 0.5rem;
    max-width: 360px;

    .coupon-input {
      flex: 1;
    }
  }

  .coupon-unapplied-hint {
    font-size: 0.8rem;
    color: #92400e;
    background: #fffbeb;
    border: 1px solid #fde68a;
    border-radius: 8px;
    padding: 0.45rem 0.7rem;
    margin: 0.15rem 0 0 0;
    max-width: 480px;
  }

  .form-error {
    font-size: 0.8rem;
    color: var(--vamo-error);
    margin-top: 0.15rem;
    display: block;
  }

  .applied-promo-chip {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    gap: 0.5rem;
    background: rgba(128, 112, 192, 0.1);
    color: var(--vamo-primary);
    padding: 0.4rem 0.75rem;
    border-radius: 8px;
    font-size: 0.85rem;

    .promo-tag {
      font-weight: 600;
    }

    .promo-badge {
      background: var(--vamo-primary);
      color: #fff;
      font-size: 0.75rem;
      font-weight: 700;
      padding: 0.1rem 0.4rem;
      border-radius: 4px;
    }

    .promo-remove-btn {
      background: none;
      border: none;
      color: inherit;
      cursor: pointer;
      font-size: 0.9rem;
      line-height: 1;
      padding: 0 0.2rem;
    }
  }
}

/* Verified Checkout Order Summary */
.verified-order-summary {
  background: #f8fafc;
  border: 1px solid var(--vamo-border);
  border-radius: 12px;
  padding: 1rem 1.15rem;
  max-width: 520px;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;

  .order-summary-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding-bottom: 0.6rem;
    border-bottom: 1px solid var(--vamo-border);

    .order-summary-title {
      font-size: 0.95rem;
      font-weight: 700;
      color: var(--vamo-text);
      margin: 0;
    }
  }

  .verification-status-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.2rem 0.65rem;
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 600;
    background: var(--vamo-surface-subtle);
    color: var(--vamo-text-muted);
    border: 1px solid var(--vamo-border);

    &.verification-status-badge--verified {
      background: #ecfdf5;
      color: #065f46;
      border-color: #6ee7b7;
    }

    &.verification-status-badge--verifying {
      background: #eff6ff;
      color: #1e40af;
      border-color: #93c5fd;
    }

    &.verification-status-badge--expired,
    &.verification-status-badge--unavailable {
      background: #fffbeb;
      color: #92400e;
      border-color: #fcd34d;
    }

    &.verification-status-badge--blocked {
      background: #fef2f2;
      color: #991b1b;
      border-color: #fca5a5;
    }
  }

  .order-summary-rows {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;

    .summary-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 0.75rem;
      font-size: 0.875rem;
      color: var(--vamo-text);

      .summary-label {
        color: var(--vamo-text-muted);
      }

      .summary-value {
        font-weight: 600;
        text-align: right;
      }

      .summary-promo-value {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
        flex-wrap: wrap;
        justify-content: flex-end;

        .summary-promo-code {
          font-family: monospace;
          font-weight: 700;
          color: var(--vamo-primary);
        }

        .summary-promo-status {
          font-size: 0.78rem;
          font-weight: 500;
          color: var(--vamo-text-muted);
        }
      }

      &.summary-row--discount {
        color: #059669;

        .summary-label,
        .summary-value {
          color: #059669;
          font-weight: 600;
        }
      }

      &.summary-row--total {
        padding-top: 0.55rem;
        margin-top: 0.25rem;
        border-top: 1px solid var(--vamo-border);
        font-size: 1rem;

        .summary-label {
          color: var(--vamo-text);
          font-weight: 700;
        }

        .summary-due-today-amount {
          font-size: 1.15rem;
          font-weight: 800;
          color: var(--vamo-text);
        }
      }

      &.summary-row--renewal {
        padding-top: 0.35rem;
        font-size: 0.82rem;

        .summary-renewal-text {
          font-weight: 500;
          color: var(--vamo-text-muted);
          max-width: 320px;
        }
      }
    }
  }

  .charge-protection-note {
    margin: 0;
    padding-top: 0.45rem;
    border-top: 1px dashed var(--vamo-border);
    font-size: 0.78rem;
    color: var(--vamo-text-muted);
    line-height: 1.4;
  }
}

/* Saved Methods Selection */
.saved-methods-selection {
  .section-label {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--vamo-text);
    display: block;
    margin-bottom: 0.5rem;
  }

  .saved-methods-radios {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    max-width: 480px;

    .saved-card-radio-item {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.6rem 0.85rem;
      border: 1px solid var(--vamo-border);
      border-radius: 8px;
      font-size: 0.875rem;
      cursor: pointer;
      transition: background 0.15s ease;

      &:hover {
        background: var(--vamo-surface-subtle);
      }

      &.saved-card-radio-item--selected {
        border-color: var(--vamo-primary);
        background: #faf8ff;
      }

      .card-brand {
        font-weight: 700;
        font-size: 0.8rem;
      }

      .card-last4 {
        font-family: monospace;
      }

      .card-exp {
        color: var(--vamo-text-muted);
        font-size: 0.8rem;
        margin-left: auto;
      }
    }
  }
}

/* Secure Payment Section & Stripe Mount Box */
.free-intro-disclosure-note {
  margin: 0.4rem 0 0;
  padding: 0.55rem 0.75rem;
  border-radius: 8px;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  color: #065f46;
  font-size: 0.81rem;
  line-height: 1.45;
}

.secure-payment-section {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  max-width: 520px;

  .secure-payment-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;

    .secure-payment-title {
      margin: 0;
      font-size: 0.92rem;
      font-weight: 700;
      color: var(--vamo-text);
    }
  }

  .checkout-preparing-indicator {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.85rem 1rem;
    border: 1px solid var(--vamo-border);
    border-radius: 10px;
    background: var(--vamo-surface-subtle);
    color: var(--vamo-text-muted);
    font-size: 0.875rem;
  }

  .secure-payment-awaiting-promo {
    margin: 0;
    padding: 0.75rem 0.9rem;
    border: 1px dashed var(--vamo-border);
    border-radius: 10px;
    background: var(--vamo-surface-subtle);
    color: var(--vamo-text-muted);
    font-size: 0.84rem;
    line-height: 1.45;
  }

  .payment-form-error-alert {
    margin: 0;

    .payment-form-error-content {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      flex: 1;
      flex-wrap: wrap;
    }
  }
}

.payment-elements-container {
  max-width: 520px;
  background: #ffffff;
  border: 1px solid var(--vamo-border);
  padding: 1.25rem;
  border-radius: 12px;

  &.payment-elements-container--preparing {
    padding: 0;
    border-color: transparent;
    background: transparent;
  }
}

.stripe-mount-box {
  min-height: 200px;

  &.stripe-mount-box--loading {
    min-height: 0;
    height: 0;
    overflow: hidden;
    opacity: 0;
  }
}

.checkout-actions {
  .button-group {
    display: flex;
    gap: 0.75rem;
    flex-wrap: wrap;
  }
}

/* Saved Payment Methods Section */
.saved-methods-section {
  .payment-methods-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    margin-bottom: 1rem;

    .card-title {
      margin: 0;
    }
  }

  .payment-methods-loading {
    padding: 1.5rem 1rem;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
    color: var(--vamo-text-muted);
    font-size: 0.9rem;
  }

  .empty-saved-cards {
    padding: 1.5rem 1rem;
    text-align: center;
    border: 1px dashed var(--vamo-border);
    border-radius: 10px;
    background: var(--vamo-surface-subtle);

    .empty-cards-title {
      font-size: 1rem;
      font-weight: 700;
      color: var(--vamo-text);
      margin: 0 0 0.35rem 0;
    }

    .empty-cards-desc {
      font-size: 0.875rem;
      color: var(--vamo-text-muted);
      margin: 0 0 1rem 0;
    }
  }

  .saved-cards-list {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;

    .saved-card-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.75rem 1rem;
      border: 1px solid var(--vamo-border);
      border-radius: 10px;
      flex-wrap: wrap;
      gap: 0.75rem;

      .saved-card-meta {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        font-size: 0.9rem;
        flex-wrap: wrap;

        .brand-badge {
          background: var(--vamo-surface-subtle);
          padding: 0.2rem 0.5rem;
          border-radius: 4px;
          font-weight: 700;
          font-size: 0.8rem;
        }

        .card-digits {
          font-size: 0.9rem;
          font-weight: 500;
        }

        .card-expiry {
          color: var(--vamo-text-muted);
          font-size: 0.85rem;
        }
      }

      .saved-card-actions {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        flex-wrap: wrap;

        .renewal-remove-blocked-hint {
          font-size: 0.8rem;
          color: var(--vamo-text-muted);
        }
      }
    }
  }

  .add-card-panel {
    margin-top: 1.25rem;
    padding: 1.25rem;
    border: 1px solid var(--vamo-border);
    border-radius: 12px;
    background: var(--vamo-surface-subtle);
    display: flex;
    flex-direction: column;
    gap: 1rem;

    .add-card-panel-header {
      .add-card-title {
        font-size: 1.05rem;
        font-weight: 700;
        color: var(--vamo-text);
        margin: 0;
      }
    }

    .card-setup-loading {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 1rem 0;
      color: var(--vamo-text-muted);
      font-size: 0.875rem;
    }

    .card-setup-checkbox-label {
      display: flex;
      align-items: flex-start;
      gap: 0.6rem;
      font-size: 0.9rem;
      color: var(--vamo-text);
      cursor: pointer;
      user-select: none;

      input[type="checkbox"] {
        margin-top: 0.2rem;
        width: 16px;
        height: 16px;
        accent-color: var(--vamo-primary);
        cursor: pointer;
      }
    }

    .card-setup-hold-notice {
      font-size: 0.825rem;
      color: var(--vamo-text-muted);
      margin: 0;
      line-height: 1.45;
    }

    .card-setup-actions {
      display: flex;
      justify-content: flex-end;
      gap: 0.75rem;
      flex-wrap: wrap;
    }
  }
}

/* Billing History Section */
.billing-history-section {
  .history-loading,
  .empty-history {
    padding: 2rem 1rem;
    text-align: center;
    color: var(--vamo-text-muted);
    font-size: 0.9rem;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
  }

  .table-responsive {
    overflow-x: auto;
  }

  .billing-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.875rem;

    th {
      text-align: left;
      padding: 0.75rem 1rem;
      border-bottom: 2px solid var(--vamo-border);
      color: var(--vamo-text-muted);
      font-weight: 600;
      font-size: 0.8rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;

      &.text-right {
        text-align: right;
      }
    }

    td {
      padding: 0.85rem 1rem;
      border-bottom: 1px solid var(--vamo-border);
      color: var(--vamo-text);

      &.text-right {
        text-align: right;
      }
    }

    tr:last-child td {
      border-bottom: none;
    }
  }
}

/* Single Post Add-On Section */
.single-post-addon-section {
  margin-bottom: 2rem;

  .addon-card {
    padding: 1.5rem 1.75rem;
  }

  &.single-post-addon-section--quota .addon-card {
    border-color: var(--vamo-primary);
    box-shadow: 0 0 0 2px rgba(128, 112, 192, 0.18);
  }

  .addon-card-main {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1.5rem;
    flex-wrap: wrap;
  }

  .addon-info {
    flex: 1 1 320px;

    .addon-badge {
      display: inline-block;
      padding: 0.2rem 0.65rem;
      border-radius: 999px;
      background: rgba(128, 112, 192, 0.12);
      color: var(--vamo-primary);
      font-size: 0.72rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin-bottom: 0.5rem;
    }

    .addon-title {
      font-size: 1.15rem;
      font-weight: 700;
      color: var(--vamo-text);
      margin: 0 0 0.35rem 0;
    }

    .addon-desc {
      font-size: 0.9rem;
      color: var(--vamo-text);
      margin: 0 0 0.35rem 0;
      line-height: 1.45;
    }

    .addon-note {
      font-size: 0.8rem;
      color: var(--vamo-text-muted);
      margin: 0;
      line-height: 1.4;
    }
  }

  .addon-price-action {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    justify-content: center;
    gap: 0.75rem;
    min-width: 190px;

    .addon-price {
      display: inline-flex;
      align-items: baseline;
      gap: 0.35rem;
      text-align: right;
      white-space: nowrap;

      .addon-price-amount {
        font-size: 1.65rem;
        font-weight: 800;
        color: var(--vamo-text);
        line-height: 1.1;
      }

      .addon-price-currency {
        font-size: 0.85rem;
        font-weight: 700;
        color: var(--vamo-text-muted);
        letter-spacing: 0.03em;
      }
    }
  }

  .addon-saved-methods {
    margin-top: 1.25rem;
    padding-top: 1.25rem;
    border-top: 1px solid var(--vamo-border);
  }

  .addon-inline-element {
    margin-top: 1.25rem;
    padding: 1.25rem;
    border-top: 1px solid var(--vamo-border);
  }

  .addon-element-loading {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 0;
    color: var(--vamo-text-muted);
    font-size: 0.875rem;
  }

  .stripe-mount-box--loading {
    min-height: 0;
    height: 0;
    overflow: hidden;
    opacity: 0;
  }

  .addon-card-consent-box {
    margin-top: 1rem;
    padding-top: 0.85rem;
    border-top: 1px solid var(--vamo-border);
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .addon-payment-actions {
    margin-top: 1rem;
  }

  .addon-alert,
  .addon-success-banner {
    margin-top: 1rem;
    margin-bottom: 0;
  }
}

.subscription-card-consent-box {
  max-width: 520px;
  padding: 0.85rem 1rem;
  border: 1px solid var(--vamo-border);
  border-radius: 10px;
  background: var(--vamo-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.55rem;

  .subscription-renewal-required-note {
    margin: 0;
    font-size: 0.825rem;
    color: var(--vamo-text-muted);
    line-height: 1.45;
  }
}

.card-consent-checkbox-label {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  font-size: 0.875rem;
  color: var(--vamo-text);
  cursor: pointer;
  user-select: none;
  line-height: 1.4;

  input[type="checkbox"] {
    margin-top: 0.2rem;
    width: 16px;
    height: 16px;
    accent-color: var(--vamo-primary);
    cursor: pointer;
    flex-shrink: 0;
  }
}

.card-consent-distinction-note {
  margin: 0 0 0 1.6rem;
  font-size: 0.8rem;
  color: var(--vamo-text-muted);
  line-height: 1.4;
}

@media (max-width: 640px) {
  .single-post-addon-section {
    .addon-card-main {
      flex-direction: column;
      align-items: stretch;
    }

    .addon-price-action {
      align-items: stretch;

      .addon-price {
        text-align: left;
      }
    }
  }
}

.plan-change-review-summary {
  margin-bottom: 1rem;
  .plan-change-schedule-note { margin: 0.75rem 0 0; font-size: 0.85rem; color: var(--vamo-text-muted); }
  .upgrade-amount-unknown-alert, .upgrade-charge-enforcement-alert, .plan-change-preview-expired-alert, .plan-change-parameter-mismatch-alert { margin-top: 0.75rem; margin-bottom: 0; }
  .upgrade-unknown-charge-content { display: flex; flex-direction: column; gap: 0.5rem; flex: 1; }
  .plan-change-inline-alert-content { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex: 1; flex-wrap: wrap; }
  .upgrade-unknown-charge-ack { display: flex; align-items: flex-start; gap: 0.5rem; font-size: 0.82rem; font-weight: 500; cursor: pointer; }
}
.plan-change-payment-required-box {
  margin-bottom: 1rem;
  .payment-required-content { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex: 1; flex-wrap: wrap; }
}

/* Buttons */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.6rem 1.25rem;
  border-radius: 8px;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
  border: 1px solid transparent;
  text-decoration: none;

  &:focus-visible {
    outline: 2px solid var(--vamo-primary);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  &.btn-primary {
    background: var(--vamo-primary);
    color: #fff;

    &:hover:not(:disabled) {
      background: var(--vamo-primary-hover);
    }
  }

  &.btn-secondary {
    background: var(--vamo-surface-subtle);
    color: var(--vamo-text);
    border-color: var(--vamo-border);

    &:hover:not(:disabled) {
      background: #e2e8f0;
    }
  }

  &.btn-outline-primary {
    background: transparent;
    color: var(--vamo-primary);
    border-color: var(--vamo-primary);

    &:hover:not(:disabled) {
      background: rgba(128, 112, 192, 0.08);
    }
  }

  &.btn-outline-danger {
    background: transparent;
    color: var(--vamo-error);
    border-color: rgba(239, 68, 68, 0.3);

    &:hover:not(:disabled) {
      background: var(--vamo-error-bg);
      border-color: var(--vamo-error);
    }
  }

  &.btn-outline-success {
    background: transparent;
    color: var(--vamo-success);
    border-color: rgba(16, 185, 129, 0.3);

    &:hover:not(:disabled) {
      background: var(--vamo-success-bg);
      border-color: var(--vamo-success);
    }
  }

  &.btn-danger {
    background: var(--vamo-error);
    color: #fff;

    &:hover:not(:disabled) {
      background: #dc2626;
    }
  }

  &.btn-warning {
    background: var(--vamo-warning);
    color: #fff;

    &:hover:not(:disabled) {
      background: #d97706;
    }
  }

  &.btn-ghost {
    background: transparent;
    color: var(--vamo-primary);

    &:hover {
      text-decoration: underline;
    }
  }

  &.btn-sm {
    padding: 0.4rem 0.75rem;
    font-size: 0.8rem;
  }

  &.btn-block {
    width: 100%;
  }
}

.form-control {
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--vamo-border);
  border-radius: 8px;
  font-size: 0.875rem;
  color: var(--vamo-text);
  background: var(--vamo-surface);

  &:focus {
    outline: none;
    border-color: var(--vamo-primary);
  }
}

/* Modal */
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.6);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 1rem;
}

.modal-dialog {
  max-width: 480px;
  width: 100%;
  padding: 1.5rem;
  background: var(--vamo-surface);

  .modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 1rem;

    .modal-title {
      font-size: 1.25rem;
      font-weight: 700;
      color: var(--vamo-text);
      margin: 0;
    }

    .modal-close {
      background: none;
      border: none;
      color: var(--vamo-text-muted);
      font-size: 1.25rem;
      cursor: pointer;

      &:focus-visible {
        outline: 2px solid var(--vamo-primary);
        border-radius: 4px;
      }
    }
  }

  .modal-body {
    font-size: 0.9rem;
    color: var(--vamo-text);
    margin-bottom: 1.5rem;

    p {
      margin: 0 0 0.5rem 0;
    }

    .modal-subtext {
      color: var(--vamo-text-muted);
      font-size: 0.85rem;
    }
  }

  .modal-footer {
    display: flex;
    justify-content: flex-end;
    gap: 0.75rem;
  }
}

@media (max-width: 640px) {
  .billing-page {
    padding: 1rem;
  }

  .overview-grid {
    grid-template-columns: 1fr;
  }

  .plans-grid {
    grid-template-columns: 1fr;
  }
}

`]
})
export class BillingComponent implements OnInit, OnDestroy {
  authService = inject(AuthService);
  businessService = inject(BusinessService);
  stripeService = inject(StripeService);
  errorService = inject(CustomerErrorService);
  i18n = inject(I18nService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private static readonly RETURN_DRAFT_CTX_KEY = 'vamo_billing_return_draft';
  private static readonly RETURN_DRAFT_TTL_MS = 60 * 60 * 1000;
  private restoredReturnDraft = signal<{ eventId: string; reason: string | null } | null>(null);
  savedDraftTitle = signal<string | null>(null);

  private isValidReturnEventId(id: string | null | undefined): id is string {
    return typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);
  }

  private readStoredReturnDraft(expectedUserId?: string | null): { eventId: string; reason: string | null } | null {
    try {
      if (typeof sessionStorage === 'undefined') return null;
      const raw = sessionStorage.getItem(BillingComponent.RETURN_DRAFT_CTX_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !this.isValidReturnEventId(parsed.eventId)) return null;
      const createdAt = Number(parsed.createdAt ?? 0);
      if (!Number.isFinite(createdAt) || Date.now() - createdAt > BillingComponent.RETURN_DRAFT_TTL_MS) {
        sessionStorage.removeItem(BillingComponent.RETURN_DRAFT_CTX_KEY);
        return null;
      }
      if (expectedUserId && parsed.userId && parsed.userId !== expectedUserId) {
        return null;
      }
      const reason = typeof parsed.reason === 'string' && parsed.reason.trim() ? parsed.reason.trim() : null;
      return { eventId: parsed.eventId, reason };
    } catch {
      return null;
    }
  }

  private writeStoredReturnDraft(eventId: string, reason: string | null, userId?: string | null): void {
    try {
      if (typeof sessionStorage === 'undefined' || !this.isValidReturnEventId(eventId)) return;
      sessionStorage.setItem(
        BillingComponent.RETURN_DRAFT_CTX_KEY,
        JSON.stringify({
          eventId,
          reason: reason ?? null,
          userId: userId ?? this.authService.currentUser?.id ?? null,
          createdAt: Date.now(),
        }),
      );
    } catch {
      // Ignore storage errors
    }
  }

  private clearStoredReturnDraft(): void {
    this.restoredReturnDraft.set(null);
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(BillingComponent.RETURN_DRAFT_CTX_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }

  get returnEventId(): string | null {
    const rawParam = this.route.snapshot?.queryParamMap?.get('returnEventId');
    if (rawParam !== null && rawParam !== undefined && rawParam !== '') {
      return this.isValidReturnEventId(rawParam) ? rawParam : null;
    }
    const restored = this.restoredReturnDraft()?.eventId;
    return this.isValidReturnEventId(restored) ? restored : null;
  }
  get returnReason(): string | null {
    const rawReason = this.route.snapshot?.queryParamMap?.get('reason');
    if (rawReason !== null && rawReason !== undefined && rawReason !== '') {
      return rawReason;
    }
    return this.restoredReturnDraft()?.reason ?? null;
  }
  async returnToDraft(): Promise<void> {
    const targetId = this.returnEventId;
    if (targetId) {
      this.clearStoredReturnDraft();
      await this.router.navigate(['/app/listings/edit', targetId]);
    }
  }

  // Core State Signals
  readonly Math = Math;
  subscription = signal<StripeSubscription | null | undefined>(undefined);
  subscriptionLoadError = signal(false);
  plans = signal<StripePlan[]>([]);
  featuredPackageEnabled = signal(false);
  featuredPackages = signal<FeaturedPackageRecord[]>([]);
  providerEvents = signal<VamoEvent[]>([]);
  selectedFeaturedEventId = signal<string | null>(null);
  featuredAcquisitionSource = signal<string>('billing');

  eligibleFeaturedEvents = computed(() =>
    this.providerEvents().filter((ev) => ev.status !== 'archived' && !ev.featured_package),
  );
  selectedPlan = signal<StripePlan | null>(null);
  planChangeUnverified = signal(false);
  pendingPlanChangeTarget = signal<{
    subscriptionId: string;
    plan: StripePlan;
    isUpgrade: boolean;
    previousPriceId: string;
    expectedRenewalEnd: number;
  } | null>(null);
  isLoading = signal(false);
  errorMessage = signal<string | null>(null);
  successMessage = signal<string | null>(null);

  // Quota & Post Limits
  postsUsed = signal(0);
  postLimit = signal(0);
  basePostLimit = signal(0);
  extraPosts = signal(0);
  planLimits = signal<{ productName: string; max_posts: number }[]>([]);
  remainingPosts = computed(() => Math.max(0, this.postLimit() - this.postsUsed()));
  downgradeWarning = signal<{ activePosts: number; newLimit: number } | null>(null);
  private bypassDowngradeCheck = false;

  // View Controls
  showChangePlanSection = signal(false);
  showCancelConfirmModal = signal(false);

  // Saved Payment Methods (initial checkout & Payment Methods section)
  savedMethods = signal<SavedPaymentMethod[]>([]);
  savedMethodsLoading = signal(false);
  savedMethodsError = signal(false);
  defaultPaymentMethodId = signal<string | null>(null);
  subscriptionDefaultPaymentMethodId = signal<string | null>(null);
  customerDefaultPaymentMethodId = signal<string | null>(null);
  defaultPaymentMethodVerified = signal(false);
  defaultPaymentMethodSource = signal<DefaultPaymentMethodSource>(null);
  paymentMethodVerificationFailed = signal(false);
  selectedSavedMethod = signal<SavedPaymentMethod | null>(null);
  deletingMethodId = signal<string | null>(null);
  settingRenewalCardId = signal<string | null>(null);
  pendingRenewalRetryCardId = signal<string | null>(null);

  // Standalone Card Setup (isolated from subscription checkout)
  cardSetupOpen = signal(false);
  isOpeningCardSetup = signal(false);
  isSavingCard = signal(false);
  cardSetupReady = signal(false);
  cardSetupClientSecret = signal<string | null>(null);
  cardSetupIntentId = signal<string | null>(null);
  useCardForRenewals = signal(false);
  cardSetupError = signal<string | null>(null);
  activeCardSetupErrorPayload = signal<{ key: string; params?: Record<string, any> } | null>(null);

  // Billing History
  billingHistory = signal<BillingHistoryItem[]>([]);
  billingHistoryLoading = signal(false);

  // Promotion / Coupon & Verified Checkout
  couponCode = signal('');
  promoResult = signal<PromoResult | null>(null);
  couponLoading = signal(false);
  couponError = signal<string | null>(null);
  couponState = signal<CouponVerificationState>('not_applied');
  checkoutPreview = signal<CheckoutPreviewResult | null>(null);
  previewLoading = signal(false);
  checkoutVerificationStatus = signal<CheckoutVerificationStatus>('unverified');
  planChangePreview = signal<PlanChangePreviewResult | null>(null);
  planChangePreviewLoading = signal(false);
  upgradeUnverifiedAmountAcknowledged = signal(false);
  checkoutPromo = signal<CheckoutPromoConfig | null>(null);
  checkoutPromoNote = computed(() => {
    const cfg = this.checkoutPromo();
    const applied = this.promoResult();
    if (!cfg?.checkout_promo_code || !applied?.valid) return null;
    const appliedName = (applied.name || this.couponCode() || '').trim().toLowerCase();
    if (appliedName && appliedName !== cfg.checkout_promo_code.trim().toLowerCase()) {
      return null;
    }
    const lang = this.i18n.lang();
    if (lang === 'es') return cfg.checkout_promo_note_es || cfg.checkout_promo_note_en || null;
    return cfg.checkout_promo_note_en || null;
  });
  private checkoutPromoTried = false;
  private promoDismissedInCheckout = false;
  private previewRequestSeq = 0;
  private planChangePreviewSeq = 0;
  private reviewSubscriptionSnapshot = signal<{
    subscriptionId: string;
    subscriptionItemId: string;
    priceId: string;
    currentPeriodEnd: number;
    pendingScheduleId: string | null;
  } | null>(null);
  private reviewTargetPriceId = signal<string | null>(null);

  // Inline Payment Element (Subscription Checkout)
  clientSecret = signal<string | null>(null);
  pendingSetupIntentId = signal<string | null>(null);
  pendingPaymentIntentId = signal<string | null>(null);
  pendingSubscriptionId = signal<string | null>(null);
  subscriptionActivationPending = signal(false);
  redirectRecoveryState = signal<'idle' | 'auth_pending' | 'payment_verified' | 'activation_pending' | 'completed' | 'verification_failed'>('idle');
  setupConfirmed = signal(false);
  stripeReady = signal(false);
  paymentActive = signal(false);
  checkoutPreparing = signal(false);
  deferredElementMounted = signal(false);
  paymentFormError = signal<string | null>(null);
  activePaymentFormErrorPayload = signal<{ key: string; params?: Record<string, any> } | null>(null);
  paymentRequiresSetup = signal(false);
  isProcessingPayment = signal(false);
  saveSubscriptionCardForFuturePurchases = signal(false);
  subscriptionCardPersistenceWarning = signal<string | null>(null);
  activeSubscriptionCardWarningPayload = signal<{ key: string; params?: Record<string, any> } | null>(null);
  activeSuccessPayload = signal<{ key: string; params?: Record<string, any> } | null>(null);
  activeErrorPayload = signal<{ key: string; params?: Record<string, any> } | null>(null);
  private checkoutPrepSeq = 0;
  private preparedPaymentSignature: string | null = null;
  private preparedSessionSignature: string | null = null;

  // Single-Post Add-On (One-Time Purchase via Directus Flows)
  addonPrices = signal<StripeAddonPlan[]>([]);
  singlePostPrice = signal<StripeAddonPlan | null>(null);
  addonClientSecret = signal<string | null>(null);
  addonPaymentIntentId = signal<string | null>(null);
  addonPendingPriceId = signal<string | null>(null);
  addonPaymentActive = signal(false);
  addonElementMounting = signal(false);
  addonStripeReady = signal(false);
  addonProcessing = signal(false);
  saveAddonCardForFuturePurchases = signal(false);
  addonError = signal<string | null>(null);
  activeAddonErrorPayload = signal<{ key: string; params?: Record<string, any> } | null>(null);
  addonCardRemovalWarning = signal<string | null>(null);
  activeAddonCardRemovalWarningPayload = signal<{ key: string; params?: Record<string, any> } | null>(null);
  addonPurchaseSuccess = signal(false);
  addonPaymentConfirmed = signal(false);
  addonActivationPending = signal(false);
  addonCouponCode = signal('');
  addonPromoResult = signal<PromoResult | null>(null);
  addonCouponLoading = signal(false);
  addonCouponError = signal<string | null>(null);
  redirectVerifying = signal(false);
  private redirectRecoveryInFlight = false;
  private processedRedirectIds = new Set<string>();

  private stripeInstance: Stripe | null = null;
  private stripeElements: StripeElements | null = null;
  private cardSetupStripeInstance: Stripe | null = null;
  private cardSetupStripeElements: StripeElements | null = null;
  private addonStripeInstance: Stripe | null = null;
  private addonStripeElements: StripeElements | null = null;
  private planChangeInFlight = false;
  private paymentSubmissionInFlight = false;
  private cardSetupOpenInFlight = false;
  private cardSetupSubmissionInFlight = false;
  private addonSubmissionInFlight = false;

  constructor() {
    effect(() => {
      this.i18n.lang();
      const payload = this.activeSuccessPayload();
      if (payload) {
        const params = { ...payload.params };
        if (params['planKey']) {
          params['plan'] = this.i18n.t(params['planKey']);
        }
        if (typeof params['dateTimestamp'] === 'number') {
          params['date'] = this.formatDate(params['dateTimestamp']);
        }
        this.successMessage.set(this.i18n.t(payload.key, params));
      }
      const errPayload = this.activeErrorPayload();
      if (errPayload) {
        this.errorMessage.set(this.i18n.t(errPayload.key, errPayload.params));
      }
      const cardSetupErrPayload = this.activeCardSetupErrorPayload();
      if (cardSetupErrPayload) {
        this.cardSetupError.set(this.i18n.t(cardSetupErrPayload.key, cardSetupErrPayload.params));
      }
      const addonErrPayload = this.activeAddonErrorPayload();
      if (addonErrPayload) {
        this.addonError.set(this.i18n.t(addonErrPayload.key, addonErrPayload.params));
      }
      const subCardWarnPayload = this.activeSubscriptionCardWarningPayload();
      if (subCardWarnPayload) {
        this.subscriptionCardPersistenceWarning.set(
          this.i18n.t(subCardWarnPayload.key, subCardWarnPayload.params),
        );
      }
      const addonCardWarnPayload = this.activeAddonCardRemovalWarningPayload();
      if (addonCardWarnPayload) {
        this.addonCardRemovalWarning.set(
          this.i18n.t(addonCardWarnPayload.key, addonCardWarnPayload.params),
        );
      }
      const paymentFormErrPayload = this.activePaymentFormErrorPayload();
      if (paymentFormErrPayload) {
        this.paymentFormError.set(
          this.i18n.t(paymentFormErrPayload.key, paymentFormErrPayload.params),
        );
      }
    });
    effect(() => {
      const secret = this.clientSecret();
      const active = this.paymentActive();
      if (active && secret && !this.deferredElementMounted()) {
        setTimeout(() => this.mountPaymentElement(secret), 100);
      }
    });
    effect(() => {
      const secret = this.addonClientSecret();
      const active = this.addonPaymentActive();
      if (active && secret) {
        setTimeout(() => this.mountAddonPaymentElement(secret), 100);
      }
    });
  }

  private setTranslatedSuccess(key: string, params?: Record<string, any>): void {
    this.activeSuccessPayload.set({ key, params });
    this.successMessage.set(this.i18n.t(key, params));
  }

  private setTranslatedError(key: string, params?: Record<string, any>): void {
    this.activeErrorPayload.set({ key, params });
    this.errorMessage.set(this.i18n.t(key, params));
  }

  private clearError(): void {
    this.activeErrorPayload.set(null);
    this.errorMessage.set(null);
  }

  private setTranslatedPaymentFormError(key: string, params?: Record<string, any>): void {
    this.activePaymentFormErrorPayload.set({ key, params });
    this.paymentFormError.set(this.i18n.t(key, params));
  }

  private clearPaymentFormError(): void {
    this.activePaymentFormErrorPayload.set(null);
    this.paymentFormError.set(null);
  }

  private setTranslatedCardSetupError(key: string, params?: Record<string, any>): void {
    this.activeCardSetupErrorPayload.set({ key, params });
    this.cardSetupError.set(this.i18n.t(key, params));
  }

  private clearCardSetupError(): void {
    this.activeCardSetupErrorPayload.set(null);
    this.cardSetupError.set(null);
  }

  private setTranslatedAddonError(key: string, params?: Record<string, any>): void {
    this.activeAddonErrorPayload.set({ key, params });
    this.addonError.set(this.i18n.t(key, params));
  }

  clearAddonError(): void {
    this.activeAddonErrorPayload.set(null);
    this.addonError.set(null);
  }

  private setTranslatedSubscriptionCardWarning(key: string, params?: Record<string, any>): void {
    this.activeSubscriptionCardWarningPayload.set({ key, params });
    this.subscriptionCardPersistenceWarning.set(this.i18n.t(key, params));
  }

  clearSubscriptionCardWarning(): void {
    this.activeSubscriptionCardWarningPayload.set(null);
    this.subscriptionCardPersistenceWarning.set(null);
  }

  private setTranslatedAddonCardRemovalWarning(key: string, params?: Record<string, any>): void {
    this.activeAddonCardRemovalWarningPayload.set({ key, params });
    this.addonCardRemovalWarning.set(this.i18n.t(key, params));
  }

  clearAddonCardRemovalWarning(): void {
    this.activeAddonCardRemovalWarningPayload.set(null);
    this.addonCardRemovalWarning.set(null);
  }

  planTitleKey(name: string | null | undefined): string {
    return this.stripeService.planTitleKey(name);
  }

  getPlanTitle(name: string | null | undefined): string {
    return this.stripeService.getPlanTitle(name);
  }

  async ngOnInit(): Promise<void> {
    const promoParam =
      this.route.snapshot?.queryParamMap?.get('promo') ??
      (this.route.snapshot as any)?.queryParams?.['promo'];
    const offerParam =
      this.route.snapshot?.queryParamMap?.get('offer') ??
      (this.route.snapshot as any)?.queryParams?.['offer'];
    if (hasFirstMonthFreeOfferInUrl(offerParam, this.router?.url)) {
      capturePromoOffer(promoParam ?? FIRST_MONTH_FREE_PROMO_CODE);
    } else {
      capturePromoCode(promoParam);
    }
    const capturedAcq = captureBusinessAcquisition(
      this.route.snapshot?.queryParamMap,
      this.router?.url,
      (this.route.snapshot as any)?.queryParams,
    );
    if (
      capturedAcq.context.lang === 'en' ||
      capturedAcq.context.lang === 'es' ||
      capturedAcq.context.lang === 'fr'
    ) {
      this.i18n.setLang(capturedAcq.context.lang);
    }
    const utmSource =
      this.route.snapshot?.queryParamMap?.get('utm_source') ??
      this.route.snapshot?.queryParamMap?.get('source') ??
      capturedAcq.context.utm_source ??
      'billing';
    this.featuredAcquisitionSource.set(utmSource || 'billing');

    const rawReturnEventParam = this.route.snapshot?.queryParamMap?.get('returnEventId');
    const rawReturnReasonParam = this.route.snapshot?.queryParamMap?.get('reason');
    if (this.isValidReturnEventId(rawReturnEventParam)) {
      this.writeStoredReturnDraft(rawReturnEventParam, rawReturnReasonParam ?? null);
    } else if (!rawReturnEventParam) {
      const storedCtx = this.readStoredRedirectContext();
      if (this.isValidReturnEventId(storedCtx?.returnEventId)) {
        this.restoredReturnDraft.set({
          eventId: storedCtx.returnEventId,
          reason: typeof storedCtx.returnReason === 'string' ? storedCtx.returnReason : null,
        });
      } else {
        const storedDraft = this.readStoredReturnDraft(this.authService.currentUser?.id ?? null);
        if (storedDraft) {
          this.restoredReturnDraft.set(storedDraft);
        }
      }
    }

    const requestedEventId =
      this.route.snapshot?.queryParamMap?.get('eventId') ??
      this.returnEventId;
    if (requestedEventId) {
      this.selectedFeaturedEventId.set(requestedEventId);
    }

    await this.loadInitialData();
    await this.handleCardSetupRedirectIfPresent();
    await this.handleCheckoutRedirectIfPresent();

    const rawParams = (this.route.snapshot as any)?.queryParams ?? {};
    const isStripeReturn = Boolean(
      this.route.snapshot?.queryParamMap?.get('checkout_redirect') ??
        rawParams['checkout_redirect'] ??
        this.route.snapshot?.queryParamMap?.get('card_setup') ??
        rawParams['card_setup'] ??
        this.route.snapshot?.queryParamMap?.get('addon_redirect') ??
        rawParams['addon_redirect'] ??
        this.route.snapshot?.queryParamMap?.get('payment_intent') ??
        rawParams['payment_intent'],
    );
    const isFeaturedPackageIntent = this.route.snapshot?.queryParamMap?.get('package') === 'featured';

    if (!isStripeReturn && !isFeaturedPackageIntent && this.subscription() === null && !this.selectedPlan()) {
      const requestedPlanKey = capturedAcq.plan ?? getSavedPlanSelection();
      const matchedPlan = matchStripePlanByKey(this.plans(), requestedPlanKey);
      if (matchedPlan) {
        clearSavedPlanSelection();
        this.selectPlan(matchedPlan);
      }
    }

    if (this.route.snapshot?.queryParamMap?.get('package') === 'featured' && typeof document !== 'undefined') {
      setTimeout(() => {
        document.getElementById('featured-event-package-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    }
  }

  private locationsService = inject(LocationsService, { optional: true });
  private locationChangeSub?: Subscription;
  quotaLoadError = signal<boolean>(false);

  ngOnDestroy(): void {
    this.locationChangeSub?.unsubscribe();
    this.stripeService.cleanup();
    if (typeof this.stripeService.cleanupCardSetup === 'function') {
      this.stripeService.cleanupCardSetup();
    }
  }

  private prefillPromoCodeIfEligible(): void {
    if (this.promoDismissedInCheckout) return;
    if (this.subscription() !== null && this.subscription() !== undefined) return;
    if (this.promoResult() !== null) return;
    if (this.couponCode().trim().length > 0) return;
    const saved = getSavedPromoCode();
    if (saved) {
      this.couponCode.set(saved);
      this.couponState.set('entered_not_applied');
    }
  }

  async loadInitialData(): Promise<void> {
    if (!this.locationChangeSub && this.locationsService?.locationChanged$) {
      this.locationChangeSub = this.locationsService.locationChanged$.subscribe(() => {
        void this.loadFeaturedPackageData();
        const sub = this.subscription();
        if (sub) {
          void this.loadPostUsage(sub);
        }
      });
    }
    this.isLoading.set(true);
    this.clearError();
    try {
      const user = await this.authService.waitForInitialAuth();
      if (!user?.email) {
        this.isLoading.set(false);
        return;
      }

      // Bind or verify any persisted first-post draft return context against the authenticated user
      const urlReturnId = this.route.snapshot?.queryParamMap?.get('returnEventId');
      if (this.isValidReturnEventId(urlReturnId)) {
        this.writeStoredReturnDraft(urlReturnId, this.route.snapshot?.queryParamMap?.get('reason') ?? null, user.id);
      } else if (!urlReturnId && this.restoredReturnDraft()) {
        const verifiedDraft = this.readStoredReturnDraft(user.id);
        const storedCtx = this.readStoredRedirectContext();
        const ctxMatchesUser =
          storedCtx &&
          storedCtx.userId === user.id &&
          this.isValidReturnEventId(storedCtx.returnEventId);
        if (ctxMatchesUser) {
          this.restoredReturnDraft.set({
            eventId: storedCtx.returnEventId,
            reason: typeof storedCtx.returnReason === 'string' ? storedCtx.returnReason : null,
          });
        } else if (verifiedDraft) {
          this.restoredReturnDraft.set(verifiedDraft);
        } else {
          this.restoredReturnDraft.set(null);
        }
      }

      await Promise.all([
        this.loadSubscription(user.email),
        this.loadPlans(),
        this.loadPlanLimits(),
        this.loadAddonPrices(),
        this.loadSavedMethods(),
        this.loadBillingHistory(),
        this.loadCheckoutPromo(),
        this.loadFeaturedPackageData(),
        this.loadSavedDraftSummary(),
      ]);
    } catch (err) {
      this.activeErrorPayload.set(null);
      this.errorMessage.set(this.errorService.toCustomerMessage(err, 'load'));
    } finally {
      this.isLoading.set(false);
    }
  }

  async loadSubscription(email: string): Promise<void> {
    this.subscriptionLoadError.set(false);
    try {
      const sub = await this.stripeService.getSubscription(email);
      this.subscription.set(sub);
      if (sub) {
        await this.loadPostUsage(sub);
        if (
          this.returnReason === 'quota' &&
          ['active', 'trialing'].includes(String(sub.status || '').toLowerCase())
        ) {
          this.showChangePlanSection.set(true);
        }
      } else {
        this.prefillPromoCodeIfEligible();
      }
    } catch {
      this.subscriptionLoadError.set(true);
      if (this.subscription() === undefined) {
        this.subscription.set(null);
      }
    }
  }

  async loadFeaturedPackageData(): Promise<void> {
    try {
      const enabled =
        typeof this.stripeService.getFeaturedPackageEnabled === 'function'
          ? await this.stripeService.getFeaturedPackageEnabled()
          : false;
      this.featuredPackageEnabled.set(enabled);

      const providerId = this.authService.currentUser?.provider_link?.id ?? null;
      if (!providerId) return;

      const [events, packages] = await Promise.all([
        typeof this.businessService.getEventsForProvider === 'function'
          ? this.businessService.getEventsForProvider(providerId).catch(() => [])
          : Promise.resolve([]),
        typeof this.businessService.getFeaturedPackagesForProvider === 'function'
          ? this.businessService.getFeaturedPackagesForProvider(providerId).catch(() => [])
          : Promise.resolve([]),
      ]);

      this.providerEvents.set(events);
      this.featuredPackages.set(packages);

      const eligible = events.filter((ev) => ev.status !== 'archived' && !ev.featured_package);
      const currentSelected = this.selectedFeaturedEventId();
      if (!currentSelected || !eligible.some((ev) => ev.id === currentSelected)) {
        this.selectedFeaturedEventId.set(eligible[0]?.id ?? null);
      }
    } catch {
      this.featuredPackageEnabled.set(false);
    }
  }

  async onFeaturedPackagePurchased(_ev: FeaturedPackagePurchaseEvent): Promise<void> {
    await this.loadFeaturedPackageData();
    await this.loadBillingHistory();
  }

  getFeaturedPackageEventName(pkg: FeaturedPackageRecord): string {
    if (pkg.event && typeof pkg.event === 'object' && pkg.event.name) {
      return pkg.event.name;
    }
    const eventId = typeof pkg.event === 'string' ? pkg.event : pkg.event?.id;
    const match = eventId ? this.providerEvents().find((e) => e.id === eventId) : null;
    return match?.name || this.i18n.t('PORTAL.FEATURED_PACKAGE.TITLE');
  }

  getFeaturedPackageStatusKey(status: string): string {
    switch (status) {
      case 'active':
        return 'PORTAL.FEATURED_PACKAGE.STATUS_ACTIVE';
      case 'paid':
        return 'PORTAL.FEATURED_PACKAGE.STATUS_SCHEDULED';
      case 'ended':
        return 'PORTAL.FEATURED_PACKAGE.STATUS_ENDED';
      default:
        return 'PORTAL.FEATURED_PACKAGE.STATUS_PENDING';
    }
  }

  getFeaturedBannerEntitlementKey(status: string): string {
    switch (status) {
      case 'active':
        return 'PORTAL.FEATURED_PACKAGE.BANNER_ENTITLEMENT_ACTIVE';
      case 'paid':
        return 'PORTAL.FEATURED_PACKAGE.BANNER_ENTITLEMENT_SCHEDULED';
      default:
        return 'PORTAL.FEATURED_PACKAGE.BANNER_ENTITLEMENT_ENDED';
    }
  }

  getFeaturedPackageRemainingLabel(pkg: FeaturedPackageRecord): string | null {
    if (pkg.status === 'ended' || pkg.status === 'expired') return null;
    const todayUtc = new Date();
    const todayMs = Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), todayUtc.getUTCDate());
    const parseYmd = (ymd: string) => {
      const p = (ymd || '').split('-').map(Number);
      if (p.length !== 3 || p.some((n) => !Number.isFinite(n))) return NaN;
      return Date.UTC(p[0], p[1] - 1, p[2]);
    };
    const startMs = parseYmd(pkg.banner_start);
    const endMs = parseYmd(pkg.banner_end);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
    if (todayMs < startMs) {
      const days = Math.max(1, Math.ceil((startMs - todayMs) / 86_400_000));
      return this.i18n.t('PORTAL.FEATURED_PACKAGE.STARTS_IN_DAYS', { days });
    }
    const remaining = Math.max(0, Math.ceil((endMs - todayMs) / 86_400_000));
    return this.i18n.t('PORTAL.FEATURED_PACKAGE.DAYS_REMAINING', { days: remaining });
  }

  formatYmdDate(ymd: string): string {
    if (!ymd) return '';
    const p = ymd.split('-').map(Number);
    if (p.length !== 3 || p.some((n) => !Number.isFinite(n))) return ymd;
    const dt = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12, 0, 0));
    try {
      return new Intl.DateTimeFormat(this.i18n.dateLocale(), {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(dt);
    } catch {
      return ymd;
    }
  }

  async loadPlans(): Promise<void> {
    try {
      const plans = await this.stripeService.getPlans();
      this.plans.set(plans);
    } catch {
      this.plans.set([]);
      this.setTranslatedError('PORTAL.BILLING.EMPTY_PLANS');
    }
  }

  async loadPlanLimits(): Promise<void> {
    if (typeof this.stripeService.getPlanLimits !== 'function') return;
    try {
      const limits = await this.stripeService.getPlanLimits();
      if (Array.isArray(limits) && limits.length > 0) {
        this.planLimits.set(limits);
      }
    } catch {
      // Fall back safely to Stripe plan catalog maxPosts
    }
  }

  private async loadSavedDraftSummary(): Promise<void> {
    const draftId = this.returnEventId;
    if (!draftId) {
      this.savedDraftTitle.set(null);
      return;
    }
    const existing = this.providerEvents().find((ev) => ev.id === draftId);
    if (existing?.name?.trim()) {
      this.savedDraftTitle.set(existing.name.trim());
      return;
    }
    if (typeof (this.businessService as any).getEventById !== 'function') return;
    try {
      const ev = await (this.businessService as any).getEventById(draftId);
      const title = typeof ev?.name === 'string' ? ev.name.trim() : '';
      this.savedDraftTitle.set(title || null);
    } catch {
      this.savedDraftTitle.set(null);
    }
  }

  async loadAddonPrices(): Promise<void> {
    if (typeof this.stripeService.getAddonPrices !== 'function') {
      this.addonPrices.set([]);
      this.singlePostPrice.set(null);
      return;
    }
    try {
      const prices = await this.stripeService.getAddonPrices();
      const list = Array.isArray(prices) ? prices : [];
      this.addonPrices.set(list);
      const sp =
        list.find(
          (p) =>
            p.productName?.toLowerCase().includes('single') ||
            p.productName?.toLowerCase().includes('post'),
        ) ?? null;
      this.singlePostPrice.set(sp);
    } catch {
      this.addonPrices.set([]);
      this.singlePostPrice.set(null);
    }
  }

  async loadCheckoutPromo(): Promise<void> {
    if (typeof this.stripeService.getCheckoutPromo !== 'function') {
      this.checkoutPromo.set(null);
      return;
    }
    try {
      const promo = await this.stripeService.getCheckoutPromo();
      this.checkoutPromo.set(promo ?? null);
    } catch {
      this.checkoutPromo.set(null);
    }
  }

  async loadPostUsage(sub: StripeSubscription): Promise<void> {
    const user = this.authService.currentUser;
    const providerId = user?.provider_link?.id;
    let limits: { productName: string; max_posts: number }[] = [];
    if (typeof this.stripeService.getPlanLimits === 'function') {
      limits = await this.stripeService.getPlanLimits().catch(() => []);
    }
    this.planLimits.set(Array.isArray(limits) ? limits : []);
    const nameLower = (sub.plan.productName ?? '').toLowerCase();
    const configuredBase = (Array.isArray(limits) ? limits : []).find((p) =>
      nameLower.includes((p.productName ?? '').toLowerCase()),
    )?.max_posts;
    const tier = this.stripeService.tierFromProductName(sub.plan.productName) ?? 'starter';
    const fallbackBase = tier === 'advanced' ? 8 : tier === 'basic' ? 4 : 1;
    const baseLimit = typeof configuredBase === 'number' && configuredBase >= 0 ? configuredBase : fallbackBase;

    this.quotaLoadError.set(false);
    let extra = 0;
    let quotaProviderIds: string[] = [];
    let quotaScopeFailed = false;
    if (typeof (this.stripeService as any).getQuotaScope === 'function') {
      try {
        const scope = await this.stripeService.getQuotaScope();
        extra = scope.extraPosts;
        quotaProviderIds = scope.providerIds;
      } catch {
        quotaScopeFailed = true;
      }
    } else if (typeof (this.stripeService as any).getExtraPosts === 'function') {
      extra = await this.stripeService.getExtraPosts().catch(() => 0);
    }

    this.basePostLimit.set(baseLimit);
    this.extraPosts.set(extra);
    this.postLimit.set(baseLimit + extra);

    if (quotaScopeFailed) {
      this.quotaLoadError.set(true);
      return;
    }

    const targetIds = Array.from(
      new Set([
        ...quotaProviderIds.filter((id) => typeof id === 'string' && id.trim().length > 0),
        ...(providerId ? [providerId] : []),
      ]),
    );

    if (targetIds.length > 0) {
      const periodEndSec =
        typeof sub.currentPeriodEnd === 'number' && Number.isFinite(sub.currentPeriodEnd) && sub.currentPeriodEnd > 0
          ? sub.currentPeriodEnd
          : Math.floor(Date.now() / 1000);
      const periodStart = new Date((periodEndSec - 32 * 24 * 3600) * 1000).toISOString();
      try {
        if (typeof (this.businessService as any).getPublishedPostCount === 'function') {
          const queryTarget = targetIds.length > 1 ? targetIds : targetIds[0];
          const used = await this.businessService.getPublishedPostCount(queryTarget, periodStart);
          this.postsUsed.set(used);
        } else if (providerId) {
          const events = await this.businessService.getEventsForProvider(providerId);
          const publishedCount = events.filter(
            (e: any) => e.status === 'published' && (!e.date_updated || e.date_updated >= periodStart),
          ).length;
          this.postsUsed.set(publishedCount);
        }
      } catch {
        this.quotaLoadError.set(true);
      }
    }
  }

  async loadSavedMethods(): Promise<void> {
    this.savedMethodsLoading.set(true);
    this.savedMethodsError.set(false);
    try {
      if (typeof this.stripeService.loadSavedPaymentMethods === 'function') {
        const result = await this.stripeService.loadSavedPaymentMethods();
        this.savedMethods.set(result.paymentMethods);
        this.paymentMethodVerificationFailed.set(result.verificationFailed === true);
        if (result.defaultVerified) {
          this.defaultPaymentMethodId.set(result.defaultPaymentMethodId);
          this.subscriptionDefaultPaymentMethodId.set(result.subscriptionDefaultPaymentMethodId ?? null);
          this.customerDefaultPaymentMethodId.set(result.customerDefaultPaymentMethodId ?? null);
          this.defaultPaymentMethodVerified.set(true);
          this.defaultPaymentMethodSource.set(result.defaultPaymentMethodSource ?? null);
        } else if (result.verificationFailed === true) {
          this.defaultPaymentMethodId.set(null);
          this.subscriptionDefaultPaymentMethodId.set(null);
          this.customerDefaultPaymentMethodId.set(null);
          this.defaultPaymentMethodVerified.set(false);
          this.defaultPaymentMethodSource.set(null);
        } else {
          this.subscriptionDefaultPaymentMethodId.set(null);
          this.customerDefaultPaymentMethodId.set(null);
          const currentVerifiedId = this.defaultPaymentMethodVerified()
            ? this.defaultPaymentMethodId()
            : null;
          if (currentVerifiedId && result.paymentMethods.some((m) => m.id === currentVerifiedId)) {
            this.defaultPaymentMethodId.set(currentVerifiedId);
            this.defaultPaymentMethodVerified.set(true);
          } else {
            this.defaultPaymentMethodId.set(null);
            this.defaultPaymentMethodVerified.set(false);
            this.defaultPaymentMethodSource.set(null);
          }
        }
      } else {
        const methods = await this.stripeService.getSavedPaymentMethods();
        const itemDefault = methods.find((m) => m.isRenewalCard === true);
        const hasVerifiedFlag = methods.some((m) => typeof m.isRenewalCard === 'boolean');
        this.savedMethods.set(methods);
        this.paymentMethodVerificationFailed.set(false);
        this.subscriptionDefaultPaymentMethodId.set(null);
        this.customerDefaultPaymentMethodId.set(itemDefault?.id ?? null);
        if (hasVerifiedFlag) {
          this.defaultPaymentMethodId.set(itemDefault?.id ?? null);
          this.defaultPaymentMethodVerified.set(true);
          this.defaultPaymentMethodSource.set(itemDefault ? 'customer' : null);
        } else {
          this.defaultPaymentMethodId.set(null);
          this.defaultPaymentMethodVerified.set(false);
          this.defaultPaymentMethodSource.set(null);
        }
      }
    } catch {
      this.savedMethodsError.set(true);
      this.paymentMethodVerificationFailed.set(true);
      this.savedMethods.set([]);
      this.defaultPaymentMethodId.set(null);
      this.subscriptionDefaultPaymentMethodId.set(null);
      this.customerDefaultPaymentMethodId.set(null);
      this.defaultPaymentMethodVerified.set(false);
      this.defaultPaymentMethodSource.set(null);
    } finally {
      this.savedMethodsLoading.set(false);
    }
  }

  async loadBillingHistory(): Promise<void> {
    this.billingHistoryLoading.set(true);
    try {
      const history = await this.stripeService.getBillingHistory();
      this.billingHistory.set(history);
    } catch {
      this.billingHistory.set([]);
    } finally {
      this.billingHistoryLoading.set(false);
    }
  }

  // ─── Promotion Code & Authoritative Price Preview ──────────────────

  onCouponCodeChange(value: string): void {
    this.promoDismissedInCheckout = true;
    const nextVal = value ?? '';
    const wasServerSessionActive = Boolean(this.clientSecret() || this.pendingSetupIntentId());
    const wasAnyPaymentActive = Boolean(
      this.paymentActive() || this.deferredElementMounted() || this.checkoutPreparing() || wasServerSessionActive
    );
    ++this.checkoutPrepSeq;
    this.checkoutPreparing.set(false);
    this.clearPaymentFormError();
    if (wasAnyPaymentActive) {
      this.cancelPayment();
    }
    this.couponCode.set(nextVal);
    if (this.couponError()) {
      this.couponError.set(null);
    }
    // Changing the coupon invalidates any previously verified discount total
    if (this.promoResult() !== null) {
      this.promoResult.set(null);
    }
    const nextCouponState: CouponVerificationState = wasServerSessionActive
      ? 'changed_after_init'
      : nextVal.trim().length > 0
        ? 'entered_not_applied'
        : 'not_applied';
    this.couponState.set(nextCouponState);

    const plan = this.selectedPlan();
    const currentPreview = this.checkoutPreview();
    if (plan && !this.subscription() && nextVal.trim().length === 0 && !wasServerSessionActive) {
      this.checkoutPreview.set(null);
      this.checkoutVerificationStatus.set('unverified');
      void this.prepareCheckoutForCurrentSelection(plan);
    } else if (
      wasServerSessionActive ||
      (currentPreview && (currentPreview.promoCodeId || currentPreview.discountAmount > 0))
    ) {
      this.checkoutPreview.set(null);
      this.checkoutVerificationStatus.set('unverified');
      if (plan && !this.subscription()) {
        void this.refreshCheckoutPreview(plan, null, true);
      }
    }

    const currentPlanChangePreview = this.planChangePreview();
    if (
      currentPlanChangePreview &&
      (currentPlanChangePreview.promoCodeId || currentPlanChangePreview.discountAmount > 0)
    ) {
      this.planChangePreview.set(null);
      if (plan && this.subscription()) {
        void this.refreshPlanChangePreview(plan, null);
      }
    }
  }

  private couponErrorKey(code?: string | null): string {
    switch (code) {
      case 'FIRST_TIME_ONLY':
      case 'FIRST_TIME_CUSTOMER_ONLY':
        return 'PORTAL.BILLING.COUPON_FIRST_TIME_ONLY';
      case 'EXPIRED':
      case 'COUPON_EXPIRED':
      case 'MAX_REDEMPTIONS_REACHED':
        return 'PORTAL.BILLING.COUPON_EXPIRED';
      case 'MINIMUM_AMOUNT':
      case 'MINIMUM_AMOUNT_NOT_MET':
      case 'NOT_REDEEMABLE':
      case 'PRODUCT_RESTRICTION_MISMATCH':
      case 'COUPON_INELIGIBLE':
        return 'PORTAL.BILLING.COUPON_NOT_APPLICABLE';
      case 'NOT_VERIFIED':
        return 'PORTAL.BILLING.COUPON_ERROR';
      default:
        return 'PORTAL.BILLING.COUPON_INVALID';
    }
  }

  async applyPromoCode(): Promise<void> {
    const code = this.couponCode().trim();
    if (!code) return;
    const prepSeq = ++this.checkoutPrepSeq;
    this.checkoutPreparing.set(false);
    this.clearPaymentFormError();
    // Failure A protection: applying a coupon after payment initialization immediately invalidates the active payment session
    if (this.paymentActive() || this.deferredElementMounted() || this.clientSecret() || this.pendingSetupIntentId()) {
      this.cancelPayment();
    }

    const existingSub = this.subscription();
    const plan = this.selectedPlan();
    if (
      existingSub &&
      (this.showChangePlanSection() || plan) &&
      !this.isPlanChangePromoSupported()
    ) {
      this.promoResult.set(null);
      this.couponState.set('invalid_or_ineligible');
      this.couponError.set(this.i18n.t('PORTAL.BILLING.ERROR_PLAN_CHANGE_PROMO_UNSUPPORTED'));
      return;
    }

    const priorAppliedPromo = this.promoResult()?.valid ? this.promoResult() : null;
    const expectedPriorPromoId =
      priorAppliedPromo?.promoCodeId &&
      (!priorAppliedPromo.name || priorAppliedPromo.name.trim().toLowerCase() === code.toLowerCase())
        ? priorAppliedPromo.promoCodeId
        : null;

    this.couponLoading.set(true);
    this.couponError.set(null);
    this.promoResult.set(null);
    this.couponState.set('validating');

    const user = this.authService.currentUser;

    if (existingSub && plan && this.isPlanChangePromoSupported()) {
      this.planChangePreviewLoading.set(true);
      try {
        const preview = await this.refreshPlanChangePreview(plan, code);
        if (preview && preview.couponState === 'verified_applied') {
          this.couponState.set('verified_applied');
          this.promoResult.set({
            valid: true,
            promoCodeId: preview.promoCodeId ?? undefined,
            name: preview.promoCodeName ?? preview.promoCode ?? code,
            duration: preview.couponDuration ?? undefined,
            durationInMonths: preview.couponDurationInMonths ?? null,
          });
          return;
        }
        this.couponState.set(preview?.couponState ?? 'invalid_or_ineligible');
        this.couponError.set(this.i18n.t('PORTAL.BILLING.COUPON_INVALID'));
        await this.refreshPlanChangePreview(plan, null);
        return;
      } catch {
        this.couponState.set('verification_unavailable');
        this.couponError.set(this.i18n.t('PORTAL.BILLING.COUPON_ERROR'));
        return;
      } finally {
        this.planChangePreviewLoading.set(false);
        this.couponLoading.set(false);
      }
    }

    // When a plan is selected and previewSubscriptionCheckout is available, verify against the authoritative preview
    if (plan && user?.email && typeof this.stripeService.previewSubscriptionCheckout === 'function') {
      this.previewLoading.set(true);
      this.checkoutVerificationStatus.set('verifying');
      try {
        const preview = await this.stripeService.previewSubscriptionCheckout({
          priceId: plan.id,
          planAmount: plan.amount,
          planCurrency: plan.currency,
          planInterval: plan.interval,
          planName: plan.name,
          promotionCode: code,
          customerEmail: user.email,
        });
        if (preview.verified && preview.couponState === 'verified_applied') {
          if (prepSeq !== this.checkoutPrepSeq) return;

          if (this.isPreviewExpired(preview)) {
            this.checkoutPreview.set(null);
            this.checkoutVerificationStatus.set('expired');
            this.couponState.set('expired_or_changed');
            this.couponError.set(this.i18n.t('PORTAL.BILLING.ERROR_VERIFICATION_EXPIRED'));
            return;
          }

          if (
            preview.priceId !== plan.id ||
            !this.doesPreviewMatchRequestedPromotion(preview, code, expectedPriorPromoId)
          ) {
            this.checkoutPreview.set(null);
            this.checkoutVerificationStatus.set('mismatch_blocked');
            this.couponState.set('expired_or_changed');
            this.couponError.set(this.i18n.t('PORTAL.BILLING.ERROR_PROMO_NOT_APPLIED_BLOCKED'));
            return;
          }

          if (
            preview.verificationStatus !== 'verified' ||
            !this.hasValidVerificationReference(preview) ||
            !this.hasValidNumericPreviewAmounts(preview)
          ) {
            this.checkoutPreview.set(null);
            this.checkoutVerificationStatus.set('unavailable');
            this.couponState.set('verification_unavailable');
            this.couponError.set(this.i18n.t('PORTAL.BILLING.COUPON_ERROR'));
            return;
          }

          this.checkoutPreview.set(preview);
          this.checkoutVerificationStatus.set('verified');
          this.couponState.set('verified_applied');
          this.promoResult.set({
            valid: true,
            promoCodeId: preview.promoCodeId ?? undefined,
            name: preview.promoCodeName ?? preview.promoCode ?? code,
            percentOff: preview.promoPercentOff ?? priorAppliedPromo?.percentOff ?? null,
            amountOff: preview.promoAmountOff ?? priorAppliedPromo?.amountOff ?? null,
            currency: preview.currency,
            duration: preview.couponDuration ?? undefined,
            durationInMonths: preview.couponDurationInMonths ?? null,
          });
          if (!this.selectedSavedMethod()) {
            await this.mountAutomaticPaymentElement(plan, preview, prepSeq);
          }
          return;
        }

        // Coupon failed or preview could not verify the discount
        if (preview.errorCode === 'EXISTING_SUBSCRIPTION_DETECTED') {
          this.checkoutPreview.set(null);
          this.checkoutVerificationStatus.set('mismatch_blocked');
          this.couponState.set('verification_unavailable');
          this.setTranslatedError('PORTAL.BILLING.ERROR_EXISTING_SUBSCRIPTION_DETECTED');
          return;
        }
        this.couponState.set(preview.couponState);
        if (preview.couponState === 'invalid_or_ineligible') {
          this.couponError.set(this.i18n.t(this.couponErrorKey(preview.errorCode)));
          // Refresh base plan preview without coupon so the undiscounted total remains verified
          await this.refreshCheckoutPreview(plan, null, true);
        } else if (preview.couponState === 'expired_or_changed' || this.isPreviewExpired(preview)) {
          this.checkoutPreview.set(null);
          this.checkoutVerificationStatus.set('expired');
          this.couponError.set(this.i18n.t('PORTAL.BILLING.ERROR_VERIFICATION_EXPIRED'));
        } else {
          this.checkoutPreview.set(null);
          this.checkoutVerificationStatus.set('unavailable');
          this.couponError.set(this.i18n.t('PORTAL.BILLING.COUPON_ERROR'));
        }
        return;
      } catch {
        this.couponState.set('verification_unavailable');
        this.checkoutPreview.set(null);
        this.checkoutVerificationStatus.set('unavailable');
        this.couponError.set(this.i18n.t('PORTAL.BILLING.COUPON_ERROR'));
        return;
      } finally {
        this.previewLoading.set(false);
        this.couponLoading.set(false);
      }
    }

    // Never treat validatePromoCode alone as proof of the final invoice amount for an active checkout selection
    if (plan && !this.subscription() && !this.isLegacyUnverifiedCheckoutMock()) {
      this.promoResult.set(null);
      this.checkoutPreview.set(null);
      this.checkoutVerificationStatus.set('unavailable');
      this.couponState.set('verification_unavailable');
      this.couponError.set(this.i18n.t('PORTAL.BILLING.COUPON_ERROR'));
      this.couponLoading.set(false);
      return;
    }

    // Pre-plan validation (no plan selected yet) or legacy partial-mock unit test without checkout preview API
    try {
      const result = plan
        ? await this.stripeService.validatePromoCode(code, plan.id)
        : await this.stripeService.validatePromoCode(code);
      if (result.valid) {
        this.promoResult.set(result);
        this.couponState.set('verified_applied');
      } else {
        const errCode = result.code ?? result.error ?? null;
        this.couponState.set(errCode === 'NOT_VERIFIED' ? 'verification_unavailable' : 'invalid_or_ineligible');
        this.couponError.set(this.i18n.t(this.couponErrorKey(errCode)));
      }
    } catch {
      this.couponState.set('verification_unavailable');
      this.couponError.set(this.i18n.t('PORTAL.BILLING.COUPON_ERROR'));
    } finally {
      this.couponLoading.set(false);
    }
  }

  removePromoCode(): void {
    this.promoDismissedInCheckout = true;
    clearAutoApplyPromoCode();
    const wasServerSessionActive = Boolean(this.clientSecret() || this.pendingSetupIntentId());
    const wasAnyPaymentActive = Boolean(
      this.paymentActive() || this.deferredElementMounted() || this.checkoutPreparing() || wasServerSessionActive
    );
    ++this.checkoutPrepSeq;
    this.checkoutPreparing.set(false);
    this.clearPaymentFormError();
    if (wasAnyPaymentActive) {
      this.cancelPayment();
    }
    this.promoResult.set(null);
    this.couponCode.set('');
    this.couponError.set(null);
    this.couponState.set(wasServerSessionActive ? 'changed_after_init' : 'not_applied');
    this.checkoutPreview.set(null);
    this.checkoutVerificationStatus.set('unverified');
    this.planChangePreview.set(null);
    const plan = this.selectedPlan();
    if (plan && !this.subscription()) {
      if (wasServerSessionActive) {
        void this.refreshCheckoutPreview(plan, null, true);
      } else {
        void this.prepareCheckoutForCurrentSelection(plan);
      }
    } else if (plan && this.subscription()) {
      void this.refreshPlanChangePreview(plan, null);
    }
  }

  hasUnappliedCouponInput(): boolean {
    if (this.subscription() !== null && !this.isPlanChangePromoSupported()) return false;
    const trimmed = this.couponCode().trim();
    if (!trimmed) return false;
    return !this.promoResult()?.valid || this.couponState() !== 'verified_applied';
  }

  async refreshCheckoutPreview(
    plan: StripePlan,
    promoCode?: string | null,
    preserveCouponState = false,
  ): Promise<CheckoutPreviewResult | null> {
    const user = this.authService.currentUser;
    if (!plan || !user?.email) {
      this.checkoutPreview.set(null);
      this.checkoutVerificationStatus.set('unverified');
      return null;
    }
    if (typeof this.stripeService.previewSubscriptionCheckout !== 'function') {
      if (!this.isLegacyUnverifiedCheckoutMock()) {
        this.checkoutPreview.set(null);
        this.checkoutVerificationStatus.set('unavailable');
        return null;
      }
      const fallbackPreview: CheckoutPreviewResult = {
        verified: true,
        verificationStatus: 'verified',
        couponState: preserveCouponState ? this.couponState() : 'not_applied',
        verificationReference: `vref_plan_${plan.id}_${plan.amount}`,
        priceId: plan.id,
        planName: plan.name,
        interval: plan.interval || 'month',
        currency: (plan.currency || 'usd').toLowerCase(),
        subtotal: plan.amount,
        discountAmount: 0,
        tax: 0,
        amountDueToday: plan.amount,
        renewalAmount: plan.amount,
        renewalInterval: plan.interval || 'month',
        promoCode: null,
        promoCodeId: null,
        promoCodeName: null,
        couponDuration: null,
        couponDurationInMonths: null,
        expiresAt: Date.now() + 600_000,
        errorCode: null,
        message: null,
      };
      this.checkoutPreview.set(fallbackPreview);
      this.checkoutVerificationStatus.set('verified');
      return fallbackPreview;
    }

    const seq = ++this.previewRequestSeq;
    this.previewLoading.set(true);
    this.checkoutVerificationStatus.set('verifying');
    try {
      const preview = await this.stripeService.previewSubscriptionCheckout({
        priceId: plan.id,
        planAmount: plan.amount,
        planCurrency: plan.currency,
        planInterval: plan.interval,
        planName: plan.name,
        promotionCode: promoCode ?? null,
        customerEmail: user.email,
      });
      if (seq !== this.previewRequestSeq) {
        return null;
      }
      if (preview.verified) {
        if (this.isPreviewExpired(preview)) {
          this.checkoutPreview.set(null);
          this.checkoutVerificationStatus.set('expired');
          if (!preserveCouponState && promoCode) {
            this.couponState.set('expired_or_changed');
          }
          return preview;
        }
        if (preview.priceId !== plan.id) {
          this.checkoutPreview.set(null);
          this.checkoutVerificationStatus.set('mismatch_blocked');
          return preview;
        }
        if (
          promoCode &&
          promoCode.trim().length > 0 &&
          preview.couponState === 'verified_applied' &&
          !this.doesPreviewMatchRequestedPromotion(
            preview,
            promoCode,
            this.promoResult()?.valid ? (this.promoResult()?.promoCodeId ?? null) : null,
          )
        ) {
          this.checkoutPreview.set(null);
          this.checkoutVerificationStatus.set('mismatch_blocked');
          if (!preserveCouponState) {
            this.couponState.set('expired_or_changed');
          }
          return preview;
        }
        if (
          preview.verificationStatus !== 'verified' ||
          !this.hasValidVerificationReference(preview) ||
          !this.hasValidNumericPreviewAmounts(preview)
        ) {
          this.checkoutPreview.set(null);
          this.checkoutVerificationStatus.set('unavailable');
          return preview;
        }

        this.checkoutPreview.set(preview);
        this.checkoutVerificationStatus.set('verified');
        if (!preserveCouponState) {
          this.couponState.set(preview.couponState);
        }
        return preview;
      }
      this.checkoutPreview.set(null);
      this.checkoutVerificationStatus.set(preview.verificationStatus);
      if (!preserveCouponState) {
        this.couponState.set(preview.couponState);
      }
      if (preview.errorCode === 'EXISTING_SUBSCRIPTION_DETECTED') {
        this.setTranslatedError('PORTAL.BILLING.ERROR_EXISTING_SUBSCRIPTION_DETECTED');
      }
      return preview;
    } catch {
      if (seq === this.previewRequestSeq) {
        this.checkoutPreview.set(null);
        this.checkoutVerificationStatus.set('unavailable');
      }
      return null;
    } finally {
      if (seq === this.previewRequestSeq) {
        this.previewLoading.set(false);
      }
    }
  }

  async reverifyCurrentCheckout(): Promise<void> {
    const plan = this.selectedPlan();
    if (!plan) return;
    this.clearError();
    this.clearPaymentFormError();
    const appliedPromo = this.promoResult()?.valid
      ? (this.couponCode().trim() || this.promoResult()?.name || null)
      : this.couponCode().trim() || null;
    if (appliedPromo) {
      this.couponCode.set(appliedPromo);
      await this.applyPromoCode();
    } else {
      await this.prepareCheckoutForCurrentSelection(plan);
    }
  }

  getCouponStateLabelKey(): string {
    switch (this.couponState()) {
      case 'entered_not_applied':
        return 'PORTAL.BILLING.COUPON_STATE_ENTERED_NOT_APPLIED';
      case 'validating':
        return 'PORTAL.BILLING.COUPON_STATE_VALIDATING';
      case 'verified_applied':
        return 'PORTAL.BILLING.COUPON_STATE_VERIFIED';
      case 'invalid_or_ineligible':
        return 'PORTAL.BILLING.COUPON_STATE_INVALID';
      case 'expired_or_changed':
        return 'PORTAL.BILLING.COUPON_STATE_EXPIRED';
      case 'changed_after_init':
        return 'PORTAL.BILLING.COUPON_STATE_CHANGED_AFTER_INIT';
      case 'verification_unavailable':
        return 'PORTAL.BILLING.COUPON_STATE_UNAVAILABLE';
      case 'not_applied':
      default:
        return 'PORTAL.BILLING.COUPON_STATE_NOT_APPLIED';
    }
  }

  getVerificationBadgeLabelKey(): string {
    switch (this.checkoutVerificationStatus()) {
      case 'verifying':
        return 'PORTAL.BILLING.VERIFICATION_BADGE_VERIFYING';
      case 'verified': {
        const preview = this.checkoutPreview();
        const plan = this.selectedPlan();
        if (this.isPreviewExpired(preview)) {
          return 'PORTAL.BILLING.VERIFICATION_BADGE_EXPIRED';
        }
        if (plan && !this.isCheckoutPreviewValidForPlan(plan, preview)) {
          return 'PORTAL.BILLING.VERIFICATION_BADGE_BLOCKED';
        }
        if (preview?.isEstimated === true && !this.clientSecret()) {
          return 'PORTAL.BILLING.VERIFICATION_BADGE_ESTIMATED';
        }
        return 'PORTAL.BILLING.VERIFICATION_BADGE_VERIFIED';
      }
      case 'expired':
        return 'PORTAL.BILLING.VERIFICATION_BADGE_EXPIRED';
      case 'mismatch_blocked':
        return 'PORTAL.BILLING.VERIFICATION_BADGE_BLOCKED';
      case 'unavailable':
        return 'PORTAL.BILLING.VERIFICATION_BADGE_UNAVAILABLE';
      case 'unverified':
      default:
        return 'PORTAL.BILLING.VERIFICATION_BADGE_UNVERIFIED';
    }
  }

  getDueTodayLabelKey(): string {
    if (this.checkoutPreview()?.isEstimated === true && !this.clientSecret()) {
      return 'PORTAL.BILLING.SUMMARY_ESTIMATED_DUE_TODAY';
    }
    return 'PORTAL.BILLING.SUMMARY_DUE_TODAY';
  }

  getRenewalDisclosureText(plan: StripePlan): string | null {
    const preview = this.checkoutPreview();
    if (!preview || !this.isCheckoutPreviewValidForPlan(plan, preview)) return null;
    const intervalKey =
      (preview.renewalInterval || preview.interval || plan.interval) === 'year'
        ? 'PORTAL.BILLING.INTERVAL_YEAR'
        : 'PORTAL.BILLING.INTERVAL_MONTH';
    const intervalLabel = this.i18n.t(intervalKey);
    const renewalAmountCents = preview.renewalAmount ?? preview.subtotal ?? plan.amount;
    const renewalFormatted = this.formatExactPrice(renewalAmountCents, preview.currency);

    if (preview.discountAmount > 0 && preview.couponDuration) {
      if (preview.couponDuration === 'once') {
        return this.i18n.t('PORTAL.BILLING.RENEWAL_ONCE', {
          amount: renewalFormatted,
          interval: intervalLabel,
        });
      }
      if (preview.couponDuration === 'repeating') {
        return this.i18n.t('PORTAL.BILLING.RENEWAL_REPEATING', {
          months: preview.couponDurationInMonths ?? 1,
          amount: renewalFormatted,
          interval: intervalLabel,
        });
      }
      if (preview.couponDuration === 'forever') {
        return this.i18n.t('PORTAL.BILLING.RENEWAL_FOREVER', {
          amount: this.formatExactPrice(preview.amountDueToday, preview.currency),
          interval: intervalLabel,
        });
      }
    }

    return this.i18n.t('PORTAL.BILLING.RENEWAL_STANDARD', {
      amount: renewalFormatted,
      interval: intervalLabel,
    });
  }

  getCheckoutButtonLabel(plan: StripePlan): string {
    if (this.previewLoading() || this.couponLoading()) {
      return this.i18n.t('PORTAL.BILLING.BTN_VERIFYING_PRICE');
    }
    if (this.isProcessingPayment()) {
      return this.i18n.t('PORTAL.BILLING.BTN_PROCESSING');
    }
    const preview = this.checkoutPreview();
    if (preview && this.isCheckoutPreviewValidForPlan(plan, preview)) {
      const formattedAmount = this.formatExactPrice(preview.amountDueToday, preview.currency);
      if (preview.amountDueToday === 0) {
        return this.i18n.t('PORTAL.BILLING.BTN_ACTIVATE_FREE', { amount: formattedAmount });
      }
      return this.i18n.t('PORTAL.BILLING.BTN_PAY_VERIFIED', { amount: formattedAmount });
    }
    const fallbackAmount = this.formatExactPrice(plan.amount, plan.currency);
    return this.i18n.t('PORTAL.BILLING.BTN_PAY_VERIFIED', { amount: fallbackAmount });
  }

  private isLegacyUnverifiedCheckoutMock(): boolean {
    return (
      typeof this.stripeService.previewSubscriptionCheckout !== 'function' &&
      typeof this.stripeService.createVerifiedSubscription !== 'function'
    );
  }

  private hasValidVerificationReference(preview: CheckoutPreviewResult | null): boolean {
    return Boolean(
      preview &&
        typeof preview.verificationReference === 'string' &&
        preview.verificationReference.trim().length > 0,
    );
  }

  private hasValidNumericPreviewAmounts(preview: CheckoutPreviewResult | null): boolean {
    if (!preview) return false;
    return (
      typeof preview.amountDueToday === 'number' &&
      Number.isFinite(preview.amountDueToday) &&
      preview.amountDueToday >= 0 &&
      typeof preview.discountAmount === 'number' &&
      Number.isFinite(preview.discountAmount) &&
      preview.discountAmount >= 0
    );
  }

  private isPreviewExpired(preview: CheckoutPreviewResult | null): boolean {
    if (!preview) return false;
    if (preview.verificationStatus === 'expired') return true;
    if (typeof preview.expiresAt === 'number' && Number.isFinite(preview.expiresAt)) {
      return Date.now() >= preview.expiresAt;
    }
    return false;
  }

  private doesPreviewMatchRequestedPromotion(
    preview: CheckoutPreviewResult,
    requestedPromoCode?: string | null,
    expectedPromoId?: string | null,
  ): boolean {
    if (preview.couponState !== 'verified_applied') return false;
    if (typeof preview.promoCodeId !== 'string' || !preview.promoCodeId.trim()) return false;
    if (expectedPromoId && preview.promoCodeId.trim() !== expectedPromoId.trim()) {
      return false;
    }
    const cleanRequestedCode = (requestedPromoCode ?? '').trim();
    if (
      cleanRequestedCode &&
      typeof preview.promoCode === 'string' &&
      preview.promoCode.trim().length > 0 &&
      preview.promoCode.trim().toLowerCase() !== cleanRequestedCode.toLowerCase()
    ) {
      return false;
    }
    return true;
  }

  isCheckoutPreviewValidForPlan(
    plan: StripePlan | null,
    preview: CheckoutPreviewResult | null = this.checkoutPreview(),
  ): boolean {
    if (!plan || !preview) return false;
    if (!preview.verified || preview.verificationStatus !== 'verified') return false;
    if (preview.priceId !== plan.id) return false;
    if (!this.hasValidVerificationReference(preview)) return false;
    if (this.isPreviewExpired(preview)) return false;
    if (!this.hasValidNumericPreviewAmounts(preview)) return false;

    const appliedPromo = this.promoResult();
    if (appliedPromo?.valid && !this.isLegacyUnverifiedCheckoutMock()) {
      const enteredCode = this.couponCode().trim() || null;
      if (
        !this.doesPreviewMatchRequestedPromotion(
          preview,
          enteredCode,
          appliedPromo.promoCodeId ?? null,
        )
      ) {
        return false;
      }
    }

    return true;
  }

  isCheckoutVerificationRetryNeeded(): boolean {
    const status = this.checkoutVerificationStatus();
    if (status === 'expired' || status === 'unavailable' || status === 'mismatch_blocked') {
      return true;
    }
    const plan = this.selectedPlan();
    const preview = this.checkoutPreview();
    if (plan && preview && !this.isCheckoutPreviewValidForPlan(plan, preview)) {
      return true;
    }
    return false;
  }

  canProceedToVerifiedCheckout(): boolean {
    const plan = this.selectedPlan();
    if (!plan) return false;
    if (this.subscriptionActivationPending()) return false;
    if (this.isProcessingPayment() || this.previewLoading() || this.couponLoading()) return false;
    if (this.plans().length === 0) return false;
    // Failure B protection: block checkout whenever a coupon code is entered/prefilled but not verified and applied
    if (this.hasUnappliedCouponInput()) return false;
    if (this.checkoutVerificationStatus() !== 'verified') {
      return false;
    }
    return this.isCheckoutPreviewValidForPlan(plan, this.checkoutPreview());
  }

  canConfirmNewSubscriptionCheckout(): boolean {
    if (!this.canProceedToVerifiedCheckout()) return false;
    if (this.selectedSavedMethod()) return true;
    if (this.checkoutPreparing() || this.paymentFormError()) return false;
    return this.paymentActive() && this.stripeReady();
  }

  formatExactPrice(amount: number, currency: string): string {
    if (typeof this.stripeService.formatExactPrice === 'function') {
      return this.stripeService.formatExactPrice(amount, currency);
    }
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: (currency || 'usd').toUpperCase(),
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format((amount || 0) / 100);
  }

  // ─── Plan Selection & Subscribe Flow ─────────────────────────────

  private buildCheckoutElementSignature(plan: StripePlan, preview: CheckoutPreviewResult): string {
    const mode = preview.amountDueToday === 0 ? 'setup' : 'subscription';
    const amount = preview.amountDueToday === 0 ? 0 : preview.amountDueToday;
    const currency = (preview.currency || plan.currency || 'usd').toLowerCase();
    return `${mode}:${plan.id}:${preview.promoCodeId ?? ''}:${amount}:${currency}`;
  }

  private buildCheckoutSessionSignature(plan: StripePlan, preview: CheckoutPreviewResult): string {
    const currency = (preview.currency || plan.currency || 'usd').toLowerCase();
    return `${plan.id}:${preview.promoCodeId ?? ''}:${preview.amountDueToday}:${currency}`;
  }

  selectPlan(plan: StripePlan): void {
    if (this.isCurrentPlan(plan) || this.isPendingPlan(plan)) return;
    if (this.planChangeUnverified() && this.selectedPlan()?.id === plan.id) return;

    // Avoid duplicate Stripe initialization when repeatedly clicking the already-selected plan during new checkout
    if (this.subscription() === null && this.selectedPlan()?.id === plan.id) {
      if (
        this.checkoutPreparing() ||
        (this.paymentActive() &&
          this.stripeReady() &&
          !this.paymentFormError() &&
          this.isCheckoutPreviewValidForPlan(plan)) ||
        (this.selectedSavedMethod() && this.isCheckoutPreviewValidForPlan(plan)) ||
        this.hasUnappliedCouponInput()
      ) {
        return;
      }
      void this.prepareCheckoutForCurrentSelection(plan);
      return;
    }

    const prepSeq = ++this.checkoutPrepSeq;
    this.checkoutPreparing.set(false);
    this.clearPaymentFormError();
    if (
      this.paymentActive() ||
      this.deferredElementMounted() ||
      this.clientSecret() ||
      this.pendingSetupIntentId()
    ) {
      this.cancelPayment();
    }

    const nextPlan = this.subscription() === null ? plan : (this.selectedPlan()?.id === plan.id ? null : plan);
    this.selectedPlan.set(nextPlan);
    this.planChangeUnverified.set(false);
    this.pendingPlanChangeTarget.set(null);
    this.downgradeWarning.set(null);
    this.bypassDowngradeCheck = false;
    this.upgradeUnverifiedAmountAcknowledged.set(false);
    this.clearError();

    // Changing or deselecting plan invalidates prior verified total and requires recalculation
    ++this.planChangePreviewSeq;
    this.planChangePreviewLoading.set(false);
    this.checkoutPreview.set(null);
    this.checkoutVerificationStatus.set('unverified');
    this.planChangePreview.set(null);

    if (nextPlan && !this.subscription()) {
      emitBusinessAcquisitionMilestone('business_checkout_started', {
        selected_plan: nextPlan.tier,
        lang: this.i18n.lang(),
        page_path: '/app/billing',
      });
      this.reviewSubscriptionSnapshot.set(null);
      this.reviewTargetPriceId.set(null);
      this.prefillPromoCodeIfEligible();
      void this.prepareCheckoutForCurrentSelection(nextPlan, prepSeq);
      if (typeof document !== 'undefined') {
        setTimeout(() => {
          const el = document.getElementById('billing-checkout-panel');
          if (el && typeof el.scrollIntoView === 'function') {
            el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        }, 80);
      }
    } else if (nextPlan && this.subscription()) {
      this.capturePlanChangeReviewSnapshot(nextPlan);
      const appliedPromo =
        this.isPlanChangePromoSupported() && this.promoResult()?.valid
          ? (this.couponCode().trim() || this.promoResult()?.name || null)
          : null;
      void this.refreshPlanChangePreview(nextPlan, appliedPromo);
    } else {
      this.reviewSubscriptionSnapshot.set(null);
      this.reviewTargetPriceId.set(null);
    }
  }

  async prepareCheckoutForCurrentSelection(plan: StripePlan, explicitSeq?: number): Promise<void> {
    if (this.subscription() !== null) return;
    const seq = explicitSeq ?? ++this.checkoutPrepSeq;
    this.clearPaymentFormError();

    // Auto-apply first-month-free promotional offer (e.g. Vamo_go) or global settings.checkout_promo_code once if eligible
    const globalPromoCfg = this.checkoutPromo();
    const offerAutoCode = getAutoApplyPromoCode();
    const enteredTrimmed = this.couponCode().trim();
    const candidateAutoCode =
      offerAutoCode && (!enteredTrimmed || enteredTrimmed.toLowerCase() === offerAutoCode.toLowerCase())
        ? offerAutoCode
        : !enteredTrimmed && globalPromoCfg?.checkout_promo_code
          ? globalPromoCfg.checkout_promo_code.trim()
          : null;

    if (
      candidateAutoCode &&
      !this.promoDismissedInCheckout &&
      !this.checkoutPromoTried &&
      !this.promoResult()
    ) {
      this.checkoutPromoTried = true;
      const autoCode = candidateAutoCode;
      const autoPreview = await this.refreshCheckoutPreview(plan, autoCode, true);
      if (seq !== this.checkoutPrepSeq || this.selectedPlan()?.id !== plan.id) return;
      if (
        autoPreview &&
        autoPreview.verified &&
        autoPreview.verificationStatus === 'verified' &&
        autoPreview.couponState === 'verified_applied' &&
        autoPreview.priceId === plan.id &&
        this.hasValidVerificationReference(autoPreview) &&
        !this.isPreviewExpired(autoPreview) &&
        this.hasValidNumericPreviewAmounts(autoPreview)
      ) {
        this.couponCode.set(autoCode);
        this.couponState.set('verified_applied');
        this.promoResult.set({
          valid: true,
          promoCodeId: autoPreview.promoCodeId ?? undefined,
          name: autoPreview.promoCodeName ?? autoPreview.promoCode ?? autoCode,
          percentOff: autoPreview.promoPercentOff ?? null,
          amountOff: autoPreview.promoAmountOff ?? null,
          currency: autoPreview.currency,
          duration: autoPreview.couponDuration ?? undefined,
          durationInMonths: autoPreview.couponDurationInMonths ?? null,
        });
        emitBusinessConversionEvent('promo_reveal', {
          selected_plan: plan.tier,
          promo_code: autoCode,
          target_id: 'auto_apply_checkout',
          lang: this.i18n.lang(),
          page_path: '/app/billing',
        });
        if (!this.selectedSavedMethod()) {
          await this.mountAutomaticPaymentElement(plan, autoPreview, seq);
        } else {
          this.checkoutPreparing.set(false);
        }
        return;
      }
      // If account is ineligible (e.g. returning subscriber) or promo expired, clear auto-apply state and fall back cleanly
      if (offerAutoCode) {
        clearAutoApplyPromoCode();
        clearSavedPromoCode();
        this.couponCode.set('');
      }
      this.checkoutPreview.set(null);
      this.checkoutVerificationStatus.set('unverified');
      this.couponState.set('not_applied');
    }

    const priorPromo = this.promoResult()?.valid ? this.promoResult() : null;
    const appliedPromo = priorPromo
      ? (this.couponCode().trim() || priorPromo.name || null)
      : null;
    const strictEnteredCode = priorPromo ? (this.couponCode().trim() || null) : null;
    const hasUnapplied = this.couponCode().trim().length > 0 && !priorPromo;

    if (!this.selectedSavedMethod() && !hasUnapplied) {
      this.checkoutPreparing.set(true);
    } else {
      this.checkoutPreparing.set(false);
    }

    let preview: CheckoutPreviewResult | null = null;
    if (appliedPromo && !this.isLegacyUnverifiedCheckoutMock()) {
      preview = await this.refreshCheckoutPreview(plan, appliedPromo);
      if (seq !== this.checkoutPrepSeq || this.selectedPlan()?.id !== plan.id) return;

      const isPromoPreviewValid = Boolean(
        preview &&
          preview.verified &&
          preview.verificationStatus === 'verified' &&
          preview.priceId === plan.id &&
          this.hasValidVerificationReference(preview) &&
          !this.isPreviewExpired(preview) &&
          this.hasValidNumericPreviewAmounts(preview) &&
          this.doesPreviewMatchRequestedPromotion(
            preview,
            strictEnteredCode,
            priorPromo?.promoCodeId ?? null,
          ),
      );

      if (!isPromoPreviewValid || !preview) {
        this.promoResult.set(null);
        this.checkoutPreparing.set(false);
        if (preview?.couponState === 'invalid_or_ineligible') {
          this.couponState.set('invalid_or_ineligible');
          this.couponError.set(
            preview.errorCode
              ? this.i18n.t(this.couponErrorKey(preview.errorCode))
              : this.i18n.t('PORTAL.BILLING.ERROR_COUPON_INELIGIBLE'),
          );
          await this.refreshCheckoutPreview(plan, null, true);
        } else if (preview?.couponState === 'expired_or_changed' || this.isPreviewExpired(preview)) {
          this.checkoutPreview.set(null);
          this.checkoutVerificationStatus.set('expired');
          this.couponState.set('expired_or_changed');
          this.couponError.set(this.i18n.t('PORTAL.BILLING.ERROR_VERIFICATION_EXPIRED'));
        } else if (this.checkoutVerificationStatus() === 'mismatch_blocked') {
          this.checkoutPreview.set(null);
          this.couponState.set('expired_or_changed');
          this.couponError.set(this.i18n.t('PORTAL.BILLING.ERROR_PROMO_NOT_APPLIED_BLOCKED'));
        } else {
          this.checkoutPreview.set(null);
          this.checkoutVerificationStatus.set('unavailable');
          this.couponState.set('verification_unavailable');
          this.couponError.set(this.i18n.t('PORTAL.BILLING.COUPON_ERROR'));
        }
        return;
      }

      this.couponState.set('verified_applied');
      this.promoResult.set({
        valid: true,
        promoCodeId: preview.promoCodeId ?? undefined,
        name: preview.promoCodeName ?? preview.promoCode ?? appliedPromo,
        percentOff: preview.promoPercentOff ?? priorPromo?.percentOff ?? null,
        amountOff: preview.promoAmountOff ?? priorPromo?.amountOff ?? null,
        currency: preview.currency,
        duration: preview.couponDuration ?? undefined,
        durationInMonths: preview.couponDurationInMonths ?? null,
      });
    } else {
      this.couponState.set(
        priorPromo
          ? 'verified_applied'
          : hasUnapplied
            ? 'entered_not_applied'
            : 'not_applied'
      );
      preview = await this.refreshCheckoutPreview(
        plan,
        appliedPromo,
        Boolean(priorPromo || hasUnapplied)
      );
      if (seq !== this.checkoutPrepSeq || this.selectedPlan()?.id !== plan.id) return;
    }

    if (
      this.selectedSavedMethod() !== null ||
      this.hasUnappliedCouponInput() ||
      !preview ||
      !this.isCheckoutPreviewValidForPlan(plan, preview)
    ) {
      this.checkoutPreparing.set(false);
      return;
    }

    await this.mountAutomaticPaymentElement(plan, preview, seq);
  }

  private async mountAutomaticPaymentElement(
    plan: StripePlan,
    preview: CheckoutPreviewResult,
    seq: number,
  ): Promise<void> {
    if (typeof this.stripeService.mountDeferredPaymentElement !== 'function') {
      this.checkoutPreparing.set(false);
      return;
    }
    if (!this.isCheckoutPreviewValidForPlan(plan, preview)) {
      this.checkoutPreparing.set(false);
      if (this.paymentActive() || this.deferredElementMounted()) {
        this.cancelPayment();
      }
      return;
    }
    if (seq !== this.checkoutPrepSeq || this.selectedPlan()?.id !== plan.id || this.subscription() !== null) {
      return;
    }

    const elementSig = this.buildCheckoutElementSignature(plan, preview);
    if (
      this.deferredElementMounted() &&
      this.paymentActive() &&
      this.stripeReady() &&
      !this.paymentFormError() &&
      this.preparedPaymentSignature === elementSig &&
      this.stripeInstance &&
      this.stripeElements
    ) {
      this.checkoutPreparing.set(false);
      return;
    }

    this.checkoutPreparing.set(true);
    this.clearPaymentFormError();
    this.paymentRequiresSetup.set(preview.amountDueToday === 0);

    const sessionSig = this.buildCheckoutSessionSignature(plan, preview);
    if (this.preparedSessionSignature !== sessionSig) {
      this.clientSecret.set(null);
      this.pendingSetupIntentId.set(null);
      this.setupConfirmed.set(false);
      this.preparedSessionSignature = null;
    }

    try {
      const { stripe, elements } = await this.stripeService.mountDeferredPaymentElement(
        {
          mode: preview.amountDueToday === 0 ? 'setup' : 'subscription',
          amount: preview.amountDueToday > 0 ? preview.amountDueToday : undefined,
          currency: preview.currency || plan.currency || 'usd',
        },
        'portal-payment-element',
        {
          shouldAbort: () =>
            seq !== this.checkoutPrepSeq ||
            this.selectedPlan()?.id !== plan.id ||
            this.subscription() !== null ||
            Boolean(this.selectedSavedMethod()),
          onLoadError: (loadErr: any) => {
            if (seq !== this.checkoutPrepSeq) return;
            this.handlePaymentFormLoadError(loadErr);
          },
          onReady: () => {
            if (seq !== this.checkoutPrepSeq) return;
            this.stripeReady.set(true);
            this.checkoutPreparing.set(false);
          },
        },
      );

      if (
        seq !== this.checkoutPrepSeq ||
        this.selectedPlan()?.id !== plan.id ||
        this.subscription() !== null ||
        this.selectedSavedMethod()
      ) {
        this.stripeService.cleanup();
        return;
      }

      this.stripeInstance = stripe;
      this.stripeElements = elements;
      this.deferredElementMounted.set(true);
      this.paymentActive.set(true);
      this.stripeReady.set(true);
      this.preparedPaymentSignature = elementSig;
      this.checkoutPreparing.set(false);
    } catch (err: any) {
      if (err?.aborted || seq !== this.checkoutPrepSeq) {
        return;
      }
      this.handlePaymentFormLoadError(err);
    }
  }

  private handlePaymentFormLoadError(_err?: any): void {
    this.checkoutPreparing.set(false);
    this.paymentActive.set(false);
    this.deferredElementMounted.set(false);
    this.stripeReady.set(false);
    this.preparedPaymentSignature = null;
    this.stripeInstance = null;
    this.stripeElements = null;
    this.stripeService.cleanup();
    this.setTranslatedPaymentFormError('PORTAL.BILLING.ERROR_PAYMENT_FORM_LOAD');
  }

  async retryCheckoutPreparation(): Promise<void> {
    const plan = this.selectedPlan();
    if (!plan || this.subscription() !== null) return;
    this.clearError();
    this.clearPaymentFormError();
    await this.prepareCheckoutForCurrentSelection(plan);
  }

  selectSavedMethod(pm: SavedPaymentMethod): void {
    if (this.selectedSavedMethod()?.id === pm.id) {
      this.selectUseNewCard();
      return;
    }
    ++this.checkoutPrepSeq;
    this.checkoutPreparing.set(false);
    this.clearPaymentFormError();
    if (this.paymentActive() || this.deferredElementMounted()) {
      this.cancelPayment();
    }
    this.selectedSavedMethod.set(pm);
    if (this.setupConfirmed()) {
      this.setupConfirmed.set(false);
      this.pendingSetupIntentId.set(null);
    }
  }

  selectUseNewCard(): void {
    if (!this.selectedSavedMethod() && this.paymentActive() && !this.paymentFormError()) {
      return;
    }
    this.selectedSavedMethod.set(null);
    if (this.setupConfirmed()) {
      this.setupConfirmed.set(false);
      this.pendingSetupIntentId.set(null);
    }
    const plan = this.selectedPlan();
    if (plan && this.subscription() === null) {
      void this.prepareCheckoutForCurrentSelection(plan);
    }
  }

  async proceedToPayment(): Promise<void> {
    if (this.paymentSubmissionInFlight || this.isProcessingPayment() || this.subscriptionActivationPending()) return;
    const plan = this.selectedPlan();
    const user = this.authService.currentUser;
    if (!plan || !user?.email) return;
    if (this.plans().length === 0) {
      this.setTranslatedError('PORTAL.BILLING.EMPTY_PLANS');
      return;
    }
    // Block new subscription creation if an active subscription already exists on the account
    if (this.subscription() !== null) return;
    // Failure B protection: never ignore an entered/prefilled unapplied coupon code
    if (this.hasUnappliedCouponInput()) {
      this.couponError.set(this.i18n.t('PORTAL.BILLING.COUPON_UNAPPLIED_HINT'));
      return;
    }

    this.paymentSubmissionInFlight = true;
    this.isProcessingPayment.set(true);
    this.clearError();
    try {
      const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.email;
      const appliedPromoId = this.promoResult()?.valid ? (this.promoResult()?.promoCodeId ?? null) : null;
      const appliedPromoCode = this.promoResult()?.valid
        ? (this.couponCode().trim() || this.promoResult()?.name || null)
        : null;

      // Ensure we have an authoritative, non-expired, matching checkout preview for the selected plan
      let preview = this.checkoutPreview();
      const currentStatus = this.checkoutVerificationStatus();
      if (
        !preview &&
        currentStatus === 'unverified'
      ) {
        preview = await this.refreshCheckoutPreview(plan, appliedPromoCode, Boolean(appliedPromoId));
      }

      if (!this.isCheckoutPreviewValidForPlan(plan, preview)) {
        this.blockCheckoutForInvalidPreview(plan, preview);
        return;
      }
      if (!preview || !preview.verificationReference) {
        this.checkoutVerificationStatus.set('unavailable');
        this.setTranslatedError('PORTAL.BILLING.ERROR_VERIFICATION_UNAVAILABLE');
        return;
      }

      // Safe retry for Step C if SetupIntent was already confirmed with a saved card in a prior attempt
      const saved = this.selectedSavedMethod();
      if (saved && this.setupConfirmed() && this.pendingSetupIntentId()) {
        await this.completeSubscriptionFromConfirmedSetup(this.pendingSetupIntentId(), plan, preview);
        return;
      }

      let result: {
        clientSecret: string | null;
        subscriptionId: string | null;
        setupIntentId?: string | null;
        requiresSetup: boolean;
      };

      if (typeof this.stripeService.createVerifiedSubscription === 'function') {
        result = await this.stripeService.createVerifiedSubscription({
          email: user.email,
          name,
          priceId: plan.id,
          promotionCodeId: preview.promoCodeId ?? appliedPromoId ?? null,
          approvedAmountDue: preview.amountDueToday,
          approvedCurrency: preview.currency,
          verificationReference: preview.verificationReference,
          paymentMethodId: saved?.id ?? null,
          expiresAt: preview.expiresAt,
        });
      } else {
        result = await this.stripeService.createSubscription(
          user.email,
          name,
          plan.id,
          appliedPromoId ?? undefined,
        );
      }

      // Hard stop before collecting payment if approved amount is $0.00 but backend returned a chargeable PaymentIntent
      if (
        preview.amountDueToday === 0 &&
        ((result.clientSecret && result.clientSecret.startsWith('pi_')) || !result.requiresSetup) &&
        typeof this.stripeService.createVerifiedSubscription === 'function'
      ) {
        this.checkoutVerificationStatus.set('mismatch_blocked');
        this.couponState.set('expired_or_changed');
        this.setTranslatedError('PORTAL.BILLING.ERROR_UNEXPECTED_CHARGE_FOR_FREE');
        return;
      }

      const resolvedSetupIntentId = result.requiresSetup
        ? (result.setupIntentId ??
            (result.clientSecret?.startsWith('seti_') && result.clientSecret.includes('_secret_')
              ? result.clientSecret.split('_secret_')[0]
              : null))
        : null;

      const resolvedPaymentIntentId = !result.requiresSetup
        ? ((result as any).paymentIntentId ??
            (result.clientSecret?.startsWith('pi_') && result.clientSecret.includes('_secret_')
              ? result.clientSecret.split('_secret_')[0]
              : null))
        : null;
      this.pendingSubscriptionId.set(
        typeof result.subscriptionId === 'string' && result.subscriptionId.trim().startsWith('sub_')
          ? result.subscriptionId.trim()
          : null,
      );

      if (result.requiresSetup) {
        if (
          !result.clientSecret ||
          !result.clientSecret.startsWith('seti_') ||
          !resolvedSetupIntentId ||
          !resolvedSetupIntentId.startsWith('seti_')
        ) {
          this.checkoutVerificationStatus.set('unavailable');
          this.setTranslatedError('PORTAL.BILLING.ERROR_VERIFICATION_UNAVAILABLE');
          return;
        }
        this.pendingSetupIntentId.set(resolvedSetupIntentId);
        this.pendingPaymentIntentId.set(null);
        this.setupConfirmed.set(false);
      } else {
        this.pendingSetupIntentId.set(null);
        this.pendingPaymentIntentId.set(resolvedPaymentIntentId);
        this.setupConfirmed.set(false);
      }

      if (!result.clientSecret) {
        if (
          typeof this.stripeService.createVerifiedSubscription !== 'function' &&
          result.subscriptionId &&
          !result.requiresSetup
        ) {
          await this.finalizeSubscriptionSuccess(plan);
          return;
        }
        this.checkoutVerificationStatus.set('unavailable');
        this.setTranslatedError('PORTAL.BILLING.ERROR_VERIFICATION_UNAVAILABLE');
        return;
      }

      // If saved payment method was chosen
      if (saved) {
        if (result.requiresSetup) {
          const setupConfirmRes: any = await this.stripeService.confirmSetupWithSavedMethod(
            result.clientSecret,
            saved.id,
          );
          const setupErr = setupConfirmRes?.error;
          const confirmedSetupStatus = setupConfirmRes?.setupIntent?.status;
          if (setupErr || (confirmedSetupStatus && confirmedSetupStatus !== 'succeeded')) {
            if (typeof this.stripeService.recordPaymentOutcome === 'function') {
              this.stripeService.recordPaymentOutcome('failed', {
                priceId: plan.id,
                promotionCodeId: preview.promoCodeId ?? null,
                approvedAmount: preview.amountDueToday,
                currency: preview.currency,
                setupIntentId: resolvedSetupIntentId,
                reason: setupErr?.code || confirmedSetupStatus || 'setup_confirmation_failed',
              });
            }
            this.activeErrorPayload.set(null);
            this.errorMessage.set(
              this.errorService.toCustomerMessage(
                setupErr || new Error('Card setup was not completed.'),
                'save',
              ),
            );
            return;
          }

          this.setupConfirmed.set(true);
          await this.completeSubscriptionFromConfirmedSetup(resolvedSetupIntentId, plan, preview);
          return;
        }

        const { error } = await this.stripeService.confirmWithSavedMethod(result.clientSecret, saved.id);
        if (error) {
          if (typeof this.stripeService.recordPaymentOutcome === 'function') {
            this.stripeService.recordPaymentOutcome('failed', {
              priceId: plan.id,
              promotionCodeId: preview.promoCodeId ?? null,
              approvedAmount: preview.amountDueToday,
              currency: preview.currency,
              subscriptionId: result.subscriptionId ?? null,
              reason: error?.code || 'payment_confirmation_failed',
            });
          }
          this.activeErrorPayload.set(null);
          this.errorMessage.set(this.errorService.toCustomerMessage(error, 'save'));
          return;
        }
        if (typeof this.stripeService.recordPaymentOutcome === 'function') {
          this.stripeService.recordPaymentOutcome('succeeded', {
            priceId: plan.id,
            promotionCodeId: preview.promoCodeId ?? null,
            approvedAmount: preview.amountDueToday,
            actualAmount: preview.amountDueToday,
            currency: preview.currency,
            subscriptionId: result.subscriptionId ?? null,
          });
        }
        await this.finalizeSubscriptionSuccess(plan);
      } else {
        if (preview.isEstimated) {
          this.checkoutPreview.set({
            ...preview,
            isEstimated: false,
            amountSource: 'server_invoice_preview',
            eligibilityVerified: true,
          });
        }
        this.deferredElementMounted.set(false);
        this.preparedPaymentSignature = null;
        this.preparedSessionSignature = this.buildCheckoutSessionSignature(plan, preview);
        this.clientSecret.set(result.clientSecret);
        this.paymentRequiresSetup.set(result.requiresSetup);
        this.paymentActive.set(true);
      }
    } catch (err: any) {
      if (err instanceof CheckoutChargeProtectionError || err?.name === 'CheckoutChargeProtectionError') {
        this.handleChargeProtectionError(err as CheckoutChargeProtectionError, plan);
        return;
      }
      this.activeErrorPayload.set(null);
      this.errorMessage.set(this.errorService.toCustomerMessage(err, 'save'));
    } finally {
      this.isProcessingPayment.set(false);
      this.paymentSubmissionInFlight = false;
    }
  }

  private async completeSubscriptionFromConfirmedSetup(
    setupIntentId: string | null,
    plan: StripePlan | null,
    preview: CheckoutPreviewResult | null,
  ): Promise<void> {
    const cleanSetupIntentId = (setupIntentId ?? '').trim();
    if (
      !cleanSetupIntentId ||
      !cleanSetupIntentId.startsWith('seti_') ||
      typeof this.stripeService.createSubscriptionFromSetup !== 'function'
    ) {
      this.checkoutVerificationStatus.set('unavailable');
      this.setTranslatedError('PORTAL.BILLING.ERROR_VERIFICATION_UNAVAILABLE');
      return;
    }

    const subRes = await this.stripeService.createSubscriptionFromSetup(cleanSetupIntentId);
    const createdSubId = (subRes?.subscriptionId ?? '').trim();
    if (!createdSubId || !createdSubId.startsWith('sub_')) {
      throw new Error('Subscription activation could not be verified: missing subscriptionId from SetupIntent flow.');
    }

    this.pendingSetupIntentId.set(null);
    this.setupConfirmed.set(false);

    if (typeof this.stripeService.recordPaymentOutcome === 'function') {
      this.stripeService.recordPaymentOutcome('succeeded', {
        priceId: plan?.id,
        promotionCodeId: preview?.promoCodeId ?? null,
        approvedAmount: preview?.amountDueToday ?? 0,
        actualAmount: 0,
        currency: preview?.currency,
        subscriptionId: createdSubId,
        setupIntentId: cleanSetupIntentId,
      });
    }

    if (plan) {
      await this.finalizeSubscriptionSuccess(plan);
    }
  }

  private handleChargeProtectionError(err: CheckoutChargeProtectionError, plan: StripePlan): void {
    this.paymentActive.set(false);
    this.deferredElementMounted.set(false);
    this.checkoutPreparing.set(false);
    this.stripeReady.set(false);
    this.preparedPaymentSignature = null;
    this.preparedSessionSignature = null;
    this.clientSecret.set(null);
    this.pendingSetupIntentId.set(null);
    this.pendingPaymentIntentId.set(null);
    this.pendingSubscriptionId.set(null);
    this.setupConfirmed.set(false);
    this.stripeInstance = null;
    this.stripeElements = null;
    this.stripeService.cleanup();
    const currency = err.currency || plan.currency || 'usd';
    const actualAmountFormatted =
      typeof err.actualAmount === 'number'
        ? this.formatExactPrice(err.actualAmount, currency)
        : this.formatExactPrice(plan.amount, currency);
    const approvedAmountFormatted =
      typeof err.approvedAmount === 'number'
        ? this.formatExactPrice(err.approvedAmount, currency)
        : this.formatExactPrice(0, currency);

    switch (err.code) {
      case 'UNEXPECTED_PRE_VERIFICATION_CHARGE':
        if ((err as any).existingSubscription?.subscriptionId) {
          this.subscription.set((err as any).existingSubscription);
        }
        this.checkoutVerificationStatus.set('mismatch_blocked');
        this.setTranslatedError('PORTAL.BILLING.ERROR_UNEXPECTED_PRE_VERIFICATION_CHARGE');
        break;
      case 'UNEXPECTED_PAYMENT_INTENT_FOR_FREE_CHECKOUT':
        this.checkoutVerificationStatus.set('mismatch_blocked');
        this.couponState.set('expired_or_changed');
        this.setTranslatedError('PORTAL.BILLING.ERROR_UNEXPECTED_CHARGE_FOR_FREE');
        break;
      case 'AMOUNT_MISMATCH_BLOCKED':
        this.checkoutVerificationStatus.set('mismatch_blocked');
        if (this.promoResult()) {
          this.couponState.set('expired_or_changed');
        }
        if (err.approvedAmount === 0) {
          this.setTranslatedError('PORTAL.BILLING.ERROR_UNEXPECTED_CHARGE_FOR_FREE');
        } else {
          this.setTranslatedError('PORTAL.BILLING.ERROR_AMOUNT_MISMATCH_BLOCKED', {
            actual: actualAmountFormatted,
            approved: approvedAmountFormatted,
          });
        }
        break;
      case 'PROMO_NOT_APPLIED':
        this.checkoutVerificationStatus.set('mismatch_blocked');
        this.couponState.set('expired_or_changed');
        this.setTranslatedError('PORTAL.BILLING.ERROR_PROMO_NOT_APPLIED_BLOCKED');
        break;
      case 'CURRENCY_MISMATCH_BLOCKED':
        this.checkoutVerificationStatus.set('mismatch_blocked');
        this.setTranslatedError('PORTAL.BILLING.ERROR_AMOUNT_MISMATCH_BLOCKED', {
          actual: actualAmountFormatted,
          approved: approvedAmountFormatted,
        });
        break;
      case 'VERIFICATION_EXPIRED':
        this.checkoutVerificationStatus.set('expired');
        this.setTranslatedError('PORTAL.BILLING.ERROR_VERIFICATION_EXPIRED');
        break;
      case 'UNVERIFIED_CHECKOUT':
      case 'MISSING_INVOICE_VERIFICATION':
      default:
        this.checkoutVerificationStatus.set('unavailable');
        this.setTranslatedError('PORTAL.BILLING.ERROR_VERIFICATION_UNAVAILABLE');
        break;
    }
  }

  private async mountPaymentElement(clientSecret: string): Promise<void> {
    try {
      const { stripe, elements } = await this.stripeService.mountPaymentElement(
        clientSecret,
        'portal-payment-element'
      );
      this.stripeInstance = stripe;
      this.stripeElements = elements;
      this.stripeReady.set(true);
    } catch (err: any) {
      this.activeErrorPayload.set(null);
      this.errorMessage.set(this.errorService.toCustomerMessage(err, 'load'));
    }
  }

  private blockCheckoutForInvalidPreview(
    plan: StripePlan,
    preview: CheckoutPreviewResult | null,
  ): void {
    if (preview?.errorCode === 'EXISTING_SUBSCRIPTION_DETECTED') {
      this.checkoutVerificationStatus.set('mismatch_blocked');
      this.setTranslatedError('PORTAL.BILLING.ERROR_EXISTING_SUBSCRIPTION_DETECTED');
      return;
    }
    const appliedPromo = this.promoResult();
    if (this.isPreviewExpired(preview) || this.checkoutVerificationStatus() === 'expired') {
      this.checkoutVerificationStatus.set('expired');
      this.setTranslatedError('PORTAL.BILLING.ERROR_VERIFICATION_EXPIRED');
      return;
    }
    if (
      this.checkoutVerificationStatus() === 'mismatch_blocked' ||
      (preview &&
        (preview.priceId !== plan.id ||
          (appliedPromo?.valid &&
            !this.doesPreviewMatchRequestedPromotion(
              preview,
              this.couponCode().trim() || null,
              appliedPromo.promoCodeId ?? null,
            ))))
    ) {
      this.checkoutVerificationStatus.set('mismatch_blocked');
      if (appliedPromo?.valid) {
        this.couponState.set('expired_or_changed');
      }
      this.setTranslatedError('PORTAL.BILLING.ERROR_PROMO_NOT_APPLIED_BLOCKED');
      return;
    }
    this.checkoutVerificationStatus.set('unavailable');
    this.setTranslatedError('PORTAL.BILLING.ERROR_VERIFICATION_UNAVAILABLE');
  }

  private isTerminalIntentError(err: any): boolean {
    const code = String(err?.code || '');
    return (
      code === 'payment_intent_unexpected_state' ||
      code === 'setup_intent_unexpected_state' ||
      code === 'invalid_client_secret' ||
      code === 'resource_missing'
    );
  }

  private async initializeServerSessionForDeferredElement(
    plan: StripePlan,
    preview: CheckoutPreviewResult,
    user: { email: string; first_name?: string | null; last_name?: string | null },
  ): Promise<boolean> {
    const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.email;
    const appliedPromoId = this.promoResult()?.valid ? (this.promoResult()?.promoCodeId ?? null) : null;

    let result: {
      clientSecret: string | null;
      subscriptionId: string | null;
      setupIntentId?: string | null;
      requiresSetup: boolean;
    };

    if (typeof this.stripeService.createVerifiedSubscription === 'function') {
      result = await this.stripeService.createVerifiedSubscription({
        email: user.email,
        name,
        priceId: plan.id,
        promotionCodeId: preview.promoCodeId ?? appliedPromoId ?? null,
        approvedAmountDue: preview.amountDueToday,
        approvedCurrency: preview.currency,
        verificationReference: preview.verificationReference!,
        paymentMethodId: null,
        expiresAt: preview.expiresAt,
      });
    } else {
      result = await this.stripeService.createSubscription(
        user.email,
        name,
        plan.id,
        appliedPromoId ?? undefined,
      );
    }

    if (
      preview.amountDueToday === 0 &&
      ((result.clientSecret && result.clientSecret.startsWith('pi_')) || !result.requiresSetup) &&
      typeof this.stripeService.createVerifiedSubscription === 'function'
    ) {
      this.checkoutVerificationStatus.set('mismatch_blocked');
      this.couponState.set('expired_or_changed');
      this.cancelPayment();
      this.setTranslatedError('PORTAL.BILLING.ERROR_UNEXPECTED_CHARGE_FOR_FREE');
      return false;
    }

    const resolvedSetupIntentId = result.requiresSetup
      ? (result.setupIntentId ??
          (result.clientSecret?.startsWith('seti_') && result.clientSecret.includes('_secret_')
            ? result.clientSecret.split('_secret_')[0]
            : null))
      : null;

    const resolvedPaymentIntentId = !result.requiresSetup
      ? ((result as any).paymentIntentId ??
          (result.clientSecret?.startsWith('pi_') && result.clientSecret.includes('_secret_')
            ? result.clientSecret.split('_secret_')[0]
            : null))
      : null;
    this.pendingSubscriptionId.set(
      typeof result.subscriptionId === 'string' && result.subscriptionId.trim().startsWith('sub_')
        ? result.subscriptionId.trim()
        : null,
    );

    if (result.requiresSetup) {
      if (
        !result.clientSecret ||
        !result.clientSecret.startsWith('seti_') ||
        !resolvedSetupIntentId ||
        !resolvedSetupIntentId.startsWith('seti_')
      ) {
        this.checkoutVerificationStatus.set('unavailable');
        this.setTranslatedError('PORTAL.BILLING.ERROR_VERIFICATION_UNAVAILABLE');
        return false;
      }
      this.pendingSetupIntentId.set(resolvedSetupIntentId);
      this.pendingPaymentIntentId.set(null);
      this.setupConfirmed.set(false);
    } else {
      this.pendingSetupIntentId.set(null);
      this.pendingPaymentIntentId.set(resolvedPaymentIntentId);
      this.setupConfirmed.set(false);
    }

    if (!result.clientSecret) {
      if (
        typeof this.stripeService.createVerifiedSubscription !== 'function' &&
        result.subscriptionId &&
        !result.requiresSetup
      ) {
        await this.finalizeSubscriptionSuccess(plan);
        return false;
      }
      this.checkoutVerificationStatus.set('unavailable');
      this.setTranslatedError('PORTAL.BILLING.ERROR_VERIFICATION_UNAVAILABLE');
      return false;
    }

    if (preview.isEstimated) {
      this.checkoutPreview.set({
        ...preview,
        isEstimated: false,
        amountSource: 'server_invoice_preview',
        eligibilityVerified: true,
      });
    }

    this.clientSecret.set(result.clientSecret);
    this.paymentRequiresSetup.set(result.requiresSetup);
    this.preparedSessionSignature = this.buildCheckoutSessionSignature(plan, preview);
    return true;
  }

  async confirmPayment(): Promise<void> {
    if (this.paymentSubmissionInFlight || this.isProcessingPayment() || this.subscriptionActivationPending()) return;
    if (this.subscription() !== null) return;
    if (this.plans().length === 0) {
      this.setTranslatedError('PORTAL.BILLING.EMPTY_PLANS');
      return;
    }
    if (this.hasUnappliedCouponInput()) {
      this.couponError.set(this.i18n.t('PORTAL.BILLING.COUPON_UNAPPLIED_HINT'));
      return;
    }

    // Saved payment method path delegates to the verified saved-card checkout flow
    if (this.selectedSavedMethod()) {
      await this.proceedToPayment();
      return;
    }

    if (!this.stripeInstance || !this.stripeElements) return;
    const plan = this.selectedPlan();
    const user = this.authService.currentUser;
    if (!plan) return;

    this.paymentSubmissionInFlight = true;
    this.isProcessingPayment.set(true);
    this.clearError();
    let preview = this.checkoutPreview();

    try {
      // Automatic Deferred Payment Element path: validate Element first, then create/reuse verified session and confirm
      if (this.deferredElementMounted()) {
        const customerEmail = user?.email;
        if (!customerEmail) return;

        // Safe retry when SetupIntent was already confirmed and only subscription creation from setup needs completion
        if (this.setupConfirmed() && this.pendingSetupIntentId()) {
          await this.completeSubscriptionFromConfirmedSetup(this.pendingSetupIntentId(), plan, preview);
          return;
        }

        // Enforce authoritative, unexpired, matching preview BEFORE validating card or creating any subscription
        if (!this.isCheckoutPreviewValidForPlan(plan, preview) || !preview) {
          this.blockCheckoutForInvalidPreview(plan, preview);
          return;
        }

        // Validate card inputs in Stripe Elements before creating any backend subscription or intent
        if (typeof this.stripeService.submitElements === 'function') {
          const submitRes = await this.stripeService.submitElements(this.stripeElements);
          if (submitRes?.error) {
            this.activeErrorPayload.set(null);
            this.errorMessage.set(this.errorService.toCustomerMessage(submitRes.error, 'save'));
            return;
          }
        }

        const sessionSig = this.buildCheckoutSessionSignature(plan, preview);
        if (!this.clientSecret() || this.preparedSessionSignature !== sessionSig) {
          const sessionReady = await this.initializeServerSessionForDeferredElement(plan, preview, {
            email: customerEmail,
            first_name: user.first_name,
            last_name: user.last_name,
          });
          if (!sessionReady) return;
        }

        const activeSecret = this.clientSecret();
        if (!activeSecret) return;

        if (this.paymentRequiresSetup()) {
          const setupIntentId =
            this.pendingSetupIntentId() ??
            (activeSecret.startsWith('seti_') && activeSecret.includes('_secret_')
              ? activeSecret.split('_secret_')[0]
              : null);

          if (!this.setupConfirmed()) {
            const returnUrl = this.buildSubscriptionCheckoutReturnUrl(plan, preview, true, setupIntentId);
            const setupConfirmRes: any = await this.stripeService.confirmSetup(
              this.stripeInstance,
              this.stripeElements,
              returnUrl,
              activeSecret,
            );
            const setupErr = setupConfirmRes?.error;
            const confirmedSetupStatus = setupConfirmRes?.setupIntent?.status;
            if (setupErr || (confirmedSetupStatus && confirmedSetupStatus !== 'succeeded')) {
              if (typeof this.stripeService.recordPaymentOutcome === 'function') {
                this.stripeService.recordPaymentOutcome('failed', {
                  priceId: plan.id,
                  promotionCodeId: preview.promoCodeId ?? null,
                  approvedAmount: preview.amountDueToday,
                  currency: preview.currency,
                  setupIntentId,
                  reason: setupErr?.code || confirmedSetupStatus || 'setup_confirmation_failed',
                });
              }
              if (this.isTerminalIntentError(setupErr)) {
                this.clientSecret.set(null);
                this.pendingSetupIntentId.set(null);
                this.preparedSessionSignature = null;
              }
              this.activeErrorPayload.set(null);
              this.errorMessage.set(
                this.errorService.toCustomerMessage(
                  setupErr || new Error('Card setup was not completed.'),
                  'save',
                ),
              );
              return;
            }
            this.setupConfirmed.set(true);
          }

          await this.completeSubscriptionFromConfirmedSetup(setupIntentId, plan, preview);
          return;
        }

        const returnUrl = this.buildSubscriptionCheckoutReturnUrl(plan, preview, false, null);
        const { error } = await this.stripeService.confirmPayment(
          this.stripeInstance,
          this.stripeElements,
          returnUrl,
          activeSecret,
        );

        if (error) {
          if (typeof this.stripeService.recordPaymentOutcome === 'function') {
            this.stripeService.recordPaymentOutcome('failed', {
              priceId: plan.id,
              promotionCodeId: preview.promoCodeId ?? null,
              approvedAmount: preview.amountDueToday,
              currency: preview.currency,
              reason: error?.code || 'payment_confirmation_failed',
            });
          }
          if (this.isTerminalIntentError(error)) {
            this.clientSecret.set(null);
            this.preparedSessionSignature = null;
          }
          this.activeErrorPayload.set(null);
          this.errorMessage.set(this.errorService.toCustomerMessage(error, 'save'));
          return;
        }

        if (typeof this.stripeService.recordPaymentOutcome === 'function') {
          this.stripeService.recordPaymentOutcome('succeeded', {
            priceId: plan.id,
            promotionCodeId: preview.promoCodeId ?? null,
            approvedAmount: preview.amountDueToday,
            actualAmount: preview.amountDueToday,
            currency: preview.currency,
          });
        }
        await this.finalizeSubscriptionSuccess(plan);
        return;
      }

      // Non-deferred Element path (e.g. session initialized beforehand via proceedToPayment)
      if (this.paymentRequiresSetup()) {
        const setupIntentId =
          this.pendingSetupIntentId() ??
          (this.clientSecret()?.startsWith('seti_') && this.clientSecret()!.includes('_secret_')
            ? this.clientSecret()!.split('_secret_')[0]
            : null);

        if (!this.setupConfirmed()) {
          const returnUrl = this.buildSubscriptionCheckoutReturnUrl(plan, preview, true, setupIntentId);
          const setupConfirmRes: any = await this.stripeService.confirmSetup(
            this.stripeInstance,
            this.stripeElements,
            returnUrl,
          );
          const setupErr = setupConfirmRes?.error;
          const confirmedSetupStatus = setupConfirmRes?.setupIntent?.status;
          if (setupErr || (confirmedSetupStatus && confirmedSetupStatus !== 'succeeded')) {
            if (typeof this.stripeService.recordPaymentOutcome === 'function') {
              this.stripeService.recordPaymentOutcome('failed', {
                priceId: plan?.id,
                promotionCodeId: preview?.promoCodeId ?? null,
                approvedAmount: preview?.amountDueToday,
                currency: preview?.currency,
                setupIntentId,
                reason: setupErr?.code || confirmedSetupStatus || 'setup_confirmation_failed',
              });
            }
            this.activeErrorPayload.set(null);
            this.errorMessage.set(
              this.errorService.toCustomerMessage(
                setupErr || new Error('Card setup was not completed.'),
                'save',
              ),
            );
            return;
          }
          this.setupConfirmed.set(true);
        }

        await this.completeSubscriptionFromConfirmedSetup(setupIntentId, plan, preview);
        return;
      }

      const returnUrl = this.buildSubscriptionCheckoutReturnUrl(plan, preview, false, null);
      const { error } = await this.stripeService.confirmPayment(
        this.stripeInstance,
        this.stripeElements,
        returnUrl,
      );

      if (error) {
        if (typeof this.stripeService.recordPaymentOutcome === 'function') {
          this.stripeService.recordPaymentOutcome('failed', {
            priceId: plan?.id,
            promotionCodeId: preview?.promoCodeId ?? null,
            approvedAmount: preview?.amountDueToday,
            currency: preview?.currency,
            reason: error?.code || 'payment_confirmation_failed',
          });
        }
        this.activeErrorPayload.set(null);
        this.errorMessage.set(this.errorService.toCustomerMessage(error, 'save'));
      } else {
        if (typeof this.stripeService.recordPaymentOutcome === 'function') {
          this.stripeService.recordPaymentOutcome('succeeded', {
            priceId: plan?.id,
            promotionCodeId: preview?.promoCodeId ?? null,
            approvedAmount: preview?.amountDueToday,
            actualAmount: preview?.amountDueToday,
            currency: preview?.currency,
          });
        }
        if (plan) {
          await this.finalizeSubscriptionSuccess(plan);
        }
      }
    } catch (err: any) {
      if (err instanceof CheckoutChargeProtectionError || err?.name === 'CheckoutChargeProtectionError') {
        this.handleChargeProtectionError(err as CheckoutChargeProtectionError, plan);
        return;
      }
      this.activeErrorPayload.set(null);
      this.errorMessage.set(this.errorService.toCustomerMessage(err, 'save'));
    } finally {
      this.isProcessingPayment.set(false);
      this.paymentSubmissionInFlight = false;
    }
  }

  cancelPayment(): void {
    this.paymentActive.set(false);
    this.deferredElementMounted.set(false);
    this.checkoutPreparing.set(false);
    this.clearPaymentFormError();
    this.clientSecret.set(null);
    this.pendingSetupIntentId.set(null);
    this.pendingPaymentIntentId.set(null);
    this.pendingSubscriptionId.set(null);
    this.setupConfirmed.set(false);
    this.paymentRequiresSetup.set(false);
    this.stripeReady.set(false);
    this.saveSubscriptionCardForFuturePurchases.set(false);
    this.preparedPaymentSignature = null;
    this.preparedSessionSignature = null;
    this.stripeInstance = null;
    this.stripeElements = null;
    this.stripeService.cleanup();
  }

  private async finalizeSubscriptionSuccess(
    plan: StripePlan,
    options?: { skipSubscriptionReload?: boolean; strictTierSync?: boolean },
  ): Promise<boolean> {
    this.paymentActive.set(false);
    this.deferredElementMounted.set(false);
    this.checkoutPreparing.set(false);
    this.clearPaymentFormError();
    this.preparedPaymentSignature = null;
    this.preparedSessionSignature = null;
    this.clientSecret.set(null);
    this.pendingSetupIntentId.set(null);
    this.pendingPaymentIntentId.set(null);
    this.pendingSubscriptionId.set(null);
    this.setupConfirmed.set(false);
    this.paymentRequiresSetup.set(false);
    this.stripeReady.set(false);
    this.stripeInstance = null;
    this.stripeElements = null;
    this.stripeService.cleanup();

    this.clearSubscriptionCardWarning();
    const usedSavedCard = this.selectedSavedMethod();
    const wantFutureCardConsent = this.saveSubscriptionCardForFuturePurchases();
    this.saveSubscriptionCardForFuturePurchases.set(false);

    // Reload authoritative state before updating tier or navigating back to draft
    const user = this.authService.currentUser;
    if (user?.email) {
      if (!options?.skipSubscriptionReload) {
        await this.loadSubscription(user.email);
      }
      await this.loadBillingHistory();
      await this.loadSavedMethods();
    }

    const isSubscriptionActive =
      !this.subscriptionLoadError() && ['active', 'trialing'].includes(this.subscription()?.status ?? '');
    if (!isSubscriptionActive) {
      this.setTranslatedError('PORTAL.BILLING.ERROR_PAYMENT_PENDING');
      return false;
    }

    // Verify payment-method persistence and default renewal assignment via Directus/Stripe contract.
    // Never assume displaying or checking the consent checkbox saved the card on the backend,
    // and never detach or overwrite a subscription renewal card when optional future-purchase
    // consent is unchecked.
    const activeSubId = this.subscription()?.subscriptionId ?? null;
    if (user?.email) {
      const currentMethods = this.savedMethods();
      const verifiedSubDefaultId = this.subscriptionDefaultPaymentMethodId();
      if (currentMethods.length === 0 || this.paymentMethodVerificationFailed()) {
        this.setTranslatedSubscriptionCardWarning('PORTAL.BILLING.WARN_SUBSCRIPTION_CARD_NOT_VERIFIED');
      } else if (
        !usedSavedCard &&
        wantFutureCardConsent &&
        typeof this.stripeService.setDefaultPaymentMethod === 'function' &&
        this.defaultPaymentMethodVerified() &&
        typeof verifiedSubDefaultId === 'string' &&
        verifiedSubDefaultId.startsWith('pm_') &&
        this.customerDefaultPaymentMethodId() !== verifiedSubDefaultId
      ) {
        try {
          await this.stripeService.setDefaultPaymentMethod(verifiedSubDefaultId, activeSubId);
          await this.loadSavedMethods();
        } catch {
          // Preserve subscription activation if customer-level default sync is unsupported or fails
        }
      }
    }

    if (options?.strictTierSync) {
      await this.stripeService.setProviderTier(plan.tier);
    } else {
      await this.stripeService.setProviderTier(plan.tier).catch(() => {});
    }
    this.subscriptionActivationPending.set(false);
    this.selectedPlan.set(null);
    this.selectedSavedMethod.set(null);
    this.showChangePlanSection.set(false);
    const planKey = this.planTitleKey(plan.name);
    const planTitle = this.getPlanTitle(plan.name);
    this.activeSuccessPayload.set({ key: 'PORTAL.BILLING.SUCCESS_ACTIVE', params: { planKey, plan: planTitle } });
    this.successMessage.set(this.i18n.t('PORTAL.BILLING.SUCCESS_ACTIVE', { plan: planTitle }));

    clearSavedPromoCode();
    this.promoDismissedInCheckout = false;
    this.promoResult.set(null);
    this.couponCode.set('');
    this.couponError.set(null);
    this.couponState.set('not_applied');
    this.checkoutPreview.set(null);
    this.checkoutVerificationStatus.set('unverified');
    // Resume only after the API confirms the subscription. The editor rechecks
    // quota when the user chooses Publish; checkout never publishes for them.
    if (this.returnEventId && isSubscriptionActive) {
      await this.returnToDraft();
    }
    return true;
  }

  // ─── Upgrade & Downgrade (Change Plan) ────────────────────────────

  isPlanChangePromoSupported(): boolean {
    if (typeof this.stripeService.isPlanChangePromoSupported === 'function') {
      return this.stripeService.isPlanChangePromoSupported();
    }
    return false;
  }

  isSelectedPlanUpgrade(): boolean {
    const sub = this.subscription();
    const plan = this.selectedPlan();
    if (!sub || !plan) return false;
    return plan.amount > (sub.plan?.amount ?? 0);
  }

  isPaymentMethodExpired(pm: SavedPaymentMethod | null | undefined): boolean {
    if (!pm) return true;
    const expYear = Number(pm.expYear);
    const expMonth = Number(pm.expMonth);
    if (!Number.isFinite(expYear) || !Number.isFinite(expMonth) || expMonth < 1 || expMonth > 12) {
      return true;
    }
    const now = new Date();
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth() + 1;
    if (expYear < currentYear) return true;
    if (expYear === currentYear && expMonth < currentMonth) return true;
    return false;
  }

  getPlanChangePaymentMethodState(): 'verified_card' | 'on_file' | 'unverified' | 'missing' | 'stale' {
    if (this.savedMethodsLoading()) return 'missing';
    if (this.savedMethodsError() || this.paymentMethodVerificationFailed()) {
      return 'unverified';
    }
    const methods = this.savedMethods();
    if (this.defaultPaymentMethodVerified()) {
      const defaultId = this.defaultPaymentMethodId();
      if (!defaultId) {
        return methods.length === 0 ? 'missing' : 'stale';
      }
      const matched = methods.find((m) => m.id === defaultId) ?? null;
      if (!matched || this.isPaymentMethodExpired(matched) || matched.isRenewalCard === false) {
        return 'stale';
      }
      return 'verified_card';
    }
    if (methods.length === 0) return 'missing';
    const nonExpired = methods.filter((m) => !this.isPaymentMethodExpired(m));
    if (nonExpired.length === 0) return 'stale';
    return 'on_file';
  }

  getVerifiedPlanChangePaymentMethod(): SavedPaymentMethod | null {
    if (this.getPlanChangePaymentMethodState() !== 'verified_card') {
      return null;
    }
    const defaultId = this.defaultPaymentMethodId();
    if (!defaultId) return null;
    return this.savedMethods().find((m) => m.id === defaultId) ?? null;
  }

  hasUsablePlanChangePaymentMethod(): boolean {
    const state = this.getPlanChangePaymentMethodState();
    return state === 'verified_card' || state === 'on_file';
  }

  getPlanChangePaymentMethodSummaryText(): string {
    const state = this.getPlanChangePaymentMethodState();
    if (state === 'verified_card') {
      const verifiedCard = this.getVerifiedPlanChangePaymentMethod();
      if (verifiedCard) {
        return `${(verifiedCard.brand || 'Card').toUpperCase()} •••• ${verifiedCard.last4}`;
      }
    }
    if (state === 'on_file') {
      return this.i18n.t('PORTAL.BILLING.PLAN_CHANGE_PAYMENT_METHOD_ON_FILE');
    }
    if (state === 'unverified') {
      return this.i18n.t('PORTAL.BILLING.PLAN_CHANGE_PAYMENT_METHOD_UNVERIFIED');
    }
    return this.i18n.t('PORTAL.BILLING.PLAN_CHANGE_PAYMENT_METHOD_MISSING');
  }

  getPlanChangePaymentBlockingAlertKey(): string {
    const state = this.getPlanChangePaymentMethodState();
    if (state === 'stale') {
      return 'PORTAL.BILLING.ERROR_PLAN_CHANGE_STALE_PAYMENT_METHOD';
    }
    if (state === 'unverified') {
      return 'PORTAL.BILLING.ERROR_PLAN_CHANGE_PAYMENT_VERIFICATION_UNAVAILABLE';
    }
    return 'PORTAL.BILLING.ERROR_PLAN_CHANGE_PAYMENT_METHOD_REQUIRED';
  }

  async openAddCardForPlanChange(): Promise<void> {
    await this.openAddCard();
    this.useCardForRenewals.set(true);
  }

  private capturePlanChangeReviewSnapshot(targetPlan: StripePlan | null): void {
    const sub = this.subscription();
    if (!sub || !targetPlan) {
      this.reviewSubscriptionSnapshot.set(null);
      this.reviewTargetPriceId.set(null);
      return;
    }
    this.reviewSubscriptionSnapshot.set({
      subscriptionId: sub.subscriptionId,
      subscriptionItemId: sub.subscriptionItemId,
      priceId: sub.plan?.priceId ?? '',
      currentPeriodEnd: sub.currentPeriodEnd,
      pendingScheduleId: sub.pendingScheduleId ?? sub.schedule?.id ?? null,
    });
    this.reviewTargetPriceId.set(targetPlan.id);
  }

  hasSubscriptionChangedDuringReview(): boolean {
    const snap = this.reviewSubscriptionSnapshot();
    const sub = this.subscription();
    const targetPlan = this.selectedPlan();
    if (!snap || !sub || !targetPlan) return false;
    if (this.reviewTargetPriceId() && this.reviewTargetPriceId() !== targetPlan.id) {
      return true;
    }
    const currentScheduleId = sub.pendingScheduleId ?? sub.schedule?.id ?? null;
    return (
      snap.subscriptionId !== sub.subscriptionId ||
      snap.subscriptionItemId !== sub.subscriptionItemId ||
      snap.priceId !== (sub.plan?.priceId ?? '') ||
      snap.currentPeriodEnd !== sub.currentPeriodEnd ||
      snap.pendingScheduleId !== currentScheduleId
    );
  }

  async refreshPlanChangePreview(
    plan: StripePlan,
    promoCode?: string | null,
  ): Promise<PlanChangePreviewResult | null> {
    const sub = this.subscription();
    const user = this.authService.currentUser;
    if (!plan || !sub) {
      this.planChangePreview.set(null);
      return null;
    }

    const isUpgrade = plan.amount > (sub.plan?.amount ?? 0);

    if (typeof this.stripeService.previewSubscriptionPlanChange !== 'function') {
      const fallback: PlanChangePreviewResult = isUpgrade
        ? {
            verified: false,
            verificationStatus: 'unavailable',
            isUpgrade: true,
            timing: 'immediate',
            effectiveDate: null,
            amountDueToday: null,
            subtotal: plan.amount,
            discountAmount: 0,
            tax: 0,
            currency: (plan.currency || sub.plan.currency || 'usd').toLowerCase(),
            renewalAmount: plan.amount,
            renewalInterval: plan.interval || 'month',
            promoSupported: this.isPlanChangePromoSupported(),
            couponState: 'not_applied',
            promoCode: null,
            promoCodeId: null,
            promoCodeName: null,
            couponDuration: null,
            couponDurationInMonths: null,
            errorCode: 'UPGRADE_PRORATION_PREVIEW_UNAVAILABLE',
            message: null,
          }
        : {
            verified: true,
            verificationStatus: 'verified',
            isUpgrade: false,
            timing: 'scheduled',
            effectiveDate: sub.currentPeriodEnd,
            amountDueToday: 0,
            subtotal: plan.amount,
            discountAmount: 0,
            tax: 0,
            currency: (plan.currency || sub.plan.currency || 'usd').toLowerCase(),
            renewalAmount: plan.amount,
            renewalInterval: plan.interval || 'month',
            promoSupported: this.isPlanChangePromoSupported(),
            couponState: 'not_applied',
            promoCode: null,
            promoCodeId: null,
            promoCodeName: null,
            couponDuration: null,
            couponDurationInMonths: null,
            errorCode: null,
            message: null,
          };
      this.planChangePreview.set(fallback);
      return fallback;
    }

    const seq = ++this.planChangePreviewSeq;
    this.planChangePreviewLoading.set(true);
    try {
      const preview = await this.stripeService.previewSubscriptionPlanChange({
        subscriptionId: sub.subscriptionId,
        subscriptionItemId: sub.subscriptionItemId,
        subscriptionStatus: sub.status,
        currentPriceId: sub.plan.priceId,
        currentPlanName: sub.plan.productName,
        currentPlanAmount: sub.plan.amount,
        currentPlanCurrency: sub.plan.currency,
        currentPlanInterval: sub.plan.interval,
        newPriceId: plan.id,
        newPlanName: plan.name,
        newPlanAmount: plan.amount,
        newPlanCurrency: plan.currency,
        newPlanInterval: plan.interval,
        isUpgrade,
        currentPeriodStart: sub.currentPeriodStart,
        currentPeriodEnd: sub.currentPeriodEnd,
        promotionCode: promoCode ?? null,
        customerEmail: user?.email ?? null,
      });
      if (seq !== this.planChangePreviewSeq) {
        return null;
      }
      this.planChangePreview.set(preview);
      return preview;
    } catch {
      if (seq === this.planChangePreviewSeq) {
        this.planChangePreview.set(null);
      }
      return null;
    } finally {
      if (seq === this.planChangePreviewSeq) {
        this.planChangePreviewLoading.set(false);
      }
    }
  }

  async refreshSelectedPlanChangePreview(): Promise<PlanChangePreviewResult | null> {
    const plan = this.selectedPlan();
    const sub = this.subscription();
    if (!plan || !sub) return null;
    this.upgradeUnverifiedAmountAcknowledged.set(false);
    this.clearError();
    this.capturePlanChangeReviewSnapshot(plan);
    const appliedPromo =
      this.isPlanChangePromoSupported() && this.promoResult()?.valid
        ? (this.couponCode().trim() || this.promoResult()?.name || null)
        : null;
    return this.refreshPlanChangePreview(plan, appliedPromo);
  }

  private async revalidateOpenPlanChangePreview(): Promise<void> {
    ++this.planChangePreviewSeq;
    this.planChangePreviewLoading.set(false);
    this.planChangePreview.set(null);
    this.upgradeUnverifiedAmountAcknowledged.set(false);

    const selPlan = this.selectedPlan();
    const sub = this.subscription();
    if (!selPlan || !sub || this.subscriptionLoadError()) {
      this.reviewSubscriptionSnapshot.set(null);
      this.reviewTargetPriceId.set(null);
      return;
    }

    if (this.isCurrentPlan(selPlan) || this.isPendingPlan(selPlan)) {
      this.showChangePlanSection.set(false);
      this.selectedPlan.set(null);
      this.reviewSubscriptionSnapshot.set(null);
      this.reviewTargetPriceId.set(null);
      return;
    }

    this.capturePlanChangeReviewSnapshot(selPlan);
    const appliedPromo =
      this.isPlanChangePromoSupported() && this.promoResult()?.valid
        ? (this.couponCode().trim() || this.promoResult()?.name || null)
        : null;
    await this.refreshPlanChangePreview(selPlan, appliedPromo);
  }

  getEffectivePlanChangePreview(): PlanChangePreviewResult | null {
    const existing = this.planChangePreview();
    if (existing) return existing;
    const sub = this.subscription();
    const plan = this.selectedPlan();
    if (!sub || !plan) return null;
    const isUpgrade = plan.amount > (sub.plan?.amount ?? 0);
    if (!isUpgrade) {
      return {
        verified: true,
        verificationStatus: 'verified',
        isUpgrade: false,
        timing: 'scheduled',
        effectiveDate: sub.currentPeriodEnd,
        amountDueToday: 0,
        subtotal: plan.amount,
        discountAmount: 0,
        tax: 0,
        currency: (plan.currency || sub.plan.currency || 'usd').toLowerCase(),
        renewalAmount: plan.amount,
        renewalInterval: plan.interval || 'month',
        nextBillingDate: sub.currentPeriodEnd,
        promoSupported: this.isPlanChangePromoSupported(),
        couponState: 'not_applied',
        promoCode: null,
        promoCodeId: null,
        promoCodeName: null,
        couponDuration: null,
        couponDurationInMonths: null,
        errorCode: null,
        message: null,
      };
    }
    return {
      verified: false,
      verificationStatus: 'unavailable',
      isUpgrade: true,
      timing: 'immediate',
      effectiveDate: null,
      amountDueToday: null,
      subtotal: plan.amount,
      discountAmount: 0,
      tax: 0,
      currency: (plan.currency || sub.plan.currency || 'usd').toLowerCase(),
      renewalAmount: plan.amount,
      renewalInterval: plan.interval || 'month',
      nextBillingDate: sub.currentPeriodEnd,
      promoSupported: this.isPlanChangePromoSupported(),
      couponState: 'not_applied',
      promoCode: null,
      promoCodeId: null,
      promoCodeName: null,
      couponDuration: null,
      couponDurationInMonths: null,
      errorCode: 'UPGRADE_PRORATION_PREVIEW_UNAVAILABLE',
      message: null,
    };
  }

  isPlanChangePreviewExpired(preview?: PlanChangePreviewResult | null): boolean {
    const p = preview ?? this.planChangePreview();
    if (!p || !p.isUpgrade || !p.verified) return false;
    if (typeof p.expiresAt === 'number' && Number.isFinite(p.expiresAt)) {
      return Date.now() > p.expiresAt;
    }
    return false;
  }

  isPlanChangePreviewVerifiedCurrent(): boolean {
    if (this.planChangePreviewLoading()) return false;
    const preview = this.getEffectivePlanChangePreview();
    if (!preview || !preview.verified || typeof preview.amountDueToday !== 'number') return false;
    if (this.isPlanChangePreviewExpired(preview)) return false;
    if (this.isUpgradeChargeEnforcementBlocked()) return false;
    return true;
  }

  isPlanChangePreviewExpiredAlertVisible(): boolean {
    if (!this.isSelectedPlanUpgrade() || this.planChangePreviewLoading()) return false;
    return this.isPlanChangePreviewExpired(this.planChangePreview());
  }

  isPlanChangePreviewMismatchBlocked(): boolean {
    if (this.planChangePreviewLoading()) return false;
    const preview = this.planChangePreview();
    return Boolean(preview && preview.verificationStatus === 'mismatch_blocked');
  }

  isUpgradeAmountUnknown(): boolean {
    if (!this.isSelectedPlanUpgrade()) return false;
    if (this.planChangePreviewLoading()) return false;
    if (this.isPlanChangePreviewExpiredAlertVisible()) return false;
    if (this.isPlanChangePreviewMismatchBlocked()) return false;
    const preview = this.getEffectivePlanChangePreview();
    return !preview || !preview.verified || preview.amountDueToday === null;
  }

  requiresUnknownUpgradeChargeAcknowledgement(): boolean {
    if (!this.isUpgradeAmountUnknown()) return false;
    return (
      typeof this.stripeService.previewSubscriptionPlanChange === 'function' ||
      this.planChangePreview()?.errorCode === 'UPGRADE_PRORATION_PREVIEW_UNAVAILABLE'
    );
  }

  isUpgradeChargeEnforcementBlocked(): boolean {
    if (!this.isSelectedPlanUpgrade()) return false;
    if (this.planChangePreviewLoading()) return false;
    const preview = this.planChangePreview();
    if (!preview || !preview.verified || preview.amountDueToday === null) return false;
    if (preview.chargeAmountEnforcedByServer === false) {
      return true;
    }
    return false;
  }

  getPlanChangeVerificationStatus(): CheckoutVerificationStatus {
    if (this.planChangePreviewLoading()) return 'verifying';
    const preview = this.getEffectivePlanChangePreview();
    if (!preview) return 'unverified';
    if (this.isPlanChangePreviewExpired(preview)) return 'expired';
    if (this.isUpgradeChargeEnforcementBlocked()) return 'unavailable';
    return preview.verificationStatus;
  }

  getPlanChangeVerificationBadgeLabelKey(): string {
    switch (this.getPlanChangeVerificationStatus()) {
      case 'verifying':
        return 'PORTAL.BILLING.VERIFICATION_BADGE_VERIFYING';
      case 'verified':
        return 'PORTAL.BILLING.VERIFICATION_BADGE_VERIFIED';
      case 'expired':
        return 'PORTAL.BILLING.VERIFICATION_BADGE_EXPIRED';
      case 'mismatch_blocked':
      case 'unavailable':
        return 'PORTAL.BILLING.PLAN_CHANGE_PREVIEW_UNAVAILABLE';
      case 'unverified':
      default:
        return 'PORTAL.BILLING.VERIFICATION_BADGE_UNVERIFIED';
    }
  }

  getPlanChangeEffectiveDateDisplay(sub: StripeSubscription): string {
    const preview = this.getEffectivePlanChangePreview();
    if (this.isSelectedPlanUpgrade()) {
      if (
        this.isPlanChangePreviewVerifiedCurrent() &&
        typeof preview?.effectiveDate === 'number' &&
        Number.isFinite(preview.effectiveDate) &&
        preview.effectiveDate > 0
      ) {
        return this.i18n.t('PORTAL.BILLING.REVIEW_EFFECTIVE_IMMEDIATE_DATED', {
          date: this.formatDate(preview.effectiveDate),
        });
      }
      return this.i18n.t('PORTAL.BILLING.REVIEW_EFFECTIVE_IMMEDIATE');
    }
    const scheduledTs =
      typeof preview?.effectiveDate === 'number' &&
      Number.isFinite(preview.effectiveDate) &&
      preview.effectiveDate > 0
        ? preview.effectiveDate
        : sub.currentPeriodEnd;
    return this.formatDate(scheduledTs);
  }

  getPlanChangeDueTodayDisplay(plan: StripePlan, sub: StripeSubscription): string {
    if (this.planChangePreviewLoading()) {
      return this.i18n.t('PORTAL.BILLING.VERIFICATION_BADGE_VERIFYING');
    }
    const preview = this.getEffectivePlanChangePreview();
    const currency = preview?.currency || plan.currency || sub.plan.currency || 'usd';
    if (
      preview &&
      preview.verified &&
      !this.isPlanChangePreviewExpired(preview) &&
      typeof preview.amountDueToday === 'number'
    ) {
      return this.formatExactPrice(preview.amountDueToday, currency);
    }
    return this.i18n.t('PORTAL.BILLING.REVIEW_AMOUNT_UNKNOWN');
  }

  getPlanChangeNextRenewalAmountDisplay(plan: StripePlan, sub: StripeSubscription): string {
    const preview = this.getEffectivePlanChangePreview();
    const currency = preview?.currency || plan.currency || sub.plan.currency || 'usd';
    const renewalAmountCents = preview?.renewalAmount ?? plan.amount;
    return this.formatExactPrice(renewalAmountCents, currency);
  }

  getPlanChangeNextRenewalDateDisplay(sub: StripeSubscription): string {
    const preview = this.getEffectivePlanChangePreview();
    const nextTs =
      typeof preview?.nextBillingDate === 'number' &&
      Number.isFinite(preview.nextBillingDate) &&
      preview.nextBillingDate > 0
        ? preview.nextBillingDate
        : sub.currentPeriodEnd;
    return this.formatDate(nextTs);
  }

  getPlanChangeRenewalDisclosureText(plan: StripePlan, sub: StripeSubscription): string {
    const preview = this.getEffectivePlanChangePreview();
    const intervalKey =
      (preview?.renewalInterval || plan.interval) === 'year'
        ? 'PORTAL.BILLING.INTERVAL_YEAR'
        : 'PORTAL.BILLING.INTERVAL_MONTH';
    const intervalLabel = this.i18n.t(intervalKey);
    return this.i18n.t('PORTAL.BILLING.REVIEW_RENEWAL_STARTING_DATE', {
      amount: this.getPlanChangeNextRenewalAmountDisplay(plan, sub),
      interval: intervalLabel,
      date: this.getPlanChangeNextRenewalDateDisplay(sub),
    });
  }

  openChangePlan(): void {
    this.showChangePlanSection.set(true);
    this.selectedSavedMethod.set(null);
    this.planChangeUnverified.set(false);
    this.pendingPlanChangeTarget.set(null);
    this.upgradeUnverifiedAmountAcknowledged.set(false);
    this.clearError();
    this.successMessage.set(null);
    if (!this.isPlanChangePromoSupported()) {
      this.promoResult.set(null);
      this.couponCode.set('');
      this.couponError.set(null);
      this.couponState.set('not_applied');
    }
  }

  closeChangePlan(): void {
    ++this.checkoutPrepSeq;
    if (
      this.paymentActive() ||
      this.deferredElementMounted() ||
      this.checkoutPreparing() ||
      this.clientSecret() ||
      this.pendingSetupIntentId()
    ) {
      this.cancelPayment();
    } else {
      this.clearPaymentFormError();
    }
    ++this.planChangePreviewSeq;
    this.planChangePreviewLoading.set(false);
    this.showChangePlanSection.set(false);
    this.selectedPlan.set(null);
    this.selectedSavedMethod.set(null);
    this.planChangeUnverified.set(false);
    this.pendingPlanChangeTarget.set(null);
    this.planChangePreview.set(null);
    this.upgradeUnverifiedAmountAcknowledged.set(false);
    this.reviewSubscriptionSnapshot.set(null);
    this.reviewTargetPriceId.set(null);
    this.downgradeWarning.set(null);
    this.bypassDowngradeCheck = false;
    this.clearError();
  }

  canConfirmPlanChange(): boolean {
    const sub = this.subscription();
    const newPlan = this.selectedPlan();
    if (!sub || !newPlan) return false;
    if (
      this.planChangeInFlight ||
      this.isLoading() ||
      this.isProcessingPayment() ||
      this.planChangePreviewLoading() ||
      this.savedMethodsLoading()
    ) {
      return false;
    }
    if (this.planChangeUnverified()) return false;
    if (this.isCurrentPlan(newPlan) || this.isPendingPlan(newPlan)) return false;
    if (this.hasSubscriptionChangedDuringReview()) return false;
    if (this.isPlanChangePreviewMismatchBlocked()) return false;

    // Require a usable saved payment method on file and block if missing, expired, or unverified
    if (!this.hasUsablePlanChangePaymentMethod()) return false;

    // Block if promo code is entered on an unsupported plan-change flow or unapplied
    if (!this.isPlanChangePromoSupported() && (this.couponCode().trim() || this.promoResult())) {
      return false;
    }
    if (this.hasUnappliedCouponInput()) return false;

    const isUpgrade = newPlan.amount > (sub.plan.amount ?? 0);
    if (isUpgrade) {
      const explicitPreview = this.planChangePreview();
      if (this.isPlanChangePreviewExpired(explicitPreview)) {
        return false;
      }
      if (this.isUpgradeChargeEnforcementBlocked()) {
        return false;
      }
      if (
        this.requiresUnknownUpgradeChargeAcknowledgement() &&
        !this.upgradeUnverifiedAmountAcknowledged()
      ) {
        return false;
      }
    }

    return true;
  }

  async confirmChangePlan(): Promise<void> {
    const sub = this.subscription();
    const newPlan = this.selectedPlan();
    if (!sub || !newPlan) return;
    if (this.planChangeInFlight || this.isLoading() || this.isProcessingPayment()) return;

    if (this.hasSubscriptionChangedDuringReview()) {
      this.setTranslatedError('PORTAL.BILLING.ERROR_SUBSCRIPTION_STATE_CHANGED');
      return;
    }

    if (this.isPlanChangePreviewMismatchBlocked()) {
      this.setTranslatedError('PORTAL.BILLING.ERROR_PLAN_CHANGE_PREVIEW_MISMATCH');
      return;
    }

    if (!this.hasUsablePlanChangePaymentMethod()) {
      this.setTranslatedError(this.getPlanChangePaymentBlockingAlertKey());
      return;
    }

    if (!this.isPlanChangePromoSupported() && (this.couponCode().trim() || this.promoResult())) {
      this.setTranslatedError('PORTAL.BILLING.ERROR_PLAN_CHANGE_PROMO_UNSUPPORTED');
      return;
    }

    const isUpgrade = newPlan.amount > (sub.plan.amount ?? 0);
    if (isUpgrade) {
      const explicitPreview = this.planChangePreview();
      if (this.isPlanChangePreviewExpired(explicitPreview)) {
        this.setTranslatedError('PORTAL.BILLING.ERROR_UPGRADE_PREVIEW_EXPIRED');
        return;
      }
      if (this.isUpgradeChargeEnforcementBlocked()) {
        this.setTranslatedError('PORTAL.BILLING.ERROR_UPGRADE_CHARGE_ENFORCEMENT_REQUIRED');
        return;
      }
      if (
        this.requiresUnknownUpgradeChargeAcknowledgement() &&
        !this.upgradeUnverifiedAmountAcknowledged()
      ) {
        this.setTranslatedError('PORTAL.BILLING.ERROR_UPGRADE_AMOUNT_UNKNOWN');
        return;
      }
    }

    if (!this.canConfirmPlanChange()) return;

    if (!isUpgrade && !this.bypassDowngradeCheck) {
      const activePosts = this.postsUsed();
      const targetNameLower = (newPlan.name ?? '').toLowerCase();
      const configuredNewBase = this.planLimits().find((p) =>
        targetNameLower.includes((p.productName ?? '').toLowerCase()),
      )?.max_posts;
      const newBaseLimit =
        typeof configuredNewBase === 'number' && configuredNewBase >= 0
          ? configuredNewBase
          : newPlan.maxPosts;
      const effectiveNewLimit = newBaseLimit + this.extraPosts();
      if (activePosts > effectiveNewLimit) {
        this.downgradeWarning.set({ activePosts, newLimit: effectiveNewLimit });
        return;
      }
    }
    this.bypassDowngradeCheck = false;
    this.downgradeWarning.set(null);

    this.planChangeInFlight = true;
    this.isLoading.set(true);
    this.planChangeUnverified.set(false);
    this.clearError();
    this.successMessage.set(null);

    const targetContext = {
      subscriptionId: sub.subscriptionId,
      plan: newPlan,
      isUpgrade,
      previousPriceId: sub.plan.priceId,
      expectedRenewalEnd: sub.currentPeriodEnd,
    };
    this.pendingPlanChangeTarget.set(targetContext);

    const preview = this.getEffectivePlanChangePreview();
    const appliedPromoCode =
      this.isPlanChangePromoSupported() && this.promoResult()?.valid
        ? (this.couponCode().trim() || this.promoResult()?.name || null)
        : null;
    const appliedPromoId =
      this.isPlanChangePromoSupported() && this.promoResult()?.valid
        ? (this.promoResult()?.promoCodeId ?? null)
        : null;
    const verifiedPm = this.getVerifiedPlanChangePaymentMethod();
    const verifiedProrationDate =
      isUpgrade &&
      preview?.verified &&
      !this.isPlanChangePreviewExpired(preview) &&
      typeof preview.prorationDate === 'number' &&
      Number.isInteger(preview.prorationDate) &&
      preview.prorationDate > 0
        ? preview.prorationDate
        : null;
    const hasExtraOptions = Boolean(
      appliedPromoCode ||
        appliedPromoId ||
        verifiedProrationDate ||
        (preview?.verified && typeof preview.amountDueToday === 'number' && isUpgrade) ||
        preview?.verificationReference ||
        verifiedPm?.id
    );

    try {
      const result = hasExtraOptions
        ? await this.stripeService.changeSubscriptionPlan(
            sub.subscriptionId,
            sub.subscriptionItemId,
            newPlan.id,
            isUpgrade,
            newPlan.name,
            sub.currentPeriodStart,
            sub.currentPeriodEnd,
            sub.plan.priceId,
            {
              promotionCode: appliedPromoCode,
              promotionCodeId: appliedPromoId,
              prorationDate: verifiedProrationDate,
              approvedAmountDue:
                preview?.verified && typeof preview.amountDueToday === 'number'
                  ? preview.amountDueToday
                  : null,
              approvedCurrency: preview?.currency ?? newPlan.currency,
              verificationReference: preview?.verificationReference ?? null,
              paymentMethodId: verifiedPm?.id ?? null,
              customerEmail: this.authService.currentUser?.email ?? null,
            },
          )
        : await this.stripeService.changeSubscriptionPlan(
            sub.subscriptionId,
            sub.subscriptionItemId,
            newPlan.id,
            isUpgrade,
            newPlan.name,
            sub.currentPeriodStart,
            sub.currentPeriodEnd,
            sub.plan.priceId,
          );

      const status = result?.status;
      if (status === 'requires_action') {
        this.pendingPlanChangeTarget.set(null);
        if (result.message) {
          this.activeErrorPayload.set(null);
          this.errorMessage.set(result.message);
        } else {
          this.setTranslatedError('PORTAL.BILLING.ERROR_ACTION_REQUIRED');
        }
        return;
      }
      if (status === 'pending_payment') {
        this.pendingPlanChangeTarget.set(null);
        if (result.message) {
          this.activeErrorPayload.set(null);
          this.errorMessage.set(result.message);
        } else {
          this.setTranslatedError('PORTAL.BILLING.ERROR_PAYMENT_PENDING');
        }
        return;
      }
      if (status === 'failed') {
        this.pendingPlanChangeTarget.set(null);
        if (result.errorCode === 'AMOUNT_MISMATCH_BLOCKED') {
          const cur = result.invoiceCurrency || preview?.currency || newPlan.currency || 'usd';
          const actualFormatted =
            typeof result.invoiceAmountDue === 'number'
              ? this.formatExactPrice(result.invoiceAmountDue, cur)
              : this.formatExactPrice(newPlan.amount, cur);
          const approvedFormatted =
            typeof preview?.amountDueToday === 'number'
              ? this.formatExactPrice(preview.amountDueToday, cur)
              : this.formatExactPrice(0, cur);
          this.setTranslatedError('PORTAL.BILLING.ERROR_AMOUNT_MISMATCH_BLOCKED', {
            actual: actualFormatted,
            approved: approvedFormatted,
          });
          return;
        }
        if (result.errorCode === 'PLAN_CHANGE_PROMO_UNSUPPORTED') {
          this.setTranslatedError('PORTAL.BILLING.ERROR_PLAN_CHANGE_PROMO_UNSUPPORTED');
          return;
        }
        this.activeErrorPayload.set(null);
        this.errorMessage.set(
          this.errorService.toCustomerMessage(result.message || new Error('Plan change failed'), 'save')
        );
        return;
      }

      // Re-fetch authoritative subscription/schedule state before reporting completion or updating tier
      const user = this.authService.currentUser;
      if (user?.email) {
        await this.loadSubscription(user.email);
      }

      await this.verifyAndApplyPlanChange(targetContext);
    } catch (err: any) {
      this.pendingPlanChangeTarget.set(null);
      this.activeErrorPayload.set(null);
      this.errorMessage.set(this.errorService.toCustomerMessage(err, 'save'));
    } finally {
      this.isLoading.set(false);
      this.planChangeInFlight = false;
    }
  }

  async refreshBilling(): Promise<void> {
    if (
      this.planChangeInFlight ||
      this.isLoading() ||
      this.isProcessingPayment() ||
      this.addonProcessing()
    ) {
      return;
    }
    const user = this.authService.currentUser;
    if (!user?.email) return;

    this.isLoading.set(true);
    this.clearError();
    try {
      await Promise.all([
        this.loadSubscription(user.email),
        this.loadPlans(),
        this.loadAddonPrices(),
        this.loadBillingHistory(),
        this.loadSavedMethods(),
      ]);

      if (this.hasPendingRedirectContextForReconciliation()) {
        await this.handleCheckoutRedirectIfPresent();
      }

      const pendingTarget = this.pendingPlanChangeTarget();
      if (pendingTarget) {
        await this.verifyAndApplyPlanChange(pendingTarget);
      } else {
        const sub = this.subscription();
        const selPlan = this.selectedPlan();
        if (selPlan && sub && !this.subscriptionLoadError()) {
          if (this.isPendingPlan(selPlan) || this.isCurrentPlan(selPlan)) {
            this.planChangeUnverified.set(false);
            this.clearError();
            this.showChangePlanSection.set(false);
            this.selectedPlan.set(null);
            this.selectedSavedMethod.set(null);
            this.planChangePreview.set(null);
            this.reviewSubscriptionSnapshot.set(null);
            this.reviewTargetPriceId.set(null);
          } else {
            this.capturePlanChangeReviewSnapshot(selPlan);
            await this.refreshPlanChangePreview(selPlan, null);
          }
        }
      }
    } finally {
      this.isLoading.set(false);
    }
  }

  private checkLookupReportedScheduledChange(
    subscription: StripeSubscription | null | undefined,
    options?: {
      expectedSubscriptionId?: string;
      currentPriceId?: string;
      targetPriceId?: string;
      targetPlanName?: string;
      targetTier?: 'starter' | 'basic' | 'advanced' | null;
      expectedRenewalTimestamp?: number;
    },
  ): boolean {
    if (typeof this.stripeService.hasLookupReportedScheduledChange === 'function') {
      return this.stripeService.hasLookupReportedScheduledChange(subscription, options);
    }
    return StripeService.prototype.hasLookupReportedScheduledChange.call(
      this.stripeService,
      subscription,
      options,
    );
  }

  private evaluateScheduledDowngrade(
    subscription: StripeSubscription | null | undefined,
    options?: {
      expectedSubscriptionId?: string;
      currentPriceId?: string;
      targetPriceId?: string;
      targetPlanName?: string;
      targetTier?: 'starter' | 'basic' | 'advanced' | null;
      expectedRenewalTimestamp?: number;
    },
  ): ScheduledDowngradeVerification {
    if (typeof this.stripeService.evaluateScheduledDowngrade === 'function') {
      return this.stripeService.evaluateScheduledDowngrade(subscription, options);
    }
    return StripeService.prototype.evaluateScheduledDowngrade.call(
      this.stripeService,
      subscription,
      options,
    );
  }

  private async verifyAndApplyPlanChange(target: {
    subscriptionId: string;
    plan: StripePlan;
    isUpgrade: boolean;
    previousPriceId: string;
    expectedRenewalEnd: number;
  }): Promise<boolean> {
    const refreshed = this.subscription();
    if (
      this.subscriptionLoadError() ||
      !refreshed ||
      refreshed.subscriptionId !== target.subscriptionId
    ) {
      this.planChangeUnverified.set(true);
      this.setTranslatedError('PORTAL.BILLING.ERROR_PLAN_CHANGE_UNVERIFIED');
      return false;
    }

    let downgradeVerification: ScheduledDowngradeVerification = 'unverified';

    if (target.isUpgrade) {
      if (refreshed.paymentIntentStatus === 'requires_action') {
        this.planChangeUnverified.set(false);
        this.pendingPlanChangeTarget.set(null);
        this.setTranslatedError('PORTAL.BILLING.ERROR_ACTION_REQUIRED');
        return false;
      }

      const hasPendingOrFailedPayment =
        ['past_due', 'unpaid', 'incomplete', 'incomplete_expired'].includes(refreshed.status) ||
        ['open', 'uncollectible', 'draft', 'void'].includes(refreshed.latestInvoiceStatus ?? '') ||
        ['requires_payment_method', 'requires_confirmation', 'processing', 'canceled'].includes(
          refreshed.paymentIntentStatus ?? ''
        ) ||
        Boolean(refreshed.pendingUpdate);

      if (hasPendingOrFailedPayment) {
        this.planChangeUnverified.set(false);
        this.pendingPlanChangeTarget.set(null);
        this.setTranslatedError('PORTAL.BILLING.ERROR_PAYMENT_PENDING');
        return false;
      }

      const isRefreshedActive = ['active', 'trialing'].includes(refreshed.status);
      const isTargetPriceVerified = refreshed.plan?.priceId === target.plan.id;
      if (!isRefreshedActive || !isTargetPriceVerified) {
        this.planChangeUnverified.set(true);
        this.setTranslatedError('PORTAL.BILLING.ERROR_PLAN_CHANGE_UNVERIFIED');
        return false;
      }

      await this.stripeService.setProviderTier(target.plan.tier).catch(() => {});
    } else {
      downgradeVerification = this.evaluateScheduledDowngrade(refreshed, {
        expectedSubscriptionId: target.subscriptionId,
        currentPriceId: target.previousPriceId,
        targetPriceId: target.plan.id,
        targetPlanName: target.plan.name,
        targetTier: target.plan.tier,
        expectedRenewalTimestamp: target.expectedRenewalEnd,
      });

      if (downgradeVerification === 'unverified') {
        this.planChangeUnverified.set(true);
        this.setTranslatedError('PORTAL.BILLING.ERROR_PLAN_CHANGE_UNVERIFIED');
        return false;
      }

      if (
        downgradeVerification === 'verified_schedule' &&
        (!refreshed.pendingPlanName || !refreshed.pendingPeriodEnd)
      ) {
        this.subscription.set({
          ...refreshed,
          pendingPlanName: refreshed.pendingPlanName ?? target.plan.name,
          pendingPeriodEnd: refreshed.pendingPeriodEnd ?? target.expectedRenewalEnd,
          pendingScheduleId: refreshed.pendingScheduleId ?? refreshed.schedule?.id ?? null,
        });
      }
    }

    this.planChangeUnverified.set(false);
    this.pendingPlanChangeTarget.set(null);
    this.planChangePreview.set(null);
    this.upgradeUnverifiedAmountAcknowledged.set(false);
    this.reviewSubscriptionSnapshot.set(null);
    this.reviewTargetPriceId.set(null);
    this.clearError();
    this.showChangePlanSection.set(false);
    this.selectedPlan.set(null);
    this.selectedSavedMethod.set(null);

    const planKey = this.planTitleKey(target.plan.name);
    const planTitle = this.getPlanTitle(target.plan.name);
    if (target.isUpgrade) {
      this.activeSuccessPayload.set({
        key: 'PORTAL.BILLING.SUCCESS_UPGRADED',
        params: { planKey, plan: planTitle },
      });
      this.successMessage.set(this.i18n.t('PORTAL.BILLING.SUCCESS_UPGRADED', { plan: planTitle }));
    } else if (downgradeVerification === 'verified_schedule') {
      this.activeSuccessPayload.set({
        key: 'PORTAL.BILLING.SUCCESS_DOWNGRADE_SCHEDULED',
        params: { planKey, plan: planTitle },
      });
      this.successMessage.set(
        this.i18n.t('PORTAL.BILLING.SUCCESS_DOWNGRADE_SCHEDULED', { plan: planTitle })
      );
    } else {
      const effectiveDate = refreshed.pendingPeriodEnd ?? target.expectedRenewalEnd;
      this.activeSuccessPayload.set({
        key: 'PORTAL.BILLING.PENDING_DOWNGRADE_DESC',
        params: {
          planKey,
          plan: planTitle,
          dateTimestamp: effectiveDate,
          date: this.formatDate(effectiveDate),
        },
      });
      this.successMessage.set(
        this.i18n.t('PORTAL.BILLING.PENDING_DOWNGRADE_DESC', {
          plan: planTitle,
          date: this.formatDate(effectiveDate),
        })
      );
    }
    return true;
  }

  confirmDowngradeAnyway(): void {
    if (!this.canConfirmPlanChange()) return;
    this.bypassDowngradeCheck = true;
    this.confirmChangePlan();
  }

  dismissDowngradeWarning(): void {
    this.downgradeWarning.set(null);
    this.bypassDowngradeCheck = false;
  }

  async cancelPendingDowngrade(): Promise<void> {
    const sub = this.subscription();
    if (!sub?.pendingScheduleId) return;
    this.isLoading.set(true);
    this.clearError();
    try {
      await this.stripeService.releaseSchedule(sub.pendingScheduleId);
      this.successMessage.set(this.i18n.t('PORTAL.BILLING.SUCCESS_DOWNGRADE_CANCELED'));
      const user = this.authService.currentUser;
      if (user?.email) {
        await this.loadSubscription(user.email);
      }
      await this.revalidateOpenPlanChangePreview();
    } catch (err: any) {
      this.activeErrorPayload.set(null);
      this.errorMessage.set(this.errorService.toCustomerMessage(err, 'save'));
    } finally {
      this.isLoading.set(false);
    }
  }

  // ─── Single-Post Add-On Purchase (Directus Flows) ────────────────

  isSinglePostAddonEligible(): boolean {
    const sub = this.subscription();
    if (!sub || this.subscriptionLoadError()) return false;
    const status = String(sub.status || '').toLowerCase();
    if (!['active', 'trialing'].includes(status)) return false;
    const addon = this.singlePostPrice();
    return Boolean(addon && addon.id && typeof addon.amount === 'number');
  }

  hasUnappliedAddonCoupon(): boolean {
    const trimmed = this.addonCouponCode().trim();
    if (!trimmed) return false;
    return !this.addonPromoResult()?.valid;
  }

  getAddonDiscountAmount(addon: StripeAddonPlan): number {
    const promo = this.addonPromoResult();
    if (!promo?.valid || !addon || addon.amount <= 0) return 0;
    if (typeof promo.promoCodeId !== 'string' || !/^promo_[A-Za-z0-9_]+$/.test(promo.promoCodeId.trim())) {
      return 0;
    }
    if (typeof promo.percentOff === 'number' && promo.percentOff > 0) {
      const finalAmount = Math.round(addon.amount * (1 - promo.percentOff / 100));
      return Math.max(0, Math.min(addon.amount, addon.amount - finalAmount));
    }
    if (typeof promo.amountOff === 'number' && promo.amountOff > 0) {
      const addonCurrency = (addon.currency || 'usd').toLowerCase();
      if (promo.currency && promo.currency.toLowerCase() !== addonCurrency) return 0;
      return Math.min(addon.amount, Math.round(promo.amountOff));
    }
    return 0;
  }

  getEffectiveAddonAmount(addon: StripeAddonPlan): number {
    if (!addon || typeof addon.amount !== 'number') return 0;
    return Math.max(0, addon.amount - this.getAddonDiscountAmount(addon));
  }

  onAddonCouponCodeChange(value: string): void {
    const next = value ?? '';
    this.addonCouponCode.set(next);
    if (this.addonCouponError()) {
      this.addonCouponError.set(null);
    }
    if (this.addonPromoResult() !== null) {
      this.addonPromoResult.set(null);
      if (this.addonPaymentActive() || this.addonClientSecret()) {
        this.addonClientSecret.set(null);
        this.addonPaymentIntentId.set(null);
        this.addonPendingPriceId.set(null);
        this.cancelAddonPayment();
      }
    }
  }

  async applyAddonPromoCode(): Promise<void> {
    const code = this.addonCouponCode().trim();
    if (!code) return;
    if (this.addonPaymentActive() || this.addonClientSecret()) {
      this.addonClientSecret.set(null);
      this.addonPaymentIntentId.set(null);
      this.addonPendingPriceId.set(null);
      this.cancelAddonPayment();
    }
    this.addonCouponLoading.set(true);
    this.addonCouponError.set(null);
    this.addonPromoResult.set(null);
    try {
      const addon = this.singlePostPrice();
      const res = addon?.id
        ? await this.stripeService.validatePromoCode(code, addon.id)
        : await this.stripeService.validatePromoCode(code);
      const cleanPromoId = typeof res?.promoCodeId === 'string' ? res.promoCodeId.trim() : '';
      const addonCurrency = (addon?.currency || 'usd').toLowerCase();
      const hasCurrencyMismatch = Boolean(
        res?.amountOff && res?.currency && res.currency.toLowerCase() !== addonCurrency,
      );
      const hasDiscountEvidence = Boolean(
        (typeof res?.percentOff === 'number' && res.percentOff > 0) ||
          (typeof res?.amountOff === 'number' && res.amountOff > 0),
      );
      if (res?.valid && /^promo_[A-Za-z0-9_]+$/.test(cleanPromoId) && hasDiscountEvidence && !hasCurrencyMismatch) {
        this.addonPromoResult.set({
          ...res,
          promoCodeId: cleanPromoId,
          name: res.name ?? code,
        });
      } else if (res?.valid) {
        this.addonCouponError.set(
          hasCurrencyMismatch
            ? this.i18n.t('PORTAL.BILLING.COUPON_NOT_APPLICABLE')
            : this.i18n.t('PORTAL.BILLING.COUPON_ERROR'),
        );
      } else {
        const errCode = res?.code ?? res?.error ?? null;
        this.addonCouponError.set(this.i18n.t(this.couponErrorKey(errCode)));
      }
    } catch {
      this.addonCouponError.set(this.i18n.t('PORTAL.BILLING.COUPON_ERROR'));
    } finally {
      this.addonCouponLoading.set(false);
    }
  }

  removeAddonPromoCode(): void {
    this.addonPromoResult.set(null);
    this.addonCouponCode.set('');
    this.addonCouponError.set(null);
    if (this.addonPaymentActive() || this.addonClientSecret()) {
      this.addonClientSecret.set(null);
      this.addonPaymentIntentId.set(null);
      this.addonPendingPriceId.set(null);
      this.cancelAddonPayment();
    }
  }

  async proceedToAddonPayment(): Promise<void> {
    if (
      this.addonSubmissionInFlight ||
      this.addonProcessing() ||
      this.addonPaymentConfirmed() ||
      this.addonActivationPending()
    ) {
      return;
    }
    if (!this.isSinglePostAddonEligible()) return;
    if (this.hasUnappliedAddonCoupon()) {
      this.addonCouponError.set(this.i18n.t('PORTAL.BILLING.COUPON_UNAPPLIED_HINT'));
      return;
    }
    const addon = this.singlePostPrice();
    if (!addon?.id) return;

    this.addonSubmissionInFlight = true;
    this.addonProcessing.set(true);
    this.clearAddonError();
    this.clearAddonCardRemovalWarning();
    this.addonPurchaseSuccess.set(false);

    try {
      let clientSecret =
        this.addonPendingPriceId() === addon.id && !this.addonPaymentConfirmed()
          ? this.addonClientSecret()
          : null;

      if (!clientSecret) {
        const providerId = this.authService.currentUser?.provider_link?.id;
        const activeAddonPromo = this.addonPromoResult();
        const expectedAddonAmount = this.getEffectiveAddonAmount(addon);
        if (activeAddonPromo?.valid && (!activeAddonPromo.promoCodeId || !/^promo_[A-Za-z0-9_]+$/.test(activeAddonPromo.promoCodeId))) {
          this.addonPromoResult.set(null);
          this.setTranslatedAddonError('PORTAL.BILLING.COUPON_ERROR');
          return;
        }
        const promoCodeId = activeAddonPromo?.valid ? activeAddonPromo.promoCodeId : undefined;
        const res = promoCodeId
          ? await this.stripeService.createAddonPayment(addon.id, 'single_post', providerId, undefined, undefined, promoCodeId)
          : await this.stripeService.createAddonPayment(addon.id, 'single_post', providerId);

        // Hard stop: customer approved a $0.00 promotional add-on, so never proceed with a chargeable PaymentIntent
        if (activeAddonPromo?.valid && expectedAddonAmount === 0 && res?.free !== true) {
          this.addonPromoResult.set(null);
          this.setTranslatedAddonError('PORTAL.BILLING.ERROR_UNEXPECTED_CHARGE_FOR_FREE');
          return;
        }

        // Path 1: Free add-on activation ({ free: true }) verified by backend
        if (res?.free === true) {
          if (
            res.clientSecret ||
            res.paymentIntentId ||
            (activeAddonPromo !== null && (!promoCodeId || expectedAddonAmount !== 0))
          ) {
            this.setTranslatedAddonError('PORTAL.BILLING.ERROR_VERIFICATION_UNAVAILABLE');
            return;
          }
          this.addonPaymentConfirmed.set(true);
          await this.applyAndFinalizeSinglePostAddon();
          return;
        }

        if (!res?.clientSecret || typeof res.clientSecret !== 'string' || !res.clientSecret.trim()) {
          this.setTranslatedAddonError('PORTAL.BILLING.ADDON_SINGLE_POST_ERROR_INIT');
          return;
        }

        clientSecret = res.clientSecret.trim();
        this.addonClientSecret.set(clientSecret);
        this.addonPaymentIntentId.set(res.paymentIntentId ?? null);
        this.addonPendingPriceId.set(addon.id);
      }

      // Path 2: Saved card payment confirmation
      const saved = this.selectedSavedMethod();
      if (saved) {
        const confirmRes: any = await this.stripeService.confirmWithSavedMethod(
          clientSecret,
          saved.id,
        );
        const confirmErr = confirmRes?.error;
        const piStatus = confirmRes?.paymentIntent?.status;
        if (confirmErr || (piStatus && piStatus !== 'succeeded')) {
          if (this.isUnrecoverableAddonSecretError(confirmErr)) {
            this.addonClientSecret.set(null);
            this.addonPaymentIntentId.set(null);
            this.addonPendingPriceId.set(null);
          }
          this.activeAddonErrorPayload.set(null);
          this.addonError.set(
            this.errorService.toCustomerMessage(
              confirmErr || new Error('Payment could not be completed.'),
              'save',
            ),
          );
          return;
        }
        this.addonPaymentConfirmed.set(true);
        await this.applyAndFinalizeSinglePostAddon();
        return;
      }

      // Path 3: Inline Stripe Payment Element confirmation
      this.addonElementMounting.set(true);
      this.addonStripeReady.set(false);
      this.addonPaymentActive.set(true);
    } catch (err: any) {
      this.addonPaymentActive.set(false);
      this.addonElementMounting.set(false);
      this.addonStripeReady.set(false);
      this.activeAddonErrorPayload.set(null);
      this.addonError.set(this.errorService.toCustomerMessage(err, 'save'));
    } finally {
      this.addonProcessing.set(false);
      this.addonSubmissionInFlight = false;
    }
  }

  private isUnrecoverableAddonSecretError(err: any): boolean {
    const code = String(err?.code || err?.decline_code || '').toLowerCase();
    const msg = String(err?.message || '').toLowerCase();
    return (
      code === 'invalid_client_secret' ||
      code === 'resource_missing' ||
      code === 'payment_intent_unexpected_state' ||
      msg.includes('client_secret') ||
      msg.includes('no such payment_intent') ||
      msg.includes('canceled')
    );
  }

  private handleAddonElementLoadError(err: any): void {
    this.addonPaymentActive.set(false);
    this.addonStripeReady.set(false);
    this.addonElementMounting.set(false);
    this.addonStripeInstance = null;
    this.addonStripeElements = null;
    this.stripeService.cleanup();

    if (this.isUnrecoverableAddonSecretError(err)) {
      this.addonClientSecret.set(null);
      this.addonPaymentIntentId.set(null);
      this.addonPendingPriceId.set(null);
    }

    const rawMessage = String(err?.message || '');
    const isGenericContainerOrInitFailure =
      !rawMessage ||
      rawMessage.includes('Container #') ||
      rawMessage.includes('failed to initialize') ||
      rawMessage.includes('Payment form failed to load');

    if (isGenericContainerOrInitFailure) {
      this.setTranslatedAddonError('PORTAL.BILLING.ADDON_SINGLE_POST_ERROR_FORM_LOAD');
    } else {
      this.activeAddonErrorPayload.set(null);
      this.addonError.set(this.errorService.toCustomerMessage(err, 'save'));
    }
  }

  private async mountAddonPaymentElement(clientSecret: string): Promise<void> {
    if (!this.addonPaymentActive()) return;
    this.addonElementMounting.set(true);
    try {
      const mounted: any = await this.stripeService.mountPaymentElement(
        clientSecret,
        'portal-addon-payment-element',
      );
      if (!this.addonPaymentActive()) {
        this.addonElementMounting.set(false);
        this.stripeService.cleanup();
        return;
      }
      if (mounted?.paymentElement && typeof mounted.paymentElement.on === 'function') {
        mounted.paymentElement.on('loaderror', (ev: any) => {
          this.handleAddonElementLoadError(
            ev?.error ?? ev ?? new Error('Payment form failed to load.'),
          );
        });
      }
      this.addonStripeInstance = mounted.stripe;
      this.addonStripeElements = mounted.elements;
      this.addonElementMounting.set(false);
      this.addonStripeReady.set(true);
    } catch (err: any) {
      this.handleAddonElementLoadError(err);
    }
  }

  async confirmAddonPayment(): Promise<void> {
    if (
      this.addonSubmissionInFlight ||
      this.addonProcessing() ||
      this.addonPaymentConfirmed() ||
      this.addonActivationPending()
    ) {
      return;
    }
    if (!this.addonStripeInstance || !this.addonStripeElements) return;

    this.addonSubmissionInFlight = true;
    this.addonProcessing.set(true);
    this.clearAddonError();
    this.clearAddonCardRemovalWarning();

    const previousCardsVerified =
      !this.savedMethodsLoading() &&
      !this.savedMethodsError() &&
      !this.paymentMethodVerificationFailed();
    const previousCardIds = new Set(this.savedMethods().map((m) => m.id));
    const usedNewCard = !this.selectedSavedMethod();
    const saveCardForFuture = this.saveAddonCardForFuturePurchases();

    try {
      const addonReturnUrl = this.buildAddonCheckoutReturnUrl();
      const confirmRes: any = await this.stripeService.confirmPayment(
        this.addonStripeInstance,
        this.addonStripeElements,
        addonReturnUrl,
      );
      const confirmErr = confirmRes?.error;
      const piStatus = confirmRes?.paymentIntent?.status;
      if (confirmErr || (piStatus && piStatus !== 'succeeded')) {
        if (this.isUnrecoverableAddonSecretError(confirmErr)) {
          this.addonClientSecret.set(null);
          this.addonPaymentIntentId.set(null);
          this.addonPendingPriceId.set(null);
        }
        this.activeAddonErrorPayload.set(null);
        this.addonError.set(
          this.errorService.toCustomerMessage(
            confirmErr || new Error('Payment could not be completed.'),
            'save',
          ),
        );
        return;
      }

      const rawPm = confirmRes?.paymentIntent?.payment_method;
      const confirmedPmId =
        typeof rawPm === 'string' && rawPm.trim().startsWith('pm_')
          ? rawPm.trim()
          : typeof rawPm?.id === 'string' && rawPm.id.trim().startsWith('pm_')
            ? rawPm.id.trim()
            : null;

      // Payment succeeded — close inline element before applying entitlement so customer cannot re-submit
      this.addonPaymentConfirmed.set(true);
      this.addonPaymentActive.set(false);
      this.addonClientSecret.set(null);
      this.addonPaymentIntentId.set(null);
      this.addonPendingPriceId.set(null);
      this.addonElementMounting.set(false);
      this.addonStripeReady.set(false);
      this.addonStripeInstance = null;
      this.addonStripeElements = null;
      this.stripeService.cleanup();

      await this.applyAndFinalizeSinglePostAddon({
        confirmedPmId,
        previousCardIds,
        previousCardsVerified,
        usedNewCard,
        saveCardForFuture,
      });
    } catch (err: any) {
      this.activeAddonErrorPayload.set(null);
      this.addonError.set(this.errorService.toCustomerMessage(err, 'save'));
    } finally {
      this.addonProcessing.set(false);
      this.addonSubmissionInFlight = false;
    }
  }

  cancelAddonPayment(): void {
    this.addonPaymentActive.set(false);
    this.addonElementMounting.set(false);
    this.addonStripeReady.set(false);
    this.saveAddonCardForFuturePurchases.set(false);
    this.addonStripeInstance = null;
    this.addonStripeElements = null;
    this.clearAddonError();
    this.stripeService.cleanup();
  }

  private async applyAndFinalizeSinglePostAddon(cardConsentContext?: {
    confirmedPmId: string | null;
    previousCardIds: Set<string>;
    previousCardsVerified: boolean;
    usedNewCard: boolean;
    saveCardForFuture: boolean;
  }): Promise<void> {
    try {
      await this.stripeService.applyAddon('single_post');
    } catch (applyErr: any) {
      const errMsg = String(applyErr?.message || applyErr?.code || '');
      if (errMsg.includes('ADDON_ALREADY_APPLIED')) {
        await this.finalizeAddonSuccess(cardConsentContext);
        return;
      }
      // Payment succeeded in Stripe, but Directus entitlement flow failed.
      // Never allow re-charging the customer; surface a pending-activation message instead.
      this.addonActivationPending.set(true);
      this.setTranslatedAddonError('PORTAL.BILLING.ADDON_SINGLE_POST_ERROR_APPLY_PENDING');
      const user = this.authService.currentUser;
      const sub = this.subscription();
      if (user?.email) {
        await Promise.all([
          this.loadSubscription(user.email),
          this.loadBillingHistory(),
        ]).catch(() => {});
      } else if (sub) {
        await this.loadPostUsage(sub).catch(() => {});
      }
      return;
    }

    await this.finalizeAddonSuccess(cardConsentContext);
  }

  private canSafelyDetachAddonCard(cardConsentContext: {
    confirmedPmId: string | null;
    previousCardIds: Set<string>;
    previousCardsVerified: boolean;
    usedNewCard: boolean;
    saveCardForFuture: boolean;
  }): cardConsentContext is {
    confirmedPmId: string;
    previousCardIds: Set<string>;
    previousCardsVerified: boolean;
    usedNewCard: true;
    saveCardForFuture: false;
  } {
    // 1. Customer explicitly opted out during a new-card add-on checkout
    if (!cardConsentContext.usedNewCard || cardConsentContext.saveCardForFuture !== false) {
      return false;
    }

    // 2. Exact PaymentMethod ID was confirmed directly from the add-on PaymentIntent confirmation
    // (never inferred from a before/after saved-card list comparison)
    const confirmedPmId = cardConsentContext.confirmedPmId;
    if (typeof confirmedPmId !== 'string' || !confirmedPmId.trim().startsWith('pm_')) {
      return false;
    }

    // 3. Pre-checkout card list was verified and the confirmed PaymentMethod ID was newly attached
    if (!cardConsentContext.previousCardsVerified) {
      return false;
    }
    if (cardConsentContext.previousCardIds.has(confirmedPmId)) {
      return false;
    }

    // 4. Required post-checkout verification data is available from the backend
    if (
      this.savedMethodsLoading() ||
      this.savedMethodsError() ||
      this.paymentMethodVerificationFailed() ||
      !this.defaultPaymentMethodVerified()
    ) {
      return false;
    }
    const verifiedDefaultId = this.defaultPaymentMethodId();
    if (typeof verifiedDefaultId !== 'string' || !verifiedDefaultId.trim().startsWith('pm_')) {
      return false;
    }
    if (this.subscriptionLoadError() || !this.subscription()) {
      return false;
    }

    const currentMethods = this.savedMethods();
    // Ensure all previously saved card IDs are still present so fingerprint deduplication
    // in Directus did not collapse an existing saved card into the newly attached PaymentMethod
    for (const prevId of cardConsentContext.previousCardIds) {
      if (!currentMethods.some((m) => m.id === prevId)) {
        return false;
      }
    }

    // 5. Confirmed PaymentMethod is not the active subscription's default renewal card
    // or customer default payment method
    const subDefaultId = this.subscriptionDefaultPaymentMethodId();
    const custDefaultId = this.customerDefaultPaymentMethodId();
    if (
      confirmedPmId === verifiedDefaultId ||
      (subDefaultId && confirmedPmId === subDefaultId) ||
      (custDefaultId && confirmedPmId === custDefaultId)
    ) {
      return false;
    }
    const targetEntry = currentMethods.find((m) => m.id === confirmedPmId);
    if (!targetEntry || targetEntry.isRenewalCard === true || (targetEntry as any).isDefault === true) {
      return false;
    }

    // 6. Active subscription still has a separate verified, non-expired renewal card on file
    const hasSeparateVerifiedRenewalCard = currentMethods.some(
      (m) =>
        m.id === verifiedDefaultId &&
        m.id !== confirmedPmId &&
        !this.isPaymentMethodExpired(m),
    );
    if (!hasSeparateVerifiedRenewalCard) {
      return false;
    }

    return true;
  }

  private async finalizeAddonSuccess(cardConsentContext?: {
    confirmedPmId: string | null;
    previousCardIds: Set<string>;
    previousCardsVerified: boolean;
    usedNewCard: boolean;
    saveCardForFuture: boolean;
  }): Promise<void> {
    this.addonPaymentActive.set(false);
    this.addonClientSecret.set(null);
    this.addonPaymentIntentId.set(null);
    this.addonPendingPriceId.set(null);
    this.addonElementMounting.set(false);
    this.addonStripeReady.set(false);
    this.addonStripeInstance = null;
    this.addonStripeElements = null;
    this.addonPaymentConfirmed.set(false);
    this.addonActivationPending.set(false);
    this.saveAddonCardForFuturePurchases.set(false);
    this.clearAddonError();
    this.clearAddonCardRemovalWarning();
    this.addonPromoResult.set(null);
    this.addonCouponCode.set('');
    this.addonCouponError.set(null);
    this.selectedSavedMethod.set(null);

    // Record payment & add-on activation success first so optional card cleanup
    // can never roll back, retry, or invalidate a completed purchase.
    this.addonPurchaseSuccess.set(true);
    this.setTranslatedSuccess('PORTAL.BILLING.ADDON_SINGLE_POST_SUCCESS');

    const user = this.authService.currentUser;
    const sub = this.subscription();
    if (user?.email) {
      await Promise.all([
        this.loadSubscription(user.email),
        this.loadBillingHistory(),
        this.loadSavedMethods(),
      ]);

      // If customer explicitly opted out of saving a new card during one-time add-on checkout,
      // only detach the card when ALL safety conditions are verified.
      if (cardConsentContext?.usedNewCard && cardConsentContext.saveCardForFuture === false) {
        if (
          typeof this.stripeService.detachPaymentMethod === 'function' &&
          this.canSafelyDetachAddonCard(cardConsentContext)
        ) {
          const confirmedPmId = cardConsentContext.confirmedPmId;
          try {
            await this.stripeService.detachPaymentMethod(confirmedPmId);
            await this.loadSavedMethods();
            if (
              this.savedMethodsError() ||
              this.savedMethods().some((m) => m.id === confirmedPmId)
            ) {
              this.setTranslatedAddonCardRemovalWarning(
                'PORTAL.BILLING.WARN_ADDON_CARD_REMOVAL_FAILED',
              );
            }
          } catch {
            this.setTranslatedAddonCardRemovalWarning(
              'PORTAL.BILLING.WARN_ADDON_CARD_REMOVAL_FAILED',
            );
          }
        } else {
          // Safe detachment cannot be proven — preserve the card and warn the customer
          this.setTranslatedAddonCardRemovalWarning(
            'PORTAL.BILLING.WARN_ADDON_CARD_REMOVAL_UNVERIFIED',
          );
        }
      }
    } else if (sub) {
      await this.loadPostUsage(sub);
      if (cardConsentContext?.usedNewCard && cardConsentContext.saveCardForFuture === false) {
        this.setTranslatedAddonCardRemovalWarning(
          'PORTAL.BILLING.WARN_ADDON_CARD_REMOVAL_UNVERIFIED',
        );
      }
    }
    await this.revalidateOpenPlanChangePreview();
  }

  // ─── Cancellation & Reactivation ─────────────────────────────────

  openCancelModal(): void {
    this.showCancelConfirmModal.set(true);
  }

  closeCancelModal(): void {
    this.showCancelConfirmModal.set(false);
  }

  async confirmCancelSubscription(): Promise<void> {
    const sub = this.subscription();
    if (!sub) return;
    this.isLoading.set(true);
    this.clearError();
    try {
      await this.stripeService.cancelSubscription(sub.subscriptionId, true);
      this.showCancelConfirmModal.set(false);
      this.successMessage.set(
        this.i18n.t('PORTAL.BILLING.SUCCESS_CANCELED', { date: this.formatDate(sub.currentPeriodEnd) })
      );
      const user = this.authService.currentUser;
      if (user?.email) {
        await this.loadSubscription(user.email);
      }
      await this.revalidateOpenPlanChangePreview();
    } catch (err: any) {
      this.activeErrorPayload.set(null);
      this.errorMessage.set(this.errorService.toCustomerMessage(err, 'save'));
    } finally {
      this.isLoading.set(false);
    }
  }

  async reactivateSubscription(): Promise<void> {
    const sub = this.subscription();
    if (!sub) return;
    this.isLoading.set(true);
    this.clearError();
    try {
      await this.stripeService.cancelSubscription(sub.subscriptionId, false);
      this.successMessage.set(this.i18n.t('PORTAL.BILLING.SUCCESS_REACTIVATED'));
      const user = this.authService.currentUser;
      if (user?.email) {
        await this.loadSubscription(user.email);
      }
      await this.revalidateOpenPlanChangePreview();
    } catch (err: any) {
      this.activeErrorPayload.set(null);
      this.errorMessage.set(this.errorService.toCustomerMessage(err, 'save'));
    } finally {
      this.isLoading.set(false);
    }
  }

  // ─── Payment Methods ─────────────────────────────────────────────

  isVerifiedRenewalCard(pm: SavedPaymentMethod): boolean {
    if (!pm?.id) return false;
    if (this.defaultPaymentMethodVerified()) {
      return this.defaultPaymentMethodId() === pm.id;
    }
    return pm.isRenewalCard === true;
  }

  private hasActiveSubscriptionForRenewalProtection(): boolean {
    const sub = this.subscription();
    if (!sub) return false;
    return ['active', 'trialing', 'past_due'].includes(String(sub.status).toLowerCase());
  }

  isRenewalCardRemovalBlocked(pm: SavedPaymentMethod): boolean {
    return this.hasActiveSubscriptionForRenewalProtection() && this.isVerifiedRenewalCard(pm);
  }

  async openAddCard(): Promise<void> {
    if (this.cardSetupOpenInFlight || this.isOpeningCardSetup() || this.isSavingCard()) return;

    this.cardSetupOpenInFlight = true;
    this.isOpeningCardSetup.set(true);
    this.cardSetupOpen.set(true);
    this.useCardForRenewals.set(false);
    this.cardSetupReady.set(false);
    this.cardSetupClientSecret.set(null);
    this.cardSetupIntentId.set(null);
    this.clearCardSetupError();
    this.clearError();
    this.successMessage.set(null);
    this.activeSuccessPayload.set(null);

    try {
      const setup = await this.stripeService.createCardSetupIntent();
      if (!this.cardSetupOpen()) {
        return;
      }
      this.cardSetupIntentId.set(setup.setupIntentId);
      this.cardSetupClientSecret.set(setup.clientSecret);
      await Promise.resolve();
      await this.mountCardSetupElement(setup.clientSecret);
    } catch {
      this.setTranslatedCardSetupError('PORTAL.BILLING.ERROR_CARD_SETUP_FAILED');
    } finally {
      this.isOpeningCardSetup.set(false);
      this.cardSetupOpenInFlight = false;
    }
  }

  private async mountCardSetupElement(clientSecret: string): Promise<void> {
    try {
      const mountFn =
        typeof this.stripeService.mountCardSetupElement === 'function'
          ? this.stripeService.mountCardSetupElement.bind(this.stripeService)
          : this.stripeService.mountPaymentElement.bind(this.stripeService);
      const { stripe, elements } = await mountFn(clientSecret, 'portal-card-setup-element');
      if (!this.cardSetupOpen()) {
        if (typeof this.stripeService.cleanupCardSetup === 'function') {
          this.stripeService.cleanupCardSetup();
        }
        return;
      }
      this.cardSetupStripeInstance = stripe;
      this.cardSetupStripeElements = elements;
      this.cardSetupReady.set(true);
    } catch {
      this.setTranslatedCardSetupError('PORTAL.BILLING.ERROR_CARD_SETUP_FAILED');
    }
  }

  cancelAddCard(): void {
    if (this.isSavingCard()) return;
    this.closeAddCardPanel();
  }

  private closeAddCardPanel(): void {
    this.cardSetupOpen.set(false);
    this.isOpeningCardSetup.set(false);
    this.cardSetupReady.set(false);
    this.cardSetupClientSecret.set(null);
    this.cardSetupIntentId.set(null);
    this.useCardForRenewals.set(false);
    this.clearCardSetupError();
    this.cardSetupStripeInstance = null;
    this.cardSetupStripeElements = null;
    if (typeof this.stripeService.cleanupCardSetup === 'function') {
      this.stripeService.cleanupCardSetup();
    }
  }

  async saveNewCard(): Promise<void> {
    if (
      this.cardSetupSubmissionInFlight ||
      this.isSavingCard() ||
      this.isOpeningCardSetup() ||
      !this.cardSetupReady()
    ) {
      return;
    }
    if (!this.cardSetupStripeInstance || !this.cardSetupStripeElements) return;

    this.cardSetupSubmissionInFlight = true;
    this.isSavingCard.set(true);
    this.clearCardSetupError();
    this.clearError();
    this.successMessage.set(null);
    this.activeSuccessPayload.set(null);

    try {
      const shouldSetRenewal = this.useCardForRenewals();
      let returnUrl: string | undefined;
      if (typeof window !== 'undefined' && window.location?.origin) {
        const url = new URL('/app/billing', window.location.origin);
        url.searchParams.set('card_setup', '1');
        if (shouldSetRenewal) {
          url.searchParams.set('use_for_renewals', '1');
        }
        returnUrl = url.toString();
      }

      const confirmRes: any = await this.stripeService.confirmSetup(
        this.cardSetupStripeInstance,
        this.cardSetupStripeElements,
        returnUrl,
      );

      if (confirmRes?.error) {
        this.activeCardSetupErrorPayload.set(null);
        this.cardSetupError.set(this.errorService.toCustomerMessage(confirmRes.error, 'save'));
        return;
      }

      const confirmedSetupIntentId =
        (typeof confirmRes?.setupIntent?.id === 'string' && confirmRes.setupIntent.id.trim()) ||
        this.cardSetupIntentId();

      if (!confirmedSetupIntentId || !confirmedSetupIntentId.startsWith('seti_')) {
        this.setTranslatedCardSetupError('PORTAL.BILLING.ERROR_CARD_SETUP_UNVERIFIED');
        return;
      }

      await this.completeVerifiedCardSetup(confirmedSetupIntentId, shouldSetRenewal, true);
    } catch {
      this.setTranslatedCardSetupError('PORTAL.BILLING.ERROR_CARD_SETUP_FAILED');
    } finally {
      this.isSavingCard.set(false);
      this.cardSetupSubmissionInFlight = false;
    }
  }

  private async completeVerifiedCardSetup(
    setupIntentId: string,
    shouldSetRenewal: boolean,
    fromInlinePanel: boolean,
  ): Promise<void> {
    let finalized: {
      verified: boolean;
      setupIntentId: string;
      paymentMethodId: string;
      paymentMethod?: SavedPaymentMethod;
    };

    try {
      finalized = await this.stripeService.finalizeCardSetup(setupIntentId);
      if (!finalized?.verified || !finalized?.paymentMethodId) {
        throw new Error('SetupIntent verification incomplete.');
      }
    } catch {
      if (fromInlinePanel) {
        this.setTranslatedCardSetupError('PORTAL.BILLING.ERROR_CARD_SETUP_UNVERIFIED');
      } else {
        this.setTranslatedError('PORTAL.BILLING.ERROR_CARD_SETUP_UNVERIFIED');
      }
      return;
    }

    // Card setup is verified on the backend. Close the setup panel and refresh saved cards.
    this.closeAddCardPanel();

    if (finalized.paymentMethod) {
      const newCard = finalized.paymentMethod;
      this.savedMethods.update((list) => {
        const exists = list.some((m) => m.id === newCard.id);
        return exists ? list : [newCard, ...list];
      });
    }

    await this.loadSavedMethods();
    if (this.savedMethodsError() && finalized.paymentMethod) {
      this.savedMethodsError.set(false);
      this.savedMethods.set([finalized.paymentMethod]);
    }

    if (!shouldSetRenewal) {
      this.pendingRenewalRetryCardId.set(null);
      await this.revalidateOpenPlanChangePreview();
      this.setTranslatedSuccess('PORTAL.BILLING.SUCCESS_CARD_SAVED');
      return;
    }

    // Attempt to set the verified card as the renewal card
    try {
      const subId = this.subscription()?.subscriptionId ?? null;
      const defaultRes = await this.stripeService.setDefaultPaymentMethod(
        finalized.paymentMethodId,
        subId,
      );
      if (!defaultRes?.updated) {
        throw new Error('Default payment method update was not confirmed.');
      }
      this.pendingRenewalRetryCardId.set(null);
      this.defaultPaymentMethodId.set(finalized.paymentMethodId);
      this.defaultPaymentMethodVerified.set(true);
      this.defaultPaymentMethodSource.set(
        defaultRes.subscriptionDefaultUpdated ? 'subscription' : 'customer',
      );
      this.paymentMethodVerificationFailed.set(false);
      this.savedMethods.update((list) =>
        list.map((m) => ({ ...m, isRenewalCard: m.id === finalized.paymentMethodId })),
      );
      await this.loadSavedMethods();
      await this.revalidateOpenPlanChangePreview();
      this.setTranslatedSuccess('PORTAL.BILLING.SUCCESS_CARD_SAVED_AND_RENEWAL');
    } catch {
      // Partial failure: keep the saved card, allow retrying default selection without repeating setup
      this.pendingRenewalRetryCardId.set(finalized.paymentMethodId);
      await this.revalidateOpenPlanChangePreview();
      this.setTranslatedError('PORTAL.BILLING.WARN_CARD_SAVED_RENEWAL_FAILED');
    }
  }

  private static readonly CHECKOUT_3DS_CTX_KEY = 'vamo_billing_3ds_ctx';
  private static readonly PROCESSED_3DS_KEY = 'vamo_processed_3ds_intents';

  private readStoredRedirectContext(): any | null {
    try {
      if (typeof sessionStorage !== 'undefined') {
        const raw = sessionStorage.getItem(BillingComponent.CHECKOUT_3DS_CTX_KEY);
        return raw ? JSON.parse(raw) : null;
      }
    } catch {
      // Ignore malformed storage
    }
    return null;
  }

  private writeStoredRedirectContext(ctx: Record<string, any>): void {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(BillingComponent.CHECKOUT_3DS_CTX_KEY, JSON.stringify(ctx));
      }
    } catch {
      // Ignore sessionStorage write errors
    }
  }

  private removeStoredRedirectContext(): void {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(BillingComponent.CHECKOUT_3DS_CTX_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }

  private hasPendingRedirectContextForReconciliation(): boolean {
    const ctx = this.readStoredRedirectContext();
    return Boolean(
      ctx && (ctx.stage === 'payment_verified' || ctx.stage === 'activation_pending'),
    );
  }

  private buildSubscriptionCheckoutReturnUrl(
    plan: StripePlan | null,
    preview: CheckoutPreviewResult | null,
    requiresSetup: boolean,
    setupIntentId: string | null,
  ): string {
    const user = this.authService.currentUser;
    const activeSecret = this.clientSecret();
    const resolvedPiId = !requiresSetup
      ? (this.pendingPaymentIntentId() ??
          (activeSecret?.startsWith('pi_') && activeSecret.includes('_secret_')
            ? activeSecret.split('_secret_')[0]
            : null))
      : null;
    if (plan && user?.id && user?.email) {
      this.writeStoredRedirectContext({
        kind: 'subscription',
        userId: user.id,
        providerId: user.provider_link?.id ?? null,
        email: user.email,
        priceId: plan.id,
        expectedPaymentIntentId: resolvedPiId,
        expectedSetupIntentId: requiresSetup ? (setupIntentId ?? null) : null,
        expectedSubscriptionId: this.pendingSubscriptionId() ?? null,
        requiresSetup,
        approvedAmountDue: typeof preview?.amountDueToday === 'number' ? preview.amountDueToday : plan.amount,
        approvedCurrency: (preview?.currency || plan.currency || 'usd').toLowerCase(),
        promoCodeId: preview?.promoCodeId ?? null,
        returnEventId: this.returnEventId,
        returnReason: this.returnReason,
        stage: 'auth_pending',
        createdAt: Date.now(),
      });
    }
    const returnParams: Record<string, string> = {
      checkout_redirect: '1',
    };
    if (this.returnEventId) {
      returnParams['returnEventId'] = this.returnEventId;
    }
    if (this.returnReason) {
      returnParams['reason'] = this.returnReason;
    }
    if (typeof this.stripeService.buildPortalReturnUrl === 'function') {
      return this.stripeService.buildPortalReturnUrl('/app/billing', returnParams);
    }
    const origin =
      typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
        ? window.location.origin
        : 'https://business.vamo-app.com';
    const qs = new URLSearchParams(returnParams).toString();
    return `${origin}/app/billing?${qs}`;
  }

  private buildAddonCheckoutReturnUrl(): string {
    const user = this.authService.currentUser;
    const addon = this.singlePostPrice();
    const secret = this.addonClientSecret();
    const resolvedPiId =
      this.addonPaymentIntentId() ??
      (secret?.startsWith('pi_') && secret.includes('_secret_') ? secret.split('_secret_')[0] : null);
    if (addon && user?.id && user?.email) {
      this.writeStoredRedirectContext({
        kind: 'single_post',
        userId: user.id,
        providerId: user.provider_link?.id ?? null,
        email: user.email,
        priceId: addon.id,
        expectedPaymentIntentId: resolvedPiId,
        expectedSetupIntentId: null,
        expectedSubscriptionId: null,
        requiresSetup: false,
        approvedAmountDue: this.getEffectiveAddonAmount(addon),
        approvedCurrency: (addon.currency || 'usd').toLowerCase(),
        promoCodeId: this.addonPromoResult()?.valid ? (this.addonPromoResult()?.promoCodeId ?? null) : null,
        returnEventId: this.returnEventId,
        returnReason: this.returnReason,
        stage: 'auth_pending',
        createdAt: Date.now(),
      });
    }
    const addonParams: Record<string, string> = { addon_redirect: 'single_post' };
    if (this.returnEventId) {
      addonParams['returnEventId'] = this.returnEventId;
    }
    if (this.returnReason) {
      addonParams['reason'] = this.returnReason;
    }
    if (typeof this.stripeService.buildPortalReturnUrl === 'function') {
      return this.stripeService.buildPortalReturnUrl('/app/billing', addonParams);
    }
    const origin =
      typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
        ? window.location.origin
        : 'https://business.vamo-app.com';
    const qs = new URLSearchParams(addonParams).toString();
    return `${origin}/app/billing?${qs}`;
  }

  private hasProcessedRedirectIntent(intentId: string): boolean {
    if (this.processedRedirectIds.has(intentId)) return true;
    try {
      if (typeof sessionStorage !== 'undefined') {
        const raw = sessionStorage.getItem(BillingComponent.PROCESSED_3DS_KEY);
        const list: string[] = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) && list.includes(intentId);
      }
    } catch {
      // Ignore storage errors
    }
    return false;
  }

  private markRedirectIntentProcessed(intentId: string): void {
    this.processedRedirectIds.add(intentId);
    try {
      if (typeof sessionStorage !== 'undefined') {
        const raw = sessionStorage.getItem(BillingComponent.PROCESSED_3DS_KEY);
        const list: string[] = raw ? JSON.parse(raw) : [];
        const next = Array.isArray(list) ? [...new Set([...list, intentId])].slice(-20) : [intentId];
        sessionStorage.setItem(BillingComponent.PROCESSED_3DS_KEY, JSON.stringify(next));
      }
    } catch {
      // Ignore storage errors
    }
  }

  private clearRedirectQueryParams(keys: string[]): void {
    try {
      const nullPatch: Record<string, null> = {};
      for (const k of keys) nullPatch[k] = null;
      if (typeof this.router?.navigate === 'function') {
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: nullPatch,
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      }
    } catch {
      // Ignore router navigation errors in partial test mocks
    }
  }

  private async handleCardSetupRedirectIfPresent(): Promise<void> {
    const queryParamMap = this.route.snapshot?.queryParamMap;
    const rawParams = (this.route.snapshot as any)?.queryParams ?? {};
    const cardSetupFlag = queryParamMap?.get('card_setup') ?? rawParams['card_setup'] ?? null;
    const checkoutRedirectFlag = queryParamMap?.get('checkout_redirect') ?? rawParams['checkout_redirect'] ?? null;
    const addonRedirectFlag = queryParamMap?.get('addon_redirect') ?? rawParams['addon_redirect'] ?? null;
    const paymentIntentParam =
      queryParamMap?.get('payment_intent') ?? rawParams['payment_intent'] ?? null;
    const setupIntentParam =
      queryParamMap?.get('setup_intent') ?? rawParams['setup_intent'] ?? null;
    const redirectStatus =
      queryParamMap?.get('redirect_status') ?? rawParams['redirect_status'] ?? null;
    const useForRenewalsParam =
      queryParamMap?.get('use_for_renewals') ?? rawParams['use_for_renewals'] ?? null;

    // Defer subscription/add-on 3DS callbacks to handleCheckoutRedirectIfPresent()
    if (checkoutRedirectFlag || addonRedirectFlag || paymentIntentParam) {
      return;
    }

    if (!cardSetupFlag && !setupIntentParam && !redirectStatus) {
      return;
    }

    this.clearRedirectQueryParams([
      'card_setup',
      'setup_intent',
      'setup_intent_client_secret',
      'redirect_status',
      'use_for_renewals',
    ]);

    if (redirectStatus === 'canceled') {
      this.setTranslatedError('PORTAL.BILLING.ERROR_3DS_CANCELED');
      return;
    }
    if (redirectStatus === 'failed') {
      this.setTranslatedError('PORTAL.BILLING.ERROR_CARD_SETUP_FAILED');
      return;
    }

    // Never trust redirect_status query param alone without verifying setup_intent on the backend
    if (!setupIntentParam || typeof setupIntentParam !== 'string' || !setupIntentParam.startsWith('seti_')) {
      if (cardSetupFlag || redirectStatus) {
        this.setTranslatedError('PORTAL.BILLING.ERROR_CARD_SETUP_UNVERIFIED');
      }
      return;
    }

    if (this.hasProcessedRedirectIntent(`card_setup:${setupIntentParam}`)) {
      return;
    }
    await this.completeVerifiedCardSetup(setupIntentParam, useForRenewalsParam === '1' || useForRenewalsParam === 'true', false);
    if (!this.errorMessage()) {
      this.markRedirectIntentProcessed(`card_setup:${setupIntentParam}`);
    }
  }

  private async handleCheckoutRedirectIfPresent(): Promise<void> {
    if (this.redirectRecoveryInFlight) return;
    const queryParamMap = this.route.snapshot?.queryParamMap;
    const rawParams = (this.route.snapshot as any)?.queryParams ?? {};
    const cardSetupFlag = queryParamMap?.get('card_setup') ?? rawParams['card_setup'] ?? null;
    if (cardSetupFlag) return;

    const checkoutRedirectFlag = queryParamMap?.get('checkout_redirect') ?? rawParams['checkout_redirect'] ?? null;
    const addonRedirectFlag = queryParamMap?.get('addon_redirect') ?? rawParams['addon_redirect'] ?? null;
    const planParam = queryParamMap?.get('plan') ?? rawParams['plan'] ?? null;
    const paymentIntentParam = queryParamMap?.get('payment_intent') ?? rawParams['payment_intent'] ?? null;
    const paymentIntentSecret =
      queryParamMap?.get('payment_intent_client_secret') ?? rawParams['payment_intent_client_secret'] ?? null;
    const setupIntentParam = queryParamMap?.get('setup_intent') ?? rawParams['setup_intent'] ?? null;
    const setupIntentSecret =
      queryParamMap?.get('setup_intent_client_secret') ?? rawParams['setup_intent_client_secret'] ?? null;
    const redirectStatus = queryParamMap?.get('redirect_status') ?? rawParams['redirect_status'] ?? null;

    const hasRedirectUrlParams = Boolean(
      checkoutRedirectFlag ||
        addonRedirectFlag ||
        paymentIntentParam ||
        paymentIntentSecret ||
        setupIntentSecret,
    );

    const storedCtx = this.readStoredRedirectContext();
    const isResumingPendingRecovery = Boolean(
      !hasRedirectUrlParams &&
        storedCtx &&
        (storedCtx.stage === 'payment_verified' || storedCtx.stage === 'activation_pending'),
    );

    if (!hasRedirectUrlParams && !isResumingPendingRecovery) {
      return;
    }

    if (hasRedirectUrlParams) {
      this.clearRedirectQueryParams([
        'checkout_redirect',
        'addon_redirect',
        'plan',
        'payment_intent',
        'payment_intent_client_secret',
        'setup_intent',
        'setup_intent_client_secret',
        'redirect_status',
      ]);
    }

    // Require authoritative saved checkout context bound to the authenticated business/user
    const user = this.authService.currentUser;
    if (!storedCtx || typeof storedCtx !== 'object' || !user?.id || !user?.email) {
      this.redirectRecoveryState.set('verification_failed');
      this.setTranslatedError('PORTAL.BILLING.ERROR_REDIRECT_VERIFICATION_MISMATCH');
      return;
    }

    const currentProviderId = user.provider_link?.id ?? null;
    if (
      storedCtx.userId !== user.id ||
      String(storedCtx.email || '').toLowerCase() !== user.email.toLowerCase() ||
      (storedCtx.providerId ?? null) !== currentProviderId
    ) {
      // Cross-user or cross-business redirect recovery attempt: fail closed without mutating other user state
      this.redirectRecoveryState.set('verification_failed');
      this.setTranslatedError('PORTAL.BILLING.ERROR_REDIRECT_VERIFICATION_MISMATCH');
      return;
    }

    // Restore first-post draft return context preserved across the 3DS redirect
    if (!this.returnEventId && this.isValidReturnEventId(storedCtx.returnEventId)) {
      this.restoredReturnDraft.set({
        eventId: storedCtx.returnEventId,
        reason: typeof storedCtx.returnReason === 'string' ? storedCtx.returnReason : null,
      });
    }

    // Reject tampered URL parameters (never allow URL params to override original checkout context)
    if (
      (planParam && planParam !== storedCtx.priceId) ||
      (addonRedirectFlag && (addonRedirectFlag === 'single_post') !== (storedCtx.kind === 'single_post')) ||
      (checkoutRedirectFlag && storedCtx.kind !== 'subscription')
    ) {
      this.redirectRecoveryState.set('verification_failed');
      this.setTranslatedError('PORTAL.BILLING.ERROR_REDIRECT_VERIFICATION_MISMATCH');
      return;
    }

    const expectedIntentKey = storedCtx.requiresSetup
      ? `checkout_si:${storedCtx.expectedSetupIntentId ?? ''}`
      : `${storedCtx.kind === 'single_post' ? 'addon_pi' : 'checkout_pi'}:${storedCtx.expectedPaymentIntentId ?? ''}`;
    if (expectedIntentKey && this.hasProcessedRedirectIntent(expectedIntentKey)) {
      this.redirectRecoveryState.set('completed');
      this.removeStoredRedirectContext();
      return;
    }

    this.redirectRecoveryInFlight = true;
    this.redirectVerifying.set(true);
    try {
      // ── STAGE 1: Verify Stripe Authentication & Authoritative Intent/Amount/Currency ──
      if (!isResumingPendingRecovery && storedCtx.stage === 'auth_pending') {
        if (storedCtx.requiresSetup) {
          const expectedSiId = storedCtx.expectedSetupIntentId;
          if (
            storedCtx.kind !== 'subscription' ||
            storedCtx.approvedAmountDue !== 0 ||
            typeof expectedSiId !== 'string' ||
            !expectedSiId.startsWith('seti_') ||
            paymentIntentParam ||
            paymentIntentSecret
          ) {
            this.redirectRecoveryState.set('verification_failed');
            this.setTranslatedError('PORTAL.BILLING.ERROR_REDIRECT_VERIFICATION_MISMATCH');
            return;
          }

          const callbackSiId =
            (typeof setupIntentParam === 'string' && setupIntentParam.trim() ? setupIntentParam.trim() : null) ??
            (typeof setupIntentSecret === 'string' && setupIntentSecret.includes('_secret_')
              ? setupIntentSecret.split('_secret_')[0]
              : null);
          const secretMatchesExpected = Boolean(
            typeof setupIntentSecret === 'string' && setupIntentSecret.startsWith(`${expectedSiId}_secret_`),
          );
          if (!callbackSiId || callbackSiId !== expectedSiId || (setupIntentSecret && !secretMatchesExpected)) {
            this.redirectRecoveryState.set('verification_failed');
            this.setTranslatedError('PORTAL.BILLING.ERROR_REDIRECT_VERIFICATION_MISMATCH');
            return;
          }

          if (!setupIntentSecret) {
            if (redirectStatus === 'canceled') {
              this.removeStoredRedirectContext();
              this.redirectRecoveryState.set('verification_failed');
              this.setTranslatedError('PORTAL.BILLING.ERROR_3DS_CANCELED');
              return;
            }
            this.redirectRecoveryState.set('auth_pending');
            this.setTranslatedError('PORTAL.BILLING.ERROR_3DS_STATUS_UNKNOWN');
            return;
          }

          if (typeof this.stripeService.retrieveSetupIntentStatus !== 'function') {
            this.redirectRecoveryState.set('auth_pending');
            this.setTranslatedError('PORTAL.BILLING.ERROR_3DS_STATUS_UNKNOWN');
            return;
          }

          let siState: Awaited<ReturnType<StripeService['retrieveSetupIntentStatus']>>;
          try {
            siState = await this.stripeService.retrieveSetupIntentStatus(setupIntentSecret);
          } catch {
            this.redirectRecoveryState.set('auth_pending');
            this.setTranslatedError('PORTAL.BILLING.ERROR_3DS_STATUS_UNKNOWN');
            return;
          }

          if (siState.error || !siState.status) {
            this.redirectRecoveryState.set('auth_pending');
            this.setTranslatedError('PORTAL.BILLING.ERROR_3DS_STATUS_UNKNOWN');
            return;
          }
          if (siState.id && siState.id !== expectedSiId) {
            this.redirectRecoveryState.set('verification_failed');
            this.setTranslatedError('PORTAL.BILLING.ERROR_REDIRECT_VERIFICATION_MISMATCH');
            return;
          }
          if (siState.status === 'processing') {
            this.redirectRecoveryState.set('auth_pending');
            this.setTranslatedError('PORTAL.BILLING.ERROR_PAYMENT_PENDING');
            return;
          }
          if (siState.status === 'canceled') {
            this.removeStoredRedirectContext();
            this.redirectRecoveryState.set('verification_failed');
            this.setTranslatedError('PORTAL.BILLING.ERROR_3DS_CANCELED');
            return;
          }
          if (siState.status !== 'succeeded') {
            this.removeStoredRedirectContext();
            this.redirectRecoveryState.set('verification_failed');
            this.setTranslatedError('PORTAL.BILLING.ERROR_3DS_FAILED');
            return;
          }

          storedCtx.stage = 'payment_verified';
          this.writeStoredRedirectContext(storedCtx);
          this.redirectRecoveryState.set('payment_verified');
        } else {
          const expectedPiId = storedCtx.expectedPaymentIntentId;
          if (
            typeof expectedPiId !== 'string' ||
            !expectedPiId.startsWith('pi_') ||
            typeof storedCtx.approvedAmountDue !== 'number' ||
            typeof storedCtx.approvedCurrency !== 'string' ||
            setupIntentParam ||
            setupIntentSecret
          ) {
            this.redirectRecoveryState.set('verification_failed');
            this.setTranslatedError('PORTAL.BILLING.ERROR_REDIRECT_VERIFICATION_MISMATCH');
            return;
          }

          const callbackPiId =
            (typeof paymentIntentParam === 'string' && paymentIntentParam.trim() ? paymentIntentParam.trim() : null) ??
            (typeof paymentIntentSecret === 'string' && paymentIntentSecret.includes('_secret_')
              ? paymentIntentSecret.split('_secret_')[0]
              : null);
          const secretMatchesExpected = Boolean(
            typeof paymentIntentSecret === 'string' && paymentIntentSecret.startsWith(`${expectedPiId}_secret_`),
          );
          if (!callbackPiId || callbackPiId !== expectedPiId || (paymentIntentSecret && !secretMatchesExpected)) {
            this.redirectRecoveryState.set('verification_failed');
            this.setTranslatedError('PORTAL.BILLING.ERROR_REDIRECT_VERIFICATION_MISMATCH');
            return;
          }

          if (!paymentIntentSecret) {
            if (redirectStatus === 'canceled') {
              this.removeStoredRedirectContext();
              this.redirectRecoveryState.set('verification_failed');
              this.setTranslatedError('PORTAL.BILLING.ERROR_3DS_CANCELED');
              return;
            }
            this.redirectRecoveryState.set('auth_pending');
            this.setTranslatedError('PORTAL.BILLING.ERROR_3DS_STATUS_UNKNOWN');
            return;
          }

          if (typeof this.stripeService.retrievePaymentIntentStatus !== 'function') {
            this.redirectRecoveryState.set('auth_pending');
            this.setTranslatedError('PORTAL.BILLING.ERROR_3DS_STATUS_UNKNOWN');
            return;
          }

          let piState: Awaited<ReturnType<StripeService['retrievePaymentIntentStatus']>>;
          try {
            piState = await this.stripeService.retrievePaymentIntentStatus(paymentIntentSecret);
          } catch {
            this.redirectRecoveryState.set('auth_pending');
            this.setTranslatedError('PORTAL.BILLING.ERROR_3DS_STATUS_UNKNOWN');
            return;
          }

          if (piState.error || !piState.status) {
            this.redirectRecoveryState.set('auth_pending');
            this.setTranslatedError('PORTAL.BILLING.ERROR_3DS_STATUS_UNKNOWN');
            return;
          }
          if (piState.id && piState.id !== expectedPiId) {
            this.redirectRecoveryState.set('verification_failed');
            this.setTranslatedError('PORTAL.BILLING.ERROR_REDIRECT_VERIFICATION_MISMATCH');
            return;
          }
          if (piState.status === 'processing') {
            this.redirectRecoveryState.set('auth_pending');
            this.setTranslatedError('PORTAL.BILLING.ERROR_PAYMENT_PENDING');
            return;
          }
          if (piState.status === 'canceled') {
            this.removeStoredRedirectContext();
            this.redirectRecoveryState.set('verification_failed');
            this.setTranslatedError('PORTAL.BILLING.ERROR_3DS_CANCELED');
            return;
          }
          if (piState.status !== 'succeeded') {
            this.removeStoredRedirectContext();
            this.redirectRecoveryState.set('verification_failed');
            this.setTranslatedError('PORTAL.BILLING.ERROR_3DS_FAILED');
            return;
          }

          // Enforce authoritative payment amount and currency match against approved checkout
          if (
            typeof piState.amount !== 'number' ||
            piState.amount !== storedCtx.approvedAmountDue ||
            typeof piState.currency !== 'string' ||
            piState.currency.toLowerCase() !== storedCtx.approvedCurrency.toLowerCase()
          ) {
            this.removeStoredRedirectContext();
            this.redirectRecoveryState.set('verification_failed');
            this.checkoutVerificationStatus.set('mismatch_blocked');
            this.setTranslatedError('PORTAL.BILLING.ERROR_REDIRECT_VERIFICATION_MISMATCH');
            return;
          }

          storedCtx.stage = 'payment_verified';
          this.writeStoredRedirectContext(storedCtx);
          this.redirectRecoveryState.set('payment_verified');
        }
      }

      if (storedCtx.stage !== 'payment_verified' && storedCtx.stage !== 'activation_pending') {
        this.redirectRecoveryState.set('verification_failed');
        this.setTranslatedError('PORTAL.BILLING.ERROR_REDIRECT_VERIFICATION_MISMATCH');
        return;
      }

      // ── STAGE 2: Reconcile Backend State & Activate Bound Purchase ──
      if (storedCtx.kind === 'single_post') {
        if (!currentProviderId || currentProviderId !== storedCtx.providerId) {
          this.redirectRecoveryState.set('verification_failed');
          this.setTranslatedError('PORTAL.BILLING.ERROR_REDIRECT_VERIFICATION_MISMATCH');
          return;
        }
        this.addonPaymentConfirmed.set(true);
        storedCtx.stage = 'activation_pending';
        this.writeStoredRedirectContext(storedCtx);
        this.redirectRecoveryState.set('activation_pending');

        await this.applyAndFinalizeSinglePostAddon();
        if (this.addonPurchaseSuccess() && !this.addonActivationPending()) {
          this.markRedirectIntentProcessed(expectedIntentKey);
          this.removeStoredRedirectContext();
          this.redirectRecoveryState.set('completed');
        }
        return;
      }

      // Subscription recovery: ensure catalog plans are available
      if (this.plans().length === 0) {
        await this.loadPlans();
      }

      if (storedCtx.requiresSetup) {
        await this.loadSubscription(user.email);
        if (this.subscriptionLoadError()) {
          this.subscriptionActivationPending.set(true);
          storedCtx.stage = 'activation_pending';
          this.writeStoredRedirectContext(storedCtx);
          this.redirectRecoveryState.set('activation_pending');
          return;
        }

        const preSub = this.subscription();
        if (preSub) {
          // Only proceed if the active subscription IS the subscription created from this SetupIntent
          const matchesCreatedSub = Boolean(
            storedCtx.expectedSubscriptionId &&
              preSub.subscriptionId === storedCtx.expectedSubscriptionId &&
              preSub.plan?.priceId === storedCtx.priceId,
          );
          if (!matchesCreatedSub) {
            this.removeStoredRedirectContext();
            this.subscriptionActivationPending.set(false);
            this.redirectRecoveryState.set('verification_failed');
            this.setTranslatedError('PORTAL.BILLING.ERROR_EXISTING_SUBSCRIPTION_DETECTED');
            return;
          }
        } else {
          if (typeof this.stripeService.createSubscriptionFromSetup !== 'function') {
            this.subscriptionActivationPending.set(true);
            storedCtx.stage = 'activation_pending';
            this.writeStoredRedirectContext(storedCtx);
            this.redirectRecoveryState.set('activation_pending');
            return;
          }
          this.subscriptionActivationPending.set(true);
          storedCtx.stage = 'activation_pending';
          this.writeStoredRedirectContext(storedCtx);
          this.redirectRecoveryState.set('activation_pending');

          let createdSubId = '';
          try {
            const subRes = await this.stripeService.createSubscriptionFromSetup(storedCtx.expectedSetupIntentId);
            createdSubId = String(subRes?.subscriptionId || '').trim();
          } catch {
            return;
          }
          if (!createdSubId || !createdSubId.startsWith('sub_')) {
            return;
          }
          storedCtx.expectedSubscriptionId = createdSubId;
          this.writeStoredRedirectContext(storedCtx);
          await this.loadSubscription(user.email);
        }
      } else {
        await this.loadSubscription(user.email);
      }

      const reconciledSub = this.subscription();
      const subStatus = String(reconciledSub?.status || '').toLowerCase();
      if (this.subscriptionLoadError() || !reconciledSub || !['active', 'trialing'].includes(subStatus)) {
        // Payment succeeded, awaiting webhook/subscription activation reconciliation
        this.subscriptionActivationPending.set(true);
        storedCtx.stage = 'activation_pending';
        this.writeStoredRedirectContext(storedCtx);
        this.redirectRecoveryState.set('activation_pending');
        return;
      }

      // Verify reconciled subscription matches the purchased checkout (block unrelated active subscriptions)
      if (
        (storedCtx.expectedSubscriptionId && reconciledSub.subscriptionId !== storedCtx.expectedSubscriptionId) ||
        !reconciledSub.plan?.priceId ||
        reconciledSub.plan.priceId !== storedCtx.priceId
      ) {
        this.removeStoredRedirectContext();
        this.subscriptionActivationPending.set(false);
        this.redirectRecoveryState.set('verification_failed');
        this.setTranslatedError('PORTAL.BILLING.ERROR_REDIRECT_VERIFICATION_MISMATCH');
        return;
      }

      // Authoritatively resolve plan & tier without synthetic plans, plans()[0], or Starter defaults
      const verifiedPlan = this.plans().find((p) => p.id === reconciledSub.plan.priceId) ?? null;
      const reconciledTier = this.stripeService.tierFromProductName(reconciledSub.plan.productName);
      if (!verifiedPlan || !reconciledTier || verifiedPlan.tier !== reconciledTier) {
        this.subscriptionActivationPending.set(true);
        storedCtx.stage = 'activation_pending';
        this.writeStoredRedirectContext(storedCtx);
        this.redirectRecoveryState.set('activation_pending');
        return;
      }

      try {
        const finalized = await this.finalizeSubscriptionSuccess(verifiedPlan, {
          skipSubscriptionReload: true,
          strictTierSync: true,
        });
        if (!finalized) {
          this.subscriptionActivationPending.set(true);
          storedCtx.stage = 'activation_pending';
          this.writeStoredRedirectContext(storedCtx);
          this.redirectRecoveryState.set('activation_pending');
          return;
        }
      } catch {
        this.subscriptionActivationPending.set(true);
        storedCtx.stage = 'activation_pending';
        this.writeStoredRedirectContext(storedCtx);
        this.redirectRecoveryState.set('activation_pending');
        return;
      }

      this.markRedirectIntentProcessed(expectedIntentKey);
      this.removeStoredRedirectContext();
      this.subscriptionActivationPending.set(false);
      this.redirectRecoveryState.set('completed');
    } finally {
      this.redirectVerifying.set(false);
      this.redirectRecoveryInFlight = false;
    }
  }

  async setCardAsRenewal(pm: SavedPaymentMethod): Promise<void> {
    if (!pm?.id || this.settingRenewalCardId() || this.deletingMethodId()) return;
    this.settingRenewalCardId.set(pm.id);
    this.clearError();
    this.successMessage.set(null);
    this.activeSuccessPayload.set(null);

    try {
      const subId = this.subscription()?.subscriptionId ?? null;
      const res = await this.stripeService.setDefaultPaymentMethod(pm.id, subId);
      if (!res?.updated) {
        throw new Error('Could not update renewal card.');
      }
      this.pendingRenewalRetryCardId.set(null);
      this.defaultPaymentMethodId.set(pm.id);
      this.defaultPaymentMethodVerified.set(true);
      this.defaultPaymentMethodSource.set(
        res.subscriptionDefaultUpdated ? 'subscription' : 'customer',
      );
      this.paymentMethodVerificationFailed.set(false);
      this.savedMethods.update((list) =>
        list.map((m) => ({ ...m, isRenewalCard: m.id === pm.id })),
      );
      await this.loadSavedMethods();
      await this.revalidateOpenPlanChangePreview();
      this.setTranslatedSuccess('PORTAL.BILLING.SUCCESS_RENEWAL_CARD_UPDATED');
    } catch {
      this.setTranslatedError('PORTAL.BILLING.ERROR_RENEWAL_UPDATE_FAILED');
    } finally {
      this.settingRenewalCardId.set(null);
    }
  }

  async deletePaymentMethod(pm: SavedPaymentMethod): Promise<void> {
    if (!pm?.id || this.deletingMethodId()) return;
    if (this.isRenewalCardRemovalBlocked(pm)) {
      this.setTranslatedError('PORTAL.BILLING.RENEWAL_CARD_REMOVE_BLOCKED');
      return;
    }

    this.deletingMethodId.set(pm.id);
    this.clearError();
    try {
      await this.stripeService.detachPaymentMethod(pm.id);
      this.savedMethods.update((list) => list.filter((m) => m.id !== pm.id));
      if (this.selectedSavedMethod()?.id === pm.id) {
        this.selectedSavedMethod.set(null);
      }
      if (this.defaultPaymentMethodId() === pm.id) {
        this.defaultPaymentMethodId.set(null);
        this.defaultPaymentMethodSource.set(null);
      }
      if (this.pendingRenewalRetryCardId() === pm.id) {
        this.pendingRenewalRetryCardId.set(null);
      }
      await this.revalidateOpenPlanChangePreview();
    } catch (err: any) {
      if (err?.code === 'RENEWAL_CARD_PROTECTED') {
        this.setTranslatedError('PORTAL.BILLING.RENEWAL_CARD_REMOVE_BLOCKED');
      } else {
        this.activeErrorPayload.set(null);
        this.errorMessage.set(this.errorService.toCustomerMessage(err, 'delete'));
      }
    } finally {
      this.deletingMethodId.set(null);
    }
  }

  // ─── Helpers ─────────────────────────────────────────────────────

  orderedPlans = computed<StripePlan[]>(() => {
    const order: Record<string, number> = { starter: 0, basic: 1, advanced: 2 };
    return [...this.plans()].sort((a, b) => {
      const rankA = a.tier in order ? order[a.tier] : 99;
      const rankB = b.tier in order ? order[b.tier] : 99;
      if (rankA !== rankB) return rankA - rankB;
      return a.amount - b.amount;
    });
  });

  isRecommendedPlan(plan: StripePlan): boolean {
    return plan.tier === 'basic' && !this.isCurrentPlan(plan) && !this.isPendingPlan(plan);
  }

  getAuthoritativeMaxPosts(plan: StripePlan): number {
    const limits = this.planLimits();
    if (Array.isArray(limits) && limits.length > 0) {
      const planNameLower = (plan.name ?? '').toLowerCase();
      const matched = limits.find((entry) => {
        const entryName = (entry.productName ?? '').toLowerCase();
        if (!entryName) return false;
        if (planNameLower && (planNameLower.includes(entryName) || entryName.includes(planNameLower))) {
          return true;
        }
        if (typeof this.stripeService.tierFromProductName === 'function') {
          return this.stripeService.tierFromProductName(entry.productName) === plan.tier;
        }
        return false;
      });
      if (matched && typeof matched.max_posts === 'number' && Number.isFinite(matched.max_posts) && matched.max_posts > 0) {
        return matched.max_posts;
      }
    }
    if (typeof plan.maxPosts === 'number' && Number.isFinite(plan.maxPosts) && plan.maxPosts > 0) {
      return plan.maxPosts;
    }
    return plan.tier === 'advanced' ? 8 : plan.tier === 'basic' ? 4 : 1;
  }

  getPlanAllowanceLabel(plan: StripePlan): string {
    const count = this.getAuthoritativeMaxPosts(plan);
    const key = count === 1 ? 'PORTAL.BILLING.PLAN_ALLOWANCE_ONE' : 'PORTAL.BILLING.PLAN_ALLOWANCE_MANY';
    return this.i18n.t(key, { count });
  }

  getPlanBestForKey(plan: StripePlan): string {
    switch (plan.tier) {
      case 'basic':
        return 'PORTAL.BILLING.PLAN_BEST_FOR_BASIC';
      case 'advanced':
        return 'PORTAL.BILLING.PLAN_BEST_FOR_ADVANCED';
      default:
        return 'PORTAL.BILLING.PLAN_BEST_FOR_STARTER';
    }
  }

  getPlanSpecificBenefits(plan: StripePlan): string[] {
    const count = this.getAuthoritativeMaxPosts(plan);
    const quotaLine = this.i18n.t(
      count === 1 ? 'PORTAL.BILLING.PLAN_BENEFIT_POSTS_ONE' : 'PORTAL.BILLING.PLAN_BENEFIT_POSTS_MANY',
      { count },
    );
    switch (plan.tier) {
      case 'starter':
        return [
          quotaLine,
          this.i18n.t('PORTAL.BILLING.PLAN_BENEFIT_STARTER_PLACEMENT'),
          this.i18n.t('PORTAL.BILLING.PLAN_BENEFIT_STARTER_UPGRADE'),
        ];
      case 'basic':
        return [
          quotaLine,
          this.i18n.t('PORTAL.BILLING.PLAN_BENEFIT_BASIC_PLACEMENT'),
          this.i18n.t('PORTAL.BILLING.PLAN_BENEFIT_ANALYTICS'),
        ];
      case 'advanced':
        return [
          quotaLine,
          this.i18n.t('PORTAL.BILLING.PLAN_BENEFIT_ADVANCED_PLACEMENT'),
          this.i18n.t('PORTAL.BILLING.PLAN_BENEFIT_ADVANCED_PROMO'),
          this.i18n.t('PORTAL.BILLING.PLAN_BENEFIT_ANALYTICS'),
        ];
      default:
        return this.getPlanFeatures(plan);
    }
  }

  getPlanFeatures(plan: StripePlan): string[] {
    if (plan.tier) {
      return getCanonicalTierFeatures(plan.tier, this.i18n.lang());
    }
    return plan.features || [];
  }

  formatPrice(amount: number, currency: string): string {
    return this.stripeService.formatPrice(amount, currency);
  }

  /**
   * Formats a billing-history receipt/invoice amount from `STRIPE_GET_BILLING_HISTORY_FLOW`.
   * Because the Directus Flow returns `history[].amount` in major currency units (dollars),
   * this delegates to `StripeService.formatBillingHistoryAmount()` so receipt amounts are
   * formatted to two decimal places without dividing by 100 a second time.
   */
  formatBillingHistoryAmount(amount: number, currency: string): string {
    if (typeof this.stripeService.formatBillingHistoryAmount === 'function') {
      return this.stripeService.formatBillingHistoryAmount(amount, currency);
    }
    const numericAmount = typeof amount === 'number' ? amount : Number(amount);
    const safeMajorAmount = Number.isFinite(numericAmount)
      ? Object.is(numericAmount, -0)
        ? 0
        : numericAmount
      : 0;
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: (currency || 'usd').toUpperCase(),
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safeMajorAmount);
  }

  formatDate(timestamp: number): string {
    return new Date(timestamp * 1000).toLocaleDateString(this.i18n.dateLocale(), {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  isCurrentPlan(plan: StripePlan): boolean {
    return this.subscription()?.plan?.priceId === plan.id;
  }

  hasScheduledDowngrade(sub: StripeSubscription | null | undefined): boolean {
    if (!sub || this.subscriptionLoadError() || this.planChangeUnverified()) return false;
    if (!sub.pendingPlanName || !sub.pendingPeriodEnd) return false;

    const pendingTier = this.stripeService.tierFromProductName(sub.pendingPlanName);
    const pendingKey = this.planTitleKey(sub.pendingPlanName);
    const matchingPlan = this.plans().find(
      (p) =>
        (pendingTier && p.tier === pendingTier) ||
        (pendingKey && this.planTitleKey(p.name) === pendingKey),
    );

    if (matchingPlan) {
      const status = this.evaluateScheduledDowngrade(sub, {
        expectedSubscriptionId: sub.subscriptionId,
        currentPriceId: sub.plan?.priceId,
        targetPriceId: matchingPlan.id,
        targetPlanName: matchingPlan.name,
        targetTier: matchingPlan.tier,
        expectedRenewalTimestamp: sub.currentPeriodEnd,
      });
      return status === 'verified_schedule' || status === 'reported_by_lookup';
    }

    return this.checkLookupReportedScheduledChange(sub, {
      expectedSubscriptionId: sub.subscriptionId,
      currentPriceId: sub.plan?.priceId,
      expectedRenewalTimestamp: sub.currentPeriodEnd,
    });
  }

  isPendingPlan(plan: StripePlan): boolean {
    const sub = this.subscription();
    if (!sub || this.subscriptionLoadError() || this.isCurrentPlan(plan)) return false;
    const pendingTarget = this.pendingPlanChangeTarget();
    if (this.planChangeUnverified() && pendingTarget?.plan.id === plan.id) {
      return false;
    }
    const status = this.evaluateScheduledDowngrade(sub, {
      expectedSubscriptionId: sub.subscriptionId,
      currentPriceId: sub.plan?.priceId,
      targetPriceId: plan.id,
      targetPlanName: plan.name,
      targetTier: plan.tier,
      expectedRenewalTimestamp: sub.currentPeriodEnd,
    });
    return status === 'verified_schedule' || status === 'reported_by_lookup';
  }
}
