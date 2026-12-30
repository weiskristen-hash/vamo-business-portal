import { Component, HostListener, OnDestroy, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { TopbarComponent } from '../topbar/topbar.component';
import { AuthService } from '../../core/services/auth.service';
import { PwaService } from '../../core/services/pwa.service';
import { LocationsService } from '../../core/services/locations.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [CommonModule, RouterModule, SidebarComponent, TopbarComponent, TranslatePipe],
  template: `
    <div class="shell-container">
      <!-- Desktop Permanent / Mobile Drawer Sidebar -->
      <app-sidebar
        class="shell-sidebar"
        [class.mobile-open]="mobileNavOpen"
        [mobileOpen]="mobileNavOpen"
        (close)="closeMobileNav()"
      ></app-sidebar>

      <!-- Mobile Backdrop -->
      <div
        class="sidebar-backdrop"
        *ngIf="mobileNavOpen"
        (click)="closeMobileNav()"
        aria-hidden="true"
      ></div>

      <!-- Main Application Layout -->
      <div class="shell-main">
        <app-topbar
          [pageTitle]="pageTitle"
          (toggleSidebar)="toggleMobileNav()"
        ></app-topbar>

        <main class="shell-content" role="main">
          <div class="content-wrapper">
            <!-- Offline Notice -->
            <div *ngIf="!pwaService.isOnline()" class="pwa-offline-banner" role="status" aria-live="polite">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="1" y1="1" x2="23" y2="23"></line>
                <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"></path>
                <path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"></path>
                <path d="M10.71 5.05A16 16 0 0 1 22.58 9"></path>
                <path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"></path>
                <path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path>
                <line x1="12" y1="20" x2="12.01" y2="20"></line>
              </svg>
              <span>{{ 'PORTAL.PWA.OFFLINE_NOTICE' | translate }}</span>
            </div>

            <!-- Automatic App Update Banner -->
            <div *ngIf="pwaService.updateAvailable()" class="pwa-update-banner" role="status" aria-live="polite">
              <div class="pwa-banner-copy">
                <strong>{{ 'PORTAL.PWA.UPDATE_TITLE' | translate }}</strong>
                <span>{{ 'PORTAL.PWA.UPDATE_DESC' | translate }}</span>
              </div>
              <button
                type="button"
                class="btn btn-primary btn-sm pwa-update-btn"
                [disabled]="pwaService.isUpdating()"
                (click)="onApplyUpdate()"
              >
                {{ (pwaService.isUpdating() ? 'PORTAL.PWA.UPDATING' : 'PORTAL.PWA.UPDATE_BTN') | translate }}
              </button>
            </div>

            <!-- Mobile-First Dismissible Install Prompt Banner -->
            <div *ngIf="pwaService.shouldShowInstallBanner()" class="pwa-install-banner" role="region" [attr.aria-label]="'PORTAL.PWA.INSTALL_BANNER_TITLE' | translate">
              <img src="/android-chrome-192x192.png" alt="VAMO Business" class="pwa-install-icon" width="40" height="40" />
              <div class="pwa-banner-copy">
                <strong>{{ 'PORTAL.PWA.INSTALL_BANNER_TITLE' | translate }}</strong>
                <span>{{ (pwaService.platform() === 'ios' ? 'PORTAL.PWA.INSTALL_BANNER_DESC_IOS' : 'PORTAL.PWA.INSTALL_BANNER_DESC_ANDROID') | translate }}</span>
              </div>
              <div class="pwa-install-actions">
                <button type="button" class="btn btn-primary btn-sm pwa-install-cta" (click)="onInstallApp()">
                  {{ (pwaService.canPromptInstall() ? 'PORTAL.PWA.INSTALL_BTN' : 'PORTAL.PWA.INSTALL_HOW_BTN') | translate }}
                </button>
                <button
                  type="button"
                  class="pwa-dismiss-btn"
                  (click)="onDismissInstallBanner()"
                  [attr.aria-label]="'PORTAL.PWA.DISMISS_ARIA' | translate"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                </button>
              </div>
            </div>

            <!-- Location Switch Toast -->
            <div
              *ngIf="locationToastMessage"
              class="loc-switch-toast"
              [class.loc-switch-toast--error]="locationToastIsError"
              role="status"
              aria-live="polite"
            >
              <span>{{ locationToastMessage }}</span>
              <button type="button" class="pwa-dismiss-btn" (click)="locationToastMessage = null" aria-label="Dismiss">✕</button>
            </div>

            <router-outlet></router-outlet>
          </div>
        </main>

        <!-- Mobile-First Bottom Navigation Bar (<= 768px only; desktop sidebar unchanged) -->
        <nav class="pwa-bottom-nav" role="navigation" [attr.aria-label]="'PORTAL.PWA.NAV_ARIA' | translate">
          <a
            routerLink="/app/overview"
            routerLinkActive="active"
            [routerLinkActiveOptions]="{ exact: true }"
            class="pwa-bottom-nav-item"
          >
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7"></rect>
              <rect x="14" y="3" width="7" height="7"></rect>
              <rect x="14" y="14" width="7" height="7"></rect>
              <rect x="3" y="14" width="7" height="7"></rect>
            </svg>
            <span>{{ 'PORTAL.SHELL.NAV_OVERVIEW' | translate }}</span>
          </a>

          <a
            routerLink="/app/listings"
            routerLinkActive="active"
            [routerLinkActiveOptions]="{ exact: true }"
            class="pwa-bottom-nav-item"
          >
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
              <line x1="16" y1="2" x2="16" y2="6"></line>
              <line x1="8" y1="2" x2="8" y2="6"></line>
              <line x1="3" y1="10" x2="21" y2="10"></line>
            </svg>
            <span>{{ 'PORTAL.SHELL.NAV_LISTINGS' | translate }}</span>
          </a>

          <a
            routerLink="/app/listings/create"
            routerLinkActive="active"
            class="pwa-bottom-nav-item pwa-bottom-nav-item--create"
          >
            <span class="pwa-create-pill" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
              </svg>
            </span>
            <span>{{ 'PORTAL.PWA.NAV_CREATE_SHORT' | translate }}</span>
          </a>

          <a
            routerLink="/app/business"
            routerLinkActive="active"
            class="pwa-bottom-nav-item"
          >
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
              <polyline points="9 22 9 12 15 12 15 22"></polyline>
            </svg>
            <span>{{ 'PORTAL.PWA.NAV_PROFILE_SHORT' | translate }}</span>
          </a>

          <button
            type="button"
            class="pwa-bottom-nav-item"
            [class.active]="mobileNavOpen"
            (click)="toggleMobileNav()"
            [attr.aria-expanded]="mobileNavOpen"
          >
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="3" y1="12" x2="21" y2="12"></line>
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <line x1="3" y1="18" x2="21" y2="18"></line>
            </svg>
            <span>{{ 'PORTAL.PWA.NAV_MORE' | translate }}</span>
          </button>
        </nav>
      </div>

      <!-- Platform-Aware Install Instructions Modal (iOS / Android / Desktop) -->
      <div
        class="pwa-guide-backdrop"
        *ngIf="pwaService.showInstallGuide()"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-guide-title"
        (click)="onCloseInstallGuide()"
      >
        <div class="pwa-guide-modal" (click)="$event.stopPropagation()">
          <div class="pwa-guide-header">
            <img src="/android-chrome-192x192.png" alt="VAMO Business" class="pwa-guide-icon" width="52" height="52" />
            <div>
              <h2 id="pwa-guide-title" class="pwa-guide-title">{{ 'PORTAL.PWA.GUIDE_TITLE' | translate }}</h2>
              <p class="pwa-guide-sub">{{ 'PORTAL.PWA.GUIDE_SUBTITLE' | translate }}</p>
            </div>
          </div>

          <ol class="pwa-guide-steps" *ngIf="pwaService.platform() === 'ios'">
            <li>
              <span class="pwa-step-num">1</span>
              <span>{{ 'PORTAL.PWA.GUIDE_IOS_STEP_1' | translate }}</span>
            </li>
            <li>
              <span class="pwa-step-num">2</span>
              <span>{{ 'PORTAL.PWA.GUIDE_IOS_STEP_2' | translate }}</span>
            </li>
            <li>
              <span class="pwa-step-num">3</span>
              <span>{{ 'PORTAL.PWA.GUIDE_IOS_STEP_3' | translate }}</span>
            </li>
          </ol>

          <ol class="pwa-guide-steps" *ngIf="pwaService.platform() === 'android'">
            <li>
              <span class="pwa-step-num">1</span>
              <span>{{ 'PORTAL.PWA.GUIDE_ANDROID_STEP_1' | translate }}</span>
            </li>
            <li>
              <span class="pwa-step-num">2</span>
              <span>{{ 'PORTAL.PWA.GUIDE_ANDROID_STEP_2' | translate }}</span>
            </li>
            <li>
              <span class="pwa-step-num">3</span>
              <span>{{ 'PORTAL.PWA.GUIDE_ANDROID_STEP_3' | translate }}</span>
            </li>
          </ol>

          <ol class="pwa-guide-steps" *ngIf="pwaService.platform() === 'desktop'">
            <li>
              <span class="pwa-step-num">1</span>
              <span>{{ 'PORTAL.PWA.GUIDE_DESKTOP_STEP_1' | translate }}</span>
            </li>
            <li>
              <span class="pwa-step-num">2</span>
              <span>{{ 'PORTAL.PWA.GUIDE_DESKTOP_STEP_2' | translate }}</span>
            </li>
          </ol>

          <div class="pwa-guide-actions">
            <button type="button" class="btn btn-primary" (click)="onCloseInstallGuide()">
              {{ 'PORTAL.PWA.GUIDE_CLOSE' | translate }}
            </button>
          </div>
        </div>
      </div>

      <!-- Unsaved Work Location Switch Confirmation Modal -->
      <div
        class="session-warning-backdrop"
        *ngIf="locationsService.pendingSwitchConfirm() as targetLoc"
        role="dialog"
        aria-modal="true"
        aria-labelledby="loc-switch-confirm-title"
      >
        <div class="session-warning-modal">
          <div class="session-warning-icon" aria-hidden="true">📍</div>
          <h2 id="loc-switch-confirm-title" class="session-warning-title">
            {{ 'PORTAL.LOCATIONS.SWITCH_CONFIRM_TITLE' | translate }}
          </h2>
          <p class="session-warning-msg">
            {{ 'PORTAL.LOCATIONS.SWITCH_CONFIRM_MSG' | translate: { name: targetLoc.name || ('PORTAL.SHELL.DEFAULT_BUSINESS_NAME' | translate) } }}
          </p>
          <div class="session-warning-actions">
            <button
              type="button"
              class="btn btn-secondary"
              (click)="locationsService.confirmPendingSwitch(false)"
            >
              {{ 'COMMON.KEEP_EDITING' | translate }}
            </button>
            <button
              type="button"
              class="btn btn-primary"
              (click)="locationsService.confirmPendingSwitch(true)"
            >
              {{ 'PORTAL.LOCATIONS.SWITCH_CONFIRM_BTN' | translate }}
            </button>
          </div>
        </div>
      </div>

      <!-- Predictable Session Expiry Warning Modal -->
      <div
        class="session-warning-backdrop"
        *ngIf="authService.sessionExpiring$ | async"
        role="dialog"
        aria-modal="true"
        aria-labelledby="session-warning-title"
      >
        <div class="session-warning-modal">
          <div class="session-warning-icon">⏳</div>
          <h2 id="session-warning-title" class="session-warning-title">
            {{ 'PORTAL.SHELL.SESSION_EXPIRING_TITLE' | translate }}
          </h2>
          <p class="session-warning-msg">
            {{ 'PORTAL.SHELL.SESSION_EXPIRING_MSG' | translate }}
          </p>
          <div class="session-warning-actions">
            <button
              type="button"
              class="btn btn-secondary"
              (click)="onSignOutSession()"
            >
              {{ 'PORTAL.SHELL.SIGN_OUT_BTN' | translate }}
            </button>
            <button
              type="button"
              class="btn btn-primary"
              (click)="onStaySignedIn()"
            >
              {{ 'PORTAL.SHELL.STAY_SIGNED_IN' | translate }}
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      height: 100vh;
      height: 100dvh;
      overflow: hidden;
    }

    .shell-container {
      display: flex;
      height: 100vh;
      height: 100dvh;
      width: 100vw;
      background: var(--vamo-bg-base);
      overflow: hidden;
    }

    .shell-sidebar {
      width: var(--vamo-sidebar-width);
      height: 100vh;
      height: 100dvh;
      flex-shrink: 0;
      z-index: 30;
    }

    .shell-main {
      flex: 1;
      display: flex;
      flex-direction: column;
      height: 100vh;
      height: 100dvh;
      overflow: hidden;
      min-width: 0;
    }

    .shell-content {
      flex: 1;
      overflow-y: auto;
      overflow-x: hidden;
      padding: 20px 28px 36px;
    }

    .content-wrapper {
      max-width: 1400px;
      margin: 0 auto;
      width: 100%;
    }

    .sidebar-backdrop {
      display: none;
    }

    @media (max-width: 1023px) {
      .shell-sidebar {
        position: fixed;
        top: 0;
        left: 0;
        bottom: 0;
        transform: translateX(-100%);
        transition: transform 0.24s cubic-bezier(0.16, 1, 0.3, 1);
        box-shadow: none;
      }

      .shell-sidebar.mobile-open {
        transform: translateX(0);
        box-shadow: 8px 0 32px rgba(0, 0, 0, 0.6);
      }

      .sidebar-backdrop {
        display: block;
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.65);
        backdrop-filter: blur(2px);
        z-index: 25;
      }

      .shell-content {
        padding: 14px 12px 28px;
      }
    }

    @media (max-width: 480px) {
      .shell-content {
        padding: 12px 10px 24px;
      }
    }

    .session-warning-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.65);
      backdrop-filter: blur(4px);
      z-index: 1000;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }

    .session-warning-modal {
      background: var(--vamo-surface, #ffffff);
      border: 1px solid var(--vamo-border, #e2e8f0);
      border-radius: 16px;
      padding: 32px;
      max-width: 440px;
      width: 100%;
      text-align: center;
      box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.2), 0 10px 10px -5px rgba(0, 0, 0, 0.1);
    }

    .session-warning-icon {
      font-size: 2.5rem;
      margin-bottom: 16px;
    }

    .session-warning-title {
      font-size: 1.25rem;
      font-weight: 700;
      color: var(--vamo-text, #0f172a);
      margin: 0 0 8px;
    }

    .session-warning-msg {
      font-size: 0.95rem;
      color: var(--vamo-text-muted, #64748b);
      line-height: 1.5;
      margin: 0 0 24px;
    }

    .session-warning-actions {
      display: flex;
      gap: 12px;
      justify-content: center;
    }

    .session-warning-actions .btn {
      flex: 1;
      padding: 10px 16px;
      font-weight: 600;
      border-radius: 8px;
      cursor: pointer;
    }
  `],
})
export class ShellComponent implements OnInit, OnDestroy {
  private router = inject(Router);
  authService = inject(AuthService);
  pwaService = inject(PwaService);
  locationsService = inject(LocationsService);
  private i18n = inject(I18nService);
  private cdr = inject(ChangeDetectorRef);

