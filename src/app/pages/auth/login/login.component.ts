import { Component, OnInit, AfterViewInit, ViewChild, ElementRef, inject, effect, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { CustomerErrorService } from '../../../core/services/customer-error.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LanguageSelectorComponent } from '../../../core/i18n/language-selector.component';
import { environment } from '../../../../environments/environment';
import { GoogleAuthService } from '../../../core/services/google-auth.service';
import { appleAuthErrorKey } from '../../../core/utils/apple-auth-error';
import {
  FIRST_MONTH_FREE_PROMO_CODE,
  capturePromoCode,
  capturePromoOffer,
  extractPromoFromUrl,
  hasFirstMonthFreeOfferInUrl,
} from '../../../core/utils/promo-code.util';
import { PortalSeoService } from '../../../core/services/portal-seo.service';
import { MobileBusinessLandingComponent } from './mobile-business-landing.component';
import { VamoBusinessCategoriesComponent } from './vamo-business-categories.component';
import { PricingMoreOptionsComponent } from './pricing-more-options.component';
import { VamoWebsiteMenuComponent } from './vamo-website-menu.component';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    TranslatePipe,
    LanguageSelectorComponent,
    MobileBusinessLandingComponent,
    VamoBusinessCategoriesComponent,
    PricingMoreOptionsComponent,
    VamoWebsiteMenuComponent,
  ],
  template: `
    <div
      class="login-page"
      [class.login-page--mobile-landing]="isMobileLandingSurface"
      [class.login-page--mobile-auth]="!isMobileLandingSurface"
    >
      <!-- Mobile-only First-Time Visitor Landing Experience (strictly hidden on desktop > 960px) -->
      <app-mobile-business-landing
        *ngIf="isMobileLandingSurface"
        class="mobile-landing-host"
      ></app-mobile-business-landing>

      <!-- Left Hero Panel: Dark Branded VAMO Presentation -->
      <aside class="login-hero">
        <div class="hero-glow-ambient" aria-hidden="true"></div>

        <div class="hero-content">
          <!-- VAMO Business Portal Branding -->
          <div class="hero-brand">
            <img src="/assets/vamo-logo.png" alt="VAMO" class="hero-logo" onerror="this.style.display='none'" />
            <div class="hero-brand-text">
              <span class="hero-name">VAMO</span>
              <span class="hero-tag">{{ 'PORTAL.BRAND.TAG' | translate }}</span>
            </div>
          </div>

          <!-- Hero Headline & Supporting Copy -->
          <div class="hero-body">
            <div class="business-hero">
              <h1 class="hero-title">{{ 'PORTAL.LOGIN.HERO_TITLE' | translate }}</h1>
              <p class="business-hero-subtitle">
                {{ 'PORTAL.LOGIN.HERO_SUBTITLE' | translate }}
              </p>
            </div>

            <!-- Official VAMO Business Categories (4 columns on desktop, immediately after Hero) -->
            <app-vamo-business-categories surface="dark"></app-vamo-business-categories>

            <div class="process-section">
              <h2 class="section-title">{{ 'PORTAL.LOGIN.HOW_TITLE' | translate }}</h2>
              <p class="section-subtitle">
                {{ 'PORTAL.LOGIN.HOW_DESC' | translate }}
              </p>

              <ol class="process-grid">
                <li *ngFor="let step of [1, 2, 3, 4]" class="process-card">
                  <span class="process-step-num">{{ 'PORTAL.LOGIN.STEP_LABEL' | translate }} {{ step }}</span>
                  <h3>{{ ('PORTAL.LOGIN.STEP_' + step + '_TITLE') | translate }}</h3>
                  <p>{{ ('PORTAL.LOGIN.STEP_' + step + '_DESC') | translate }}</p>
                </li>
              </ol>
              <div class="login-trial-offer" role="note" style="margin-top: 18px; padding: 14px 16px; border: 1px solid rgba(254,57,127,.38); border-radius: 12px; background: linear-gradient(110deg, rgba(254,57,127,.12), rgba(0,190,220,.09));">
                <strong style="display: block; color: #fff; font-size: 1rem; margin-bottom: 4px;">{{ 'PORTAL.LOGIN.TRIAL_TITLE' | translate }}</strong>
                <span style="display: block; font-size: .88rem; line-height: 1.5; color: rgba(255,255,255,.85);">{{ 'PORTAL.LOGIN.TRIAL_DESC' | translate }}
                  <strong style="display: inline-block; margin-left: 5px; padding: 2px 8px; border: 1px dashed #f86ba8; border-radius: 6px; color: #fff; white-space: nowrap; user-select: all;">Vamo_go</strong>
                </span>
              </div>
              <!-- Public plan overview, matching the marketing website -->
              <section class="login-pricing" aria-labelledby="login-pricing-title" style="margin-top: 26px;">
                <h2 id="login-pricing-title" class="section-title">{{ 'PORTAL.LOGIN.PRICING_TITLE' | translate }}</h2>
                <p class="section-subtitle">{{ 'PORTAL.LOGIN.PRICING_DESC' | translate }}</p>
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(155px, 1fr)); gap: 10px; margin-top: 16px;">
                  <div *ngFor="let plan of [{ name: 'Starter', price: 29, listings: 1, insight: 'STARTER' }, { name: 'Basic', price: 59, listings: 4, insight: 'BASIC' }, { name: 'Advanced', price: 99, listings: 8, insight: 'ADVANCED' }]"
                       style="position: relative; padding: 16px 12px; border-radius: 12px; border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.045);">
                    <span *ngIf="plan.name === 'Basic'" style="display: inline-block; margin-bottom: 6px; font-size: .65rem; font-weight: 800; letter-spacing: .04em; color: #ff74b2;">{{ 'PORTAL.LOGIN.PRICING_POPULAR' | translate }}</span>
                    <h3 style="font-size: 1.05rem; color: #fff; margin: 0 0 8px;">{{ plan.name }}</h3>
                    <p style="color: #f879bc; font-size: 1.55rem; font-weight: 800; margin: 0 0 12px;">&#36;{{ plan.price }}<span style="font-size: .82rem; color: rgba(255,255,255,.7); font-weight: 500;">{{ 'PORTAL.LOGIN.PRICING_MONTH' | translate }}</span></p>
                    <p style="color: #fff; font-size: .8rem; font-weight: 600; margin: 0 0 8px;">{{ plan.listings }} {{ 'PORTAL.LOGIN.PRICING_LISTINGS' | translate }}</p>
                    <p style="color: rgba(255,255,255,.75); font-size: .76rem; line-height: 1.55; margin: 0;">{{ 'PORTAL.LOGIN.PRICING_COMMON' | translate }}</p>
                    <p style="color: rgba(255,255,255,.85); font-size: .76rem; line-height: 1.5; margin: 8px 0 0;">{{ ('PORTAL.LOGIN.PRICING_' + plan.insight) | translate }}</p>
                  </div>
                </div>
                <app-pricing-more-options surface="dark"></app-pricing-more-options>
              </section>
            </div>
          </div>

          <!-- Left Footer -->
          <footer class="hero-footer">
            <span>© {{ currentYear }} VAMO. {{ 'PORTAL.LOGIN.ALL_RIGHTS' | translate }}</span>
          </footer>
        </div>
      </aside>

      <!-- Right Panel: Clean Light Authentication Card -->
      <main class="login-panel">
        <!-- Mobile-only Partner Login Topbar (strictly hidden on desktop > 960px) -->
        <div class="mobile-login-topbar" *ngIf="!isMobileLandingSurface">
          <a routerLink="/" queryParamsHandling="preserve" class="mobile-login-brand" data-testid="mobile-login-back-landing">
            <img
              src="/assets/brand/logo.png"
              srcset="/assets/brand/logo-160.webp 160w, /assets/brand/logo-320.webp 320w"
              sizes="52px"
              width="52"
              height="52"
              alt="VAMO"
              class="mobile-login-logo"
            />
            <span class="mobile-login-back-text">{{ 'PORTAL.MOBILE_LANDING.BACK_TO_OVERVIEW' | translate }}</span>
          </a>
          <div class="mobile-login-topbar-actions">
            <app-language-selector theme="vamo-web"></app-language-selector>
            <app-vamo-website-menu [activeItem]="null"></app-vamo-website-menu>
          </div>
        </div>

        <div class="login-card">
          <div class="card-top-actions">
            <app-language-selector></app-language-selector>
            <app-vamo-website-menu activeItem="business"></app-vamo-website-menu>
          </div>

          <header class="login-card-header">
            <h2 class="card-title">{{ 'PORTAL.LOGIN.CARD_TITLE' | translate }}</h2>
            <p class="card-subtitle">{{ 'PORTAL.LOGIN.CARD_SUB' | translate }}</p>
          </header>

          <!-- Session Expired Alert Banner -->
          <div *ngIf="sessionExpiredNotice" class="alert-box alert-warning" role="alert">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
            <span>{{ 'PORTAL.LOGIN.SESSION_EXPIRED_NOTICE' | translate }}</span>
          </div>

          <!-- Error Alert Banner -->
          <div *ngIf="errorMessage" class="alert-box alert-error" role="alert">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
            <span>{{ errorKey ? (errorKey | translate:errorParams) : errorMessage }}</span>
          </div>

          <!-- Success Alert Banner (e.g. Password Reset) -->
          <div *ngIf="successMessage" class="alert-box alert-success" role="status">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
              <polyline points="22 4 12 14.01 9 11.01"></polyline>
            </svg>
            <span>{{ successKey ? (successKey | translate:successParams) : successMessage }}</span>
          </div>

          <!-- Login Form -->
          <form (ngSubmit)="onSubmit()" #loginForm="ngForm" class="login-form">
            <div class="form-group">
              <label for="email" class="form-label">{{ 'PORTAL.LOGIN.EMAIL_LABEL' | translate }}</label>
              <input
                type="email"
                id="email"
                name="email"
                [(ngModel)]="email"
                required
                email
                class="form-input"
                [placeholder]="'PORTAL.LOGIN.EMAIL_PLACEHOLDER' | translate"
                autocomplete="email"
                [disabled]="loading"
              />
            </div>

            <div class="form-group">
              <div class="password-label-row">
                <label for="password" class="form-label">{{ 'PORTAL.LOGIN.PASSWORD_LABEL' | translate }}</label>
                <button
                  type="button"
                  class="forgot-link"
                  (click)="openForgotModal()"
                  [disabled]="loading"
                >
                  {{ 'AUTH.FORGOT_PASSWORD_LINK' | translate }}
                </button>
              </div>
              <div class="password-input-wrapper">
                <input
                  [type]="showPassword ? 'text' : 'password'"
                  id="password"
                  name="password"
                  [(ngModel)]="password"
                  required
                  class="form-input password-input"
                  placeholder="••••••••••••"
                  autocomplete="current-password"
                  [disabled]="loading"
                />
                <button
                  type="button"
                  class="password-toggle-btn"
                  (click)="togglePasswordVisibility()"
                  [attr.aria-label]="(showPassword ? 'PORTAL.LOGIN.HIDE_PASSWORD' : 'PORTAL.LOGIN.SHOW_PASSWORD') | translate"
                  tabindex="0"
                >
                  <!-- Eye Off Icon (visible when showPassword is true) -->
                  <svg *ngIf="showPassword" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                    <line x1="1" y1="1" x2="23" y2="23"></line>
                  </svg>
                  <!-- Eye Icon (visible when showPassword is false) -->
                  <svg *ngIf="!showPassword" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8z"></path>
                    <circle cx="12" cy="12" r="3"></circle>
                  </svg>
                </button>
              </div>
            </div>

            <button
              type="submit"
              class="btn btn-primary submit-btn"
              [disabled]="loading || !email || !password"
            >
              <span *ngIf="!loading">{{ 'AUTH.LOGIN_BTN' | translate }}</span>
              <span *ngIf="loading" class="spinner-content">
                <span class="spinner"></span>
                <span>{{ 'PORTAL.LOGIN.SIGNING_IN' | translate }}</span>
              </span>
            </button>
          </form>

          <!-- Social Login Section -->
          <div class="sso-section">
            <div class="divider"><span>{{ 'AUTH.OR_CONTINUE_WITH' | translate | uppercase }}</span></div>
            <div class="social-btn-stack">
              <!-- Official Google Identity Services Rendered Button Container -->
              <div
                #googleBtnContainer
                id="google-btn-container"
                class="google-btn-container"
                [class.is-hidden]="!isGoogleLoaded"
              ></div>

              <!-- Fallback button when GIS is not yet initialized or unavailable -->
              <button
                *ngIf="!isGoogleLoaded"
                type="button"
                class="btn btn-secondary social-btn google-btn"
                (click)="onGoogleLogin()"
                [disabled]="loading"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                </svg>
                <span>{{ 'AUTH.LOGIN_GOOGLE' | translate }}</span>
              </button>

              <!-- Apple Sign-In Button -->
              <button
                *ngIf="appleLoginEnabled"
                type="button"
                class="btn btn-secondary social-btn apple-btn"
                data-testid="apple-sign-in-btn"
                (click)="onAppleLogin()"
                [disabled]="loading"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/>
                </svg>
                <span>{{ 'AUTH.LOGIN_APPLE' | translate }}</span>
              </button>
            </div>
          </div>

          <!-- Secondary Intentional Registration CTA -->
          <div class="signup-prompt">
            <span class="signup-prompt-text">{{ 'PORTAL.LOGIN.NEW_TO_VAMO' | translate }}</span>
            <a routerLink="/register" queryParamsHandling="preserve" class="signup-link create-account-btn">
              {{ 'PORTAL.LOGIN.CREATE_ACCOUNT_LINK' | translate }}
            </a>
          </div>
        </div>
      </main>

      <!-- Forgot Password Modal Dialog -->
      <div class="modal-overlay" *ngIf="showForgotModal" role="dialog" aria-modal="true" aria-labelledby="forgot-modal-title">
        <div class="modal-card">
          <div class="modal-header">
            <div>
              <h3 id="forgot-modal-title" class="modal-title">{{ 'PORTAL.LOGIN.FORGOT_MODAL_TITLE' | translate }}</h3>
              <p class="modal-subtitle">{{ 'PORTAL.LOGIN.FORGOT_MODAL_SUB' | translate }}</p>
            </div>
            <button type="button" class="modal-close-btn" (click)="closeForgotModal()" [attr.aria-label]="'PORTAL.LOGIN.CLOSE_DIALOG' | translate">×</button>
          </div>

          <div *ngIf="forgotError" class="alert-box alert-error">
            <span>{{ forgotErrorKey ? (forgotErrorKey | translate:forgotErrorParams) : forgotError }}</span>
          </div>

          <div class="modal-body">
            <div class="form-group">
              <label for="forgot-email" class="form-label">{{ 'PORTAL.LOGIN.EMAIL_LABEL' | translate }}</label>
              <input
                type="email"
                id="forgot-email"
                [(ngModel)]="forgotEmail"
                class="form-input"
                [placeholder]="'PORTAL.LOGIN.EMAIL_PLACEHOLDER' | translate"
                [disabled]="forgotLoading"
              />
            </div>
          </div>

          <div class="modal-footer">
            <button type="button" class="btn btn-ghost" (click)="closeForgotModal()" [disabled]="forgotLoading">
              {{ 'PORTAL.LOGIN.CANCEL' | translate }}
            </button>
            <button
              type="button"
              class="btn btn-primary"
              (click)="sendPasswordReset()"
              [disabled]="forgotLoading || !forgotEmail"
            >
              <span *ngIf="!forgotLoading">{{ 'PORTAL.LOGIN.SEND_RESET_LINK' | translate }}</span>
              <span *ngIf="forgotLoading">{{ 'PORTAL.LOGIN.SENDING' | translate }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .login-page {
      display: flex;
      min-height: 100vh;
      width: 100%;
      background: #f8fafc;
      font-family: "Montserrat", sans-serif;
      overflow-x: hidden;
    }

    /* ── Left Hero Panel: Marketing & Process ───────────────────── */
    .login-hero {
      flex: 1 1 50%;
      min-width: 480px;
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      padding: 40px 48px;
      background: #090d16;
      border-right: 1px solid rgba(255, 255, 255, 0.08);
      position: relative;
      overflow-y: auto;
      overflow-x: hidden;
      color: #ffffff;
      box-sizing: border-box;
      font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }

    .hero-glow-ambient {
      position: absolute;
      top: -20%;
      left: -20%;
      width: 140%;
      height: 140%;
      background: radial-gradient(circle at 30% 30%, rgba(249, 60, 173, 0.12) 0%, transparent 60%),
                  radial-gradient(circle at 70% 70%, rgba(128, 112, 192, 0.08) 0%, transparent 60%);
      pointer-events: none;
      z-index: 0;
    }

    .hero-content {
      position: relative;
      z-index: 1;
      max-width: 680px;
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 32px;
    }

    .hero-brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .hero-logo {
      height: 38px;
      width: auto;
    }

    .hero-brand-text {
      display: flex;
      flex-direction: column;
    }

    .hero-name {
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
      font-size: 1.5rem;
      font-weight: 900;
      letter-spacing: -0.02em;
      color: #ffffff;
      line-height: 1.1;
    }

    .hero-tag {
      font-size: 0.68rem;
      font-weight: 700;
      letter-spacing: 0.14em;
      color: var(--vamo-pink, #F93CAD);
    }

    .hero-body {
      display: flex;
      flex-direction: column;
      gap: 32px;
    }

    .business-hero {
      display: flex;
      flex-direction: column;
    }

    /* Share the hero typography with the sign-in panel. */
    .business-hero,
    .login-panel {
      --login-font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-family: var(--login-font-family);
    }

    .login-panel .card-title,
    .login-panel .card-subtitle,
    .login-panel .form-label,
    .login-panel input,
    .login-panel button {
      font-family: var(--login-font-family);
    }

    .business-hero h1,
    .business-hero .hero-title {
      font-family: var(--login-font-family);
      font-size: clamp(2.1rem, 4.5vw, 3.4rem);
      font-weight: 800;
      line-height: 1.15;
      letter-spacing: -0.02em;
      margin: 0 0 18px 0;
      color: #ffffff;
      text-transform: none;
    }

    .business-hero-subtitle {
      font-family: var(--login-font-family);
      font-size: clamp(1rem, 1.9vw, 1.2rem);
      line-height: 1.6;
      color: rgba(255, 255, 255, 0.85);
      margin: 0;
      max-width: 660px;
    }

    .process-section {
      display: flex;
      flex-direction: column;
    }

    .process-section h2,
    .process-section .section-title {
      font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: clamp(1.75rem, 3.5vw, 2.35rem);
      font-weight: 700;
      line-height: 1.25;
      letter-spacing: -0.02em;
      color: #ffffff;
      margin: 0 0 12px 0;
      text-transform: none;
    }

    .process-section .section-subtitle {
      font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: clamp(0.95rem, 1.8vw, 1.1rem);
      line-height: 1.6;
      color: rgba(255, 255, 255, 0.8);
      margin: 0 0 24px 0;
    }

    .process-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 16px;
      list-style: none;
      padding: 0;
      margin: 0;
    }

    .process-card {
      background: rgba(255, 255, 255, 0.03);
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 12px;
      padding: 18px 20px;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      transition: border-color 0.2s ease, transform 0.2s ease;
    }

    .process-card:hover {
      border-color: rgba(249, 60, 173, 0.35);
      transform: translateY(-1px);
    }

    .process-step-num {
      font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 0.9rem;
      font-weight: 800;
      letter-spacing: 0.05em;
      color: var(--vamo-pink, #F93CAD);
      text-transform: uppercase;
      margin-bottom: 8px;
      display: block;
    }

    .process-card h3 {
      font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 1.15rem;
      font-weight: 700;
      line-height: 1.35;
      margin: 0 0 8px 0;
      color: #ffffff;
      text-transform: none;
    }

    .process-card p {
      font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 0.92rem;
      line-height: 1.55;
      color: rgba(255, 255, 255, 0.75);
      margin: 0;
    }

    .hero-footer {
      font-size: 0.8rem;
      color: #475569;
      margin-top: 8px;
    }

    /* ── Right Auth Panel: Clean Light Presentation ────────────── */
    .login-panel {
      flex: 1 1 50%;
      min-width: 440px;
      display: flex;
      align-items: flex-start;
      justify-content: center;
      padding: 32px;
      background: #f8fafc;
      box-sizing: border-box;
    }

    .login-card {
      width: 100%;
      max-width: 460px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 40px 36px;
      box-shadow:
        0 10px 25px -5px rgba(15, 23, 42, 0.05),
        0 8px 10px -6px rgba(15, 23, 42, 0.03);
      box-sizing: border-box;
      position: relative;
    }

    .card-top-actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      margin-bottom: 12px;
    }

    .mobile-login-topbar-actions {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .login-card-header {
      margin-bottom: 26px;
    }

    .card-title {
      text-transform: none;
      line-height: 1.15;
      font-size: 1.65rem;
      font-weight: 800;
      color: #0f172a;
      letter-spacing: -0.025em;
      margin: 0 0 6px 0;
    }

    .card-subtitle {
      font-size: 0.92rem;
      color: #64748b;
      margin: 0;
      line-height: 1.45;
    }

    /* Alert Boxes */
    .alert-box {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px 14px;
      border-radius: 10px;
      font-size: 0.86rem;
      margin-bottom: 20px;
      line-height: 1.4;
    }

    .alert-error {
      background: rgba(239, 68, 68, 0.1);
      border: 1px solid rgba(239, 68, 68, 0.3);
      color: #b91c1c;
    }

    .alert-warning {
      background: rgba(245, 158, 11, 0.1);
      border: 1px solid rgba(245, 158, 11, 0.3);
      color: #b45309;
    }

    .alert-success {
      background: rgba(16, 185, 129, 0.1);
      border: 1px solid rgba(16, 185, 129, 0.3);
      color: #047857;
    }

    /* Form & Inputs */
    .login-form {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .form-label {
      font-size: 0.84rem;
      font-weight: 600;
      color: #1e293b;
    }

    .password-label-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .forgot-link {
      background: transparent;
      border: none;
      color: var(--vamo-pink, #F93CAD);
      font-size: 0.82rem;
      font-weight: 600;
      cursor: pointer;
      font-family: inherit;
      padding: 0;
      transition: color 0.15s ease;
    }

    .forgot-link:hover:not(:disabled) {
      color: var(--vamo-pink-hover, #e0289a);
      text-decoration: underline;
    }

    .forgot-link:focus-visible {
      outline: 2px solid var(--vamo-pink, #F93CAD);
      outline-offset: 2px;
      border-radius: 4px;
    }

    .form-input {
      width: 100%;
      height: 44px;
      padding: 10px 14px;
      background: #f8fafc;
      border: 1.5px solid #cbd5e1;
      border-radius: 8px;
      color: #0f172a;
      font-size: 0.95rem;
      font-family: inherit;
      transition: all 0.15s ease;
      box-sizing: border-box;
    }

    .form-input:focus {
      background: #ffffff;
      outline: none;
      border-color: var(--vamo-pink, #F93CAD);
      box-shadow: 0 0 0 3px rgba(249, 60, 173, 0.15);
    }

    .form-input::placeholder {
      color: #94a3b8;
    }

    .form-input:disabled {
      opacity: 0.6;
      cursor: not-allowed;
      background: #f1f5f9;
    }

    .password-input-wrapper {
      position: relative;
      display: flex;
      align-items: center;
    }

    .password-input {
      padding-right: 44px;
    }

    .password-toggle-btn {
      position: absolute;
      right: 12px;
      background: transparent;
      border: none;
      color: #64748b;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 4px;
      border-radius: 4px;
      transition: color 0.15s ease;
    }

    .password-toggle-btn:hover {
      color: #0f172a;
    }

    .password-toggle-btn:focus-visible {
      outline: 2px solid var(--vamo-pink, #F93CAD);
      outline-offset: 2px;
    }

    /* Buttons */
    .submit-btn {
      width: 100%;
      height: 46px;
      font-size: 0.96rem;
      font-weight: 700;
      letter-spacing: -0.01em;
      margin-top: 6px;
    }

    .btn-primary {
      background: linear-gradient(135deg, var(--vamo-pink, #F93CAD), #e0289a);
      color: #ffffff;
      border: none;
      border-radius: 8px;
      cursor: pointer;
      transition: all 0.15s ease;
      box-shadow: 0 2px 8px rgba(249, 60, 173, 0.25);
    }

    .btn-primary:hover:not(:disabled) {
      opacity: 0.95;
      box-shadow: 0 4px 12px rgba(249, 60, 173, 0.35);
      transform: translateY(-1px);
    }

    .btn-primary:disabled {
      opacity: 0.55;
      cursor: not-allowed;
      box-shadow: none;
    }

    .btn-ghost {
      background: transparent;
      color: #475569;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 8px 16px;
      font-weight: 600;
      font-size: 0.88rem;
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .btn-ghost:hover:not(:disabled) {
      background: #f1f5f9;
      color: #0f172a;
    }

    .spinner-content {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
    }

    .spinner {
      width: 16px;
      height: 16px;
      border: 2px solid rgba(255, 255, 255, 0.3);
      border-top-color: #ffffff;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
      display: inline-block;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    /* SSO Section */
    .sso-section {
      margin-top: 24px;
    }

    .divider {
      display: flex;
      align-items: center;
      text-align: center;
      color: #94a3b8;
      font-size: 0.72rem;
      font-weight: 700;
      letter-spacing: 0.08em;
      margin-bottom: 16px;
    }

    .divider::before,
    .divider::after {
      content: '';
      flex: 1;
      border-bottom: 1px solid #e2e8f0;
    }

    .divider span {
      padding: 0 10px;
    }

    .social-btn-stack {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .google-btn-container {
      width: 100%;
      display: flex;
      justify-content: center;
      min-height: 44px;
    }

    .google-btn-container.is-hidden {
      display: none !important;
    }

    .google-btn-container > div {
      width: 100% !important;
    }

    .social-btn {
      width: 100%;
      height: 44px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      background: #ffffff;
      border: 1.5px solid #cbd5e1;
      border-radius: 8px;
      color: #0f172a;
      font-size: 0.92rem;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
      font-family: inherit;
    }

    .social-btn:hover:not(:disabled) {
      background: #f8fafc;
      border-color: #94a3b8;
    }

    .social-btn:focus-visible {
      outline: 2px solid var(--vamo-pink, #F93CAD);
      outline-offset: 2px;
    }

    .social-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .apple-btn {
      background: #000000;
      border-color: #000000;
      color: #ffffff;
    }

    .apple-btn:hover:not(:disabled) {
      background: #1e293b;
      border-color: #1e293b;
      color: #ffffff;
    }

    /* Secondary Registration Action Box */
    .signup-prompt {
      margin-top: 24px;
      padding: 14px 16px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      box-sizing: border-box;
    }

    .signup-prompt-text {
      font-size: 0.88rem;
      color: #475569;
      font-weight: 500;
    }

    .signup-link {
      font-size: 0.88rem;
      color: var(--vamo-pink, #F93CAD);
      text-decoration: none;
      font-weight: 700;
      transition: color 0.15s ease;
    }

    .signup-link:hover {
      color: var(--vamo-pink-hover, #e0289a);
      text-decoration: underline;
    }

    .signup-link:focus-visible {
      outline: 2px solid var(--vamo-pink, #F93CAD);
      outline-offset: 2px;
      border-radius: 4px;
    }

    /* Forgot Password Modal */
    .modal-overlay {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.75);
      backdrop-filter: blur(6px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 100;
      padding: 20px;
    }

    .modal-card {
      width: 100%;
      max-width: 440px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 32px 28px;
      box-shadow: 0 24px 48px rgba(0, 0, 0, 0.25);
    }

    .modal-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 20px;
    }

    .modal-title {
      font-size: 1.3rem;
      font-weight: 800;
      color: #0f172a;
      margin: 0 0 4px 0;
    }

    .modal-subtitle {
      font-size: 0.86rem;
      color: #64748b;
      margin: 0;
      line-height: 1.45;
    }

    .modal-close-btn {
      background: transparent;
      border: none;
      color: #94a3b8;
      font-size: 1.5rem;
      line-height: 1;
      cursor: pointer;
      padding: 2px 6px;
      border-radius: 4px;
      transition: color 0.15s ease;
    }

    .modal-close-btn:hover {
      color: #0f172a;
    }

    .modal-body {
      margin-bottom: 20px;
    }

    .modal-footer {
      display: flex;
      justify-content: flex-end;
      gap: 12px;
    }

    .signup-prompt { flex-direction: column; align-items: stretch; gap: 12px; background: transparent; border: 0; padding: 0; }
    .create-account-btn {
      display: flex; align-items: center; justify-content: center;
      min-height: 48px; padding: 10px 16px; box-sizing: border-box;
      border: 2px solid var(--vamo-pink, #F93CAD); border-radius: 8px;
      font-family: "Montserrat", sans-serif; text-align: center;
    }
    .create-account-btn:hover { background: #fff2fa; text-decoration: none; }

    .mobile-landing-host,
    .mobile-login-topbar {
      display: none;
    }

    /* Responsive Breakpoints */
    @media (max-width: 1200px) {
      .process-grid {
        grid-template-columns: 1fr;
      }
    }

    @media (max-width: 960px) {
      .login-page {
        flex-direction: column;
        width: 100%;
      }

      /* Root landing route (/): show compact mobile landing experience, hide login form & desktop hero */
      .login-page--mobile-landing .mobile-landing-host {
        display: block;
        width: 100%;
      }

      .login-page--mobile-landing .login-hero,
      .login-page--mobile-landing .login-panel {
        display: none;
      }

      /* Dedicated partner login route (/login, /forgot-password, or auth redirects): show only clean login view */
      .login-page--mobile-auth .login-hero {
        display: none;
      }

      .login-page--mobile-auth .login-panel {
        min-width: 100%;
        width: 100%;
        padding: 16px 16px 36px;
        flex-direction: column;
        align-items: center;
      }

      .login-page--mobile-auth .mobile-login-topbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        width: 100%;
        max-width: 460px;
        margin-bottom: 16px;
      }

      .mobile-login-brand {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        text-decoration: none;
        color: #0f172a;
        font-size: 0.84rem;
        font-weight: 700;
      }

      .mobile-login-logo {
        width: 52px;
        height: 52px;
        margin: -8px -6px;
        object-fit: contain;
        display: block;
      }

      .login-page--mobile-auth .card-top-actions {
        display: none;
      }

      .login-card {
        padding: 26px 20px;
        max-width: 460px;
      }

      .signup-prompt {
        flex-direction: column;
        text-align: center;
        gap: 8px;
      }
    }
  `],
})
export class LoginComponent implements OnInit, AfterViewInit {
  private authService = inject(AuthService);
  private googleAuthService = inject(GoogleAuthService);
  private customerErrorService = inject(CustomerErrorService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private i18n = inject(I18nService);
  private portalSeo = inject(PortalSeoService);
  private cdr = inject(ChangeDetectorRef);

  isMobileLandingSurface = false;

  @ViewChild('googleBtnContainer') googleBtnContainer?: ElementRef<HTMLDivElement>;

  email = '';
  password = '';
  loading = false;

  errorKey: string | null = null;
  errorParams?: Record<string, string | number>;
  private rawErrorMessage = '';

  get errorMessage(): string {
    this.i18n.lang();
    if (this.errorKey) {
      return this.i18n.t(this.errorKey, this.errorParams);
    }
    return this.rawErrorMessage;
  }

  set errorMessage(val: string) {
    if (!val) {
      this.errorKey = null;
      this.errorParams = undefined;
    }
    this.rawErrorMessage = val;
  }

  successKey: string | null = null;
  successParams?: Record<string, string | number>;
  private rawSuccessMessage = '';

  get successMessage(): string {
    this.i18n.lang();
    if (this.successKey) {
      return this.i18n.t(this.successKey, this.successParams);
    }
    return this.rawSuccessMessage;
  }

  set successMessage(val: string) {
    if (!val) {
      this.successKey = null;
      this.successParams = undefined;
    }
    this.rawSuccessMessage = val;
  }

  currentYear = new Date().getFullYear();

  googleLoginEnabled = environment.googleLoginEnabled;
  appleLoginEnabled = environment.appleLoginEnabled ?? true;
  isGoogleLoaded = false;

  showForgotModal = false;
  forgotEmail = '';
  forgotLoading = false;

  forgotErrorKey: string | null = null;
  forgotErrorParams?: Record<string, string | number>;
  private rawForgotError = '';

  get forgotError(): string {
    this.i18n.lang();
    if (this.forgotErrorKey) {
      return this.i18n.t(this.forgotErrorKey, this.forgotErrorParams);
    }
    return this.rawForgotError;
  }

  set forgotError(val: string) {
    if (!val) {
      this.forgotErrorKey = null;
      this.forgotErrorParams = undefined;
    }
    this.rawForgotError = val;
  }

  sessionExpiredNotice = false;
  private returnUrl = '/app/overview';

  constructor() {
    effect(() => {
      const currentLang = this.i18n.lang();
      this.portalSeo.applySurfaceSeo(this.isMobileLandingSurface ? 'landing' : 'login', currentLang);
      if (this.isGoogleLoaded && this.googleBtnContainer?.nativeElement) {
        this.renderGoogleButton(currentLang);
      }
      this.cdr.markForCheck();
    });
  }

  ngOnInit(): void {
    const queryReason = this.route.snapshot.queryParams['reason'];
    let sessionStoredReturnUrl: string | null = null;
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        if (window.sessionStorage.getItem('vamo_expired_session') === 'true') {
          this.sessionExpiredNotice = true;
        }
        sessionStoredReturnUrl = window.sessionStorage.getItem('vamo_expired_return_url');
      } catch {}
    }
    if (queryReason === 'expired') {
      this.sessionExpiredNotice = true;
    }

