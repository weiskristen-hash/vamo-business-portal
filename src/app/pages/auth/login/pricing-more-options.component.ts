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
import { readItems } from '@directus/sdk';
import { directusClient } from '../../../core/directus/directus-client';
import { runtimeConfig } from '../../../core/config/runtime-config';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { StripeAddonPlan, StripeService } from '../../../core/services/stripe.service';
import {
  emitBusinessConversionEvent,
  ensurePortalLandingAcquisitionContext,
} from '../../../core/utils/business-acquisition.util';

export type PublicBoostOptionKey = 'main_banner' | 'whats_hot' | 'single_post';

export interface PublicFeaturedEventOptionSummary {
  months: 1 | 2 | 3;
  weeks: 4 | 8 | 12;
  priceId: string | null;
  amountCents: number;
  amountMajor: number;
  currency: string;
}

export interface PublicBoostOptionSummary {
  key: PublicBoostOptionKey;
  priceId: string | null;
  amountCents: number;
  amountMajor: number;
  currency: string;
  durationDays: number;
  billingUnit: 'week' | 'one_time';
}

export interface PublicAdditionalOptionsCatalog {
  featuredPackageEnabled: boolean;
  featuredEventOptions: PublicFeaturedEventOptionSummary[];
  boostOptions: PublicBoostOptionSummary[];
}

const EXISTING_FEATURED_EVENT_BASELINES: readonly {
  months: 1 | 2 | 3;
  weeks: 4 | 8 | 12;
  amountCents: number;
  currency: string;
}[] = [
  { months: 1, weeks: 4, amountCents: 9900, currency: 'usd' },
  { months: 2, weeks: 8, amountCents: 19800, currency: 'usd' },
  { months: 3, weeks: 12, amountCents: 29700, currency: 'usd' },
] as const;

const EXISTING_BOOST_BASELINES: readonly {
  key: PublicBoostOptionKey;
  amountCents: number;
  currency: string;
  durationDays: number;
  billingUnit: 'week' | 'one_time';
}[] = [
  { key: 'main_banner', amountCents: 3000, currency: 'usd', durationDays: 7, billingUnit: 'week' },
  { key: 'whats_hot', amountCents: 1500, currency: 'usd', durationDays: 7, billingUnit: 'week' },
  { key: 'single_post', amountCents: 2000, currency: 'usd', durationDays: 30, billingUnit: 'one_time' },
] as const;

