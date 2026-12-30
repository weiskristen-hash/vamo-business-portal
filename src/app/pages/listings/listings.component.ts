import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Component, OnInit, inject, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router, ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';
import { PublishingAccessService } from '../../core/services/publishing-access.service';
import { BusinessService } from '../../core/services/business.service';
import { StripeService } from '../../core/services/stripe.service';
import { CustomerErrorService } from '../../core/services/customer-error.service';
import { VamoEvent, EVENT_CATEGORIES, EventCategory } from '../../core/models/event.model';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import {
  getEventCoverImageUrl,
  isEventActive,
  isEventPast,
  getEventStatusBadge,
  formatEventSchedule,
  formatEventTimeWindow,
  calculateSharedEventStats,
  canEditEvent,
  validateEventForPublish,
  formatEventPriceUnitSuffix,
  getPublicEventUrl,
} from '../../core/utils/event-display.util';
import { FitImageComponent } from '../../shared/components/fit-image/fit-image.component';

@Component({
  selector: 'app-listings',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, TranslatePipe, FitImageComponent],
  template: `
    <div class="listings-page">
      <!-- Page Header -->
      <header class="page-header">
        <div class="header-content">
          <div class="header-titles">
            <h1 class="page-title">{{ 'PORTAL.LISTINGS.TITLE' | translate }}</h1>
            <p class="page-subtitle">
              {{ 'PORTAL.LISTINGS.SUBTITLE' | translate }}
            </p>
          </div>
          <div class="header-actions">
            <button
              type="button"
              class="btn btn-secondary refresh-btn"
              [disabled]="loading"
              (click)="loadEvents()"
              [title]="'PORTAL.LISTINGS.REFRESH_TITLE' | translate"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M23 4v6h-6"></path>
                <path d="M1 20v-6h6"></path>
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
              </svg>
              <span>{{ 'PORTAL.LISTINGS.REFRESH_BTN' | translate }}</span>
            </button>
            <a routerLink="/app/listings/create" class="btn btn-primary create-btn">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="16"></line>
                <line x1="8" y1="12" x2="16" y2="12"></line>
              </svg>
              <span>{{ 'PORTAL.LISTINGS.CREATE_BTN' | translate }}</span>
            </a>
          </div>
        </div>

        <!-- Success Toast / Notification -->
        <div *ngIf="actionSuccessMessage" class="alert alert-success alert-dismissible" role="status">
          <div class="alert-icon">✓</div>
          <div class="alert-message">{{ actionSuccessMessage }}</div>
          <button type="button" class="alert-close" (click)="actionSuccessMessage = null" [attr.aria-label]="'PORTAL.LISTINGS.DISMISS_ALERT' | translate">✕</button>
        </div>

        <!-- Error Banner -->
        <div *ngIf="error" class="alert alert-danger" role="alert">
          <div class="alert-icon">⚠️</div>
          <div class="alert-message">{{ error }}</div>
          <button type="button" class="btn btn-sm btn-ghost" (click)="loadEvents()">{{ 'PORTAL.COMMON.RETRY' | translate }}</button>
        </div>

        <!-- Metrics Overview Bar -->
        <div class="metrics-row">
          <div class="metric-card metric-success" (click)="setStatusFilter('active')" [class.active-metric]="statusFilter === 'active'">
            <div class="metric-label">{{ 'PORTAL.LISTINGS.METRICS.ACTIVE' | translate }}</div>
            <div class="metric-value">{{ stats.active }}</div>
          </div>
          <div class="metric-card metric-warning" (click)="setStatusFilter('draft')" [class.active-metric]="statusFilter === 'draft'">
            <div class="metric-label">{{ 'PORTAL.LISTINGS.METRICS.DRAFTS' | translate }}</div>
            <div class="metric-value">{{ stats.draft }}</div>
          </div>
          <div class="metric-card metric-neutral" (click)="setStatusFilter('past')" [class.active-metric]="statusFilter === 'past'">
            <div class="metric-label">{{ 'PORTAL.LISTINGS.METRICS.PAST' | translate }}</div>
            <div class="metric-value">{{ stats.past }}</div>
          </div>
        </div>
      </header>

      <!-- Filter & Search Toolbar -->
      <section class="toolbar-section card card-flat">
        <div class="search-box">
          <svg class="search-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            type="search"
            class="form-control search-input"
            [placeholder]="'PORTAL.LISTINGS.SEARCH_PLACEHOLDER' | translate"
            [(ngModel)]="searchQuery"
            (ngModelChange)="applyFilters()"
            [attr.aria-label]="'PORTAL.LISTINGS.SEARCH_ARIA' | translate"
          />
          <button *ngIf="searchQuery" type="button" class="search-clear" (click)="clearSearch()">✕</button>
        </div>

        <div class="filter-controls">
          <!-- Status Pill Tabs -->
          <div class="filter-tabs" role="tablist" [attr.aria-label]="'PORTAL.LISTINGS.STATUS_FILTERS_ARIA' | translate">
            <button
              type="button"
              role="tab"
              class="filter-tab"
              [class.active]="statusFilter === 'active'"
              [attr.aria-selected]="statusFilter === 'active'"
              (click)="setStatusFilter('active')"
            >
              {{ 'PORTAL.LISTINGS.FILTER_ACTIVE' | translate }} ({{ stats.active }})
            </button>
            <button
              type="button"
              role="tab"
              class="filter-tab"
              [class.active]="statusFilter === 'draft'"
              [attr.aria-selected]="statusFilter === 'draft'"
              (click)="setStatusFilter('draft')"
            >
              {{ 'PORTAL.LISTINGS.FILTER_DRAFTS' | translate }} ({{ stats.draft }})
            </button>
            <button
              type="button"
              role="tab"
              class="filter-tab"
              [class.active]="statusFilter === 'past'"
              [attr.aria-selected]="statusFilter === 'past'"
              (click)="setStatusFilter('past')"
            >
              {{ 'PORTAL.LISTINGS.FILTER_PAST' | translate }} ({{ stats.past }})
            </button>
          </div>

          <div class="select-filters">
            <!-- Category Filter Dropdown -->
            <select
              class="form-select filter-select"
              [(ngModel)]="categoryFilter"
              (ngModelChange)="applyFilters()"
              [attr.aria-label]="'PORTAL.LISTINGS.CATEGORY_FILTER_ARIA' | translate"
            >
              <option value="all">{{ 'PORTAL.LISTINGS.ALL_CATEGORIES' | translate }}</option>
              <option *ngFor="let cat of categories" [value]="cat.value">
                {{ 'CATEGORIES.' + cat.value.toUpperCase() | translate }}
              </option>
            </select>

            <!-- Mode Filter Dropdown -->
            <select
              class="form-select filter-select"
              [(ngModel)]="modeFilter"
              (ngModelChange)="applyFilters()"
              [attr.aria-label]="'PORTAL.LISTINGS.MODE_FILTER_ARIA' | translate"
            >
              <option value="all">{{ 'PORTAL.LISTINGS.ALL_SCHEDULES' | translate }}</option>
              <option value="single">{{ 'PORTAL.LISTINGS.MODE_SINGLE' | translate }}</option>
              <option value="recurring">{{ 'PORTAL.LISTINGS.MODE_RECURRING' | translate }}</option>
            </select>
          </div>
        </div>
      </section>

      <!-- Content Area -->
      <!-- Loading Skeleton -->
      <div *ngIf="loading" class="listings-grid-loading" [attr.aria-label]="'PORTAL.LISTINGS.LOADING_ARIA' | translate">
        <div *ngFor="let i of [1, 2, 3, 4, 5, 6]" class="skeleton-card card">
          <div class="skeleton-img"></div>
          <div class="skeleton-body">
            <div class="skeleton-line skeleton-title"></div>
            <div class="skeleton-line skeleton-subtitle"></div>
            <div class="skeleton-line skeleton-meta"></div>
          </div>
        </div>
      </div>

      <!-- Empty State: Zero Listings in Account -->
      <div *ngIf="!loading && events.length === 0" class="empty-state card">
        <div class="empty-icon-bubble">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
            <line x1="16" y1="2" x2="16" y2="6"></line>
            <line x1="8" y1="2" x2="8" y2="6"></line>
            <line x1="3" y1="10" x2="21" y2="10"></line>
          </svg>
        </div>
        <h2 class="empty-title">{{ 'PORTAL.LISTINGS.EMPTY_ACCOUNT_TITLE' | translate }}</h2>
        <p class="empty-description">
          {{ 'PORTAL.LISTINGS.EMPTY_ACCOUNT_DESC' | translate }}
        </p>
        <a routerLink="/app/listings/create" class="btn btn-primary btn-lg empty-action">
          {{ 'PORTAL.LISTINGS.CREATE_FIRST_BTN' | translate }}
        </a>
      </div>

      <!-- Empty State: Filter Returned No Results -->
      <div *ngIf="!loading && events.length > 0 && filteredEvents.length === 0" class="empty-state card">
        <div class="empty-icon-bubble">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
        </div>
        <h2 class="empty-title">{{ 'PORTAL.LISTINGS.EMPTY_FILTER_TITLE' | translate }}</h2>
        <p class="empty-description">
          {{ 'PORTAL.LISTINGS.EMPTY_FILTER_DESC' | translate }}
        </p>
        <button type="button" class="btn btn-secondary empty-action" (click)="resetFilters()">
          {{ 'PORTAL.LISTINGS.CLEAR_FILTERS_BTN' | translate }}
        </button>
      </div>

      <!-- Active Listings Grid -->
      <div *ngIf="!loading && filteredEvents.length > 0" class="listings-grid">
        <article *ngFor="let event of filteredEvents; trackBy: trackById" class="listing-card card card-interactive">
          <!-- Thumbnail / Cover Section -->
          <div class="listing-media">
            <app-fit-image
              [src]="getEventImageUrl(event)"
              [alt]="event.name"
              imgClass="listing-image"
              loading="lazy"
            ></app-fit-image>
            <div class="media-badges">
              <span class="category-badge badge">
                <img [src]="getCategoryIcon(event.category)" alt="" aria-hidden="true" class="cat-badge-icon" />
                <span>{{ getCategoryLabel(event.category) }}</span>
              </span>
              <span class="status-badge badge" [ngClass]="getStatusBadge(event).class">
                {{ getStatusBadge(event).text }}
              </span>
            </div>

            <!-- Boost indicators if active -->
            <div class="boost-tags" *ngIf="event.is_main_banner || event.is_whats_hot || event.featured_package">
              <span *ngIf="event.featured_package" class="boost-pill pill-banner" data-testid="listing-featured-package-badge" [title]="'PORTAL.FEATURED_PACKAGE.TITLE' | translate">
                ★ {{ 'PORTAL.FEATURED_PACKAGE.FEATURED_BADGE' | translate }}
              </span>
              <span *ngIf="event.is_main_banner && !event.featured_package" class="boost-pill pill-banner" [title]="'PORTAL.LISTINGS.BOOST_BANNER_TITLE' | translate">
                {{ 'PORTAL.LISTINGS.BOOST_BANNER' | translate }}
              </span>
              <span *ngIf="event.is_whats_hot" class="boost-pill pill-hot" [title]="'PORTAL.LISTINGS.BOOST_HOT_TITLE' | translate">
                {{ 'PORTAL.LISTINGS.BOOST_HOT' | translate }}
              </span>
            </div>
          </div>

          <!-- Body Information -->
          <div class="listing-body">
            <div class="mode-tag-row">
              <span class="mode-pill" [class.mode-recurring]="event.mode === 'recurring'">
                {{ event.mode === 'recurring' ? ('PORTAL.LISTINGS.MODE_PILL_RECURRING' | translate) : ('PORTAL.LISTINGS.MODE_PILL_SINGLE' | translate) }}
              </span>
              <span class="price-pill">
                {{ formatPrice(event) }}
              </span>
            </div>

            <h3 class="listing-title" [title]="event.name">
              {{ event.name }}
            </h3>

            <p class="listing-desc" *ngIf="event.description">
              {{ event.description }}
            </p>

            <div class="listing-meta-items">
              <!-- Schedule / Date -->
              <div class="meta-row schedule-row">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                  <line x1="16" y1="2" x2="16" y2="6"></line>
                  <line x1="8" y1="2" x2="8" y2="6"></line>
                  <line x1="3" y1="10" x2="21" y2="10"></line>
                </svg>
                <span class="meta-text">{{ formatSchedule(event) }}</span>
              </div>

              <!-- Time Window -->
              <div class="meta-row time-row" *ngIf="formatTimeWindow(event)">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="10"></circle>
                  <polyline points="12 6 12 12 16 14"></polyline>
                </svg>
                <span class="meta-text">{{ formatTimeWindow(event) }}</span>
              </div>

              <!-- Location / Address -->
              <div class="meta-row location-row" *ngIf="event.address">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
                  <circle cx="12" cy="10" r="3"></circle>
                </svg>
                <span class="meta-text truncate" [title]="event.address">{{ event.address }}</span>
              </div>

              <!-- VAMO Secret Callout if configured -->
              <div class="meta-row promo-row" *ngIf="event.hasPromotion && event.promoText" title="VAMO Secret">
                <span class="promo-icon vamo-secret-key-pill" aria-label="VAMO Secret">
                  <svg width="14" height="14" viewBox="0 0 512 512" fill="none" stroke="#fe397f" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M230 282A118 118 0 1 1 278 216L456 372Q468 383 458 395L416 440Q407 448 398 440L362 400L336 424Q327 432 318 424L289 398Q278 387 288 376L312 349Z" stroke-width="34"></path>
                    <circle cx="152" cy="171" r="35" stroke-width="26"></circle>
                  </svg>
                </span>
                <span class="promo-text truncate" [title]="event.promoText">{{ event.promoText }}</span>
              </div>
            </div>
          </div>

          <!-- Card Actions Footer -->
          <footer class="listing-footer">
            <div class="action-buttons">
              <!-- Edit Action -->
              <button
                *ngIf="canEdit(event)"
                type="button"
                class="btn btn-secondary btn-sm action-btn edit-btn"
                (click)="onEdit(event)"
                [disabled]="actionInProgressId === event.id"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                </svg>
                <span>{{ 'PORTAL.LISTINGS.EDIT_BTN' | translate }}</span>
              </button>

              <!-- Boost / Manage Boost Action (Published only) -->
              <button
                *ngIf="event.status === 'published'"
                type="button"
                class="btn btn-sm action-btn boost-btn"
                [class.btn-primary]="!isEventBoosted(event)"
                [class.btn-secondary]="isEventBoosted(event)"
                (click)="onBoost(event)"
                [disabled]="actionInProgressId === event.id"
                [title]="(isEventBoosted(event) ? 'PORTAL.LISTINGS.MANAGE_BOOST_TITLE' : 'PORTAL.LISTINGS.BOOST_TITLE') | translate"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path>
                </svg>
                <span>{{ (isEventBoosted(event) ? 'PORTAL.LISTINGS.MANAGE_BOOST_BTN' : 'PORTAL.LISTINGS.BOOST_BTN') | translate }}</span>
              </button>

              <!-- Featured Event Package Action -->
              <button
                *ngIf="featuredPackageEnabled && event.status !== 'archived' && !event.featured_package"
                type="button"
                class="btn btn-secondary btn-sm action-btn feature-package-btn"
                data-testid="listing-feature-package-btn"
                (click)="onFeaturePost(event)"
                [disabled]="actionInProgressId === event.id"
                [title]="'PORTAL.FEATURED_PACKAGE.TITLE' | translate"
              >
                <span>★ {{ 'PORTAL.FEATURED_PACKAGE.FEATURE_POST' | translate }}</span>
              </button>

              <!-- Duplicate Action -->
              <button
                type="button"
                class="btn btn-ghost btn-sm action-btn duplicate-btn"
                (click)="onDuplicate(event)"
                [disabled]="actionInProgressId === event.id"
                [title]="'PORTAL.LISTINGS.DUPLICATE_TITLE' | translate"
              >
                <svg *ngIf="actionInProgressId !== event.id" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                </svg>
                <span *ngIf="actionInProgressId === event.id" class="spinner-inline"></span>
                <span>{{ 'PORTAL.LISTINGS.DUPLICATE_BTN' | translate }}</span>
              </button>

              <!-- Pause / Publish Toggle -->
              <button
                *ngIf="canPause(event)"
                type="button"
                class="btn btn-ghost btn-sm action-btn pause-btn"
                (click)="onPause(event)"
                [disabled]="actionInProgressId === event.id"
                [title]="'PORTAL.LISTINGS.PAUSE_TITLE' | translate"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="10"></circle>
                  <line x1="10" y1="15" x2="10" y2="9"></line>
                  <line x1="14" y1="15" x2="14" y2="9"></line>
                </svg>
                <span>{{ 'PORTAL.LISTINGS.PAUSE_BTN' | translate }}</span>
              </button>

              <button
                *ngIf="event.status === 'draft'"
                type="button"
                class="btn btn-ghost btn-sm action-btn publish-btn"
                (click)="onPublish(event)"
                [disabled]="actionInProgressId === event.id"
                [title]="'PORTAL.LISTINGS.PUBLISH_TITLE' | translate"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="10"></circle>
                  <polygon points="10 8 16 12 10 16 10 8"></polygon>
                </svg>
                <span>{{ 'PORTAL.LISTINGS.PUBLISH_BTN' | translate }}</span>
              </button>

              <!-- Delete Action -->
              <button
                type="button"
                class="btn btn-ghost btn-sm action-btn delete-btn"
                (click)="openDeleteConfirm(event)"
                [disabled]="actionInProgressId === event.id"
                [title]="'PORTAL.LISTINGS.DELETE_TITLE' | translate"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="3 6 5 6 21 6"></polyline>
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                </svg>
              </button>
            </div>
          </footer>
        </article>
      </div>

      <!-- Delete Confirmation Modal Dialog -->
      <div *ngIf="deletingEvent" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="delete-dialog-title">
        <div class="modal-dialog">
          <div class="modal-content card">
            <div class="modal-header">
              <div class="warning-icon-bubble">⚠️</div>
              <h2 id="delete-dialog-title" class="modal-title">{{ 'PORTAL.LISTINGS.DELETE_DIALOG_TITLE' | translate }}</h2>
            </div>
            <div class="modal-body">
              <p class="modal-desc">
                {{ 'PORTAL.LISTINGS.DELETE_CONFIRM_DESC' | translate:{ name: deletingEvent.name } }}
              </p>
              <p class="modal-subtext">
                {{ 'PORTAL.LISTINGS.DELETE_CONFIRM_SUBTEXT' | translate }}
              </p>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" (click)="cancelDelete()">
                {{ 'PORTAL.COMMON.CANCEL' | translate }}
              </button>
              <button
                type="button"
                class="btn btn-danger"
                [disabled]="actionInProgressId === deletingEvent.id"
                (click)="executeDelete()"
              >
                <span *ngIf="actionInProgressId === deletingEvent.id" class="spinner-inline"></span>
                <span>{{ 'PORTAL.LISTINGS.DELETE_CONFIRM_BTN' | translate }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .listings-page {
      display: flex;
      flex-direction: column;
      gap: 24px;
      padding-bottom: 48px;
    }

    /* Page Header */
    .page-header {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .header-content {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 20px;
      flex-wrap: wrap;
    }

    .header-titles {
      max-width: 680px;
    }

    .page-title {
      font-size: 1.75rem;
      font-weight: 700;
      color: var(--vamo-text);
      letter-spacing: -0.02em;
      margin: 0 0 6px;
    }

    .page-subtitle {
      font-size: 0.95rem;
      color: var(--vamo-text-muted);
      margin: 0;
      line-height: 1.5;
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .create-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-weight: 600;
    }

    .refresh-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    /* Metric Counters */
    .metrics-row {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 16px;
    }

    .metric-card {
      background: var(--vamo-surface);
      border: 1px solid var(--vamo-border);
      border-radius: var(--vamo-radius-lg);
      padding: 16px 20px;
      cursor: pointer;
      transition: all 0.2s ease;
      user-select: none;
    }

    .metric-card:hover {
      border-color: var(--vamo-border-hover);
      box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.05);
    }

    .metric-card.active-metric {
      border-color: var(--vamo-primary);
      box-shadow: 0 0 0 2px rgba(128, 112, 192, 0.15);
      background: var(--vamo-primary-light);
    }

    .metric-label {
      font-size: 0.8rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--vamo-text-muted);
      margin-bottom: 6px;
    }

    .metric-value {
      font-size: 1.75rem;
      font-weight: 700;
      color: var(--vamo-text);
      line-height: 1;
    }

    .metric-card.metric-success .metric-value {
      color: var(--vamo-success);
    }

    .metric-card.metric-warning .metric-value {
      color: var(--vamo-warning);
    }

    .metric-card.metric-neutral .metric-value {
      color: var(--vamo-text-muted);
    }

    /* Toolbar Section */
    .toolbar-section {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 18px 20px;
    }

    .search-box {
      position: relative;
      display: flex;
      align-items: center;
      width: 100%;
    }

    .search-icon {
      position: absolute;
      left: 14px;
      color: var(--vamo-text-muted);
      pointer-events: none;
    }

    .search-input {
      width: 100%;
      padding-left: 42px;
      padding-right: 36px;
      height: 44px;
      font-size: 0.95rem;
    }

    .search-clear {
      position: absolute;
      right: 12px;
      background: none;
      border: none;
      color: var(--vamo-text-muted);
      cursor: pointer;
      padding: 4px;
      font-size: 14px;
    }

    .filter-controls {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }

    .filter-tabs {
      display: inline-flex;
      background: var(--vamo-surface-subtle);
      border-radius: var(--vamo-radius-md);
      padding: 4px;
      gap: 2px;
    }

    .filter-tab {
      background: transparent;
      border: none;
      padding: 7px 14px;
      font-size: 0.85rem;
      font-weight: 500;
      color: var(--vamo-text-muted);
      border-radius: calc(var(--vamo-radius-md) - 2px);
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .filter-tab:hover {
      color: var(--vamo-text);
    }

    .filter-tab.active {
      background: var(--vamo-surface);
      color: var(--vamo-primary);
      font-weight: 600;
      box-shadow: 0 1px 3px 0 rgb(0 0 0 / 0.1);
    }

    .select-filters {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }

    .filter-select {
      min-width: 170px;
      height: 38px;
      font-size: 0.85rem;
    }

    /* Grid Layout */
    .listings-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
      gap: 24px;
    }

    .listing-card {
      display: flex;
      flex-direction: column;
      overflow: hidden;
      border-radius: var(--vamo-radius-lg);
      padding: 0;
      height: 100%;
    }

    /* Media Area */
    .listing-media {
      position: relative;
      width: 100%;
      aspect-ratio: 1 / 1;
      background: var(--vamo-slate-800);
      overflow: hidden;
    }

    .listing-image {
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: transform 0.3s ease;
    }

    .listing-card:hover .listing-image {
      transform: scale(1.03);
    }

    .media-badges {
      position: absolute;
      top: 12px;
      left: 12px;
      right: 12px;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      pointer-events: none;
    }

    .category-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(15, 23, 42, 0.75);
      backdrop-filter: blur(8px);
      color: #ffffff;
      font-size: 0.75rem;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: var(--vamo-radius-full);
      box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
    }

    .cat-badge-icon {
      width: 16px;
      height: 16px;
      object-fit: contain;
      flex-shrink: 0;
      display: block;
    }

    .status-badge {
      font-size: 0.75rem;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: var(--vamo-radius-full);
      box-shadow: 0 2px 4px rgba(0, 0, 0, 0.15);
    }

    .boost-tags {
      position: absolute;
      bottom: 10px;
      left: 12px;
      z-index: 2;
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }

    .boost-pill {
      font-size: 0.7rem;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: var(--vamo-radius-full);
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }

    .pill-banner {
      background: #fef08a;
      color: #854d0e;
    }

    .pill-hot {
      background: #fecdd3;
      color: #9f1239;
    }

    /* Body Area */
    .listing-body {
      padding: 20px;
      display: flex;
      flex-direction: column;
      flex: 1;
    }

    .mode-tag-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
    }

    .mode-pill {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--vamo-text-muted);
      background: var(--vamo-surface-subtle);
      padding: 3px 8px;
      border-radius: var(--vamo-radius-sm);
    }

    .mode-pill.mode-recurring {
      color: var(--vamo-primary);
      background: var(--vamo-primary-light);
    }

    .price-pill {
      font-size: 0.85rem;
      font-weight: 700;
      color: var(--vamo-text);
    }

    .listing-title {
      font-size: 1.15rem;
      font-weight: 700;
      color: var(--vamo-text);
      margin: 0 0 6px;
      line-height: 1.35;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .listing-desc {
      font-size: 0.85rem;
      color: var(--vamo-text-muted);
      margin: 0 0 16px;
      line-height: 1.45;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .listing-meta-items {
      display: flex;
      flex-direction: column;
      gap: 7px;
      margin-top: auto;
      padding-top: 12px;
      border-top: 1px solid var(--vamo-border);
    }

    .meta-row {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.82rem;
      color: var(--vamo-text-muted);
    }

    .meta-row svg {
      flex-shrink: 0;
      color: var(--vamo-text-muted);
    }

    .meta-text {
      line-height: 1.3;
    }

    .truncate {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .promo-row {
      color: var(--vamo-secondary);
      font-weight: 500;
    }

    .promo-icon {
      font-size: 13px;
    }

    /* Footer Area */
    .listing-footer {
      padding: 12px 20px;
      background: var(--vamo-surface-subtle);
      border-top: 1px solid var(--vamo-border);
    }

    .action-buttons {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .action-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-weight: 500;
    }

    .delete-btn {
      margin-left: auto;
      color: var(--vamo-text-muted);
      padding: 6px 8px;
    }

    .delete-btn:hover {
      color: var(--vamo-danger);
      background: #fef2f2;
    }

    .spinner-inline {
      display: inline-block;
      width: 12px;
      height: 12px;
      border: 2px solid currentColor;
      border-right-color: transparent;
      border-radius: 50%;
      animation: spin 0.75s linear infinite;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    /* Empty States */
    .empty-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 64px 24px;
      gap: 16px;
    }

    .empty-icon-bubble {
      width: 72px;
      height: 72px;
      border-radius: 50%;
      background: var(--vamo-primary-light);
      color: var(--vamo-primary);
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 8px;
    }

    .empty-title {
      font-size: 1.35rem;
      font-weight: 700;
      color: var(--vamo-text);
      margin: 0;
    }

    .empty-description {
      font-size: 0.95rem;
      color: var(--vamo-text-muted);
      max-width: 480px;
      margin: 0;
      line-height: 1.5;
    }

    .empty-action {
      margin-top: 8px;
    }

    /* Skeletons */
    .listings-grid-loading {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
      gap: 24px;
    }

    .skeleton-card {
      height: 380px;
      overflow: hidden;
      padding: 0;
    }

    .skeleton-img {
      height: 190px;
      background: #e2e8f0;
      animation: pulse 1.5s infinite;
    }

    .skeleton-body {
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .skeleton-line {
      background: #e2e8f0;
      border-radius: 4px;
      animation: pulse 1.5s infinite;
    }

    .skeleton-title {
      height: 22px;
      width: 75%;
    }

    .skeleton-subtitle {
      height: 14px;
      width: 95%;
    }

    .skeleton-meta {
      height: 14px;
      width: 50%;
      margin-top: 20px;
    }

    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.4; }
    }

    /* Modal Backdrop and Dialog */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.6);
      backdrop-filter: blur(4px);
      z-index: 1000;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }

    .modal-dialog {
      width: 100%;
      max-width: 460px;
      animation: popIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }

    @keyframes popIn {
      from { transform: scale(0.95); opacity: 0; }
      to { transform: scale(1); opacity: 1; }
    }

    .modal-content {
      padding: 24px;
    }

    .modal-header {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 16px;
    }

    .warning-icon-bubble {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: #fef2f2;
      color: var(--vamo-danger);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 20px;
    }

    .modal-title {
      font-size: 1.25rem;
      font-weight: 700;
      color: var(--vamo-text);
      margin: 0;
    }

    .modal-desc {
      font-size: 0.95rem;
      color: var(--vamo-text);
      margin: 0 0 8px;
      line-height: 1.5;
    }

    .modal-subtext {
      font-size: 0.85rem;
      color: var(--vamo-text-muted);
      margin: 0;
      line-height: 1.4;
    }

    .modal-footer {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 12px;
      margin-top: 24px;
    }

    @media (max-width: 768px) {
      .metrics-row {
        grid-template-columns: repeat(2, 1fr);
      }

      .filter-controls {
        flex-direction: column;
        align-items: stretch;
      }

      .filter-tabs {
        overflow-x: auto;
      }

      .select-filters {
        width: 100%;
      }

      .filter-select {
        flex: 1;
      }
    }
  `],
})
export class ListingsComponent implements OnInit {
  private publishingAccess = inject(PublishingAccessService);
  private authService = inject(AuthService);
  private businessService = inject(BusinessService);
  private customerErrorService = inject(CustomerErrorService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private i18n = inject(I18nService);

  categories: EventCategory[] = EVENT_CATEGORIES;

  loading = true;
  error: string | null = null;
  events: VamoEvent[] = [];
  filteredEvents: VamoEvent[] = [];

  searchQuery = '';
  statusFilter: 'active' | 'draft' | 'past' = 'active';
  categoryFilter: string = 'all';
  modeFilter: 'all' | 'single' | 'recurring' = 'all';

  actionInProgressId: string | null = null;
  actionSuccessMessage: string | null = null;
  deletingEvent: VamoEvent | null = null;

  stats = {
    active: 0,
    draft: 0,
    past: 0,
  };

  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly stripeService = inject(StripeService);
  featuredPackageEnabled = false;
  private loadedProviderId: string | null = null;
  private eventsLoadSeq = 0;

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const status = params.get('status');
      this.statusFilter = status === 'draft' || status === 'past' ? status : 'active';
      this.applyFilters();
    });
    if (this.authService?.user$ && typeof this.authService.user$.subscribe === 'function') {
      this.authService.user$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((user) => {
        const nextProviderId = user?.provider_link?.id ?? null;
        if (nextProviderId && this.loadedProviderId && nextProviderId !== this.loadedProviderId) {
          this.events = [];
          this.filteredEvents = [];
          this.actionSuccessMessage = null;
          this.deletingEvent = null;
          this.error = null;
          void this.loadEvents();
        }
      });
    }
    this.loadEvents();
    if (typeof this.stripeService?.getFeaturedPackageEnabled === 'function') {
      void this.stripeService.getFeaturedPackageEnabled().then((enabled) => {
        this.featuredPackageEnabled = enabled;
        this.cdr.markForCheck();
      });
    }
  }

  onFeaturePost(event: VamoEvent): void {
    if (!event?.id) return;
    void this.router.navigate(['/app/billing'], {
      queryParams: { package: 'featured', eventId: event.id, source: 'listings' },
    });
  }

  async loadEvents(): Promise<void> {
    const seq = ++this.eventsLoadSeq;
    this.loading = true;
    this.error = null;
    this.cdr.markForCheck();

    try {
      const user = this.authService.currentUser;
      const providerId = user?.provider_link?.id ?? null;
      this.loadedProviderId = providerId;

      if (!providerId) {
        this.error = this.i18n.t('PORTAL.ERRORS.NO_BUSINESS');
        this.events = [];
        this.filteredEvents = [];
        this.updateStats();
        return;
      }

      const loaded = await this.businessService.getEventsForProvider(providerId);
      if (seq !== this.eventsLoadSeq) return;
      this.events = loaded;
      this.updateStats();
      this.applyFilters();
    } catch (err: any) {
      if (seq !== this.eventsLoadSeq) return;
      this.error = this.customerErrorService.toCustomerMessage(err, 'load');
    } finally {
      if (seq === this.eventsLoadSeq) {
        this.loading = false;
        this.cdr.markForCheck();
      }
    }
  }

  updateStats(): void {
    const shared = calculateSharedEventStats(this.events, this.businessService);
    this.stats = {
      active: shared.active,
      draft: shared.draft,
      past: shared.past,
    };
  }

  applyFilters(): void {
    const query = this.searchQuery.trim().toLowerCase();

    this.filteredEvents = this.events.filter((ev) => {
      // 1. Status Filter
      if (this.statusFilter === 'draft' && ev.status !== 'draft') {
        return false;
      }
      if (this.statusFilter === 'active') {
        if (!isEventActive(ev, this.businessService)) return false;
      }
      if (this.statusFilter === 'past') {
        if (!isEventPast(ev, this.businessService)) return false;
      }

      // 2. Category Filter
      if (this.categoryFilter !== 'all' && ev.category !== this.categoryFilter) {
        return false;
      }

      // 3. Mode Filter
      if (this.modeFilter !== 'all' && ev.mode !== this.modeFilter) {
        return false;
      }

      // 4. Search Query
      if (query) {
        const matchName = ev.name?.toLowerCase().includes(query);
        const matchAddress = ev.address?.toLowerCase().includes(query);
        const matchDesc = ev.description?.toLowerCase().includes(query);
        if (!matchName && !matchAddress && !matchDesc) {
          return false;
        }
      }

      return true;
    });

    this.cdr.markForCheck();
  }

  setStatusFilter(filter: 'active' | 'draft' | 'past'): void {
    this.statusFilter = filter;
    this.applyFilters();
  }

  clearSearch(): void {
    this.searchQuery = '';
    this.applyFilters();
  }

  resetFilters(): void {
    this.searchQuery = '';
    this.statusFilter = 'active';
    this.categoryFilter = 'all';
    this.modeFilter = 'all';
    this.applyFilters();
  }

  getCategoryLabel(categoryKey?: string): string {
    if (!categoryKey) return this.i18n.t('CATEGORIES.OTHER');
    const key = 'CATEGORIES.' + categoryKey.toUpperCase();
    const translated = this.i18n.t(key);
    if (translated && !translated.startsWith('CATEGORIES.')) {
      return translated;
    }
    const found = this.categories.find((c) => c.value === categoryKey);
    return found ? found.label : categoryKey;
  }

  getCategoryEmoji(categoryKey?: string): string {
    const found = this.categories.find((c) => c.value === categoryKey);
    return found ? found.emoji : '📌';
  }

  getCategoryIcon(categoryKey?: string): string {
    const found = this.categories.find((c) => c.value === categoryKey);
    return found ? found.icon : '/assets/category-icons/other.png';
  }

  getEventImageUrl(event: VamoEvent): string {
    return getEventCoverImageUrl(event, this.businessService);
  }

  getPublicEventLink(event: VamoEvent): string {
    return getPublicEventUrl(event.id);
  }

  getStatusBadge(event: VamoEvent): { text: string; class: string } {
    const badge = getEventStatusBadge(event, this.businessService, this.i18n);
    return { text: badge.text, class: badge.cssClass };
  }

  formatSchedule(event: VamoEvent): string {
    return formatEventSchedule(event, this.i18n);
  }

  formatTimeWindow(event: VamoEvent): string {
    return formatEventTimeWindow(event, this.i18n);
  }

  formatPrice(event: VamoEvent): string {
    if (event.isFree) return this.i18n.t('PORTAL.LISTINGS.FREE');
    if (event.contactForPrice) return this.i18n.t('PORTAL.LISTINGS.CONTACT_FOR_PRICE');
    if (event.price !== undefined && event.price !== null && Number(event.price) > 0) {
      const currency = event.currency || 'USD';
      const suffix = formatEventPriceUnitSuffix(event.price_unit, this.i18n);
      return `${currency} $${Number(event.price).toFixed(2)}${suffix}`;
    }
    return this.i18n.t('PORTAL.LISTINGS.FREE');
  }

  isEventBoosted(event: VamoEvent): boolean {
    return !!(event.is_main_banner || event.is_whats_hot);
  }

  canEdit(event: VamoEvent): boolean {
    return canEditEvent(event, this.businessService);
  }

  isEventPast(event: VamoEvent): boolean {
    return isEventPast(event, this.businessService);
  }

  isEventActive(event: VamoEvent): boolean {
    return isEventActive(event, this.businessService);
  }

  canPause(event: VamoEvent): boolean {
    return event.status === 'published' && !this.isEventPast(event);
  }

  onBoost(event: VamoEvent): void {
    this.router.navigate(['/app/promotions'], {
      queryParams: { eventId: event.id },
    });
  }

  onEdit(event: VamoEvent): void {
    if (!this.canEdit(event)) {
      this.error = this.i18n.t('PORTAL.LISTINGS.ERRORS.PAST_EVENT_NO_EDIT');
      return;
    }
    if (event.status === 'draft') {
      this.router.navigate(['/app/listings/create'], { queryParams: { eventId: event.id } });
    } else {
      this.router.navigate(['/app/listings/edit', event.id]);
    }
  }

  async onDuplicate(event: VamoEvent): Promise<void> {
    const user = this.authService.currentUser;
    const providerId = user?.provider_link?.id;
    if (!providerId) return;

    this.actionInProgressId = event.id;
    this.cdr.markForCheck();

    try {
      const newId = await this.businessService.duplicateEventAsDraft(event);
      this.router.navigate(['/app/listings/create'], { queryParams: { eventId: newId } });
    } catch (err: any) {
      this.error = this.customerErrorService.toCustomerMessage(err, 'save');
    } finally {
      this.actionInProgressId = null;
      this.cdr.markForCheck();
    }
  }

  async onPause(event: VamoEvent): Promise<void> {
    if (!this.canPause(event)) {
      this.error = this.i18n.t('PORTAL.LISTINGS.ERRORS.PAST_EVENT_NO_EDIT');
      return;
    }

    this.actionInProgressId = event.id;
    this.cdr.markForCheck();

    try {
      await this.businessService.pauseEvent(event.id);
      this.actionSuccessMessage = this.i18n.t('PORTAL.LISTINGS.TOAST_PAUSED', { name: event.name });
      await this.loadEvents();
    } catch (err: any) {
      this.error = this.customerErrorService.toCustomerMessage(err, 'save');
    } finally {
      this.actionInProgressId = null;
      this.cdr.markForCheck();
    }
  }

  async onPublish(event: VamoEvent): Promise<void> {
    if (this.actionInProgressId) return;
    const validation = validateEventForPublish(event);
    if (!validation.valid) {
      // Draft is incomplete or past — route to editor with helpful message
      this.error = this.i18n.t(validation.messageKey);
      this.router.navigate(['/app/listings/create'], {
        queryParams: { eventId: event.id },
      });
      return;
    }

    this.actionInProgressId = event.id;
    this.cdr.markForCheck();

    try {
      const runPublish = async () => {
        const user = this.authService.currentUser;
        const activeProviderId = user?.provider_link?.id || '';
        const access = await this.publishingAccess.check(user?.email || '', activeProviderId);
        if (!access.allowed) {
          if (access.reason === 'manager_restricted') {
            this.error = this.i18n.t('PORTAL.LOCATIONS.MANAGER_NO_PUBLISH');
            return;
          }
          await this.router.navigate(['/app/billing'], { queryParams: { returnEventId: event.id, reason: access.reason } });
          return;
        }
        const expires = access.usesAddonSlot ? new Date(Date.now() + 30 * 86400000).toISOString() : null;
        await this.businessService.publishEvent(event.id, expires);
        this.actionSuccessMessage = this.i18n.t('PORTAL.LISTINGS.TOAST_PUBLISHED', { name: event.name });
        await this.loadEvents();
      };
      if (typeof (this.publishingAccess as any).runSerializedPublish === 'function') {
        await this.publishingAccess.runSerializedPublish(runPublish);
      } else {
        await runPublish();
      }
    } catch (err: any) {
      this.error = this.customerErrorService.toCustomerMessage(err, 'save');
    } finally {
      this.actionInProgressId = null;
      this.cdr.markForCheck();
    }
  }

  openDeleteConfirm(event: VamoEvent): void {
    this.deletingEvent = event;
    this.cdr.markForCheck();
  }

  cancelDelete(): void {
    this.deletingEvent = null;
    this.cdr.markForCheck();
  }

  async executeDelete(): Promise<void> {
    if (!this.deletingEvent) return;

    const eventToDelete = this.deletingEvent;
    this.actionInProgressId = eventToDelete.id;
    this.cdr.markForCheck();

    try {
      await this.businessService.deleteEvent(eventToDelete.id);
      this.actionSuccessMessage = this.i18n.t('PORTAL.LISTINGS.TOAST_DELETED', { name: eventToDelete.name });
      this.deletingEvent = null;
      await this.loadEvents();
    } catch (err: any) {
      this.error = this.customerErrorService.toCustomerMessage(err, 'delete');
    } finally {
      this.actionInProgressId = null;
      this.cdr.markForCheck();
    }
  }

  trackById(_index: number, item: VamoEvent): string {
    return item.id;
  }
}