    const queryError = this.route.snapshot.queryParams?.['error'];
    const queryProvider = this.route.snapshot.queryParams?.['provider'];
    if (typeof queryError === 'string' && queryError.trim()) {
      const normalizedError = queryError.trim();
      if (
        normalizedError === 'user_cancelled_authorize' ||
        normalizedError === 'APPLE_CANCELLED' ||
        (queryProvider === 'apple' && (normalizedError === 'access_denied' || normalizedError === 'user_cancelled'))
      ) {
        this.errorKey = 'AUTH.APPLE_CANCELLED';
      } else if (
        normalizedError.startsWith('APPLE_') ||
        [
          'ACCOUNT_CONFLICT',
          'ADMIN_ACCOUNT',
          'TFA_ENABLED',
          'USER_INACTIVE',
          'PROVIDER_MISMATCH',
          'EMAIL_REQUIRED',
          'EMAIL_NOT_VERIFIED',
        ].includes(normalizedError) ||
        queryProvider === 'apple'
      ) {
        this.errorKey = appleAuthErrorKey(normalizedError);
      } else if (
        normalizedError === 'access_denied' ||
        normalizedError === 'user_cancelled' ||
        normalizedError === 'GOOGLE_CANCELLED'
      ) {
        this.errorKey = 'AUTH.GOOGLE_CANCELLED';
      } else {
        this.errorKey = 'AUTH.GOOGLE_LOGIN_ERROR';
      }
      this.errorParams = undefined;
    }