function normalizeCatalogName(raw: unknown): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/[\u2018\u2019'`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Resolves public One-Time Event and Promotional Boost / Add-On summaries from the
 * existing pricing source (`STRIPE_GET_ADDON_PRICES_FLOW` / `StripeService.getAddonPrices()`
 * and Directus `settings.featured_package_enabled`), paired with existing baseline prices
 * prior to hydration or when offline (matching `getPublicSubscriptionPlans()`).
 */
export function resolvePublicAdditionalOptionsCatalog(
  rawFlowPrices?: readonly any[] | null,
  addonPlans?: readonly StripeAddonPlan[] | null,
  featuredPackageEnabled: boolean = true,
): PublicAdditionalOptionsCatalog {
  const activeFlowPrices = Array.isArray(rawFlowPrices)
    ? rawFlowPrices.filter(
        (p) =>
          p &&
          p.active !== false &&
          typeof p.unit_amount === 'number' &&
          p.unit_amount > 0 &&
          !p.recurring,
      )
    : [];

  const featuredEventOptions: PublicFeaturedEventOptionSummary[] = EXISTING_FEATURED_EVENT_BASELINES.map(
    (base) => {
      const live = activeFlowPrices.find(
        (p) =>
          p.metadata?.vamo_package === 'featured_event' &&
          Number(p.metadata?.weeks) === base.weeks,
      );
      const amountCents = live?.unit_amount ?? base.amountCents;
      return {
        months: base.months,
        weeks: base.weeks,
        priceId: typeof live?.id === 'string' ? live.id : null,
        amountCents,
        amountMajor: Math.round(amountCents) / 100,
        currency: String(live?.currency || base.currency).toLowerCase(),
      };
    },
  );

  const validAddons = Array.isArray(addonPlans)
    ? addonPlans.filter((p) => p && typeof p.amount === 'number' && p.amount > 0)
    : [];
  const nonPackageFlowPrices = activeFlowPrices.filter((p) => !p.metadata?.vamo_package);

  const boostOptions: PublicBoostOptionSummary[] = EXISTING_BOOST_BASELINES.map((base) => {
    const matchName = (rawName: unknown): boolean => {
      const norm = normalizeCatalogName(rawName);
      if (base.key === 'main_banner') return norm.includes('main banner');
      if (base.key === 'whats_hot') return norm.includes('whats hot');
      return norm.includes('single') || norm.includes('post');
    };

    const fromAddonService = validAddons.find(
      (p) => matchName(p.productName) || matchName(p.name),
    );
    const fromFlow = nonPackageFlowPrices.find((p) =>
      matchName(p.product?.name ?? p.name ?? p.productName ?? ''),
    );

    const amountCents = fromAddonService?.amount ?? fromFlow?.unit_amount ?? base.amountCents;
    const priceId =
      (typeof fromAddonService?.id === 'string' ? fromAddonService.id : null) ??
      (typeof fromFlow?.id === 'string' ? fromFlow.id : null);
    const currency = String(
      fromAddonService?.currency || fromFlow?.currency || base.currency,
    ).toLowerCase();

    return {
      key: base.key,
      priceId,
      amountCents,
      amountMajor: Math.round(amountCents) / 100,
      currency,
      durationDays: base.durationDays,
      billingUnit: base.billingUnit,
    };
  });

  return {
    featuredPackageEnabled,
    featuredEventOptions,
    boostOptions,
  };
}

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
        <!-- 1. ONE-TIME EVENT -->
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

          <div
            *ngIf="catalog().featuredPackageEnabled"
            class="pmo-tier-grid"
            data-testid="more-options-featured-tiers"
          >
            <div
              *ngFor="let opt of catalog().featuredEventOptions"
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

          <p
            *ngIf="!catalog().featuredPackageEnabled"
            class="pmo-unavailable"
            data-testid="more-options-one-time-unavailable"
          >
            {{ 'PORTAL.MOBILE_LANDING.ONE_TIME_UNAVAILABLE' | translate }}
          </p>

          <p class="pmo-footnote">
            {{ 'PORTAL.MOBILE_LANDING.ONE_TIME_ELIGIBILITY' | translate }}
          </p>

          <div class="pmo-actions" *ngIf="catalog().featuredPackageEnabled">
            <button
              type="button"
              class="pmo-action-btn"
              data-testid="more-options-one-time-register-btn"
              (click)="startOneTimeEventRegistration()"
            >
              {{ 'PORTAL.MOBILE_LANDING.ONE_TIME_CTA' | translate }}
            </button>
            <button
              type="button"
              class="pmo-inline-link"
              data-testid="more-options-one-time-login-btn"
              (click)="signInForOneTimeEvent()"
            >
              {{ 'PORTAL.MOBILE_LANDING.ONE_TIME_PARTNER_LOGIN' | translate }}
            </button>
          </div>
        </article>

        <!-- 2. BOOST YOUR VISIBILITY -->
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

          <ul class="pmo-boost-list" data-testid="more-options-boost-items">
            <li
              *ngFor="let boost of catalog().boostOptions"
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

          <p class="pmo-footnote">
            {{ 'PORTAL.MOBILE_LANDING.BOOST_ELIGIBILITY' | translate }}
          </p>

          <div class="pmo-actions">
            <button
              type="button"
              class="pmo-inline-link"
              data-testid="more-options-boosts-login-btn"
              (click)="signInForBoosts()"
            >
              {{ 'PORTAL.MOBILE_LANDING.BOOST_PARTNER_LOGIN' | translate }}
            </button>
          </div>
        </article>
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

      /* ── Panel ──────────────────────────────────────────────────── */
      .pmo-panel {
        padding: 4px 14px 14px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .pmo-panel[hidden] {
        display: none !important;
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
          color 0.15s ease;
      }

      .pmo-shell--light .pmo-action-btn {
        background: var(--vamo-web-surface, #ffffff);
        border: 1.5px solid var(--vamo-web-pink, #fe397f);
        color: var(--vamo-web-pink, #fe397f);
      }

      .pmo-shell--light .pmo-action-btn:hover {
        background: #fff1f7;
      }

      .pmo-shell--dark .pmo-action-btn {
        background: rgba(254, 57, 127, 0.16);
        border: 1.5px solid rgba(254, 57, 127, 0.65);
        color: #ffffff;
      }

      .pmo-shell--dark .pmo-action-btn:hover {
        background: rgba(254, 57, 127, 0.28);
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

      .pmo-inline-link:hover {
        text-decoration: underline;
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
  readonly liveCatalog = signal<PublicAdditionalOptionsCatalog | null>(null);
  readonly catalog = computed<PublicAdditionalOptionsCatalog>(
    () => this.liveCatalog() ?? resolvePublicAdditionalOptionsCatalog(null, null, true),
  );

  private catalogRequested = false;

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
      void this.loadLiveCatalogOnce();
    }
  }

  async loadLiveCatalogOnce(): Promise<void> {
    if (this.catalogRequested) return;
    this.catalogRequested = true;

    try {
      const flowId = runtimeConfig.stripeGetAddonPricesFlow;
      const baseUrl = (runtimeConfig.directusUrl || '').replace(/\/+$/, '');
      const [rawFlowPrices, addonPlans, enabledFlag] = await Promise.all([
        flowId && baseUrl && typeof fetch === 'function'
          ? fetch(`${baseUrl}/flows/trigger/${flowId}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: '{}',
            })
              .then((res) => (res.ok ? res.json() : null))
              .then((json) => {
                const body = json?.data ?? json;
                return Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : null;
              })
              .catch(() => null)
          : Promise.resolve(null),
        typeof this.stripeService?.getAddonPrices === 'function'
          ? this.stripeService.getAddonPrices().catch(() => null)
          : Promise.resolve(null),
        directusClient
          .request(
            readItems('settings' as any, {
              limit: 1,
              fields: ['featured_package_enabled'],
              sort: ['id'],
            } as any),
          )
          .then((result: any) => {
            const row: any = Array.isArray(result) ? result[0] : result;
            return typeof row?.featured_package_enabled === 'boolean'
              ? row.featured_package_enabled
              : true;
          })
          .catch(() => true),
      ]);

      this.liveCatalog.set(
        resolvePublicAdditionalOptionsCatalog(rawFlowPrices, addonPlans, enabledFlag),
      );
    } catch {
      // Keep existing baseline prices prior to hydration or when offline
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

  private buildPreservedParams(): Record<string, string> {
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
    ensurePortalLandingAcquisitionContext(
      this.surface === 'light' ? 'portal_mobile_landing' : 'portal_desktop_landing',
      this.i18n.lang(),
    );

    emitBusinessConversionEvent('business_plan_link_click', {
      target_id: `one_time_event_register_${this.surface}`,
      lang: this.i18n.lang(),
      page_path: '/',
      allowWithoutPriorContext: true,
    });

    await this.router.navigate(['/register'], {
      queryParams: this.buildPreservedParams(),
    });
  }

  async signInForOneTimeEvent(): Promise<void> {
    emitBusinessConversionEvent('business_login_click', {
      target_id: `one_time_event_login_${this.surface}`,
      lang: this.i18n.lang(),
      page_path: '/',
      allowWithoutPriorContext: true,
    });

    await this.router.navigate(['/login'], {
      queryParams: {
        ...this.buildPreservedParams(),
        returnUrl: '/app/billing?package=featured',
      },
    });
  }

  async signInForBoosts(): Promise<void> {
    emitBusinessConversionEvent('business_login_click', {
      target_id: `boost_partner_login_${this.surface}`,
      lang: this.i18n.lang(),
      page_path: '/',
      allowWithoutPriorContext: true,
    });

    await this.router.navigate(['/login'], {
      queryParams: {
        ...this.buildPreservedParams(),
        returnUrl: '/app/promotions',
      },
    });
  }
}
