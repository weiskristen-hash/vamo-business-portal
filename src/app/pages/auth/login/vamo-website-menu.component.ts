import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  Input,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { I18nService, SupportedLang } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { getSavedAcquisitionContext } from '../../../core/utils/business-acquisition.util';
import { isFirstMonthFreeSubscriptionOnlyPromo } from '../../../core/utils/promo-code.util';

export const VAMO_MAIN_WEBSITE_ORIGIN = 'https://vamo-app.com';
export const VAMO_OFFICIAL_INSTAGRAM_URL = 'https://www.instagram.com/vamo.dr/';
export const VAMO_OFFICIAL_FACEBOOK_URL = 'https://www.facebook.com/profile.php?id=61583162084174';

const FORWARDED_ATTRIBUTION_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'utm_id',
  'promo',
  'ref',
  'referral',
  'ambassador',
  'vamo_click_id',
  'vamo_link',
  'vamo_qr',
  'vamo_ref',
] as const;

let nextWebsiteMenuInstanceId = 0;

/**
 * Shared 5-item VAMO Website Navigation Dropdown (`Home`, `Explore`, `Travel Guides`,
 * `For Business`, `Support` + `Follow VAMO` social links), matching the consumer website's
 * white rounded dropdown menu 1:1 while preserving Business Portal `Log in` and language controls.
 */