    const prefillEmail = this.route.snapshot.queryParams?.['email'];
    if (typeof prefillEmail === 'string' && prefillEmail.trim()) {
      this.email = prefillEmail.trim();
      this.forgotEmail = prefillEmail.trim();
    }

    const isForgotPasswordRoute =
      this.route.snapshot.routeConfig?.path === 'forgot-password' ||
      this.route.snapshot.queryParams?.['forgot'] === 'true' ||
      this.route.snapshot.queryParams?.['reset'] === 'true';
    if (isForgotPasswordRoute) {
      this.showForgotModal = true;
    }

    const rawReturnUrl = this.route.snapshot.queryParams['returnUrl'] || sessionStoredReturnUrl || '/app/overview';
    this.returnUrl = this.authService.sanitizeReturnUrl(rawReturnUrl);

    const routeSurface = this.route.snapshot.data?.['surface'];
    const hasExplicitAuthQuery = Boolean(
      this.route.snapshot.queryParams?.['returnUrl'] ||
        queryReason === 'expired' ||
        this.sessionExpiredNotice ||
        (typeof queryError === 'string' && queryError.trim()) ||
        (typeof prefillEmail === 'string' && prefillEmail.trim()) ||
        isForgotPasswordRoute,
    );
    this.isMobileLandingSurface = routeSurface === 'landing' && !hasExplicitAuthQuery;
    this.portalSeo.applySurfaceSeo(this.isMobileLandingSurface ? 'landing' : 'login', this.i18n.lang());

