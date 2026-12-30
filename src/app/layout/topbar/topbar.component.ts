import { Component, ElementRef, EventEmitter, HostListener, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { BusinessService } from '../../core/services/business.service';
import { SubscriptionStatusService } from '../../core/services/subscription-status.service';
import { LocationsService } from '../../core/services/locations.service';
import { BusinessLocation, locationLabel } from '../../core/models/business-location.model';
import { LanguageSelectorComponent } from '../../core/i18n/language-selector.component';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

@Component({
  selector: 'app-topbar',
  standalone: true,
  imports: [CommonModule, RouterModule, LanguageSelectorComponent, TranslatePipe],
  template: `
    <header class="topbar" role="banner">
      <div class="topbar-left">
        <!-- Mobile hamburger toggle button -->
        <button
          type="button"
          class="hamburger-btn"
          (click)="toggleSidebar.emit()"
          [attr.aria-label]="'PORTAL.SHELL.OPEN_MENU' | translate"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="3" y1="12" x2="21" y2="12"></line>
            <line x1="3" y1="6" x2="21" y2="6"></line>
            <line x1="3" y1="18" x2="21" y2="18"></line>
          </svg>
        </button>

        <h1 class="page-title">{{ pageTitle | translate }}</h1>
      </div>

      <!-- Universal Location Selector / User Menu & Language Selector -->
      <div class="topbar-right" *ngIf="authService.currentUser as user">
        <app-language-selector></app-language-selector>

        <!-- Universal Location & Business Identity Pill -->
        <button
          type="button"
          class="business-pill"
          [class.is-switching]="locationsService.switching()"
          (click)="toggleDropdown()"
          [attr.aria-expanded]="dropdownOpen"
          aria-haspopup="menu"
          [attr.aria-label]="'PORTAL.SHELL.USER_MENU' | translate"
        >
          <div class="business-avatar-wrap">
            <div class="business-avatar" *ngIf="getBusinessLogoUrl(user) as logoUrl; else textAvatar">
              <img [src]="logoUrl" [alt]="user.provider_link?.name || ('PORTAL.SHELL.DEFAULT_BUSINESS_NAME' | translate)" />
            </div>
            <ng-template #textAvatar>
              <div class="business-avatar business-avatar-text">
                {{ getBusinessInitials(user) }}
              </div>
            </ng-template>
            <span
              *ngIf="locationsService.locationCount() > 1"
              class="location-count-dot"
              [attr.title]="'PORTAL.LOCATIONS.COUNT_PLURAL' | translate: { count: locationsService.locationCount() }"
            >
              {{ locationsService.locationCount() }}
            </span>
          </div>

          <div class="business-meta">
            <span class="business-name">{{ user.provider_link?.name || ('PORTAL.SHELL.DEFAULT_BUSINESS_NAME' | translate) }}</span>
            <span class="business-subline">
              <span class="business-status" [ngClass]="subStatus().statusClass">
                <span class="status-dot"></span>
                {{ subStatus().topbarStatusDisplay }}
              </span>
              <span class="location-count-badge" *ngIf="locationsService.locationCount() > 0">
                · {{ (locationsService.locationCount() === 1 ? 'PORTAL.LOCATIONS.COUNT_ONE' : 'PORTAL.LOCATIONS.COUNT_PLURAL') | translate: { count: locationsService.locationCount() } }}
              </span>
            </span>
          </div>

          <svg class="chevron-icon" [class.rotated]="dropdownOpen" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </button>

        <!-- Universal Location Switcher & Account Dropdown Menu -->
        <div class="dropdown-menu location-dropdown-menu" *ngIf="dropdownOpen" role="menu">
          <div class="dropdown-header">
            <div class="dropdown-user-name">{{ user.first_name || ('PORTAL.SHELL.DEFAULT_USER_NAME' | translate) }} {{ user.last_name || '' }}</div>
            <div class="dropdown-user-email">{{ user.email }}</div>
          </div>

          <!-- Locations Section -->
          <div class="dropdown-divider"></div>
          <div class="dropdown-section-label">
            <span>{{ 'PORTAL.LOCATIONS.SELECTOR_HEADING' | translate }}</span>
            <span class="dropdown-count-pill">{{ locationsService.locationCount() }}</span>
          </div>

          <div class="location-list" role="group" [attr.aria-label]="'PORTAL.LOCATIONS.SELECTOR_HEADING' | translate">
            <button
              *ngFor="let loc of displayLocations(user)"
              type="button"
              role="menuitemradio"
              class="dropdown-item location-option"
              [class.is-active]="isActiveLocation(loc, user)"
              [disabled]="locationsService.switching()"
              [attr.aria-checked]="isActiveLocation(loc, user)"
              (click)="selectLocation(loc, user)"
            >
              <span class="loc-mini-avatar" *ngIf="getLocationLogoUrl(loc) as locLogo; else locInitials">
                <img [src]="locLogo" [alt]="loc.name" />
              </span>
              <ng-template #locInitials>
                <span class="loc-mini-avatar loc-mini-avatar--text">{{ getInitials(loc.name) }}</span>
              </ng-template>

              <span class="loc-option-meta">
                <span class="loc-option-name">{{ formatLocationLabel(loc) }}</span>
                <span class="loc-role-tag" *ngIf="loc.role === 'manager'">
                  {{ 'PORTAL.LOCATIONS.ROLE_MANAGER' | translate }}
                </span>
              </span>

              <svg
                *ngIf="isActiveLocation(loc, user)"
                class="loc-check-icon"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.5"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            </button>
          </div>

          <a
            routerLink="/app/locations"
            (click)="dropdownOpen = false"
            class="dropdown-item"
            role="menuitem"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
              <circle cx="12" cy="10" r="3"></circle>
            </svg>
            <span>{{ 'PORTAL.LOCATIONS.MANAGE_LINK' | translate }}</span>
          </a>

          <button
            *ngIf="locationsService.canAddLocation()"
            type="button"
            role="menuitem"
            class="dropdown-item location-add-action"
            [disabled]="locationsService.switching()"
            (click)="goToAddLocation()"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="16"></line>
              <line x1="8" y1="12" x2="16" y2="12"></line>
            </svg>
            <span>{{ 'PORTAL.LOCATIONS.ADD' | translate }}</span>
          </button>

          <div class="dropdown-divider"></div>
          <a routerLink="/app/business" (click)="dropdownOpen = false" class="dropdown-item" role="menuitem">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
              <circle cx="12" cy="7" r="4"></circle>
            </svg>
            <span>{{ 'PORTAL.SHELL.NAV_PROFILE' | translate }}</span>
          </a>
          <a routerLink="/app/settings" (click)="dropdownOpen = false" class="dropdown-item" role="menuitem">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="3"></circle>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
            </svg>
            <span>{{ 'PORTAL.SHELL.NAV_SETTINGS' | translate }}</span>
          </a>
          <div class="dropdown-divider"></div>
          <button type="button" class="dropdown-item dropdown-item-danger" role="menuitem" (click)="signOut()">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
              <polyline points="16 17 21 12 16 7"></polyline>
              <line x1="21" y1="12" x2="9" y2="12"></line>
            </svg>
            <span>{{ 'PORTAL.SHELL.SIGN_OUT' | translate }}</span>
          </button>
        </div>
      </div>
    </header>

    <!-- Prominent Mobile / PWA Active Location Strip (always visible on <= 1023px) -->
    <div class="mobile-location-bar" *ngIf="authService.currentUser as user" data-testid="mobile-location-bar">
      <button
        type="button"
        class="mobile-location-trigger"
        [disabled]="locationsService.switching()"
        (click)="toggleDropdown()"
        [attr.aria-expanded]="dropdownOpen"
      >
        <svg class="mobile-loc-pin" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
          <circle cx="12" cy="10" r="3"></circle>
        </svg>
        <span class="mobile-loc-name">{{ user.provider_link?.name || ('PORTAL.SHELL.DEFAULT_BUSINESS_NAME' | translate) }}</span>
        <span class="mobile-loc-count" *ngIf="locationsService.locationCount() > 0">
          {{ (locationsService.locationCount() === 1 ? 'PORTAL.LOCATIONS.COUNT_ONE' : 'PORTAL.LOCATIONS.COUNT_PLURAL') | translate: { count: locationsService.locationCount() } }}
        </span>
        <svg class="chevron-icon" [class.rotated]="dropdownOpen" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="6 9 12 15 18 9"></polyline>
        </svg>
      </button>
      <a routerLink="/app/locations" class="mobile-loc-manage-link">
        {{ 'PORTAL.LOCATIONS.NAV_LABEL' | translate }}
      </a>
    </div>
  `,
  styles: [`
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: var(--vamo-topbar-height);
      padding: 0 28px;
      background: var(--vamo-surface);
      border-bottom: 1px solid var(--vamo-border);
      position: sticky;
      top: 0;
      z-index: 20;
    }

    .topbar-left {
      display: flex;
      align-items: center;
      gap: 16px;
      min-width: 0;
    }

    .hamburger-btn {
      display: none;
      background: transparent;
      border: 1px solid var(--vamo-border);
      color: var(--vamo-text);
      padding: 7px;
      border-radius: 8px;
      cursor: pointer;
    }

    .hamburger-btn:hover {
      color: var(--vamo-primary);
      background: var(--vamo-surface-subtle);
    }

    .page-title {
      font-size: 1.25rem;
      font-weight: 700;
      letter-spacing: -0.01em;
      color: var(--vamo-text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .topbar-right {
      display: flex;
      align-items: center;
      gap: 14px;
      position: relative;
      flex-shrink: 0;
    }

    .business-pill {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 5px 12px 5px 6px;
      border-radius: 999px;
      background: var(--vamo-surface);
      border: 1px solid var(--vamo-border);
      box-shadow: var(--vamo-shadow-sm);
      cursor: pointer;
      transition: all 0.15s ease;
      user-select: none;
      font-family: inherit;
      text-align: left;
    }

    .business-pill.is-switching {
      opacity: 0.7;
      pointer-events: none;
    }

    .business-pill:hover {
      background: var(--vamo-surface-subtle);
      border-color: var(--vamo-border-hover);
    }

    .business-avatar-wrap {
      position: relative;
      flex-shrink: 0;
    }

    .business-avatar {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      overflow: hidden;
      background: var(--vamo-surface-subtle);
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .business-avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .business-avatar-text {
      background: var(--vamo-gradient-brand);
      color: #ffffff;
      font-weight: 700;
      font-size: 0.85rem;
    }

    .location-count-dot {
      position: absolute;
      right: -4px;
      bottom: -3px;
      min-width: 18px;
      height: 18px;
      padding: 0 4px;
      border-radius: 999px;
      background: var(--vamo-primary, #8070C0);
      color: #ffffff;
      font-size: 0.65rem;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 2px solid #ffffff;
      line-height: 1;
    }

    .business-meta {
      display: flex;
      flex-direction: column;
      line-height: 1.2;
      min-width: 0;
    }

    .business-name {
      font-size: 0.88rem;
      font-weight: 700;
      color: var(--vamo-text);
      max-width: 190px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .business-subline {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: nowrap;
    }

    .business-status {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 0.7rem;
      color: var(--vamo-status-published);
      font-weight: 600;
      white-space: nowrap;
    }

    .location-count-badge {
      font-size: 0.7rem;
      font-weight: 600;
      color: var(--vamo-text-muted);
      white-space: nowrap;
    }

    .business-status.is-inactive {
      color: var(--vamo-text-muted);
    }
    .business-status.is-inactive .status-dot {
      background: var(--vamo-text-muted);
    }
    .business-status.is-loading {
      color: var(--vamo-text-muted);
      opacity: 0.7;
    }
    .business-status.is-loading .status-dot {
      background: var(--vamo-text-muted);
    }
    .business-status.is-error {
      color: var(--vamo-status-archived, #ef4444);
    }
    .business-status.is-error .status-dot {
      background: var(--vamo-status-archived, #ef4444);
    }

    .status-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--vamo-status-published);
      display: inline-block;
    }

    .chevron-icon {
      color: var(--vamo-text-muted);
      transition: transform 0.2s ease;
      flex-shrink: 0;
    }

    .chevron-icon.rotated {
      transform: rotate(180deg);
    }

    .dropdown-menu {
      position: absolute;
      top: calc(100% + 8px);
      right: 0;
      width: 280px;
      max-width: calc(100vw - 24px);
      background: var(--vamo-surface);
      border: 1px solid var(--vamo-border);
      border-radius: var(--vamo-radius-md);
      box-shadow: var(--vamo-shadow-md);
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      animation: fadeInDown 0.15s ease-out;
      z-index: 60;
    }

    @keyframes fadeInDown {
      from { opacity: 0; transform: translateY(-6px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .dropdown-header {
      padding: 8px 10px;
    }

    .dropdown-user-name {
      font-size: 0.88rem;
      font-weight: 700;
      color: var(--vamo-text);
    }

    .dropdown-user-email {
      font-size: 0.76rem;
      color: var(--vamo-text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .dropdown-section-label {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 4px 10px 4px;
      font-size: 0.7rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--vamo-text-muted);
    }

    .dropdown-count-pill {
      padding: 1px 7px;
      border-radius: 999px;
      background: var(--vamo-purple-light);
      color: var(--vamo-primary);
      font-size: 0.7rem;
      font-weight: 700;
    }

    .location-list {
      display: flex;
      flex-direction: column;
      gap: 2px;
      max-height: 220px;
      overflow-y: auto;
    }

    .location-option {
      padding: 8px 10px;
    }

    .location-option.is-active {
      background: rgba(128, 112, 192, 0.1);
      color: var(--vamo-primary);
      font-weight: 700;
    }

    .loc-mini-avatar {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      overflow: hidden;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--vamo-surface-subtle);
    }

    .loc-mini-avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .loc-mini-avatar--text {
      background: var(--vamo-gradient-brand);
      color: #ffffff;
      font-size: 0.68rem;
      font-weight: 700;
    }

    .loc-option-meta {
      display: flex;
      flex-direction: column;
      min-width: 0;
      flex: 1;
      gap: 1px;
    }

    .loc-option-name {
      font-size: 0.84rem;
      line-height: 1.25;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .loc-role-tag {
      font-size: 0.68rem;
      font-weight: 600;
      color: var(--vamo-text-muted);
    }

    .loc-check-icon {
      color: var(--vamo-primary);
      flex-shrink: 0;
    }

    .location-add-action {
      color: var(--vamo-pink, #F93CAD);
      font-weight: 700;
    }

    .location-add-action:hover {
      background: var(--vamo-pink-light);
      color: var(--vamo-pink-hover);
    }

    .dropdown-divider {
      height: 1px;
      background: var(--vamo-border);
      margin: 4px 0;
    }

    .dropdown-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      border-radius: 8px;
      color: var(--vamo-text);
      text-decoration: none;
      font-size: 0.84rem;
      font-weight: 500;
      cursor: pointer;
      background: transparent;
      border: none;
      width: 100%;
      text-align: left;
      font-family: inherit;
      transition: all 0.12s ease;
    }

    .dropdown-item:hover:not(:disabled) {
      background: var(--vamo-surface-subtle);
      color: var(--vamo-primary);
    }

    .dropdown-item:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .dropdown-item-danger:hover {
      background: rgba(239, 68, 68, 0.08);
      color: #ef4444;
    }

    .mobile-location-bar {
      display: none;
    }

    @media (max-width: 1023px) {
      .topbar {
        padding: 0 14px;
      }
      .hamburger-btn {
        display: block;
      }
      .page-title {
        font-size: 1.05rem;
      }
      .topbar-right {
        gap: 8px;
      }
      .business-meta {
        display: none;
      }
      .business-pill {
        padding: 4px 6px 4px 4px;
        gap: 6px;
      }
      .mobile-location-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 7px 14px;
        background: var(--vamo-surface-subtle, #f8fafc);
        border-bottom: 1px solid var(--vamo-border);
      }
      .mobile-location-trigger {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        flex: 1;
        background: #ffffff;
        border: 1px solid var(--vamo-border);
        border-radius: 999px;
        padding: 5px 10px;
        color: var(--vamo-text);
        font-family: inherit;
        cursor: pointer;
        text-align: left;
      }
      .mobile-loc-pin {
        color: var(--vamo-primary, #8070C0);
        flex-shrink: 0;
      }
      .mobile-loc-name {
        font-size: 0.8rem;
        font-weight: 700;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        flex: 1;
      }
      .mobile-loc-count {
        font-size: 0.7rem;
        font-weight: 700;
        color: var(--vamo-primary, #8070C0);
        background: var(--vamo-purple-light, rgba(128, 112, 192, 0.12));
        padding: 1px 7px;
        border-radius: 999px;
        white-space: nowrap;
        flex-shrink: 0;
      }
      .mobile-loc-manage-link {
        font-size: 0.76rem;
        font-weight: 700;
        color: var(--vamo-pink, #F93CAD);
        text-decoration: none;
        white-space: nowrap;
        padding: 4px 6px;
      }
    }
  `],
})
export class TopbarComponent {
  authService = inject(AuthService);
  businessService = inject(BusinessService);
  subStatusService = inject(SubscriptionStatusService);
  locationsService = inject(LocationsService);
  private router = inject(Router);
  private elementRef = inject(ElementRef<HTMLElement>);

  readonly subStatus = this.subStatusService.status;

  @Input() pageTitle = 'Overview';
  @Output() toggleSidebar = new EventEmitter<void>();

  dropdownOpen = false;

  toggleDropdown(): void {
    this.dropdownOpen = !this.dropdownOpen;
    if (this.dropdownOpen && !this.locationsService.loaded() && !this.locationsService.loading()) {
      void this.locationsService.load();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.dropdownOpen) return;
    if (!this.elementRef.nativeElement.contains(event.target as Node)) {
      this.dropdownOpen = false;
    }
  }

  @HostListener('window:keydown.escape')
  onEscape(): void {
    this.dropdownOpen = false;
  }

  displayLocations(user: any): BusinessLocation[] {
    const loaded = this.locationsService.locations();
    if (loaded.length > 0) return loaded;
    const active = user?.provider_link;
    if (!active?.id) return [];
    const logoId = typeof active.logo === 'object' ? active.logo?.id ?? null : active.logo ?? null;
    return [
      {
        id: active.id,
        name: active.name || '',
        logo: logoId,
        city: active.city ?? null,
        status: active.status ?? null,
        role: 'owner',
      },
    ];
  }

  isActiveLocation(loc: BusinessLocation, user: any): boolean {
    const activeId = user?.provider_link?.id ?? this.locationsService.activeProviderId();
    return Boolean(activeId && loc.id === activeId);
  }

  formatLocationLabel(loc: BusinessLocation): string {
    return locationLabel(loc);
  }

  getLocationLogoUrl(loc: BusinessLocation): string | null {
    if (!loc.logo) return null;
    return this.businessService.getAssetUrl(loc.logo, 'width=64&height=64&fit=cover');
  }

  getInitials(name: string): string {
    const trimmed = (name || 'VB').trim();
    return trimmed.slice(0, 2).toUpperCase();
  }

  async selectLocation(loc: BusinessLocation, user: any): Promise<void> {
    this.dropdownOpen = false;
    if (this.isActiveLocation(loc, user)) return;
    try {
      await this.locationsService.requestSwitch(loc);
    } catch {
      // ShellComponent surfaces switch error toast via LocationsService.lastError
    }
  }

  async goToAddLocation(): Promise<void> {
    this.dropdownOpen = false;
    await this.router.navigate(['/app/locations/add']);
  }

  getBusinessLogoUrl(user: any): string | null {
    const logo = user?.provider_link?.logo;
    if (!logo) return null;
    return this.businessService.getAssetUrl(logo, 'width=72&height=72&fit=cover');
  }

  getBusinessInitials(user: any): string {
    const name = user?.provider_link?.name || user?.first_name || 'VAMO';
    return name.slice(0, 2).toUpperCase();
  }

  signOut(): void {
    this.dropdownOpen = false;
    this.authService.logout();
  }
}

