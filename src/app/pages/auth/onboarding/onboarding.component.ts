import { Component, ElementRef, OnDestroy, OnInit, ViewChild, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { VamoUser } from '../../../core/models/user.model';
import { googleAuthErrorKey } from '../../../core/utils/google-auth-error';
import { appleAuthErrorKey } from '../../../core/utils/apple-auth-error';
import { GoogleSignInButtonComponent } from '../../../shared/components/google-sign-in-button/google-sign-in-button.component';
import { environment } from '../../../../environments/environment';
import { runtimeConfig } from '../../../core/config/runtime-config';
import { BusinessService } from '../../../core/services/business.service';
import { LocationsService } from '../../../core/services/locations.service';
import { CustomerErrorService } from '../../../core/services/customer-error.service';
import {
  LocationIntelligenceService,
  PotentialDuplicateBusiness,
} from '../../../core/services/location-intelligence.service';
import {
  DiscoveredBusinessLocation,
  SetupFieldConflict,
  SetupFieldKey,
  areSamePhysicalLocation,
} from '../../../core/quick-setup/business-setup-contract';
import {
  QuickSetupPanelComponent,
  QuickSetupResult,
} from '../../../shared/components/quick-setup-panel/quick-setup-panel.component';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LanguageSelectorComponent } from '../../../core/i18n/language-selector.component';
import { Area } from '../../../core/models/event.model';
import { GeoJsonPoint, OpeningHour } from '../../../core/models/provider.model';
import { normalizeWebsiteForStorage } from '../../../core/utils/website-url.util';
import { isValidPhone } from '../../../core/utils/phone';
import { PhoneInputComponent } from '../../../shared/components/phone-input/phone-input.component';
import {
  FIRST_MONTH_FREE_PROMO_CODE,
  capturePromoCode,
  capturePromoOffer,
  extractPromoFromUrl,
  getAutoApplyPromoCode,
  hasFirstMonthFreeOfferInUrl,
} from '../../../core/utils/promo-code.util';
import { PortalSeoService } from '../../../core/services/portal-seo.service';
import {
  captureBusinessAcquisition,
  emitBusinessAcquisitionMilestone,
  flushPendingAmbassadorReferrals,
  getSavedPlanSelection,
  syncAmbassadorRegistrationReferral,
} from '../../../core/utils/business-acquisition.util';

export type OnboardingStep =
  | 'area'
  | 'business-pitch'
  | 'business-register'
  | 'business-details';