@Component({
  selector: 'app-vamo-website-menu',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="vwm-dropdown"
      [class.active]="open()"
      data-testid="vamo-website-menu"
    >
      <button
        #toggleBtn
        type="button"
        class="vwm-dropdown-btn"
        [attr.aria-label]="'WEBSITE_MENU.TOGGLE_ARIA' | translate"
        aria-haspopup="menu"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="menuId"
        data-testid="vamo-website-menu-toggle"
        (click)="toggleMenu($event)"
      >
        <svg
          fill="none"
          viewBox="0 0 24 24"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M4 6h16M4 12h16M4 18h16"></path>
        </svg>
      </button>

      <div
        class="vwm-dropdown-menu"
        [id]="menuId"
        role="menu"
        data-testid="vamo-website-menu-list"
      >
        <a
          [href]="homeHref()"
          class="vwm-dropdown-item"
          role="menuitem"
          data-testid="vamo-website-menu-home"
          (click)="closeMenu(false)"
        >
          {{ 'WEBSITE_MENU.HOME' | translate }}
        </a>
        <a
          [href]="exploreHref()"
          class="vwm-dropdown-item"
          role="menuitem"
          data-testid="vamo-website-menu-explore"
          (click)="closeMenu(false)"
        >
          {{ 'WEBSITE_MENU.EXPLORE' | translate }}
        </a>
        <a
          [href]="guidesHref()"
          class="vwm-dropdown-item"
          role="menuitem"
          data-testid="vamo-website-menu-guides"
          (click)="closeMenu(false)"
        >
          {{ 'WEBSITE_MENU.TRAVEL_GUIDES' | translate }}
        </a>
        <a
          routerLink="/"
          queryParamsHandling="preserve"
          class="vwm-dropdown-item"
          [class.active]="activeItem === 'business'"
          [attr.aria-current]="activeItem === 'business' ? 'page' : null"
          role="menuitem"
          data-testid="vamo-website-menu-business"
          (click)="closeMenu(false)"
        >
          {{ 'WEBSITE_MENU.FOR_BUSINESS' | translate }}
        </a>
        <a
          [href]="supportHref()"
          class="vwm-dropdown-item"
          role="menuitem"
          data-testid="vamo-website-menu-support"
          (click)="closeMenu(false)"
        >
          {{ 'WEBSITE_MENU.SUPPORT' | translate }}
        </a>

        <nav
          class="vwm-dropdown-social"
          [attr.aria-label]="'WEBSITE_MENU.FOLLOW_VAMO' | translate"
          data-testid="vamo-website-menu-social"
        >
          <span class="vwm-dropdown-social-label">
            {{ 'WEBSITE_MENU.FOLLOW_VAMO' | translate }}
          </span>
          <a
            [href]="instagramUrl"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="VAMO on Instagram"
            title="Instagram"
            (click)="closeMenu(false)"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.9"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <rect x="2" y="2" width="20" height="20" rx="6"></rect>
              <circle cx="12" cy="12" r="4.2"></circle>
              <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"></circle>
            </svg>
          </a>
          <a
            [href]="facebookUrl"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="VAMO on Facebook"
            title="Facebook"
            (click)="closeMenu(false)"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
              <path
                d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.51 1.49-3.9 3.78-3.9 1.1 0 2.25.2 2.25.2v2.47H15.2c-1.25 0-1.64.78-1.64 1.58V12h2.79l-.45 2.89h-2.34v6.99A10 10 0 0 0 22 12Z"
              ></path>
            </svg>
          </a>
        </nav>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        flex-shrink: 0;
      }

      .vwm-dropdown {
        position: relative;
        display: inline-flex;
        align-items: center;
      }

      .vwm-dropdown-btn {
        width: 36px;
        height: 36px;
        padding: 8px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.94);
        border: 1px solid rgba(20, 27, 36, 0.14);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        box-shadow: 0 2px 8px rgba(12, 18, 28, 0.08);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        box-sizing: border-box;
        transition:
          background-color 0.16s ease,
          border-color 0.16s ease,
          transform 0.16s ease;
      }

      @media (min-width: 480px) {
        .vwm-dropdown-btn {
          width: 40px;
          height: 40px;
          padding: 9px;
        }
      }

      .vwm-dropdown-btn:hover,
      .vwm-dropdown-btn:focus-visible {
        background: #ffffff;
        border-color: rgba(20, 27, 36, 0.24);
        transform: translateY(-1px);
      }

      .vwm-dropdown-btn:focus-visible {
        outline: 2px solid var(--vamo-web-pink, #fe397f);
        outline-offset: 2px;
      }

      .vwm-dropdown-btn svg {
        width: 19px;
        height: 19px;
        stroke: #141b24;
      }

      .vwm-dropdown-menu {
        display: none;
        position: absolute;
        right: 0;
        top: calc(100% + 8px);
        min-width: 232px;
        max-width: calc(100vw - 24px);
        background: #ffffff;
        border: 1px solid rgba(20, 27, 36, 0.1);
        border-radius: 16px;
        box-shadow: 0 18px 44px rgba(12, 18, 28, 0.16);
        padding: 6px 0 0;
        overflow: hidden;
        z-index: 160;
        text-align: left;
      }

      .vwm-dropdown.active .vwm-dropdown-menu {
        display: block;
      }

      .vwm-dropdown-item {
        display: block;
        padding: 10px 16px;
        color: #141b24;
        text-decoration: none;
        font-family: var(--vamo-web-font-sans, 'Inter', system-ui, -apple-system, sans-serif);
        font-size: 0.89rem;
        font-weight: 550;
        line-height: 1.35;
        white-space: nowrap;
        transition:
          background-color 0.15s ease,
          color 0.15s ease;
      }

      .vwm-dropdown-item:hover,
      .vwm-dropdown-item:focus-visible {
        background: #faf7f2;
        color: #fe397f;
      }

      .vwm-dropdown-item.active {
        background: #fff2f7;
        color: #fe397f;
        font-weight: 700;
      }

      .vwm-dropdown-social {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-top: 4px;
        padding: 10px 16px 11px;
        border-top: 1px solid rgba(20, 27, 36, 0.08);
        background: #fdfbf8;
        font-family: var(--vamo-web-font-sans, 'Inter', system-ui, -apple-system, sans-serif);
        font-size: 0.8rem;
        font-weight: 700;
        color: #64748b;
      }

      .vwm-dropdown-social-label {
        margin-right: auto;
      }

      .vwm-dropdown-social a {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        border-radius: 50%;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        color: #0f172a;
        text-decoration: none;
        transition:
          border-color 0.15s ease,
          color 0.15s ease;
      }

      .vwm-dropdown-social a svg {
        width: 16px;
        height: 16px;
      }

      .vwm-dropdown-social a:hover,
      .vwm-dropdown-social a:focus-visible {
        border-color: #fe397f;
        color: #fe397f;
      }
    `,
  ],
})
export class VamoWebsiteMenuComponent implements OnInit {
  private readonly hostRef = inject(ElementRef<HTMLElement>);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  readonly i18n = inject(I18nService);

  @Input() activeItem: 'business' | null = 'business';
  @ViewChild('toggleBtn') toggleBtn?: ElementRef<HTMLButtonElement>;

  readonly menuId = `vamoWebsiteDropdownMenu_${++nextWebsiteMenuInstanceId}`;
  readonly instagramUrl = VAMO_OFFICIAL_INSTAGRAM_URL;
  readonly facebookUrl = VAMO_OFFICIAL_FACEBOOK_URL;
  readonly open = signal(false);
  private readonly liveQueryParams = signal<Record<string, unknown>>({});

  readonly homeHref = computed(() => this.buildMainWebsiteUrl('/', this.i18n.lang(), true));
  readonly exploreHref = computed(() => this.buildMainWebsiteUrl('/discover/', this.i18n.lang(), true));
  readonly guidesHref = computed(() => {
    const lang = this.i18n.lang();
    const guidesPath = lang === 'es' ? '/es/guias/' : lang === 'fr' ? '/fr/guides/' : '/guides/';
    return this.buildMainWebsiteUrl(guidesPath, lang, false);
  });
  readonly supportHref = computed(() => this.buildMainWebsiteUrl('/support', this.i18n.lang(), true));

  ngOnInit(): void {
    const initial = (this.route.snapshot?.queryParams ?? {}) as Record<string, unknown>;
    this.liveQueryParams.set(initial);
    const qp$ = (this.route as any)?.queryParams;
    if (qp$ && typeof qp$.subscribe === 'function') {
      const sub = qp$.subscribe((params: Record<string, unknown>) => {
        if (params && typeof params === 'object') {
          this.liveQueryParams.set(params);
        }
      });
      this.destroyRef.onDestroy(() => sub.unsubscribe());
    }
  }

  toggleMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.open.update((prev) => !prev);
  }

  closeMenu(restoreFocus: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
    if (restoreFocus) {
      this.toggleBtn?.nativeElement?.focus();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.open()) return;
    const target = event.target as Node | null;
    if (target && !this.hostRef.nativeElement.contains(target)) {
      this.closeMenu(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.closeMenu(true);
  }

  private buildMainWebsiteUrl(
    pathname: string,
    lang: SupportedLang,
    appendLangQuery: boolean,
  ): string {
    const url = new URL(pathname, VAMO_MAIN_WEBSITE_ORIGIN);
    if (appendLangQuery && (lang === 'es' || lang === 'fr')) {
      url.searchParams.set('lang', lang);
    }

    const snapshotParams = (this.route.snapshot?.queryParams ?? {}) as Record<string, unknown>;
    const routeParams = { ...snapshotParams, ...this.liveQueryParams() };
    const savedCtx = getSavedAcquisitionContext() as Record<string, string | undefined>;

    for (const key of FORWARDED_ATTRIBUTION_KEYS) {
      const fromRoute = typeof routeParams[key] === 'string' ? routeParams[key].trim() : '';
      const rawSaved = savedCtx[key];
      const fromSaved = typeof rawSaved === 'string' ? rawSaved.trim() : '';
      const value = fromRoute || fromSaved;
      if (!value || url.searchParams.has(key)) {
        continue;
      }
      if (key === 'promo' && isFirstMonthFreeSubscriptionOnlyPromo(value)) {
        continue;
      }
      url.searchParams.set(key, value);
    }

    return url.toString();
  }
}
