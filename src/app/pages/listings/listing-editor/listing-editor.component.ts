import { Component, OnInit, AfterViewInit, OnDestroy, ViewChild, ElementRef, HostListener, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { QuickPostComponent, QuickPostImageUpdate, QuickPostSelection } from '../quick-post/quick-post.component';
import { environment } from '../../../../environments/environment';
import { runtimeConfig } from '../../../core/config/runtime-config';
import { FlyerDateResolution, FlyerDetails } from '../../../core/quick-post/flyer-contract';
import { RouterModule, Router, ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../core/services/auth.service';
import { BusinessService } from '../../../core/services/business.service';
import { LocationsService, UnsavedLocationSwitchGuard } from '../../../core/services/locations.service';
import {
  FlyerLocationSuggestion,
  LocationIntelligenceService,
  matchFlyerToOwnedLocation,
} from '../../../core/services/location-intelligence.service';
import { BusinessLocation, locationLabel, nearestArea } from '../../../core/models/business-location.model';
import { CustomerErrorService } from '../../../core/services/customer-error.service';
import { VamoEvent, Area, EVENT_CATEGORIES, EventCategory, PRICE_UNITS, PriceUnit, OrderedEventImage } from '../../../core/models/event.model';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import {
  isEventPast,
  parseLocalDate,
  validateEventForPublish,
  validateEventSchedule,
  scheduleErrorMessageKey,
  normalizeEventDescription,
  isFileDragEvent,
  extractDroppedFiles,
  validateImageUploadFiles,
  formatEventPriceUnitSuffix,
  getPublicEventUrl,
} from '../../../core/utils/event-display.util';
import { getDrCurrentDateTime } from '../../../core/utils/date-validation.util';
import { PublishingAccessService } from '../../../core/services/publishing-access.service';
import { FitImageComponent } from '../../../shared/components/fit-image/fit-image.component';
import { InfoPopoverComponent } from '../../../shared/components/info-popover/info-popover.component';
import {
  ImageEditorComponent,
  ImageEditorMode,
  ImageEditorResult,
} from '../../../shared/components/image-editor/image-editor.component';

export interface ExistingImage {
  junctionId: number | string;
  url: string;
}

export interface EditorGalleryItem {
  key: string;
  kind: 'existing' | 'new';
  url: string;
  junctionId?: number | string;
  file?: File;
  /** Original local file kept so pending images can be re-edited before saving. */
  original?: File;
  /** How the local image was fitted in the editor: cropped to 1:1 or kept full. */
  fit?: ImageEditorMode;
}

@Component({
  selector: 'app-listing-editor',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, TranslatePipe, FitImageComponent, InfoPopoverComponent, ImageEditorComponent, QuickPostComponent],
  template: `
    <div class="editor-page" [class.editor-page--has-qp-nav]="showQuickPostFloatingNav">
      <!-- Top Navigation & Action Header -->
      <header class="editor-header">
        <div class="header-left">
          <button type="button" class="btn btn-ghost back-btn" (click)="onCancel()" [attr.aria-label]="'PORTAL.EVENT_EDITOR.BACK_TO_LISTINGS' | translate">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="19" y1="12" x2="5" y2="12"></line>
              <polyline points="12 19 5 12 12 5"></polyline>
            </svg>
            <span>{{ 'PORTAL.EVENT_EDITOR.BACK_TO_LISTINGS' | translate }}</span>
          </button>
          <div class="title-meta">
            <div class="page-title-row">
              <h1 class="page-title">{{ (isEditMode ? 'PORTAL.EVENT_EDITOR.TITLE_EDIT' : 'PORTAL.EVENT_EDITOR.TITLE_CREATE') | translate }}</h1>
              <app-info-popover
                class="post-def-info"
                [ariaLabel]="'PORTAL.EVENT_EDITOR.INFO.POST_DEF_ARIA' | translate"
                [title]="'PORTAL.EVENT_EDITOR.INFO.POST_DEF_TITLE' | translate"
                [paragraphs]="[
                  'PORTAL.EVENT_EDITOR.INFO.POST_DEF_P1' | translate,
                  'PORTAL.EVENT_EDITOR.INFO.POST_DEF_P2' | translate,
                  'PORTAL.EVENT_EDITOR.INFO.POST_DEF_P3' | translate,
                  'PORTAL.EVENT_EDITOR.INFO.POST_DEF_P4' | translate
                ]"
              ></app-info-popover>
            </div>
            <span class="status-indicator-badge" [ngClass]="isEditMode ? 'badge-primary' : 'badge-neutral'">
              {{ (isEditMode ? (isDraft ? 'PORTAL.EVENT_EDITOR.STATUS_EDITING_DRAFT' : 'PORTAL.EVENT_EDITOR.STATUS_EDITING_PUBLISHED') : 'PORTAL.EVENT_EDITOR.STATUS_NEW') | translate }}
            </span>
          </div>
        </div>

        <div class="header-actions">
          <button type="button" class="btn btn-secondary" (click)="onCancel()" [disabled]="submitting">
            {{ 'PORTAL.COMMON.CANCEL' | translate }}
          </button>
          <ng-container *ngIf="isPastEvent">
            <button type="button" class="btn btn-primary" (click)="copyPastEvent()" [disabled]="submitting">
              <span *ngIf="submitting" class="spinner-inline"></span>
              <span>{{ 'PORTAL.EVENT_EDITOR.COPY_AS_NEW_BTN' | translate }}</span>
            </button>
          </ng-container>
          <ng-container *ngIf="!isPastEvent">
            <button
              *ngIf="canPromotePost"
              type="button"
              class="btn btn-outline-primary promote-post-btn"
              (click)="onPromotePost()"
              [disabled]="submitting"
              [title]="'PORTAL.EVENT_EDITOR.PROMOTE_POST_TITLE' | translate"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path>
              </svg>
              <span>{{ 'PORTAL.EVENT_EDITOR.PROMOTE_POST_BTN' | translate }}</span>
            </button>
            <button type="button" class="btn btn-secondary" (click)="saveDraft()" [disabled]="submitting">
              <span *ngIf="submitting && saveTargetStatus === 'draft'" class="spinner-inline"></span>
              <span>{{ 'PORTAL.EVENT_EDITOR.SAVE_DRAFT_BTN' | translate }}</span>
            </button>
            <button type="button" class="btn btn-primary" (click)="publishListing()" [disabled]="submitting || isManagerRestricted">
              <span *ngIf="submitting && saveTargetStatus === 'published'" class="spinner-inline"></span>
              <span>{{ (isEditMode && !isDraft ? 'PORTAL.EVENT_EDITOR.SAVE_UPDATE_BTN' : 'PORTAL.EVENT_EDITOR.PUBLISH_BTN') | translate }}</span>
            </button>
          </ng-container>
        </div>
      </header>

      <!-- Error / Notification Banners -->
      <div *ngIf="errorMessage" class="alert alert-danger" role="alert">
        <div class="alert-icon">⚠️</div>
        <div class="alert-message">{{ errorMessage }}</div>
        <button type="button" class="alert-close" (click)="errorMessage = null" [attr.aria-label]="'PORTAL.LISTINGS.DISMISS_ALERT' | translate">✕</button>
      </div>

      <!-- Past Event Read-Only Notice -->
      <div *ngIf="isPastEvent" class="alert alert-warning" role="alert">
        <div class="alert-icon">🕒</div>
        <div class="alert-message">
          <strong>{{ 'PORTAL.EVENT_EDITOR.PAST_EVENT_LOCKED_TITLE' | translate }}</strong>
          <span>{{ 'PORTAL.EVENT_EDITOR.PAST_EVENT_LOCKED_MSG' | translate }}</span>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" (click)="copyPastEvent()" [disabled]="submitting">
          {{ 'PORTAL.EVENT_EDITOR.COPY_AS_NEW_BTN' | translate }}
        </button>
      </div>

      <!-- Date-Lock Warning for published events starting in <24 hours -->
      <div *ngIf="datesLocked && !isPastEvent" class="alert alert-warning" role="alert">
        <div class="alert-icon">🔒</div>
        <div class="alert-message">
          <strong>{{ 'PORTAL.EVENT_EDITOR.SCHEDULE_LOCKED_TITLE' | translate }}</strong> {{ 'PORTAL.EVENT_EDITOR.SCHEDULE_LOCKED_MSG' | translate }}
        </div>
      </div>

      <!-- Main Editor Container: 2-Column Desktop Grid -->
      <div class="editor-grid" *ngIf="!loadingInitial">
        <!-- Form Column (Left) -->
        <main class="editor-form-col">
          <!-- Manager Publishing Restriction Notice -->
          <div *ngIf="isManagerRestricted" class="alert alert-warning" role="alert">
            <div class="alert-icon">🔒</div>
            <div class="alert-message">{{ 'PORTAL.LOCATIONS.MANAGER_NO_PUBLISH' | translate }}</div>
          </div>

          <!-- "Post for" Location Selector (New Posts Only; existing posts/drafts stay locked to their original provider) -->
          <section
            *ngIf="showPostForSelector"
            id="post-for-selector"
            class="post-for-card card"
            [class.post-for-card--unconfirmed]="requiresPostForConfirmation && !postForConfirmed"
            [class.post-for-card--confirmed]="!requiresPostForConfirmation || postForConfirmed"
            [attr.aria-label]="'PORTAL.LOCATIONS.POST_FOR' | translate"
          >
            <div class="post-for-top">
              <div class="post-for-identity">
                <div class="post-for-avatar" *ngIf="providerLogoUrl; else postForTextAvatar">
                  <img [src]="providerLogoUrl" [alt]="providerName" />
                </div>
                <ng-template #postForTextAvatar>
                  <div class="post-for-avatar post-for-avatar--text">{{ getProviderInitials() }}</div>
                </ng-template>
                <div class="post-for-meta">
                  <span class="post-for-eyebrow">{{ 'PORTAL.LOCATIONS.POST_FOR' | translate }}</span>
                  <strong class="post-for-name">{{ providerName }}</strong>
                  <span *ngIf="providerAddress" class="post-for-address" data-testid="post-for-address">{{ providerAddress }}</span>
                </div>
              </div>
              <span
                *ngIf="requiresPostForConfirmation"
                class="post-for-status-pill"
                [class.is-confirmed]="postForConfirmed"
              >
                {{ (postForConfirmed ? 'PORTAL.LOCATIONS.CONFIRMED' : 'PORTAL.LOCATIONS.CONFIRM_NEEDED') | translate }}
              </span>
            </div>

            <div class="post-for-controls" *ngIf="requiresPostForConfirmation">
              <label class="post-for-select-label" for="post-for-select">
                {{ 'PORTAL.LOCATIONS.POST_FOR_QUESTION' | translate }}
              </label>
              <div class="post-for-select-row">
                <select
                  id="post-for-select"
                  class="form-select post-for-select"
                  [ngModel]="activeProviderId"
                  (ngModelChange)="onPostForLocationChange($event)"
                  [disabled]="submitting || switchingPostFor"
                >
                  <option *ngFor="let loc of availableLocations" [value]="loc.id">
                    {{ formatPostForLocation(loc) }}
                  </option>
                </select>
                <button
                  *ngIf="!postForConfirmed"
                  type="button"
                  class="btn btn-primary btn-sm post-for-confirm-btn"
                  [disabled]="submitting || switchingPostFor"
                  (click)="confirmPostForLocation()"
                >
                  {{ 'PORTAL.LOCATIONS.CONFIRM_LOCATION_BTN' | translate }}
                </button>
              </div>
              <span class="post-for-single-hint">{{ 'PORTAL.LOCATIONS.ONE_LOCATION_PER_POST' | translate }}</span>
              <div
                *ngIf="quickPostLocationSuggestion as suggestion"
                class="qp-loc-suggestion"
                data-testid="qp-location-suggestion"
              >
                <span *ngIf="!suggestion.isCurrentActive">
                  {{ qpText('suggestedLocationPrefix') }} <strong>{{ formatPostForLocation(suggestion.location) }}</strong>
                </span>
                <span *ngIf="suggestion.isCurrentActive">
                  {{ qpText('suggestedLocationMatchesActive') }}
                </span>
                <button
                  *ngIf="!suggestion.isCurrentActive"
                  type="button"
                  class="btn btn-primary btn-sm"
                  [disabled]="submitting || switchingPostFor"
                  (click)="applySuggestedPostForLocation()"
                >
                  {{ qpText('switchAndConfirmBtn') }}
                </button>
                <button
                  *ngIf="suggestion.isCurrentActive && !postForConfirmed"
                  type="button"
                  class="btn btn-primary btn-sm"
                  [disabled]="submitting || switchingPostFor"
                  (click)="confirmPostForLocation()"
                >
                  {{ 'PORTAL.LOCATIONS.CONFIRM_LOCATION_BTN' | translate }}
                </button>
              </div>
            </div>
          </section>

          <app-quick-post
            *ngIf="quickPostAvailable"
            [today]="minStartDate"
            [providerName]="providerName"
            (selected)="applyQuickPost($event)"
            (imageChanged)="onQuickPostImageChanged($event)"
          ></app-quick-post>

          <!-- Quick Post Overwrite Confirmation (protects manually entered fields) -->
          <div *ngIf="pendingQuickPostOverwrite as pending" id="qp-overwrite-banner" class="qp-ed-banner qp-ed-banner--conflict" role="alert">
            <strong>{{ qpText('overwriteTitle') }}</strong>
            <span>{{ qpText('overwriteBody') }} ({{ pending.conflictLabels }})</span>
            <div class="qp-ed-banner-actions">
              <button type="button" class="btn btn-primary btn-sm" (click)="confirmQuickPostOverwrite('merge')">
                {{ qpText('keepMyEdits') }}
              </button>
              <button type="button" class="btn btn-secondary btn-sm" (click)="confirmQuickPostOverwrite('replace')">
                {{ qpText('replaceAll') }}
              </button>
              <button type="button" class="btn btn-ghost btn-sm" (click)="cancelQuickPostOverwrite()">
                {{ 'PORTAL.COMMON.CANCEL' | translate }}
              </button>
            </div>
          </div>

          <!-- Quick Post Duplicate Warning -->
          <div *ngIf="quickPostDuplicateWarning" class="qp-ed-banner qp-ed-banner--danger" role="alert">
            <strong>{{ qpText('duplicateTitle') }}</strong>
            <span>{{ quickPostDuplicateWarning }}</span>
          </div>

          <!-- Quick Post Direct-Fill Status Banner -->
          <div
            *ngIf="quickPostApplied"
            id="qp-status-banner"
            class="qp-ed-banner"
            [class.qp-ed-banner--ready]="quickPostAttentionCount === 0"
            role="status"
          >
            <div class="qp-ed-banner-row">
              <div>
                <strong>
                  {{ quickPostAttentionCount > 0 ? qpAttentionSummary() : qpText('allClearTitle') }}
                </strong>
                <div *ngIf="quickPostNotes">{{ quickPostNotes }}</div>
              </div>
            </div>
          </div>

          <!-- SECTION 1: Basics -->
          <section class="form-section card">
            <div class="section-header">
              <span class="section-step-num">1</span>
              <div>
                <h2 class="section-title">{{ 'PORTAL.EVENT_EDITOR.STEP_1_TITLE' | translate }}</h2>
                <p class="section-desc">{{ 'PORTAL.EVENT_EDITOR.STEP_1_DESC' | translate }}</p>
              </div>
            </div>

            <div class="form-body">
              <!-- Title -->
              <div
                class="form-group"
                [class.qp-ed-field--missing]="qpFieldSeverity('name') === 'missing'"
                [class.qp-ed-field--confirm]="qpFieldSeverity('name') === 'confirm'"
              >
                <div class="field-label-row">
                  <label for="event-name" class="form-label required">{{ 'PORTAL.EVENT_EDITOR.NAME_LABEL' | translate }}</label>
                  <app-info-popover
                    class="post-title-info"
                    [ariaLabel]="'PORTAL.EVENT_EDITOR.INFO.TITLE_ARIA' | translate"
                    [title]="'PORTAL.EVENT_EDITOR.INFO.TITLE_HEADING' | translate"
                    [paragraphs]="[
                      'PORTAL.EVENT_EDITOR.INFO.TITLE_P1' | translate,
                      'PORTAL.EVENT_EDITOR.INFO.TITLE_P2' | translate,
                      'PORTAL.EVENT_EDITOR.INFO.TITLE_P3' | translate
                    ]"
                  ></app-info-popover>
                </div>
                <input
                  id="event-name"
                  type="text"
                  class="form-control"
                  [placeholder]="'PORTAL.EVENT_EDITOR.NAME_PLACEHOLDER' | translate"
                  [(ngModel)]="draft.name"
                  (ngModelChange)="onFieldEdited('name')"
                  maxlength="100"
                  required
                />
                <div *ngIf="quickPostAttention['name'] as flag" class="qp-ed-flag" [ngClass]="'qp-ed-flag--' + flag.severity">
                  <span>{{ flag.message }}</span>
                  <button *ngIf="flag.confirmable" type="button" class="qp-ed-confirm-chip" (click)="confirmQuickPostField('name')">✓ {{ qpText('confirmChip') }}</button>
                </div>
                <div class="field-footer">
                  <span class="form-hint">{{ 'PORTAL.EVENT_EDITOR.NAME_HINT' | translate }}</span>
                  <span class="char-count">{{ (draft.name || '').length }}/100</span>
                </div>
              </div>

              <!-- Category -->
              <div
                id="qp-field-category"
                class="form-group"
                [class.qp-ed-field--missing]="qpFieldSeverity('category') === 'missing'"
                [class.qp-ed-field--confirm]="qpFieldSeverity('category') === 'confirm'"
              >
                <label class="form-label required">{{ 'PORTAL.EVENT_EDITOR.CATEGORY_LABEL' | translate }}</label>
                <p class="form-hint category-subheadline">{{ 'PORTAL.EVENT_EDITOR.CATEGORY_HINT' | translate }}</p>
                <div *ngIf="quickPostAttention['category'] as flag" class="qp-ed-flag" [ngClass]="'qp-ed-flag--' + flag.severity">
                  <span>{{ flag.message }}</span>
                  <button *ngIf="flag.confirmable" type="button" class="qp-ed-confirm-chip" (click)="confirmQuickPostField('category')">✓ {{ qpText('confirmChip') }}</button>
                </div>
                <div class="category-grid">
                  <div
                    *ngFor="let cat of categories"
                    class="category-card-wrap"
                    [class.tooltip-open]="activeCategoryTooltip === cat.value"
                    (mouseenter)="openCategoryTooltip(cat.value)"
                    (mouseleave)="closeCategoryTooltip(cat.value)"
                  >
                    <button
                      type="button"
                      class="category-card-btn"
                      [class.selected]="draft.category === cat.value"
                      [attr.aria-pressed]="draft.category === cat.value"
                      [attr.aria-describedby]="'cat-tooltip-' + cat.value"
                      [disabled]="isPastEvent"
                      (click)="setCategory(cat.value)"
                      (focus)="openCategoryTooltip(cat.value)"
                      (blur)="closeCategoryTooltip(cat.value)"
                      (touchstart)="openCategoryTooltip(cat.value)"
                    >
                      <img
                        [src]="cat.icon"
                        alt=""
                        aria-hidden="true"
                        class="cat-icon-img"
                      />
                      <span class="cat-label">{{ 'CATEGORIES.' + cat.value.toUpperCase() | translate }}</span>
                    </button>
                    <div
                      class="category-tooltip"
                      [id]="'cat-tooltip-' + cat.value"
                      role="tooltip"
                      [class.visible]="activeCategoryTooltip === cat.value"
                      [attr.aria-hidden]="activeCategoryTooltip !== cat.value"
                    >
                      <strong class="category-tooltip-title">{{ 'CATEGORIES.' + cat.value.toUpperCase() | translate }}</strong>
                      <span class="category-tooltip-examples">{{ 'CATEGORIES_EXAMPLES.' + cat.value.toUpperCase() | translate }}</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Description -->
              <div
                class="form-group"
                [class.qp-ed-field--missing]="qpFieldSeverity('description') === 'missing'"
                [class.qp-ed-field--confirm]="qpFieldSeverity('description') === 'confirm'"
              >
                <div class="field-label-row">
                  <label for="event-desc" class="form-label required">{{ 'PORTAL.EVENT_EDITOR.DESC_LABEL' | translate }}</label>
                  <app-info-popover
                    class="post-desc-info"
                    [ariaLabel]="'PORTAL.EVENT_EDITOR.INFO.DESC_ARIA' | translate"
                    [title]="'PORTAL.EVENT_EDITOR.INFO.DESC_HEADING' | translate"
                    [paragraphs]="[
                      'PORTAL.EVENT_EDITOR.INFO.DESC_P1' | translate,
                      'PORTAL.EVENT_EDITOR.INFO.DESC_P2' | translate,
                      'PORTAL.EVENT_EDITOR.INFO.DESC_P3' | translate
                    ]"
                  ></app-info-popover>
                </div>
                <textarea
                  id="event-desc"
                  rows="4"
                  class="form-control form-textarea"
                  [placeholder]="'PORTAL.EVENT_EDITOR.DESC_PLACEHOLDER' | translate"
                  [ngModel]="draft.description"
                  (ngModelChange)="onDescriptionChange($event)"
                  [disabled]="isPastEvent"
                ></textarea>
                <div *ngIf="quickPostAttention['description'] as flag" class="qp-ed-flag" [ngClass]="'qp-ed-flag--' + flag.severity">
                  <span>{{ flag.message }}</span>
                  <button *ngIf="flag.confirmable" type="button" class="qp-ed-confirm-chip" (click)="confirmQuickPostField('description')">✓ {{ qpText('confirmChip') }}</button>
                </div>
                <div class="field-footer">
                  <span class="form-hint">{{ 'PORTAL.EVENT_EDITOR.DESC_HINT' | translate }}</span>
                  <span class="char-count">{{ (draft.description || '').length }} {{ 'PORTAL.EVENT_EDITOR.CHARS' | translate }}</span>
                </div>
              </div>
            </div>
          </section>

          <!-- SECTION 2: Media & Images -->
          <section class="form-section card">
            <div class="section-header">
              <span class="section-step-num">2</span>
              <div>
                <div style="display: flex; align-items: baseline; gap: 4px;">
                  <h2 class="section-title">{{ 'PORTAL.EVENT_EDITOR.STEP_2_TITLE' | translate }}</h2>
                  <span class="required-star">*</span>
                </div>
                <p class="section-desc">{{ 'PORTAL.EVENT_EDITOR.STEP_2_DESC' | translate }}</p>
              </div>
            </div>

            <div class="form-body">
              <!-- Photo Size & Safe-Area Guidance -->
              <div class="photo-upload-guidance" role="note">
                <p class="photo-guidance-size">{{ 'PORTAL.EVENT_EDITOR.PHOTO_GUIDANCE_SIZE' | translate }}</p>
                <p class="photo-guidance-safe-area">{{ 'PORTAL.EVENT_EDITOR.PHOTO_GUIDANCE_SAFE_AREA' | translate }}</p>
              </div>

              <!-- VAMO Photo Tip (Requirement 7) -->
              <div class="vamo-tip-box photo-attention-tip" role="note">
                <strong>{{ 'PORTAL.EVENT_EDITOR.PHOTO_TIP_TITLE' | translate }}</strong>
                <span>{{ 'PORTAL.EVENT_EDITOR.PHOTO_TIP_BODY' | translate }}</span>
              </div>

              <!-- Reorder Helper Copy (Requirement 8) -->
              <p class="photo-reorder-hint">
                {{ 'PORTAL.EVENT_EDITOR.PHOTO_REORDER_HINT' | translate }}
              </p>

              <!-- Unified Reorderable Gallery Preview Grid -->
              <div class="gallery-preview-grid" role="list">
                <div
                  *ngFor="let item of galleryItems; let idx = index; trackBy: trackByGalleryKey"
                  class="photo-preview-card"
                  role="listitem"
                  [attr.data-gallery-index]="idx"
                  [attr.tabindex]="isPastEvent ? -1 : 0"
                  [attr.draggable]="!isPastEvent && !submitting && galleryItems.length > 1"
                  [attr.aria-label]="getGalleryItemAriaLabel(idx)"
                  [class.selected-for-preview]="isPreviewImageSelected(item.url)"
                  [class.is-dragging]="draggingGalleryIndex === idx"
                  [class.is-drag-target]="dragOverGalleryIndex === idx && draggingGalleryIndex !== null && draggingGalleryIndex !== idx"
                  (click)="selectPreviewImage(item.url)"
                  (keydown)="onGalleryItemKeydown($event, idx, item)"
                  (dragstart)="onGalleryItemDragStart($event, idx)"
                  (dragover)="onGalleryItemDragOver($event, idx)"
                  (drop)="onGalleryItemDrop($event, idx)"
                  (dragend)="onGalleryItemDragEnd()"
                  (touchstart)="onGalleryTouchStart($event, idx)"
                  (touchmove)="onGalleryTouchMove($event)"
                  (touchend)="onGalleryTouchEnd()"
                  (touchcancel)="onGalleryTouchCancel()"
                >
                  <app-fit-image
                    [src]="item.url"
                    [alt]="(item.kind === 'existing' ? 'PORTAL.EVENT_EDITOR.ALT_EXISTING' : 'PORTAL.EVENT_EDITOR.ALT_NEW') | translate"
                    imgClass="preview-img"
                  ></app-fit-image>
                  <span *ngIf="idx === 0" class="cover-badge">{{ 'PORTAL.EVENT_EDITOR.COVER_BADGE' | translate }}</span>
                  <div *ngIf="galleryItems.length > 1 && !isPastEvent" class="photo-reorder-controls">
                    <button
                      type="button"
                      class="reorder-photo-btn"
                      [disabled]="idx === 0 || submitting"
                      [attr.aria-label]="'PORTAL.EVENT_EDITOR.MOVE_PHOTO_LEFT' | translate"
                      [title]="'PORTAL.EVENT_EDITOR.MOVE_PHOTO_LEFT' | translate"
                      (click)="$event.stopPropagation(); moveGalleryItem(idx, idx - 1)"
                    >‹</button>
                    <button
                      type="button"
                      class="reorder-photo-btn"
                      [disabled]="idx === galleryItems.length - 1 || submitting"
                      [attr.aria-label]="'PORTAL.EVENT_EDITOR.MOVE_PHOTO_RIGHT' | translate"
                      [title]="'PORTAL.EVENT_EDITOR.MOVE_PHOTO_RIGHT' | translate"
                      (click)="$event.stopPropagation(); moveGalleryItem(idx, idx + 1)"
                    >›</button>
                  </div>
                  <button
                    *ngIf="item.kind === 'new' && item.original && !isPastEvent"
                    type="button"
                    class="edit-photo-btn"
                    [disabled]="submitting"
                    [attr.aria-label]="'PORTAL.EVENT_EDITOR.EDIT_PHOTO' | translate"
                    [title]="'PORTAL.EVENT_EDITOR.EDIT_PHOTO' | translate"
                    (click)="$event.stopPropagation(); editGalleryItem(idx)"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M6.13 1L6 16a2 2 0 0 0 2 2h15"></path>
                      <path d="M1 6.13L16 6a2 2 0 0 1 2 2v15"></path>
                    </svg>
                  </button>
                  <button type="button" class="remove-photo-btn" (click)="$event.stopPropagation(); removeGalleryItem(idx)" [disabled]="isPastEvent" [attr.aria-label]="'PORTAL.EVENT_EDITOR.REMOVE_PHOTO' | translate" [title]="'PORTAL.EVENT_EDITOR.REMOVE_PHOTO' | translate">✕</button>
                </div>

                <!-- Upload Dropzone Button -->
                <label
                  class="upload-dropzone-btn"
                  *ngIf="!isPastEvent"
                  tabindex="0"
                  role="button"
                  [class.drag-over]="isPhotoDragOver"
                  [class.disabled]="submitting || isPastEvent"
                  [attr.aria-disabled]="submitting || isPastEvent"
                  (keydown.enter)="onDropzoneKeydown($event, photoFileInput)"
                  (keydown.space)="onDropzoneKeydown($event, photoFileInput)"
                  (dragenter)="onPhotoDragEnter($event)"
                  (dragover)="onPhotoDragOver($event)"
                  (dragleave)="onPhotoDragLeave($event)"
                  (drop)="onPhotoDrop($event)"
                >
                  <input
                    #photoFileInput
                    type="file"
                    class="hidden-file-input"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    [disabled]="submitting || isPastEvent"
                    (change)="onFilesSelected($event)"
                  />
                  <div class="dropzone-content">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                      <circle cx="8.5" cy="8.5" r="1.5"></circle>
                      <polyline points="21 15 16 10 5 21"></polyline>
                    </svg>
                    <div style="display: flex; align-items: baseline; gap: 4px;">
                      <span class="dropzone-label">{{ 'PORTAL.EVENT_EDITOR.ADD_PHOTOS' | translate }}</span>
                      <span class="required-star">*</span>
                    </div>
                    <span class="dropzone-subhint">{{ 'PORTAL.EVENT_EDITOR.DRAG_DROP_HINT' | translate }}</span>
                    <span class="dropzone-hint">{{ 'PORTAL.EVENT_EDITOR.PHOTO_FORMATS' | translate }}</span>
                  </div>
                </label>
              </div>
              <p class="form-hint mt-2">
                {{ 'PORTAL.EVENT_EDITOR.MEDIA_HINT' | translate }}
              </p>
            </div>
          </section>

          <!-- SECTION 3: Schedule & Timing -->
          <section class="form-section card">
            <div class="section-header">
              <span class="section-step-num">3</span>
              <div>
                <h2 class="section-title">{{ 'PORTAL.EVENT_EDITOR.STEP_3_TITLE' | translate }}</h2>
                <p class="section-desc">{{ 'PORTAL.EVENT_EDITOR.STEP_3_DESC' | translate }}</p>
              </div>
            </div>

            <div class="form-body">
              <!-- Mode Selector -->
              <div class="form-group">
                <label class="form-label required">{{ 'PORTAL.EVENT_EDITOR.SCHEDULE_TYPE_LABEL' | translate }}</label>
                <div class="schedule-type-toggle">
                  <button
                    type="button"
                    class="type-tab-btn"
                    [class.active]="draft.mode === 'single'"
                    [disabled]="datesLocked || isPastEvent"
                    (click)="setMode('single')"
                  >
                    {{ 'PORTAL.EVENT_EDITOR.MODE_SINGLE_TAB' | translate }}
                  </button>
                  <div class="type-tab-with-info" [class.active]="draft.mode === 'recurring'">
                    <button
                      type="button"
                      class="type-tab-btn"
                      [class.active]="draft.mode === 'recurring'"
                      [disabled]="datesLocked || isPastEvent"
                      (click)="setMode('recurring')"
                    >
                      {{ 'PORTAL.EVENT_EDITOR.MODE_RECURRING_TAB' | translate }}
                    </button>
                    <app-info-popover
                      class="recurring-info"
                      align="end"
                      [ariaLabel]="'PORTAL.EVENT_EDITOR.INFO.RECURRING_ARIA' | translate"
                      [title]="'PORTAL.EVENT_EDITOR.INFO.RECURRING_TITLE' | translate"
                      [paragraphs]="[
                        'PORTAL.EVENT_EDITOR.INFO.RECURRING_P1' | translate,
                        'PORTAL.EVENT_EDITOR.INFO.RECURRING_P2' | translate,
                        'PORTAL.EVENT_EDITOR.INFO.RECURRING_P3' | translate
                      ]"
                    ></app-info-popover>
                  </div>
                </div>
              </div>

              <!-- SINGLE MODE: Date Pickers -->
              <div *ngIf="draft.mode === 'single'" class="single-mode-fields">
                <div class="form-row">
                  <div
                    class="form-group flex-1"
                    [class.qp-ed-field--missing]="qpFieldSeverity('startDate') === 'missing'"
                    [class.qp-ed-field--confirm]="qpFieldSeverity('startDate') === 'confirm'"
                  >
                    <label for="start-date" class="form-label required">{{ 'PORTAL.EVENT_EDITOR.START_DATE_LABEL' | translate }}</label>
                    <input
                      id="start-date"
                      type="date"
                      class="form-control"
                      [min]="minStartDate"
                      [(ngModel)]="draft.startDate"
                      [disabled]="datesLocked || isPastEvent"
                      (ngModelChange)="onStartDateChange()"
                      required
                    />
                    <div *ngIf="quickPostAttention['startDate'] as flag" class="qp-ed-flag" [ngClass]="'qp-ed-flag--' + flag.severity">
                      <span>{{ flag.message }}</span>
                      <button *ngIf="flag.confirmable" type="button" class="qp-ed-confirm-chip" (click)="confirmQuickPostField('startDate')">✓ {{ qpText('confirmChip') }}</button>
                    </div>
                    <div *ngIf="scheduleErrors['startDate']" class="field-inline-error">
                      {{ scheduleErrors['startDate'] | translate }}
                    </div>
                  </div>

                  <div class="form-group flex-1" *ngIf="multiDay">
                    <label for="end-date" class="form-label required">{{ 'PORTAL.EVENT_EDITOR.END_DATE_LABEL' | translate }}</label>
                    <input
                      id="end-date"
                      type="date"
                      class="form-control"
                      [min]="draft.startDate || minStartDate"
                      [(ngModel)]="draft.endDate"
                      [disabled]="datesLocked || isPastEvent"
                      (ngModelChange)="onEndDateChange()"
                      required
                    />
                    <div *ngIf="scheduleErrors['endDate']" class="field-inline-error">
                      {{ scheduleErrors['endDate'] | translate }}
                    </div>
                  </div>
                </div>

                <!-- Multi-Day Toggle -->
                <div class="toggle-row">
                  <label class="toggle-control">
                    <input
                      type="checkbox"
                      [checked]="multiDay"
                      [disabled]="datesLocked || isPastEvent"
                      (change)="toggleMultiDay()"
                    />
                    <span class="toggle-switch"></span>
                    <span class="toggle-text">{{ 'PORTAL.EVENT_EDITOR.MULTI_DAY_LABEL' | translate }}</span>
                  </label>
                </div>
              </div>

              <!-- RECURRING MODE: Weekdays Picker -->
              <div
                *ngIf="draft.mode === 'recurring'"
                id="qp-field-recurring"
                class="recurring-mode-fields"
                [class.qp-ed-field--missing]="qpFieldSeverity('recurring') === 'missing'"
                [class.qp-ed-field--confirm]="qpFieldSeverity('recurring') === 'confirm'"
              >
                <label class="form-label required">{{ 'PORTAL.EVENT_EDITOR.WEEKDAYS_LABEL' | translate }}</label>
                <p class="form-hint">{{ 'PORTAL.EVENT_EDITOR.WEEKDAYS_HINT' | translate }}</p>
                <div class="weekday-pill-grid">
                  <button
                    type="button"
                    *ngFor="let day of allWeekdays"
                    class="weekday-pill-btn"
                    [class.selected]="isDaySelected(day.key)"
                    [disabled]="datesLocked || isPastEvent"
                    (click)="toggleDay(day.key)"
                  >
                    {{ 'EVENTS.RECURRING.DAYS.' + day.key | translate }}
                  </button>
                </div>
                <div *ngIf="quickPostAttention['recurring'] as flag" class="qp-ed-flag" [ngClass]="'qp-ed-flag--' + flag.severity">
                  <span>{{ flag.message }}</span>
                  <button *ngIf="flag.confirmable" type="button" class="qp-ed-confirm-chip" (click)="confirmQuickPostField('recurring')">✓ {{ qpText('confirmChip') }}</button>
                </div>
                <div *ngIf="scheduleErrors['recurring']" class="field-inline-error">
                  {{ scheduleErrors['recurring'] | translate }}
                </div>
              </div>

              <!-- TIME WINDOW SECTION -->
              <div class="time-section mt-4">
                <div class="toggle-row mb-3">
                  <label class="toggle-control">
                    <input
                      type="checkbox"
                      [checked]="draft.allDay"
                      [disabled]="datesLocked || isPastEvent"
                      (change)="toggleAllDay()"
                    />
                    <span class="toggle-switch"></span>
                    <span class="toggle-text">{{ 'PORTAL.EVENT_EDITOR.ALL_DAY_LABEL' | translate }}</span>
                  </label>
                </div>

                <div *ngIf="!draft.allDay" class="time-inputs-row">
                  <div
                    class="form-group flex-1"
                    [class.qp-ed-field--missing]="qpFieldSeverity('from') === 'missing'"
                    [class.qp-ed-field--confirm]="qpFieldSeverity('from') === 'confirm'"
                  >
                    <label for="time-from" class="form-label required">{{ 'PORTAL.EVENT_EDITOR.START_TIME_LABEL' | translate }}</label>
                    <input
                      id="time-from"
                      type="time"
                      class="form-control"
                      [(ngModel)]="draft.from"
                      [disabled]="datesLocked || isPastEvent"
                      (ngModelChange)="onTimeChange()"
                      required
                    />
                    <div *ngIf="quickPostAttention['from'] as flag" class="qp-ed-flag" [ngClass]="'qp-ed-flag--' + flag.severity">
                      <span>{{ flag.message }}</span>
                      <button *ngIf="flag.confirmable" type="button" class="qp-ed-confirm-chip" (click)="confirmQuickPostField('from')">✓ {{ qpText('confirmChip') }}</button>
                    </div>
                    <div *ngIf="scheduleErrors['from']" class="field-inline-error">
                      {{ scheduleErrors['from'] | translate }}
                    </div>
                  </div>

                  <div
                    class="form-group flex-1"
                    *ngIf="!draft.openEnd"
                    [class.qp-ed-field--missing]="qpFieldSeverity('to') === 'missing'"
                    [class.qp-ed-field--confirm]="qpFieldSeverity('to') === 'confirm'"
                  >
                    <label for="time-to" class="form-label required">{{ 'PORTAL.EVENT_EDITOR.END_TIME_LABEL' | translate }}</label>
                    <input
                      id="time-to"
                      type="time"
                      class="form-control"
                      [(ngModel)]="draft.to"
                      [disabled]="datesLocked || isPastEvent"
                      (ngModelChange)="onTimeChange()"
                      required
                    />
                    <div *ngIf="quickPostAttention['to'] as flag" class="qp-ed-flag" [ngClass]="'qp-ed-flag--' + flag.severity">
                      <span>{{ flag.message }}</span>
                      <button *ngIf="flag.confirmable" type="button" class="qp-ed-confirm-chip" (click)="confirmQuickPostField('to')">✓ {{ qpText('confirmChip') }}</button>
                    </div>
                    <div *ngIf="scheduleErrors['to']" class="field-inline-error">
                      {{ scheduleErrors['to'] | translate }}
                    </div>
                  </div>
                </div>

                <div *ngIf="!draft.allDay" class="toggle-row">
                  <label class="toggle-control">
                    <input
                      type="checkbox"
                      [checked]="draft.openEnd"
                      [disabled]="datesLocked || isPastEvent"
                      (change)="toggleOpenEnd()"
                    />
                    <span class="toggle-switch"></span>
                    <span class="toggle-text">{{ 'PORTAL.EVENT_EDITOR.OPEN_END_LABEL' | translate }}</span>
                  </label>
                </div>
              </div>
            </div>
          </section>

          <!-- SECTION 4: Location & Area -->
          <section class="form-section card">
            <div class="section-header">
              <span class="section-step-num">4</span>
              <div>
                <h2 class="section-title">{{ 'PORTAL.EVENT_EDITOR.STEP_4_TITLE' | translate }}</h2>
                <p class="section-desc">{{ 'PORTAL.EVENT_EDITOR.STEP_4_DESC' | translate }}</p>
              </div>
            </div>

            <div class="form-body">
              <!-- Area Selector -->
              <div class="form-group">
                <label for="area-select" class="form-label required">{{ 'PORTAL.EVENT_EDITOR.AREA_LABEL' | translate }}</label>
                <select
                  id="area-select"
                  class="form-select"
                  [(ngModel)]="selectedAreaId"
                  (ngModelChange)="markDirty()"
                  required
                >
                  <option value="" disabled>{{ 'PORTAL.EVENT_EDITOR.AREA_PLACEHOLDER' | translate }}</option>
                  <option *ngFor="let area of availableAreas" [value]="area.id">
                    {{ area.emoji }} {{ area.name }}
                  </option>
                </select>
                <span class="form-hint">{{ 'PORTAL.EVENT_EDITOR.AREA_HINT' | translate }}</span>
              </div>

              <!-- Address Field -->
              <div
                class="form-group"
                [class.qp-ed-field--missing]="qpFieldSeverity('address') === 'missing'"
                [class.qp-ed-field--confirm]="qpFieldSeverity('address') === 'confirm'"
              >
                <label for="event-address" class="form-label required">{{ 'PORTAL.EVENT_EDITOR.ADDRESS_LABEL' | translate }}</label>
                <input
                  id="event-address"
                  type="text"
                  class="form-control"
                  [placeholder]="'PORTAL.EVENT_EDITOR.ADDRESS_PLACEHOLDER' | translate"
                  [(ngModel)]="draft.address"
                  (ngModelChange)="onFieldEdited('address')"
                  required
                />
                <span *ngIf="isUsingSavedBusinessLocation" class="form-hint">
                  {{ qpText('usingSavedBusinessLocation') }}
                </span>
                <div *ngIf="quickPostVenueSuggestion" class="qp-ed-venue-chip">
                  <span>{{ qpText('venueSuggestionPrefix') }} <strong>{{ quickPostVenueSuggestion }}</strong></span>
                  <button
                    type="button"
                    class="qp-ed-confirm-chip"
                    [disabled]="resolvingFlyerVenue"
                    (click)="applyQuickPostVenueSuggestion()"
                  >
                    {{ resolvingFlyerVenue ? qpText('resolvingFlyerVenue') : qpText('useFlyerVenue') }}
                  </button>
                  <button type="button" class="btn btn-ghost btn-sm" (click)="quickPostVenueSuggestion = null">✕</button>
                </div>
                <span *ngIf="alternativeVenueNotice" class="form-hint" data-testid="qp-alt-venue-notice">
                  {{ alternativeVenueNotice }}
                </span>
                <div *ngIf="quickPostAttention['address'] as flag" class="qp-ed-flag" [ngClass]="'qp-ed-flag--' + flag.severity">
                  <span>{{ flag.message }}</span>
                  <button *ngIf="flag.confirmable" type="button" class="qp-ed-confirm-chip" (click)="confirmQuickPostField('address')">✓ {{ qpText('confirmChip') }}</button>
                </div>
              </div>

              <!-- Interactive Visual Map & Pin Location Picker -->
              <div class="location-picker-box">
                <div class="lp-header-row">
                  <div>
                    <label class="form-label mb-1">{{ 'PORTAL.EVENT_EDITOR.PIN_LABEL' | translate }}</label>
                    <p class="lp-subhint">{{ 'PORTAL.EVENT_EDITOR.PIN_HINT' | translate }}</p>
                  </div>
                  <div class="lp-quick-actions">
                    <button
                      type="button"
                      class="btn btn-sm btn-secondary"
                      *ngIf="providerLat !== null && providerLng !== null"
                      (click)="useBusinessLocation()"
                      [title]="'PORTAL.EVENT_EDITOR.USE_BUSINESS_LOC_TITLE' | translate"
                    >
                      {{ 'PORTAL.EVENT_EDITOR.USE_BUSINESS_LOC' | translate }}
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm btn-secondary"
                      (click)="detectCurrentLocation()"
                      [disabled]="detectingLocation"
                      [title]="'PORTAL.EVENT_EDITOR.USE_MY_LOC_TITLE' | translate"
                    >
                      <span *ngIf="detectingLocation" class="spinner-inline mr-1"></span>
                      <span>{{ 'PORTAL.EVENT_EDITOR.USE_MY_LOC' | translate }}</span>
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm btn-ghost"
                      *ngIf="lat !== null && lng !== null"
                      (click)="clearLocation()"
                      [title]="'PORTAL.EVENT_EDITOR.CLEAR_PIN_TITLE' | translate"
                    >
                      {{ 'PORTAL.EVENT_EDITOR.CLEAR_PIN' | translate }}
                    </button>
                  </div>
                </div>

                <!-- Geolocation error alert if any -->
                <div *ngIf="locationError" class="lp-error-banner">
                  <span>⚠️ {{ locationError }}</span>
                  <button type="button" class="btn-text-close" (click)="locationError = null">✕</button>
                </div>

                <!-- Interactive Map Container -->
                <div class="lp-map-wrapper">
                  <div #mapContainer id="listing-map-canvas" class="lp-map"></div>

                  <!-- Overlay prompt if no pin set -->
                  <div *ngIf="lat === null || lng === null" class="lp-map-overlay" (click)="focusMap()">
                    <div class="lp-overlay-content">
                      <span class="lp-overlay-icon">📍</span>
                      <div>
                        <strong>{{ 'PORTAL.EVENT_EDITOR.NO_PIN_TITLE' | translate }}</strong>
                        <p>{{ 'PORTAL.EVENT_EDITOR.NO_PIN_DESC' | translate }}</p>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Location Status & Coordinates Accordion -->
                <div class="lp-status-bar">
                  <div class="lp-status-left">
                    <span class="status-indicator-dot" [class.active]="lat !== null && lng !== null"></span>
                    <span *ngIf="lat !== null && lng !== null" class="lp-coords-summary">
                      <strong>{{ 'PORTAL.EVENT_EDITOR.PINNED_PREFIX' | translate }}</strong> {{ lat | number:'1.4-4' }}, {{ lng | number:'1.4-4' }}
                      <span *ngIf="draft.address" class="lp-address-preview">({{ draft.address }})</span>
                    </span>
                    <span *ngIf="lat === null || lng === null" class="lp-coords-empty">
                      {{ 'PORTAL.EVENT_EDITOR.NO_COORDS_PINNED' | translate }}
                    </span>
                  </div>

                  <div class="lp-status-right">
                    <a
                      *ngIf="lat && lng"
                      [href]="getGoogleMapsUrl()"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn btn-sm btn-ghost map-preview-link"
                    >
                      {{ 'PORTAL.EVENT_EDITOR.GOOGLE_MAPS_LINK' | translate }}
                    </a>
                    <button
                      type="button"
                      class="btn btn-sm btn-ghost coords-toggle-btn"
                      (click)="showManualCoords = !showManualCoords"
                    >
                      {{ (showManualCoords ? 'PORTAL.EVENT_EDITOR.HIDE_COORDS_BTN' : 'PORTAL.EVENT_EDITOR.MANUAL_COORDS_BTN') | translate }}
                    </button>
                  </div>
                </div>

                <!-- Manual / Fine-Tune Coordinate Inputs (Collapsible) -->
                <div *ngIf="showManualCoords" class="manual-coords-panel mt-3">
                  <div class="form-row">
                    <div class="form-group flex-1">
                      <label for="coord-lat" class="form-label">{{ 'PORTAL.EVENT_EDITOR.LAT_LABEL' | translate }}</label>
                      <input
                        id="coord-lat"
                        type="number"
                        step="0.000001"
                        class="form-control"
                        placeholder="e.g. 19.318554"
                        [(ngModel)]="lat"
                        (ngModelChange)="onCoordChange()"
                      />
                    </div>
                    <div class="form-group flex-1">
                      <label for="coord-lng" class="form-label">{{ 'PORTAL.EVENT_EDITOR.LNG_LABEL' | translate }}</label>
                      <input
                        id="coord-lng"
                        type="number"
                        step="0.000001"
                        class="form-control"
                        placeholder="e.g. -69.539809"
                        [(ngModel)]="lng"
                        (ngModelChange)="onCoordChange()"
                      />
                    </div>
                  </div>
                  <span class="form-hint">{{ 'PORTAL.EVENT_EDITOR.COORDS_HINT' | translate }}</span>
                </div>
              </div>
            </div>
          </section>

          <!-- SECTION 5: Pricing & Promotions -->
          <section class="form-section card">
            <div class="section-header">
              <span class="section-step-num">5</span>
              <div>
                <h2 class="section-title">{{ 'PORTAL.EVENT_EDITOR.STEP_5_TITLE' | translate }}</h2>
                <p class="section-desc">{{ 'PORTAL.EVENT_EDITOR.STEP_5_DESC' | translate }}</p>
              </div>
            </div>

            <div class="form-body">
              <!-- Pricing Model Buttons -->
              <div
                id="qp-field-pricing"
                class="form-group"
                [class.qp-ed-field--missing]="qpFieldSeverity('pricing') === 'missing'"
                [class.qp-ed-field--confirm]="qpFieldSeverity('pricing') === 'confirm'"
              >
                <div class="pricing-model-selector">
                  <button
                    type="button"
                    class="pricing-tab-btn"
                    [class.active]="!quickPostPricingUnselected && draft.isFree"
                    (click)="setPricingModel('free')"
                  >
                    {{ 'PORTAL.EVENT_EDITOR.FREE_TAB' | translate }}
                  </button>
                  <button
                    type="button"
                    class="pricing-tab-btn"
                    [class.active]="!quickPostPricingUnselected && !draft.isFree && !draft.contactForPrice"
                    (click)="setPricingModel('paid')"
                  >
                    {{ 'PORTAL.EVENT_EDITOR.PAID_TAB' | translate }}
                  </button>
                  <button
                    type="button"
                    class="pricing-tab-btn"
                    [class.active]="!quickPostPricingUnselected && draft.contactForPrice"
                    (click)="setPricingModel('contact')"
                  >
                    {{ 'PORTAL.EVENT_EDITOR.CONTACT_TAB' | translate }}
                  </button>
                </div>
                <div *ngIf="quickPostAttention['pricing'] as flag" class="qp-ed-flag" [ngClass]="'qp-ed-flag--' + flag.severity">
                  <span>{{ flag.message }}</span>
                  <button *ngIf="flag.confirmable" type="button" class="qp-ed-confirm-chip" (click)="confirmQuickPostField('pricing')">✓ {{ qpText('confirmChip') }}</button>
                </div>
              </div>

              <!-- Price & Currency Inputs when Paid -->
              <div *ngIf="!quickPostPricingUnselected && !draft.isFree && !draft.contactForPrice" class="form-row mt-3">
                <div
                  class="form-group flex-1"
                  [class.qp-ed-field--missing]="qpFieldSeverity('price') === 'missing'"
                  [class.qp-ed-field--confirm]="qpFieldSeverity('price') === 'confirm'"
                >
                  <label for="price-input" class="form-label required">{{ 'PORTAL.EVENT_EDITOR.PRICE_LABEL' | translate }}</label>
                  <input
                    id="price-input"
                    type="number"
                    min="0"
                    step="0.01"
                    class="form-control"
                    placeholder="0.00"
                    [(ngModel)]="draft.price"
                    (ngModelChange)="onFieldEdited('price')"
                    required
                  />
                  <div *ngIf="quickPostAttention['price'] as flag" class="qp-ed-flag" [ngClass]="'qp-ed-flag--' + flag.severity">
                    <span>{{ flag.message }}</span>
                    <button *ngIf="flag.confirmable" type="button" class="qp-ed-confirm-chip" (click)="confirmQuickPostField('price')">✓ {{ qpText('confirmChip') }}</button>
                  </div>
                </div>
                <div
                  class="form-group"
                  style="width: 130px;"
                  [class.qp-ed-field--missing]="qpFieldSeverity('currency') === 'missing'"
                  [class.qp-ed-field--confirm]="qpFieldSeverity('currency') === 'confirm'"
                >
                  <label for="currency-select" class="form-label required">{{ 'PORTAL.EVENT_EDITOR.CURRENCY_LABEL' | translate }}</label>
                  <select
                    id="currency-select"
                    class="form-select"
                    [(ngModel)]="draft.currency"
                    (ngModelChange)="onFieldEdited('currency')"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="DOP">DOP ($)</option>
                  </select>
                  <div *ngIf="quickPostAttention['currency'] as flag" class="qp-ed-flag" [ngClass]="'qp-ed-flag--' + flag.severity">
                    <span>{{ flag.message }}</span>
                    <button *ngIf="flag.confirmable" type="button" class="qp-ed-confirm-chip" (click)="confirmQuickPostField('currency')">✓ {{ qpText('confirmChip') }}</button>
                  </div>
                </div>
              </div>

              <!-- Price Unit Selector when Paid (matches VAMO mobile app) -->
              <div
                *ngIf="!quickPostPricingUnselected && !draft.isFree && !draft.contactForPrice"
                id="qp-field-price-unit"
                class="form-group mt-3"
                [class.qp-ed-field--missing]="qpFieldSeverity('priceUnit') === 'missing'"
                [class.qp-ed-field--confirm]="qpFieldSeverity('priceUnit') === 'confirm'"
              >
                <label class="form-label" id="price-unit-label">{{ 'EVENTS.PRICING.UNIT_LABEL' | translate }}</label>
                <div class="price-unit-selector" role="group" aria-labelledby="price-unit-label">
                  <button
                    type="button"
                    *ngFor="let unit of priceUnits"
                    class="price-unit-btn"
                    [attr.data-price-unit]="unit"
                    [class.active]="(draft.price_unit || 'per_person') === unit"
                    [attr.aria-pressed]="(draft.price_unit || 'per_person') === unit"
                    [disabled]="isPastEvent"
                    (click)="setPriceUnit(unit)"
                  >
                    {{ 'EVENTS.PRICING.UNIT.' + unit.toUpperCase() | translate }}
                  </button>
                </div>
                <div *ngIf="quickPostAttention['priceUnit'] as flag" class="qp-ed-flag" [ngClass]="'qp-ed-flag--' + flag.severity">
                  <span>{{ flag.message }}</span>
                  <button *ngIf="flag.confirmable" type="button" class="qp-ed-confirm-chip" (click)="confirmQuickPostField('priceUnit')">✓ {{ qpText('confirmChip') }}</button>
                </div>
              </div>

              <!-- VAMO Secret Toggle & Text (matches mobile app VamoSecretFieldComponent) -->
              <div class="promotion-box vamo-secret-box mt-4">
                <div class="toggle-row mb-2">
                  <label class="toggle-control">
                    <input
                      type="checkbox"
                      [checked]="draft.hasPromotion"
                      (change)="togglePromotion()"
                    />
                    <span class="toggle-switch"></span>
                    <svg class="secret-key-icon" width="18" height="18" viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M230 282A118 118 0 1 1 278 216L456 372Q468 383 458 395L416 440Q407 448 398 440L362 400L336 424Q327 432 318 424L289 398Q278 387 288 376L312 349Z" stroke-width="34"></path>
                      <circle cx="152" cy="171" r="35" stroke-width="26"></circle>
                    </svg>
                    <span class="toggle-text"><strong>{{ 'PORTAL.EVENT_EDITOR.PROMOTION_TOGGLE' | translate }}</strong></span>
                  </label>
                </div>
                <p class="secret-description">{{ 'PORTAL.EVENT_EDITOR.PROMO_DESCRIPTION' | translate }}</p>

                <div *ngIf="draft.hasPromotion" class="form-group mt-3">
                  <label for="promo-text" class="form-label required">{{ 'PORTAL.EVENT_EDITOR.PROMO_TEXT_LABEL' | translate }}</label>
                  <textarea
                    id="promo-text"
                    rows="2"
                    class="form-control"
                    [placeholder]="'PORTAL.EVENT_EDITOR.PROMO_TEXT_PLACEHOLDER' | translate"
                    [(ngModel)]="draft.promoText"
                    (ngModelChange)="markDirty()"
                    maxlength="80"
                    required
                  ></textarea>
                  <span class="form-hint secret-tip-hint">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M9 18h6"></path>
                      <path d="M10 22h4"></path>
                      <path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"></path>
                    </svg>
                    <span>{{ 'PORTAL.EVENT_EDITOR.PROMO_TEXT_HINT' | translate }}</span>
                  </span>
                </div>
              </div>
            </div>
          </section>

          <!-- Single Final Review Confirmation for Quick Post -->
          <div *ngIf="quickPostApplied && !isPastEvent" id="qp-final-review" class="qp-ed-final-review">
            <label class="qp-ed-final-check">
              <input type="checkbox" [(ngModel)]="quickPostReviewConfirmed" />
              <span>{{ qpText('finalReviewCheck') }}</span>
            </label>
          </div>

          <!-- Bottom Error Banner if save failed -->
          <div *ngIf="errorMessage" class="alert alert-danger mt-3" role="alert">
            <div class="alert-icon">⚠️</div>
            <div class="alert-message">{{ errorMessage }}</div>
            <button type="button" class="alert-close" (click)="errorMessage = null" [attr.aria-label]="'PORTAL.LISTINGS.DISMISS_ALERT' | translate">✕</button>
          </div>

          <!-- Synchronized Bottom Action Buttons (Visible across all viewports) -->
          <div class="bottom-actions card card-flat">
            <div class="bottom-actions-status">
              <span *ngIf="providerName" class="post-for-final-badge">
                {{ 'PORTAL.LOCATIONS.POST_FOR' | translate }}: <strong>{{ providerName }}</strong>
              </span>
              <span *ngIf="isDirty" class="unsaved-indicator">
                <span class="unsaved-dot"></span>
                <span>{{ 'PORTAL.EVENT_EDITOR.UNSAVED_CHANGES' | translate }}</span>
              </span>
              <span *ngIf="!isDirty && isEditMode" class="saved-indicator">
                <span>{{ 'PORTAL.EVENT_EDITOR.ALL_CHANGES_SAVED' | translate }}</span>
              </span>
            </div>

            <div class="bottom-actions-buttons">
              <button type="button" class="btn btn-secondary" (click)="onCancel()" [disabled]="submitting">
                {{ 'PORTAL.COMMON.CANCEL' | translate }}
              </button>
              <ng-container *ngIf="isPastEvent">
                <button type="button" class="btn btn-primary" (click)="copyPastEvent()" [disabled]="submitting">
                  <span *ngIf="submitting" class="spinner-inline"></span>
                  <span>{{ 'PORTAL.EVENT_EDITOR.COPY_AS_NEW_BTN' | translate }}</span>
                </button>
              </ng-container>
              <ng-container *ngIf="!isPastEvent">
                <button
                  *ngIf="canPromotePost"
                  type="button"
                  class="btn btn-outline-primary promote-post-btn"
                  (click)="onPromotePost()"
                  [disabled]="submitting"
                  [title]="'PORTAL.EVENT_EDITOR.PROMOTE_POST_TITLE' | translate"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path>
                  </svg>
                  <span>{{ 'PORTAL.EVENT_EDITOR.PROMOTE_POST_BTN' | translate }}</span>
                </button>
                <button type="button" class="btn btn-secondary" (click)="saveDraft()" [disabled]="submitting">
                  <span *ngIf="submitting && saveTargetStatus === 'draft'" class="spinner-inline"></span>
                  <span>{{ 'PORTAL.EVENT_EDITOR.SAVE_DRAFT_BTN' | translate }}</span>
                </button>
                <button type="button" class="btn btn-primary" (click)="publishListing()" [disabled]="submitting || isManagerRestricted">
                  <span *ngIf="submitting && saveTargetStatus === 'published'" class="spinner-inline"></span>
                  <span>{{ (isEditMode && !isDraft ? 'PORTAL.EVENT_EDITOR.SAVE_UPDATE_BTN' : 'PORTAL.EVENT_EDITOR.PUBLISH_BTN') | translate }}</span>
                </button>
              </ng-container>
            </div>
          </div>
        </main>

        <!-- Sticky App Preview Column (Right) -->
        <aside class="editor-preview-col">
          <div class="preview-card-sticky">
            <div class="preview-header-bar">
              <div class="preview-header-titles">
                <span class="preview-title">{{ 'PORTAL.EVENT_EDITOR.PREVIEW.TITLE' | translate }}</span>
                <span class="preview-approx-note">{{ 'PORTAL.EVENT_EDITOR.PREVIEW.APPROXIMATE_NOTE' | translate }}</span>
              </div>
              <span class="live-pill">{{ 'PORTAL.EVENT_EDITOR.PREVIEW.LIVE_SYNC' | translate }}</span>
            </div>

            <!-- Selected Location Confirmation Badge on Final Preview -->
            <div *ngIf="providerName" class="preview-location-strip">
              <span class="preview-location-label">{{ 'PORTAL.LOCATIONS.POST_FOR' | translate }}:</span>
              <strong class="preview-location-name">{{ providerName }}</strong>
            </div>

            <!-- Placement Mode Selector -->
            <div class="preview-placement-bar">
              <span class="preview-placement-label" id="preview-placement-label">
                {{ 'PORTAL.EVENT_EDITOR.PREVIEW.PREVIEW_IMAGE_AS' | translate }}
              </span>
              <div class="preview-placement-tabs" role="group" aria-labelledby="preview-placement-label">
                <button
                  type="button"
                  class="preview-placement-btn"
                  data-placement="event_details"
                  [class.active]="previewPlacement === 'event_details'"
                  [attr.aria-pressed]="previewPlacement === 'event_details'"
                  (click)="setPreviewPlacement('event_details')"
                >
                  {{ 'PORTAL.EVENT_EDITOR.PREVIEW.MODE_EVENT_DETAILS' | translate }}
                </button>
                <button
                  type="button"
                  class="preview-placement-btn"
                  data-placement="whats_hot"
                  [class.active]="previewPlacement === 'whats_hot'"
                  [attr.aria-pressed]="previewPlacement === 'whats_hot'"
                  (click)="setPreviewPlacement('whats_hot')"
                >
                  {{ 'PORTAL.EVENT_EDITOR.PREVIEW.MODE_MAIN_FEED' | translate }}
                </button>
                <button
                  type="button"
                  class="preview-placement-btn"
                  data-placement="main_banner"
                  [class.active]="previewPlacement === 'main_banner'"
                  [attr.aria-pressed]="previewPlacement === 'main_banner'"
                  (click)="setPreviewPlacement('main_banner')"
                >
                  {{ 'PORTAL.EVENT_EDITOR.PREVIEW.MODE_MAIN_BANNER' | translate }}
                </button>
              </div>
            </div>

            <div
              #phonePreviewStage
              class="phone-preview-stage"
              [style.height.px]="phoneStageHeightPx"
            >
              <div
                class="phone-scale-box"
                [style.width.px]="phoneStageWidthPx"
                [style.height.px]="phoneStageHeightPx"
              >
                <div
                  #phoneFrameEl
                  class="phone-frame"
                  [style.transform]="phoneScale < 1 ? 'scale(' + phoneScale + ')' : null"
                >
                  <!-- Phone Status Bar Mockup (outside scrollable screen) -->
                  <div class="phone-status-bar">
                    <span>9:41</span>
                    <span class="status-icons">📶 🔋</span>
                  </div>

                  <!-- Fixed-Height Scrollable Mobile Screen (330 × 560 CSS px) -->
                  <div
                    #phoneScreenEl
                    class="phone-content phone-screen"
                    [attr.data-placement]="previewPlacement"
                  >
                    <!-- =========================================================
                         MODE 1: EVENT DETAILS (matches event-info.component)
                         ========================================================= -->
                    <div
                      *ngIf="previewPlacement === 'event_details'"
                      class="phone-view phone-view-event-details placement-event_details"
                    >
                      <!-- Full-width Hero Image (330 × 288 CSS px) -->
                      <div class="phone-card-image-wrap placement-image-event_details">
                        <app-fit-image
                          *ngIf="hasPreviewImage()"
                          [src]="getPreviewImageUrl()"
                          [alt]="'PORTAL.EVENT_EDITOR.PREVIEW.COVER_ALT' | translate"
                          imgClass="phone-cover-img"
                        ></app-fit-image>
                        <div *ngIf="!hasPreviewImage()" class="phone-image-empty-state">
                          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                            <circle cx="8.5" cy="8.5" r="1.5"></circle>
                            <polyline points="21 15 16 10 5 21"></polyline>
                          </svg>
                          <span class="empty-state-title">{{ 'PORTAL.EVENT_EDITOR.PREVIEW.NO_IMAGE_TITLE' | translate }}</span>
                          <span class="empty-state-hint">{{ 'PORTAL.EVENT_EDITOR.PREVIEW.NO_IMAGE_HINT' | translate }}</span>
                        </div>

                        <div class="phone-hero-gradient" aria-hidden="true"></div>

                        <!-- Actual Placement Hero Badge (only when event actually has active placement) -->
                        <div
                          *ngIf="hasActualBannerPlacement() || hasActualWhatsHotPlacement()"
                          class="phone-hero-badges"
                        >
                          <span
                            *ngIf="hasActualBannerPlacement() && hasActualWhatsHotPlacement()"
                            class="hero-badge hero-badge--both"
                          >⚡ Fully Featured</span>
                          <span
                            *ngIf="hasActualBannerPlacement() && !hasActualWhatsHotPlacement()"
                            class="hero-badge hero-badge--banner"
                          >📢 {{ 'PORTAL.EVENT_EDITOR.PREVIEW.MODE_MAIN_BANNER' | translate }}</span>
                          <span
                            *ngIf="!hasActualBannerPlacement() && hasActualWhatsHotPlacement()"
                            class="hero-badge hero-badge--hot"
                          >🔥 {{ 'PORTAL.EVENT_EDITOR.PREVIEW.MODE_WHATS_HOT' | translate }}</span>
                        </div>
                      </div>

                      <!-- Event Details Content Column -->
                      <div class="phone-details-body">
                        <!-- Title -->
                        <h4 class="phone-details-title phone-title">
                          {{ draft.name || ('PORTAL.EVENT_EDITOR.PREVIEW.UNTITLED' | translate) }}
                        </h4>

                        <!-- Meta Info List -->
                        <div class="phone-details-meta-list">
                          <!-- Single Event Date + Time -->
                          <div *ngIf="draft.mode !== 'recurring'" class="phone-details-meta-row phone-details-meta-row--top">
                            <svg class="phone-meta-icon" width="18" height="18" viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-width="32" stroke-linejoin="round" aria-hidden="true">
                              <rect x="48" y="80" width="416" height="384" rx="48"></rect>
                              <path d="M128 48v32M384 48v32M464 160H48" stroke-linecap="round"></path>
                            </svg>
                            <div class="phone-details-meta-stack">
                              <div class="phone-details-meta-primary">{{ formatEventDetailsDate() }}</div>
                              <div class="phone-details-meta-secondary">{{ formatEventDetailsTime() }}</div>
                            </div>
                          </div>

                          <!-- Recurring Schedule + Time -->
                          <div *ngIf="draft.mode === 'recurring'" class="phone-details-meta-row phone-details-meta-row--top">
                            <svg class="phone-meta-icon" width="18" height="18" viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-width="32" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                              <path d="M320 120l48 48-48 48"></path>
                              <path d="M352 168H144a80.24 80.24 0 00-80 80v16M192 392l-48-48 48-48"></path>
                              <path d="M160 344h208a80.24 80.24 0 0080-80v-16"></path>
                            </svg>
                            <div class="phone-details-meta-stack">
                              <div class="phone-details-meta-recurring">{{ formatPreviewSchedule() }}</div>
                              <div class="phone-details-meta-secondary">{{ formatEventDetailsTime() }}</div>
                            </div>
                          </div>

                          <!-- Location / Address -->
                          <div *ngIf="draft.address" class="phone-details-meta-row">
                            <svg class="phone-meta-icon" width="18" height="18" viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-width="32" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                              <path d="M256 48c-79.5 0-144 61.39-144 137 0 87 96 224.87 131.25 272.49a15.77 15.77 0 0025.5 0C304 409.89 400 272.07 400 185c0-75.61-64.5-137-144-137z"></path>
                              <circle cx="256" cy="192" r="48"></circle>
                            </svg>
                            <span class="phone-details-meta-text">{{ draft.address }}</span>
                          </div>

                          <!-- Price -->
                          <div class="phone-details-meta-row">
                            <svg class="phone-meta-icon" width="18" height="18" viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-width="32" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                              <path d="M435.25 48h-122.9a14.46 14.46 0 00-10.2 4.2L56.45 297.9a28.85 28.85 0 000 40.7l117 117a28.85 28.85 0 0040.7 0L459.75 210a14.46 14.46 0 004.2-10.2v-123a28.66 28.66 0 00-28.7-28.8z"></path>
                              <circle cx="384" cy="128" r="24" fill="currentColor" stroke="none"></circle>
                            </svg>
                            <span class="phone-details-meta-text">{{ formatEventDetailsPrice() }}</span>
                          </div>

                          <!-- Business / Provider Link -->
                          <div *ngIf="providerName" class="phone-details-meta-row">
                            <svg class="phone-meta-icon" width="18" height="18" viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-width="32" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                              <path d="M448 448V240M64 240v208M382.47 48H129.53a32 32 0 00-27.43 15.54L48 152h416l-54.1-88.46A32 32 0 00382.47 48z"></path>
                              <path d="M464 152c0 35.35-28.65 64-64 64s-64-28.65-64-64c0 35.35-28.65 64-64 64s-64-28.65-64-64c0 35.35-28.65 64-64 64s-64-28.65-64-64M48 448h416"></path>
                            </svg>
                            <span class="phone-details-meta-provider">{{ providerName }}</span>
                          </div>
                        </div>

                        <!-- Consumer Action Buttons (presentation only) -->
                        <div class="phone-details-actions" role="group" aria-label="Consumer actions preview">
                          <button type="button" class="action-icon-btn" tabindex="-1">
                            <div class="action-icon-circle">
                              <svg width="22" height="22" viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-width="32" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="M352.92 80C288 80 256 144 256 144s-32-64-96.92-64c-52.76 0-94.54 44.14-95.08 96.81-1.1 109.33 86.73 187.08 183 252.42a16 16 0 0018 0c96.26-65.34 184.09-143.09 183-252.42-.54-52.67-42.32-96.81-95.08-96.81z"></path>
                              </svg>
                            </div>
                            <span class="action-icon-label">{{ 'EVENTS.FAVORITE_BTN' | translate }}</span>
                          </button>

                          <button type="button" class="action-icon-btn" tabindex="-1">
                            <div class="action-icon-circle">
                              <svg width="22" height="22" viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-width="32" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <circle cx="128" cy="256" r="48"></circle>
                                <circle cx="384" cy="112" r="48"></circle>
                                <circle cx="384" cy="400" r="48"></circle>
                                <path d="M169.83 279.53l172.34 96.94M342.17 135.53l-172.34 96.94"></path>
                              </svg>
                            </div>
                            <span class="action-icon-label">{{ 'EVENTS.SHARE_BTN' | translate }}</span>
                          </button>

                          <button type="button" class="action-icon-btn" tabindex="-1">
                            <div class="action-icon-circle">
                              <svg width="22" height="22" viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-width="32" stroke-linejoin="round" aria-hidden="true">
                                <rect x="48" y="80" width="416" height="384" rx="48"></rect>
                                <path d="M128 48v32M384 48v32M464 160H48" stroke-linecap="round"></path>
                              </svg>
                            </div>
                            <span class="action-icon-label">{{ 'EVENTS.ADD_TO_CALENDAR' | translate }}</span>
                          </button>
                        </div>

                        <!-- Description Glass Card -->
                        <div *ngIf="draft.description" class="phone-glass-card">
                          <p class="phone-glass-heading">{{ 'COMMON.DESCRIPTION' | translate }}</p>
                          <p class="phone-desc">{{ draft.description }}</p>
                        </div>

                        <!-- VAMO Secret Card (matches mobile app event-info .secret-card) -->
                        <div *ngIf="draft.hasPromotion && draft.promoText" class="phone-glass-card phone-promo-glass-card phone-secret-card">
                          <img class="phone-secret-chest" src="assets/vamo-secret-chest.webp" alt="" aria-hidden="true" />
                          <div class="phone-secret-body">
                            <h4 class="phone-secret-title">VAMO <span>SECRET</span></h4>
                            <p class="phone-promo-body">{{ draft.promoText }}</p>
                            <p class="phone-secret-mention">{{ 'EVENTS.PROMOTION.MENTION' | translate }}</p>
                          </div>
                        </div>
                      </div>
                    </div>

                    <!-- =========================================================
                         MODE 2: WHAT'S HOT (matches home.page + app-event-card)
                         ========================================================= -->
                    <div
                      *ngIf="previewPlacement === 'whats_hot'"
                      class="phone-view phone-view-whats-hot placement-whats_hot"
                    >
                      <!-- Home Screen Filter Bar Context -->
                      <div class="phone-home-filter-bar" aria-hidden="true">
                        <span class="home-filter-pill home-area-pill">
                          <svg width="11" height="11" viewBox="0 0 512 512" fill="none" stroke="#fe397f" stroke-width="36" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M256 48c-79.5 0-144 61.39-144 137 0 87 96 224.87 131.25 272.49a15.77 15.77 0 0025.5 0C304 409.89 400 272.07 400 185c0-75.61-64.5-137-144-137z"></path>
                            <circle cx="256" cy="192" r="48"></circle>
                          </svg>
                          <span class="home-area-pill-text">{{ getSelectedAreaName() }}</span>
                        </span>
                        <span class="home-filter-pill">{{ 'SEARCH.FILTER_DATE' | translate }}</span>
                        <span class="home-filter-pill">{{ 'SEARCH.FILTER_CATEGORY' | translate }}</span>
                      </div>

                      <!-- What's Hot Horizontal Section -->
                      <div class="phone-whats-hot-section">
                        <h3 class="phone-home-section-title">{{ 'PORTAL.EVENT_EDITOR.PREVIEW.MODE_MAIN_FEED' | translate }}</h3>
                        <div class="phone-whats-hot-row">
                          <!-- Compact 220px Event Card -->
                          <div class="phone-whats-hot-card">
                            <div class="phone-card-image-wrap placement-image-whats_hot">
                              <app-fit-image
                                *ngIf="hasPreviewImage()"
                                [src]="getPreviewImageUrl()"
                                [alt]="'PORTAL.EVENT_EDITOR.PREVIEW.COVER_ALT' | translate"
                                imgClass="phone-cover-img"
                              ></app-fit-image>
                              <div *ngIf="!hasPreviewImage()" class="phone-image-empty-state phone-image-empty-state--compact">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                                  <circle cx="8.5" cy="8.5" r="1.5"></circle>
                                  <polyline points="21 15 16 10 5 21"></polyline>
                                </svg>
                                <span class="empty-state-title">{{ 'PORTAL.EVENT_EDITOR.PREVIEW.NO_IMAGE_TITLE' | translate }}</span>
                                <span class="empty-state-hint">{{ 'PORTAL.EVENT_EDITOR.PREVIEW.NO_IMAGE_HINT' | translate }}</span>
                              </div>

                              <!-- Pink Circular VAMO Secret Key Badge (bottom-left, matching mobile app) -->
                              <div *ngIf="draft.hasPromotion" class="whats-hot-promo-badge" role="img" aria-label="VAMO Secret" title="VAMO Secret">
                                <svg width="20" height="20" viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                  <path d="M230 282A118 118 0 1 1 278 216L456 372Q468 383 458 395L416 440Q407 448 398 440L362 400L336 424Q327 432 318 424L289 398Q278 387 288 376L312 349Z" stroke-width="34"></path>
                                  <circle cx="152" cy="171" r="35" stroke-width="26"></circle>
                                </svg>
                              </div>
                            </div>

                            <div class="whats-hot-card-body">
                              <p class="whats-hot-card-title phone-title">
                                {{ draft.name || ('PORTAL.EVENT_EDITOR.PREVIEW.UNTITLED' | translate) }}
                              </p>
                              <p class="whats-hot-card-meta">
                                <span class="whats-hot-meta-text">{{ formatHomeCardMeta() }}</span>
                                <svg *ngIf="draft.mode === 'recurring'" class="whats-hot-repeat-icon" width="12" height="12" viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-width="36" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                  <path d="M320 120l48 48-48 48"></path>
                                  <path d="M352 168H144a80.24 80.24 0 00-80 80v16M192 392l-48-48 48-48"></path>
                                  <path d="M160 344h208a80.24 80.24 0 0080-80v-16"></path>
                                </svg>
                              </p>
                              <p *ngIf="providerName || draft.address" class="whats-hot-card-location">
                                {{ providerName || draft.address }}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <!-- =========================================================
                         MODE 3: MAIN BANNER (matches home.page top banner slide)
                         ========================================================= -->
                    <div
                      *ngIf="previewPlacement === 'main_banner'"
                      class="phone-view phone-view-main-banner placement-main_banner"
                    >
                      <!-- Home Screen Filter Bar Context -->
                      <div class="phone-home-filter-bar" aria-hidden="true">
                        <span class="home-filter-pill home-area-pill">
                          <svg width="11" height="11" viewBox="0 0 512 512" fill="none" stroke="#fe397f" stroke-width="36" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M256 48c-79.5 0-144 61.39-144 137 0 87 96 224.87 131.25 272.49a15.77 15.77 0 0025.5 0C304 409.89 400 272.07 400 185c0-75.61-64.5-137-144-137z"></path>
                            <circle cx="256" cy="192" r="48"></circle>
                          </svg>
                          <span class="home-area-pill-text">{{ getSelectedAreaName() }}</span>
                        </span>
                        <span class="home-filter-pill">{{ 'SEARCH.FILTER_DATE' | translate }}</span>
                        <span class="home-filter-pill">{{ 'SEARCH.FILTER_CATEGORY' | translate }}</span>
                      </div>

                      <!-- Full-Width Main Banner Hero (330 × 288 CSS px) -->
                      <div class="phone-card-image-wrap placement-image-main_banner">
                        <app-fit-image
                          *ngIf="hasPreviewImage()"
                          [src]="getPreviewImageUrl()"
                          [alt]="'PORTAL.EVENT_EDITOR.PREVIEW.COVER_ALT' | translate"
                          imgClass="phone-cover-img"
                        ></app-fit-image>
                        <div *ngIf="!hasPreviewImage()" class="phone-image-empty-state">
                          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                            <circle cx="8.5" cy="8.5" r="1.5"></circle>
                            <polyline points="21 15 16 10 5 21"></polyline>
                          </svg>
                          <span class="empty-state-title">{{ 'PORTAL.EVENT_EDITOR.PREVIEW.NO_IMAGE_TITLE' | translate }}</span>
                          <span class="empty-state-hint">{{ 'PORTAL.EVENT_EDITOR.PREVIEW.NO_IMAGE_HINT' | translate }}</span>
                        </div>

                        <div class="phone-banner-gradient" aria-hidden="true"></div>

                        <!-- Bottom Overlay Text Block -->
                        <div class="phone-banner-overlay">
                          <div class="phone-banner-title-row">
                            <p class="phone-banner-title phone-title">
                              {{ draft.name || ('PORTAL.EVENT_EDITOR.PREVIEW.UNTITLED' | translate) }}
                            </p>
                            <svg *ngIf="draft.mode === 'recurring'" class="phone-banner-inline-icon phone-banner-repeat-icon" width="15" height="15" viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-width="36" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                              <path d="M320 120l48 48-48 48"></path>
                              <path d="M352 168H144a80.24 80.24 0 00-80 80v16M192 392l-48-48 48-48"></path>
                              <path d="M160 344h208a80.24 80.24 0 0080-80v-16"></path>
                            </svg>
                            <span *ngIf="draft.hasPromotion" class="phone-banner-inline-icon phone-banner-promo-icon" role="img" aria-label="VAMO Secret" title="VAMO Secret">
                              <svg width="13" height="13" viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="M230 282A118 118 0 1 1 278 216L456 372Q468 383 458 395L416 440Q407 448 398 440L362 400L336 424Q327 432 318 424L289 398Q278 387 288 376L312 349Z" stroke-width="34"></path>
                                <circle cx="152" cy="171" r="35" stroke-width="26"></circle>
                              </svg>
                            </span>
                          </div>
                          <p class="phone-banner-meta">{{ formatHomeCardMeta() }}</p>
                          <p *ngIf="providerName" class="phone-banner-provider">{{ providerName }}</p>
                        </div>
                      </div>

                      <!-- Subtle Home Screen Context Below Banner -->
                      <div class="phone-home-section-peek" aria-hidden="true">
                        <h3 class="phone-home-section-title">{{ 'PORTAL.EVENT_EDITOR.PREVIEW.MODE_MAIN_FEED' | translate }}</h3>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <p class="preview-footnote">
              {{ 'PORTAL.EVENT_EDITOR.PREVIEW.FOOTNOTE' | translate }}
            </p>
          </div>
        </aside>
      </div>

      <!-- Loading State for Initial Load -->
      <div *ngIf="loadingInitial" class="state-loading-card card">
        <div class="loading-spinner"></div>
        <p>{{ 'PORTAL.EVENT_EDITOR.LOADING_DETAILS' | translate }}</p>
      </div>

      <!-- Reusable Post Image Editor Modal -->
      <app-image-editor
        *ngIf="activeImageEditor"
        [file]="activeImageEditor.file"
        [initialMode]="activeImageEditor.initialMode"
        [queueIndex]="activeImageEditor.queueIndex"
        [queueTotal]="activeImageEditor.queueTotal"
        (applied)="onImageEditorApplied($event)"
        (cancelled)="onImageEditorCancelled()"
      ></app-image-editor>

      <!-- Compact Floating Review Navigation Control (explicit tap-only navigation through unresolved fields) -->
      <div
        *ngIf="showQuickPostFloatingNav"
        id="qp-floating-nav"
        class="qp-floating-nav"
        role="region"
        [attr.aria-label]="qpFloatingNavCountLabel()"
      >
        <span class="qp-floating-nav-dot" aria-hidden="true"></span>
        <span class="qp-floating-nav-count">{{ qpFloatingNavCountLabel() }}</span>
        <button
          type="button"
          id="qp-floating-next-btn"
          class="qp-floating-nav-btn"
          (click)="scrollToNextQuickPostAttention()"
        >
          <span>{{ qpText('nextBtn') }}</span>
          <span aria-hidden="true">→</span>
        </button>
      </div>

      <!-- Discard Changes Modal Dialog -->
      <div *ngIf="showCancelConfirmModal" class="modal-backdrop" role="dialog" aria-modal="true">
        <div class="modal-dialog">
          <div class="modal-content card">
            <div class="modal-header">
              <div class="warning-icon-bubble">⚠️</div>
              <h2 class="modal-title">{{ 'PORTAL.EVENT_EDITOR.DISCARD_DIALOG_TITLE' | translate }}</h2>
            </div>
            <div class="modal-body">
              <p class="modal-desc">
                {{ 'PORTAL.EVENT_EDITOR.DISCARD_DIALOG_DESC' | translate }}
              </p>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" (click)="showCancelConfirmModal = false">
                {{ 'PORTAL.EVENT_EDITOR.KEEP_EDITING_BTN' | translate }}
              </button>
              <button type="button" class="btn btn-danger" (click)="confirmDiscardAndExit()">
                {{ 'PORTAL.EVENT_EDITOR.DISCARD_BTN' | translate }}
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

    .editor-page {
      display: flex;
      flex-direction: column;
      gap: 24px;
      padding-bottom: 64px;
    }

    /* Top Navigation Header */
    .editor-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }

    .header-left {
      display: flex;
      align-items: center;
      gap: 16px;
    }

    .back-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-weight: 500;
    }

    .title-meta {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }

    .page-title-row {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .field-label-row {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .field-label-row .form-label {
      margin-bottom: 0;
    }

    .page-title {
      font-size: 1.5rem;
      font-weight: 700;
      color: var(--vamo-text);
      letter-spacing: -0.02em;
      margin: 0;
    }

    .status-indicator-badge {
      font-size: 0.75rem;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: var(--vamo-radius-full);
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .promote-post-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--vamo-primary);
      border-color: var(--vamo-primary);
      background: transparent;
    }

    .promote-post-btn:hover:not(:disabled) {
      background: var(--vamo-primary-light, rgba(99, 102, 241, 0.08));
      border-color: var(--vamo-primary);
      color: var(--vamo-primary);
    }

    /* 2-Column Grid Layout */
    .editor-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 400px;
      gap: 32px;
      align-items: start;
    }

    .editor-form-col {
      display: flex;
      flex-direction: column;
      gap: 24px;
    }

    /* Form Section Card */
    .form-section {
      padding: 28px;
    }

    .section-header {
      display: flex;
      align-items: flex-start;
      gap: 16px;
      margin-bottom: 24px;
      padding-bottom: 16px;
      border-bottom: 1px solid var(--vamo-border);
    }

    .section-step-num {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: var(--vamo-primary);
      color: #ffffff;
      font-weight: 700;
      font-size: 0.9rem;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .section-title {
      font-size: 1.25rem;
      font-weight: 700;
      color: var(--vamo-text);
      margin: 0 0 4px;
    }

    .section-desc {
      font-size: 0.88rem;
      color: var(--vamo-text-muted);
      margin: 0;
      line-height: 1.45;
    }

    .form-body {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .form-label {
      font-size: 0.88rem;
      font-weight: 600;
      color: var(--vamo-text);
    }

    .form-label.required::after {
      content: ' *';
      color: var(--vamo-danger);
    }

    .required-star {
      color: var(--vamo-danger);
      font-weight: 700;
      margin-left: 2px;
    }

    .field-inline-error {
      font-size: 0.8rem;
      color: var(--vamo-danger);
      margin-top: 4px;
      line-height: 1.3;
    }

    .form-control, .form-select, .form-textarea {
      font-size: 0.92rem;
    }

    .form-textarea {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .field-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.78rem;
      color: var(--vamo-text-muted);
    }

    .char-count {
      font-variant-numeric: tabular-nums;
    }

    .form-row {
      display: flex;
      align-items: flex-start;
      gap: 16px;
    }

    .flex-1 {
      flex: 1;
    }

    /* Category Buttons Grid */
    .category-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
    }

    .category-card-wrap {
      position: relative;
      display: flex;
      flex-direction: column;
    }

    .category-card-btn {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 12px 8px;
      border: 1px solid var(--vamo-border);
      border-radius: var(--vamo-radius-md);
      background: var(--vamo-surface);
      cursor: pointer;
      transition: all 0.15s ease;
      text-align: center;
    }

    .category-card-btn:hover:not(:disabled) {
      border-color: var(--vamo-primary);
      background: var(--vamo-surface-subtle);
    }

    .category-card-btn:focus-visible {
      outline: none;
      border-color: var(--vamo-primary);
      box-shadow: 0 0 0 3px rgba(128, 112, 192, 0.28);
    }

    .category-card-btn.selected {
      border-color: var(--vamo-primary);
      background: var(--vamo-primary-light);
      box-shadow: 0 0 0 2px rgba(128, 112, 192, 0.2);
    }

    .category-tooltip {
      position: absolute;
      bottom: calc(100% + 8px);
      left: 50%;
      transform: translateX(-50%);
      width: max-content;
      max-width: min(260px, 85vw);
      padding: 8px 11px;
      border-radius: var(--vamo-radius-sm, 8px);
      background: #0f172a;
      color: #f8fafc;
      box-shadow: 0 8px 20px rgba(15, 23, 42, 0.24);
      font-size: 0.75rem;
      line-height: 1.38;
      text-align: left;
      z-index: 30;
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition: opacity 0.15s ease, visibility 0.15s ease;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .category-tooltip.visible {
      opacity: 1;
      visibility: visible;
    }

    .category-card-wrap:nth-child(3n + 1) .category-tooltip {
      left: 0;
      transform: none;
    }

    .category-card-wrap:nth-child(3n) .category-tooltip {
      left: auto;
      right: 0;
      transform: none;
    }

    .category-tooltip-title {
      font-weight: 700;
      color: #ffffff;
      font-size: 0.76rem;
    }

    .category-tooltip-examples {
      color: #cbd5e1;
      font-weight: 400;
    }

    .cat-icon-img {
      width: 34px;
      height: 34px;
      object-fit: contain;
      display: block;
      flex-shrink: 0;
      background: transparent;
    }

    .cat-emoji {
      font-size: 20px;
    }

    .cat-label {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--vamo-text);
      line-height: 1.2;
    }

    /* Photo Upload Size & Safe-Area Guidance */
    .photo-upload-guidance {
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 10px 12px;
      border-radius: var(--vamo-radius-md);
      background: var(--vamo-surface-subtle);
      border: 1px solid var(--vamo-border);
    }

    .photo-guidance-size {
      margin: 0;
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--vamo-text);
      line-height: 1.35;
    }

    .photo-guidance-safe-area {
      margin: 0;
      font-size: 0.78rem;
      color: var(--vamo-text-muted);
      line-height: 1.4;
    }

    /* Gallery Grid */
    .gallery-preview-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
      gap: 14px;
    }

    .photo-preview-card {
      position: relative;
      aspect-ratio: 1 / 1;
      border-radius: var(--vamo-radius-md);
      overflow: hidden;
      border: 1px solid var(--vamo-border);
      background: #0f172a;
      cursor: pointer;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }

    .photo-reorder-hint {
      margin: 0;
      font-size: 0.8rem;
      font-weight: 500;
      color: var(--vamo-helper-blue, #0369a1);
      line-height: 1.4;
    }

    .photo-preview-card[draggable="true"] {
      cursor: grab;
    }

    .photo-preview-card[draggable="true"]:active {
      cursor: grabbing;
    }

    .photo-preview-card.selected-for-preview {
      border-color: var(--vamo-primary);
      box-shadow: 0 0 0 2px rgba(128, 112, 192, 0.28);
    }

    .photo-preview-card.is-dragging {
      opacity: 0.48;
      transform: scale(0.97);
    }

    .photo-preview-card.is-drag-target {
      border-color: var(--vamo-info, #0AB2DC);
      box-shadow: 0 0 0 3px rgba(10, 178, 220, 0.35);
    }

    .photo-preview-card:focus-visible {
      outline: 2px solid var(--vamo-info, #0AB2DC);
      outline-offset: 2px;
    }

    .photo-reorder-controls {
      position: absolute;
      top: 6px;
      left: 6px;
      display: inline-flex;
      gap: 3px;
      z-index: 3;
    }

    .reorder-photo-btn {
      width: 22px;
      height: 22px;
      padding: 0;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.25);
      background: rgba(15, 23, 42, 0.78);
      color: #ffffff;
      font-size: 14px;
      font-weight: 700;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background 0.15s ease, opacity 0.15s ease;
    }

    .reorder-photo-btn:hover:not(:disabled) {
      background: rgba(3, 105, 161, 0.92);
    }

    .reorder-photo-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .preview-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .cover-badge {
      position: absolute;
      bottom: 6px;
      left: 6px;
      font-size: 0.65rem;
      font-weight: 700;
      background: rgba(15, 23, 42, 0.85);
      color: #ffffff;
      padding: 2px 6px;
      border-radius: var(--vamo-radius-sm);
      z-index: 2;
    }

    .edit-photo-btn {
      position: absolute;
      bottom: 6px;
      right: 6px;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: rgba(15, 23, 42, 0.82);
      color: #ffffff;
      border: 1px solid rgba(255, 255, 255, 0.25);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      z-index: 3;
      transition: background 0.15s ease, transform 0.15s ease;
    }

    .edit-photo-btn:hover:not(:disabled) {
      background: var(--vamo-secondary, #F93CAD);
      border-color: var(--vamo-secondary, #F93CAD);
      transform: scale(1.06);
    }

    .edit-photo-btn:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }

    .remove-photo-btn {
      position: absolute;
      top: 6px;
      right: 6px;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: rgba(15, 23, 42, 0.75);
      color: #ffffff;
      border: none;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      font-size: 11px;
      z-index: 2;
    }

    .upload-dropzone-btn {
      aspect-ratio: 1 / 1;
      min-height: 130px;
      padding: 8px;
      border: 2px dashed var(--vamo-border-hover);
      border-radius: var(--vamo-radius-md);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.15s ease;
      background: var(--vamo-surface-subtle);
    }

    .upload-dropzone-btn:hover,
    .upload-dropzone-btn:focus-visible,
    .upload-dropzone-btn.drag-over {
      border-color: var(--vamo-primary);
      background: var(--vamo-primary-light);
    }

    .upload-dropzone-btn.drag-over {
      border-style: solid;
      box-shadow: 0 0 0 3px rgba(128, 112, 192, 0.22);
      transform: translateY(-1px);
    }

    .upload-dropzone-btn.disabled {
      opacity: 0.6;
      cursor: not-allowed;
      pointer-events: none;
    }

    .hidden-file-input {
      display: none;
    }

    .dropzone-content {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      color: var(--vamo-text-muted);
      text-align: center;
    }

    .dropzone-label {
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--vamo-primary);
    }

    .dropzone-subhint {
      font-size: 0.68rem;
      line-height: 1.25;
      color: var(--vamo-text-muted);
    }

    .dropzone-hint {
      font-size: 0.7rem;
    }

    /* Schedule Selector */
    .schedule-type-toggle {
      display: flex;
      background: var(--vamo-surface-subtle);
      border-radius: var(--vamo-radius-md);
      padding: 4px;
      gap: 4px;
    }

    .type-tab-btn {
      flex: 1;
      border: none;
      background: transparent;
      padding: 9px 12px;
      border-radius: calc(var(--vamo-radius-md) - 2px);
      font-size: 0.88rem;
      font-weight: 600;
      color: var(--vamo-text-muted);
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .type-tab-btn.active {
      background: var(--vamo-surface);
      color: var(--vamo-primary);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
    }

    .type-tab-with-info {
      flex: 1;
      display: flex;
      align-items: center;
      border-radius: calc(var(--vamo-radius-md) - 2px);
      padding-right: 8px;
      transition: background 0.15s ease, box-shadow 0.15s ease;
    }

    .type-tab-with-info.active {
      background: var(--vamo-surface);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
    }

    .type-tab-with-info .type-tab-btn {
      padding-right: 6px;
    }

    .type-tab-with-info.active .type-tab-btn {
      background: transparent;
      box-shadow: none;
    }

    .weekday-pill-grid {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }

    .weekday-pill-btn {
      padding: 8px 14px;
      border-radius: var(--vamo-radius-full);
      border: 1px solid var(--vamo-border);
      background: var(--vamo-surface);
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--vamo-text-muted);
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .weekday-pill-btn.selected {
      background: var(--vamo-primary);
      border-color: var(--vamo-primary);
      color: #ffffff;
    }

    /* Toggle Switches */
    .toggle-row {
      display: flex;
      align-items: center;
    }

    .toggle-control {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      cursor: pointer;
      user-select: none;
    }

    .toggle-control input {
      position: absolute;
      opacity: 0;
      width: 0;
      height: 0;
    }

    .toggle-switch {
      position: relative;
      display: inline-block;
      width: 40px;
      height: 22px;
      background-color: #cbd5e1;
      border-radius: 22px;
      transition: background-color 0.2s ease;
      flex-shrink: 0;
    }

    .toggle-switch::after {
      content: '';
      position: absolute;
      top: 3px;
      left: 3px;
      width: 16px;
      height: 16px;
      background-color: #ffffff;
      border-radius: 50%;
      transition: transform 0.2s ease;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
    }

    .toggle-control input:checked + .toggle-switch {
      background-color: var(--vamo-primary);
    }

    .toggle-control input:checked + .toggle-switch::after {
      transform: translateX(18px);
    }

    .toggle-text {
      font-size: 0.88rem;
      color: var(--vamo-text);
    }

    .time-inputs-row {
      display: flex;
      gap: 16px;
      margin-bottom: 12px;
    }

    /* Location Picker & Map Styles */
    .location-picker-box {
      background: var(--vamo-surface-subtle);
      border: 1px solid var(--vamo-border);
      border-radius: var(--vamo-radius-lg);
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .lp-header-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .lp-subhint {
      margin: 2px 0 0;
      font-size: 0.8rem;
      color: var(--vamo-text-muted);
    }

    .lp-quick-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .lp-error-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 12px;
      background: #fef2f2;
      border: 1px solid #fecaca;
      border-radius: var(--vamo-radius-md);
      font-size: 0.82rem;
      color: #dc2626;
    }

    .btn-text-close {
      background: none;
      border: none;
      color: inherit;
      cursor: pointer;
      font-size: 0.9rem;
      padding: 0 4px;
    }

    .lp-map-wrapper {
      position: relative;
      width: 100%;
      height: 280px;
      border-radius: var(--vamo-radius-md);
      overflow: hidden;
      border: 1px solid var(--vamo-border);
      background: #e2e8f0;
    }

    .lp-map {
      width: 100%;
      height: 100%;
      z-index: 1;
    }

    .lp-map-overlay {
      position: absolute;
      top: 12px;
      left: 12px;
      right: 12px;
      background: rgba(15, 23, 42, 0.75);
      backdrop-filter: blur(4px);
      color: #ffffff;
      padding: 10px 14px;
      border-radius: var(--vamo-radius-md);
      z-index: 500;
      cursor: pointer;
    }

    .lp-overlay-content {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 0.82rem;
    }

    .lp-overlay-content strong {
      display: block;
      color: #ffffff;
    }

    .lp-overlay-content p {
      margin: 2px 0 0;
      opacity: 0.85;
      font-size: 0.78rem;
    }

    .lp-overlay-icon {
      font-size: 1.2rem;
    }

    .lp-status-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 14px;
      background: var(--vamo-surface);
      border: 1px solid var(--vamo-border);
      border-radius: var(--vamo-radius-md);
      flex-wrap: wrap;
    }

    .lp-status-left {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.82rem;
    }

    .status-indicator-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #94a3b8;
    }

    .status-indicator-dot.active {
      background: #10b981;
      box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.2);
    }

    .lp-coords-summary {
      color: var(--vamo-text);
    }

    .lp-coords-empty {
      color: var(--vamo-text-muted);
    }

    .lp-address-preview {
      color: var(--vamo-text-muted);
      margin-left: 4px;
    }

    .lp-status-right {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .coords-toggle-btn {
      font-size: 0.8rem;
    }

    .manual-coords-panel {
      padding: 14px;
      background: var(--vamo-surface);
      border: 1px solid var(--vamo-border);
      border-radius: var(--vamo-radius-md);
    }

    /* Custom VAMO Pin Icon on Leaflet Map */
    :host ::ng-deep .custom-vamo-pin-wrap {
      background: transparent !important;
      border: none !important;
    }

    :host ::ng-deep .vamo-pin-bubble {
      display: flex;
      align-items: center;
      justify-content: center;
      filter: drop-shadow(0 4px 6px rgba(0, 0, 0, 0.35));
      cursor: grab;
      transition: transform 0.15s ease;
    }

    :host ::ng-deep .vamo-pin-bubble:hover {
      transform: scale(1.12);
    }

    /* Pricing Section */
    .pricing-model-selector {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }

    .pricing-tab-btn {
      flex: 1;
      min-width: 140px;
      padding: 10px 14px;
      border: 1px solid var(--vamo-border);
      border-radius: var(--vamo-radius-md);
      background: var(--vamo-surface);
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--vamo-text-muted);
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .pricing-tab-btn.active {
      border-color: var(--vamo-primary);
      background: var(--vamo-primary-light);
      color: var(--vamo-primary);
    }

    .price-unit-selector {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
    }

    .price-unit-btn {
      padding: 9px 10px;
      border: 1px solid var(--vamo-border);
      border-radius: var(--vamo-radius-md);
      background: var(--vamo-surface);
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--vamo-text-muted);
      cursor: pointer;
      transition: all 0.15s ease;
      text-align: center;
    }

    .price-unit-btn:hover:not(:disabled) {
      border-color: var(--vamo-primary);
      background: var(--vamo-surface-subtle);
      color: var(--vamo-text);
    }

    .price-unit-btn.active {
      border-color: var(--vamo-primary);
      background: var(--vamo-primary-light);
      color: var(--vamo-primary);
      box-shadow: 0 0 0 2px rgba(128, 112, 192, 0.15);
    }

    @media (max-width: 640px) {
      .price-unit-selector {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    .promotion-box {
      background: #fdf2f8;
      border: 1px solid rgba(254, 57, 127, 0.35);
      border-radius: var(--vamo-radius-md);
      padding: 16px;
    }

    .secret-key-icon {
      color: #fe397f;
      flex-shrink: 0;
    }

    .secret-description {
      margin: 6px 0 0;
      font-size: 0.84rem;
      line-height: 1.45;
      color: var(--vamo-text-muted);
    }

    .secret-tip-hint {
      display: inline-flex;
      align-items: flex-start;
      gap: 6px;
      margin-top: 6px;
    }

    .secret-tip-hint svg {
      color: #fe397f;
      flex-shrink: 0;
      margin-top: 2px;
    }

    /* Synchronized Bottom Actions (Always visible at end of form) */
    .bottom-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 16px 20px;
      margin-top: 24px;
      background: var(--vamo-surface);
      border: 1px solid var(--vamo-border);
      border-radius: var(--vamo-radius-lg);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
    }

    .bottom-actions-status {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .bottom-actions-buttons {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .unsaved-indicator {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.82rem;
      color: #b45309;
      font-weight: 500;
    }

    .unsaved-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #f59e0b;
      display: inline-block;
    }

    .saved-indicator {
      font-size: 0.82rem;
      color: #059669;
      font-weight: 500;
    }

    /* Right Preview Column (Sticky Mockup) */
    .editor-preview-col {
      position: sticky;
      top: 16px;
      min-width: 0;
      max-width: 100%;
    }

    .preview-card-sticky {
      background: var(--vamo-surface);
      border: 1px solid var(--vamo-border);
      border-radius: var(--vamo-radius-xl);
      padding: 14px 16px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
      min-width: 0;
      max-width: 100%;
      box-sizing: border-box;
    }

    .preview-header-bar {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
    }

    .preview-header-titles {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .preview-title {
      font-size: 0.82rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--vamo-text-muted);
    }

    .preview-approx-note {
      font-size: 0.7rem;
      color: var(--vamo-text-muted);
      line-height: 1.25;
    }

    .live-pill {
      font-size: 0.68rem;
      font-weight: 700;
      background: #dcfce7;
      color: #166534;
      padding: 2px 8px;
      border-radius: var(--vamo-radius-full);
      text-transform: uppercase;
      flex-shrink: 0;
    }

    /* Image Placement Mode Selector */
    .preview-placement-bar {
      display: flex;
      flex-direction: column;
      gap: 5px;
      margin-bottom: 10px;
    }

    .preview-placement-label {
      font-size: 0.74rem;
      font-weight: 600;
      color: var(--vamo-text-muted);
    }

    .preview-placement-tabs {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 4px;
      padding: 3px;
      background: var(--vamo-surface-subtle);
      border: 1px solid var(--vamo-border);
      border-radius: var(--vamo-radius-md);
    }

    .preview-placement-btn {
      border: none;
      background: transparent;
      padding: 5px 6px;
      border-radius: calc(var(--vamo-radius-md) - 3px);
      font-size: 0.73rem;
      font-weight: 600;
      color: var(--vamo-text-muted);
      cursor: pointer;
      transition: all 0.15s ease;
      line-height: 1.2;
      text-align: center;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .preview-placement-btn:hover {
      color: var(--vamo-text);
    }

    .preview-placement-btn.active {
      background: var(--vamo-surface);
      color: var(--vamo-primary);
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    }

    .phone-preview-stage { width: 100%; min-width: 0; contain: inline-size; display: flex; justify-content: center; align-items: flex-start; overflow: hidden; }
    .phone-scale-box { position: relative; width: 358px; height: 624px; margin: 0 auto; flex-shrink: 0; }
    .phone-frame { width: 358px; min-width: 358px; max-width: 358px; height: 624px; min-height: 624px; max-height: 624px; box-sizing: border-box; margin: 0; background: #0f172a; border-radius: 28px; padding: 12px 10px 18px; box-shadow: 0 16px 32px -8px rgba(15, 23, 42, 0.35); border: 4px solid #1e293b; transform-origin: top left; flex-shrink: 0; display: flex; flex-direction: column; }
    .phone-status-bar { display: flex; justify-content: space-between; align-items: center; height: 26px; min-height: 26px; max-height: 26px; box-sizing: border-box; font-size: 0.72rem; font-weight: 600; color: rgba(255, 255, 255, 0.6); padding: 4px 12px 8px; line-height: 14px; flex-shrink: 0; }
    .phone-content { width: 330px; min-width: 330px; max-width: 330px; height: 560px; min-height: 560px; max-height: 560px; box-sizing: border-box; background: linear-gradient(160deg, #0d0d1e 0%, #1a0812 60%, #0d0d1e 100%); color: #fff; border-radius: 20px; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; scrollbar-width: none; -ms-overflow-style: none; flex-shrink: 0; }
    .phone-content::-webkit-scrollbar, .phone-whats-hot-row::-webkit-scrollbar { display: none; }
    .phone-view { display: flex; flex-direction: column; min-height: 100%; width: 100%; box-sizing: border-box; background: linear-gradient(160deg, #0d0d1e 0%, #1a0812 60%, #0d0d1e 100%); }
    .phone-view-event-details { padding-bottom: 24px; }
    .phone-card-image-wrap { position: relative; box-sizing: border-box; background: #16162a; overflow: hidden; flex-shrink: 0; }
    .phone-card-image-wrap.placement-image-event_details, .phone-card-image-wrap.placement-image-main_banner { width: 100%; aspect-ratio: 1 / 1; height: 330px; min-height: 330px; max-height: 330px; margin: 0; border-radius: 0; }
    .phone-card-image-wrap.placement-image-whats_hot { width: 240px; min-width: 240px; max-width: 240px; aspect-ratio: 1 / 1; height: 240px; min-height: 240px; max-height: 240px; margin: 0; border-radius: 0; }
    .phone-cover-img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: center; }
    .phone-image-empty-state { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 16px; box-sizing: border-box; text-align: center; color: rgba(255, 255, 255, 0.55); background: linear-gradient(145deg, #12122a 0%, #241023 100%); }
    .phone-image-empty-state .empty-state-title { font-size: 0.76rem; font-weight: 600; color: #fff; }
    .phone-image-empty-state .empty-state-hint { font-size: 0.68rem; color: rgba(255, 255, 255, 0.6); line-height: 1.3; }
    .phone-image-empty-state--compact { padding: 8px 10px; gap: 2px; }
    .phone-image-empty-state--compact .empty-state-title { font-size: 0.68rem; }
    .phone-image-empty-state--compact .empty-state-hint { font-size: 0.6rem; line-height: 1.2; }
    .phone-hero-gradient { position: absolute; inset: 0; background: linear-gradient(to top, rgba(0, 0, 0, 0.4) 0%, transparent 55%, transparent 100%); pointer-events: none; z-index: 1; }
    .phone-hero-badges { position: absolute; bottom: 12px; left: 12px; display: flex; gap: 6px; pointer-events: none; z-index: 2; }
    .hero-badge { font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 20px; letter-spacing: 0.02em; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }
    .hero-badge--banner { background: rgba(254, 57, 127, 0.25); color: #fe397f; border: 1px solid rgba(254, 57, 127, 0.4); }
    .hero-badge--hot { background: rgba(255, 140, 0, 0.25); color: #ff9f1c; border: 1px solid rgba(255, 140, 0, 0.4); }
    .hero-badge--both { background: linear-gradient(135deg, rgba(254, 57, 127, 0.35), rgba(255, 140, 0, 0.35)); color: #fff; border: 1px solid rgba(254, 57, 127, 0.6); box-shadow: 0 2px 10px rgba(254, 57, 127, 0.3); }
    .phone-details-body { display: flex; flex-direction: column; gap: 16px; padding: 16px 16px 0; box-sizing: border-box; }
    .phone-details-title { font-size: 1.5rem; font-weight: 700; color: #fff; line-height: 1.25; margin: 0; overflow-wrap: anywhere; word-break: break-word; }
    .phone-details-meta-list { display: flex; flex-direction: column; gap: 8px; }
    .phone-details-meta-row { display: flex; align-items: center; gap: 10px; font-size: 14px; line-height: 1.35; }
    .phone-details-meta-row--top { align-items: flex-start; }
    .phone-details-meta-row--top .phone-meta-icon { margin-top: 2px; }
    .phone-meta-icon { color: #fe397f; flex-shrink: 0; }
    .phone-details-meta-stack { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
    .phone-details-meta-primary { color: #fff; font-weight: 500; }
    .phone-details-meta-recurring { color: #fe397f; font-weight: 500; }
    .phone-details-meta-secondary { color: rgba(255, 255, 255, 0.5); }
    .phone-details-meta-text { color: rgba(255, 255, 255, 0.75); min-width: 0; overflow-wrap: anywhere; }
    .phone-details-meta-provider { color: rgba(255, 255, 255, 0.75); text-decoration: underline; text-underline-offset: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
    .phone-details-actions { display: flex; justify-content: space-around; align-items: center; padding: 8px 0; }
    .action-icon-btn { display: flex; flex-direction: column; align-items: center; gap: 6px; background: transparent; border: none; cursor: default; padding: 4px 12px; }
    .action-icon-circle { width: 52px; height: 52px; border-radius: 50%; border: 1.5px solid rgba(254, 57, 127, 0.5); background: rgba(254, 57, 127, 0.1); display: flex; align-items: center; justify-content: center; color: #fff; }
    .action-icon-label { font-size: 11px; font-weight: 500; color: rgba(255, 255, 255, 0.65); letter-spacing: 0.02em; }
    .phone-glass-card { background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 18px; padding: 16px; box-sizing: border-box; }
    .phone-glass-heading { font-size: 12px; font-weight: 600; color: rgba(255, 255, 255, 0.4); text-transform: uppercase; letter-spacing: 0.1em; margin: 0 0 8px; }
    .phone-desc { font-size: 14px; color: rgba(255, 255, 255, 0.85); margin: 0; line-height: 1.625; white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; }
    .phone-promo-glass-card { display: flex; align-items: center; gap: 12px; padding: 14px 12px; border-color: rgba(254, 57, 127, 0.6); }
    .phone-secret-chest { width: 64px; height: 64px; border-radius: 16px; flex-shrink: 0; object-fit: cover; }
    .phone-secret-body { flex: 1; min-width: 0; padding-left: 12px; border-left: 1px solid rgba(254, 57, 127, 0.6); }
    .phone-secret-title { margin: 0 0 2px; font-size: 18px; font-weight: 800; line-height: 1.15; color: #fff; }
    .phone-secret-title span { color: #fe397f; }
    .phone-promo-body { font-size: 13px; font-weight: 500; color: rgba(255, 255, 255, 0.9); margin: 0 0 8px; line-height: 1.35; overflow-wrap: anywhere; }
    .phone-secret-mention { display: inline-block; margin: 0; padding: 4px 10px; border-radius: 14px; font-size: 11px; font-style: italic; color: #fff; background: rgba(254, 57, 127, 0.4); }
    .phone-home-filter-bar { display: flex; align-items: center; gap: 8px; padding: 10px 12px; overflow: hidden; flex-shrink: 0; }
    .home-filter-pill { display: inline-flex; align-items: center; gap: 5px; padding: 6px 12px; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.15); background: rgba(255, 255, 255, 0.06); color: rgba(255, 255, 255, 0.75); font-size: 12px; font-weight: 500; white-space: nowrap; flex-shrink: 0; }
    .home-area-pill { border-color: rgba(254, 57, 127, 0.7); background: rgba(254, 57, 127, 0.15); color: #fff; max-width: 145px; }
    .home-area-pill-text, .whats-hot-card-title, .whats-hot-meta-text, .whats-hot-card-location, .phone-banner-title, .phone-banner-meta, .phone-banner-provider { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .phone-home-section-title { font-size: 18px; font-weight: 700; color: #fff; padding: 0 16px; margin: 0 0 12px; line-height: 1.3; }
    .phone-whats-hot-section { padding: 8px 0 16px; }
    .phone-whats-hot-row { display: flex; padding: 0 16px 8px; gap: 16px; overflow-x: auto; scrollbar-width: none; }
    .phone-whats-hot-card { width: 240px; min-width: 240px; max-width: 240px; border-radius: 18px; overflow: hidden; background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.08); display: flex; flex-direction: column; flex-shrink: 0; box-sizing: border-box; }
    .whats-hot-promo-badge { position: absolute; bottom: 8px; left: 8px; width: 34px; height: 34px; border-radius: 50%; background: #fe397f; border: 2px solid #ffffff; box-shadow: 0 2px 8px rgba(254, 57, 127, 0.5); display: flex; align-items: center; justify-content: center; color: #fff; z-index: 2; }
    .whats-hot-card-body { padding: 12px 12px 14px; display: flex; flex-direction: column; flex: 1; box-sizing: border-box; min-width: 0; }
    .whats-hot-card-title { font-size: 13px; font-weight: 700; color: #fe397f; line-height: 1.3; margin: 0 0 2px; }
    .whats-hot-card-meta { font-size: 11px; font-weight: 500; color: rgba(255, 255, 255, 0.75); margin: 4px 0 0; display: flex; align-items: center; gap: 4px; min-width: 0; }
    .whats-hot-meta-text { min-width: 0; }
    .whats-hot-repeat-icon { color: rgba(255, 255, 255, 0.5); flex-shrink: 0; }
    .whats-hot-card-location { font-size: 11px; color: rgba(255, 255, 255, 0.6); margin: 3px 0 0; }
    .phone-banner-gradient { position: absolute; inset: 0; background: linear-gradient(to top, rgba(0, 0, 0, 0.7) 0%, rgba(0, 0, 0, 0.2) 55%, transparent 100%); pointer-events: none; z-index: 1; }
    .phone-banner-overlay { position: absolute; bottom: 16px; left: 16px; right: 16px; color: #fff; z-index: 2; display: flex; flex-direction: column; min-width: 0; }
    .phone-banner-title-row { display: flex; align-items: center; gap: 6px; margin-bottom: 2px; min-width: 0; }
    .phone-banner-title { font-size: 16px; font-weight: 700; color: #fff; line-height: 1.3; margin: 0; min-width: 0; }
    .phone-banner-inline-icon { flex-shrink: 0; }
    .phone-banner-repeat-icon { color: rgba(255, 255, 255, 0.8); }
    .phone-banner-promo-icon { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 50%; background: #fe397f; border: 1.5px solid #ffffff; box-shadow: 0 2px 8px rgba(254, 57, 127, 0.5); color: #ffffff; }
    .phone-banner-meta { font-size: 14px; color: rgba(255, 255, 255, 0.8); line-height: 1.35; margin: 0; }
    .phone-banner-provider { font-size: 12px; color: rgba(255, 255, 255, 0.6); line-height: 1.35; margin: 2px 0 0; }
    .phone-home-section-peek { padding-top: 16px; }
    .preview-footnote { font-size: 0.72rem; color: var(--vamo-text-muted); text-align: center; margin: 10px 0 0; line-height: 1.3; }
    .spinner-inline { display: inline-block; width: 14px; height: 14px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin 0.75s linear infinite; margin-right: 6px; }
    @keyframes spin { to { transform: rotate(360deg); } }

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
      margin: 0;
    }

    .modal-desc {
      font-size: 0.95rem;
      color: var(--vamo-text);
      line-height: 1.5;
    }

    .modal-footer {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 12px;
      margin-top: 24px;
    }

    .state-loading-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 64px;
      gap: 16px;
    }

    @media (max-width: 1024px) {
      .editor-grid {
        grid-template-columns: minmax(0, 1fr);
      }

      .editor-preview-col {
        position: static;
      }
    }

    @media (max-width: 640px) {
      .bottom-actions {
        flex-direction: column;
        align-items: stretch;
      }

      .bottom-actions-buttons {
        flex-direction: column;
        width: 100%;
      }

      .bottom-actions-buttons .btn {
        width: 100%;
      }
    }
  `],
})
export class ListingEditorComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('mapContainer', { static: false }) mapContainer?: ElementRef<HTMLDivElement>;
  @ViewChild('phonePreviewStage', { static: false }) phonePreviewStage?: ElementRef<HTMLDivElement>;
  @ViewChild('phoneFrameEl', { static: false }) phoneFrameEl?: ElementRef<HTMLDivElement>;
  @ViewChild('phoneScreenEl', { static: false }) phoneScreenEl?: ElementRef<HTMLDivElement>;

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private authService = inject(AuthService);
  private businessService = inject(BusinessService);
  private locationsService = inject(LocationsService, { optional: true });
  private locationIntelligence = inject(LocationIntelligenceService, { optional: true });
  private customerErrorService = inject(CustomerErrorService);
  private cdr = inject(ChangeDetectorRef);
  private i18n = inject(I18nService);
  private publishingAccess = inject(PublishingAccessService);

  private locationChangeSub?: Subscription;
  activeProviderId: string | null = null;
  providerLogoUrl: string | null = null;
  /** Defaults to true so the active business location is selected automatically on new posts. */
  postForConfirmed = true;
  switchingPostFor = false;
  private readonly editorSwitchGuard: UnsavedLocationSwitchGuard = {
    hasUnsavedWork: () => (this.isDirty || Boolean(this.eventId)) && !this.submitting,
  };

  get availableLocations(): BusinessLocation[] {
    return this.locationsService?.locations() ?? [];
  }

  get requiresPostForConfirmation(): boolean {
    return !this.isEditMode && !this.eventId && this.availableLocations.length > 1;
  }

  get showPostForSelector(): boolean {
    return !this.isEditMode && !this.eventId && Boolean(this.providerName);
  }

  get isManagerRestricted(): boolean {
    return Boolean(this.locationsService?.isManagerOfActive());
  }

  formatPostForLocation(loc: BusinessLocation): string {
    return locationLabel(loc);
  }

  getProviderInitials(): string {
    return (this.providerName || 'VB').trim().slice(0, 2).toUpperCase();
  }

  confirmPostForLocation(): void {
    this.postForConfirmed = true;
    this.errorMessage = null;
    if (this.quickPostLocationSuggestion?.isCurrentActive) {
      this.quickPostLocationSuggestion = null;
    }
    this.cdr.markForCheck();
  }

  async applySuggestedPostForLocation(): Promise<void> {
    const suggestion = this.quickPostLocationSuggestion;
    if (!suggestion) return;
    await this.onPostForLocationChange(suggestion.location.id);
    if (this.activeProviderId === suggestion.location.id) {
      this.quickPostLocationSuggestion = null;
      this.cdr.markForCheck();
    }
  }

  async onPostForLocationChange(targetProviderId: string): Promise<void> {
    if (!targetProviderId || this.isEditMode || this.eventId || this.switchingPostFor) return;
    if (targetProviderId === this.activeProviderId) {
      this.postForConfirmed = true;
      this.cdr.markForCheck();
      return;
    }
    this.switchingPostFor = true;
    this.errorMessage = null;
    this.cdr.markForCheck();
    try {
      const switched = await this.locationsService?.requestSwitch(targetProviderId, { skipGuard: true });
      if (switched) {
        this.postForConfirmed = true;
        await this.syncActiveLocationIntoNewDraft();
      }
    } catch {
      this.errorMessage = this.i18n.t('PORTAL.LOCATIONS.SWITCH_ERROR');
    } finally {
      this.switchingPostFor = false;
      this.cdr.markForCheck();
    }
  }

  private async hydrateProviderDefaultsFromSession(): Promise<void> {
    const user = this.authService.currentUser;
    const provider = user?.provider_link;
    if (!provider) return;

    this.activeProviderId = provider.id || null;
    this.providerName = provider.name || 'Your Business';
    this.providerLogoUrl = provider.logo
      ? this.businessService.getAssetUrl(provider.logo, 'width=72&height=72&fit=cover')
      : null;
    this.providerAddress = (provider.address || '').trim();
    const validCoords = this.extractValidCoordinates(provider.location);
    if (validCoords) {
      this.providerLat = validCoords.lat;
      this.providerLng = validCoords.lng;
    } else {
      this.providerLat = null;
      this.providerLng = null;
    }

    if (
      provider.id &&
      (provider.address === undefined || provider.location === undefined) &&
      typeof (this.businessService as any).getProviderById === 'function'
    ) {
      try {
        const fullProvider = await this.businessService.getProviderById(provider.id);
        if (fullProvider && fullProvider.id === provider.id) {
          if (fullProvider.name) this.providerName = fullProvider.name;
          if (fullProvider.logo) {
            this.providerLogoUrl = this.businessService.getAssetUrl(fullProvider.logo, 'width=72&height=72&fit=cover');
          }
          this.providerAddress = (fullProvider.address || '').trim();
          const fetchedCoords = this.extractValidCoordinates(fullProvider.location);
          if (fetchedCoords) {
            this.providerLat = fetchedCoords.lat;
            this.providerLng = fetchedCoords.lng;
          }
        }
      } catch {
        // Fall back cleanly to existing manual location selection workflow
      }
    }
  }

  private async syncActiveLocationIntoNewDraft(): Promise<void> {
    await this.hydrateProviderDefaultsFromSession();
    // Clear stale Quick Post duplicate warning from the previously selected location
    this.quickPostDuplicateWarning = null;

    // Default event address & map pin to the newly selected location unless user explicitly customized a venue
    if (!this.manuallyEditedFields.has('address')) {
      this.draft.address = this.providerAddress;
      this.alternativeVenueNotice = null;
    }
    if (!this.manuallyEditedFields.has('location')) {
      if (this.providerLat !== null && this.providerLng !== null) {
        this.setCoordinates(this.providerLat, this.providerLng, true);
        this.manuallyEditedFields.delete('location');
        const closest = nearestArea(this.availableAreas, this.providerLat, this.providerLng);
        if (closest) {
          this.selectedAreaId = closest.id;
        }
      } else {
        this.lat = null;
        this.lng = null;
        this.draft.location_point = null;
        if (this.marker) {
          try {
            this.marker.remove();
          } catch {}
          this.marker = null;
        }
      }
    }
    if (this.quickPostLocationSuggestion) {
      this.quickPostLocationSuggestion = {
        ...this.quickPostLocationSuggestion,
        isCurrentActive: this.quickPostLocationSuggestion.location.id === this.activeProviderId,
      };
    }
    this.cdr.markForCheck();
  }

  categories: EventCategory[] = EVENT_CATEGORIES;
  readonly priceUnits: readonly PriceUnit[] = PRICE_UNITS;
  allWeekdays = [
    { key: 'mon', label: 'Mon' },
    { key: 'tue', label: 'Tue' },
    { key: 'wed', label: 'Wed' },
    { key: 'thu', label: 'Thu' },
    { key: 'fri', label: 'Fri' },
    { key: 'sat', label: 'Sat' },
    { key: 'sun', label: 'Sun' },
  ];

  isEditMode = false;
  isDraft = true;
  eventId: string | null = null;
  loadingInitial = true;
  submitting = false;
  saveTargetStatus: 'draft' | 'published' = 'published';
  errorMessage: string | null = null;
  isDirty = false;
  showCancelConfirmModal = false;
  pendingExitTarget: 'listings' | 'promotions' = 'listings';

  /** Strictly limited to the named staging site and fixed development backend. */
  get quickPostAvailable(): boolean {
    return !environment.production && typeof window !== 'undefined'
      && window.location.origin === 'https://staging-business.vamo-app.com'
      && runtimeConfig.directusUrl === 'https://quepasa-api.c1oud7.de'
      && !this.loadingInitial && !this.isEditMode && !this.eventId && !this.submitting;
  }

  // Quick Post Direct Auto-Population State
  quickPostApplied = false;
  quickPostReviewConfirmed = false;
  quickPostDuplicateWarning: string | null = null;
  quickPostNotes: string | null = null;
  quickPostVenueSuggestion: string | null = null;
  resolvingFlyerVenue = false;
  alternativeVenueNotice: string | null = null;
  quickPostLocationSuggestion: FlyerLocationSuggestion | null = null;
  quickPostPricingUnselected = false;
  quickPostAttention: Record<string, { severity: 'missing' | 'confirm'; message: string; confirmable: boolean }> = {};
  private qpLastNavigatedField: string | null = null;
  private quickPostGalleryKey: string | null = null;
  private manuallyEditedFields = new Set<string>();
  pendingQuickPostOverwrite: {
    selection: QuickPostSelection;
    conflictFields: string[];
    conflictLabels: string;
  } | null = null;

  private readonly qpFieldOrder = [
    'name',
    'category',
    'description',
    'startDate',
    'recurring',
    'from',
    'to',
    'address',
    'pricing',
    'price',
    'currency',
    'priceUnit',
  ] as const;

  private readonly qpFieldElementIds: Record<string, string> = {
    name: 'event-name',
    category: 'qp-field-category',
    description: 'event-desc',
    startDate: 'start-date',
    recurring: 'qp-field-recurring',
    from: 'time-from',
    to: 'time-to',
    address: 'event-address',
    pricing: 'qp-field-pricing',
    price: 'price-input',
    currency: 'currency-select',
    priceUnit: 'qp-field-price-unit',
  };

  get quickPostAttentionCount(): number {
    return Object.keys(this.quickPostAttention).length;
  }

  get showQuickPostFloatingNav(): boolean {
    return (
      this.quickPostApplied &&
      this.quickPostAttentionCount > 0 &&
      !this.pendingQuickPostOverwrite &&
      !this.isPastEvent &&
      !this.activeImageEditor &&
      !this.showCancelConfirmModal
    );
  }

  qpFieldSeverity(field: string): 'missing' | 'confirm' | null {
    return this.quickPostAttention[field]?.severity ?? null;
  }

  qpText(key: string): string {
    const lang = this.i18n.lang();
    const copy: Record<'en' | 'es' | 'fr', Record<string, string>> = {
      en: {
        overwriteTitle: 'Keep your existing edits?',
        overwriteBody: 'You already edited some fields in this form',
        keepMyEdits: 'Keep my edits & fill empty',
        replaceAll: 'Replace with flyer details',
        duplicateTitle: 'Possible duplicate event',
        allClearTitle: 'Flyer details filled — ready for final review',
        nextBtn: 'Next',
        confirmChip: 'Confirm',
        usingSavedBusinessLocation: 'Using your business’s saved location — change anytime for another venue.',
        venueSuggestionPrefix: 'Flyer mentions a different venue:',
        useFlyerVenue: 'Use venue & place pin',
        resolvingFlyerVenue: 'Locating venue…',
        altVenuePinned: 'Event venue & map pin updated — your business profile and ownership remain unchanged.',
        altVenueAddressOnly: 'Event address updated — adjust the map pin if needed (business ownership unchanged).',
        suggestedLocationPrefix: 'This flyer looks like:',
        suggestedLocationMatchesActive: 'Flyer matches this location — tap Confirm before publishing.',
        switchAndConfirmBtn: 'Switch & confirm',
        pricingUnselectedPreview: 'Confirm pricing',
        finalReviewCheck: 'I reviewed the event details, date/time, location, and image preview before publishing.',
        finalReviewRequired: 'Please confirm that you reviewed the Quick Post details before publishing.',
        missingField: 'Not found on flyer — please enter.',
        uncertainField: 'Please double-check against your flyer.',
        pricingMissing: 'Admission was not stated on the flyer — please confirm Free, Paid, or Contact.',
        priceMissing: 'Paid event detected — please enter the exact price.',
        currencyMissing: 'Please confirm USD or DOP.',
        priceUnitMissing: 'Please confirm what the price covers.',
        overnightHint: 'Overnight event detected — please verify end date & time.',
        recurringConfirm: 'Recurring schedule detected — please confirm weekdays.',
        recurringMissing: 'Recurring event mentioned without days — please select weekdays.',
        dateExpired: 'This flyer date is in the past — please update it.',
        dateConflict: 'Weekday and date on the flyer do not match — please verify.',
        dateAmbiguous: 'Date on the flyer is ambiguous — please select the exact date.',
        dateInferredPrefix: 'Suggested from flyer',
        dateConfirmSuffix: '— please confirm.',
        fieldName: 'Title',
        fieldCategory: 'Category',
        fieldDescription: 'Description',
        fieldDate: 'Date',
        fieldTime: 'Time',
        fieldAddress: 'Address',
        fieldPricing: 'Pricing',
      },
      es: {
        overwriteTitle: '¿Conservar los datos que ya ingresaste?',
        overwriteBody: 'Ya editaste algunos campos del formulario',
        keepMyEdits: 'Conservar mis cambios y llenar vacíos',
        replaceAll: 'Reemplazar con datos del flyer',
        duplicateTitle: 'Posible evento duplicado',
        allClearTitle: 'Formulario completado desde el flyer — listo para revisar',
        nextBtn: 'Siguiente',
        confirmChip: 'Confirmar',
        usingSavedBusinessLocation: 'Usando la ubicación guardada de tu negocio — cámbiala si el evento es en otro lugar.',
        venueSuggestionPrefix: 'El flyer menciona otro lugar:',
        useFlyerVenue: 'Usar lugar y ubicar pin',
        resolvingFlyerVenue: 'Ubicando lugar…',
        altVenuePinned: 'Lugar y pin del evento actualizados — tu perfil de negocio y titularidad no cambian.',
        altVenueAddressOnly: 'Dirección del evento actualizada — ajusta el pin en el mapa si es necesario.',
        suggestedLocationPrefix: 'Este flyer parece ser de:',
        suggestedLocationMatchesActive: 'El flyer coincide con esta ubicación — confirma antes de publicar.',
        switchAndConfirmBtn: 'Cambiar y confirmar',
        pricingUnselectedPreview: 'Confirmar precio',
        finalReviewCheck: 'Revisé los detalles del evento, fecha/hora, ubicación y vista previa de la imagen antes de publicar.',
        finalReviewRequired: 'Confirma que revisaste los datos de Quick Post antes de publicar.',
        missingField: 'No aparece en el flyer — complétalo.',
        uncertainField: 'Verifica este dato con tu flyer.',
        pricingMissing: 'El flyer no indica entrada — confirma si es Gratis, De pago o Consultar.',
        priceMissing: 'Evento de pago detectado — ingresa el precio exacto.',
        currencyMissing: 'Confirma si es USD o DOP.',
        priceUnitMissing: 'Confirma qué cubre el precio.',
        overnightHint: 'Evento nocturno detectado — verifica la fecha y hora de fin.',
        recurringConfirm: 'Evento recurrente detectado — confirma los días.',
        recurringMissing: 'Evento recurrente sin días específicos — selecciona los días.',
        dateExpired: 'La fecha del flyer ya pasó — actualízala.',
        dateConflict: 'El día y la fecha del flyer no coinciden — verifícalo.',
        dateAmbiguous: 'La fecha del flyer es ambigua — selecciona la fecha exacta.',
        dateInferredPrefix: 'Sugerida del flyer',
        dateConfirmSuffix: '— por favor confirma.',
        fieldName: 'Título',
        fieldCategory: 'Categoría',
        fieldDescription: 'Descripción',
        fieldDate: 'Fecha',
        fieldTime: 'Horario',
        fieldAddress: 'Dirección',
        fieldPricing: 'Precio',
      },
      fr: {
        overwriteTitle: 'Conserver vos saisies existantes ?',
        overwriteBody: 'Vous avez déjà modifié certains champs du formulaire',
        keepMyEdits: 'Garder mes saisies et compléter',
        replaceAll: 'Remplacer par le flyer',
        duplicateTitle: 'Doublon potentiel',
        allClearTitle: 'Formulaire rempli depuis le flyer — prêt à vérifier',
        nextBtn: 'Suivant',
        confirmChip: 'Confirmer',
        usingSavedBusinessLocation: 'Lieu enregistré de votre établissement utilisé — modifiable pour un autre lieu.',
        venueSuggestionPrefix: 'Le flyer mentionne un autre lieu :',
        useFlyerVenue: 'Utiliser ce lieu et placer le repère',
        resolvingFlyerVenue: 'Localisation du lieu…',
        altVenuePinned: 'Lieu et repère de l’événement mis à jour — votre établissement reste inchangé.',
        altVenueAddressOnly: 'Adresse de l’événement mise à jour — ajustez le repère si besoin.',
        suggestedLocationPrefix: 'Ce flyer semble correspondre à :',
        suggestedLocationMatchesActive: 'Ce flyer correspond à cet établissement — confirmez avant de publier.',
        switchAndConfirmBtn: 'Basculer et confirmer',
        pricingUnselectedPreview: 'Confirmer le tarif',
        finalReviewCheck: 'J’ai vérifié les informations, la date/heure, le lieu et l’aperçu image avant de publier.',
        finalReviewRequired: 'Veuillez confirmer la vérification des informations Quick Post avant de publier.',
        missingField: 'Absent du flyer — veuillez renseigner.',
        uncertainField: 'Veuillez vérifier avec votre flyer.',
        pricingMissing: 'Tarif non indiqué sur le flyer — confirmez Gratuit, Payant ou Sur demande.',
        priceMissing: 'Événement payant — veuillez saisir le prix exact.',
        currencyMissing: 'Veuillez confirmer USD ou DOP.',
        priceUnitMissing: 'Veuillez confirmer l’unité de prix.',
        overnightHint: 'Événement nocturne détecté — vérifiez la date et l’heure de fin.',
        recurringConfirm: 'Événement récurrent détecté — confirmez les jours.',
        recurringMissing: 'Événement récurrent sans jours précis — sélectionnez les jours.',
        dateExpired: 'La date du flyer est passée — veuillez la mettre à jour.',
        dateConflict: 'Le jour et la date du flyer ne correspondent pas — vérifiez.',
        dateAmbiguous: 'La date du flyer est ambiguë — sélectionnez la date exacte.',
        dateInferredPrefix: 'Suggérée depuis le flyer',
        dateConfirmSuffix: '— merci de confirmer.',
        fieldName: 'Titre',
        fieldCategory: 'Catégorie',
        fieldDescription: 'Description',
        fieldDate: 'Date',
        fieldTime: 'Horaire',
        fieldAddress: 'Adresse',
        fieldPricing: 'Tarif',
      },
    };
    return copy[lang]?.[key] ?? copy.en[key] ?? key;
  }

  qpFloatingNavCountLabel(): string {
    const count = this.quickPostAttentionCount;
    const lang = this.i18n.lang();
    if (lang === 'es') {
      return count === 1 ? '1 campo por revisar' : `${count} campos por revisar`;
    }
    if (lang === 'fr') {
      return count === 1 ? '1 champ à vérifier' : `${count} champs à vérifier`;
    }
    return count === 1 ? '1 field to review' : `${count} fields to review`;
  }

  qpAttentionSummary(): string {
    const count = this.quickPostAttentionCount;
    const lang = this.i18n.lang();
    if (lang === 'es') {
      return count === 1
        ? '1 campo requiere tu confirmación abajo'
        : `${count} campos requieren tu confirmación abajo`;
    }
    if (lang === 'fr') {
      return count === 1
        ? '1 champ à vérifier ci-dessous'
        : `${count} champs à vérifier ci-dessous`;
    }
    return count === 1
      ? '1 field needs your attention below'
      : `${count} fields need your attention below`;
  }

  onFieldEdited(field: string): void {
    this.manuallyEditedFields.add(field);
    this.clearQuickPostAttention(field);
    this.markDirty();
  }

  clearQuickPostAttention(field: string): void {
    if (this.quickPostAttention[field]) {
      const next = { ...this.quickPostAttention };
      delete next[field];
      this.quickPostAttention = next;
    }
  }

  confirmQuickPostField(field: string): void {
    this.clearQuickPostAttention(field);
    this.cdr.markForCheck();
  }

  async applyQuickPostVenueSuggestion(): Promise<void> {
    const venue = this.quickPostVenueSuggestion;
    if (!venue || this.resolvingFlyerVenue) return;
    this.draft.address = venue;
    this.onFieldEdited('address');
    this.resolvingFlyerVenue = true;
    this.alternativeVenueNotice = null;
    this.cdr.markForCheck();

    try {
      const areaHint = this.getSelectedAreaName();
      const match = this.locationIntelligence
        ? await this.locationIntelligence.geocodeAddress(venue, areaHint)
        : null;
      if (match) {
        this.setCoordinates(match.lat, match.lng, true);
        const matchedArea = this.locationIntelligence?.matchDestinationArea(venue, this.availableAreas, {
          lat: match.lat,
          lng: match.lng,
        });
        if (matchedArea) {
          this.selectedAreaId = matchedArea.id;
        }
        this.alternativeVenueNotice = this.qpText('altVenuePinned');
      } else {
        this.alternativeVenueNotice = this.qpText('altVenueAddressOnly');
      }
      this.quickPostVenueSuggestion = null;
    } finally {
      this.resolvingFlyerVenue = false;
      this.cdr.markForCheck();
    }
  }

  onQuickPostImageChanged(update: QuickPostImageUpdate): void {
    const preservedOriginal = update.originalFile || update.file;
    const newUrl = URL.createObjectURL(update.file);
    const existingIdx = this.quickPostGalleryKey
      ? this._galleryItems.findIndex((g) => g.key === this.quickPostGalleryKey)
      : -1;

    if (existingIdx >= 0) {
      const prev = this._galleryItems[existingIdx];
      if (this.selectedPreviewImageUrl === prev.url) {
        this.selectedPreviewImageUrl = newUrl;
      }
      if (prev.url && prev.url.startsWith('blob:')) {
        try { URL.revokeObjectURL(prev.url); } catch {}
      }
      const next = [...this._galleryItems];
      next[existingIdx] = {
        ...prev,
        file: update.file,
        original: preservedOriginal,
        fit: update.imageMode === 'manual_crop' ? 'crop' : 'full',
        url: newUrl,
      };
      this._galleryItems = next;
    } else {
      const key = 'new-' + (++this.nextGalleryKeySeq);
      this.quickPostGalleryKey = key;
      this._galleryItems.unshift({
        key,
        kind: 'new',
        file: update.file,
        original: preservedOriginal,
        fit: update.imageMode === 'manual_crop' ? 'crop' : 'full',
        url: newUrl,
      });
    }
    this.syncArraysFromGallery();
    this.markDirty();
    this.cdr.markForCheck();
  }

  get isUsingSavedBusinessLocation(): boolean {
    if (this.isEditMode) return false;
    const hasSavedAddr = Boolean(this.providerAddress);
    const hasSavedCoords = this.providerLat !== null && this.providerLng !== null;
    if (!hasSavedAddr && !hasSavedCoords) return false;
    const addrMatches = !hasSavedAddr || (this.draft.address || '').trim() === this.providerAddress;
    const coordsMatch = !hasSavedCoords || (this.lat === this.providerLat && this.lng === this.providerLng);
    return addrMatches && coordsMatch;
  }

  private extractValidCoordinates(location: any): { lat: number; lng: number } | null {
    const coords = location?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return null;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    if (lat === 0 && lng === 0) return null;
    return { lat, lng };
  }

  private normalizeVenueCompare(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  applyQuickPost(selection: QuickPostSelection): void {
    if (!this.quickPostAvailable || !selection.details.isEvent) return;
    const d = selection.details;

    // Detect manually entered fields that would be overwritten (location/address are never overwritten automatically)
    const conflictFields: string[] = [];
    if (this.manuallyEditedFields.has('name') && this.draft.name?.trim() && d.name && this.draft.name.trim() !== d.name) {
      conflictFields.push('name');
    }
    if (this.manuallyEditedFields.has('category') && this.draft.category && d.category && this.draft.category !== d.category) {
      conflictFields.push('category');
    }
    if (this.manuallyEditedFields.has('description') && this.draft.description?.trim() && d.description && this.draft.description.trim() !== d.description) {
      conflictFields.push('description');
    }
    if (this.manuallyEditedFields.has('startDate') && this.draft.startDate && d.startDate && this.draft.startDate !== d.startDate) {
      conflictFields.push('startDate');
    }
    if (this.manuallyEditedFields.has('from') && this.draft.from && d.startTime && this.draft.from !== d.startTime) {
      conflictFields.push('from');
    }
    if (this.manuallyEditedFields.has('pricing') && d.priceType) {
      conflictFields.push('pricing');
    }

    if (conflictFields.length > 0) {
      const labelMap: Record<string, string> = {
        name: this.qpText('fieldName'),
        category: this.qpText('fieldCategory'),
        description: this.qpText('fieldDescription'),
        startDate: this.qpText('fieldDate'),
        from: this.qpText('fieldTime'),
        address: this.qpText('fieldAddress'),
        pricing: this.qpText('fieldPricing'),
      };
      this.pendingQuickPostOverwrite = {
        selection,
        conflictFields,
        conflictLabels: conflictFields.map((f) => labelMap[f] || f).join(', '),
      };
      this.cdr.markForCheck();
      this.scrollToElementId('qp-overwrite-banner');
      return;
    }

    this.commitQuickPostSelection(selection, 'replace');
  }

  confirmQuickPostOverwrite(strategy: 'merge' | 'replace'): void {
    const pending = this.pendingQuickPostOverwrite;
    this.pendingQuickPostOverwrite = null;
    if (!pending) return;
    this.commitQuickPostSelection(pending.selection, strategy);
  }

  cancelQuickPostOverwrite(): void {
    this.pendingQuickPostOverwrite = null;
    this.cdr.markForCheck();
  }

  private formatDateAttentionMessage(resolution: FlyerDateResolution | null | undefined): {
    severity: 'missing' | 'confirm';
    message: string;
    confirmable: boolean;
  } | null {
    if (!resolution) {
      return { severity: 'missing', message: this.qpText('missingField'), confirmable: false };
    }
    const rawSnippet = resolution.rawDateText ? ` ("${resolution.rawDateText}")` : '';
    switch (resolution.status) {
      case 'exact':
        return null;
      case 'inferred_relative':
      case 'inferred_year':
        return {
          severity: 'confirm',
          message: `${this.qpText('dateInferredPrefix')}${rawSnippet} ${this.qpText('dateConfirmSuffix')}`,
          confirmable: Boolean(resolution.suggestedDate),
        };
      case 'conflict':
        return {
          severity: 'missing',
          message: `${this.qpText('dateConflict')}${rawSnippet}`,
          confirmable: false,
        };
      case 'expired':
        return {
          severity: 'missing',
          message: `${this.qpText('dateExpired')}${rawSnippet}`,
          confirmable: false,
        };
      case 'ambiguous':
        return {
          severity: 'missing',
          message: `${this.qpText('dateAmbiguous')}${rawSnippet}`,
          confirmable: false,
        };
      case 'missing':
      default:
        return {
          severity: 'missing',
          message: this.qpText('missingField'),
          confirmable: false,
        };
    }
  }

  private commitQuickPostSelection(selection: QuickPostSelection, strategy: 'merge' | 'replace'): void {
    const d: FlyerDetails = selection.details;
    const canOverwrite = (field: string) => strategy === 'replace' || !this.manuallyEditedFields.has(field);
    const uncertain = new Set(d.uncertainFields ?? []);
    const attention: Record<string, { severity: 'missing' | 'confirm'; message: string; confirmable: boolean }> = {};

    // 1. Title, Category, Description
    if (canOverwrite('name')) {
      this.draft.name = d.name || '';
      if (!this.draft.name.trim()) {
        attention['name'] = { severity: 'missing', message: this.qpText('missingField'), confirmable: false };
      } else if (uncertain.has('name')) {
        attention['name'] = { severity: 'confirm', message: this.qpText('uncertainField'), confirmable: true };
      }
    }

    if (canOverwrite('category')) {
      this.draft.category = d.category || '';
      if (!this.draft.category) {
        attention['category'] = { severity: 'missing', message: this.qpText('missingField'), confirmable: false };
      } else if (uncertain.has('category')) {
        attention['category'] = { severity: 'confirm', message: this.qpText('uncertainField'), confirmable: true };
      }
    }

    if (canOverwrite('description')) {
      this.draft.description = d.description ? normalizeEventDescription(d.description) : '';
      if (!this.draft.description || this.draft.description.trim().length < 10) {
        attention['description'] = { severity: 'missing', message: this.qpText('missingField'), confirmable: false };
      } else if (uncertain.has('description')) {
        attention['description'] = { severity: 'confirm', message: this.qpText('uncertainField'), confirmable: true };
      }
    }

    // 2. Schedule (Single, Multi-day/Overnight, or Recurring)
    const isRecurring = d.scheduleType === 'recurring';
    if (canOverwrite('startDate')) {
      if (isRecurring) {
        this.draft.mode = 'recurring';
        this.multiDay = false;
        this.draft.startDate = '';
        this.draft.endDate = null;
        const days = d.recurringDays ?? [];
        this.draft.recurring = { days: [...days] };
        if (days.length === 0) {
          attention['recurring'] = { severity: 'missing', message: this.qpText('recurringMissing'), confirmable: false };
        } else {
          attention['recurring'] = { severity: 'confirm', message: this.qpText('recurringConfirm'), confirmable: true };
        }
      } else {
        this.draft.mode = 'single';
        this.draft.recurring = { days: [] };
        this.draft.startDate = d.startDate || '';
        if (d.endDate && d.startDate && d.endDate > d.startDate) {
          this.multiDay = true;
          this.draft.endDate = d.endDate;
        } else {
          this.multiDay = false;
          this.draft.endDate = null;
        }

        const dateFlag = d.dateResolution
          ? this.formatDateAttentionMessage(d.dateResolution)
          : !this.draft.startDate
            ? { severity: 'missing' as const, message: this.qpText('missingField'), confirmable: false }
            : this.draft.startDate < this.minStartDate
              ? { severity: 'missing' as const, message: this.qpText('dateExpired'), confirmable: false }
              : uncertain.has('startDate')
                ? { severity: 'confirm' as const, message: this.qpText('uncertainField'), confirmable: true }
                : null;
        if (dateFlag) {
          attention['startDate'] = dateFlag;
        }
      }
    }

    if (canOverwrite('from')) {
      this.draft.allDay = false;
      this.draft.from = d.startTime || '';
      if (this.draft.from) {
        this.savedTimedFrom = this.draft.from;
      } else {
        attention['from'] = { severity: 'missing', message: this.qpText('missingField'), confirmable: false };
      }
      if (this.draft.from && uncertain.has('startTime')) {
        attention['from'] = { severity: 'confirm', message: this.qpText('uncertainField'), confirmable: true };
      }

      if (d.endTime && !(isRecurring && d.isOvernight)) {
        this.draft.openEnd = false;
        this.draft.to = d.endTime;
        this.savedTimedTo = d.endTime;
        if (uncertain.has('endTime') || d.isOvernight) {
          attention['to'] = {
            severity: 'confirm',
            message: d.isOvernight ? this.qpText('overnightHint') : this.qpText('uncertainField'),
            confirmable: true,
          };
        }
      } else {
        this.draft.openEnd = true;
        this.draft.to = null;
      }
    }

    // 3. Location — preserve saved business location & manually adjusted pins/addresses without extra confirmation
    this.quickPostVenueSuggestion = null;
    this.alternativeVenueNotice = null;
    this.quickPostLocationSuggestion =
      this.availableLocations.length > 1
        ? matchFlyerToOwnedLocation(
            this.availableLocations,
            [d.venueText, d.name, d.description],
            this.activeProviderId,
          )
        : null;

    if (d.venueText) {
      const flyerVenue = d.venueText.trim();
      const currentAddr = (this.draft.address || '').trim();
      if (!currentAddr && !this.manuallyEditedFields.has('address')) {
        this.draft.address = flyerVenue;
        if (uncertain.has('venueText')) {
          attention['address'] = { severity: 'confirm', message: this.qpText('uncertainField'), confirmable: true };
        }
      } else if (currentAddr) {
        const normFlyer = this.normalizeVenueCompare(flyerVenue);
        const normCurrent = this.normalizeVenueCompare(currentAddr);
        const normBusiness = this.normalizeVenueCompare(this.providerName || '');
        const matchesExisting =
          !normFlyer ||
          normFlyer === normCurrent ||
          (normBusiness.length >= 3 && (normFlyer === normBusiness || normFlyer.includes(normBusiness) || normBusiness.includes(normFlyer)));
        if (!matchesExisting) {
          // Offer different flyer venue as an optional 1-tap alternative without overriding business location or ownership
          this.quickPostVenueSuggestion = flyerVenue;
        }
      }
    } else if (!this.draft.address?.trim()) {
      attention['address'] = { severity: 'missing', message: this.qpText('missingField'), confirmable: false };
    }

    // 4. Pricing — NEVER mark an event as Free without explicit evidence from the flyer
    if (canOverwrite('pricing')) {
      if (d.priceType === 'free') {
        this.quickPostPricingUnselected = false;
        this.draft.isFree = true;
        this.draft.contactForPrice = false;
        this.draft.price = 0;
        this.draft.price_unit = null;
        if (uncertain.has('priceType')) {
          attention['pricing'] = { severity: 'confirm', message: this.qpText('uncertainField'), confirmable: true };
        }
      } else if (d.priceType === 'contact') {
        this.quickPostPricingUnselected = false;
        this.draft.isFree = false;
        this.draft.contactForPrice = true;
        this.draft.price = 0;
        this.draft.price_unit = null;
        if (uncertain.has('priceType')) {
          attention['pricing'] = { severity: 'confirm', message: this.qpText('uncertainField'), confirmable: true };
        }
      } else if (d.priceType === 'paid') {
        this.quickPostPricingUnselected = false;
        this.draft.isFree = false;
        this.draft.contactForPrice = false;
        this.draft.price = d.price ?? undefined;
        this.draft.currency = d.currency || 'DOP';
        this.draft.price_unit = d.priceUnit || 'per_person';
        if (!d.price) {
          attention['price'] = { severity: 'missing', message: this.qpText('priceMissing'), confirmable: false };
        } else if (uncertain.has('price')) {
          attention['price'] = { severity: 'confirm', message: this.qpText('uncertainField'), confirmable: true };
        }
        if (!d.currency || uncertain.has('currency')) {
          attention['currency'] = { severity: 'confirm', message: this.qpText('currencyMissing'), confirmable: true };
        }
        if (!d.priceUnit || uncertain.has('priceUnit')) {
          attention['priceUnit'] = { severity: 'confirm', message: this.qpText('priceUnitMissing'), confirmable: true };
        }
      } else {
        // Admission not stated on flyer (e.g. menu/drink specials only) — leave pricing UNSELECTED until owner chooses!
        this.quickPostPricingUnselected = true;
        this.draft.isFree = false;
        this.draft.contactForPrice = false;
        this.draft.price = undefined;
        this.draft.price_unit = null;
        attention['pricing'] = { severity: 'missing', message: this.qpText('pricingMissing'), confirmable: false };
      }
    }

    // 5. Image gallery handoff (replaces previous Quick Post image if re-uploaded; preserves originalFile!)
    this.onQuickPostImageChanged({
      file: selection.file,
      originalFile: selection.originalFile,
      imageMode: selection.imageMode,
    });

    this.quickPostApplied = true;
    this.quickPostReviewConfirmed = false;
    this.quickPostDuplicateWarning = selection.duplicateWarning || null;
    this.quickPostNotes = d.notes || null;
    this.quickPostAttention = attention;
    this.qpLastNavigatedField = null;

    this.validateCurrentSchedule(false);
    this.markDirty();
    this.cdr.markForCheck();

    // Always open the populated form at the top starting with the event title (no mid-form auto-jump)
    this.scrollToPopulatedFormTop();
  }

  scrollToPopulatedFormTop(): void {
    this.scrollToElementId('qp-status-banner', false, 'start');
  }

  scrollToNextQuickPostAttention(): string | null {
    const unresolved = this.qpFieldOrder.filter((k) => Boolean(this.quickPostAttention[k]));
    if (unresolved.length === 0) {
      this.qpLastNavigatedField = null;
      return null;
    }

    let nextKey = unresolved[0];
    if (this.qpLastNavigatedField) {
      const lastOrderIdx = this.qpFieldOrder.indexOf(this.qpLastNavigatedField as (typeof this.qpFieldOrder)[number]);
      const following = unresolved.find((k) => this.qpFieldOrder.indexOf(k) > lastOrderIdx);
      nextKey = following ?? unresolved[0];
    }

    this.qpLastNavigatedField = nextKey;
    this.scrollToElementId(this.qpFieldElementIds[nextKey], true, 'center');
    return nextKey;
  }

  private scrollToElementId(
    elementId: string,
    focusControl = false,
    block: ScrollLogicalPosition = 'center',
  ): void {
    if (typeof document === 'undefined') return;
    setTimeout(() => {
      const el = document.getElementById(elementId);
      if (!el) return;
      if (typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block });
      }
      if (focusControl && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) {
        try {
          el.focus({ preventScroll: true });
        } catch {
          el.focus();
        }
      }
    }, 60);
  }

  get canPromotePost(): boolean {
    return this.isEditMode && !this.isDraft && !this.isPastEvent && !!this.eventId;
  }

  // Past event and schedule locks
  originalEvent: VamoEvent | null = null;
  isPastEvent = false;
  datesLocked = false;
  originalStartDate: string | null = null;
  scheduleErrors: Record<string, string | undefined> = {};

  get minStartDate(): string {
    const drToday = this.businessService.drTodayStr();
    if (this.isEditMode && this.originalEvent?.startDate) {
      if (this.originalEvent.startDate < drToday) {
        return this.originalEvent.startDate;
      }
    }
    return drToday;
  }

  availableAreas: Area[] = [];
  selectedAreaId = '';
  existingAreaJunctionIds: number[] = [];

  // Provider meta for preview and coordinates fallback
  providerName = 'Your Business';
  providerAddress = '';
  providerLat: number | null = null;
  providerLng: number | null = null;

  // Form State
  draft: Partial<VamoEvent> = {
    name: '',
    category: 'live',
    description: '',
    mode: 'single',
    startDate: '',
    endDate: null,
    allDay: false,
    openEnd: false,
    from: '19:00',
    to: '22:00',
    isFree: true,
    contactForPrice: false,
    price: 0,
    currency: 'USD',
    price_unit: 'per_person',
    hasPromotion: false,
    promoText: null,
    promotionStart: null,
    address: '',
    recurring: { days: ['fri', 'sat'] },
  };

  multiDay = false;
  private savedTimedFrom: string | null = null;
  private savedTimedTo: string | null = null;
  lat: number | null = null;
  lng: number | null = null;

  // Location Picker State
  showManualCoords = false;
  detectingLocation = false;
  locationError: string | null = null;
  mapError = false;
  private map: any = null;
  private marker: any = null;
  private mapInitialized = false;

  // Images & Mobile Preview Placement State
  private _existingImages: ExistingImage[] = [];
  private _selectedNewFiles: File[] = [];
  private _newFilePreviews: string[] = [];
  private _galleryItems: EditorGalleryItem[] = [];
  private nextGalleryKeySeq = 0;
  imageOrderModified = false;
  draggingGalleryIndex: number | null = null;
  dragOverGalleryIndex: number | null = null;
  private touchDragTimer: ReturnType<typeof setTimeout> | null = null;
  private touchDragActive = false;
  private touchStartX = 0;
  private touchStartY = 0;

  get existingImages(): ExistingImage[] {
    return this._existingImages;
  }

  set existingImages(items: ExistingImage[]) {
    this._existingImages = Array.isArray(items) ? [...items] : [];
    const newItems = this._galleryItems.filter((g) => g.kind === 'new');
    this._galleryItems = [
      ...this._existingImages.map((img) => ({
        key: `existing-${String(img.junctionId)}`,
        kind: 'existing' as const,
        junctionId: img.junctionId,
        url: img.url,
      })),
      ...newItems,
    ];
  }

  get selectedNewFiles(): File[] {
    return this._selectedNewFiles;
  }

  set selectedNewFiles(files: File[]) {
    this._selectedNewFiles = Array.isArray(files) ? [...files] : [];
    const existingItems = this._galleryItems.filter((g) => g.kind === 'existing');
    const newItems: EditorGalleryItem[] = this._selectedNewFiles.map((file, i) => {
      const previewUrl =
        this._newFilePreviews[i] ||
        (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
          ? URL.createObjectURL(file)
          : `blob:new-${i}`);
      this._newFilePreviews[i] = previewUrl;
      return {
        key: `new-${++this.nextGalleryKeySeq}`,
        kind: 'new' as const,
        file,
        url: previewUrl,
      };
    });
    if (this._newFilePreviews.length > this._selectedNewFiles.length) {
      this._newFilePreviews = this._newFilePreviews.slice(0, this._selectedNewFiles.length);
    }
    this._galleryItems = [...existingItems, ...newItems];
  }

  get newFilePreviews(): string[] {
    return this._newFilePreviews;
  }

  set newFilePreviews(urls: string[]) {
    this._newFilePreviews = Array.isArray(urls) ? [...urls] : [];
    let newIdx = 0;
    this._galleryItems = this._galleryItems.map((g) => {
      if (g.kind === 'new' && newIdx < this._newFilePreviews.length) {
        return { ...g, url: this._newFilePreviews[newIdx++] };
      }
      return g;
    });
  }

  get galleryItems(): EditorGalleryItem[] {
    return this._galleryItems;
  }

  removedImageJunctionIds: (number | string)[] = [];
  activeImageEditor: {
    file: File;
    initialMode?: ImageEditorMode;
    queueIndex?: number;
    queueTotal?: number;
    resolve: (result: ImageEditorResult | null) => void;
  } | null = null;
  isPhotoDragOver = false;
  private photoDragDepth = 0;

  previewPlacement: 'event_details' | 'whats_hot' | 'main_banner' = 'event_details';
  selectedPreviewImageUrl: string | null = null;
  readonly simulatedPhoneFrameWidth = 358;
  readonly simulatedPhoneFrameHeight = 624;
  readonly simulatedPhoneViewportWidth = 330;
  readonly simulatedPhoneViewportHeight = 560;
  phoneScale = 1;
  phoneStageWidthPx: number | null = 358;
  phoneStageHeightPx: number | null = 624;
  private lastObservedStageWidth = 0;
  private previewResizeObserver: ResizeObserver | null = null;
  private readonly onWindowResizeBound = () => this.updatePhonePreviewScale();

  async ngOnInit(): Promise<void> {
    this.locationsService?.registerSwitchGuard(this.editorSwitchGuard);
    await this.hydrateProviderDefaultsFromSession();

    if (this.locationsService && !this.locationsService.loaded() && !this.locationsService.loading()) {
      void this.locationsService.load().then(() => this.cdr.markForCheck());
    }

    if (this.locationsService?.locationChanged$) {
      this.locationChangeSub = this.locationsService.locationChanged$.subscribe((ev) => {
        if (!ev.currentId || ev.currentId === this.activeProviderId) return;
        if (this.isEditMode || this.eventId) {
          // Existing posts & drafts remain attached to their original provider; never edit under another location
          this.isDirty = false;
          void this.router.navigate(['/app/listings']);
          return;
        }
        // Switching active location from header or another tab updates the new post's target location
        this.postForConfirmed = ev.source === 'local';
        void this.syncActiveLocationIntoNewDraft();
      });
    }

    try {
      this.availableAreas = await this.businessService.getAreas();
      if (this.availableAreas.length > 0) {
        const nearest =
          this.providerLat !== null && this.providerLng !== null
            ? nearestArea(this.availableAreas, this.providerLat, this.providerLng)
            : null;
        this.selectedAreaId = nearest?.id ?? this.availableAreas[0].id;
      }
    } catch {
      // safe fallback in service
    }

    // Determine Mode & Event ID
    const routeId = this.route.snapshot.paramMap.get('id');
    const queryEventId = this.route.snapshot.queryParamMap.get('eventId');
    this.eventId = routeId || queryEventId;

    if (this.eventId) {
      this.isEditMode = true;
      await this.loadExistingEvent(this.eventId);
    } else {
      // New listing defaults
      this.initNewDraft();
      this.checkAndRestoreDraftRecovery();
      this.loadingInitial = false;
      this.cdr.markForCheck();
      setTimeout(() => {
        this.initMap();
        this.initPreviewResizeObserver();
        this.updatePhonePreviewScale();
      }, 100);
    }
  }

  async ngAfterViewInit(): Promise<void> {
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.onWindowResizeBound);
    }
    if (!this.loadingInitial) {
      this.initPreviewResizeObserver();
      this.updatePhonePreviewScale();
      await this.initMap();
    }
  }

  ngOnDestroy(): void {
    this.locationChangeSub?.unsubscribe();
    this.locationsService?.unregisterSwitchGuard(this.editorSwitchGuard);
    if (this.touchDragTimer) {
      clearTimeout(this.touchDragTimer);
      this.touchDragTimer = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.onWindowResizeBound);
    }
    if (this.previewResizeObserver) {
      try {
        this.previewResizeObserver.disconnect();
      } catch {}
      this.previewResizeObserver = null;
    }
    if (this.activeImageEditor) {
      const resolve = this.activeImageEditor.resolve;
      this.activeImageEditor = null;
      resolve(null);
    }
    for (const item of this._galleryItems) {
      if (item.kind === 'new' && item.url && item.url.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(item.url);
        } catch {}
      }
    }
    if (this.map) {
      try {
        this.map.remove();
      } catch {}
      this.map = null;
    }
  }

  initNewDraft(): void {
    const today = this.businessService.drTodayStr();
    this.draft.startDate = today;
    this.draft.promotionStart = new Date().toISOString();
    this.draft.price_unit = 'per_person';
    this.draft.address = this.providerAddress;
    if (this.providerLat !== null && this.providerLng !== null) {
      this.lat = this.providerLat;
      this.lng = this.providerLng;
      this.draft.location_point = {
        type: 'Point',
        coordinates: [Number(this.providerLng), Number(this.providerLat)],
      };
    } else {
      this.lat = null;
      this.lng = null;
      this.draft.location_point = null;
    }
  }

  async loadExistingEvent(id: string): Promise<void> {
    this.loadingInitial = true;
    this.cdr.markForCheck();

    try {
      const event = await this.businessService.getEventById(id);
      const eventProviderId =
        typeof (event as any).provider === 'string'
          ? (event as any).provider
          : (event as any).provider?.id;
      const currentProviderId = this.authService.currentUser?.provider_link?.id;
      if (eventProviderId && currentProviderId && eventProviderId !== currentProviderId) {
        this.errorMessage = this.customerErrorService.toCustomerMessage(
          { status: 403, message: 'Forbidden' },
          'save',
        );
        this.datesLocked = true;
        return;
      }

      this.originalEvent = event;
      this.isDraft = event.status === 'draft';
      this.originalStartDate = event.startDate || null;

      // Check if event is past (canonical rule in Dominican Republic time: America/Santo_Domingo)
      // Drafts remain editable even if copied from or carrying an earlier date.
      this.isPastEvent = event.status !== 'draft' && isEventPast(event, this.businessService);
      this.datesLocked = this.isPastEvent;

      const loadedAllDay = Boolean(event.allDay);
      const loadedOpenEnd = !loadedAllDay && Boolean(event.openEnd);
      const rawFrom = event.from ? event.from.substring(0, 5) : null;
      const rawTo = event.to ? event.to.substring(0, 5) : null;
      this.savedTimedFrom = !loadedAllDay ? (rawFrom || '19:00') : null;
      this.savedTimedTo = !loadedAllDay ? (rawTo || '22:00') : null;

      this.draft = {
        id: event.id,
        name: event.name || '',
        category: event.category || 'other',
        description: normalizeEventDescription(event.description || ''),
        mode: event.mode || 'single',
        startDate: event.startDate ? String(event.startDate).split('T')[0] : '',
        endDate: event.endDate ? String(event.endDate).split('T')[0] : null,
        allDay: loadedAllDay,
        openEnd: loadedOpenEnd,
        from: loadedAllDay ? null : (rawFrom || '19:00'),
        to: (loadedAllDay || loadedOpenEnd) ? null : (rawTo || '22:00'),
        promotionStart: event.promotionStart ?? new Date().toISOString(),
        isFree: event.isFree !== undefined ? !!event.isFree : true,
        contactForPrice: !!event.contactForPrice,
        price: event.price ?? 0,
        currency: event.currency || 'USD',
        price_unit: event.price_unit ?? 'per_person',
        hasPromotion: !!event.hasPromotion,
        promoText: event.promoText || null,
        address: event.address || '',
        recurring: event.recurring || { days: [] },
      };

      this.multiDay = !!event.endDate;

      if (event.location_point?.coordinates) {
        this.lng = event.location_point.coordinates[0];
        this.lat = event.location_point.coordinates[1];
      }

      // Existing Areas
      if (event.areas && event.areas.length > 0) {
        this.existingAreaJunctionIds = event.areas.map((a) => a.id as number).filter(Boolean);
        const firstArea = event.areas[0].areas_id;
        this.selectedAreaId = typeof firstArea === 'string' ? firstArea : firstArea?.id || '';
      }

      // Existing Images (in persisted Directus sort order)
      this.imageOrderModified = false;
      this._selectedNewFiles = [];
      this._newFilePreviews = [];
      this._galleryItems = [];
      this.existingImages = (event.images || [])
        .map((img: any) => {
          const fileId = typeof img.directus_files_id === 'string'
            ? img.directus_files_id
            : img.directus_files_id?.id;
          return fileId ? { junctionId: img.id, url: this.businessService.getAssetUrl(fileId) } : null;
        })
        .filter(Boolean) as ExistingImage[];

    } catch (err: any) {
      console.error('[ListingEditor] load error:', err);
      this.errorMessage = this.i18n.t('PORTAL.EVENT_EDITOR.VALIDATION.LOAD_FAILED');
      this.initNewDraft();
    } finally {
      this.checkAndRestoreDraftRecovery();
      this.loadingInitial = false;
      this.cdr.markForCheck();
      setTimeout(() => {
        this.initMap();
        this.initPreviewResizeObserver();
        this.updatePhonePreviewScale();
      }, 100);
    }
  }

  private getDraftRecoveryKey(): string {
    return `vamo_editor_recovery_${this.eventId || 'new'}`;
  }

  private saveDraftRecovery(): void {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    try {
      // NEVER include credentials, passwords, or tokens in recovery data
      const data = {
        providerId: this.activeProviderId || this.authService.currentUser?.provider_link?.id || null,
        name: this.draft.name,
        category: this.draft.category,
        description: typeof this.draft.description === 'string'
          ? normalizeEventDescription(this.draft.description)
          : this.draft.description,
        mode: this.draft.mode,
        startDate: this.draft.startDate,
        endDate: this.draft.endDate,
        allDay: this.draft.allDay,
        openEnd: this.draft.openEnd,
        from: this.draft.from,
        to: this.draft.to,
        recurring: this.draft.recurring,
        isFree: this.draft.isFree,
        contactForPrice: this.draft.contactForPrice,
        price: this.draft.price,
        currency: this.draft.currency,
        price_unit: this.draft.price_unit,
        hasPromotion: this.draft.hasPromotion,
        promoText: this.draft.promoText,
        address: this.draft.address,
        addressCustomized: this.manuallyEditedFields.has('address'),
        lat: this.lat,
        lng: this.lng,
        locationCustomized: this.manuallyEditedFields.has('location'),
        selectedAreaId: this.selectedAreaId,
        multiDay: this.multiDay,
        existingImageOrder: this.imageOrderModified
          ? this._galleryItems
              .filter((g) => g.kind === 'existing' && g.junctionId != null)
              .map((g) => g.junctionId)
          : undefined,
      };
      window.sessionStorage.setItem(this.getDraftRecoveryKey(), JSON.stringify(data));
    } catch {}
  }

  clearDraftRecovery(): void {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    try {
      window.sessionStorage.removeItem(this.getDraftRecoveryKey());
      if (this.eventId) {
        window.sessionStorage.removeItem('vamo_editor_recovery_new');
      }
    } catch {}
  }

  private checkAndRestoreDraftRecovery(): void {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    try {
      const raw = window.sessionStorage.getItem(this.getDraftRecoveryKey());
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data) return;
      // Never restore an unpublished draft created for a different business location
      const currentProviderId = this.activeProviderId || this.authService.currentUser?.provider_link?.id || null;
      if (data.providerId && currentProviderId && data.providerId !== currentProviderId) {
        return;
      }

      if (data.name && !this.draft.name) this.draft.name = data.name;
      if (data.category && !this.draft.category) this.draft.category = data.category;
      if (data.description && !this.draft.description) {
        this.draft.description = normalizeEventDescription(data.description);
      }
      if (data.mode === 'single' || data.mode === 'recurring') this.draft.mode = data.mode;
      if (typeof data.startDate === 'string' && data.startDate) this.draft.startDate = data.startDate;
      if (typeof data.multiDay === 'boolean') {
        this.multiDay = data.multiDay;
        this.draft.endDate = this.multiDay ? (data.endDate || this.draft.endDate || null) : null;
      } else if (data.endDate !== undefined) {
        this.draft.endDate = data.endDate || null;
        this.multiDay = Boolean(this.draft.endDate);
      }
      if (typeof data.allDay === 'boolean') {
        this.draft.allDay = data.allDay;
      }
      if (typeof data.openEnd === 'boolean') {
        this.draft.openEnd = data.openEnd;
      }
      if (this.draft.allDay) {
        this.draft.openEnd = false;
        this.draft.from = null;
        this.draft.to = null;
      } else {
        if (typeof data.from === 'string' && data.from) {
          this.draft.from = data.from;
          this.savedTimedFrom = data.from;
        } else if (!this.draft.from) {
          this.draft.from = this.savedTimedFrom || '19:00';
        }
        if (this.draft.openEnd) {
          this.draft.to = null;
        } else if (typeof data.to === 'string' && data.to) {
          this.draft.to = data.to;
          this.savedTimedTo = data.to;
        } else if (!this.draft.to) {
          this.draft.to = this.savedTimedTo || '22:00';
        }
      }
      if (
        typeof data.address === 'string' &&
        data.address &&
        (!this.draft.address || data.addressCustomized || (!this.isEditMode && data.address !== this.providerAddress))
      ) {
        this.draft.address = data.address;
        if (data.addressCustomized || data.address !== this.providerAddress) {
          this.manuallyEditedFields.add('address');
        }
      }
      if (data.selectedAreaId && !this.selectedAreaId) this.selectedAreaId = data.selectedAreaId;
      if (data.lat !== undefined && data.lng !== undefined) {
        const hasValidSaved =
          typeof data.lat === 'number' &&
          typeof data.lng === 'number' &&
          Number.isFinite(data.lat) &&
          Number.isFinite(data.lng);
        const differsFromProvider =
          hasValidSaved && (data.lat !== this.providerLat || data.lng !== this.providerLng);
        if (data.locationCustomized) {
          this.lat = hasValidSaved ? data.lat : null;
          this.lng = hasValidSaved ? data.lng : null;
          this.draft.location_point = hasValidSaved
            ? { type: 'Point', coordinates: [data.lng, data.lat] }
            : null;
          this.manuallyEditedFields.add('location');
        } else if (hasValidSaved && (this.lat === null || (!this.isEditMode && differsFromProvider))) {
          this.lat = data.lat;
          this.lng = data.lng;
          this.draft.location_point = { type: 'Point', coordinates: [data.lng, data.lat] };
          if (differsFromProvider) {
            this.manuallyEditedFields.add('location');
          }
        }
      }
      if (data.price_unit) this.draft.price_unit = data.price_unit;
      if (data.recurring && typeof data.recurring === 'object' && Array.isArray(data.recurring.days)) {
        this.draft.recurring = data.recurring;
      }
      if (Array.isArray(data.existingImageOrder) && data.existingImageOrder.length > 0 && this._existingImages.length > 1) {
        const byId = new Map(this._existingImages.map((img) => [String(img.junctionId), img]));
        const reordered: ExistingImage[] = [];
        for (const jid of data.existingImageOrder) {
          const found = byId.get(String(jid));
          if (found) {
            reordered.push(found);
            byId.delete(String(jid));
          }
        }
        for (const leftover of byId.values()) {
          reordered.push(leftover);
        }
        this.existingImages = reordered;
        this.imageOrderModified = true;
      }
      this.isDirty = true;
    } catch {}
  }

  onDescriptionChange(value: string): void {
    this.draft.description = normalizeEventDescription(value);
    this.manuallyEditedFields.add('description');
    this.clearQuickPostAttention('description');
    this.markDirty();
  }

  markDirty(): void {
    if (typeof this.draft.description === 'string') {
      this.draft.description = normalizeEventDescription(this.draft.description);
    }
    this.isDirty = true;
    this.saveDraftRecovery();
  }

  activeCategoryTooltip: string | null = null;

  setCategory(catValue: string): void {
    this.draft.category = catValue;
    this.activeCategoryTooltip = catValue;
    this.manuallyEditedFields.add('category');
    this.clearQuickPostAttention('category');
    this.markDirty();
  }

  openCategoryTooltip(catValue: string): void {
    this.activeCategoryTooltip = catValue;
  }

  closeCategoryTooltip(catValue?: string): void {
    if (!catValue || this.activeCategoryTooltip === catValue) {
      this.activeCategoryTooltip = null;
    }
  }

  toggleCategoryTooltip(catValue: string, event?: Event): void {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
    }
    this.activeCategoryTooltip = this.activeCategoryTooltip === catValue ? null : catValue;
  }

  @HostListener('document:keydown.escape')
  onDocumentEscape(): void {
    if (this.activeCategoryTooltip !== null) {
      this.activeCategoryTooltip = null;
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    if (!this.activeCategoryTooltip) return;
    const target = event?.target as HTMLElement | null;
    if (target && typeof target.closest === 'function' && target.closest('.category-card-wrap')) {
      return;
    }
    this.activeCategoryTooltip = null;
  }

  validateCurrentSchedule(isPublish = false): boolean {
    const isAllDay = Boolean(this.draft.allDay);
    const isOpenEnd = !isAllDay && Boolean(this.draft.openEnd);
    const res = validateEventSchedule({
      ...this.draft,
      allDay: isAllDay,
      openEnd: isOpenEnd,
      from: isAllDay ? null : (this.draft.from || null),
      to: (isAllDay || isOpenEnd) ? null : (this.draft.to || null),
      endDate: this.multiDay ? (this.draft.endDate || null) : null,
    }, isPublish, {
      originalEvent: this.isEditMode ? this.originalEvent : undefined,
      todayStr: this.businessService.drTodayStr(),
      currentTimeStr:
        typeof (this.businessService as any).drCurrentTimeStr === 'function'
          ? (this.businessService as any).drCurrentTimeStr()
          : '00:00',
    });
    // A checked multi-day form must also require its end date when publishing.
    if (isPublish && this.draft.mode !== 'recurring' && this.multiDay && !this.draft.endDate && res.valid) {
      res.valid = false;
      res.field = 'endDate';
      res.errorCode = 'END_DATE_REQUIRED';
    }
    this.scheduleErrors = {};
    if (!res.valid && res.field && res.errorCode) {
      this.scheduleErrors[res.field] = scheduleErrorMessageKey(res.errorCode);
    }
    return res.valid;
  }

  async copyPastEvent(): Promise<void> {
    if (!this.originalEvent) return;
    this.submitting = true;
    this.cdr.markForCheck();
    try {
      const newId = await this.businessService.duplicateEventAsDraft(this.originalEvent);
      this.router.navigate(['/app/listings/edit', newId]);
    } catch (err: any) {
      this.errorMessage = this.customerErrorService.toCustomerMessage(err, 'save');
    } finally {
      this.submitting = false;
      this.cdr.markForCheck();
    }
  }

  setMode(mode: 'single' | 'recurring'): void {
    if (this.datesLocked || this.isPastEvent) return;
    this.draft.mode = mode;
    this.manuallyEditedFields.add('startDate');
    this.clearQuickPostAttention('startDate');
    this.clearQuickPostAttention('recurring');
    this.markDirty();
    this.validateCurrentSchedule(false);
  }

  onStartDateChange(): void {
    if (this.datesLocked || this.isPastEvent) return;
    this.manuallyEditedFields.add('startDate');
    this.clearQuickPostAttention('startDate');
    this.markDirty();
    this.validateCurrentSchedule(false);
  }

  onEndDateChange(): void {
    if (this.datesLocked || this.isPastEvent) return;
    this.manuallyEditedFields.add('startDate');
    this.markDirty();
    this.validateCurrentSchedule(false);
  }

  onTimeChange(): void {
    if (this.datesLocked || this.isPastEvent) return;
    if (this.draft.from) {
      this.savedTimedFrom = this.draft.from;
    }
    if (this.draft.to) {
      this.savedTimedTo = this.draft.to;
    }
    this.manuallyEditedFields.add('from');
    this.clearQuickPostAttention('from');
    this.clearQuickPostAttention('to');
    this.markDirty();
    this.validateCurrentSchedule(false);
  }

  toggleMultiDay(): void {
    if (this.datesLocked || this.isPastEvent) return;
    this.multiDay = !this.multiDay;
    if (!this.multiDay) {
      this.draft.endDate = null;
    }
    this.markDirty();
    this.validateCurrentSchedule(false);
  }

  toggleAllDay(): void {
    if (this.datesLocked || this.isPastEvent) return;
    this.draft.allDay = !this.draft.allDay;
    if (this.draft.allDay) {
      if (this.draft.from) {
        this.savedTimedFrom = this.draft.from;
      }
      if (this.draft.to) {
        this.savedTimedTo = this.draft.to;
      }
      this.draft.openEnd = false;
      this.draft.from = null;
      this.draft.to = null;
    } else {
      this.draft.from = this.draft.from || this.savedTimedFrom || '19:00';
      if (!this.draft.openEnd) {
        this.draft.to = this.draft.to || this.savedTimedTo || '22:00';
      }
    }
    this.markDirty();
    this.validateCurrentSchedule(false);
  }

  toggleOpenEnd(): void {
    if (this.datesLocked || this.isPastEvent || this.draft.allDay) return;
    this.draft.openEnd = !this.draft.openEnd;
    if (this.draft.openEnd) {
      if (this.draft.to) {
        this.savedTimedTo = this.draft.to;
      }
      this.draft.to = null;
    } else if (!this.draft.to) {
      this.draft.to = this.savedTimedTo || '22:00';
    }
    this.markDirty();
    this.validateCurrentSchedule(false);
  }

  isDaySelected(dayKey: string): boolean {
    const days = (this.draft.recurring as any)?.days;
    return Array.isArray(days) && days.includes(dayKey);
  }

  toggleDay(dayKey: string): void {
    if (this.datesLocked || this.isPastEvent) return;
    if (!this.draft.recurring || typeof this.draft.recurring !== 'object') {
      this.draft.recurring = { days: [] };
    }
    const days: string[] = [...((this.draft.recurring as any).days || [])];
    const idx = days.indexOf(dayKey);
    if (idx >= 0) {
      days.splice(idx, 1);
    } else {
      days.push(dayKey);
    }
    this.draft.recurring = { days };
    this.manuallyEditedFields.add('startDate');
    this.clearQuickPostAttention('recurring');
    this.markDirty();
    this.validateCurrentSchedule(false);
  }

  async initMap(): Promise<void> {
    if (this.mapInitialized || typeof window === 'undefined') return;

    const container = this.mapContainer?.nativeElement || document.getElementById('listing-map-canvas');
    if (!container) {
      setTimeout(() => this.initMap(), 150);
      return;
    }

    try {
      const L = await this.loadLeaflet();
      if (!L || this.map) return;

      const initialLat = this.lat ?? this.providerLat ?? 19.3175;
      const initialLng = this.lng ?? this.providerLng ?? -69.5422;
      const initialZoom = this.lat !== null && this.lng !== null ? 15 : 12;

      this.map = L.map(container, {
        center: [initialLat, initialLng],
        zoom: initialZoom,
        zoomControl: true,
      });

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
      }).addTo(this.map);

      this.mapInitialized = true;

      const vamoIcon = L.divIcon({
        className: 'custom-vamo-pin-wrap',
        html: `<div class="vamo-pin-bubble"><svg width="28" height="34" viewBox="0 0 24 30" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M12 0C5.37 0 0 5.37 0 12C0 21 12 30 12 30C12 30 24 21 24 12C24 5.37 18.63 0 12 0Z" fill="#6366f1"/>
          <circle cx="12" cy="11" r="5" fill="#ffffff"/>
          <circle cx="12" cy="11" r="2.5" fill="#6366f1"/>
        </svg></div>`,
        iconSize: [28, 34],
        iconAnchor: [14, 34],
      });

      if (this.lat !== null && this.lng !== null) {
        this.marker = L.marker([this.lat, this.lng], { icon: vamoIcon, draggable: true }).addTo(this.map);
        this.marker.on('dragend', () => {
          const pos = this.marker.getLatLng();
          this.setCoordinates(parseFloat(pos.lat.toFixed(6)), parseFloat(pos.lng.toFixed(6)), false);
        });
      }

      this.map.on('click', (e: any) => {
        const { lat, lng } = e.latlng;
        this.setCoordinates(parseFloat(lat.toFixed(6)), parseFloat(lng.toFixed(6)), true);
      });

      setTimeout(() => this.map?.invalidateSize(), 200);
      setTimeout(() => this.map?.invalidateSize(), 600);
    } catch (err) {
      console.warn('[ListingEditor] Leaflet map init failed or blocked:', err);
      this.mapError = true;
    }
  }

  private loadLeaflet(): Promise<any> {
    if (typeof window === 'undefined') return Promise.reject('No window');
    if ((window as any).L) return Promise.resolve((window as any).L);

    return new Promise((resolve, reject) => {
      if (!document.getElementById('leaflet-css')) {
        const link = document.createElement('link');
        link.id = 'leaflet-css';
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }

      const script = document.createElement('script');
      script.id = 'leaflet-js';
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.async = true;
      script.onload = () => resolve((window as any).L);
      script.onerror = (e) => reject(e);
      document.head.appendChild(script);
    });
  }

  setCoordinates(lat: number, lng: number, updateMap = true): void {
    this.lat = lat;
    this.lng = lng;
    this.draft.location_point = {
      type: 'Point',
      coordinates: [lng, lat],
    };
    this.locationError = null;
    this.manuallyEditedFields.add('location');
    this.markDirty();

    if (this.map && (window as any).L) {
      const L = (window as any).L;
      const vamoIcon = L.divIcon({
        className: 'custom-vamo-pin-wrap',
        html: `<div class="vamo-pin-bubble"><svg width="28" height="34" viewBox="0 0 24 30" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M12 0C5.37 0 0 5.37 0 12C0 21 12 30 12 30C12 30 24 21 24 12C24 5.37 18.63 0 12 0Z" fill="#6366f1"/>
          <circle cx="12" cy="11" r="5" fill="#ffffff"/>
          <circle cx="12" cy="11" r="2.5" fill="#6366f1"/>
        </svg></div>`,
        iconSize: [28, 34],
        iconAnchor: [14, 34],
      });

      if (this.marker) {
        this.marker.setLatLng([lat, lng]);
      } else {
        this.marker = L.marker([lat, lng], { icon: vamoIcon, draggable: true }).addTo(this.map);
        this.marker.on('dragend', () => {
          const pos = this.marker.getLatLng();
          this.setCoordinates(parseFloat(pos.lat.toFixed(6)), parseFloat(pos.lng.toFixed(6)), false);
        });
      }

      if (updateMap) {
        this.map.setView([lat, lng], Math.max(this.map.getZoom(), 14));
      }
    }

    this.cdr.markForCheck();
  }

  useBusinessLocation(): void {
    if (this.providerLat !== null && this.providerLng !== null) {
      this.setCoordinates(this.providerLat, this.providerLng, true);
      if (this.providerAddress) {
        this.draft.address = this.providerAddress;
      }
      this.alternativeVenueNotice = null;
      this.manuallyEditedFields.delete('location');
      this.manuallyEditedFields.delete('address');
    }
  }

  detectCurrentLocation(): void {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.locationError = this.i18n.t('PORTAL.EVENT_EDITOR.VALIDATION.GEO_NOT_SUPPORTED');
      return;
    }

    this.detectingLocation = true;
    this.locationError = null;

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.detectingLocation = false;
        const lat = parseFloat(pos.coords.latitude.toFixed(6));
        const lng = parseFloat(pos.coords.longitude.toFixed(6));
        this.setCoordinates(lat, lng, true);
        this.cdr.markForCheck();
      },
      (err) => {
        this.detectingLocation = false;
        console.warn('[ListingEditor] Geolocation error code:', err?.code);
        this.locationError = this.i18n.t('PORTAL.EVENT_EDITOR.VALIDATION.GEO_FAILED');
        this.cdr.markForCheck();
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  }

  clearLocation(): void {
    this.lat = null;
    this.lng = null;
    this.draft.location_point = null;
    if (this.marker) {
      this.marker.remove();
      this.marker = null;
    }
    this.manuallyEditedFields.add('location');
    this.markDirty();
    this.cdr.markForCheck();
  }

  focusMap(): void {
    if (this.map) {
      this.map.invalidateSize();
    }
  }

  onCoordChange(): void {
    this.markDirty();
    if (this.lat !== null && this.lng !== null) {
      this.setCoordinates(Number(this.lat), Number(this.lng), true);
    } else {
      this.clearLocation();
    }
  }

  getGoogleMapsUrl(): string {
    if (this.lat && this.lng) {
      return `https://www.google.com/maps/search/?api=1&query=${this.lat},${this.lng}`;
    }
    return '#';
  }

  setPricingModel(model: 'free' | 'paid' | 'contact'): void {
    this.quickPostPricingUnselected = false;
    if (model === 'free') {
      this.draft.isFree = true;
      this.draft.contactForPrice = false;
      this.draft.price = 0;
    } else if (model === 'paid') {
      this.draft.isFree = false;
      this.draft.contactForPrice = false;
      if (!this.draft.price_unit) {
        this.draft.price_unit = 'per_person';
      }
    } else {
      this.draft.isFree = false;
      this.draft.contactForPrice = true;
      this.draft.price = 0;
    }
    this.manuallyEditedFields.add('pricing');
    this.clearQuickPostAttention('pricing');
    this.markDirty();
  }

  setPriceUnit(unit: PriceUnit): void {
    if (this.isPastEvent) return;
    this.draft.price_unit = unit;
    this.manuallyEditedFields.add('pricing');
    this.clearQuickPostAttention('priceUnit');
    this.markDirty();
  }

  togglePromotion(): void {
    this.draft.hasPromotion = !this.draft.hasPromotion;
    if (!this.draft.hasPromotion) {
      this.draft.promoText = null;
    }
    this.markDirty();
  }

  onDropzoneKeydown(event: Event, input: HTMLInputElement): void {
    if (this.isPastEvent || this.submitting) return;
    event.preventDefault();
    input.click();
  }

  onPhotoDragEnter(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.isPastEvent || this.submitting || !isFileDragEvent(event)) return;
    this.photoDragDepth++;
    this.isPhotoDragOver = true;
    this.cdr.markForCheck();
  }

  onPhotoDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.isPastEvent || this.submitting || !isFileDragEvent(event)) return;
    if (event.dataTransfer) {
      try {
        event.dataTransfer.dropEffect = 'copy';
      } catch {}
    }
    if (!this.isPhotoDragOver) {
      this.photoDragDepth = Math.max(this.photoDragDepth, 1);
      this.isPhotoDragOver = true;
      this.cdr.markForCheck();
    }
  }

  onPhotoDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.photoDragDepth > 0) {
      this.photoDragDepth--;
    }
    if (this.photoDragDepth === 0 && this.isPhotoDragOver) {
      this.isPhotoDragOver = false;
      this.cdr.markForCheck();
    }
  }

  onPhotoDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.photoDragDepth = 0;
    this.isPhotoDragOver = false;
    if (this.isPastEvent || this.submitting || !isFileDragEvent(event)) {
      this.cdr.markForCheck();
      return;
    }
    const files = extractDroppedFiles(event);
    if (!files.length) {
      this.cdr.markForCheck();
      return;
    }
    void this.handleSelectedFiles(files);
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const files = Array.from(input?.files || []);
    if (input && typeof input.value === 'string') {
      input.value = '';
    }
    if (!files.length) return;
    void this.handleSelectedFiles(files);
  }

  async handleSelectedFiles(files: File[]): Promise<void> {
    if (this.isPastEvent || this.submitting || !files.length) return;

    const validation = validateImageUploadFiles(files, { allowSvg: false });
    if (!validation.valid) {
      this.errorMessage = validation.errorReason === 'file_too_large'
        ? this.i18n.t('PORTAL.EVENT_EDITOR.VALIDATION.FILE_TOO_LARGE')
        : this.i18n.t('PORTAL.EVENT_EDITOR.VALIDATION.INVALID_FILE_TYPE');
      this.cdr.markForCheck();
      return;
    }

    this.errorMessage = null;
    for (let i = 0; i < files.length; i++) {
      const original = files[i];
      const result = await this.editImageWithModal(original, undefined, i + 1, files.length);
      if (!result) continue;
      const previewUrl = URL.createObjectURL(result.file);
      this._galleryItems.push({
        key: `new-${++this.nextGalleryKeySeq}`,
        kind: 'new',
        file: result.file,
        original,
        fit: result.mode,
        url: previewUrl,
      });
      this.syncArraysFromGallery();
      this.markDirty();
      this.cdr.markForCheck();
    }
  }

  /** Re-open the image editor for a pending (not yet uploaded) local photo, preserving its gallery position. */
  async editGalleryItem(index: number): Promise<void> {
    if (this.isPastEvent || this.submitting) return;
    const item = this._galleryItems[index];
    if (!item || item.kind !== 'new' || !item.original) return;

    const result = await this.editImageWithModal(item.original, item.fit);
    if (!result) return;

    const nextUrl = URL.createObjectURL(result.file);
    const previousUrl = item.url;
    if (this.selectedPreviewImageUrl === previousUrl) {
      this.selectedPreviewImageUrl = nextUrl;
    }
    if (previousUrl && previousUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(previousUrl);
      } catch {}
    }
    const next = [...this._galleryItems];
    next[index] = {
      ...item,
      file: result.file,
      fit: result.mode,
      url: nextUrl,
    };
    this._galleryItems = next;
    this.syncArraysFromGallery();
    this.markDirty();
    this.cdr.markForCheck();
  }

  protected editImageWithModal(
    file: File,
    initialMode?: ImageEditorMode,
    queueIndex?: number,
    queueTotal?: number
  ): Promise<ImageEditorResult | null> {
    return new Promise((resolve) => {
      this.activeImageEditor = {
        file,
        initialMode,
        queueIndex,
        queueTotal,
        resolve,
      };
      this.cdr.markForCheck();
    });
  }

  onImageEditorApplied(result: ImageEditorResult): void {
    const active = this.activeImageEditor;
    this.activeImageEditor = null;
    try { this.cdr.detectChanges(); } catch { this.cdr.markForCheck(); }
    active?.resolve(result);
  }

  onImageEditorCancelled(): void {
    const active = this.activeImageEditor;
    this.activeImageEditor = null;
    try { this.cdr.detectChanges(); } catch { this.cdr.markForCheck(); }
    active?.resolve(null);
  }

  private syncArraysFromGallery(): void {
    this._existingImages = this._galleryItems
      .filter((g) => g.kind === 'existing' && g.junctionId != null)
      .map((g) => ({ junctionId: g.junctionId!, url: g.url }));
    this._selectedNewFiles = this._galleryItems
      .filter((g) => g.kind === 'new' && g.file)
      .map((g) => g.file!);
    this._newFilePreviews = this._galleryItems
      .filter((g) => g.kind === 'new')
      .map((g) => g.url);
  }

  trackByGalleryKey(_index: number, item: EditorGalleryItem): string {
    return item.key;
  }

  getGalleryItemAriaLabel(index: number): string {
    const key = index === 0
      ? 'PORTAL.EVENT_EDITOR.PHOTO_CARD_COVER_ARIA'
      : 'PORTAL.EVENT_EDITOR.PHOTO_CARD_ARIA';
    return this.i18n.t(key, { position: index + 1, total: this._galleryItems.length });
  }

  moveGalleryItem(fromIndex: number, toIndex: number, focusMovedCard = false): void {
    if (this.isPastEvent || this.submitting) return;
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= this._galleryItems.length ||
      toIndex >= this._galleryItems.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const next = [...this._galleryItems];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    this._galleryItems = next;
    this.syncArraysFromGallery();
    this.imageOrderModified = true;
    this.selectedPreviewImageUrl = null;
    this.markDirty();
    this.cdr.markForCheck();

    if (focusMovedCard && typeof document !== 'undefined') {
      setTimeout(() => {
        const card = document.querySelector(`.photo-preview-card[data-gallery-index="${toIndex}"]`) as HTMLElement | null;
        card?.focus();
      }, 0);
    }
  }

  onGalleryItemKeydown(event: KeyboardEvent, index: number, item: EditorGalleryItem): void {
    if (this.isPastEvent || this.submitting) return;
    const target = event.target as HTMLElement | null;
    if (target && target.tagName === 'BUTTON') return;

    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.moveGalleryItem(index, index - 1, true);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      this.moveGalleryItem(index, index + 1, true);
    } else if (event.key === 'Home' && index > 0) {
      event.preventDefault();
      this.moveGalleryItem(index, 0, true);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.selectPreviewImage(item.url);
    }
  }

  onGalleryItemDragStart(event: DragEvent, index: number): void {
    if (this.isPastEvent || this.submitting || this._galleryItems.length <= 1) {
      event.preventDefault();
      return;
    }
    this.draggingGalleryIndex = index;
    this.dragOverGalleryIndex = index;
    if (event.dataTransfer) {
      try {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('application/x-vamo-gallery-index', String(index));
      } catch {}
    }
    this.cdr.markForCheck();
  }

  onGalleryItemDragOver(event: DragEvent, index: number): void {
    if (this.draggingGalleryIndex === null || isFileDragEvent(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      try {
        event.dataTransfer.dropEffect = 'move';
      } catch {}
    }
    if (this.dragOverGalleryIndex !== index) {
      this.dragOverGalleryIndex = index;
      this.cdr.markForCheck();
    }
  }

  onGalleryItemDrop(event: DragEvent, targetIndex: number): void {
    if (this.draggingGalleryIndex === null || isFileDragEvent(event)) return;
    event.preventDefault();
    event.stopPropagation();
    const fromIndex = this.draggingGalleryIndex;
    this.draggingGalleryIndex = null;
    this.dragOverGalleryIndex = null;
    this.cdr.markForCheck();
    this.moveGalleryItem(fromIndex, targetIndex);
  }

  onGalleryItemDragEnd(): void {
    if (this.draggingGalleryIndex !== null || this.dragOverGalleryIndex !== null) {
      this.draggingGalleryIndex = null;
      this.dragOverGalleryIndex = null;
      this.cdr.markForCheck();
    }
  }

  onGalleryTouchStart(event: TouchEvent, index: number): void {
    if (this.isPastEvent || this.submitting || this._galleryItems.length <= 1) return;
    const target = event.target as HTMLElement | null;
    if (target && target.closest('button')) return;
    const touch = event.touches?.[0];
    if (!touch) return;
    this.touchStartX = touch.clientX;
    this.touchStartY = touch.clientY;
    if (this.touchDragTimer) clearTimeout(this.touchDragTimer);
    this.touchDragTimer = setTimeout(() => {
      this.touchDragActive = true;
      this.draggingGalleryIndex = index;
      this.dragOverGalleryIndex = index;
      this.cdr.markForCheck();
    }, 180);
  }

  onGalleryTouchMove(event: TouchEvent): void {
    const touch = event.touches?.[0];
    if (!touch) return;
    if (!this.touchDragActive) {
      if (
        this.touchDragTimer &&
        (Math.abs(touch.clientX - this.touchStartX) > 10 || Math.abs(touch.clientY - this.touchStartY) > 10)
      ) {
        clearTimeout(this.touchDragTimer);
        this.touchDragTimer = null;
      }
      return;
    }
    if (event.cancelable) event.preventDefault();
    if (typeof document !== 'undefined' && typeof document.elementFromPoint === 'function') {
      const el = document.elementFromPoint(touch.clientX, touch.clientY);
      const card = el?.closest?.('[data-gallery-index]') as HTMLElement | null;
      if (card) {
        const overIdx = Number(card.getAttribute('data-gallery-index'));
        if (Number.isInteger(overIdx) && overIdx !== this.dragOverGalleryIndex) {
          this.dragOverGalleryIndex = overIdx;
          this.cdr.markForCheck();
        }
      }
    }
  }

  onGalleryTouchEnd(): void {
    if (this.touchDragTimer) {
      clearTimeout(this.touchDragTimer);
      this.touchDragTimer = null;
    }
    if (this.touchDragActive && this.draggingGalleryIndex !== null && this.dragOverGalleryIndex !== null) {
      const fromIdx = this.draggingGalleryIndex;
      const toIdx = this.dragOverGalleryIndex;
      this.touchDragActive = false;
      this.draggingGalleryIndex = null;
      this.dragOverGalleryIndex = null;
      this.cdr.markForCheck();
      this.moveGalleryItem(fromIdx, toIdx);
      return;
    }
    if (this.touchDragActive || this.draggingGalleryIndex !== null || this.dragOverGalleryIndex !== null) {
      this.touchDragActive = false;
      this.draggingGalleryIndex = null;
      this.dragOverGalleryIndex = null;
      this.cdr.markForCheck();
    }
  }

  onGalleryTouchCancel(): void {
    if (this.touchDragTimer) {
      clearTimeout(this.touchDragTimer);
      this.touchDragTimer = null;
    }
    this.touchDragActive = false;
    this.draggingGalleryIndex = null;
    this.dragOverGalleryIndex = null;
    this.cdr.markForCheck();
  }

  removeGalleryItem(index: number): void {
    const item = this._galleryItems[index];
    if (!item) return;
    if (item.kind === 'existing' && item.junctionId != null) {
      this.removedImageJunctionIds.push(item.junctionId);
    } else if (item.kind === 'new' && item.url) {
      try {
        URL.revokeObjectURL(item.url);
      } catch {}
    }
    this._galleryItems.splice(index, 1);
    this.syncArraysFromGallery();
    if (this.selectedPreviewImageUrl === item.url) {
      this.selectedPreviewImageUrl = null;
    }
    this.markDirty();
    this.cdr.markForCheck();
  }

  removeNewFile(index: number): void {
    const targetUrl = this._newFilePreviews[index];
    const galleryIdx = this._galleryItems.findIndex((g) => g.kind === 'new' && g.url === targetUrl);
    if (galleryIdx >= 0) {
      this.removeGalleryItem(galleryIdx);
    }
  }

  removeExistingImage(img: ExistingImage): void {
    const galleryIdx = this._galleryItems.findIndex(
      (g) => g.kind === 'existing' && g.junctionId === img.junctionId
    );
    if (galleryIdx >= 0) {
      this.removeGalleryItem(galleryIdx);
    } else {
      this.removedImageJunctionIds.push(img.junctionId);
      this.existingImages = this._existingImages.filter((i) => i.junctionId !== img.junctionId);
      if (this.selectedPreviewImageUrl === img.url) {
        this.selectedPreviewImageUrl = null;
      }
      this.markDirty();
    }
  }

  getOrderedEventImages(): OrderedEventImage[] {
    return this._galleryItems.map((g) => ({
      ...(g.junctionId != null ? { junctionId: g.junctionId } : {}),
      ...(g.file ? { file: g.file } : {}),
      url: g.url,
    }));
  }

  validateForm(forPublish: boolean): boolean {
    this.errorMessage = null;

    if (this.isPastEvent) {
      this.errorMessage = this.i18n.t('PORTAL.LISTINGS.ERRORS.PAST_EVENT_NO_EDIT');
      return false;
    }

    if (!this.draft.name?.trim()) {
      this.errorMessage = this.i18n.t('PORTAL.EVENT_EDITOR.VALIDATION.NAME_REQUIRED');
      return false;
    }

    if (!this.validateCurrentSchedule(forPublish)) {
      const key = Object.values(this.scheduleErrors).find(Boolean);
      if (key) this.errorMessage = this.i18n.t(key);
      return false;
    }

    // For drafts, category, description, and images are not required
    if (!forPublish) {
      return true;
    }

    if (!this.draft.category) {
      this.errorMessage = this.i18n.t('PORTAL.EVENT_EDITOR.VALIDATION.CATEGORY_REQUIRED');
      return false;
    }

    if (!this.draft.description?.trim() || this.draft.description.trim().length < 10) {
      this.errorMessage = this.i18n.t('PORTAL.EVENT_EDITOR.VALIDATION.DESC_MIN');
      return false;
    }

    if (this.quickPostPricingUnselected) {
      this.errorMessage = this.qpText('pricingMissing');
      this.scrollToElementId('qp-field-pricing');
      return false;
    }

    const isAllDay = Boolean(this.draft.allDay);
    const isOpenEnd = !isAllDay && Boolean(this.draft.openEnd);
    const validation = validateEventForPublish({
      ...this.draft,
      allDay: isAllDay,
      openEnd: isOpenEnd,
      from: isAllDay ? null : (this.draft.from || null),
      to: (isAllDay || isOpenEnd) ? null : (this.draft.to || null),
      endDate: this.multiDay ? (this.draft.endDate || null) : null,
    }, {
      originalEvent: this.isEditMode ? this.originalEvent : undefined,
      hasImages: this.existingImages.length > 0 || this.selectedNewFiles.length > 0,
      areaIds: this.selectedAreaId ? [this.selectedAreaId] : [],
      todayStr: this.businessService.drTodayStr(),
      currentTimeStr:
        typeof (this.businessService as any).drCurrentTimeStr === 'function'
          ? (this.businessService as any).drCurrentTimeStr()
          : '00:00',
    });
    if (!validation.valid) {
      this.errorMessage = this.i18n.t(validation.messageKey);
      return false;
    }

    return true;
  }

  async saveDraft(): Promise<void> {
    if (!this.validateForm(false)) return;
    await this.executeSave('draft');
  }

  async publishListing(): Promise<void> {
    if (this.isManagerRestricted) {
      this.errorMessage = this.i18n.t('PORTAL.LOCATIONS.MANAGER_NO_PUBLISH');
      this.cdr.markForCheck();
      return;
    }
    if (this.requiresPostForConfirmation && !this.postForConfirmed) {
      this.errorMessage = this.i18n.t('PORTAL.LOCATIONS.POST_FOR_CONFIRM_REQUIRED');
      this.scrollToElementId('post-for-selector');
      this.cdr.markForCheck();
      return;
    }
    if (!this.validateForm(true)) return;
    if (this.quickPostApplied && !this.quickPostReviewConfirmed) {
      this.errorMessage = this.qpText('finalReviewRequired');
      this.scrollToElementId('qp-final-review');
      this.cdr.markForCheck();
      return;
    }
    if (typeof (this.publishingAccess as any).runSerializedPublish === 'function') {
      await this.publishingAccess.runSerializedPublish(() => this.executeSave('published'));
    } else {
      await this.executeSave('published');
    }
  }

  private async executeSave(status: 'draft' | 'published'): Promise<void> {
    if (this.submitting) return;
    if (this.isPastEvent) {
      this.errorMessage = this.i18n.t('PORTAL.LISTINGS.ERRORS.PAST_EVENT_NO_EDIT');
      return;
    }

    const user = this.authService.currentUser;
    const providerId = user?.provider_link?.id;
    if (!providerId) {
      this.errorMessage = this.i18n.t('PORTAL.EVENT_EDITOR.VALIDATION.NO_PROVIDER');
      return;
    }

    this.submitting = true;
    this.saveTargetStatus = status;
    this.cdr.markForCheck();

    try {
      let alreadyPublished = false;
      if (this.isEditMode && this.eventId) {
        // Guard direct editor route: re-check ownership and past status before update
        const fresh = await this.businessService.getEventById(this.eventId);
        const freshProviderId =
          typeof (fresh as any).provider === 'string'
            ? (fresh as any).provider
            : (fresh as any).provider?.id;
        if (freshProviderId && freshProviderId !== providerId) {
          this.errorMessage = this.customerErrorService.toCustomerMessage(
            { status: 403, message: 'Forbidden' },
            'save',
          );
          this.submitting = false;
          this.cdr.markForCheck();
          return;
        }
        alreadyPublished = fresh.status === 'published';
        if (fresh.status !== 'draft' && isEventPast(fresh, this.businessService)) {
          this.isPastEvent = true;
          this.datesLocked = true;
          this.errorMessage = this.i18n.t('PORTAL.LISTINGS.ERRORS.PAST_EVENT_NO_EDIT');
          this.submitting = false;
          this.cdr.markForCheck();
          return;
        }
      }

      // Revalidate all fields against the current DR clock right before write.
      if (!this.validateForm(status === 'published')) {
        this.submitting = false;
        this.cdr.markForCheck();
        return;
      }

      let billingReason: 'subscription' | 'quota' | null = null;
      let addonExpiry: string | null | undefined;
      if (status === 'published' && !alreadyPublished) {
        const access = await this.publishingAccess.check(user.email || '', providerId);
        if (!access.allowed) {
          if (access.reason === 'manager_restricted') {
            this.errorMessage = this.i18n.t('PORTAL.LOCATIONS.MANAGER_NO_PUBLISH');
            this.submitting = false;
            this.cdr.markForCheck();
            return;
          }
          // Match VAMO: retain the complete first post as a draft before checkout.
          billingReason = access.reason;
          status = 'draft';
        } else {
          addonExpiry = access.usesAddonSlot
            ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
            : null;
        }
      }

      const normalizedDesc = typeof this.draft.description === 'string'
        ? normalizeEventDescription(this.draft.description)
        : (this.draft.description ?? undefined);
      this.draft.description = normalizedDesc ?? '';

      const isAllDay = Boolean(this.draft.allDay);
      const isOpenEnd = !isAllDay && Boolean(this.draft.openEnd);
      const payload: Partial<VamoEvent> = {
        name: this.draft.name ?? undefined,
        category: this.draft.category ?? undefined,
        description: normalizedDesc,
        mode: this.draft.mode!,
        status,
        ...(addonExpiry !== undefined ? { addon_expires_at: addonExpiry } : {}),
        startDate: this.draft.startDate || null,
        endDate: this.multiDay ? (this.draft.endDate || null) : null,
        allDay: isAllDay,
        openEnd: isOpenEnd,
        from: isAllDay ? null : (this.draft.from || null),
        to: (isAllDay || isOpenEnd) ? null : (this.draft.to || null),
        recurring: this.draft.mode === 'recurring' ? this.draft.recurring : { days: [] },
        ...(this.isEditMode ? {} : {
          promotionStart: this.draft.promotionStart || new Date().toISOString(),
        }),
        isFree: this.draft.isFree,
        contactForPrice: this.draft.contactForPrice,
        price: this.draft.price,
        currency: this.draft.isFree ? undefined : this.draft.currency,
        price_unit: (this.draft.isFree || this.draft.contactForPrice)
          ? null
          : (this.draft.price_unit ?? 'per_person'),
        hasPromotion: this.draft.hasPromotion,
        promoText: this.draft.promoText,
        address: this.draft.address ?? null,
        location_point: this.lat !== null && this.lng !== null
          ? { type: 'Point', coordinates: [Number(this.lng), Number(this.lat)] }
          : null,
      };

      const areaIds = this.selectedAreaId ? [this.selectedAreaId] : [];

      const shouldPassOrderedImages =
        this.imageOrderModified ||
        (this.isEditMode
          ? (this._galleryItems.length > 1 &&
              (this._selectedNewFiles.length > 0 || this.removedImageJunctionIds.length > 0))
          : this._selectedNewFiles.length > 1);
      const orderedImagesArg = shouldPassOrderedImages ? this.getOrderedEventImages() : undefined;

      let saved: VamoEvent;
      if (this.isEditMode && this.eventId) {
        saved = orderedImagesArg !== undefined
          ? await this.businessService.updateEvent(
              this.eventId,
              payload,
              this.selectedNewFiles,
              this.removedImageJunctionIds,
              areaIds,
              this.existingAreaJunctionIds,
              this.originalEvent || undefined,
              orderedImagesArg
            )
          : await this.businessService.updateEvent(
              this.eventId,
              payload,
              this.selectedNewFiles,
              this.removedImageJunctionIds,
              areaIds,
              this.existingAreaJunctionIds,
              this.originalEvent || undefined
            );
      } else {
        saved = orderedImagesArg !== undefined
          ? await this.businessService.createEvent(
              payload,
              this.selectedNewFiles,
              areaIds,
              orderedImagesArg
            )
          : await this.businessService.createEvent(
              payload,
              this.selectedNewFiles,
              areaIds
            );
      }

      this.eventId = saved.id;
      this.isEditMode = true;
      this.isDraft = status === 'draft';
      this.originalEvent = saved;
      if (Array.isArray(saved.images) && saved.images.length > 0) {
        this._selectedNewFiles = [];
        this._newFilePreviews = [];
        this._galleryItems = [];
        this.removedImageJunctionIds = [];
        this.existingImages = saved.images
          .map((img: any) => {
            const fileId = typeof img.directus_files_id === 'string'
              ? img.directus_files_id
              : img.directus_files_id?.id;
            return fileId ? { junctionId: img.id, url: this.businessService.getAssetUrl(fileId) } : null;
          })
          .filter(Boolean) as ExistingImage[];
      }
      this.imageOrderModified = false;
      this.isDirty = false;
      this.clearDraftRecovery();
      if (billingReason) {
        await this.router.navigate(['/app/billing'], {
          queryParams: { returnEventId: this.eventId, reason: billingReason },
        });
      } else {
        await this.router.navigate(['/app/listings']);
      }
    } catch (err: any) {
      this.errorMessage = this.customerErrorService.toCustomerMessage(err, 'save');
    } finally {
      this.submitting = false;
      this.cdr.markForCheck();
    }
  }

  onPromotePost(): void {
    if (!this.canPromotePost) return;
    if (this.isDirty) {
      this.pendingExitTarget = 'promotions';
      this.showCancelConfirmModal = true;
    } else {
      this.router.navigate(['/app/promotions'], { queryParams: { eventId: this.eventId } });
    }
  }

  onCancel(): void {
    if (this.isDirty) {
      this.pendingExitTarget = 'listings';
      this.showCancelConfirmModal = true;
    } else {
      this.router.navigate(['/app/listings']);
    }
  }

  confirmDiscardAndExit(): void {
    const target = this.pendingExitTarget;
    const targetEventId = this.eventId;
    this.showCancelConfirmModal = false;
    this.pendingExitTarget = 'listings';
    this.isDirty = false;
    this.clearDraftRecovery();
    if (target === 'promotions' && targetEventId) {
      this.router.navigate(['/app/promotions'], { queryParams: { eventId: targetEventId } });
    } else {
      this.router.navigate(['/app/listings']);
    }
  }

  getPublicEventLink(): string {
    return getPublicEventUrl(this.eventId);
  }

  // Preview formatting helpers
  getCategoryLabel(categoryKey?: string): string {
    if (!categoryKey) return this.i18n.t('CATEGORIES.OTHER');
    const key = 'CATEGORIES.' + categoryKey.toUpperCase();
    const translated = this.i18n.t(key);
    if (translated && !translated.startsWith('CATEGORIES.')) {
      return translated;
    }
    const found = this.categories.find((c) => c.value === categoryKey);
    return found ? found.label : (categoryKey || 'General');
  }

  getCategoryEmoji(categoryKey?: string): string {
    const found = this.categories.find((c) => c.value === categoryKey);
    return found ? found.emoji : '📌';
  }

  getCategoryIcon(categoryKey?: string): string {
    const found = this.categories.find((c) => c.value === categoryKey);
    return found ? found.icon : '/assets/category-icons/other.png';
  }

  setPreviewPlacement(mode: 'event_details' | 'whats_hot' | 'main_banner'): void {
    this.previewPlacement = mode;
    const screenEl = this.phoneScreenEl?.nativeElement;
    if (screenEl) {
      screenEl.scrollTop = 0;
    }
    this.cdr.markForCheck();
    setTimeout(() => this.updatePhonePreviewScale(), 0);
  }

  hasActualBannerPlacement(): boolean {
    return Boolean(this.originalEvent?.is_main_banner || this.draft?.is_main_banner);
  }

  hasActualWhatsHotPlacement(): boolean {
    return Boolean(this.originalEvent?.is_whats_hot || this.draft?.is_whats_hot);
  }

  getSelectedAreaName(): string {
    const found = this.availableAreas.find((a) => a.id === this.selectedAreaId);
    return found?.name || 'Las Terrenas';
  }

  selectPreviewImage(url: string): void {
    if (!url) return;
    this.selectedPreviewImageUrl = url;
    this.cdr.markForCheck();
  }

  hasPreviewImage(): boolean {
    return this._galleryItems.length > 0;
  }

  isPreviewImageSelected(url: string): boolean {
    return this.hasPreviewImage() && this.getPreviewImageUrl() === url;
  }

  getPreviewImageUrl(): string {
    if (this.selectedPreviewImageUrl) {
      const matchesGallery = this._galleryItems.some((g) => g.url === this.selectedPreviewImageUrl);
      if (matchesGallery) {
        return this.selectedPreviewImageUrl;
      }
    }
    if (this._galleryItems.length > 0) {
      return this._galleryItems[0].url;
    }
    return '/assets/placeholder.png';
  }

  initPreviewResizeObserver(): void {
    if (this.previewResizeObserver || typeof window === 'undefined' || typeof ResizeObserver === 'undefined') {
      return;
    }
    const stageEl = this.phonePreviewStage?.nativeElement;
    if (!stageEl) return;
    this.lastObservedStageWidth = stageEl.clientWidth || 0;
    this.previewResizeObserver = new ResizeObserver(() => {
      const currentWidth = stageEl.clientWidth || 0;
      if (currentWidth !== this.lastObservedStageWidth) {
        this.lastObservedStageWidth = currentWidth;
        this.updatePhonePreviewScale();
      }
    });
    this.previewResizeObserver.observe(stageEl);
  }

  updatePhonePreviewScale(overrideStageWidth?: number, overrideAvailableHeight?: number): void {
    const stageEl = this.phonePreviewStage?.nativeElement;
    const measuredWidth = typeof overrideStageWidth === 'number'
      ? overrideStageWidth
      : (stageEl?.clientWidth || 0);

    const widthScale = measuredWidth > 0
      ? measuredWidth / this.simulatedPhoneFrameWidth
      : 1;

    let heightScale = 1;
    if (typeof overrideAvailableHeight === 'number' && overrideAvailableHeight > 0) {
      heightScale = overrideAvailableHeight / this.simulatedPhoneFrameHeight;
    } else if (
      typeof overrideStageWidth !== 'number' &&
      typeof window !== 'undefined' &&
      window.innerWidth > 1024 &&
      window.innerHeight > 0 &&
      measuredWidth > 0
    ) {
      const cardEl = stageEl?.closest('.preview-card-sticky') as HTMLElement | null;
      const shellContentEl = stageEl?.closest('.shell-content') as HTMLElement | null;
      const nonStageChrome = (cardEl && stageEl && cardEl.offsetHeight > stageEl.offsetHeight)
        ? (cardEl.offsetHeight - stageEl.offsetHeight)
        : 168;

      let topOffset = 160;
      if (cardEl) {
        const rect = cardEl.getBoundingClientRect();
        if (rect.height > 0) {
          const scrollTop = shellContentEl ? shellContentEl.scrollTop : (window.scrollY || 0);
          const initialTop = rect.top + scrollTop;
          topOffset = Math.min(200, Math.max(24, initialTop));
        }
      }

      const bottomMargin = 16;
      const availableHeight = Math.max(260, window.innerHeight - topOffset - bottomMargin - nonStageChrome);
      heightScale = availableHeight / this.simulatedPhoneFrameHeight;
    }

    const rawScale = Math.min(1, widthScale, heightScale);
    const nextScale = Number(Math.max(0.45, rawScale).toFixed(4));

    if (nextScale < 1) {
      this.phoneScale = nextScale;
      this.phoneStageWidthPx = Math.ceil(this.simulatedPhoneFrameWidth * nextScale);
      this.phoneStageHeightPx = Math.ceil(this.simulatedPhoneFrameHeight * nextScale);
    } else {
      this.phoneScale = 1;
      this.phoneStageWidthPx = this.simulatedPhoneFrameWidth;
      this.phoneStageHeightPx = this.simulatedPhoneFrameHeight;
    }
    this.cdr.markForCheck();
  }

  formatPreviewPrice(): string {
    if (this.quickPostPricingUnselected) return this.qpText('pricingUnselectedPreview');
    if (this.draft.isFree) return this.i18n.t('PORTAL.LISTINGS.FREE');
    if (this.draft.contactForPrice) return this.i18n.t('PORTAL.LISTINGS.CONTACT_FOR_PRICE');
    if (this.draft.price) {
      const suffix = formatEventPriceUnitSuffix(this.draft.price_unit, this.i18n);
      return `${this.draft.currency || 'USD'} $${Number(this.draft.price).toFixed(2)}${suffix}`;
    }
    return this.i18n.t('PORTAL.LISTINGS.FREE');
  }

  formatEventDetailsPrice(): string {
    if (this.quickPostPricingUnselected) return this.qpText('pricingUnselectedPreview');
    if (this.draft.isFree) return this.i18n.t('EVENTS.PRICING.FREE');
    if (this.draft.contactForPrice) return this.i18n.t('EVENTS.PRICING.CONTACT');
    if (this.draft.price && Number(this.draft.price) > 0) {
      const symbol = this.draft.currency === 'DOP' ? 'RD$' : '$';
      const suffix = formatEventPriceUnitSuffix(this.draft.price_unit, this.i18n);
      return `${symbol}${Number(this.draft.price).toFixed(2)}${suffix}`;
    }
    return this.i18n.t('EVENTS.PRICING.FREE');
  }

  formatEventDetailsDate(): string {
    if (!this.draft.startDate) return this.i18n.t('PORTAL.LISTINGS.DATE_TBA');
    const locale = this.i18n.dateLocale();
    try {
      if (this.multiDay && this.draft.endDate) {
        const start = parseLocalDate(this.draft.startDate).toLocaleDateString(locale, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        });
        const end = parseLocalDate(this.draft.endDate).toLocaleDateString(locale, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });
        return `${start} → ${end}`;
      }
      return parseLocalDate(this.draft.startDate).toLocaleDateString(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return this.draft.startDate;
    }
  }

  formatEventDetailsTime(): string {
    if (this.draft.allDay) return this.i18n.t('EVENTS.ALL_DAY');
    if (!this.draft.from) return '';
    if (this.draft.openEnd || !this.draft.to) {
      return `${this.draft.from} – ${this.i18n.t('EVENTS.OPEN_END')}`;
    }
    return `${this.draft.from} – ${this.draft.to}`;
  }

  formatHomeCardMeta(): string {
    let datePart = '';
    if (this.draft.mode === 'recurring') {
      const days = (this.draft.recurring as any)?.days;
      if (Array.isArray(days) && days.length > 0) {
        datePart = days.map((d: string) => {
          const shortKey = 'EVENTS.RECURRING.DAYS.' + d.toLowerCase();
          const translatedShort = this.i18n.t(shortKey);
          if (translatedShort && !translatedShort.startsWith('EVENTS.')) {
            return translatedShort;
          }
          return d.charAt(0).toUpperCase() + d.slice(1);
        }).join(', ');
      } else {
        datePart = this.i18n.t('PORTAL.LISTINGS.MODE_RECURRING');
      }
    } else if (!this.draft.startDate) {
      datePart = this.i18n.t('PORTAL.LISTINGS.DATE_TBA');
    } else {
      try {
        datePart = parseLocalDate(this.draft.startDate).toLocaleDateString(this.i18n.dateLocale(), {
          month: 'short',
          day: 'numeric',
        });
      } catch {
        datePart = this.draft.startDate;
      }
    }

    let timePart = '';
    if (this.draft.allDay) {
      timePart = ` · ${this.i18n.t('EVENTS.ALL_DAY')}`;
    } else if (this.draft.from && !this.draft.openEnd && this.draft.to) {
      timePart = ` · ${this.draft.from} – ${this.draft.to}`;
    } else if (this.draft.from) {
      timePart = ` · ${this.draft.from}`;
    }

    return `${datePart}${timePart}`;
  }

  formatPreviewSchedule(): string {
    if (this.draft.mode === 'recurring') {
      const days = (this.draft.recurring as any)?.days;
      if (Array.isArray(days) && days.length > 0) {
        const localizedDays = days.map((d: string) => {
          const shortKey = 'EVENTS.RECURRING.DAYS.' + d.toLowerCase();
          const translatedShort = this.i18n.t(shortKey);
          if (translatedShort && !translatedShort.startsWith('EVENTS.')) {
            return translatedShort;
          }
          return d.charAt(0).toUpperCase() + d.slice(1);
        }).join(', ');
        const everyPrefix = this.i18n.t('EVENTS.RECURRING.EVERY');
        return `${everyPrefix || 'Every'} ${localizedDays}`;
      }
      return this.i18n.t('PORTAL.LISTINGS.MODE_RECURRING');
    }
    if (!this.draft.startDate) return this.i18n.t('PORTAL.LISTINGS.DATE_TBA');
    const locale = this.i18n.dateLocale();
    try {
      const start = parseLocalDate(this.draft.startDate).toLocaleDateString(locale, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      if (this.multiDay && this.draft.endDate) {
        const end = parseLocalDate(this.draft.endDate).toLocaleDateString(locale, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
        return `${start} – ${end}`;
      }
      return start;
    } catch {
      return this.draft.startDate;
    }
  }

  formatPreviewTime(): string {
    if (this.draft.allDay) return this.i18n.t('PORTAL.LISTINGS.ALL_DAY');
    if (!this.draft.from) return '';
    if (this.draft.openEnd) return `${this.draft.from} · ${this.i18n.t('PORTAL.LISTINGS.OPEN_END')}`;
    return `${this.draft.from} – ${this.draft.to || ''}`;
  }
}