@Component({
  selector: 'app-onboarding',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslatePipe, LanguageSelectorComponent, PhoneInputComponent, GoogleSignInButtonComponent, QuickSetupPanelComponent],
  template: "<div class=\"onboarding-page\">\n  <div class=\"ob-container\">\n    <!-- Top Bar -->\n    <header class=\"ob-topbar\">\n      <div class=\"ob-topbar-left\">\n        <button\n          type=\"button\"\n          class=\"ob-nav-btn ob-back-btn\"\n          (click)=\"goBack()\"\n          [attr.aria-label]=\"'COMMON.BACK' | translate\"\n        >\n          <svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n            <line x1=\"19\" y1=\"12\" x2=\"5\" y2=\"12\"></line>\n            <polyline points=\"12 19 5 12 12 5\"></polyline>\n          </svg>\n        </button>\n        <div class=\"ob-logo-wrap\">\n          <img src=\"/assets/vamo-logo.png\" alt=\"VAMO\" class=\"ob-logo\" onerror=\"this.style.display='none'\" />\n          <span class=\"ob-brand-text\">VAMO</span>\n        </div>\n      </div>\n\n      <div class=\"ob-progress\">\n        <span\n          *ngFor=\"let dot of progressDots; let i = index\"\n          class=\"ob-dot\"\n          [class.ob-dot--active]=\"dot.active\"\n        ></span>\n      </div>\n\n      <div class=\"ob-topbar-right\">\n        <app-language-selector></app-language-selector>\n        <button\n          type=\"button\"\n          class=\"ob-nav-btn ob-close-btn\"\n          (click)=\"cancelOnboarding()\"\n          [attr.aria-label]=\"'COMMON.CANCEL' | translate\"\n        >\n          <svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n            <line x1=\"18\" y1=\"6\" x2=\"6\" y2=\"18\"></line>\n            <line x1=\"6\" y1=\"6\" x2=\"18\" y2=\"18\"></line>\n          </svg>\n        </button>\n      </div>\n    </header>\n\n    <!-- Error Banner -->\n    <div *ngIf=\"errorMessage()\" class=\"ob-alert ob-alert-error\" role=\"alert\">\n      <svg width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n        <circle cx=\"12\" cy=\"12\" r=\"10\"></circle>\n        <line x1=\"12\" y1=\"8\" x2=\"12\" y2=\"12\"></line>\n        <line x1=\"12\" y1=\"16\" x2=\"12.01\" y2=\"16\"></line>\n      </svg>\n      <div class=\"warning-text\">\n        <span>{{ errorMessage() }}</span>\n        <span *ngIf=\"showAuthRecoveryLinks()\" class=\"warning-actions\">\n          <a routerLink=\"/login\" queryParamsHandling=\"preserve\" class=\"warning-link\">{{ 'ONBOARDING.ERROR_EMAIL_TAKEN_LOGIN' | translate }}</a>\n          <span>{{ 'ONBOARDING.ERROR_EMAIL_TAKEN_OR' | translate }}</span>\n          <a routerLink=\"/forgot-password\" [queryParams]=\"email.trim() ? { email: email.trim() } : null\" queryParamsHandling=\"merge\" class=\"warning-link\">{{ 'ONBOARDING.ERROR_EMAIL_TAKEN_RESET' | translate }}</a>\n        </span>\n      </div>\n    </div>\n\n    <!-- Duplicate Email Notice -->\n    <div *ngIf=\"emailTaken()\" class=\"ob-alert ob-alert-warning\" role=\"alert\">\n      <svg width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n        <path d=\"M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z\"></path>\n        <line x1=\"12\" y1=\"9\" x2=\"12\" y2=\"13\"></line>\n        <line x1=\"12\" y1=\"17\" x2=\"12.01\" y2=\"17\"></line>\n      </svg>\n      <div class=\"warning-text\">\n        <strong>{{ 'ONBOARDING.ERROR_EMAIL_TAKEN' | translate }}</strong>\n        <span class=\"warning-actions\">\n          {{ 'ONBOARDING.ERROR_EMAIL_TAKEN_SUB' | translate }}\n          <a routerLink=\"/login\" queryParamsHandling=\"preserve\" class=\"warning-link\">{{ 'ONBOARDING.ERROR_EMAIL_TAKEN_LOGIN' | translate }}</a>\n          {{ 'ONBOARDING.ERROR_EMAIL_TAKEN_OR' | translate }}\n          <a routerLink=\"/forgot-password\" [queryParams]=\"email.trim() ? { email: email.trim() } : null\" queryParamsHandling=\"merge\" class=\"warning-link\">{{ 'ONBOARDING.ERROR_EMAIL_TAKEN_RESET' | translate }}</a>.\n        </span>\n      </div>\n    </div>\n\n    <!-- STEP 0: LOCATION PERMISSION -->\n\n\n    <!-- STEP 1: AREA SELECTION -->\n    <section *ngIf=\"currentStep() === 'area'\" class=\"ob-step ob-step--area\">\n      <div class=\"ob-header\">\n        <h1 class=\"ob-title\">{{ 'ONBOARDING.AREA_TITLE' | translate }}</h1>\n        <p class=\"ob-subtitle\">{{ 'ONBOARDING.AREA_SUBTITLE' | translate }}</p>\n      </div>\n\n      <div *ngIf=\"nearestArea()\" class=\"ob-banner ob-banner--found\">\n        <svg width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n          <path d=\"M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z\"></path>\n          <circle cx=\"12\" cy=\"10\" r=\"3\"></circle>\n        </svg>\n        <span>{{ 'ONBOARDING.AREA_DETECTED' | translate: { area: nearestArea()!.name } }}</span>\n      </div>\n\n      <div *ngIf=\"notInDR()\" class=\"ob-banner ob-banner--outside\">\n        <svg width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n          <circle cx=\"12\" cy=\"12\" r=\"10\"></circle>\n          <line x1=\"2\" y1=\"12\" x2=\"22\" y2=\"12\"></line>\n          <path d=\"M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z\"></path>\n        </svg>\n        <span>{{ 'ONBOARDING.AREA_NOT_IN_DR' | translate }}</span>\n      </div>\n\n      <div *ngIf=\"areasLoading()\" class=\"ob-loading-state\">\n        <span class=\"spinner\"></span>\n        <span>{{ 'PORTAL.ONBOARDING.LOADING_REGIONS' | translate }}</span>\n      </div>\n\n      <div *ngIf=\"!areasLoading() && areas().length === 0\" class=\"ob-alert ob-alert-warning ob-areas-unavailable\" role=\"status\">\n        <span>{{ 'PORTAL.ONBOARDING.AREAS_UNAVAILABLE' | translate }}</span>\n        <button type=\"button\" class=\"btn btn-ghost btn-sm\" (click)=\"loadAreas()\">{{ 'PORTAL.COMMON.RETRY' | translate }}</button>\n      </div>\n\n      <div *ngIf=\"!areasLoading() && areas().length > 0\" class=\"ob-area-grid\">\n        <button\n          *ngFor=\"let area of areas()\"\n          type=\"button\"\n          class=\"ob-area-card\"\n          [class.ob-area-card--selected]=\"selectedArea()?.id === area.id\"\n          (click)=\"selectArea(area)\"\n        >\n          <span class=\"ob-area-emoji\">{{ area.emoji }}</span>\n          <span class=\"ob-area-name\">{{ area.name }}</span>\n          <span *ngIf=\"selectedArea()?.id === area.id\" class=\"ob-area-check\">\n            <svg width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n              <polyline points=\"20 6 9 17 4 12\"></polyline>\n            </svg>\n          </span>\n        </button>\n      </div>\n\n      <div class=\"ob-footer ob-footer--stack\">\n        <button\n          type=\"button\"\n          class=\"btn btn-primary ob-btn-full\"\n          [disabled]=\"!selectedArea()\"\n          (click)=\"continueFromArea()\"\n        >\n          {{ 'ONBOARDING.CONTINUE' | translate }}\n        </button>\n        <button type=\"button\" class=\"btn btn-ghost ob-btn-full\" [disabled]=\"locationLoading()\" (click)=\"requestLocation()\">\n          {{ (locationLoading() ? 'PORTAL.ONBOARDING.DETECTING_LOCATION' : 'PORTAL.ONBOARDING.FIND_NEAREST_AREA') | translate }}\n        </button>\n      </div>\n    </section>\n\n    <!-- STEP 2: INTENT SELECTION -->\n\n\n    <!-- STEP 3a: BROWSE ACCOUNT CREATION -->\n\n\n    <!-- STEP 3b: BUSINESS PITCH (3 Slides) -->\n    <section *ngIf=\"currentStep() === 'business-pitch'\" class=\"ob-step ob-step--pitch\">\n      <!-- Slide 0 -->\n      <div *ngIf=\"pitchSlide() === 0\" class=\"pitch-slide\">\n        <div class=\"pitch-content\">\n          <span class=\"pitch-badge\">VAMO Business</span>\n          <h2 class=\"pitch-title\">\n            {{ 'ONBOARDING.PITCH_SLIDE1_TITLE' | translate }}<br>\n            <span class=\"pitch-highlight\">{{ 'ONBOARDING.PITCH_SLIDE1_TITLE_HIGHLIGHT' | translate }}</span>\n          </h2>\n          <p class=\"pitch-sub\">{{ 'ONBOARDING.PITCH_SLIDE1_SUB' | translate }}</p>\n        </div>\n        <div class=\"pitch-visual\">\n          <div class=\"visual-card\">\n            <span class=\"visual-stat\">10,000+</span>\n            <span class=\"visual-label\">{{ 'ONBOARDING.PITCH_STAT_VIEWS' | translate }}</span>\n          </div>\n        </div>\n        <div class=\"pitch-footer\">\n          <div class=\"pitch-dots\">\n            <span class=\"pitch-dot pitch-dot--active\"></span>\n            <span class=\"pitch-dot\"></span>\n            <span class=\"pitch-dot\"></span>\n          </div>\n          <button type=\"button\" class=\"btn btn-primary ob-btn-full\" (click)=\"nextPitchSlide()\">\n            {{ 'ONBOARDING.PITCH_NEXT' | translate }} &rarr;\n          </button>\n        </div>\n      </div>\n\n      <!-- Slide 1 -->\n      <div *ngIf=\"pitchSlide() === 1\" class=\"pitch-slide\">\n        <div class=\"pitch-content\">\n          <span class=\"pitch-badge\">VAMO Business</span>\n          <h2 class=\"pitch-title\">\n            {{ 'ONBOARDING.PITCH_SLIDE2_TITLE' | translate }}<br>\n            <span class=\"pitch-highlight\">{{ 'ONBOARDING.PITCH_SLIDE2_TITLE_HIGHLIGHT' | translate }}</span>\n          </h2>\n          <div class=\"pitch-features\">\n            <div class=\"pitch-feature\">\n              <div class=\"pitch-feature-icon\">\n                <svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n                  <path d=\"M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z\"></path>\n                  <circle cx=\"12\" cy=\"10\" r=\"3\"></circle>\n                </svg>\n              </div>\n              <div class=\"pitch-feature-text\">\n                <strong>{{ 'ONBOARDING.PITCH_FEATURE_REACH' | translate }}</strong>\n              </div>\n            </div>\n            <div class=\"pitch-feature\">\n              <div class=\"pitch-feature-icon\">\n                <svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n                  <polygon points=\"13 2 3 14 12 14 11 22 21 10 12 10 13 2\"></polygon>\n                </svg>\n              </div>\n              <div class=\"pitch-feature-text\">\n                <strong>{{ 'ONBOARDING.PITCH_FEATURE_PROMOTE' | translate }}</strong>\n              </div>\n            </div>\n            <div class=\"pitch-feature\">\n              <div class=\"pitch-feature-icon\">\n                <svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n                  <polyline points=\"23 6 13.5 15.5 8.5 10.5 1 18\"></polyline>\n                  <polyline points=\"17 6 23 6 23 12\"></polyline>\n                </svg>\n              </div>\n              <div class=\"pitch-feature-text\">\n                <strong>{{ 'ONBOARDING.PITCH_FEATURE_REVENUE' | translate }}</strong>\n              </div>\n            </div>\n          </div>\n        </div>\n        <div class=\"pitch-footer\">\n          <div class=\"pitch-dots\">\n            <span class=\"pitch-dot\"></span>\n            <span class=\"pitch-dot pitch-dot--active\"></span>\n            <span class=\"pitch-dot\"></span>\n          </div>\n          <button type=\"button\" class=\"btn btn-primary ob-btn-full\" (click)=\"nextPitchSlide()\">\n            {{ 'ONBOARDING.PITCH_NEXT' | translate }} &rarr;\n          </button>\n        </div>\n      </div>\n\n      <!-- Slide 2 -->\n      <div *ngIf=\"pitchSlide() === 2\" class=\"pitch-slide\">\n        <div class=\"pitch-content\">\n          <span class=\"pitch-badge\">VAMO Business</span>\n          <h2 class=\"pitch-title\">\n            {{ 'ONBOARDING.PITCH_SLIDE3_TITLE' | translate }}<br>\n            <span class=\"pitch-highlight\">{{ 'ONBOARDING.PITCH_SLIDE3_TITLE_HIGHLIGHT' | translate }}</span>\n          </h2>\n          <p class=\"pitch-sub\">{{ 'ONBOARDING.PITCH_SLIDE3_SUB' | translate }}</p>\n        </div>\n        <div class=\"pitch-mockup\">\n          <div class=\"mockup-header\">\n            <span class=\"mockup-dot red\"></span>\n            <span class=\"mockup-dot yellow\"></span>\n            <span class=\"mockup-dot green\"></span>\n            <span class=\"mockup-title\">VAMO Business</span>\n          </div>\n          <div class=\"mockup-body\">\n            <div class=\"mockup-event-title\">Live Music & Events</div>\n            <div class=\"mockup-field\"></div>\n            <div class=\"mockup-field sm\"></div>\n          </div>\n        </div>\n        <div class=\"pitch-footer\">\n          <div class=\"pitch-dots\">\n            <span class=\"pitch-dot\"></span>\n            <span class=\"pitch-dot\"></span>\n            <span class=\"pitch-dot pitch-dot--active\"></span>\n          </div>\n          <button type=\"button\" class=\"btn btn-primary ob-btn-full\" (click)=\"nextPitchSlide()\">\n            {{ 'ONBOARDING.PITCH_REGISTER' | translate }} &rarr;\n          </button>\n        </div>\n      </div>\n    </section>\n\n    <!-- STEP 4: BUSINESS ACCOUNT REGISTRATION -->\n    <section *ngIf=\"currentStep() === 'business-register'\" class=\"ob-step ob-step--form\">\n      <div class=\"ob-header\">\n        <h1 class=\"ob-title\">{{ 'ONBOARDING.BUSINESS_REGISTER_TITLE' | translate }}</h1>\n        <p class=\"ob-subtitle\">{{ 'ONBOARDING.BUSINESS_REGISTER_SUB' | translate }}</p>\n      </div>\n\n      <div *ngIf=\"hasAutoPromoOffer()\" class=\"ob-banner ob-banner--found\" data-testid=\"register-promo-saved-badge\" role=\"status\">\n        <svg width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\">\n          <polyline points=\"20 6 9 17 4 12\"></polyline>\n        </svg>\n        <span>{{ 'PORTAL.MOBILE_LANDING.REGISTER_PROMO_SAVED' | translate }}</span>\n      </div>\n\n      <div class=\"ob-card\">\n        <ng-container *ngTemplateOutlet=\"userFormTpl\"></ng-container>\n\n        <div class=\"ob-footer ob-footer--stack\">\n          <button\n            type=\"button\"\n            class=\"btn btn-primary ob-btn-full\"\n            [disabled]=\"loading() || !isUserFormValid()\"\n            (click)=\"registerBusinessUser()\"\n          >\n            <span *ngIf=\"!loading()\">{{ 'ONBOARDING.CONTINUE' | translate }}</span>\n            <span *ngIf=\"loading()\" class=\"spinner-row\">\n              <span class=\"spinner\"></span>\n              <span>{{ 'PORTAL.ONBOARDING.CREATING_ACCOUNT' | translate }}</span>\n            </span>\n          </button>\n\n          <div class=\"ob-social-divider\"><span>{{ 'AUTH.OR_CONTINUE_WITH' | translate | uppercase }}</span></div>\n\n          <div class=\"ob-social-row\">\n            <app-google-sign-in-button\n              [disabled]=\"loading()\"\n              (credential)=\"onGoogleCredentialSuccess($event)\"\n              (fallback)=\"onGoogleSignUp()\"\n              (failed)=\"handleGoogleError($event)\"\n            ></app-google-sign-in-button>\n            <button\n              *ngIf=\"appleLoginEnabled\"\n              type=\"button\"\n              class=\"ob-social-btn apple-btn\"\n              data-testid=\"apple-sign-in-btn\"\n              (click)=\"onAppleSignUp()\"\n              [disabled]=\"loading()\"\n            >\n              <svg width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"currentColor\" aria-hidden=\"true\">\n                <path d=\"M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z\"/>\n              </svg>\n              <span>{{ 'AUTH.LOGIN_APPLE' | translate }}</span>\n            </button>\n          </div>\n\n          <div class=\"ob-login-link-wrap\">\n            <span class=\"ob-login-text\">{{ 'ONBOARDING.ALREADY_HAVE_ACCOUNT' | translate }}</span>\n            <a routerLink=\"/login\" queryParamsHandling=\"preserve\" class=\"ob-login-link\">{{ 'ONBOARDING.LOGIN' | translate }}</a>\n          </div>\n        </div>\n      </div>\n    </section>\n\n    <!-- STEP 5: BUSINESS DETAILS FORM -->\n    <section *ngIf=\"currentStep() === 'business-details'\" class=\"ob-step ob-step--form\">\n      <div class=\"ob-header\">\n        <h1 class=\"ob-title\">{{ 'ONBOARDING.BUSINESS_DETAILS_TITLE' | translate }}</h1>\n        <p class=\"ob-subtitle\">{{ 'ONBOARDING.BUSINESS_DETAILS_SUB' | translate }}</p>\n      </div>\n\n      <div class=\"ob-card\">\n        <app-quick-setup-panel\n          *ngIf=\"quickSetupAvailable\"\n          mode=\"onboarding\"\n          (extracted)=\"applyQuickSetup($event)\"\n        ></app-quick-setup-panel>\n\n        <!-- Potential Duplicate Business Warning -->\n        <div *ngIf=\"potentialDuplicates().length > 0\" class=\"qs-dup-banner\" role=\"alert\" data-testid=\"onboarding-duplicate-warning\">\n          <strong>{{ 'PORTAL.QUICK_SETUP.DUPLICATE_TITLE' | translate }}</strong>\n          <span>{{ 'PORTAL.QUICK_SETUP.DUPLICATE_DESC' | translate }}</span>\n          <ul>\n            <li *ngFor=\"let dup of potentialDuplicates()\">\n              <strong>{{ dup.name }}</strong><span *ngIf=\"dup.city\"> · {{ dup.city }}</span>\n            </li>\n          </ul>\n        </div>\n\n        <!-- Conflicting Details Across Sources (Choose Value) -->\n        <div *ngIf=\"quickSetupConflicts().length > 0\" class=\"qs-conflict-banner\" role=\"status\" data-testid=\"qs-conflict-banner\">\n          <strong>{{ 'PORTAL.QUICK_SETUP.CONFLICTS_TITLE' | translate }}</strong>\n          <span>{{ 'PORTAL.QUICK_SETUP.CONFLICTS_DESC' | translate }}</span>\n          <div *ngFor=\"let c of quickSetupConflicts()\" class=\"qs-conflict-item\">\n            <span class=\"qs-conflict-field\">{{ c.field }}<ng-container *ngIf=\"c.note\"> — {{ c.note }}</ng-container></span>\n            <div class=\"qs-conflict-choices\">\n              <button *ngFor=\"let val of c.values\" type=\"button\" class=\"btn btn-ghost btn-sm qs-choice-btn\" (click)=\"applySuggestedFieldValue(c.field, val)\">{{ val }}</button>\n            </div>\n          </div>\n        </div>\n\n        <!-- Manual Entry Protection (Confirm Before Overwriting User Input) -->\n        <div *ngIf=\"pendingManualOverwrites().length > 0\" class=\"qs-overwrite-banner\" role=\"status\" data-testid=\"qs-overwrite-banner\">\n          <strong>{{ 'PORTAL.QUICK_SETUP.OVERWRITE_TITLE' | translate }}</strong>\n          <span>{{ 'PORTAL.QUICK_SETUP.OVERWRITE_DESC' | translate }}</span>\n          <div *ngFor=\"let ov of pendingManualOverwrites()\" class=\"qs-overwrite-row\">\n            <div class=\"qs-overwrite-copy\">\n              <strong>{{ ov.field }}</strong>: <span>{{ ov.suggestedValue }}</span>\n            </div>\n            <div class=\"qs-overwrite-actions\">\n              <button type=\"button\" class=\"btn btn-primary btn-sm\" (click)=\"confirmOverwriteSuggestion(ov.field)\">{{ 'PORTAL.QUICK_SETUP.USE_SUGGESTED' | translate }}</button>\n              <button type=\"button\" class=\"btn btn-ghost btn-sm\" (click)=\"dismissOverwriteSuggestion(ov.field)\">{{ 'PORTAL.QUICK_SETUP.KEEP_MINE' | translate }}</button>\n            </div>\n          </div>\n        </div>\n\n        <form (ngSubmit)=\"submitBusinessDetails()\" class=\"ob-form\">\n          <!-- Business Name -->\n          <div class=\"form-group\" [class.qs-field--attention]=\"quickSetupAttention['name']\">\n            <label for=\"businessName\" class=\"form-label\">{{ 'ONBOARDING.BUSINESS_NAME' | translate }} *</label>\n            <input\n              type=\"text\"\n              id=\"businessName\"\n              name=\"businessName\"\n              [(ngModel)]=\"businessName\"\n              (ngModelChange)=\"clearSetupAttention('name')\"\n              (blur)=\"touch('businessName'); checkDuplicateBusinesses()\"\n              required\n              class=\"form-input\"\n              [placeholder]=\"'PORTAL.ONBOARDING.BUSINESS_NAME_PLACEHOLDER' | translate\"\n              [disabled]=\"loading()\"\n            />\n            <p *ngIf=\"quickSetupAttention['name']\" class=\"qs-field-note\">{{ quickSetupAttention['name'] }}</p>\n            <p *ngIf=\"touched.businessName && !businessName.trim()\" class=\"field-error\">\n              {{ 'ONBOARDING.ERROR_BUSINESS_NAME_REQUIRED' | translate }}\n            </p>\n          </div>\n\n          <!-- Business Type -->\n          <div class=\"form-group\" [class.qs-field--attention]=\"quickSetupAttention['businessType']\">\n            <label for=\"businessType\" class=\"form-label\">{{ 'ONBOARDING.BUSINESS_TYPE' | translate }} *</label>\n            <select\n              id=\"businessType\"\n              name=\"businessType\"\n              [(ngModel)]=\"businessType\"\n              (change)=\"touch('businessType'); clearSetupAttention('businessType')\"\n              required\n              class=\"form-input form-select\"\n              [class.is-placeholder]=\"!businessType\"\n              [disabled]=\"loading()\"\n            >\n              <option value=\"\" disabled selected>{{ 'PORTAL.ONBOARDING.SELECT_BUSINESS_TYPE' | translate }}</option>\n              <option *ngFor=\"let type of businessTypes()\" [value]=\"type.value\">\n                {{ type.label }}\n              </option>\n            </select>\n            <p *ngIf=\"quickSetupAttention['businessType']\" class=\"qs-field-note\">{{ quickSetupAttention['businessType'] }}</p>\n            <p *ngIf=\"touched.businessType && !businessType\" class=\"field-error\">\n              {{ 'ONBOARDING.ERROR_BUSINESS_TYPE_REQUIRED' | translate }}\n            </p>\n          </div>\n\n          <!-- Business Description -->\n          <div class=\"form-group\" [class.qs-field--attention]=\"quickSetupAttention['description']\">\n            <label for=\"businessDescription\" class=\"form-label\">\n              {{ 'ONBOARDING.BUSINESS_DESCRIPTION' | translate }} *\n            </label>\n            <div id=\"ob-business-desc-tip\" class=\"vamo-tip-box ob-desc-tip\" role=\"note\">\n              {{ 'PORTAL.ONBOARDING.BUSINESS_DESC_TIP' | translate }}\n            </div>\n            <textarea\n              id=\"businessDescription\"\n              name=\"businessDescription\"\n              rows=\"3\"\n              [(ngModel)]=\"businessDescription\"\n              (ngModelChange)=\"clearSetupAttention('description')\"\n              (blur)=\"touch('businessDescription')\"\n              required\n              minlength=\"20\"\n              class=\"form-input form-textarea\"\n              aria-describedby=\"ob-business-desc-tip\"\n              [placeholder]=\"'PORTAL.ONBOARDING.BUSINESS_DESC_PLACEHOLDER' | translate\"\n              [disabled]=\"loading()\"\n            ></textarea>\n            <p *ngIf=\"quickSetupAttention['description']\" class=\"qs-field-note\">{{ quickSetupAttention['description'] }}</p>\n            <p\n              *ngIf=\"touched.businessDescription && businessDescription.trim().length < 20\"\n              class=\"field-error\"\n            >\n              {{ 'PORTAL.ONBOARDING.DESCRIPTION_CHAR_COUNT' | translate: { count: businessDescription.trim().length } }}\n            </p>\n          </div>\n\n          <!-- Business Phone -->\n          <div class=\"form-group\" [class.qs-field--attention]=\"quickSetupAttention['phone']\">\n            <label for=\"businessPhone\" class=\"form-label\">{{ 'ONBOARDING.BUSINESS_PHONE' | translate }} *</label>\n            <app-phone-input\n              id=\"businessPhone\"\n              name=\"businessPhone\"\n              [(ngModel)]=\"businessPhone\"\n              (ngModelChange)=\"clearSetupAttention('phone')\"\n              (blurred)=\"touch('businessPhone')\"\n              [disabled]=\"loading()\"\n              [required]=\"true\"\n              [isInvalid]=\"touched.businessPhone && (!businessPhone.trim() || !isValidPhone(businessPhone))\"\n            ></app-phone-input>\n            <p *ngIf=\"quickSetupAttention['phone']\" class=\"qs-field-note\">{{ quickSetupAttention['phone'] }}</p>\n            <p *ngIf=\"touched.businessPhone && !businessPhone.trim()\" class=\"field-error\">\n              {{ 'ONBOARDING.ERROR_PHONE_REQUIRED' | translate }}\n            </p>\n            <p\n              *ngIf=\"touched.businessPhone && businessPhone.trim() && !isValidPhone(businessPhone)\"\n              class=\"field-error\"\n            >\n              {{ 'PORTAL.ONBOARDING.INVALID_PHONE' | translate }}\n            </p>\n          </div>\n\n          <!-- WhatsApp Toggle -->\n          <div class=\"form-group toggle-group\">\n            <label class=\"toggle-label\">\n              <input\n                type=\"checkbox\"\n                name=\"waNumberSameAsPhone\"\n                [(ngModel)]=\"waNumberSameAsPhone\"\n                [disabled]=\"loading()\"\n              />\n              <span class=\"toggle-custom\"></span>\n              <span class=\"toggle-text\">{{ 'ONBOARDING.WA_SAME_AS_PHONE' | translate }}</span>\n            </label>\n          </div>\n\n          <!-- WhatsApp Number (Conditional) -->\n          <div *ngIf=\"!waNumberSameAsPhone\" class=\"form-group\" [class.qs-field--attention]=\"quickSetupAttention['whatsapp']\">\n            <label for=\"businessWhatsapp\" class=\"form-label\">{{ 'ONBOARDING.BUSINESS_WHATSAPP' | translate }}</label>\n            <app-phone-input\n              id=\"businessWhatsapp\"\n              name=\"businessWhatsapp\"\n              [(ngModel)]=\"businessWhatsapp\"\n              (ngModelChange)=\"clearSetupAttention('whatsapp')\"\n              (blurred)=\"touch('businessWhatsapp')\"\n              [disabled]=\"loading()\"\n              [isInvalid]=\"touched.businessWhatsapp && !!businessWhatsapp.trim() && !isValidPhone(businessWhatsapp)\"\n            ></app-phone-input>\n            <p *ngIf=\"quickSetupAttention['whatsapp']\" class=\"qs-field-note\">{{ quickSetupAttention['whatsapp'] }}</p>\n            <p\n              *ngIf=\"\n                touched.businessWhatsapp &&\n                businessWhatsapp.trim() &&\n                !isValidPhone(businessWhatsapp)\n              \"\n              class=\"field-error\"\n            >\n              {{ 'PORTAL.ONBOARDING.INVALID_WHATSAPP' | translate }}\n            </p>\n          </div>\n\n          <!-- Business Address & Intelligent Map Pin -->\n          <div class=\"form-group\" [class.qs-field--attention]=\"quickSetupAttention['address']\">\n            <label for=\"businessAddress\" class=\"form-label\">{{ 'ONBOARDING.BUSINESS_ADDRESS' | translate }} *</label>\n            <div class=\"qs-address-row\">\n              <input\n                type=\"text\"\n                id=\"businessAddress\"\n                name=\"businessAddress\"\n                [(ngModel)]=\"businessAddress\"\n                (ngModelChange)=\"clearSetupAttention('address')\"\n                (blur)=\"touch('businessAddress')\"\n                required\n                class=\"form-input\"\n                [placeholder]=\"'PORTAL.ONBOARDING.ADDRESS_PLACEHOLDER' | translate\"\n                [disabled]=\"loading()\"\n              />\n              <button\n                type=\"button\"\n                class=\"btn btn-secondary btn-sm qs-locate-btn\"\n                [disabled]=\"geocodingAddress() || !businessAddress.trim() || loading()\"\n                (click)=\"locateBusinessAddress()\"\n              >\n                {{ (geocodingAddress() ? 'PORTAL.LOCATIONS.SEARCHING' : 'PORTAL.LOCATIONS.FIND_ON_MAP') | translate }}\n              </button>\n            </div>\n            <p *ngIf=\"quickSetupAttention['address']\" class=\"qs-field-note\">{{ quickSetupAttention['address'] }}</p>\n            <p *ngIf=\"geocodeMessage()\" class=\"ob-field-helper\">{{ geocodeMessage() }}</p>\n            <p *ngIf=\"touched.businessAddress && !businessAddress.trim()\" class=\"field-error\">\n              {{ 'ONBOARDING.ERROR_ADDRESS_REQUIRED' | translate }}\n            </p>\n            <div *ngIf=\"showOnboardingMap()\" class=\"qs-map-wrap\">\n              <div #onboardingMap class=\"qs-map-canvas\" [attr.aria-label]=\"'ONBOARDING.BUSINESS_LOCATION' | translate\"></div>\n              <p class=\"ob-field-helper\">\n                {{ 'PORTAL.LOCATIONS.MAP_PIN_HINT' | translate }}\n                <span *ngIf=\"businessPinLat !== null && businessPinLng !== null\">\n                  ({{ businessPinLat.toFixed(5) }}, {{ businessPinLng.toFixed(5) }})\n                </span>\n              </p>\n            </div>\n          </div>\n\n          <!-- Optional Extracted Links & Logo Summary (editable) -->\n          <div *ngIf=\"showOptionalDetails()\" class=\"qs-extra-fields\">\n            <div class=\"form-group\">\n              <label for=\"businessWebsite\" class=\"form-label\">{{ 'PORTAL.PROFILE.WEBSITE_LABEL' | translate }}</label>\n              <input\n                type=\"url\"\n                id=\"businessWebsite\"\n                name=\"businessWebsite\"\n                [(ngModel)]=\"businessWebsite\"\n                class=\"form-input\"\n                placeholder=\"https://...\"\n                [disabled]=\"loading()\"\n              />\n            </div>\n            <div class=\"form-row\">\n              <div class=\"form-group flex-1\">\n                <label for=\"businessInstagram\" class=\"form-label\">Instagram</label>\n                <input\n                  type=\"text\"\n                  id=\"businessInstagram\"\n                  name=\"businessInstagram\"\n                  [(ngModel)]=\"businessInstagram\"\n                  class=\"form-input\"\n                  placeholder=\"@yourbusiness\"\n                  [disabled]=\"loading()\"\n                />\n              </div>\n              <div class=\"form-group flex-1\">\n                <label for=\"businessFacebook\" class=\"form-label\">Facebook</label>\n                <input\n                  type=\"text\"\n                  id=\"businessFacebook\"\n                  name=\"businessFacebook\"\n                  [(ngModel)]=\"businessFacebook\"\n                  class=\"form-input\"\n                  [disabled]=\"loading()\"\n                />\n              </div>\n            </div>\n            <div class=\"form-group\">\n              <label for=\"businessEmail\" class=\"form-label\">{{ 'PORTAL.PROFILE.EMAIL_LABEL' | translate }}</label>\n              <input\n                type=\"email\"\n                id=\"businessEmail\"\n                name=\"businessEmail\"\n                [(ngModel)]=\"businessEmail\"\n                class=\"form-input\"\n                placeholder=\"info@yourbusiness.com\"\n                [disabled]=\"loading()\"\n              />\n            </div>\n            <div class=\"form-group\">\n              <label for=\"businessGoogleMapsLink\" class=\"form-label\">{{ 'PORTAL.PROFILE.GOOGLE_LABEL' | translate }}</label>\n              <input\n                type=\"url\"\n                id=\"businessGoogleMapsLink\"\n                name=\"businessGoogleMapsLink\"\n                [(ngModel)]=\"businessGoogleMapsLink\"\n                class=\"form-input\"\n                placeholder=\"https://maps.app.goo.gl/...\"\n                [disabled]=\"loading()\"\n              />\n            </div>\n            <p *ngIf=\"businessOpeningHours && businessOpeningHours.length > 0\" class=\"ob-field-helper\">\n              ✓ {{ 'PORTAL.QUICK_SETUP.HOURS_EXTRACTED' | translate }}\n            </p>\n            <p *ngIf=\"businessLogoFile\" class=\"ob-field-helper\">\n              ✓ {{ 'PORTAL.QUICK_SETUP.LOGO_READY' | translate: { name: businessLogoFile.name } }}\n            </p>\n          </div>\n\n          <!-- Discovered Additional Locations (Owner Confirmation Required, Per-Location Independent Editing & Safe Retry) -->\n          <div *ngIf=\"discoveredLocations().length > 0\" class=\"qs-locations-card\" data-testid=\"qs-discovered-locations\">\n            <div class=\"qs-locations-header\">\n              <strong>📍 {{ 'PORTAL.QUICK_SETUP.EXTRA_LOCATIONS_TITLE' | translate }} ({{ discoveredLocations().length }})</strong>\n              <p>{{ 'PORTAL.QUICK_SETUP.EXTRA_LOCATIONS_DESC' | translate }}</p>\n            </div>\n            <div *ngFor=\"let loc of discoveredLocations(); let idx = index\" class=\"qs-location-option\" [attr.data-testid]=\"'qs-extra-loc-card-' + idx\">\n              <div class=\"qs-loc-top-row\">\n                <label class=\"qs-location-check\">\n                  <input\n                    type=\"checkbox\"\n                    [name]=\"'extraLoc_' + idx\"\n                    [checked]=\"loc.selected\"\n                    (change)=\"toggleDiscoveredLocation(idx)\"\n                    [disabled]=\"loading() || loc.saveStatus === 'saved'\"\n                    [attr.data-testid]=\"'qs-extra-loc-check-' + idx\"\n                  />\n                  <div class=\"qs-location-meta\">\n                    <strong>{{ loc.name }}</strong>\n                    <span *ngIf=\"loc.address\">{{ loc.address }}</span>\n                    <span *ngIf=\"!loc.address\" class=\"qs-loc-dup-warn\">⚠️ {{ 'PORTAL.QUICK_SETUP.EXTRA_LOC_ADDRESS_NEEDED' | translate }}</span>\n                    <span *ngIf=\"loc.destination\" class=\"qs-loc-dest\">{{ loc.destination }}</span>\n                    <span *ngIf=\"loc.instagram\" class=\"qs-loc-social\">IG: {{ loc.instagram }}</span>\n                    <span *ngIf=\"loc.duplicates.length > 0\" class=\"qs-loc-dup-warn\">\n                      ⚠️ {{ 'PORTAL.QUICK_SETUP.EXTRA_LOC_DUPLICATE' | translate: { name: loc.duplicates[0].name } }}\n                    </span>\n                    <span *ngIf=\"loc.saveStatus === 'saved'\" class=\"qs-loc-saved\" [attr.data-testid]=\"'qs-extra-loc-saved-' + idx\">✓ {{ 'PORTAL.QUICK_SETUP.EXTRA_LOC_SAVED' | translate }}</span>\n                    <span *ngIf=\"loc.saveStatus === 'failed'\" class=\"qs-loc-failed\" [attr.data-testid]=\"'qs-extra-loc-failed-' + idx\">⚠️ {{ loc.saveError || ('PORTAL.QUICK_SETUP.EXTRA_LOC_FAILED' | translate) }}</span>\n                  </div>\n                </label>\n                <button\n                  *ngIf=\"loc.saveStatus !== 'saved'\"\n                  type=\"button\"\n                  class=\"btn btn-ghost btn-sm\"\n                  (click)=\"toggleDiscoveredLocationEdit(idx)\"\n                  [attr.data-testid]=\"'qs-extra-loc-edit-' + idx\"\n                >\n                  {{ (loc.expanded ? 'PORTAL.QUICK_SETUP.DONE_EDITING' : 'PORTAL.QUICK_SETUP.EDIT_LOCATION') | translate }}\n                </button>\n              </div>\n              <div *ngIf=\"loc.expanded && loc.saveStatus !== 'saved'\" class=\"qs-loc-edit-grid\">\n                <input type=\"text\" class=\"form-input\" [name]=\"'exName_' + idx\" [(ngModel)]=\"loc.name\" [placeholder]=\"'ONBOARDING.BUSINESS_NAME' | translate\" />\n                <input type=\"text\" class=\"form-input\" [name]=\"'exAddr_' + idx\" [(ngModel)]=\"loc.address\" [placeholder]=\"'ONBOARDING.BUSINESS_ADDRESS' | translate\" />\n                <input type=\"text\" class=\"form-input\" [name]=\"'exDest_' + idx\" [(ngModel)]=\"loc.destination\" placeholder=\"Las Terrenas / Cabarete\" />\n                <input type=\"tel\" class=\"form-input\" [name]=\"'exPhone_' + idx\" [(ngModel)]=\"loc.phone\" placeholder=\"+1 809 ...\" />\n                <input type=\"text\" class=\"form-input\" [name]=\"'exIg_' + idx\" [(ngModel)]=\"loc.instagram\" placeholder=\"@branch_instagram\" />\n                <input type=\"text\" class=\"form-input\" [name]=\"'exFb_' + idx\" [(ngModel)]=\"loc.facebook\" placeholder=\"facebook.com/...\" />\n                <input type=\"url\" class=\"form-input\" [name]=\"'exWeb_' + idx\" [(ngModel)]=\"loc.website\" placeholder=\"https://...\" />\n                <input type=\"email\" class=\"form-input\" [name]=\"'exEmail_' + idx\" [(ngModel)]=\"loc.email\" placeholder=\"branch@business.com\" />\n              </div>\n            </div>\n            <div *ngIf=\"hasFailedDiscoveredLocations()\" class=\"qs-retry-banner\" role=\"alert\" data-testid=\"qs-retry-locations-banner\">\n              <strong>{{ 'PORTAL.QUICK_SETUP.RETRY_BANNER_TITLE' | translate }}</strong>\n              <span>{{ 'PORTAL.QUICK_SETUP.RETRY_BANNER_DESC' | translate }}</span>\n              <div class=\"qs-overwrite-actions\">\n                <button type=\"button\" class=\"btn btn-primary btn-sm\" data-testid=\"qs-retry-failed-btn\" [disabled]=\"loading()\" (click)=\"retryFailedLocations()\">\n                  {{ 'PORTAL.QUICK_SETUP.RETRY_FAILED_BTN' | translate }}\n                </button>\n                <button type=\"button\" class=\"btn btn-secondary btn-sm\" data-testid=\"qs-continue-partial-btn\" [disabled]=\"loading()\" (click)=\"continueAfterPartialLocations()\">\n                  {{ 'PORTAL.QUICK_SETUP.CONTINUE_FIRST_POST' | translate }}\n                </button>\n              </div>\n            </div>\n          </div>\n\n          <div class=\"ob-footer\">\n            <button\n              type=\"submit\"\n              class=\"btn btn-primary ob-btn-full\"\n              [disabled]=\"loading() || !isBusinessFormValid()\"\n            >\n              <span *ngIf=\"!loading()\">{{ 'PORTAL.ONBOARDING.CREATE_BUSINESS_PROFILE' | translate }}</span>\n              <span *ngIf=\"loading()\" class=\"spinner-row\">\n                <span class=\"spinner\"></span>\n                <span>{{ 'PORTAL.ONBOARDING.SETTING_UP' | translate }}</span>\n              </span>\n            </button>\n          </div>\n        </form>\n      </div>\n    </section>\n  </div>\n</div>\n\n<!-- SHARED USER FORM TEMPLATE -->\n<ng-template #userFormTpl>\n  <form class=\"ob-form\">\n    <div class=\"form-row\">\n      <div class=\"form-group flex-1\">\n        <label for=\"firstName\" class=\"form-label\">{{ 'ONBOARDING.FIRST_NAME' | translate }} *</label>\n        <input\n          type=\"text\"\n          id=\"firstName\"\n          name=\"firstName\"\n          [(ngModel)]=\"firstName\"\n          (blur)=\"touch('firstName')\"\n          required\n          class=\"form-input\"\n          placeholder=\"Juan\"\n          autocomplete=\"given-name\"\n          [disabled]=\"loading()\"\n        />\n        <p *ngIf=\"touched.firstName && !firstName.trim()\" class=\"field-error\">\n          {{ 'ONBOARDING.ERROR_FIRST_NAME_REQUIRED' | translate }}\n        </p>\n      </div>\n\n      <div class=\"form-group flex-1\">\n        <label for=\"lastName\" class=\"form-label\">{{ 'ONBOARDING.LAST_NAME' | translate }} *</label>\n        <input\n          type=\"text\"\n          id=\"lastName\"\n          name=\"lastName\"\n          [(ngModel)]=\"lastName\"\n          (blur)=\"touch('lastName')\"\n          required\n          class=\"form-input\"\n          placeholder=\"Pérez\"\n          autocomplete=\"family-name\"\n          [disabled]=\"loading()\"\n        />\n        <p *ngIf=\"touched.lastName && !lastName.trim()\" class=\"field-error\">\n          {{ 'ONBOARDING.ERROR_LAST_NAME_REQUIRED' | translate }}\n        </p>\n      </div>\n    </div>\n\n    <div class=\"form-group\">\n      <label for=\"email\" class=\"form-label\">{{ 'ONBOARDING.EMAIL' | translate }} *</label>\n      <input\n        type=\"email\"\n        id=\"email\"\n        name=\"email\"\n        [(ngModel)]=\"email\"\n        (blur)=\"touch('email')\"\n        required\n        class=\"form-input\"\n        [placeholder]=\"'ONBOARDING.PERSONAL_EMAIL_PLACEHOLDER' | translate\"\n        aria-describedby=\"ob-personal-email-hint\"\n        autocomplete=\"email\"\n        inputmode=\"email\"\n        [disabled]=\"loading()\"\n      />\n      <p id=\"ob-personal-email-hint\" class=\"ob-field-helper\">\n        {{ 'ONBOARDING.PERSONAL_EMAIL_HINT' | translate }}\n      </p>\n      <p *ngIf=\"touched.email && !email.trim()\" class=\"field-error\">\n        {{ 'ONBOARDING.ERROR_EMAIL_REQUIRED' | translate }}\n      </p>\n      <p *ngIf=\"touched.email && email.trim() && !isEmailValid()\" class=\"field-error\">\n        {{ 'ONBOARDING.ERROR_EMAIL_INVALID' | translate }}\n      </p>\n    </div>\n\n    <div class=\"form-group\">\n      <label for=\"password\" class=\"form-label\">{{ 'ONBOARDING.PASSWORD' | translate }} *</label>\n      <div class=\"password-wrapper\">\n        <input\n          [type]=\"showPassword ? 'text' : 'password'\"\n          id=\"password\"\n          name=\"password\"\n          [(ngModel)]=\"password\"\n          (blur)=\"touch('password')\"\n          required\n          minlength=\"6\"\n          class=\"form-input password-input\"\n          placeholder=\"••••••••••••\"\n          autocomplete=\"new-password\"\n          [disabled]=\"loading()\"\n        />\n        <button\n          type=\"button\"\n          class=\"password-toggle\"\n          (click)=\"togglePasswordVisibility()\"\n          [attr.aria-label]=\"(showPassword ? 'PORTAL.LOGIN.HIDE_PASSWORD' : 'PORTAL.LOGIN.SHOW_PASSWORD') | translate\"\n        >\n          <svg *ngIf=\"showPassword\" width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\">\n            <path d=\"M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24\"></path>\n            <line x1=\"1\" y1=\"1\" x2=\"23\" y2=\"23\"></line>\n          </svg>\n          <svg *ngIf=\"!showPassword\" width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\">\n            <path d=\"M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z\"></path>\n            <circle cx=\"12\" cy=\"12\" r=\"3\"></circle>\n          </svg>\n        </button>\n      </div>\n      <p *ngIf=\"touched.password && password.length < 6\" class=\"field-error\">\n        {{ 'ONBOARDING.ERROR_PASSWORD_MIN_LENGTH' | translate }}\n      </p>\n    </div>\n\n    <div class=\"form-group\">\n      <label for=\"confirmPassword\" class=\"form-label\">{{ 'ONBOARDING.CONFIRM_PASSWORD' | translate }} *</label>\n      <div class=\"password-wrapper\">\n        <input\n          [type]=\"showConfirmPassword ? 'text' : 'password'\"\n          id=\"confirmPassword\"\n          name=\"confirmPassword\"\n          [(ngModel)]=\"confirmPassword\"\n          (blur)=\"touch('confirmPassword')\"\n          required\n          class=\"form-input password-input\"\n          placeholder=\"••••••••••••\"\n          autocomplete=\"new-password\"\n          [disabled]=\"loading()\"\n        />\n        <button\n          type=\"button\"\n          class=\"password-toggle\"\n          (click)=\"toggleConfirmPasswordVisibility()\"\n          [attr.aria-label]=\"(showConfirmPassword ? 'PORTAL.LOGIN.HIDE_PASSWORD' : 'PORTAL.LOGIN.SHOW_PASSWORD') | translate\"\n        >\n          <svg *ngIf=\"showConfirmPassword\" width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\">\n            <path d=\"M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24\"></path>\n            <line x1=\"1\" y1=\"1\" x2=\"23\" y2=\"23\"></line>\n          </svg>\n          <svg *ngIf=\"!showConfirmPassword\" width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\">\n            <path d=\"M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z\"></path>\n            <circle cx=\"12\" cy=\"12\" r=\"3\"></circle>\n          </svg>\n        </button>\n      </div>\n      <p *ngIf=\"touched.confirmPassword && !confirmPassword.trim()\" class=\"field-error\">\n        {{ 'ONBOARDING.ERROR_CONFIRM_PASSWORD_REQUIRED' | translate }}\n      </p>\n      <p\n        *ngIf=\"touched.confirmPassword && confirmPassword && password !== confirmPassword\"\n        class=\"field-error\"\n      >\n        {{ 'ONBOARDING.ERROR_PASSWORD_MISMATCH' | translate }}\n      </p>\n    </div>\n\n    <div class=\"form-group checkbox-group\">\n      <label class=\"checkbox-label\">\n        <input\n          type=\"checkbox\"\n          name=\"agreedToTerms\"\n          [(ngModel)]=\"agreedToTerms\"\n          (change)=\"touch('agreedToTerms')\"\n          [disabled]=\"loading()\"\n        />\n        <span class=\"checkbox-custom\"></span>\n        <span class=\"terms-text\">\n          {{ 'ONBOARDING.TERMS_AGREE_PRE' | translate }}\n          <a href=\"https://vamo-app.com/terms\" target=\"_blank\" rel=\"noopener noreferrer\">{{ 'ONBOARDING.TERMS_OF_USE' | translate }}</a>\n          {{ 'ONBOARDING.TERMS_AGREE_AND' | translate }}\n          <a href=\"https://vamo-app.com/privacy\" target=\"_blank\" rel=\"noopener noreferrer\">{{ 'ONBOARDING.PRIVACY_POLICY' | translate }}</a>.\n        </span>\n      </label>\n      <p *ngIf=\"touched.agreedToTerms && !agreedToTerms\" class=\"field-error\">\n        {{ 'ONBOARDING.ERROR_TERMS_REQUIRED' | translate }}\n      </p>\n    </div>\n  </form>\n</ng-template>\n",
  styles: ["/* ==========================================================================\n   VAMO Business Portal — Onboarding Flow Stylesheet\n   Matches Redesigned Login Aesthetic & VAMO Visual Tokens\n   ========================================================================== */\n\n.onboarding-page {\n  min-height: 100vh;\n  width: 100vw;\n  background: #f8fafc;\n  color: #0f172a;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: 32px 16px;\n  box-sizing: border-box;\n  font-family: var(--vamo-font-sans, system-ui, -apple-system, sans-serif);\n}\n\n.ob-container {\n  width: 100%;\n  max-width: 520px;\n  background: #ffffff;\n  border: 1px solid #e2e8f0;\n  border-radius: 20px;\n  padding: 36px 32px;\n  box-shadow:\n    0 10px 25px -5px rgba(15, 23, 42, 0.05),\n    0 8px 10px -6px rgba(15, 23, 42, 0.03);\n  box-sizing: border-box;\n  display: flex;\n  flex-direction: column;\n}\n\n/* ── Top Bar ───────────────────────────────────────────────────────────── */\n.ob-topbar {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  margin-bottom: 24px;\n}\n\n.ob-topbar-left {\n  display: flex;\n  align-items: center;\n  gap: 12px;\n}\n\n.ob-logo-wrap {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n}\n\n.ob-logo {\n  height: 28px;\n  width: auto;\n}\n\n.ob-brand-text {\n  font-weight: 800;\n  font-size: 1.15rem;\n  letter-spacing: -0.02em;\n  color: #0f172a;\n}\n\n.ob-nav-btn {\n  background: #f1f5f9;\n  border: 1px solid #cbd5e1;\n  border-radius: 50%;\n  width: 34px;\n  height: 34px;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  color: #475569;\n  cursor: pointer;\n  transition: all 0.15s ease;\n  padding: 0;\n}\n\n.ob-nav-btn:hover {\n  background: #e2e8f0;\n  color: #0f172a;\n  border-color: #94a3b8;\n}\n\n.ob-progress {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n}\n\n.ob-dot {\n  width: 8px;\n  height: 8px;\n  border-radius: 50%;\n  background: #e2e8f0;\n  transition: all 0.2s ease;\n}\n\n.ob-dot--active {\n  background: var(--vamo-pink, #F93CAD);\n  width: 22px;\n  border-radius: 4px;\n}\n\n.ob-topbar-right {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n}\n\n/* ── Header ────────────────────────────────────────────────────────────── */\n.ob-header {\n  margin-bottom: 22px;\n}\n\n.ob-header--center {\n  text-align: center;\n}\n\n.ob-title {\n  font-size: 1.6rem;\n  font-weight: 800;\n  color: #0f172a;\n  letter-spacing: -0.025em;\n  margin: 0 0 6px 0;\n  line-height: 1.25;\n}\n\n.ob-subtitle {\n  font-size: 0.92rem;\n  color: #64748b;\n  margin: 0;\n  line-height: 1.45;\n}\n\n/* ── Alerts & Banners ──────────────────────────────────────────────────── */\n.ob-alert {\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  padding: 12px 14px;\n  border-radius: 10px;\n  font-size: 0.86rem;\n  margin-bottom: 20px;\n  line-height: 1.4;\n}\n\n.ob-alert-error {\n  background: rgba(239, 68, 68, 0.1);\n  border: 1px solid rgba(239, 68, 68, 0.3);\n  color: #b91c1c;\n}\n\n.ob-alert-warning {\n  background: rgba(245, 158, 11, 0.1);\n  border: 1px solid rgba(245, 158, 11, 0.3);\n  color: #b45309;\n}\n\n.warning-text {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n}\n\n.warning-link {\n  color: var(--vamo-pink, #F93CAD);\n  font-weight: 600;\n  text-decoration: underline;\n}\n\n.ob-banner {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  padding: 10px 14px;\n  border-radius: 8px;\n  font-size: 0.85rem;\n  margin-bottom: 18px;\n  line-height: 1.4;\n}\n\n.ob-banner--found {\n  background: rgba(16, 185, 129, 0.1);\n  border: 1px solid rgba(16, 185, 129, 0.3);\n  color: #047857;\n}\n\n.ob-banner--outside {\n  background: rgba(245, 158, 11, 0.1);\n  border: 1px solid rgba(245, 158, 11, 0.3);\n  color: #b45309;\n}\n\n.ob-loading-state {\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  gap: 10px;\n  padding: 32px 16px;\n  color: #64748b;\n  font-size: 0.9rem;\n}\n\n/* ── Location Permission Visual ────────────────────────────────────────── */\n.ob-location-visual {\n  position: relative;\n  width: 90px;\n  height: 90px;\n  margin: 12px auto 24px;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n}\n\n.ob-location-pin {\n  position: relative;\n  z-index: 2;\n  width: 56px;\n  height: 56px;\n  border-radius: 50%;\n  background: var(--vamo-pink, #F93CAD);\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  color: #ffffff;\n  box-shadow: 0 4px 16px rgba(249, 60, 173, 0.35);\n}\n\n.ob-location-ring {\n  position: absolute;\n  border-radius: 50%;\n  border: 1px solid rgba(249, 60, 173, 0.35);\n}\n\n.ob-location-ring--inner {\n  width: 74px;\n  height: 74px;\n}\n\n.ob-location-ring--outer {\n  width: 90px;\n  height: 90px;\n  opacity: 0.45;\n}\n\n.ob-benefits {\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n  margin-bottom: 24px;\n  background: #f8fafc;\n  border: 1px solid #e2e8f0;\n  border-radius: 12px;\n  padding: 16px;\n}\n\n.ob-benefit-row {\n  display: flex;\n  align-items: center;\n  gap: 12px;\n  font-size: 0.88rem;\n  color: #334155;\n  line-height: 1.4;\n}\n\n.benefit-icon-wrap {\n  width: 32px;\n  height: 32px;\n  border-radius: 8px;\n  background: rgba(249, 60, 173, 0.1);\n  color: var(--vamo-pink, #F93CAD);\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  flex-shrink: 0;\n}\n\n/* ── Area Selection ────────────────────────────────────────────────────── */\n.ob-area-grid {\n  display: grid;\n  grid-template-columns: repeat(2, 1fr);\n  gap: 12px;\n  margin-bottom: 24px;\n}\n\n.ob-area-card {\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  padding: 14px;\n  background: #f8fafc;\n  border: 1.5px solid #e2e8f0;\n  border-radius: 12px;\n  color: #0f172a;\n  cursor: pointer;\n  transition: all 0.15s ease;\n  position: relative;\n  text-align: left;\n  font-family: inherit;\n}\n\n.ob-area-card:hover {\n  background: #ffffff;\n  border-color: #cbd5e1;\n  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.04);\n}\n\n.ob-area-card--selected {\n  background: #fdf2f8 !important;\n  border-color: var(--vamo-pink, #F93CAD) !important;\n  box-shadow: 0 0 0 2px rgba(249, 60, 173, 0.15);\n}\n\n.ob-area-emoji {\n  font-size: 1.35rem;\n  line-height: 1;\n}\n\n.ob-area-name {\n  font-size: 0.88rem;\n  font-weight: 600;\n  color: #0f172a;\n  flex: 1;\n}\n\n.ob-area-check {\n  color: var(--vamo-pink, #F93CAD);\n  display: flex;\n  align-items: center;\n  justify-content: center;\n}\n\n/* ── Intent Cards ──────────────────────────────────────────────────────── */\n.ob-intent-cards {\n  display: flex;\n  flex-direction: column;\n  gap: 14px;\n}\n\n.ob-intent-card {\n  display: flex;\n  align-items: center;\n  gap: 16px;\n  padding: 20px;\n  background: #f8fafc;\n  border: 1.5px solid #e2e8f0;\n  border-radius: 14px;\n  color: #0f172a;\n  cursor: pointer;\n  transition: all 0.15s ease;\n  text-align: left;\n  width: 100%;\n  box-sizing: border-box;\n  font-family: inherit;\n}\n\n.ob-intent-card:hover {\n  background: #ffffff;\n  border-color: var(--vamo-pink, #F93CAD);\n  box-shadow: 0 4px 14px rgba(249, 60, 173, 0.08);\n  transform: translateY(-2px);\n}\n\n.ob-intent-icon {\n  width: 48px;\n  height: 48px;\n  border-radius: 12px;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  flex-shrink: 0;\n}\n\n.ob-intent-icon--browse {\n  background: rgba(59, 130, 246, 0.1);\n  color: #2563eb;\n}\n\n.ob-intent-icon--business {\n  background: rgba(249, 60, 173, 0.1);\n  color: var(--vamo-pink, #F93CAD);\n}\n\n.ob-intent-text {\n  flex: 1;\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n}\n\n.ob-intent-text strong {\n  font-size: 0.98rem;\n  font-weight: 700;\n  color: #0f172a;\n}\n\n.ob-intent-text span {\n  font-size: 0.84rem;\n  color: #64748b;\n  line-height: 1.35;\n}\n\n.ob-intent-arrow {\n  color: #94a3b8;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  transition: transform 0.15s ease, color 0.15s ease;\n}\n\n.ob-intent-card:hover .ob-intent-arrow {\n  color: var(--vamo-pink, #F93CAD);\n  transform: translateX(3px);\n}\n\n/* ── Forms & Inputs ────────────────────────────────────────────────────── */\n.ob-form {\n  display: flex;\n  flex-direction: column;\n  gap: 16px;\n}\n\n.form-row {\n  display: flex;\n  gap: 12px;\n}\n\n.flex-1 {\n  flex: 1;\n}\n\n.form-group {\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n}\n\n.form-label {\n  font-size: 0.84rem;\n  font-weight: 600;\n  color: #1e293b;\n}\n\n.field-error {\n  font-size: 0.76rem;\n  color: #dc2626;\n  margin: 2px 0 0;\n  font-weight: 500;\n}\n\n.form-input {\n  width: 100%;\n  height: 42px;\n  padding: 8px 12px;\n  background: #f8fafc;\n  border: 1.5px solid #cbd5e1;\n  border-radius: 8px;\n  color: #0f172a;\n  font-size: 0.9rem;\n  transition: all 0.15s ease;\n  box-sizing: border-box;\n  font-family: inherit;\n}\n\n.form-input:focus {\n  background: #ffffff;\n  outline: none;\n  border-color: var(--vamo-pink, #F93CAD);\n  box-shadow: 0 0 0 3px rgba(249, 60, 173, 0.15);\n}\n\n.ob-step--form {\n  --vamo-input-placeholder: var(--vamo-placeholder-blue, #1d6fa5);\n  --vamo-input-placeholder-style: italic;\n}\n\n.form-input::placeholder {\n  color: var(--vamo-placeholder-blue, #1d6fa5);\n  font-style: italic;\n  opacity: 0.9;\n}\n\n.password-input::placeholder {\n  color: #64748b;\n  font-style: normal;\n}\n\n.form-select.is-placeholder {\n  color: var(--vamo-placeholder-blue, #1d6fa5);\n}\n\n.form-select option {\n  color: #0f172a;\n  font-style: normal;\n}\n\n.ob-field-helper {\n  font-size: 0.8rem;\n  color: var(--vamo-helper-blue, #0369a1);\n  margin: 2px 0 0;\n  line-height: 1.45;\n  font-weight: 500;\n}\n\n.ob-desc-tip {\n  margin-bottom: 2px;\n}\n\n.form-input:disabled {\n  opacity: 0.6;\n  cursor: not-allowed;\n  background: #f1f5f9;\n}\n\n.form-select {\n  appearance: auto;\n  cursor: pointer;\n}\n\n.form-textarea {\n  height: auto;\n  min-height: 80px;\n  resize: vertical;\n  line-height: 1.45;\n}\n\n.password-wrapper {\n  position: relative;\n  display: flex;\n  align-items: center;\n}\n\n.password-input {\n  padding-right: 44px;\n}\n\n.password-toggle {\n  position: absolute;\n  right: 12px;\n  background: transparent;\n  border: none;\n  color: #64748b;\n  cursor: pointer;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: 4px;\n}\n\n.password-toggle:hover {\n  color: #0f172a;\n}\n\n/* Toggles & Checkboxes */\n.toggle-group {\n  margin-top: 4px;\n}\n\n.toggle-label,\n.checkbox-label {\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  cursor: pointer;\n  font-size: 0.86rem;\n  color: #334155;\n  user-select: none;\n}\n\n.toggle-label input[type=\"checkbox\"],\n.checkbox-label input[type=\"checkbox\"] {\n  width: 18px;\n  height: 18px;\n  accent-color: var(--vamo-pink, #F93CAD);\n  cursor: pointer;\n}\n\n.terms-text a {\n  color: var(--vamo-pink, #F93CAD);\n  text-decoration: underline;\n  font-weight: 600;\n}\n\n/* ── Pitch Slides ──────────────────────────────────────────────────────── */\n.pitch-slide {\n  display: flex;\n  flex-direction: column;\n  gap: 20px;\n}\n\n.pitch-badge {\n  display: inline-block;\n  font-size: 0.74rem;\n  font-weight: 700;\n  text-transform: uppercase;\n  letter-spacing: 0.08em;\n  color: var(--vamo-pink, #F93CAD);\n  margin-bottom: 6px;\n}\n\n.pitch-title {\n  font-size: 1.6rem;\n  font-weight: 800;\n  line-height: 1.25;\n  color: #0f172a;\n  letter-spacing: -0.025em;\n  margin: 0 0 8px 0;\n}\n\n.pitch-highlight {\n  color: var(--vamo-pink, #F93CAD);\n}\n\n.pitch-sub {\n  font-size: 0.92rem;\n  color: #475569;\n  line-height: 1.5;\n  margin: 0;\n}\n\n.pitch-visual {\n  background: #f8fafc;\n  border: 1px solid #e2e8f0;\n  border-radius: 14px;\n  padding: 24px;\n  text-align: center;\n}\n\n.visual-stat {\n  display: block;\n  font-size: 2.2rem;\n  font-weight: 900;\n  color: #0f172a;\n}\n\n.visual-label {\n  font-size: 0.85rem;\n  color: #64748b;\n  font-weight: 500;\n}\n\n.pitch-features {\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n}\n\n.pitch-feature {\n  display: flex;\n  align-items: center;\n  gap: 12px;\n  background: #f8fafc;\n  padding: 12px 14px;\n  border-radius: 10px;\n  border: 1px solid #e2e8f0;\n}\n\n.pitch-feature-icon {\n  width: 32px;\n  height: 32px;\n  border-radius: 8px;\n  background: rgba(249, 60, 173, 0.1);\n  color: var(--vamo-pink, #F93CAD);\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  flex-shrink: 0;\n}\n\n.pitch-feature-text strong {\n  font-size: 0.9rem;\n  font-weight: 600;\n  color: #0f172a;\n}\n\n.pitch-mockup {\n  background: #ffffff;\n  border: 1.5px solid #e2e8f0;\n  border-radius: 12px;\n  overflow: hidden;\n}\n\n.mockup-header {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  padding: 10px 14px;\n  background: #f8fafc;\n  border-bottom: 1px solid #e2e8f0;\n}\n\n.mockup-dot {\n  width: 8px;\n  height: 8px;\n  border-radius: 50%;\n}\n\n.mockup-dot.red { background: #ef4444; }\n.mockup-dot.yellow { background: #f59e0b; }\n.mockup-dot.green { background: #10b981; }\n\n.mockup-title {\n  font-size: 0.78rem;\n  font-weight: 600;\n  color: #64748b;\n  margin-left: 8px;\n}\n\n.mockup-body {\n  padding: 16px;\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n}\n\n.mockup-event-title {\n  font-weight: 700;\n  font-size: 0.95rem;\n  color: #0f172a;\n}\n\n.mockup-field {\n  height: 12px;\n  background: #e2e8f0;\n  border-radius: 4px;\n  width: 85%;\n}\n\n.mockup-field.sm {\n  width: 60%;\n}\n\n.pitch-footer {\n  display: flex;\n  flex-direction: column;\n  gap: 16px;\n  margin-top: 6px;\n}\n\n.pitch-dots {\n  display: flex;\n  justify-content: center;\n  gap: 6px;\n}\n\n.pitch-dot {\n  width: 8px;\n  height: 8px;\n  border-radius: 50%;\n  background: #e2e8f0;\n  transition: all 0.2s ease;\n}\n\n.pitch-dot--active {\n  background: var(--vamo-pink, #F93CAD);\n  width: 22px;\n  border-radius: 4px;\n}\n\n/* ── Footers & Actions ─────────────────────────────────────────────────── */\n.ob-footer {\n  margin-top: 24px;\n}\n\n.ob-footer--stack {\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n}\n\n.ob-btn-full {\n  width: 100%;\n  height: 44px;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n}\n\n.ob-skip-btn {\n  width: 100%;\n  height: 38px;\n  color: #64748b;\n  background: transparent;\n  border: 1px solid #e2e8f0;\n  border-radius: 8px;\n  font-weight: 600;\n  font-size: 0.88rem;\n  cursor: pointer;\n  transition: all 0.15s ease;\n}\n\n.ob-skip-btn:hover {\n  background: #f1f5f9;\n  color: #0f172a;\n}\n\n.ob-login-link-wrap {\n  text-align: center;\n  font-size: 0.86rem;\n  color: #64748b;\n  margin-top: 6px;\n  display: flex;\n  justify-content: center;\n  gap: 6px;\n}\n\n.ob-login-link {\n  color: var(--vamo-pink, #F93CAD);\n  font-weight: 600;\n  text-decoration: underline;\n}\n\n.ob-social-divider {\n  display: flex;\n  align-items: center;\n  text-align: center;\n  color: #94a3b8;\n  font-size: 0.72rem;\n  font-weight: 700;\n  letter-spacing: 0.08em;\n  margin: 4px 0;\n}\n\n.ob-social-divider::before,\n.ob-social-divider::after {\n  content: '';\n  flex: 1;\n  border-bottom: 1px solid #e2e8f0;\n}\n\n.ob-social-divider span {\n  padding: 0 10px;\n}\n\n.ob-social-row {\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n}\n\n.ob-social-btn {\n  width: 100%;\n  height: 42px;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  gap: 10px;\n  background: #ffffff;\n  border: 1.5px solid #cbd5e1;\n  border-radius: 8px;\n  color: #0f172a;\n  font-size: 0.9rem;\n  font-weight: 600;\n  cursor: pointer;\n  transition: all 0.15s ease;\n}\n\n.ob-social-btn:hover:not(:disabled) {\n  background: #f8fafc;\n  border-color: #94a3b8;\n}\n\n.ob-social-btn:disabled {\n  opacity: 0.55;\n  cursor: not-allowed;\n}\n\n.apple-btn {\n  background: #000000;\n  border-color: #000000;\n  color: #ffffff;\n}\n\n.apple-btn:hover:not(:disabled) {\n  background: #1e293b;\n  border-color: #1e293b;\n  color: #ffffff;\n}\n\n/* ── Primary Button Token ──────────────────────────────────────────────── */\n.btn-primary {\n  background: linear-gradient(135deg, var(--vamo-pink, #F93CAD), #e0289a);\n  color: #ffffff;\n  font-weight: 700;\n  font-size: 0.92rem;\n  border: none;\n  border-radius: 8px;\n  cursor: pointer;\n  transition: all 0.15s ease;\n  box-shadow: 0 2px 8px rgba(249, 60, 173, 0.25);\n}\n\n.btn-primary:hover:not(:disabled) {\n  opacity: 0.95;\n  box-shadow: 0 4px 12px rgba(249, 60, 173, 0.35);\n  transform: translateY(-1px);\n}\n\n.btn-primary:disabled {\n  opacity: 0.55;\n  cursor: not-allowed;\n  box-shadow: none;\n}\n\n.spinner-row {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n}\n\n.spinner {\n  width: 16px;\n  height: 16px;\n  border: 2px solid rgba(255, 255, 255, 0.3);\n  border-top-color: #ffffff;\n  border-radius: 50%;\n  animation: spin 0.8s linear infinite;\n  display: inline-block;\n}\n\n@keyframes spin {\n  to { transform: rotate(360deg); }\n}\n\n@media (max-width: 560px) {\n  .onboarding-page {\n    padding: 16px 12px;\n    width: 100%;\n  }\n\n  .ob-container {\n    padding: 20px 16px;\n    border-radius: 16px;\n  }\n\n  .ob-topbar {\n    gap: 6px;\n  }\n\n  .ob-topbar-left {\n    gap: 8px;\n  }\n\n  .ob-brand-text {\n    display: none;\n  }\n\n  .ob-area-grid {\n    grid-template-columns: 1fr;\n  }\n\n  .form-row {\n    flex-direction: column;\n    gap: 16px;\n  }\n}\n"],
})
export class OnboardingComponent implements OnInit, OnDestroy {
  @ViewChild('onboardingMap') onboardingMapRef?: ElementRef<HTMLDivElement>;

