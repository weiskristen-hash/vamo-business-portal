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
  imports: [CommonModule, RouterModule, TranslatePipe, LanguageSelectorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mbl-shell" data-testid="mobile-business-landing">
      <!-- 1. HEADER -->
      <header class="mbl-header">
        <a
          routerLink="/"
          queryParamsHandling="preserve"
          class="mbl-brand"
          aria-label="VAMO Business"
        >
          <img
            src="/assets/vamo-logo.png"
            alt="VAMO"
            class="mbl-logo"
            width="32"
            height="32"
          />
          <div class="mbl-brand-copy">
            <span class="mbl-brand-name">VAMO</span>
            <span class="mbl-brand-tag">{{ 'PORTAL.BRAND.TAG' | translate }}</span>
          </div>
        </a>

        <div class="mbl-header-actions">
          <app-language-selector theme="dark"></app-language-selector>
          <a
            routerLink="/login"
            queryParamsHandling="preserve"
            class="mbl-login-btn"
            data-testid="mobile-header-login-btn"
            (click)="onLoginClick('header_login')"
          >
            {{ 'PORTAL.MOBILE_LANDING.HEADER_LOGIN' | translate }}
          </a>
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
              <span class="mbl-why-icon mbl-why-icon--cyan" aria-hidden="true">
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

      <!-- 7. FINAL CTA & COMPACT FOOTER -->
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

          <footer class="mbl-footer">
            <span>© {{ currentYear }} VAMO</span>
            <nav class="mbl-footer-links" aria-label="Legal and support">
              <a href="https://vamo-app.com" target="_blank" rel="noopener noreferrer">
                {{ 'PORTAL.MOBILE_LANDING.FOOTER_CONSUMER_LINK' | translate }}
              </a>
              <a href="https://vamo-app.com/terms" target="_blank" rel="noopener noreferrer">
                {{ 'PORTAL.MOBILE_LANDING.FOOTER_TERMS' | translate }}
              </a>
              <a href="https://vamo-app.com/privacy" target="_blank" rel="noopener noreferrer">
                {{ 'PORTAL.MOBILE_LANDING.FOOTER_PRIVACY' | translate }}
              </a>
              <a href="https://vamo-app.com/support" target="_blank" rel="noopener noreferrer">
                {{ 'PORTAL.MOBILE_LANDING.FOOTER_SUPPORT' | translate }}
              </a>
            </nav>
          </footer>
        </div>
      </section>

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
      background: #f8fafc;
      color: #0f172a;
      font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      overflow-x: clip;
    }

    .mbl-container {
      width: 100%;
      max-width: 560px;
      margin: 0 auto;
      padding: 0 16px;
      box-sizing: border-box;
    }

    /* ── 1. Header ──────────────────────────────────────────────── */
    .mbl-header {
      position: sticky;
      top: 0;
      z-index: 40;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 14px;
      background: rgba(9, 13, 22, 0.96);
      backdrop-filter: blur(10px);
      border-bottom: 1px solid rgba(255, 255, 255, 0.09);
      box-sizing: border-box;
    }

    .mbl-brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      text-decoration: none;
      min-width: 0;
      flex-shrink: 0;
    }

    .mbl-logo {
      height: 30px;
      width: auto;
      display: block;
      flex-shrink: 0;
    }

    .mbl-brand-copy {
      display: flex;
      flex-direction: column;
      line-height: 1.05;
    }

    .mbl-brand-name {
      font-size: 1.08rem;
      font-weight: 900;
      letter-spacing: -0.02em;
      color: #ffffff;
    }

    .mbl-brand-tag {
      font-size: 0.52rem;
      font-weight: 700;
      letter-spacing: 0.11em;
      color: #F93CAD;
      white-space: nowrap;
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
      padding: 0 11px;
      border-radius: 9999px;
      border: 1px solid rgba(255, 255, 255, 0.28);
      background: rgba(255, 255, 255, 0.08);
      color: #ffffff;
      font-size: 0.78rem;
      font-weight: 700;
      text-decoration: none;
      white-space: nowrap;
      transition: background 0.15s ease, border-color 0.15s ease;
    }

    .mbl-login-btn:hover {
      background: rgba(255, 255, 255, 0.16);
      border-color: rgba(255, 255, 255, 0.45);
    }

    /* ── 2. Hero ────────────────────────────────────────────────── */
    .mbl-hero {
      background: #090d16;
      color: #ffffff;
      padding: 20px 0 26px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }

    .mbl-eyebrow {
      display: inline-block;
      font-size: 0.66rem;
      font-weight: 700;
      letter-spacing: 0.1em;
      color: #0AB2DC;
      margin-bottom: 8px;
      text-transform: uppercase;
    }

    .mbl-hero-title {
      font-family: 'Anton', 'Inter', system-ui, sans-serif;
      font-size: clamp(1.9rem, 7.8vw, 2.45rem);
      font-weight: 400;
      line-height: 1.08;
      letter-spacing: 0.01em;
      color: #ffffff;
      margin: 0 0 10px;
    }

    .mbl-hero-desc {
      font-size: 0.94rem;
      line-height: 1.48;
      color: rgba(255, 255, 255, 0.84);
      margin: 0 0 16px;
    }

    .mbl-hero-actions {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      margin-bottom: 20px;
    }

    .mbl-primary-cta {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      min-height: 48px;
      padding: 12px 18px;
      border: none;
      border-radius: 12px;
      background: #FE397F;
      color: #ffffff;
      font-family: 'Montserrat', 'Inter', sans-serif;
      font-size: 0.95rem;
      font-weight: 700;
      letter-spacing: -0.01em;
      cursor: pointer;
      text-align: center;
      box-shadow: 0 4px 14px rgba(254, 57, 127, 0.28);
      transition: background 0.15s ease, transform 0.15s ease;
    }

    .mbl-primary-cta:hover {
      background: #e62e70;
    }

    .mbl-offer-micro {
      font-size: 0.75rem;
      color: rgba(255, 255, 255, 0.72);
      text-align: center;
      margin: 8px 0 10px;
      line-height: 1.35;
    }

    .mbl-partner-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      font-size: 0.84rem;
      color: rgba(255, 255, 255, 0.8);
    }

    .mbl-partner-link {
      color: #ff6ca8;
      font-weight: 700;
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    /* Real App Screenshots Pair */
    .mbl-screens-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      align-items: start;
    }

    .mbl-phone-card {
      margin: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
    }

    .mbl-phone-frame {
      width: 100%;
      aspect-ratio: 9 / 15.2;
      border-radius: 16px;
      overflow: hidden;
      border: 1.5px solid rgba(255, 255, 255, 0.18);
      background: #111827;
      box-shadow: 0 10px 24px rgba(0, 0, 0, 0.38);
    }

    .mbl-phone-frame img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: top center;
      display: block;
    }

    .mbl-phone-caption {
      font-size: 0.74rem;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.78);
      letter-spacing: 0.01em;
    }

    /* ── Shared Section Styles ──────────────────────────────────── */
    .mbl-section {
      padding: 28px 0;
    }

    .mbl-section--light {
      background: #ffffff;
      border-bottom: 1px solid #e2e8f0;
    }

    .mbl-section--subtle {
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
    }

    .mbl-section-title {
      font-family: 'Anton', 'Inter', system-ui, sans-serif;
      font-size: 1.55rem;
      font-weight: 400;
      letter-spacing: 0.01em;
      line-height: 1.15;
      color: #0f172a;
      margin: 0 0 6px;
    }

    .mbl-section-sub {
      font-size: 0.88rem;
      line-height: 1.45;
      color: #475569;
      margin: 0 0 16px;
    }

    /* ── 3. Why VAMO? ───────────────────────────────────────────── */
    .mbl-why-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .mbl-why-item {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 12px;
      border-radius: 12px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
    }

    .mbl-why-icon {
      width: 34px;
      height: 34px;
      border-radius: 9px;
      background: rgba(254, 57, 127, 0.1);
      color: #e11d74;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 1px;
    }

    .mbl-why-icon--cyan {
      background: rgba(10, 178, 220, 0.12);
      color: #0284c7;
    }

    .mbl-why-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .mbl-why-text strong {
      font-size: 0.9rem;
      font-weight: 700;
      color: #0f172a;
      line-height: 1.3;
    }

    .mbl-why-text span {
      font-size: 0.82rem;
      color: #475569;
      line-height: 1.42;
    }

    /* ── 4. How It Works ────────────────────────────────────────── */
    .mbl-steps-list {
      list-style: none;
      margin: 14px 0 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .mbl-step-card {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 14px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
    }

    .mbl-step-num {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: #090d16;
      color: #ffffff;
      font-size: 0.84rem;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 1px;
    }

    .mbl-step-body h3 {
      font-size: 0.94rem;
      font-weight: 700;
      color: #0f172a;
      margin: 0 0 3px;
      line-height: 1.3;
    }

    .mbl-step-body p {
      font-size: 0.82rem;
      color: #475569;
      margin: 0;
      line-height: 1.42;
    }

    /* ── 5. Pricing ─────────────────────────────────────────────── */
    .mbl-promo-banner {
      padding: 12px 14px;
      border-radius: 12px;
      background: #090d16;
      color: #ffffff;
      margin-bottom: 12px;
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
      padding: 3px 8px;
      border-radius: 6px;
      background: rgba(254, 57, 127, 0.2);
      color: #ff7ab0;
      font-size: 0.68rem;
      font-weight: 800;
      letter-spacing: 0.05em;
    }

    .mbl-promo-code {
      padding: 2px 8px;
      border-radius: 6px;
      border: 1px dashed #ff7ab0;
      background: rgba(255, 255, 255, 0.06);
      color: #ffffff;
      font-size: 0.82rem;
      font-weight: 700;
    }

    .mbl-promo-copy {
      font-size: 0.8rem;
      line-height: 1.42;
      color: rgba(255, 255, 255, 0.86);
      margin: 0;
    }

    .mbl-shared-benefits {
      padding: 10px 12px;
      border-radius: 10px;
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      margin-bottom: 12px;
    }

    .mbl-shared-benefits strong {
      display: block;
      font-size: 0.78rem;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 3px;
    }

    .mbl-shared-benefits p {
      font-size: 0.77rem;
      line-height: 1.45;
      color: #475569;
      margin: 0;
    }

    .mbl-plans-stack {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .mbl-plan-card {
      width: 100%;
      text-align: left;
      padding: 14px;
      border-radius: 12px;
      border: 1.5px solid #cbd5e1;
      background: #ffffff;
      cursor: pointer;
      font-family: inherit;
      transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
    }

    .mbl-plan-card--selected {
      border-color: #FE397F;
      background: #fff8fb;
      box-shadow: 0 0 0 2px rgba(254, 57, 127, 0.14);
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
      width: 16px;
      height: 16px;
      border-radius: 50%;
      border: 2px solid #94a3b8;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      box-sizing: border-box;
    }

    .mbl-plan-card--selected .mbl-radio-dot {
      border-color: #FE397F;
      background: radial-gradient(circle, #FE397F 48%, transparent 52%);
    }

    .mbl-plan-name {
      font-size: 1rem;
      font-weight: 800;
      color: #0f172a;
    }

    .mbl-popular-tag {
      padding: 2px 7px;
      border-radius: 9999px;
      background: #FE397F;
      color: #ffffff;
      font-size: 0.62rem;
      font-weight: 800;
      letter-spacing: 0.04em;
    }

    .mbl-plan-price {
      display: flex;
      align-items: baseline;
      gap: 2px;
      flex-shrink: 0;
    }

    .mbl-price-amount {
      font-size: 1.3rem;
      font-weight: 800;
      color: #0f172a;
    }

    .mbl-price-unit {
      font-size: 0.78rem;
      font-weight: 600;
      color: #64748b;
    }

    .mbl-plan-quota {
      font-size: 0.82rem;
      font-weight: 700;
      color: #be185d;
      margin-bottom: 4px;
      line-height: 1.35;
    }

    .mbl-plan-diff {
      color: #0369a1;
      font-weight: 600;
    }

    .mbl-plan-ideal {
      font-size: 0.8rem;
      line-height: 1.42;
      color: #475569;
      margin: 0;
    }

    .mbl-pricing-cta-wrap {
      margin-top: 14px;
    }

    .mbl-renewal-note {
      font-size: 0.75rem;
      color: #64748b;
      text-align: center;
      margin: 8px 0 0;
      line-height: 1.38;
    }

    /* ── 6. FAQ ─────────────────────────────────────────────────── */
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
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 11px;
      overflow: hidden;
    }

    .mbl-faq-q {
      list-style: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 13px 14px;
      font-size: 0.89rem;
      font-weight: 700;
      color: #0f172a;
      cursor: pointer;
      user-select: none;
    }

    .mbl-faq-q::-webkit-details-marker {
      display: none;
    }

    .mbl-faq-chevron {
      width: 8px;
      height: 8px;
      border-right: 2px solid #64748b;
      border-bottom: 2px solid #64748b;
      transform: rotate(45deg);
      transition: transform 0.15s ease;
      flex-shrink: 0;
      margin-right: 4px;
    }

    .mbl-faq-item[open] .mbl-faq-chevron {
      transform: rotate(-135deg);
    }

    .mbl-faq-a {
      padding: 0 14px 13px;
      border-top: 1px solid #f1f5f9;
    }

    .mbl-faq-a p {
      font-size: 0.83rem;
      line-height: 1.5;
      color: #475569;
      margin: 10px 0 0;
    }

    /* ── 7. Final CTA & Footer ──────────────────────────────────── */
    .mbl-final {
      background: #090d16;
      color: #ffffff;
      padding: 44px 0 28px;
    }

    .mbl-final-title {
      font-family: 'Anton', 'Inter', system-ui, sans-serif;
      font-size: 1.6rem;
      font-weight: 400;
      line-height: 1.15;
      letter-spacing: 0.01em;
      color: #ffffff;
      margin: 0 0 8px;
      text-align: center;
    }

    .mbl-final-sub {
      font-size: 0.85rem;
      color: rgba(255, 255, 255, 0.78);
      text-align: center;
      margin: 0 0 16px;
      line-height: 1.45;
    }

    .mbl-footer {
      margin-top: 22px;
      padding-top: 16px;
      border-top: 1px solid rgba(255, 255, 255, 0.1);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      font-size: 0.76rem;
      color: #94a3b8;
    }

    .mbl-footer-links {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 12px;
    }

    .mbl-footer-links a {
      color: #cbd5e1;
      text-decoration: none;
    }

    .mbl-footer-links a:hover {
      color: #ffffff;
      text-decoration: underline;
    }

    /* ── Scroll-Aware Sticky Bar ────────────────────────────────── */
    .mbl-sticky-bar {
      position: fixed;
      left: 12px;
      right: 12px;
      bottom: 12px;
      z-index: 45;
      max-width: 536px;
      margin: 0 auto;
      padding: 9px 12px;
      border-radius: 14px;
      background: rgba(9, 13, 22, 0.96);
      border: 1px solid rgba(255, 255, 255, 0.16);
      box-shadow: 0 10px 25px rgba(15, 23, 42, 0.32);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .mbl-sticky-copy {
      font-size: 0.76rem;
      font-weight: 600;
      color: #f1f5f9;
      line-height: 1.25;
    }

    .mbl-sticky-btn {
      height: 36px;
      padding: 0 14px;
      border: none;
      border-radius: 9px;
      background: #FE397F;
      color: #ffffff;
      font-size: 0.8rem;
      font-weight: 700;
      white-space: nowrap;
      cursor: pointer;
      flex-shrink: 0;
    }

    @media (max-width: 374px) {
      .mbl-brand-tag {
        display: none;
      }
      .mbl-header {
        padding: 9px 10px;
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
  @ViewChild('finalCtaAnchor') finalCtaAnchor?: ElementRef<HTMLElement>;
  @ViewChild('pricingSection') pricingSection?: ElementRef<HTMLElement>;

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
      isNearViewport(this.finalCtaAnchor);

    this.showStickyBar.set(scrolledPastHero && !anyInlineCtaNear);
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
