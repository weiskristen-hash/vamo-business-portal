import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LanguageSelectorComponent } from '../../../core/i18n/language-selector.component';
import { VamoBusinessCategoriesComponent } from './vamo-business-categories.component';
import { PricingMoreOptionsComponent } from './pricing-more-options.component';
import { VamoWebsiteMenuComponent } from './vamo-website-menu.component';
import {
  PublicSubscriptionPlanSummary,
  StripePlan,
  StripeService,
  getPublicSubscriptionPlans,
} from '../../../core/services/stripe.service';
import {
  FIRST_MONTH_FREE_OFFER_SLUG,
  FIRST_MONTH_FREE_PROMO_CODE,
  capturePromoOffer,
} from '../../../core/utils/promo-code.util';
import {
  BusinessSubscriptionPlanKey,
  captureBusinessAcquisition,
  emitBusinessConversionEvent,
  ensurePortalLandingAcquisitionContext,
  getSavedPlanSelection,
  setSavedPlanSelection,
} from '../../../core/utils/business-acquisition.util';

@Component({
  selector: 'app-mobile-business-landing',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    TranslatePipe,
    LanguageSelectorComponent,
    VamoBusinessCategoriesComponent,
    PricingMoreOptionsComponent,
    VamoWebsiteMenuComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mbl-shell" data-testid="mobile-business-landing">
      <!-- 1. HEADER (Aligned 1:1 with VAMO Unified Website Header) -->
      <header class="mbl-header">
        <a
          routerLink="/"
          queryParamsHandling="preserve"
          class="mbl-brand"
          aria-label="VAMO"
        >
          <img
            src="/assets/brand/logo.png"
            srcset="/assets/brand/logo-160.webp 160w, /assets/brand/logo-320.webp 320w"
            sizes="72px"
            alt="VAMO"
            class="mbl-logo"
            width="72"
            height="72"
            fetchpriority="high"
            decoding="async"
          />
        </a>

        <div class="mbl-header-actions">
          <a
            routerLink="/login"
            queryParamsHandling="preserve"
            class="mbl-login-btn"
            data-testid="mobile-header-login-btn"
            (click)="onLoginClick('header_login')"
          >
            {{ 'PORTAL.MOBILE_LANDING.HEADER_LOGIN' | translate }}
          </a>
          <app-language-selector theme="vamo-web"></app-language-selector>
          <app-vamo-website-menu activeItem="business"></app-vamo-website-menu>
        </div>
      </header>

      <!-- 2. HERO -->
      <section class="mbl-hero" aria-labelledby="mbl-hero-heading">
        <div class="mbl-container">
          <span class="mbl-eyebrow">{{ 'PORTAL.MOBILE_LANDING.HERO_EYEBROW' | translate }}</span>
          <h1 id="mbl-hero-heading" class="mbl-hero-title">
            {{ 'PORTAL.MOBILE_LANDING.HERO_HEADLINE' | translate }}
          </h1>
          <p class="mbl-hero-desc">
            {{ 'PORTAL.MOBILE_LANDING.HERO_DESC' | translate }}
          </p>

          <div #heroCtaAnchor class="mbl-hero-actions">
            <button
              type="button"
              class="mbl-primary-cta"
              data-testid="mobile-hero-start-free-cta"
              (click)="startRegistration('hero_first_month_free', null)"
            >
              {{ 'PORTAL.MOBILE_LANDING.HERO_PRIMARY_CTA' | translate }}
            </button>
            <p class="mbl-offer-micro">
              {{ 'PORTAL.MOBILE_LANDING.HERO_OFFER_NOTE' | translate }}
            </p>
            <div class="mbl-partner-row">
              <span>{{ 'PORTAL.MOBILE_LANDING.HERO_SECONDARY_PREFIX' | translate }}</span>
              <a
                routerLink="/login"
                queryParamsHandling="preserve"
                class="mbl-partner-link"
                data-testid="mobile-hero-login-link"
                (click)="onLoginClick('hero_partner_login')"
              >
                {{ 'PORTAL.MOBILE_LANDING.HERO_SECONDARY_LOGIN' | translate }}
              </a>
            </div>
          </div>

          <!-- Real VAMO App Screenshots -->
          <div class="mbl-screens-grid" aria-label="VAMO mobile app preview">
            <figure class="mbl-phone-card">
              <div class="mbl-phone-frame">
                <img
                  src="/assets/app-screens/app-home-discovery-390.webp"
                  srcset="/assets/app-screens/app-home-discovery-390.webp 390w, /assets/app-screens/app-home-discovery-780.webp 780w"
                  sizes="(max-width: 600px) 45vw, 240px"
                  [attr.alt]="'PORTAL.MOBILE_LANDING.SCREEN_1_ALT' | translate"
                  width="390"
                  height="844"
                  fetchpriority="high"
                  decoding="async"
                />
              </div>
              <figcaption class="mbl-phone-caption">
                {{ 'PORTAL.MOBILE_LANDING.SCREEN_1_CAPTION' | translate }}
              </figcaption>
            </figure>

            <figure class="mbl-phone-card">
              <div class="mbl-phone-frame">
                <img
                  src="/assets/app-screens/app-business-profile-390.webp"
                  srcset="/assets/app-screens/app-business-profile-390.webp 390w, /assets/app-screens/app-business-profile-780.webp 780w"
                  sizes="(max-width: 600px) 45vw, 240px"
                  [attr.alt]="'PORTAL.MOBILE_LANDING.SCREEN_2_ALT' | translate"
                  width="390"
                  height="844"
                  decoding="async"
                />
              </div>
              <figcaption class="mbl-phone-caption">
                {{ 'PORTAL.MOBILE_LANDING.SCREEN_2_CAPTION' | translate }}
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      <!-- 2B. OFFICIAL VAMO BUSINESS CATEGORIES (Immediately after Hero, before Why VAMO) -->
      <app-vamo-business-categories surface="light"></app-vamo-business-categories>

      <!-- 3. WHY VAMO? -->
      <section class="mbl-section mbl-section--light" id="why-vamo" aria-labelledby="mbl-why-heading">
        <div class="mbl-container">
          <h2 id="mbl-why-heading" class="mbl-section-title">
            {{ 'PORTAL.MOBILE_LANDING.WHY_TITLE' | translate }}
          </h2>
          <p class="mbl-section-sub">
            {{ 'PORTAL.MOBILE_LANDING.WHY_SUB' | translate }}
          </p>

          <ul class="mbl-why-list">
            <li class="mbl-why-item">
              <span class="mbl-why-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="10" r="3"></circle>
                  <path d="M12 2a8 8 0 0 0-8 8c0 5.4 8 12 8 12s8-6.6 8-12a8 8 0 0 0-8-8Z"></path>
                </svg>
              </span>
              <div class="mbl-why-text">
                <strong>{{ 'PORTAL.MOBILE_LANDING.WHY_1_TITLE' | translate }}</strong>
                <span>{{ 'PORTAL.MOBILE_LANDING.WHY_1_DESC' | translate }}</span>
              </div>
            </li>

            <li class="mbl-why-item">
              <span class="mbl-why-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                  <line x1="16" y1="2" x2="16" y2="6"></line>
                  <line x1="8" y1="2" x2="8" y2="6"></line>
                  <line x1="3" y1="10" x2="21" y2="10"></line>
                </svg>
              </span>
              <div class="mbl-why-text">
                <strong>{{ 'PORTAL.MOBILE_LANDING.WHY_2_TITLE' | translate }}</strong>
                <span>{{ 'PORTAL.MOBILE_LANDING.WHY_2_DESC' | translate }}</span>
              </div>
            </li>

            <li class="mbl-why-item">
              <span class="mbl-why-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                </svg>
              </span>
              <div class="mbl-why-text">
                <strong>{{ 'PORTAL.MOBILE_LANDING.WHY_3_TITLE' | translate }}</strong>
                <span>{{ 'PORTAL.MOBILE_LANDING.WHY_3_DESC' | translate }}</span>
              </div>
            </li>

            <li class="mbl-why-item">
              <span class="mbl-why-icon mbl-why-icon--teal" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
              </span>
              <div class="mbl-why-text">
                <strong>{{ 'PORTAL.MOBILE_LANDING.WHY_4_TITLE' | translate }}</strong>
                <span>{{ 'PORTAL.MOBILE_LANDING.WHY_4_DESC' | translate }}</span>
              </div>
            </li>

            <li class="mbl-why-item">
              <span class="mbl-why-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <line x1="18" y1="20" x2="18" y2="10"></line>
                  <line x1="12" y1="20" x2="12" y2="4"></line>
                  <line x1="6" y1="20" x2="6" y2="14"></line>
                </svg>
              </span>
              <div class="mbl-why-text">
                <strong>{{ 'PORTAL.MOBILE_LANDING.WHY_5_TITLE' | translate }}</strong>
                <span>{{ 'PORTAL.MOBILE_LANDING.WHY_5_DESC' | translate }}</span>
              </div>
            </li>
          </ul>
        </div>
      </section>

      <!-- 4. HOW IT WORKS (3 STEPS) -->
      <section class="mbl-section mbl-section--subtle" id="how-it-works" aria-labelledby="mbl-how-heading">
        <div class="mbl-container">
          <h2 id="mbl-how-heading" class="mbl-section-title">
            {{ 'PORTAL.MOBILE_LANDING.HOW_TITLE' | translate }}
          </h2>

          <ol class="mbl-steps-list">
            <li class="mbl-step-card" *ngFor="let step of [1, 2, 3]">
              <span class="mbl-step-num" aria-hidden="true">{{ step }}</span>
              <div class="mbl-step-body">
                <h3>{{ ('PORTAL.MOBILE_LANDING.HOW_STEP_' + step + '_TITLE') | translate }}</h3>
                <p>{{ ('PORTAL.MOBILE_LANDING.HOW_STEP_' + step + '_DESC') | translate }}</p>
              </div>
            </li>
          </ol>
        </div>
      </section>

      <!-- 5. PRICING (AUTHORITATIVE SUBSCRIPTION CONFIGURATION) -->
      <section #pricingSection class="mbl-section mbl-section--light" id="pricing" aria-labelledby="mbl-pricing-heading">
        <div class="mbl-container">
          <h2 id="mbl-pricing-heading" class="mbl-section-title">
            {{ 'PORTAL.MOBILE_LANDING.PRICING_TITLE' | translate }}
          </h2>
          <p class="mbl-section-sub">
            {{ 'PORTAL.MOBILE_LANDING.PRICING_SUB' | translate }}
          </p>

          <!-- First Month Free Offer Banner -->
          <div class="mbl-promo-banner" data-testid="mobile-pricing-promo-banner">
            <div class="mbl-promo-top">
              <span class="mbl-promo-pill">{{ 'PORTAL.MOBILE_LANDING.PRICING_PROMO_BADGE' | translate }}</span>
              <code class="mbl-promo-code">{{ promoCode }}</code>
            </div>
            <p class="mbl-promo-copy">
              {{ 'PORTAL.MOBILE_LANDING.PRICING_PROMO_TEXT' | translate }}
            </p>
          </div>

          <!-- Shared Benefits (communicated once, avoiding repetitive card copy) -->
          <div class="mbl-shared-benefits">
            <strong>{{ 'PORTAL.MOBILE_LANDING.PRICING_SHARED_LABEL' | translate }}</strong>
            <p>{{ 'PORTAL.MOBILE_LANDING.PRICING_SHARED_ITEMS' | translate }}</p>
          </div>

          <!-- Plan Cards (Authoritative Tiers) -->
          <div class="mbl-plans-stack" role="radiogroup" [attr.aria-label]="'PORTAL.MOBILE_LANDING.PRICING_TITLE' | translate">
            <button
              *ngFor="let plan of plans()"
              type="button"
              role="radio"
              class="mbl-plan-card"
              [class.mbl-plan-card--selected]="selectedTier() === plan.tier"
              [class.mbl-plan-card--popular]="plan.isMostPopular"
              [attr.aria-checked]="selectedTier() === plan.tier"
              [attr.data-testid]="'mobile-plan-card-' + plan.tier"
              (click)="selectPlanTier(plan.tier)"
            >
              <div class="mbl-plan-top">
                <div class="mbl-plan-name-group">
                  <span class="mbl-radio-dot" aria-hidden="true"></span>
                  <span class="mbl-plan-name">{{ planDisplayName(plan.tier) }}</span>
                  <span *ngIf="plan.isMostPopular" class="mbl-popular-tag">
                    {{ 'PORTAL.MOBILE_LANDING.PLAN_POPULAR' | translate }}
                  </span>
                </div>
                <div class="mbl-plan-price">
                  <span class="mbl-price-amount">&#36;{{ plan.amountMajor }}</span>
                  <span class="mbl-price-unit">{{ 'PORTAL.MOBILE_LANDING.PLAN_PER_MONTH' | translate }}</span>
                </div>
              </div>

              <div class="mbl-plan-quota">
                {{
                  (plan.maxPosts === 1
                    ? 'PORTAL.MOBILE_LANDING.PLAN_SINGLE_LISTING'
                    : 'PORTAL.MOBILE_LANDING.PLAN_MULTI_LISTINGS'
                  ) | translate: { count: plan.maxPosts }
                }}
                <span *ngIf="plan.tierAdvantageKey" class="mbl-plan-diff">
                  • {{ plan.tierAdvantageKey | translate }}
                </span>
              </div>

              <p class="mbl-plan-ideal">{{ plan.idealForKey | translate }}</p>
            </button>
          </div>

          <div #pricingCtaAnchor class="mbl-pricing-cta-wrap">
            <button
              type="button"
              class="mbl-primary-cta"
              data-testid="mobile-pricing-start-cta"
              (click)="startRegistration('pricing_start_free', selectedTier())"
            >
              {{ 'PORTAL.MOBILE_LANDING.PRICING_CTA' | translate: { plan: planDisplayName(selectedTier()) } }}
            </button>
            <p class="mbl-renewal-note">
              {{ 'PORTAL.MOBILE_LANDING.PRICING_RENEWAL_NOTE' | translate: { price: selectedPlanAmount() } }}
            </p>
          </div>

          <!-- Compact Expandable Additional Options (One-Time Event & Promotional Boosts, Collapsed by Default) -->
          <div #moreOptionsAnchor>
            <app-pricing-more-options
              surface="light"
              (expandedChange)="onMoreOptionsExpandedChange($event)"
            ></app-pricing-more-options>
          </div>
        </div>
      </section>

      <!-- 6. FREQUENTLY ASKED QUESTIONS -->
      <section class="mbl-section mbl-section--subtle" id="faq" aria-labelledby="mbl-faq-heading">
        <div class="mbl-container">
          <h2 id="mbl-faq-heading" class="mbl-section-title">
            {{ 'PORTAL.MOBILE_LANDING.FAQ_TITLE' | translate }}
          </h2>

          <div class="mbl-faq-list">
            <details
              *ngFor="let idx of faqIndices"
              class="mbl-faq-item"
              [attr.open]="idx === 1 || idx === 4 ? '' : null"
              [attr.data-testid]="'mobile-faq-item-' + idx"
            >
              <summary class="mbl-faq-q">
                <span>{{ ('PORTAL.MOBILE_LANDING.FAQ_' + idx + '_Q') | translate }}</span>
                <span class="mbl-faq-chevron" aria-hidden="true"></span>
              </summary>
              <div class="mbl-faq-a">
                <p>{{ ('PORTAL.MOBILE_LANDING.FAQ_' + idx + '_A') | translate }}</p>
              </div>
            </details>
          </div>
        </div>
      </section>

      <!-- 7. FINAL CTA -->
      <section #finalCtaAnchor class="mbl-final" id="mbl-final-cta" aria-labelledby="mbl-final-heading">
        <div class="mbl-container">
          <h2 id="mbl-final-heading" class="mbl-final-title">
            {{ 'PORTAL.MOBILE_LANDING.FINAL_TITLE' | translate }}
          </h2>
          <p class="mbl-final-sub">
            {{ 'PORTAL.MOBILE_LANDING.FINAL_SUB' | translate }}
          </p>
          <button
            type="button"
            class="mbl-primary-cta"
            data-testid="mobile-final-create-account-cta"
            (click)="startRegistration('final_create_account', null)"
          >
            {{ 'PORTAL.MOBILE_LANDING.FINAL_CTA' | translate }}
          </button>
        </div>
      </section>

      <!-- UNIFIED VAMO WEBSITE FOOTER (Matches vamo-app.com/home2/ & vamo-app.com/business/) -->
      <footer class="mbl-footer" data-testid="mobile-unified-footer">
        <div class="mbl-container mbl-footer-inner">
          <div class="mbl-footer-top">
            <a href="https://vamo-app.com" target="_blank" rel="noopener noreferrer" class="mbl-footer-brand" aria-label="VAMO">
              <img
                src="/assets/brand/logo.png"
                srcset="/assets/brand/logo-160.webp 160w, /assets/brand/logo-320.webp 320w"
                sizes="56px"
                width="56"
                height="56"
                alt="VAMO"
                class="mbl-footer-logo"
                loading="lazy"
                decoding="async"
              />
              <span class="mbl-footer-tagline">{{ 'PORTAL.MOBILE_LANDING.FOOTER_TAGLINE' | translate }}</span>
            </a>

            <nav class="mbl-footer-primary-nav" aria-label="VAMO navigation">
              <a href="https://vamo-app.com" target="_blank" rel="noopener noreferrer">
                {{ 'PORTAL.MOBILE_LANDING.FOOTER_CONSUMER_LINK' | translate }}
              </a>
              <a href="https://vamo-app.com/business/" target="_blank" rel="noopener noreferrer">
                {{ 'PORTAL.MOBILE_LANDING.FOOTER_BUSINESS_LINK' | translate }}
              </a>
              <a href="https://vamo-app.com/support" target="_blank" rel="noopener noreferrer">
                {{ 'PORTAL.MOBILE_LANDING.FOOTER_SUPPORT' | translate }}
              </a>
            </nav>
          </div>

          <div class="mbl-footer-bottom">
            <nav class="mbl-footer-social" aria-label="VAMO social media">
              <span class="mbl-footer-social-label">{{ 'PORTAL.MOBILE_LANDING.FOOTER_FOLLOW' | translate }}</span>
              <a
                class="mbl-footer-social-link"
                href="https://www.instagram.com/vamo.dr/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="VAMO on Instagram"
                title="Instagram"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="2" y="2" width="20" height="20" rx="6"></rect>
                  <circle cx="12" cy="12" r="4.2"></circle>
                  <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"></circle>
                </svg>
              </a>
              <a
                class="mbl-footer-social-link"
                href="https://www.facebook.com/profile.php?id=61583162084174"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="VAMO on Facebook"
                title="Facebook"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.51 1.49-3.9 3.78-3.9 1.1 0 2.25.2 2.25.2v2.47H15.2c-1.25 0-1.64.78-1.64 1.58V12h2.79l-.45 2.89h-2.34v6.99A10 10 0 0 0 22 12Z"></path>
                </svg>
              </a>
            </nav>

            <div class="mbl-footer-legal">
              <a href="https://vamo-app.com/terms" target="_blank" rel="noopener noreferrer">
                {{ 'PORTAL.MOBILE_LANDING.FOOTER_TERMS' | translate }}
              </a>
              <a href="https://vamo-app.com/privacy" target="_blank" rel="noopener noreferrer">
                {{ 'PORTAL.MOBILE_LANDING.FOOTER_PRIVACY' | translate }}
              </a>
            </div>

            <p class="mbl-copyright">© {{ currentYear }} VAMO • Islavibe, LLC.</p>
          </div>
        </div>
      </footer>

      <!-- SCROLL-AWARE COMPACT STICKY REGISTRATION BAR (hidden whenever Hero, Pricing CTA, or Final CTA is visible) -->
      <div
        class="mbl-sticky-bar"
        *ngIf="showStickyBar()"
        data-testid="mobile-sticky-cta-bar"
      >
        <span class="mbl-sticky-copy">{{ 'PORTAL.MOBILE_LANDING.STICKY_LABEL' | translate }}</span>
        <button
          type="button"
          class="mbl-sticky-btn"
          data-testid="mobile-sticky-start-btn"
          (click)="startRegistration('sticky_first_month_free', null)"
        >
          {{ 'PORTAL.MOBILE_LANDING.STICKY_CTA' | translate }}
        </button>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .mbl-shell {
      width: 100%;
      background: var(--vamo-web-surface);
      color: var(--vamo-web-ink);
      font-family: var(--vamo-web-font-sans);
      font-size: 16px;
      line-height: 1.55;
      overflow-x: clip;
    }

    .mbl-container {
      width: 100%;
      max-width: 560px;
      margin: 0 auto;
      padding: 0 18px;
      box-sizing: border-box;
    }

    /* ── 1. Header (1:1 with VAMO Unified Website Header) ──────── */
    .mbl-header {
      position: sticky;
      top: 0;
      z-index: 40;
      min-height: 66px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 14px;
      background: var(--vamo-web-header-bg);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      box-sizing: border-box;
    }

    .mbl-brand {
      display: inline-flex;
      align-items: center;
      text-decoration: none;
      flex-shrink: 0;
    }

    .mbl-logo {
      display: block;
      width: 72px;
      height: 72px;
      margin: -11px -8px;
      object-fit: contain;
      filter: drop-shadow(0 3px 10px rgba(0, 0, 0, 0.42));
      flex-shrink: 0;
    }

    .mbl-header-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .mbl-login-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 32px;
      padding: 0 12px;
      border-radius: var(--vamo-web-radius-pill);
      border: 1px solid var(--vamo-web-border);
      background: rgba(255, 255, 255, 0.94);
      color: var(--vamo-web-ink);
      font-family: var(--vamo-web-font-sans);
      font-size: 12px;
      font-weight: 700;
      text-decoration: none;
      white-space: nowrap;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.05);
      transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
    }

    .mbl-login-btn:hover,
    .mbl-login-btn:focus-visible {
      border-color: var(--vamo-web-pink-border);
      background: var(--vamo-web-surface);
      color: var(--vamo-web-pink);
    }

    /* ── 2. Hero (Matches vamo-app.com/business/ Hero Visuals) ─── */
    .mbl-hero {
      background: var(--vamo-web-hero-bg);
      color: #ffffff;
      padding: 20px 0 30px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }

    .mbl-eyebrow {
      display: inline-block;
      padding: 5px 13px;
      border-radius: var(--vamo-web-radius-pill);
      background: var(--vamo-web-pink-eyebrow-bg);
      border: 1px solid var(--vamo-web-pink-eyebrow-border);
      color: var(--vamo-web-pink-eyebrow-text);
      font-family: var(--vamo-web-font-sans);
      font-size: 11.5px;
      font-weight: 800;
      letter-spacing: 0.09em;
      line-height: 1.4;
      margin-bottom: 14px;
      text-transform: uppercase;
    }

    .mbl-hero-title {
      font-family: var(--vamo-web-font-display);
      font-size: clamp(28px, 7.6vw, 35px);
      font-weight: var(--vamo-web-weight-display);
      line-height: 1.08;
      letter-spacing: var(--vamo-web-tracking-h1);
      color: #ffffff;
      margin: 0 0 12px;
    }

    .mbl-hero-desc {
      font-family: var(--vamo-web-font-sans);
      font-size: 15.5px;
      line-height: 1.52;
      color: rgba(248, 250, 252, 0.9);
      margin: 0 0 18px;
    }

    .mbl-hero-actions {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      margin-bottom: 22px;
    }

    .mbl-primary-cta {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      min-height: 50px;
      padding: 13px 24px;
      border: none;
      border-radius: var(--vamo-web-radius-pill);
      background: var(--vamo-web-pink);
      color: #ffffff;
      font-family: var(--vamo-web-font-sans);
      font-size: 15.5px;
      font-weight: var(--vamo-web-weight-cta);
      letter-spacing: normal;
      line-height: 1.2;
      cursor: pointer;
      text-align: center;
      box-shadow: var(--vamo-web-shadow-cta);
      transition: background-color 0.16s ease, transform 0.16s ease;
    }

    .mbl-primary-cta:hover,
    .mbl-primary-cta:focus-visible {
      background: var(--vamo-web-pink-hover);
      transform: translateY(-1px);
    }

    .mbl-offer-micro {
      font-size: 12.5px;
      color: rgba(248, 250, 252, 0.76);
      text-align: center;
      margin: 9px 0 10px;
      line-height: 1.38;
    }

    .mbl-partner-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      font-size: 13.5px;
      color: rgba(248, 250, 252, 0.84);
    }

    .mbl-partner-link {
      color: #ff80b0;
      font-weight: 700;
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    /* Real App Screenshots Pair (Aligned with .biz-phone-mockup) */
    .mbl-screens-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      align-items: start;
    }

    .mbl-phone-card {
      margin: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 7px;
    }

    .mbl-phone-frame {
      width: 100%;
      aspect-ratio: 9 / 15.4;
      padding: 5px;
      border-radius: var(--vamo-web-radius-phone);
      background: var(--vamo-web-phone-bezel);
      border: 1.5px solid rgba(255, 255, 255, 0.24);
      box-shadow: var(--vamo-web-shadow-phone);
      box-sizing: border-box;
    }

    .mbl-phone-frame img {
      width: 100%;
      height: 100%;
      border-radius: var(--vamo-web-radius-phone-screen);
      object-fit: cover;
      object-position: top center;
      display: block;
    }

    .mbl-phone-caption {
      font-size: 12px;
      font-weight: 600;
      color: rgba(248, 250, 252, 0.82);
      letter-spacing: 0.01em;
    }

    /* ── Shared Section Styles ──────────────────────────────────── */
    .mbl-section {
      padding: 32px 0;
    }

    .mbl-section--light {
      background: var(--vamo-web-surface);
      border-bottom: 1px solid var(--vamo-web-border);
    }

    .mbl-section--subtle {
      background: var(--vamo-web-sand);
      border-bottom: 1px solid var(--vamo-web-border);
    }

    .mbl-section-title {
      font-family: var(--vamo-web-font-display);
      font-size: 25px;
      font-weight: var(--vamo-web-weight-heading);
      letter-spacing: var(--vamo-web-tracking-h2);
      line-height: 1.15;
      color: var(--vamo-web-ink);
      margin: 0 0 6px;
    }

    .mbl-section-sub {
      font-size: 14.5px;
      line-height: 1.5;
      color: var(--vamo-web-muted);
      margin: 0 0 18px;
    }

    /* ── 3. Why VAMO? ───────────────────────────────────────────── */
    .mbl-why-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 11px;
    }

    .mbl-why-item {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 14px;
      border-radius: var(--vamo-web-radius-card);
      background: var(--vamo-web-surface);
      border: 1px solid var(--vamo-web-border);
      box-shadow: var(--vamo-web-shadow-sm);
    }

    .mbl-why-icon {
      width: 36px;
      height: 36px;
      border-radius: var(--vamo-web-radius-sm);
      background: var(--vamo-web-pink-soft);
      color: var(--vamo-web-pink);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 1px;
    }

    .mbl-why-icon--teal {
      background: var(--vamo-web-teal-soft);
      color: var(--vamo-web-teal);
    }

    .mbl-why-text {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }

    .mbl-why-text strong {
      font-size: 15px;
      font-weight: 700;
      letter-spacing: var(--vamo-web-tracking-h3);
      color: var(--vamo-web-ink);
      line-height: 1.3;
    }

    .mbl-why-text span {
      font-size: 13.5px;
      color: var(--vamo-web-muted);
      line-height: 1.45;
    }

    /* ── 4. How It Works ────────────────────────────────────────── */
    .mbl-steps-list {
      list-style: none;
      margin: 16px 0 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 11px;
    }

    .mbl-step-card {
      display: flex;
      align-items: flex-start;
      gap: 13px;
      padding: 15px;
      background: var(--vamo-web-surface);
      border: 1px solid var(--vamo-web-border);
      border-radius: var(--vamo-web-radius-card);
      box-shadow: var(--vamo-web-shadow-sm);
    }

    .mbl-step-num {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: var(--vamo-web-pink);
      color: #ffffff;
      font-size: 14px;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 1px;
      box-shadow: 0 4px 10px rgba(254, 57, 127, 0.25);
    }

    .mbl-step-body h3 {
      font-family: var(--vamo-web-font-sans);
      font-size: 15.5px;
      font-weight: 700;
      letter-spacing: var(--vamo-web-tracking-h3);
      color: var(--vamo-web-ink);
      margin: 0 0 3px;
      line-height: 1.3;
    }

    .mbl-step-body p {
      font-size: 13.5px;
      color: var(--vamo-web-muted);
      margin: 0;
      line-height: 1.45;
    }

    /* ── 5. Pricing ─────────────────────────────────────────────── */
    .mbl-promo-banner {
      padding: 14px 15px;
      border-radius: var(--vamo-web-radius-card);
      background: var(--vamo-web-hero-bg);
      color: #ffffff;
      margin-bottom: 12px;
      box-shadow: var(--vamo-web-shadow-sm);
    }

    .mbl-promo-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 6px;
    }

    .mbl-promo-pill {
      display: inline-block;
      padding: 3px 10px;
      border-radius: var(--vamo-web-radius-pill);
      background: var(--vamo-web-pink-eyebrow-bg);
      border: 1px solid var(--vamo-web-pink-eyebrow-border);
      color: var(--vamo-web-pink-eyebrow-text);
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.06em;
    }

    .mbl-promo-code {
      padding: 2px 9px;
      border-radius: 7px;
      border: 1px dashed #ff80b0;
      background: rgba(255, 255, 255, 0.07);
      color: #ffffff;
      font-size: 13px;
      font-weight: 700;
    }

    .mbl-promo-copy {
      font-size: 13px;
      line-height: 1.45;
      color: rgba(248, 250, 252, 0.88);
      margin: 0;
    }

    .mbl-shared-benefits {
      padding: 11px 14px;
      border-radius: var(--vamo-web-radius-md);
      background: var(--vamo-web-sand);
      border: 1px solid var(--vamo-web-border);
      margin-bottom: 14px;
    }

    .mbl-shared-benefits strong {
      display: block;
      font-size: 12.5px;
      font-weight: 700;
      color: var(--vamo-web-ink);
      margin-bottom: 3px;
    }

    .mbl-shared-benefits p {
      font-size: 12.5px;
      line-height: 1.48;
      color: var(--vamo-web-muted);
      margin: 0;
    }

    .mbl-plans-stack {
      display: flex;
      flex-direction: column;
      gap: 11px;
    }

    .mbl-plan-card {
      width: 100%;
      text-align: left;
      padding: 15px 16px;
      border-radius: var(--vamo-web-radius-card);
      border: 1px solid var(--vamo-web-border-strong);
      background: var(--vamo-web-surface);
      box-shadow: var(--vamo-web-shadow-sm);
      cursor: pointer;
      font-family: var(--vamo-web-font-sans);
      transition: border-color 0.16s ease, background 0.16s ease, box-shadow 0.16s ease;
    }

    .mbl-plan-card--selected {
      border: 2px solid var(--vamo-web-pink);
      border-radius: var(--vamo-web-radius-card-lg);
      padding: 14px 15px;
      background: linear-gradient(180deg, #fff9fc 0%, #ffffff 42%);
      box-shadow: var(--vamo-web-shadow-selected);
    }

    .mbl-plan-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 6px;
    }

    .mbl-plan-name-group {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .mbl-radio-dot {
      width: 17px;
      height: 17px;
      border-radius: 50%;
      border: 2px solid var(--vamo-web-dim);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      box-sizing: border-box;
    }

    .mbl-plan-card--selected .mbl-radio-dot {
      border-color: var(--vamo-web-pink);
      background: radial-gradient(circle, var(--vamo-web-pink) 48%, transparent 52%);
    }

    .mbl-plan-name {
      font-size: 16.5px;
      font-weight: 800;
      letter-spacing: var(--vamo-web-tracking-h3);
      color: var(--vamo-web-ink);
    }

    .mbl-popular-tag {
      padding: 2px 9px;
      border-radius: var(--vamo-web-radius-pill);
      background: var(--vamo-web-pink);
      color: #ffffff;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.05em;
    }

    .mbl-plan-price {
      display: flex;
      align-items: baseline;
      gap: 2px;
      flex-shrink: 0;
    }

    .mbl-price-amount {
      font-size: 21px;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: var(--vamo-web-ink);
    }

    .mbl-price-unit {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--vamo-web-subtle);
    }

    .mbl-plan-quota {
      font-size: 13.5px;
      font-weight: 700;
      color: #be185d;
      margin-bottom: 4px;
      line-height: 1.38;
    }

    .mbl-plan-diff {
      color: var(--vamo-web-teal);
      font-weight: 600;
    }

    .mbl-plan-ideal {
      font-size: 13px;
      line-height: 1.45;
      color: var(--vamo-web-muted);
      margin: 0;
    }

    .mbl-pricing-cta-wrap {
      margin-top: 16px;
    }

    .mbl-renewal-note {
      font-size: 12px;
      color: var(--vamo-web-subtle);
      text-align: center;
      margin: 9px 0 0;
      line-height: 1.4;
    }

    /* ── 6. FAQ (Aligned with vamo-app.com/business/ 14px FAQ Cards) */
    #faq.mbl-section {
      padding: 40px 0 46px;
    }

    .mbl-faq-list {
      display: flex;
      flex-direction: column;
      gap: 11px;
      margin-top: 16px;
    }

    .mbl-faq-item {
      background: var(--vamo-web-surface);
      border: 1px solid var(--vamo-web-border);
      border-radius: var(--vamo-web-radius-md);
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.03);
      overflow: hidden;
    }

    .mbl-faq-q {
      list-style: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 15px 16px;
      font-size: 14.5px;
      font-weight: 700;
      color: var(--vamo-web-ink);
      cursor: pointer;
      user-select: none;
    }

    .mbl-faq-q::-webkit-details-marker {
      display: none;
    }

    .mbl-faq-chevron {
      width: 8px;
      height: 8px;
      border-right: 2px solid var(--vamo-web-subtle);
      border-bottom: 2px solid var(--vamo-web-subtle);
      transform: rotate(45deg);
      transition: transform 0.15s ease;
      flex-shrink: 0;
      margin-right: 4px;
    }

    .mbl-faq-item[open] .mbl-faq-chevron {
      transform: rotate(-135deg);
      border-color: var(--vamo-web-pink);
    }

    .mbl-faq-a {
      padding: 0 16px 15px;
      border-top: 1px solid var(--vamo-web-tile);
    }

    .mbl-faq-a p {
      font-size: 13.5px;
      line-height: 1.52;
      color: var(--vamo-web-muted);
      margin: 11px 0 0;
    }

    /* ── 7. Final CTA Band ──────────────────────────────────────── */
    .mbl-final {
      background: var(--vamo-web-final-bg);
      color: #ffffff;
      padding: 40px 0 38px;
    }

    .mbl-final-title {
      font-family: var(--vamo-web-font-display);
      font-size: 25px;
      font-weight: var(--vamo-web-weight-heading);
      line-height: 1.15;
      letter-spacing: var(--vamo-web-tracking-h2);
      color: #ffffff;
      margin: 0 0 8px;
      text-align: center;
    }

    .mbl-final-sub {
      font-size: 14px;
      color: rgba(248, 250, 252, 0.82);
      text-align: center;
      margin: 0 0 18px;
      line-height: 1.48;
    }

    /* ── 8. Unified VAMO Website Light Footer (unified-shell.css) ─ */
    .mbl-footer {
      background: var(--vamo-web-surface);
      border-top: 1px solid var(--vamo-web-border);
      padding: 22px 0 calc(24px + env(safe-area-inset-bottom, 0px));
      color: var(--vamo-web-subtle);
    }

    .mbl-footer-inner {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .mbl-footer-top {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 12px;
    }

    .mbl-footer-brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      color: var(--vamo-web-ink);
    }

    .mbl-footer-logo {
      width: 56px;
      height: 56px;
      margin: -8px -6px;
      object-fit: contain;
      display: block;
      flex-shrink: 0;
    }

    .mbl-footer-tagline {
      font-size: 13.5px;
      font-weight: 650;
      color: var(--vamo-web-ink-soft);
    }

    .mbl-footer-primary-nav {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 16px;
    }

    .mbl-footer-primary-nav a {
      font-size: 13.5px;
      font-weight: 650;
      color: var(--vamo-web-ink-soft);
      text-decoration: none;
      transition: color 0.15s ease;
    }

    .mbl-footer-primary-nav a:hover,
    .mbl-footer-primary-nav a:focus-visible {
      color: var(--vamo-web-pink);
    }

    .mbl-footer-bottom {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 10px;
      padding-top: 12px;
      border-top: 1px solid var(--vamo-web-tile);
    }

    .mbl-footer-social {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .mbl-footer-social-label {
      font-size: 13px;
      font-weight: 700;
      color: var(--vamo-web-subtle);
      margin-right: 2px;
    }

    .mbl-footer-social-link {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: var(--vamo-web-sand);
      border: 1px solid var(--vamo-web-border);
      color: var(--vamo-web-ink);
      text-decoration: none;
      transition: border-color 0.15s ease, color 0.15s ease;
    }

    .mbl-footer-social-link svg {
      width: 17px;
      height: 17px;
    }

    .mbl-footer-social-link:hover,
    .mbl-footer-social-link:focus-visible {
      border-color: var(--vamo-web-pink);
      color: var(--vamo-web-pink);
    }

    .mbl-footer-legal {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 14px;
    }

    .mbl-footer-legal a {
      font-size: 12.8px;
      font-weight: 550;
      color: var(--vamo-web-subtle);
      text-decoration: none;
    }

    .mbl-footer-legal a:hover,
    .mbl-footer-legal a:focus-visible {
      color: var(--vamo-web-pink);
      text-decoration: underline;
    }

    .mbl-copyright {
      font-size: 12.5px;
      color: var(--vamo-web-dim);
      margin: 0;
    }

    /* ── Scroll-Aware Sticky Bar (Pill Standard) ────────────────── */
    .mbl-sticky-bar {
      position: fixed;
      left: 12px;
      right: 12px;
      bottom: 12px;
      z-index: 45;
      max-width: 536px;
      margin: 0 auto;
      padding: 8px 10px 8px 16px;
      border-radius: var(--vamo-web-radius-pill);
      background: rgba(11, 16, 30, 0.96);
      border: 1px solid rgba(255, 255, 255, 0.16);
      box-shadow: 0 12px 28px rgba(15, 23, 42, 0.34);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .mbl-sticky-copy {
      font-size: 12.5px;
      font-weight: 600;
      color: #f8fafc;
      line-height: 1.25;
    }

    .mbl-sticky-btn {
      height: 36px;
      padding: 0 16px;
      border: none;
      border-radius: var(--vamo-web-radius-pill);
      background: var(--vamo-web-pink);
      color: #ffffff;
      font-family: var(--vamo-web-font-sans);
      font-size: 13px;
      font-weight: var(--vamo-web-weight-cta);
      white-space: nowrap;
      cursor: pointer;
      flex-shrink: 0;
      box-shadow: 0 4px 12px rgba(254, 57, 127, 0.3);
    }

    @media (max-width: 374px) {
      .mbl-header {
        padding: 8px 10px;
      }
      .mbl-login-btn {
        padding: 0 10px;
      }
    }
  `],
})
export class MobileBusinessLandingComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly stripeService = inject(StripeService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly i18n = inject(I18nService);

  @ViewChild('heroCtaAnchor') heroCtaAnchor?: ElementRef<HTMLElement>;
  @ViewChild('pricingCtaAnchor') pricingCtaAnchor?: ElementRef<HTMLElement>;
  @ViewChild('moreOptionsAnchor') moreOptionsAnchor?: ElementRef<HTMLElement>;
  @ViewChild('finalCtaAnchor') finalCtaAnchor?: ElementRef<HTMLElement>;
  @ViewChild('pricingSection') pricingSection?: ElementRef<HTMLElement>;

  private moreOptionsExpanded = false;

  readonly promoCode = FIRST_MONTH_FREE_PROMO_CODE;
  readonly currentYear = new Date().getFullYear();
  readonly faqIndices = [1, 2, 3, 4, 5, 6, 7] as const;

  readonly livePlans = signal<StripePlan[] | null>(null);
  readonly plans = computed<PublicSubscriptionPlanSummary[]>(() =>
    getPublicSubscriptionPlans(this.livePlans()),
  );

  readonly selectedTier = signal<BusinessSubscriptionPlanKey>('basic');
  readonly selectedPlanAmount = computed<number>(() => {
    const match = this.plans().find((p) => p.tier === this.selectedTier());
    return match ? match.amountMajor : 59;
  });

  readonly showStickyBar = signal<boolean>(false);

  private pricingViewObserver?: IntersectionObserver;
  private readonly boundScrollHandler = () => this.evaluateStickyBarVisibility();

  ngOnInit(): void {
    const acq = captureBusinessAcquisition(
      this.route.snapshot?.queryParamMap,
      this.router?.url,
      (this.route.snapshot as any)?.queryParams,
    );
    const savedPlan = acq.plan ?? getSavedPlanSelection();
    if (savedPlan) {
      this.selectedTier.set(savedPlan);
    }

    if (this.isMobileViewport()) {
      ensurePortalLandingAcquisitionContext('portal_mobile_landing', this.i18n.lang());
      emitBusinessConversionEvent('business_landing_view', {
        lang: this.i18n.lang(),
        page_path: '/',
        allowWithoutPriorContext: true,
      });
    }

    void this.loadAuthoritativePlans();
  }

  ngAfterViewInit(): void {
    if (typeof window === 'undefined') {
      return;
    }

    window.addEventListener('scroll', this.boundScrollHandler, { passive: true });
    window.addEventListener('resize', this.boundScrollHandler, { passive: true });
    this.evaluateStickyBarVisibility();

    if (typeof IntersectionObserver !== 'undefined' && this.pricingSection?.nativeElement) {
      this.pricingViewObserver = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting) && this.isMobileViewport()) {
            emitBusinessConversionEvent('business_plan_section_view', {
              lang: this.i18n.lang(),
              page_path: '/',
              allowWithoutPriorContext: true,
            });
          }
        },
        { threshold: 0.25 },
      );
      this.pricingViewObserver.observe(this.pricingSection.nativeElement);
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('scroll', this.boundScrollHandler);
      window.removeEventListener('resize', this.boundScrollHandler);
    }
    this.pricingViewObserver?.disconnect();
  }

  private evaluateStickyBarVisibility(): void {
    if (typeof window === 'undefined') return;
    const vh = window.innerHeight || 800;
    const isNearViewport = (el?: ElementRef<HTMLElement>): boolean => {
      if (!el?.nativeElement) return false;
      const r = el.nativeElement.getBoundingClientRect();
      return r.bottom > -80 && r.top < vh + 100;
    };

    const heroRect = this.heroCtaAnchor?.nativeElement?.getBoundingClientRect();
    const scrolledPastHero = Boolean(heroRect && heroRect.bottom < -20);
    const anyInlineCtaNear =
      isNearViewport(this.heroCtaAnchor) ||
      isNearViewport(this.pricingCtaAnchor) ||
      (this.moreOptionsExpanded && isNearViewport(this.moreOptionsAnchor)) ||
      isNearViewport(this.finalCtaAnchor);

    this.showStickyBar.set(scrolledPastHero && !anyInlineCtaNear);
  }

  onMoreOptionsExpandedChange(isOpen: boolean): void {
    this.moreOptionsExpanded = isOpen;
    this.evaluateStickyBarVisibility();
  }

  async loadAuthoritativePlans(): Promise<void> {
    if (typeof this.stripeService?.getPlans !== 'function') return;
    try {
      const fetched = await this.stripeService.getPlans();
      if (Array.isArray(fetched) && fetched.length > 0) {
        this.livePlans.set(fetched);
      }
    } catch {
      // Keep canonical tier baselines when network or Directus flow is offline
    }
  }

  planDisplayName(tier: BusinessSubscriptionPlanKey): string {
    const keyMap: Record<BusinessSubscriptionPlanKey, string> = {
      starter: 'PORTAL.MOBILE_LANDING.PLAN_STARTER_NAME',
      basic: 'PORTAL.MOBILE_LANDING.PLAN_BASIC_NAME',
      advanced: 'PORTAL.MOBILE_LANDING.PLAN_ADVANCED_NAME',
    };
    return this.i18n.t(keyMap[tier]);
  }

  selectPlanTier(tier: BusinessSubscriptionPlanKey): void {
    this.selectedTier.set(tier);
    setSavedPlanSelection(tier);
    emitBusinessConversionEvent('business_plan_selected', {
      selected_plan: tier,
      target_id: `plan_card_${tier}`,
      lang: this.i18n.lang(),
      page_path: '/',
      allowWithoutPriorContext: true,
    });
  }

  onLoginClick(sourceId: string): void {
    emitBusinessConversionEvent('business_login_click', {
      target_id: sourceId,
      lang: this.i18n.lang(),
      page_path: '/',
      allowWithoutPriorContext: true,
    });
  }

  async startRegistration(
    sourceId: string,
    explicitPlan: BusinessSubscriptionPlanKey | null,
  ): Promise<void> {
    capturePromoOffer(FIRST_MONTH_FREE_PROMO_CODE);
    ensurePortalLandingAcquisitionContext('portal_mobile_landing', this.i18n.lang());

    if (explicitPlan) {
      setSavedPlanSelection(explicitPlan);
    }

    emitBusinessConversionEvent('business_primary_cta_click', {
      selected_plan: explicitPlan ?? getSavedPlanSelection() ?? undefined,
      target_id: sourceId,
      promo_code: FIRST_MONTH_FREE_PROMO_CODE,
      lang: this.i18n.lang(),
      page_path: '/',
      allowWithoutPriorContext: true,
    });

    const preserved = { ...(this.route.snapshot?.queryParams || {}) };
    const nextParams: Record<string, string> = {
      ...preserved,
      promo: FIRST_MONTH_FREE_PROMO_CODE,
      offer: FIRST_MONTH_FREE_OFFER_SLUG,
      lang: this.i18n.lang(),
    };
    if (explicitPlan) {
      nextParams['plan'] = explicitPlan;
    }

    await this.router.navigate(['/register'], {
      queryParams: nextParams,
    });
  }

  private isMobileViewport(): boolean {
    if (typeof window === 'undefined') return false;
    return typeof window.innerWidth === 'number' ? window.innerWidth <= 960 : false;
  }
}