  mobileNavOpen = false;
  pageTitle = 'PORTAL.SHELL.NAV_OVERVIEW';
  locationToastMessage: string | null = null;
  locationToastIsError = false;
  private locationToastTimer: ReturnType<typeof setTimeout> | null = null;
  private subs = new Subscription();

  ngOnInit(): void {
    this.updatePageTitle(this.router.url);

    this.subs.add(
      this.router.events
        .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
        .subscribe((event) => {
          this.updatePageTitle(event.urlAfterRedirects);
          this.mobileNavOpen = false;
          this.cdr.markForCheck();
        }),
    );

    if (this.locationsService?.locationChanged$) {
      this.subs.add(
        this.locationsService.locationChanged$.subscribe((ev) => {
          if (ev.source === 'local' || ev.source === 'remote_tab') {
            const activeName =
              this.authService.currentUser?.provider_link?.name ||
              this.locationsService.activeLocation()?.name ||
              '';
            const key =
              ev.source === 'remote_tab'
                ? 'PORTAL.LOCATIONS.SYNCED_OTHER_TAB'
                : 'PORTAL.LOCATIONS.SWITCHED_TO';
            this.showLocationToast(this.i18n.t(key, { name: activeName }), false);
          }
        }),
      );
    }
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    if (this.locationToastTimer) {
      clearTimeout(this.locationToastTimer);
      this.locationToastTimer = null;
    }
  }