  private authService = inject(AuthService);
  private businessService = inject(BusinessService);
  private locationsService = inject(LocationsService, { optional: true });
  private locationIntelligence = inject(LocationIntelligenceService);
  private customerErrorService = inject(CustomerErrorService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private portalSeo = inject(PortalSeoService);
  readonly i18n = inject(I18nService);

  readonly businessTypes = this.i18n.businessTypes;
  readonly hasAutoPromoOffer = signal<boolean>(false);

  // Quick Setup & Intelligent Location State
  readonly potentialDuplicates = signal<PotentialDuplicateBusiness[]>([]);
  readonly quickSetupConflicts = signal<SetupFieldConflict[]>([]);
  readonly pendingManualOverwrites = signal<Array<{ field: SetupFieldKey; currentValue: string; suggestedValue: string }>>([]);
  readonly discoveredLocations = signal<
    Array<
      DiscoveredBusinessLocation & {
        selected: boolean;
        expanded: boolean;
        duplicates: PotentialDuplicateBusiness[];
        saveStatus: 'idle' | 'saving' | 'saved' | 'failed';
        savedProviderId: string | null;
        saveError: string | null;
      }
    >
  >([]);
  primaryCreatedProviderId: string | null = null;
  private primaryUploadedLogoId: string | null = null;
  readonly geocodingAddress = signal<boolean>(false);
  readonly geocodeMessage = signal<string | null>(null);
  readonly showOnboardingMap = signal<boolean>(false);
  readonly showOptionalDetails = signal<boolean>(false);
  quickSetupAttention: Record<string, string> = {};
  businessEmail = '';
  businessGoogleMapsLink = '';
  businessWebsite = '';
  businessInstagram = '';
  businessFacebook = '';
  businessOpeningHours: OpeningHour[] | null = null;
  businessLogoFile: File | null = null;
  businessPhotoFiles: File[] = [];
  businessPinLat: number | null = null;
  businessPinLng: number | null = null;
  private obMap: any = null;
  private obMarker: any = null;
  private obDestroyed = false;

  get quickSetupAvailable(): boolean {
    return (
      !environment.production &&
      typeof window !== 'undefined' &&
      window.location.origin === 'https://staging-business.vamo-app.com' &&
      runtimeConfig.directusUrl === 'https://quepasa-api.c1oud7.de'
    );
  }

  // Flow State
  currentStep = signal<OnboardingStep>('business-pitch');
  isLoggedInUser = signal<boolean>(false);
  pitchSlide = signal<number>(0);
  isDirectEntry = signal<boolean>(false);

  // Area & Location State
  areas = signal<Area[]>([]);
  areasLoading = signal<boolean>(true);
  areasError = signal<boolean>(false);
  locationLoading = signal<boolean>(false);
  nearestArea = signal<Area | null>(null);
  notInDR = signal<boolean>(false);
  selectedArea = signal<Area | null>(null);

  // User Form
  firstName = '';
  lastName = '';
  email = '';
  password = '';
  confirmPassword = '';
  agreedToTerms = true;
  showPassword = false;
  showConfirmPassword = false;

  // Business Details Form
  businessName = '';
  businessType = '';
  businessDescription = '';
  businessPhone = '';
  waNumberSameAsPhone = false;
  businessWhatsapp = '';
  businessAddress = '';
  businessLocation: GeoJsonPoint | null = null;

  // Status
  loading = signal<boolean>(false);
  errorMessage = signal<string | null>(null);
  private errorKey = signal<string | null>(null);
  private errorParams = signal<Record<string, string | number> | undefined>(undefined);
  emailTaken = signal<boolean>(false);
  showAuthRecoveryLinks = signal<boolean>(false);

  constructor() {
    effect(() => {
      const currentLang = this.i18n.lang();
      this.portalSeo.applySurfaceSeo('register', currentLang);
      const key = this.errorKey();
      if (key && this.errorMessage() !== null) {
        this.errorMessage.set(this.i18n.t(key, this.errorParams()));
      }
    });
  }

  touched = {
    firstName: false,
    lastName: false,
    email: false,
    password: false,
    confirmPassword: false,
    agreedToTerms: false,
    businessName: false,
    businessType: false,
    businessDescription: false,
    businessPhone: false,
    businessWhatsapp: false,
    businessAddress: false,
  };

  readonly isValidPhone = isValidPhone;
  appleLoginEnabled = environment.appleLoginEnabled ?? true;

  async ngOnInit(): Promise<void> {
    const promoParam =
      this.route.snapshot.queryParamMap?.get('promo') ??
      (this.route.snapshot as any)?.queryParams?.['promo'] ??
      extractPromoFromUrl(this.router.url);
    const offerParam =
      this.route.snapshot.queryParamMap?.get('offer') ??
      (this.route.snapshot as any)?.queryParams?.['offer'];
    if (hasFirstMonthFreeOfferInUrl(offerParam, this.router.url)) {
      capturePromoOffer(promoParam ?? FIRST_MONTH_FREE_PROMO_CODE);
    } else {
      capturePromoCode(promoParam);
    }
    this.hasAutoPromoOffer.set(Boolean(getAutoApplyPromoCode()));

    const acq = captureBusinessAcquisition(
      this.route.snapshot.queryParamMap,
      this.router.url,
      (this.route.snapshot as any)?.queryParams,
    );
    const langParam = acq.context.lang;
    if (langParam === 'en' || langParam === 'es' || langParam === 'fr') {
      this.i18n.setLang(langParam);
    }

    const mode = this.route.snapshot.queryParamMap.get('mode');
    const social = this.route.snapshot.queryParamMap.get('social');
    let currentUser = this.authService.currentUser;

    if (!currentUser && (social === 'business' || mode === 'business')) {
      try {
        currentUser = await this.authService.waitForInitialAuth();
      } catch {
        // Fallback
      }
    }

    if (currentUser) {
      if (currentUser.provider_link?.id) {
        if (acq.plan) {
          await this.router.navigate(['/app/billing'], {
            queryParams: { plan: acq.plan },
            replaceUrl: true,
          });
          return;
        }
        await this.router.navigateByUrl('/app/overview');
        return;
      }
      // Support existing callback links without asking authenticated users to register again.
      if (social === 'business') {
        try {
          const areaRaw = sessionStorage.getItem('ob_area');
          sessionStorage.removeItem('ob_area');
          if (areaRaw) this.selectedArea.set(JSON.parse(areaRaw) as Area);
        } catch {}
      }
      await this.continueBusinessSetup(currentUser);
    } else {
      const stepParam = this.route.snapshot.queryParamMap?.get('step');
      const isRegisterRoute =
        this.route.snapshot.routeConfig?.path === 'register' ||
        (typeof this.router.url === 'string' && this.router.url.split('?')[0].endsWith('/register'));
      const isDirectRegister =
        isRegisterRoute || stepParam === 'register' || stepParam === 'business-register';

      if (isDirectRegister) {
        this.isDirectEntry.set(true);
        this.currentStep.set('business-register');
        emitBusinessAcquisitionMilestone('business_registration_started', {
          lang: this.i18n.lang(),
          page_path: '/register',
        });
      } else if (
        stepParam === 'business-pitch' ||
        stepParam === 'area' ||
        stepParam === 'business-details'
      ) {
        this.currentStep.set(stepParam as OnboardingStep);
      }
    }

    await this.loadAreas();
  }

  async loadAreas(): Promise<void> {
    this.areasLoading.set(true);
    this.areasError.set(false);
    try {
      const areasList = await this.businessService.getAreas();
      this.areas.set(areasList || []);
      if (this.selectedArea()) {
        const matched = (areasList || []).find((a: Area) => a.id === this.selectedArea()?.id);
        if (matched) this.selectedArea.set(matched);
      }
    } catch {
      this.areas.set([]);
      this.areasError.set(true);
    } finally {
      this.areasLoading.set(false);
    }
  }

  touch(field: keyof typeof this.touched): void {
    this.touched[field] = true;
    if (field === 'email') {
      this.emailTaken.set(false);
      this.showAuthRecoveryLinks.set(false);
    }
  }

  // ─── Location Detection ─────────────────────────────────

  async requestLocation(): Promise<void> {
    this.locationLoading.set(true);
    try {
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 8000 })
        );
        const { latitude, longitude } = pos.coords;
        const areasList = this.areas();

