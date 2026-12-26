import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import {
  PublicAdditionalOptionsCatalog,
  PublicBoostOptionSummary,
  StripeService,
} from '../../../core/services/stripe.service';
import { clearFirstMonthFreePromoIfSaved } from '../../../core/utils/promo-code.util';
import {
  clearSavedPlanSelection,
  emitBusinessConversionEvent,
  ensurePortalLandingAcquisitionContext,
  setSavedFeaturedPackageIntent,
} from '../../../core/utils/business-acquisition.util';

@Component({
  selector: 'app-pricing-more-options',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="pmo-shell"
      [class.pmo-shell--light]="surface === 'light'"
      [class.pmo-shell--dark]="surface === 'dark'"
      [class.pmo-shell--expanded]="expanded()"
      data-testid="pricing-more-options"
    >
      <!-- Compact Collapsible Header (Defaults to Collapsed) -->
      <button
        type="button"
        class="pmo-trigger"
        [attr.aria-expanded]="expanded()"
        [attr.aria-controls]="panelId"
        data-testid="pricing-more-options-toggle"
        (click)="toggle()"
      >
        <span class="pmo-trigger-copy">
          <strong class="pmo-trigger-heading">
            {{ 'PORTAL.MOBILE_LANDING.MORE_OPTIONS_HEADING' | translate }}
          </strong>
          <span class="pmo-trigger-sub">
            {{ 'PORTAL.MOBILE_LANDING.MORE_OPTIONS_SUB' | translate }}
          </span>
        </span>
        <span class="pmo-chevron" [class.pmo-chevron--open]="expanded()" aria-hidden="true">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </span>
      </button>

      <!-- Expandable Content Panel -->
      <div
        class="pmo-panel"
        [id]="panelId"
        [hidden]="!expanded()"
        data-testid="pricing-more-options-panel"
      >
        <!-- Lightweight Loading State (no unverified fallback prices displayed while retrieving) -->
        <div
          *ngIf="loading() && !liveCatalog()"
          class="pmo-loading"
          role="status"
          aria-live="polite"
          data-testid="more-options-loading"
        >
          <span class="pmo-spinner" aria-hidden="true"></span>
          <span>{{ 'PORTAL.MOBILE_LANDING.MORE_OPTIONS_LOADING' | translate }}</span>
        </div>

        <ng-container *ngIf="liveCatalog() as cat">
          <!-- 1. ONE-TIME EVENT (Authoritative Featured Event Package) -->
          <article class="pmo-card" data-testid="more-options-one-time-event">
            <div class="pmo-card-header">
              <span class="pmo-badge pmo-badge--one-time" data-testid="more-options-one-time-badge">
                {{ 'PORTAL.MOBILE_LANDING.ONE_TIME_BADGE' | translate }}
              </span>
              <h3 class="pmo-card-title">
                {{ 'PORTAL.MOBILE_LANDING.ONE_TIME_TITLE' | translate }}
              </h3>
              <p class="pmo-card-lead">
                {{ 'PORTAL.MOBILE_LANDING.ONE_TIME_DESC' | translate }}
              </p>
            </div>

            <p class="pmo-card-benefits">
              {{ 'PORTAL.MOBILE_LANDING.ONE_TIME_BENEFITS' | translate }}
            </p>

            <!-- Verified Active Featured Event Package Duration & Price Options (4 / 8 / 12 Weeks) -->
            <div
              *ngIf="isOneTimePurchasable()"
              class="pmo-tier-grid"
              data-testid="more-options-featured-tiers"
            >
              <div
                *ngFor="let opt of cat.featuredEventOptions"
                class="pmo-tier-tile"
                [attr.data-testid]="'more-options-featured-weeks-' + opt.weeks"
              >
                <span class="pmo-tier-duration">
                  {{ 'PORTAL.MOBILE_LANDING.ONE_TIME_WEEKS_TITLE' | translate: { weeks: opt.weeks } }}
                </span>
                <strong class="pmo-tier-price">{{ formatMoney(opt.amountMajor, opt.currency) }}</strong>
                <span class="pmo-tier-meta">
                  {{
                    (opt.months === 1
                      ? 'PORTAL.MOBILE_LANDING.ONE_TIME_MONTH_ONE'
                      : 'PORTAL.MOBILE_LANDING.ONE_TIME_MONTHS'
                    ) | translate: { months: opt.months }
                  }}
                </span>
              </div>
            </div>

            <!-- Verification Error State (Stripe or Directus settings unreachable) -->
            <div
              *ngIf="hasOneTimeVerificationError()"
              class="pmo-verify-alert"
              role="alert"
              data-testid="more-options-one-time-verify-error"
            >
              <p class="pmo-verify-msg">
                {{ 'PORTAL.MOBILE_LANDING.ONE_TIME_VERIFY_ERROR' | translate }}
              </p>
              <button
                type="button"
                class="pmo-retry-btn"
                data-testid="more-options-one-time-retry-btn"
                [disabled]="loading()"
                (click)="retryCatalog()"
              >
                <span *ngIf="loading()" class="pmo-spinner pmo-spinner--sm" aria-hidden="true"></span>
                {{ 'PORTAL.MOBILE_LANDING.MORE_OPTIONS_RETRY' | translate }}
              </button>
            </div>

            <!-- Verified Disabled / No Active Prices State -->
            <p
              *ngIf="!hasOneTimeVerificationError() && !isOneTimePurchasable()"
              class="pmo-unavailable"
              data-testid="more-options-one-time-unavailable"
              role="status"
            >
              {{ 'PORTAL.MOBILE_LANDING.ONE_TIME_UNAVAILABLE' | translate }}
            </p>

            <p class="pmo-footnote">
              {{ 'PORTAL.MOBILE_LANDING.ONE_TIME_ELIGIBILITY' | translate }}
            </p>

            <div class="pmo-actions">
              <button
                type="button"
                class="pmo-action-btn"
                data-testid="more-options-one-time-register-btn"
                [disabled]="!isOneTimePurchasable() || loading() || navigating()"
                [attr.aria-disabled]="!isOneTimePurchasable() || loading() || navigating()"
                (click)="startOneTimeEventRegistration()"
              >
                {{ 'PORTAL.MOBILE_LANDING.ONE_TIME_CTA' | translate }}
              </button>
              <button
                *ngIf="isOneTimePurchasable()"
                type="button"
                class="pmo-inline-link"
                data-testid="more-options-one-time-login-btn"
                [disabled]="loading() || navigating()"
                (click)="signInForOneTimeEvent()"
              >
                {{ 'PORTAL.MOBILE_LANDING.ONE_TIME_PARTNER_LOGIN' | translate }}
              </button>
            </div>
          </article>

          <!-- 2. BOOST YOUR VISIBILITY (Authoritative Promotional Boosts & Add-Ons) -->
          <article class="pmo-card" data-testid="more-options-boosts">
            <div class="pmo-card-header">
              <span class="pmo-badge pmo-badge--subscriber" data-testid="more-options-boosts-badge">
                {{ 'PORTAL.MOBILE_LANDING.BOOST_SECTION_BADGE' | translate }}
              </span>
              <h3 class="pmo-card-title">
                {{ 'PORTAL.MOBILE_LANDING.BOOST_SECTION_TITLE' | translate }}
              </h3>
              <p class="pmo-card-lead">
                {{ 'PORTAL.MOBILE_LANDING.BOOST_SECTION_DESC' | translate }}
              </p>
            </div>

            <!-- Verified Active Boost & Add-On Items (Isolated from Directus settings failure) -->
            <ul
              *ngIf="isBoostsPurchasable()"
              class="pmo-boost-list"
              data-testid="more-options-boost-items"
            >
              <li
                *ngFor="let boost of cat.boostOptions"
                class="pmo-boost-item"
                [attr.data-testid]="'more-options-boost-' + boost.key"
              >
                <div class="pmo-boost-top">
                  <strong class="pmo-boost-name">{{ boostTitleKey(boost) | translate }}</strong>
                  <span class="pmo-boost-price">{{ formatBoostPrice(boost) }}</span>
                </div>
                <span class="pmo-boost-meta">
                  {{ boostMetaKey(boost) | translate: { days: boost.durationDays } }}
                </span>
                <p class="pmo-boost-desc">{{ boostDescKey(boost) | translate }}</p>
              </li>
            </ul>

            <!-- Stripe Verification Error State -->
            <div
              *ngIf="hasBoostsVerificationError()"
              class="pmo-verify-alert"
              role="alert"
              data-testid="more-options-boosts-verify-error"
            >
              <p class="pmo-verify-msg">
                {{ 'PORTAL.MOBILE_LANDING.BOOST_VERIFY_ERROR' | translate }}
              </p>
              <button
                type="button"
                class="pmo-retry-btn"
                data-testid="more-options-boosts-retry-btn"
                [disabled]="loading()"
                (click)="retryCatalog()"
              >
                <span *ngIf="loading()" class="pmo-spinner pmo-spinner--sm" aria-hidden="true"></span>
                {{ 'PORTAL.MOBILE_LANDING.MORE_OPTIONS_RETRY' | translate }}
              </button>
            </div>

            <!-- Verified No Active Boost Prices State -->
            <p
              *ngIf="!hasBoostsVerificationError() && !isBoostsPurchasable()"
              class="pmo-unavailable"
              data-testid="more-options-boosts-unavailable"
              role="status"
            >
              {{ 'PORTAL.MOBILE_LANDING.BOOST_UNAVAILABLE' | translate }}
            </p>

            <p class="pmo-footnote">
              {{ 'PORTAL.MOBILE_LANDING.BOOST_ELIGIBILITY' | translate }}
            </p>

            <div class="pmo-actions">
              <button
                type="button"
                class="pmo-inline-link"
                data-testid="more-options-boosts-login-btn"
                [disabled]="!isBoostsPurchasable() || loading() || navigating()"
                [attr.aria-disabled]="!isBoostsPurchasable() || loading() || navigating()"
                (click)="signInForBoosts()"
              >
                {{ 'PORTAL.MOBILE_LANDING.BOOST_PARTNER_LOGIN' | translate }}
              </button>
            </div>
          </article>
        </ng-container>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }

      .pmo-shell {
        margin-top: 16px;
        border-radius: var(--vamo-web-radius-card, 16px);
        overflow: hidden;
        box-sizing: border-box;
        font-family: var(--vamo-web-font-sans, 'Inter', system-ui, -apple-system, sans-serif);
      }

      /* ── Light Surface (Mobile & Tablet Pricing Section) ────────── */
      .pmo-shell--light {
        background: var(--vamo-web-sand, #f8fafc);
        border: 1px solid var(--vamo-web-border-strong, #cbd5e1);
        box-shadow: var(--vamo-web-shadow-sm, 0 4px 14px rgba(15, 23, 42, 0.04));
      }

      .pmo-shell--light.pmo-shell--expanded {
        background: var(--vamo-web-surface, #ffffff);
      }

      /* ── Dark Surface (Desktop Hero Marketing Panel) ────────────── */
      .pmo-shell--dark {
        margin-top: 14px;
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.16);
        border-radius: 12px;
      }

      .pmo-shell--dark.pmo-shell--expanded {
        background: rgba(255, 255, 255, 0.055);
        border-color: rgba(255, 255, 255, 0.22);
      }

      /* ── Trigger Button ─────────────────────────────────────────── */
      .pmo-trigger {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 13px 15px;
        background: transparent;
        border: none;
        text-align: left;
        cursor: pointer;
        font-family: inherit;
        box-sizing: border-box;
        transition: background-color 0.15s ease;
      }

      .pmo-shell--light .pmo-trigger:hover {
        background: rgba(15, 23, 42, 0.025);
      }

      .pmo-shell--dark .pmo-trigger:hover {
        background: rgba(255, 255, 255, 0.04);
      }

      .pmo-trigger:focus-visible {
        outline: 2px solid var(--vamo-web-pink, #fe397f);
        outline-offset: -2px;
      }

      .pmo-trigger-copy {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }

      .pmo-trigger-heading {
        font-size: 14.5px;
        font-weight: 800;
        letter-spacing: -0.015em;
        line-height: 1.25;
      }

      .pmo-shell--light .pmo-trigger-heading {
        color: var(--vamo-web-ink, #0f172a);
      }

      .pmo-shell--dark .pmo-trigger-heading {
        color: #ffffff;
      }

      .pmo-trigger-sub {
        font-size: 12.8px;
        font-weight: 500;
        line-height: 1.35;
      }

      .pmo-shell--light .pmo-trigger-sub {
        color: var(--vamo-web-muted, #475569);
      }

      .pmo-shell--dark .pmo-trigger-sub {
        color: rgba(255, 255, 255, 0.76);
      }

      .pmo-chevron {
        width: 28px;
        height: 28px;
        border-radius: 50%;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        transition:
          transform 0.2s ease,
          background-color 0.15s ease;
      }

      .pmo-shell--light .pmo-chevron {
        background: var(--vamo-web-surface, #ffffff);
        border: 1px solid var(--vamo-web-border, #e2e8f0);
        color: var(--vamo-web-ink, #0f172a);
      }

      .pmo-shell--dark .pmo-chevron {
        background: rgba(255, 255, 255, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.16);
        color: #ffffff;
      }

      .pmo-chevron--open {
        transform: rotate(180deg);
      }

      /* ── Panel, Loading & Verification Alerts ───────────────────── */
      .pmo-panel {
        padding: 4px 14px 14px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .pmo-panel[hidden] {
        display: none !important;
      }

      .pmo-loading {
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 12px 10px;
        font-size: 13px;
        font-weight: 600;
      }

      .pmo-shell--light .pmo-loading {
        color: var(--vamo-web-muted, #475569);
      }

      .pmo-shell--dark .pmo-loading {
        color: rgba(255, 255, 255, 0.82);
      }

      .pmo-spinner {
        width: 16px;
        height: 16px;
        border-radius: 50%;
        border: 2px solid rgba(254, 57, 127, 0.24);
        border-top-color: var(--vamo-web-pink, #fe397f);
        animation: pmoSpin 0.75s linear infinite;
        flex-shrink: 0;
      }

      .pmo-spinner--sm {
        width: 13px;
        height: 13px;
      }

      @keyframes pmoSpin {
        to {
          transform: rotate(360deg);
        }
      }

      .pmo-verify-alert {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px 12px;
        padding: 10px 12px;
        border-radius: 10px;
        box-sizing: border-box;
      }

      .pmo-shell--light .pmo-verify-alert {
        background: #fff7ed;
        border: 1px solid #fed7aa;
        color: #9a3412;
      }

      .pmo-shell--dark .pmo-verify-alert {
        background: rgba(251, 146, 60, 0.14);
        border: 1px solid rgba(251, 146, 60, 0.35);
        color: #fed7aa;
      }

      .pmo-verify-msg {
        margin: 0;
        font-size: 12.2px;
        font-weight: 600;
        line-height: 1.4;
        flex: 1 1 180px;
      }

      .pmo-retry-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 12px;
        border-radius: 999px;
        font-family: inherit;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
        flex-shrink: 0;
      }

      .pmo-shell--light .pmo-retry-btn {
        background: #ffffff;
        border: 1px solid #fdba74;
        color: #9a3412;
      }

      .pmo-shell--dark .pmo-retry-btn {
        background: rgba(255, 255, 255, 0.1);
        border: 1px solid rgba(255, 255, 255, 0.25);
        color: #ffffff;
      }

      .pmo-retry-btn:disabled {
        opacity: 0.6;
        cursor: not-allowed;
      }

      /* ── Option Cards ───────────────────────────────────────────── */
      .pmo-card {
        border-radius: var(--vamo-web-radius-md, 13px);
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
        box-sizing: border-box;
      }

      .pmo-shell--light .pmo-card {
        background: var(--vamo-web-sand, #f8fafc);
        border: 1px solid var(--vamo-web-border, #e2e8f0);
      }

      .pmo-shell--dark .pmo-card {
        background: rgba(9, 13, 22, 0.55);
        border: 1px solid rgba(255, 255, 255, 0.13);
      }

      .pmo-card-header {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
      }

      .pmo-badge {
        display: inline-flex;
        align-items: center;
        padding: 2px 9px;
        border-radius: 999px;
        font-size: 10.5px;
        font-weight: 800;
        letter-spacing: 0.04em;
        text-transform: uppercase;
      }

      .pmo-shell--light .pmo-badge--one-time {
        background: rgba(254, 57, 127, 0.1);
        border: 1px solid rgba(254, 57, 127, 0.28);
        color: #be185d;
      }

      .pmo-shell--dark .pmo-badge--one-time {
        background: rgba(254, 57, 127, 0.18);
        border: 1px solid rgba(254, 57, 127, 0.42);
        color: #ff80b5;
      }

      .pmo-shell--light .pmo-badge--subscriber {
        background: rgba(13, 148, 136, 0.1);
        border: 1px solid rgba(13, 148, 136, 0.26);
        color: #0f766e;
      }

      .pmo-shell--dark .pmo-badge--subscriber {
        background: rgba(45, 212, 191, 0.14);
        border: 1px solid rgba(45, 212, 191, 0.34);
        color: #5eead4;
      }

      .pmo-card-title {
        font-size: 16px;
        font-weight: 800;
        letter-spacing: -0.015em;
        margin: 2px 0 0;
        line-height: 1.25;
      }

      .pmo-shell--light .pmo-card-title {
        color: var(--vamo-web-ink, #0f172a);
      }

      .pmo-shell--dark .pmo-card-title {
        color: #ffffff;
      }

      .pmo-card-lead {
        font-size: 13.2px;
        line-height: 1.45;
        margin: 0;
        font-weight: 500;
      }

      .pmo-shell--light .pmo-card-lead {
        color: var(--vamo-web-ink-soft, #334155);
      }

      .pmo-shell--dark .pmo-card-lead {
        color: rgba(255, 255, 255, 0.86);
      }

      .pmo-card-benefits {
        font-size: 12.4px;
        line-height: 1.45;
        margin: 0;
      }

      .pmo-shell--light .pmo-card-benefits {
        color: var(--vamo-web-muted, #475569);
      }

      .pmo-shell--dark .pmo-card-benefits {
        color: rgba(255, 255, 255, 0.74);
      }

      /* ── One-Time Event Duration Tiles ──────────────────────────── */
      .pmo-tier-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 8px;
      }

      @media (max-width: 389px) {
        .pmo-tier-grid {
          grid-template-columns: 1fr;
        }
      }

      .pmo-tier-tile {
        padding: 9px 10px;
        border-radius: 10px;
        display: flex;
        flex-direction: column;
        gap: 2px;
        box-sizing: border-box;
      }

      .pmo-shell--light .pmo-tier-tile {
        background: var(--vamo-web-surface, #ffffff);
        border: 1px solid var(--vamo-web-border, #e2e8f0);
      }

      .pmo-shell--dark .pmo-tier-tile {
        background: rgba(255, 255, 255, 0.05);
        border: 1px solid rgba(255, 255, 255, 0.14);
      }

      .pmo-tier-duration {
        font-size: 11.8px;
        font-weight: 700;
        line-height: 1.25;
      }

      .pmo-shell--light .pmo-tier-duration {
        color: var(--vamo-web-ink-soft, #334155);
      }

      .pmo-shell--dark .pmo-tier-duration {
        color: rgba(255, 255, 255, 0.85);
      }

      .pmo-tier-price {
        font-size: 16px;
        font-weight: 800;
        letter-spacing: -0.02em;
        line-height: 1.2;
      }

      .pmo-shell--light .pmo-tier-price {
        color: var(--vamo-web-ink, #0f172a);
      }

      .pmo-shell--dark .pmo-tier-price {
        color: #f879bc;
      }

      .pmo-tier-meta {
        font-size: 11px;
        line-height: 1.25;
      }

      .pmo-shell--light .pmo-tier-meta {
        color: var(--vamo-web-subtle, #64748b);
      }

      .pmo-shell--dark .pmo-tier-meta {
        color: rgba(255, 255, 255, 0.68);
      }

      /* ── Promotional Boost Items ────────────────────────────────── */
      .pmo-boost-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .pmo-boost-item {
        padding: 10px 11px;
        border-radius: 10px;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .pmo-shell--light .pmo-boost-item {
        background: var(--vamo-web-surface, #ffffff);
        border: 1px solid var(--vamo-web-border, #e2e8f0);
      }

      .pmo-shell--dark .pmo-boost-item {
        background: rgba(255, 255, 255, 0.05);
        border: 1px solid rgba(255, 255, 255, 0.14);
      }

      .pmo-boost-top {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
      }

      .pmo-boost-name {
        font-size: 13.5px;
        font-weight: 700;
      }

      .pmo-shell--light .pmo-boost-name {
        color: var(--vamo-web-ink, #0f172a);
      }

      .pmo-shell--dark .pmo-boost-name {
        color: #ffffff;
      }

      .pmo-boost-price {
        font-size: 14px;
        font-weight: 800;
        white-space: nowrap;
      }

      .pmo-shell--light .pmo-boost-price {
        color: var(--vamo-web-ink, #0f172a);
      }

      .pmo-shell--dark .pmo-boost-price {
        color: #f879bc;
      }

      .pmo-boost-meta {
        font-size: 11.4px;
        font-weight: 600;
      }

      .pmo-shell--light .pmo-boost-meta {
        color: #0f766e;
      }

      .pmo-shell--dark .pmo-boost-meta {
        color: #5eead4;
      }

      .pmo-boost-desc {
        font-size: 12px;
        line-height: 1.42;
        margin: 2px 0 0;
      }

      .pmo-shell--light .pmo-boost-desc {
        color: var(--vamo-web-muted, #475569);
      }

      .pmo-shell--dark .pmo-boost-desc {
        color: rgba(255, 255, 255, 0.74);
      }

      /* ── Footnotes & Secondary Actions ──────────────────────────── */
      .pmo-footnote {
        font-size: 11.5px;
        line-height: 1.42;
        margin: 0;
      }

      .pmo-shell--light .pmo-footnote {
        color: var(--vamo-web-subtle, #64748b);
      }

      .pmo-shell--dark .pmo-footnote {
        color: rgba(255, 255, 255, 0.66);
      }

      .pmo-unavailable {
        font-size: 12px;
        font-weight: 600;
        margin: 0;
        padding: 8px 10px;
        border-radius: 8px;
      }

      .pmo-shell--light .pmo-unavailable {
        background: #f1f5f9;
        color: #475569;
      }

      .pmo-shell--dark .pmo-unavailable {
        background: rgba(255, 255, 255, 0.07);
        color: rgba(255, 255, 255, 0.8);
      }

      .pmo-actions {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 7px;
        margin-top: 2px;
      }

      .pmo-action-btn {
        width: 100%;
        min-height: 40px;
        padding: 8px 14px;
        border-radius: var(--vamo-web-radius-pill, 999px);
        font-family: inherit;
        font-size: 13.2px;
        font-weight: 700;
        cursor: pointer;
        transition:
          background-color 0.15s ease,
          border-color 0.15s ease,
          color 0.15s ease,
          opacity 0.15s ease;
      }

      .pmo-shell--light .pmo-action-btn {
        background: var(--vamo-web-surface, #ffffff);
        border: 1.5px solid var(--vamo-web-pink, #fe397f);
        color: var(--vamo-web-pink, #fe397f);
      }

      .pmo-shell--light .pmo-action-btn:hover:not(:disabled) {
        background: #fff1f7;
      }

      .pmo-shell--dark .pmo-action-btn {
        background: rgba(254, 57, 127, 0.16);
        border: 1.5px solid rgba(254, 57, 127, 0.65);
        color: #ffffff;
      }

      .pmo-shell--dark .pmo-action-btn:hover:not(:disabled) {
        background: rgba(254, 57, 127, 0.28);
      }

      .pmo-action-btn:disabled {
        opacity: 0.48;
        cursor: not-allowed;
      }

      .pmo-inline-link {
        background: transparent;
        border: none;
        padding: 2px 0;
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 700;
        cursor: pointer;
        text-align: left;
        text-decoration: none;
      }

      .pmo-shell--light .pmo-inline-link {
        color: var(--vamo-web-pink, #fe397f);
      }

      .pmo-shell--dark .pmo-inline-link {
        color: #ff80b5;
      }

      .pmo-inline-link:hover:not(:disabled) {
        text-decoration: underline;
      }

      .pmo-inline-link:disabled {
        opacity: 0.48;
        cursor: not-allowed;
      }
    `,
  ],
})
export class PricingMoreOptionsComponent {
  private readonly stripeService = inject(StripeService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly i18n = inject(I18nService);

  @Input() surface: 'light' | 'dark' = 'light';
  @Output() expandedChange = new EventEmitter<boolean>();

  readonly expanded = signal<boolean>(false);
  readonly loading = signal<boolean>(false);
  readonly navigating = signal<boolean>(false);
  readonly liveCatalog = signal<PublicAdditionalOptionsCatalog | null>(null);

  readonly hasOneTimeVerificationError = computed<boolean>(() => {
    const cat = this.liveCatalog();
    if (!cat) return false;
    return !cat.stripeVerified || !cat.settingsVerified;
  });

  readonly isOneTimePurchasable = computed<boolean>(() => {
    const cat = this.liveCatalog();
    if (!cat) return false;
    return (
      cat.stripeVerified &&
      cat.settingsVerified &&
      cat.featuredPackageEnabled &&
      cat.featuredEventOptions.length > 0
    );
  });

  readonly hasBoostsVerificationError = computed<boolean>(() => {
    const cat = this.liveCatalog();
    if (!cat) return false;
    return !cat.stripeVerified;
  });

  readonly isBoostsPurchasable = computed<boolean>(() => {
    const cat = this.liveCatalog();
    if (!cat) return false;
    return cat.stripeVerified && cat.boostOptions.length > 0;
  });

  private expandTracked = false;

  get panelId(): string {
    return this.surface === 'light'
      ? 'mobile-pricing-more-options-panel'
      : 'desktop-pricing-more-options-panel';
  }

  toggle(): void {
    const next = !this.expanded();
    this.expanded.set(next);
    this.expandedChange.emit(next);

    if (next) {
      if (!this.expandTracked) {
        this.expandTracked = true;
        emitBusinessConversionEvent('business_more_options_expand', {
          target_id: `more_options_toggle_${this.surface}`,
          lang: this.i18n.lang(),
          page_path: '/',
          allowWithoutPriorContext: true,
        });
      }
      if (!this.liveCatalog()) {
        void this.loadCatalog();
      }
    }
  }

  async retryCatalog(): Promise<void> {
    await this.loadCatalog();
  }

  async loadCatalog(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);

    if (typeof this.stripeService?.getPublicAdditionalOptionsCatalog !== 'function') {
      this.liveCatalog.set({
        stripeVerified: false,
        settingsVerified: false,
        featuredPackageEnabled: false,
        featuredEventOptions: [],
        boostOptions: [],
      });
      this.loading.set(false);
      return;
    }

    try {
      const resolved = await this.stripeService.getPublicAdditionalOptionsCatalog();
      this.liveCatalog.set(
        resolved ?? {
          stripeVerified: false,
          settingsVerified: false,
          featuredPackageEnabled: false,
          featuredEventOptions: [],
          boostOptions: [],
        },
      );
    } catch {
      this.liveCatalog.set({
        stripeVerified: false,
        settingsVerified: false,
        featuredPackageEnabled: false,
        featuredEventOptions: [],
        boostOptions: [],
      });
    } finally {
      this.loading.set(false);
    }
  }

  formatMoney(amountMajor: number, currency: string = 'usd'): string {
    const upper = (currency || 'usd').toUpperCase();
    const formatted = Number.isInteger(amountMajor) ? String(amountMajor) : amountMajor.toFixed(2);
    return upper === 'USD' ? `$${formatted}` : `${formatted} ${upper}`;
  }

  formatBoostPrice(boost: PublicBoostOptionSummary): string {
    this.i18n.lang();
    const base = this.formatMoney(boost.amountMajor, boost.currency);
    if (boost.billingUnit === 'week') {
      return `${base}${this.i18n.t('PORTAL.MOBILE_LANDING.BOOST_PER_WEEK_UNIT')}`;
    }
    return base;
  }

  boostTitleKey(boost: PublicBoostOptionSummary): string {
    if (boost.key === 'main_banner') return 'PORTAL.MOBILE_LANDING.BOOST_MAIN_BANNER_TITLE';
    if (boost.key === 'whats_hot') return 'PORTAL.MOBILE_LANDING.BOOST_WHATS_HOT_TITLE';
    return 'PORTAL.MOBILE_LANDING.BOOST_SINGLE_POST_TITLE';
  }

  boostMetaKey(boost: PublicBoostOptionSummary): string {
    if (boost.key === 'main_banner') return 'PORTAL.MOBILE_LANDING.BOOST_MAIN_BANNER_META';
    if (boost.key === 'whats_hot') return 'PORTAL.MOBILE_LANDING.BOOST_WHATS_HOT_META';
    return 'PORTAL.MOBILE_LANDING.BOOST_SINGLE_POST_META';
  }

  boostDescKey(boost: PublicBoostOptionSummary): string {
    if (boost.key === 'main_banner') return 'PORTAL.MOBILE_LANDING.BOOST_MAIN_BANNER_DESC';
    if (boost.key === 'whats_hot') return 'PORTAL.MOBILE_LANDING.BOOST_WHATS_HOT_DESC';
    return 'PORTAL.MOBILE_LANDING.BOOST_SINGLE_POST_DESC';
  }

  private buildNonPromoPreservedParams(): Record<string, string> {
    const raw = { ...(this.route.snapshot?.queryParams || {}) } as Record<string, unknown>;
    const cleaned: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (k === 'promo' || k === 'offer' || k === 'plan' || k === 'returnUrl') {
        continue;
      }
      if (typeof v === 'string' && v.trim()) {
        cleaned[k] = v.trim();
      }
    }
    cleaned['lang'] = this.i18n.lang();
    return cleaned;
  }

  async startOneTimeEventRegistration(): Promise<void> {
    if (!this.isOneTimePurchasable() || this.loading() || this.navigating()) {
      return;
    }
    this.navigating.set(true);
    try {
      // Safeguard: never apply first-month-free subscription offer (`Vamo_go`) to one-time event purchases
      clearFirstMonthFreePromoIfSaved();
      clearSavedPlanSelection();
      setSavedFeaturedPackageIntent(true);
      ensurePortalLandingAcquisitionContext(
        this.surface === 'light' ? 'portal_mobile_landing' : 'portal_desktop_landing',
        this.i18n.lang(),
      );

      emitBusinessConversionEvent('business_one_time_event_click', {
        target_id: `one_time_event_register_${this.surface}`,
        lang: this.i18n.lang(),
        page_path: '/',
        allowWithoutPriorContext: true,
      });

      const nextParams = {
        ...this.buildNonPromoPreservedParams(),
        package: 'featured',
      };

      await this.router.navigate(['/register'], {
        queryParams: nextParams,
      });
    } finally {
      this.navigating.set(false);
    }
  }

  async signInForOneTimeEvent(): Promise<void> {
    if (!this.isOneTimePurchasable() || this.loading() || this.navigating()) {
      return;
    }
    this.navigating.set(true);
    try {
      clearFirstMonthFreePromoIfSaved();
      clearSavedPlanSelection();

      emitBusinessConversionEvent('business_one_time_event_click', {
        target_id: `one_time_event_login_${this.surface}`,
        lang: this.i18n.lang(),
        page_path: '/',
        allowWithoutPriorContext: true,
      });

      const nextParams = {
        ...this.buildNonPromoPreservedParams(),
        returnUrl: '/app/billing?package=featured',
      };

      await this.router.navigate(['/login'], {
        queryParams: nextParams,
      });
    } finally {
      this.navigating.set(false);
    }
  }

  async signInForBoosts(): Promise<void> {
    if (!this.isBoostsPurchasable() || this.loading() || this.navigating()) {
      return;
    }
    this.navigating.set(true);
    try {
      clearFirstMonthFreePromoIfSaved();

      emitBusinessConversionEvent('business_boost_login_click', {
        target_id: `boost_partner_login_${this.surface}`,
        lang: this.i18n.lang(),
        page_path: '/',
        allowWithoutPriorContext: true,
      });

      const nextParams = {
        ...this.buildNonPromoPreservedParams(),
        returnUrl: '/app/promotions',
      };

      await this.router.navigate(['/login'], {
        queryParams: nextParams,
      });
    } finally {
      this.navigating.set(false);
    }
  }
}