  private showLocationToast(message: string, isError: boolean): void {
    this.locationToastMessage = message;
    this.locationToastIsError = isError;
    if (this.locationToastTimer) clearTimeout(this.locationToastTimer);
    this.locationToastTimer = setTimeout(() => {
      this.locationToastMessage = null;
      this.cdr.markForCheck();
    }, 4000);
    this.cdr.markForCheck();
  }

  toggleMobileNav(): void {
    this.mobileNavOpen = !this.mobileNavOpen;
    this.cdr.markForCheck();
  }

  closeMobileNav(): void {
    this.mobileNavOpen = false;
    this.cdr.markForCheck();
  }

  @HostListener('window:keydown.escape')
  onEscape(): void {
    if (this.locationsService.pendingSwitchConfirm()) {
      this.locationsService.confirmPendingSwitch(false);
      this.cdr.markForCheck();
      return;
    }
    if (this.pwaService.showInstallGuide()) {
      this.pwaService.closeInstallGuide();
      this.cdr.markForCheck();
      return;
    }
    if (this.mobileNavOpen) {
      this.closeMobileNav();
    }
  }

  async onInstallApp(): Promise<void> {
    await this.pwaService.promptInstall();
    this.cdr.markForCheck();
  }

  onDismissInstallBanner(): void {
    this.pwaService.dismissInstallBanner();
    this.cdr.markForCheck();
  }