        let nearest: Area | null = null;
        let minDist = Infinity;
        for (const area of areasList) {
          const d = this.haversineKm(latitude, longitude, area.latitude, area.longitude);
          if (d < minDist) {
            minDist = d;
            nearest = area;
          }
        }

        // Dominican Republic threshold: 300km max radius
        if (nearest && minDist <= 300) {
          this.nearestArea.set(nearest);
          this.selectedArea.set(nearest);
          this.notInDR.set(false);
        } else {
          this.notInDR.set(true);
        }
      }
    } catch {
      // Location denied or timed out; proceed to manual selection
    } finally {
      this.locationLoading.set(false);
      this.currentStep.set('area');
    }
  }

  private haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // ─── Area Step ──────────────────────────────────────────

  selectArea(area: Area): void {
    this.selectedArea.set(area);
  }

  continueFromArea(): void {
    if (!this.selectedArea()) return;
    this.currentStep.set(this.isLoggedInUser() ? 'business-details' : 'business-register');
  }

  // ─── Pitch Slides ───────────────────────────────────────

  nextPitchSlide(): void {
    if (this.pitchSlide() < 2) {
      this.pitchSlide.update((s) => s + 1);
    } else {
      this.currentStep.set(this.isLoggedInUser() ? (this.selectedArea() ? 'business-details' : 'area') : 'business-register');
    }
  }

  // ─── User Registration Form ─────────────────────────────

  isEmailValid(): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email.trim());
  }

  isUserFormValid(): boolean {
    return !!(
      this.firstName.trim() &&
      this.lastName.trim() &&
      this.email.trim() &&
      this.isEmailValid() &&
      this.password.length >= 6 &&
      this.password === this.confirmPassword &&
      this.agreedToTerms
    );
  }

  togglePasswordVisibility(): void {
    this.showPassword = !this.showPassword;
  }

  toggleConfirmPasswordVisibility(): void {
    this.showConfirmPassword = !this.showConfirmPassword;
  }

  async registerBusinessUser(): Promise<void> {
    this.markAllUserFieldsTouched();
    if (!this.isUserFormValid() || this.loading()) return;

    this.loading.set(true);
    this.errorKey.set(null);
    this.errorParams.set(undefined);
    this.errorMessage.set(null);
    this.emailTaken.set(false);
    this.showAuthRecoveryLinks.set(false);

    let registrationCompleted = false;
    try {
      await this.authService.register({
        first_name: this.firstName.trim(),
        last_name: this.lastName.trim(),
        email: this.email.trim(),
        password: this.password,
      });
      registrationCompleted = true;
      const user = await this.authService.login(this.email.trim(), this.password);
      await this.continueBusinessSetup(user);
    } catch (err: any) {
      if (this.isEmailTakenError(err)) {
        this.emailTaken.set(true);
      } else {
        const contextualErr = registrationCompleted ? this.classifyPostRegistrationError(err) : err;
        const errorInfo = this.customerErrorService.toCustomerErrorKey(contextualErr, 'register');
        this.errorKey.set(errorInfo.key);
        this.errorParams.set(errorInfo.params);
        this.errorMessage.set(this.customerErrorService.toCustomerMessage(contextualErr, 'register'));
        this.showAuthRecoveryLinks.set(
          errorInfo.key === 'PORTAL.ERRORS.REGISTER_AUTH_MSG' ||
            errorInfo.key === 'PORTAL.ERRORS.REGISTER_LOGIN_UNAVAILABLE_MSG' ||
            errorInfo.key === 'PORTAL.ERRORS.REGISTER_VERIFY_EMAIL_MSG'
        );
      }
    } finally {
      this.loading.set(false);
    }
  }

  // ─── Business Details Form ──────────────────────────────

  ngOnDestroy(): void {
    this.obDestroyed = true;
    try {
      this.obMarker?.off?.();
      this.obMarker?.remove?.();
      this.obMap?.off?.();
      this.obMap?.remove?.();
    } catch {}
    this.obMarker = null;
    this.obMap = null;
  }

  clearSetupAttention(field: string): void {
    if (this.quickSetupAttention[field]) {
      const next = { ...this.quickSetupAttention };
      delete next[field];
      this.quickSetupAttention = next;
    }
  }

  private assignOrQueueOverwrite(
    field: SetupFieldKey,
    currentVal: string,
    suggestedVal: string | null | undefined,
    setter: (v: string) => void,
    overwrites: Array<{ field: SetupFieldKey; currentValue: string; suggestedValue: string }>,
  ): boolean {
    const cleanSuggested = (suggestedVal || '').trim();
    if (!cleanSuggested) return false;
    const cleanCurrent = (currentVal || '').trim();
    if (cleanCurrent && cleanCurrent.toLowerCase() !== cleanSuggested.toLowerCase()) {
      overwrites.push({ field, currentValue: cleanCurrent, suggestedValue: cleanSuggested });
      return false;
    }
    setter(cleanSuggested);
    return true;
  }

  applySuggestedFieldValue(field: SetupFieldKey, value: string): void {
    const val = (value || '').trim();
    if (!val) return;
    switch (field) {
      case 'name':
        this.businessName = val;
        void this.checkDuplicateBusinesses();
        break;
      case 'description':
        this.businessDescription = val;
        break;
      case 'address':
        this.businessAddress = val;
        void this.locateBusinessAddress();
        break;
      case 'phone':
        this.businessPhone = val;
        break;
      case 'whatsapp':
        this.waNumberSameAsPhone = false;
        this.businessWhatsapp = val;
        break;
      case 'email':
        this.businessEmail = val;
        this.showOptionalDetails.set(true);
        break;
      case 'website':
        this.businessWebsite = val;
        this.showOptionalDetails.set(true);
        break;
      case 'instagram':
        this.businessInstagram = val;
        this.showOptionalDetails.set(true);
        break;
      case 'facebook':
        this.businessFacebook = val;
        this.showOptionalDetails.set(true);
        break;
      case 'googleBusinessLink':
        this.businessGoogleMapsLink = val;
        this.showOptionalDetails.set(true);
        break;
      default:
        break;
    }
    this.clearSetupAttention(field);
    this.quickSetupConflicts.update((list) => list.filter((c) => c.field !== field));
    this.pendingManualOverwrites.update((list) => list.filter((o) => o.field !== field));
  }

  confirmOverwriteSuggestion(field: SetupFieldKey): void {
    const item = this.pendingManualOverwrites().find((o) => o.field === field);
    if (item) {
      this.applySuggestedFieldValue(field, item.suggestedValue);
    }
  }

  dismissOverwriteSuggestion(field: SetupFieldKey): void {
    this.pendingManualOverwrites.update((list) => list.filter((o) => o.field !== field));
  }

  toggleDiscoveredLocation(index: number): void {
    this.discoveredLocations.update((list) =>
      list.map((loc, idx) =>
        idx === index && loc.saveStatus !== 'saved' ? { ...loc, selected: !loc.selected } : loc,
      ),
    );
  }

  toggleDiscoveredLocationEdit(index: number): void {
    this.discoveredLocations.update((list) =>
      list.map((loc, idx) => (idx === index ? { ...loc, expanded: !loc.expanded } : loc)),
    );
  }

  hasFailedDiscoveredLocations(): boolean {
    return this.discoveredLocations().some((loc) => loc.selected && loc.saveStatus === 'failed');
  }

  async applyQuickSetup(result: QuickSetupResult): Promise<void> {
    const d = result.details;
    const uncertain = new Set(d.uncertainFields ?? []);
    const attention: Record<string, string> = {};
    const overwrites: Array<{ field: SetupFieldKey; currentValue: string; suggestedValue: string }> = [];
    const missingMsg = this.i18n.t('PORTAL.QUICK_SETUP.FIELD_MISSING');
    const checkMsg = this.i18n.t('PORTAL.QUICK_SETUP.FIELD_CHECK');

    if (d.name) {
      const applied = this.assignOrQueueOverwrite('name', this.businessName, d.name, (v) => (this.businessName = v), overwrites);
      if (applied && uncertain.has('name')) attention['name'] = checkMsg;
    } else if (!this.businessName.trim()) {
      attention['name'] = missingMsg;
    }

    if (d.businessType) {
      const applied = this.assignOrQueueOverwrite(
        'businessType',
        this.businessType,
        d.businessType,
        (v) => (this.businessType = v),
        overwrites,
      );
      if (applied && uncertain.has('businessType')) attention['businessType'] = checkMsg;
    } else if (!this.businessType) {
      attention['businessType'] = missingMsg;
    }

    if (d.description) {
      const applied = this.assignOrQueueOverwrite(
        'description',
        this.businessDescription,
        d.description,
        (v) => (this.businessDescription = v),
        overwrites,
      );
      if (applied && (uncertain.has('description') || d.description.trim().length < 20)) {
        attention['description'] = checkMsg;
      }
    } else if (this.businessDescription.trim().length < 20) {
      attention['description'] = missingMsg;
    }

    if (d.phone) {
      const applied = this.assignOrQueueOverwrite('phone', this.businessPhone, d.phone, (v) => (this.businessPhone = v), overwrites);
      if (applied && (uncertain.has('phone') || !isValidPhone(d.phone))) attention['phone'] = checkMsg;
    } else if (!this.businessPhone.trim()) {
      attention['phone'] = missingMsg;
    }

    if (d.whatsapp) {
      if (this.businessPhone && d.whatsapp.replace(/[^\d]/g, '') === this.businessPhone.replace(/[^\d]/g, '')) {
        this.waNumberSameAsPhone = true;
        this.businessWhatsapp = '';
      } else {
        const applied = this.assignOrQueueOverwrite(
          'whatsapp',
          this.businessWhatsapp,
          d.whatsapp,
          (v) => {
            this.waNumberSameAsPhone = false;
            this.businessWhatsapp = v;
          },
          overwrites,
        );
        if (applied && uncertain.has('whatsapp')) attention['whatsapp'] = checkMsg;
      }
    }

    if (d.address) {
      const applied = this.assignOrQueueOverwrite(
        'address',
        this.businessAddress,
        d.address,
        (v) => (this.businessAddress = v),
        overwrites,
      );
      if (applied && uncertain.has('address')) attention['address'] = checkMsg;
    } else if (!this.businessAddress.trim()) {
      attention['address'] = missingMsg;
    }

    if (d.email) {
      this.assignOrQueueOverwrite('email', this.businessEmail, d.email, (v) => (this.businessEmail = v), overwrites);
    }
    if (d.googleBusinessLink) {
      this.assignOrQueueOverwrite(
        'googleBusinessLink',
        this.businessGoogleMapsLink,
        d.googleBusinessLink,
        (v) => (this.businessGoogleMapsLink = v),
        overwrites,
      );
    }
    if (d.website) {
      this.assignOrQueueOverwrite('website', this.businessWebsite, d.website, (v) => (this.businessWebsite = v), overwrites);
    }
    if (d.instagram) {
      this.assignOrQueueOverwrite('instagram', this.businessInstagram, d.instagram, (v) => (this.businessInstagram = v), overwrites);
    }
    if (d.facebook) {
      this.assignOrQueueOverwrite('facebook', this.businessFacebook, d.facebook, (v) => (this.businessFacebook = v), overwrites);
    }
    if (d.openingHours && d.openingHours.length > 0 && !this.businessOpeningHours) {
      this.businessOpeningHours = d.openingHours;
    }
    if (result.logoFile) {
      this.businessLogoFile = result.logoFile;
    }
    if (Array.isArray(result.photoFiles) && result.photoFiles.length > 0) {
      this.businessPhotoFiles = [...result.photoFiles];
    }

    if (
      this.businessEmail ||
      this.businessGoogleMapsLink ||
      this.businessWebsite ||
      this.businessInstagram ||
      this.businessFacebook ||
      (this.businessOpeningHours && this.businessOpeningHours.length > 0) ||
      this.businessLogoFile
    ) {
      this.showOptionalDetails.set(true);
    }

    this.quickSetupAttention = attention;
    this.pendingManualOverwrites.set(overwrites);
    this.quickSetupConflicts.set(Array.isArray(d.conflictingFields) ? d.conflictingFields : []);

    // Match destination area deterministically (never AI coordinates)
    const matchedArea = this.locationIntelligence.matchDestinationArea(
      d.destination,
      this.areas(),
      d.verifiedPin ? { lat: d.verifiedPin.lat, lng: d.verifiedPin.lng } : null,
    );
    if (matchedArea) {
      this.selectedArea.set(matchedArea);
    }

    // Use verified Google Places/Maps pin directly when available; otherwise geocode deterministically
    const pinTask = d.verifiedPin
      ? Promise.resolve().then(() => {
          this.setBusinessPin(d.verifiedPin!.lat, d.verifiedPin!.lng);
          this.geocodeMessage.set(this.i18n.t('PORTAL.QUICK_SETUP.PIN_PLACED'));
        })
      : this.locateBusinessAddress(d.destination);

    // Prepare discovered additional locations with duplicate checks (explicit confirmation required!)
    const extraLocsTask = (async () => {
      const extras = Array.isArray(d.additionalLocations) ? d.additionalLocations : [];
      if (extras.length === 0) {
        this.discoveredLocations.set([]);
        return;
      }
      const enriched = await Promise.all(
        extras.map(async (loc) => {
          const dups = await this.locationIntelligence
            .findPotentialDuplicateBusinesses(loc.name, { city: loc.destination })
            .catch(() => []);
          return {
            ...loc,
            selected: false,
            expanded: false,
            duplicates: dups,
            saveStatus: 'idle' as const,
            savedProviderId: null,
            saveError: null,
          };
        }),
      );
      this.discoveredLocations.set(enriched);
    })();

    await Promise.all([pinTask, this.checkDuplicateBusinesses(), extraLocsTask]);
  }

  async checkDuplicateBusinesses(): Promise<void> {
    const name = this.businessName.trim();
    if (name.length < 3) {
      this.potentialDuplicates.set([]);
      return;
    }
    const matches = await this.locationIntelligence.findPotentialDuplicateBusinesses(name, {
      city: this.selectedArea()?.name ?? null,
    });
    this.potentialDuplicates.set(matches);
  }

  async locateBusinessAddress(destinationHint?: string | null): Promise<void> {
    const addr = this.businessAddress.trim();
    if (!addr) return;
    this.geocodingAddress.set(true);
    this.geocodeMessage.set(null);
    try {
      const dest = destinationHint || this.selectedArea()?.name || null;
      const match = await this.locationIntelligence.geocodeAddress(addr, dest);
      if (match) {
        this.setBusinessPin(match.lat, match.lng);
        const areaFromCoords = this.locationIntelligence.matchDestinationArea(dest, this.areas(), {
          lat: match.lat,
          lng: match.lng,
        });
        if (areaFromCoords) {
          this.selectedArea.set(areaFromCoords);
        }
        this.geocodeMessage.set(this.i18n.t('PORTAL.QUICK_SETUP.PIN_PLACED'));
      } else {
        this.geocodeMessage.set(this.i18n.t('PORTAL.LOCATIONS.ADDRESS_NOT_FOUND'));
        this.showOnboardingMap.set(true);
        setTimeout(() => void this.initOnboardingMap(), 80);
      }
    } finally {
      this.geocodingAddress.set(false);
    }
  }

  setBusinessPin(lat: number, lng: number): void {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    this.businessPinLat = lat;
    this.businessPinLng = lng;
    this.businessLocation = { type: 'Point', coordinates: [lng, lat] };
    this.showOnboardingMap.set(true);
    if (this.obMap && this.obMarker) {
      this.obMarker.setLatLng([lat, lng]);
      this.obMap.setView([lat, lng], Math.max(this.obMap.getZoom?.() ?? 15, 15));
    } else {
      setTimeout(() => void this.initOnboardingMap(), 80);
    }
  }

  private async initOnboardingMap(): Promise<void> {
    if (this.obDestroyed || this.obMap || !this.onboardingMapRef?.nativeElement || typeof window === 'undefined') {
      return;
    }
    try {
      const L = await this.loadLeaflet();
      if (this.obDestroyed || !this.onboardingMapRef?.nativeElement) return;
      const area = this.selectedArea();
      const startLat = this.businessPinLat ?? area?.latitude ?? 19.3175;
      const startLng = this.businessPinLng ?? area?.longitude ?? -69.5422;
      this.obMap = L.map(this.onboardingMapRef.nativeElement, {
        center: [startLat, startLng],
        zoom: this.businessPinLat !== null ? 15 : 12,
      });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(this.obMap);
      this.obMarker = L.marker([startLat, startLng], { draggable: true }).addTo(this.obMap);
      this.obMarker.on('dragend', () => {
        const pos = this.obMarker.getLatLng();
        this.setBusinessPin(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
      });
      this.obMap.on('click', (e: any) => {
        if (e?.latlng) {
          this.setBusinessPin(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
        }
      });
      setTimeout(() => this.obMap?.invalidateSize?.(), 150);
    } catch {
      // Safe fallback when map tiles are unavailable
    }
  }

  private loadLeaflet(): Promise<any> {
    return new Promise((resolve, reject) => {
      if ((window as any).L) {
        resolve((window as any).L);
        return;
      }
      if (!document.getElementById('leaflet-css')) {
        const link = document.createElement('link');
        link.id = 'leaflet-css';
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }
      const existing = document.getElementById('leaflet-js') as HTMLScriptElement | null;
      if (existing) {
        existing.addEventListener('load', () => resolve((window as any).L));
        existing.addEventListener('error', reject);
        return;
      }
      const script = document.createElement('script');
      script.id = 'leaflet-js';
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.onload = () => resolve((window as any).L);
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  isBusinessFormValid(): boolean {
    const phoneOk = isValidPhone(this.businessPhone);
    const waOk =
      this.waNumberSameAsPhone ||
      !this.businessWhatsapp.trim() ||
      isValidPhone(this.businessWhatsapp);

    return !!(
      this.businessName.trim() &&
      this.businessType &&
      this.businessDescription.trim().length >= 20 &&
      phoneOk &&
      waOk &&
      this.businessAddress.trim() &&
      this.selectedArea()
    );
  }

  async submitBusinessDetails(): Promise<void> {
    this.markAllBusinessFieldsTouched();
    if (!this.isBusinessFormValid() || this.loading()) return;

    this.loading.set(true);
    this.errorMessage.set(null);

    try {
      const area = this.selectedArea()!;
      const waNumber =
        (this.waNumberSameAsPhone ? this.businessPhone : this.businessWhatsapp).trim() || null;

      let uploadedLogoId: string | null = null;
      if (this.businessLogoFile && typeof (this.businessService as any).uploadFile === 'function') {
        try {
          uploadedLogoId = await this.businessService.uploadFile(this.businessLogoFile, true);
        } catch {
          uploadedLogoId = null;
        }
      }

      const normalizedWebsite = this.businessWebsite.trim()
        ? normalizeWebsiteForStorage(this.businessWebsite.trim())
        : null;

      const providerPayload: Record<string, any> = {
        name: this.businessName,
        business_type: this.businessType,
        description: this.businessDescription,
        phone: this.businessPhone,
        wa_number: waNumber,
        email: (this.businessEmail.trim() || this.email.trim() || this.authService.currentUser?.email) ?? null,
        address: this.businessAddress,
        city: area.name,
        area: area.id,
        location: this.businessLocation ?? {
          type: 'Point',
          coordinates: [area.longitude, area.latitude],
        },
        ...(normalizedWebsite ? { website: normalizedWebsite } : {}),
        ...(this.businessInstagram.trim() ? { instagram: this.businessInstagram.trim() } : {}),
        ...(this.businessFacebook.trim() ? { facebook: this.businessFacebook.trim() } : {}),
        ...(this.businessGoogleMapsLink.trim() ? { google_business_link: this.businessGoogleMapsLink.trim() } : {}),
        ...(this.businessOpeningHours && this.businessOpeningHours.length > 0
          ? { opening_times: this.businessOpeningHours }
          : {}),
        ...(uploadedLogoId ? { logo: uploadedLogoId } : {}),
        status: 'published',
      };
      delete providerPayload['translations'];
      delete providerPayload['translation_status'];

      if (!this.primaryCreatedProviderId) {
        await this.authService.createProviderAndLink(providerPayload);
        this.primaryCreatedProviderId = String(this.authService.currentUser?.provider_link?.id || '') || null;
        this.primaryUploadedLogoId = uploadedLogoId;

        const accessToken =
          typeof this.authService.getToken === 'function'
            ? await this.authService.getToken().catch(() => null)
            : null;
        void syncAmbassadorRegistrationReferral({
          directus_provider_id: this.primaryCreatedProviderId || '',
          business_name: this.businessName,
          access_token: accessToken,
          business_email: providerPayload['email'],
          business_phone: this.businessPhone,
          business_whatsapp: waNumber,
          business_city: area.name,
          business_type: this.businessType,
        });

        emitBusinessAcquisitionMilestone('business_registration_completed', {
          lang: this.i18n.lang(),
          page_path: '/register',
        });
      }

      // Create any additional locations explicitly confirmed by the owner — never substituting primary address/pin
      const allExtraSucceeded = await this.savePendingDiscoveredLocations(area, providerPayload);
      if (!allExtraSucceeded) {
        // Stay on screen so owner sees exact per-location failures and can safely retry only failed ones
        return;
      }

      await this.finishOnboardingNavigation();
    } catch (err: any) {
      this.errorMessage.set(this.customerErrorService.toCustomerMessage(err, 'save'));
    } finally {
      this.loading.set(false);
    }
  }

  private async savePendingDiscoveredLocations(
    primaryArea: Area,
    primaryPayload: Record<string, any>,
  ): Promise<boolean> {
    const list = this.discoveredLocations();
    const pendingIndices = list
      .map((loc, idx) => ({ loc, idx }))
      .filter(({ loc }) => loc.selected && !loc.savedProviderId && loc.saveStatus !== 'saved');

    if (
      pendingIndices.length === 0 ||
      !this.locationsService ||
      typeof this.locationsService.createLocationAndVerifyActive !== 'function'
    ) {
      return true;
    }

    const primaryPin =
      this.businessPinLat !== null && this.businessPinLng !== null
        ? { lat: this.businessPinLat, lng: this.businessPinLng }
        : null;
    const primaryRef = {
      name: this.businessName,
      address: this.businessAddress,
      destination: primaryArea.name,
      googleMapsUrl: this.businessGoogleMapsLink || null,
      verifiedPin: primaryPin,
    };

    let anyFailed = false;
    // Process in bounded batches sequentially to preserve Directus provider_link switch consistency
    for (const { idx } of pendingIndices) {
      const extra = this.discoveredLocations()[idx];
      if (!extra || extra.savedProviderId || extra.saveStatus === 'saved') continue;

      this.discoveredLocations.update((arr) =>
        arr.map((item, i) => (i === idx ? { ...item, saveStatus: 'saving', saveError: null } : item)),
      );

      const cleanAddress = (extra.address || '').trim();
      if (!cleanAddress) {
        anyFailed = true;
        this.discoveredLocations.update((arr) =>
          arr.map((item, i) =>
            i === idx
              ? {
                  ...item,
                  saveStatus: 'failed',
                  expanded: true,
                  saveError: this.i18n.t('PORTAL.QUICK_SETUP.EXTRA_LOC_UNIQUE_PIN_REQUIRED'),
                }
              : item,
          ),
        );
        continue;
      }

      try {
        let pin = extra.verifiedPin;
        if (!pin) {
          const geo = await this.locationIntelligence.geocodeAddress(cleanAddress, extra.destination);
          if (geo) {
            pin = { lat: geo.lat, lng: geo.lng, source: 'google_maps_url' };
          }
        }

        // NEVER silently substitute the primary location's address or coordinates!
        if (!pin) {
          throw new Error('UNIQUE_PIN_REQUIRED');
        }
        if (
          areSamePhysicalLocation(primaryRef, {
            name: extra.name,
            address: cleanAddress,
            destination: extra.destination,
            googleMapsUrl: extra.googleMapsUrl,
            verifiedPin: pin,
          })
        ) {
          throw new Error('SAME_PHYSICAL_AS_PRIMARY');
        }

        const extraArea =
          this.locationIntelligence.matchDestinationArea(
            extra.destination,
            this.areas(),
            { lat: pin.lat, lng: pin.lng },
          ) ?? primaryArea;

        const branchWebsite = extra.website?.trim()
          ? normalizeWebsiteForStorage(extra.website.trim())
          : primaryPayload['website'] || null;

        const extraPayload: Record<string, any> = {
          name: extra.name.trim(),
          business_type: this.businessType,
          description: this.businessDescription,
          phone: (extra.phone || this.businessPhone).trim(),
          wa_number: (extra.whatsapp || extra.phone || primaryPayload['wa_number'] || this.businessPhone).trim() || null,
          email: (extra.email || primaryPayload['email']) ?? null,
          address: cleanAddress,
          city: extraArea.name,
          area: extraArea.id,
          location: { type: 'Point', coordinates: [pin.lng, pin.lat] },
          ...(branchWebsite ? { website: branchWebsite } : {}),
          ...(extra.instagram?.trim() ? { instagram: extra.instagram.trim() } : {}),
          ...(extra.facebook?.trim() ? { facebook: extra.facebook.trim() } : {}),
          ...(extra.googleMapsUrl ? { google_business_link: extra.googleMapsUrl } : {}),
          ...(extra.openingHours && extra.openingHours.length > 0
            ? { opening_times: extra.openingHours }
            : primaryPayload['opening_times']
              ? { opening_times: primaryPayload['opening_times'] }
              : {}),
          ...(this.primaryUploadedLogoId ? { logo: this.primaryUploadedLogoId } : {}),
          status: 'published',
        };

        const created = await this.locationsService.createLocationAndVerifyActive(extraPayload);
        this.discoveredLocations.update((arr) =>
          arr.map((item, i) =>
            i === idx
              ? {
                  ...item,
                  verifiedPin: pin,
                  saveStatus: 'saved',
                  savedProviderId: created.providerId,
                  saveError: null,
                  expanded: false,
                }
              : item,
          ),
        );
      } catch (err: any) {
        anyFailed = true;
        const msg =
          err?.message === 'UNIQUE_PIN_REQUIRED' || err?.message === 'SAME_PHYSICAL_AS_PRIMARY'
            ? this.i18n.t('PORTAL.QUICK_SETUP.EXTRA_LOC_UNIQUE_PIN_REQUIRED')
            : this.customerErrorService.toCustomerMessage(err, 'save');
        this.discoveredLocations.update((arr) =>
          arr.map((item, i) => (i === idx ? { ...item, saveStatus: 'failed', expanded: true, saveError: msg } : item)),
        );
      }
    }

    // Restore primary location as active so the owner's first post defaults to it
    if (this.primaryCreatedProviderId && typeof this.locationsService.switchTo === 'function') {
      await this.locationsService.switchTo(this.primaryCreatedProviderId).catch(() => {});
    }

    return !anyFailed;
  }

  async retryFailedLocations(): Promise<void> {
    if (this.loading() || !this.primaryCreatedProviderId) return;
    const area = this.selectedArea();
    if (!area) return;
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const waNumber =
        (this.waNumberSameAsPhone ? this.businessPhone : this.businessWhatsapp).trim() || null;
      const normalizedWebsite = this.businessWebsite.trim()
        ? normalizeWebsiteForStorage(this.businessWebsite.trim())
        : null;
      const ok = await this.savePendingDiscoveredLocations(area, {
        email: (this.businessEmail.trim() || this.email.trim() || this.authService.currentUser?.email) ?? null,
        wa_number: waNumber,
        website: normalizedWebsite,
        opening_times: this.businessOpeningHours,
      });
      if (ok) {
        await this.finishOnboardingNavigation();
      }
    } finally {
      this.loading.set(false);
    }
  }

  async continueAfterPartialLocations(): Promise<void> {
    if (this.loading()) return;
    if (this.primaryCreatedProviderId && this.locationsService && typeof this.locationsService.switchTo === 'function') {
      await this.locationsService.switchTo(this.primaryCreatedProviderId).catch(() => {});
    }
    await this.finishOnboardingNavigation();
  }

  private async finishOnboardingNavigation(): Promise<void> {
    const pendingPlan = getSavedPlanSelection();
    const autoPromo = getAutoApplyPromoCode();
    if (pendingPlan) {
      await this.router.navigate(['/app/billing'], {
        queryParams: { plan: pendingPlan },
        replaceUrl: true,
      });
    } else if (autoPromo) {
      await this.router.navigate(['/app/billing'], {
        replaceUrl: true,
      });
    } else {
      await this.router.navigate(['/app/listings/create'], { replaceUrl: true });
    }
  }

  // ─── Navigation & Back ──────────────────────────────────

  goBack(): void {
    this.errorMessage.set(null);
    const step = this.currentStep();

    if (step === 'area') {
      this.pitchSlide.set(2);
      this.currentStep.set('business-pitch');
    } else if (step === 'business-pitch') {
      if (this.pitchSlide() > 0) {
        this.pitchSlide.update((s) => s - 1);
      } else {
        void this.router.navigate(['/login'], { replaceUrl: true });
      }
    } else if (step === 'business-register') {
      if (this.isDirectEntry()) {
        void this.router.navigate(['/login'], { replaceUrl: true });
      } else {
        this.pitchSlide.set(2);
        this.currentStep.set('business-pitch');
      }
    } else if (step === 'business-details') {
      this.currentStep.set('area');
    }
  }

  async cancelOnboarding(): Promise<void> {
    this.errorMessage.set(null);
    const target = this.isLoggedInUser() ? ['/no-business'] : ['/login'];
    await this.router.navigate(target, { replaceUrl: true });
  }

  // ─── Social Authentication ──────────────────────────────

  async onGoogleSignUp(): Promise<void> {
    await this.completeGoogleSignUp(() => this.authService.loginWithGoogle());
  }

  async onGoogleCredentialSuccess(credential: string): Promise<void> {
    await this.completeGoogleSignUp(() => this.authService.loginWithGoogleCredential(credential));
  }

  private async completeGoogleSignUp(authenticate: () => Promise<VamoUser>): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const user = await authenticate();
      await this.continueBusinessSetup(user);
    } catch (err) {
      this.handleGoogleError(err);
    } finally {
      this.loading.set(false);
    }
  }

  private async continueBusinessSetup(user: VamoUser): Promise<void> {
    if (user.provider_link?.id) {
      await this.router.navigateByUrl('/app/overview');
      return;
    }
    this.isLoggedInUser.set(true);
    this.firstName = user.first_name ?? this.firstName;
    this.lastName = user.last_name ?? this.lastName;
    this.email = user.email ?? this.email;
    // Preserve any previously chosen area; new accounts choose it before business details.
    this.currentStep.set(this.selectedArea() ? 'business-details' : 'area');
  }

  handleGoogleError(err: unknown): void {
    this.errorMessage.set(this.i18n.t(googleAuthErrorKey(err)));
  }

  onAppleSignUp(): void {
    this.errorMessage.set(null);
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        window.sessionStorage.setItem('vamo_auth_signup_intent', 'business');
        const area = this.selectedArea();
        if (area) {
          window.sessionStorage.setItem('ob_area', JSON.stringify(area));
        }
      } catch {}
    }
    try {
      this.authService.loginWithProvider('apple', '/app/listings/create');
    } catch (err: any) {
      this.errorMessage.set(this.i18n.t(appleAuthErrorKey(err)));
    }
  }

  // ─── Helpers ─────────────────────────────────────────────

  private markAllUserFieldsTouched(): void {
    this.touched.firstName = true;
    this.touched.lastName = true;
    this.touched.email = true;
    this.touched.password = true;
    this.touched.confirmPassword = true;
    this.touched.agreedToTerms = true;
  }

  private markAllBusinessFieldsTouched(): void {
    this.touched.businessName = true;
    this.touched.businessType = true;
    this.touched.businessDescription = true;
    this.touched.businessPhone = true;
    this.touched.businessWhatsapp = true;
    this.touched.businessAddress = true;
  }

  private isEmailTakenError(err: any): boolean {
    const errors = Array.isArray(err?.errors) ? err.errors : [];
    const code = err?.errors?.[0]?.extensions?.code ?? err?.code ?? '';
    const hasUniqueCode =
      code === 'RECORD_NOT_UNIQUE' ||
      errors.some((e: any) => e?.extensions?.code === 'RECORD_NOT_UNIQUE' || e?.code === 'RECORD_NOT_UNIQUE');
    const msg = [
      ...errors.map((e: any) => e?.message ?? ''),
      err?.message ?? '',
    ]
      .join(' ')
      .toLowerCase();
    return (
      hasUniqueCode ||
      msg.includes('unique') ||
      msg.includes('already exist') ||
      msg.includes('already registered') ||
      msg.includes('email already taken')
    );
  }

  private isRegistrationAuthFailure(err: any): boolean {
    const code = err?.errors?.[0]?.extensions?.code ?? err?.code ?? '';
    const status = err?.status ?? err?.response?.status;
    const msg = (err?.errors?.[0]?.message ?? err?.message ?? '').toLowerCase();
    return (
      code === 'INVALID_CREDENTIALS' ||
      code === 'INVALID_USER_CREDENTIALS' ||
      status === 401 ||
      msg.includes('invalid user credentials') ||
      msg.includes('invalid credentials')
    );
  }

  private isEmailVerificationRequiredError(err: any): boolean {
    const code = err?.errors?.[0]?.extensions?.code ?? err?.code ?? '';
    const msg = (err?.errors?.[0]?.message ?? err?.message ?? '').toLowerCase();
    return (
      code === 'UNVERIFIED_USER' ||
      code === 'EMAIL_NOT_VERIFIED' ||
      Boolean(err?.requiresEmailVerification) ||
      msg.includes('email not verified') ||
      msg.includes('verify your email') ||
      msg.includes('account is unverified') ||
      msg.includes('user is unverified')
    );
  }

  private classifyPostRegistrationError(err: any): any {
    if (this.isEmailVerificationRequiredError(err)) {
      return this.withErrorFlag(err, 'requiresEmailVerification');
    }
    if (this.isRegistrationAuthFailure(err)) {
      return this.withRegistrationAuthConflict(err);
    }
    return this.withErrorFlag(err, 'isPostRegistrationLoginFailure');
  }

  private withRegistrationAuthConflict(err: any): any {
    return this.withErrorFlag(err, 'isRegistrationAuthConflict');
  }

  private withErrorFlag(err: any, flag: string): any {
    if (!err || typeof err !== 'object') {
      return { message: String(err ?? ''), [flag]: true };
    }
    return Object.assign(Object.create(Object.getPrototypeOf(err)), err, {
      [flag]: true,
    });
  }

  get progressDots(): { active: boolean }[] {
    const map: Record<OnboardingStep, number> = {
      'business-pitch': 1,
      'business-register': 2,
      area: 3,
      'business-details': 4,
    };
    const current = map[this.currentStep()];
    return Array.from({ length: 4 }, (_, i) => ({ active: i < current }));
  }
}