    const promoParam =
      this.route.snapshot.queryParamMap?.get('promo') ??
      this.route.snapshot.queryParams?.['promo'] ??
      extractPromoFromUrl(rawReturnUrl);
    if (
      hasFirstMonthFreeOfferInUrl(
        this.route.snapshot.queryParamMap?.get('offer') ?? this.route.snapshot.queryParams?.['offer'],
        rawReturnUrl,
      )
    ) {
      capturePromoOffer(promoParam ?? FIRST_MONTH_FREE_PROMO_CODE);
    } else {
      capturePromoCode(promoParam);
    }

    if (typeof window !== 'undefined' && this.googleLoginEnabled) {
      this.googleAuthService.loadGoogleScript()
        .then(() => {
          this.isGoogleLoaded = true;
          // Defer rendering to ensure container is attached to DOM
          setTimeout(() => this.renderGoogleButton(this.i18n.lang()), 0);
        })
        .catch(() => {
          this.isGoogleLoaded = false;
        });
    }
  }

  ngAfterViewInit(): void {
    if (typeof window !== 'undefined' && this.googleAuthService.isLoaded()) {
      this.isGoogleLoaded = true;
      this.renderGoogleButton(this.i18n.lang());
    }
  }

  renderGoogleButton(lang: string): void {
    if (!this.googleBtnContainer?.nativeElement) return;
    const container = this.googleBtnContainer.nativeElement;
    const containerWidth = container.offsetWidth || 388;
    const width = Math.min(400, Math.max(200, containerWidth));

    if (typeof container.replaceChildren === 'function') {
      container.replaceChildren();
    } else {
      container.innerHTML = '';
    }

    this.googleAuthService.renderButton(
      container,
      (credential: string) => this.onGoogleCredentialSuccess(credential),
      (err: Error) => this.handleGoogleError(err),
      {
        locale: lang,
        width,
        theme: 'outline',
        text: 'continue_with',
        logo_alignment: 'center',
        click_listener: () => {
          this.errorMessage = '';
        },
      }
    );
    this.isGoogleLoaded = true;
  }

  async onGoogleCredentialSuccess(credential: string): Promise<void> {
    this.loading = true;
    this.errorMessage = '';
    this.cdr.markForCheck();

    try {
      const user = await this.authService.loginWithGoogleCredential(credential);
      await this.navigateAfterSocialLogin(user);
    } catch (err: any) {
      this.handleGoogleError(err);
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  async onGoogleLogin(): Promise<void> {
    this.loading = true;
    this.errorMessage = '';
    this.cdr.markForCheck();

    try {
      const user = await this.authService.loginWithGoogle();
      await this.navigateAfterSocialLogin(user);
    } catch (err: any) {
      this.handleGoogleError(err);
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  async onSubmit(): Promise<void> {
    if (!this.email || !this.password) return;

    this.loading = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.cdr.markForCheck();

    try {
      const user = await this.authService.login(this.email.trim(), this.password);

      if (typeof window !== 'undefined' && window.sessionStorage) {
        try {
          window.sessionStorage.removeItem('vamo_expired_session');
          window.sessionStorage.removeItem('vamo_expired_return_url');
        } catch {}
      }

      // Check if user has provider_link
      if (user.provider_link && user.provider_link.id) {
        await this.router.navigateByUrl(this.returnUrl);
      } else {
        await this.router.navigate(['/no-business']);
      }
    } catch (err: any) {
      if (this.isInvalidCredentials(err)) {
        this.errorKey = 'AUTH.INVALID_CREDENTIALS';
        this.errorParams = undefined;
      } else if (this.isTimeoutError(err)) {
        this.errorKey = 'AUTH.LOGIN_TIMEOUT';
        this.errorParams = undefined;
      } else {
        const errorInfo = this.customerErrorService.toCustomerErrorKey(err, 'auth');
        this.errorKey = errorInfo.key;
        this.errorParams = errorInfo.params;
      }
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  private isInvalidCredentials(err: any): boolean {
    if (!err) return false;
    const code = err?.errors?.[0]?.extensions?.code || err?.code;
    if (code === 'INVALID_CREDENTIALS' || code === 'INVALID_USER_CREDENTIALS') {
      return true;
    }
    const status = err?.status ?? err?.response?.status;
    if (status === 401) {
      return true;
    }
    const msg = (err?.errors?.[0]?.message || err?.message || '').toLowerCase();
    if (
      msg.includes('invalid user credentials') ||
      msg.includes('invalid credentials') ||
      msg.includes('invalid email or password')
    ) {
      return true;
    }
    return false;
  }

  private isTimeoutError(err: any): boolean {
    if (!err) return false;
    const code = err?.code;
    const msg = (err?.message || '').toLowerCase();
    return (
      code === 'LOGIN_TIMEOUT' ||
      code === 'TIMEOUT' ||
      msg.includes('timeout') ||
      err?.name === 'TimeoutError'
    );
  }

  openForgotModal(): void {
    this.forgotEmail = this.email;
    this.forgotError = '';
    this.showForgotModal = true;
    this.cdr.markForCheck();
  }

  closeForgotModal(): void {
    this.showForgotModal = false;
    this.cdr.markForCheck();
  }

  async sendPasswordReset(): Promise<void> {
    if (!this.forgotEmail) return;

    this.forgotLoading = true;
    this.forgotError = '';
    this.cdr.markForCheck();

    try {
      await this.authService.requestPasswordReset(this.forgotEmail.trim());
      this.showForgotModal = false;
      this.successKey = 'AUTH.FORGOT_PASSWORD_SUCCESS_DISPATCHED';
      this.successParams = { email: this.forgotEmail.trim() };
    } catch (err: any) {
      this.forgotErrorKey = 'AUTH.FORGOT_PASSWORD_ERROR';
      this.forgotErrorParams = undefined;
    } finally {
      this.forgotLoading = false;
      this.cdr.markForCheck();
    }
  }

  showPassword = false;

  togglePasswordVisibility(): void {
    this.showPassword = !this.showPassword;
    this.cdr.markForCheck();
  }


  private handleGoogleError(err: any): void {
    const msg = err?.message || '';
    if (msg === 'GOOGLE_POPUP_CLOSED' || msg === 'GOOGLE_CANCELLED') {
      this.errorKey = 'AUTH.GOOGLE_CANCELLED';
      this.errorParams = undefined;
      return;
    }

    if (
      msg === 'GOOGLE_SDK_UNAVAILABLE' ||
      msg === 'GOOGLE_SDK_ERROR' ||
      msg === 'GOOGLE_PROMPT_NOT_DISPLAYED' ||
      msg === 'GOOGLE_CLIENT_ID_NOT_CONFIGURED'
    ) {
      this.errorKey = 'AUTH.GOOGLE_UNAVAILABLE';
      this.errorParams = undefined;
      return;
    }

    if (msg === 'GOOGLE_TOKEN_MISSING') {
      this.errorKey = 'AUTH.GOOGLE_TOKEN_MISSING';
      this.errorParams = undefined;
      return;
    }

    this.errorKey = 'AUTH.GOOGLE_LOGIN_ERROR';
    this.errorParams = undefined;
  }

  private async navigateAfterSocialLogin(user: any): Promise<void> {
    let signupIntent: string | null = null;
    let returnUrl = this.returnUrl || '/app/overview';

    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.removeItem('vamo_expired_session');
        window.sessionStorage.removeItem('vamo_expired_return_url');

        signupIntent = window.sessionStorage.getItem('vamo_auth_signup_intent');
        window.sessionStorage.removeItem('vamo_auth_signup_intent');

        const storedReturnUrl = window.sessionStorage.getItem('vamo_auth_return_url');
        if (storedReturnUrl) {
          returnUrl = this.authService.sanitizeReturnUrl(storedReturnUrl);
        }
        window.sessionStorage.removeItem('vamo_auth_return_url');
      }
    } catch {
      // Ignore storage restrictions
    }

    returnUrl = this.authService.sanitizeReturnUrl(returnUrl);

    const hasLinkedBusiness = !!(user?.provider_link && user.provider_link.id);

    if (signupIntent === 'business' || returnUrl.includes('social=business')) {
      if (hasLinkedBusiness) {
        const dest = (returnUrl && !returnUrl.startsWith('/onboarding') && returnUrl !== '/app/listings/create')
          ? returnUrl
          : '/app/overview';
        await this.router.navigateByUrl(dest);
      } else {
        await this.router.navigate(['/onboarding'], { queryParams: { social: 'business' } });
      }
    } else {
      if (hasLinkedBusiness) {
        await this.router.navigateByUrl(returnUrl);
      } else {
        await this.router.navigate(['/no-business']);
      }
    }
  }

  private isSafeInternalUrl(url: string | null | undefined): boolean {
    if (!url || typeof url !== 'string') return false;
    if (!url.startsWith('/') || url.startsWith('//') || url.startsWith('/\\')) return false;
    if (/[\r\n\t\\]/.test(url)) return false;
    return true;
  }

  onAppleLogin(): void {
    this.loading = true;
    this.errorMessage = '';
    try {
      this.authService.loginWithProvider('apple', this.returnUrl);
    } catch (err: any) {
      this.loading = false;
      this.errorKey = appleAuthErrorKey(err);
      this.errorParams = undefined;
      this.cdr.markForCheck();
    }
  }
}