  onCloseInstallGuide(): void {
    this.pwaService.closeInstallGuide();
    this.cdr.markForCheck();
  }

  onApplyUpdate(): void {
    this.pwaService.applyUpdate();
    this.cdr.markForCheck();
  }

  async onStaySignedIn(): Promise<void> {
    await this.authService.staySignedIn();
    this.cdr.markForCheck();
  }

  async onSignOutSession(): Promise<void> {
    await this.authService.logout();
  }

  private updatePageTitle(url: string): void {
    const cleanUrl = url.split('?')[0];
    if (cleanUrl.includes('/app/overview')) this.pageTitle = 'PORTAL.SHELL.NAV_OVERVIEW';
    else if (cleanUrl.includes('/app/business')) this.pageTitle = 'PORTAL.SHELL.NAV_PROFILE';
    else if (cleanUrl.includes('/app/listings/create') || cleanUrl.includes('/app/create')) this.pageTitle = 'PORTAL.SHELL.NAV_CREATE_LISTING';
    else if (cleanUrl.includes('/app/listings/edit')) this.pageTitle = 'PORTAL.SHELL.TITLE_EDIT_LISTING';
    else if (cleanUrl.includes('/app/listings') || cleanUrl.includes('/app/posts')) this.pageTitle = 'PORTAL.SHELL.NAV_LISTINGS';
    else if (cleanUrl.includes('/app/promotions')) this.pageTitle = 'PORTAL.SHELL.NAV_PROMOTIONS';
    else if (cleanUrl.includes('/app/insights')) this.pageTitle = 'PORTAL.SHELL.NAV_INSIGHTS';
    else if (cleanUrl.includes('/app/billing')) this.pageTitle = 'PORTAL.SHELL.NAV_BILLING';
    else if (cleanUrl.includes('/app/locations/add')) this.pageTitle = 'PORTAL.LOCATIONS.ADD_TITLE';
    else if (cleanUrl.includes('/app/locations')) this.pageTitle = 'PORTAL.LOCATIONS.MANAGE_TITLE';
    else if (cleanUrl.includes('/app/settings')) this.pageTitle = 'PORTAL.SHELL.NAV_SETTINGS';
    else this.pageTitle = 'PORTAL.SHELL.TITLE_DEFAULT';
    this.cdr.markForCheck();
  }
}
