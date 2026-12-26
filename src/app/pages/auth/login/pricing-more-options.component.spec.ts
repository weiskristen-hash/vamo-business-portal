import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import {
  PricingMoreOptionsComponent,
  resolvePublicAdditionalOptionsCatalog,
} from './pricing-more-options.component';
import { MobileBusinessLandingComponent } from './mobile-business-landing.component';
import { LoginComponent } from './login.component';
import { AuthService } from '../../../core/services/auth.service';
import { StripeService } from '../../../core/services/stripe.service';
import { I18nService } from '../../../core/i18n/i18n.service';

describe('Integrated Business Portal — 5-Item Navigation & Expandable Additional Pricing Options', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('renders both the 5-item website navigation and collapsed-by-default more-options pricing on mobile and desktop without altering login or monthly plans', async () => {
    await TestBed.configureTestingModule({
      imports: [MobileBusinessLandingComponent, LoginComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            login: vi.fn(),
            requestPasswordReset: vi.fn(),
            loginWithGoogle: vi.fn(),
            loginWithProvider: vi.fn(),
            sanitizeReturnUrl: (u: string) => u || '/app/overview',
          },
        },
        {
          provide: StripeService,
          useValue: {
            getPlans: vi.fn().mockResolvedValue([]),
            getAddonPrices: vi.fn().mockResolvedValue([
              {
                id: 'price_mb',
                name: 'Main Banner',
                productName: 'Main Banner',
                description: '',
                amount: 3000,
                currency: 'usd',
                interval: 'one_time',
              },
              {
                id: 'price_wh',
                name: "What's Hot",
                productName: "What's Hot",
                description: '',
                amount: 1500,
                currency: 'usd',
                interval: 'one_time',
              },
              {
                id: 'price_sp',
                name: 'Single post add on',
                productName: 'Single post add on',
                description: '',
                amount: 2000,
                currency: 'usd',
                interval: 'one_time',
              },
            ]),
          },
        },
      ],
    }).compileComponents();

    const i18n = TestBed.inject(I18nService);
    i18n.setLang('en');

    // Mobile surface
    const mobileFix = TestBed.createComponent(MobileBusinessLandingComponent);
    mobileFix.detectChanges();
    const mEl = mobileFix.nativeElement as HTMLElement;

    expect(mEl.querySelector('[data-testid="mobile-header-login-btn"]')).toBeTruthy();
    expect(mEl.querySelector('header.mbl-header app-language-selector')).toBeTruthy();
    expect(mEl.querySelector('header.mbl-header [data-testid="vamo-website-menu"]')).toBeTruthy();

    // 3 monthly subscription plans & primary CTA remain intact
    expect(mEl.querySelectorAll('.mbl-plan-card').length).toBe(3);

    // Additional pricing section is collapsed by default
    const mToggle = mEl.querySelector(
      '#pricing [data-testid="pricing-more-options-toggle"]',
    ) as HTMLButtonElement;
    const mPanel = mEl.querySelector(
      '#pricing [data-testid="pricing-more-options-panel"]',
    ) as HTMLElement;
    expect(mToggle.getAttribute('aria-expanded')).toBe('false');
    expect(mPanel.hidden).toBe(true);

    // Expand pricing & open 5-item menu simultaneously
    (mEl.querySelector('header.mbl-header [data-testid="vamo-website-menu-toggle"]') as HTMLButtonElement).click();
    mToggle.click();
    mobileFix.detectChanges();

    expect(mToggle.getAttribute('aria-expanded')).toBe('true');
    expect(mPanel.hidden).toBe(false);

    const menuItems = Array.from(mEl.querySelectorAll('header.mbl-header .vwm-dropdown-item')).map(
      (a) => a.textContent?.trim(),
    );
    expect(menuItems).toEqual(['Home', 'Explore', 'Travel Guides', 'For Business', 'Support']);

    const tierPrices = Array.from(mPanel.querySelectorAll('.pmo-tier-price')).map((el) =>
      el.textContent?.trim(),
    );
    expect(tierPrices).toEqual(['$99', '$198', '$297']);

    const boostPrices = Array.from(mPanel.querySelectorAll('.pmo-boost-price')).map((el) =>
      el.textContent?.trim(),
    );
    expect(boostPrices).toEqual(['$30/week', '$15/week', '$20']);

    // Desktop surface
    const desktopFix = TestBed.createComponent(LoginComponent);
    desktopFix.detectChanges();
    const dEl = desktopFix.nativeElement as HTMLElement;
    expect(dEl.querySelector('.card-top-actions [data-testid="vamo-website-menu"]')).toBeTruthy();
    const dToggle = dEl.querySelector(
      'section.login-pricing [data-testid="pricing-more-options-toggle"]',
    ) as HTMLButtonElement;
    expect(dToggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('hydrates prices from the existing pricing source (STRIPE_GET_ADDON_PRICES_FLOW + StripeService.getAddonPrices + settings.featured_package_enabled)', () => {
    const resolved = resolvePublicAdditionalOptionsCatalog(
      [
        {
          id: 'price_fp_4',
          active: true,
          unit_amount: 9900,
          currency: 'usd',
          metadata: { vamo_package: 'featured_event', weeks: '4' },
        },
        {
          id: 'price_fp_8',
          active: true,
          unit_amount: 19800,
          currency: 'usd',
          metadata: { vamo_package: 'featured_event', weeks: '8' },
        },
        {
          id: 'price_fp_12',
          active: true,
          unit_amount: 29700,
          currency: 'usd',
          metadata: { vamo_package: 'featured_event', weeks: '12' },
        },
      ],
      [
        {
          id: 'price_mb',
          name: 'Main Banner',
          productName: 'Main Banner',
          description: '',
          amount: 3000,
          currency: 'usd',
          interval: 'one_time',
        },
        {
          id: 'price_wh',
          name: "What's Hot",
          productName: "What's Hot",
          description: '',
          amount: 1500,
          currency: 'usd',
          interval: 'one_time',
        },
        {
          id: 'price_sp',
          name: 'Single post add on',
          productName: 'Single post add on',
          description: '',
          amount: 2000,
          currency: 'usd',
          interval: 'one_time',
        },
      ],
      true,
    );

    expect(resolved.featuredPackageEnabled).toBe(true);
    expect(resolved.featuredEventOptions.map((o) => [o.weeks, o.amountMajor, o.priceId])).toEqual([
      [4, 99, 'price_fp_4'],
      [8, 198, 'price_fp_8'],
      [12, 297, 'price_fp_12'],
    ]);
    expect(resolved.boostOptions.map((b) => [b.key, b.amountMajor, b.priceId])).toEqual([
      ['main_banner', 30, 'price_mb'],
      ['whats_hot', 15, 'price_wh'],
      ['single_post', 20, 'price_sp'],
    ]);

    const disabledFeatured = resolvePublicAdditionalOptionsCatalog(null, null, false);
    expect(disabledFeatured.featuredPackageEnabled).toBe(false);
  });

  it('translates all expandable pricing strings cleanly across EN, ES, and FR and preserves existing purchasing & referral routing', async () => {
    const queryParams$ = new BehaviorSubject<Record<string, string>>({
      vamo_ref: 'amb_01',
      vamo_qr: 'qr_02',
      utm_source: 'flyer',
    });

    await TestBed.configureTestingModule({
      imports: [PricingMoreOptionsComponent],
      providers: [
        provideRouter([
          { path: 'register', component: PricingMoreOptionsComponent },
          { path: 'login', component: PricingMoreOptionsComponent },
        ]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParams: queryParams$.value },
            queryParams: queryParams$.asObservable(),
          },
        },
        {
          provide: StripeService,
          useValue: {
            getAddonPrices: vi.fn().mockResolvedValue([]),
          },
        },
      ],
    }).compileComponents();

    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const i18n = TestBed.inject(I18nService);

    const fixture = TestBed.createComponent(PricingMoreOptionsComponent);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-testid="pricing-more-options-toggle"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    for (const [lang, expectedHeading, expectedWeekUnit] of [
      ['en', 'Looking for more options?', '$30/week'],
      ['es', '¿Buscas más opciones?', '$30/semana'],
      ['fr', 'Vous cherchez d’autres options ?', '$30/semaine'],
    ] as const) {
      i18n.setLang(lang);
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelector('.pmo-trigger-heading')?.textContent?.trim(),
      ).toBe(expectedHeading);
      expect(
        fixture.nativeElement.querySelector('[data-testid="more-options-boost-main_banner"] .pmo-boost-price')?.textContent?.trim(),
      ).toBe(expectedWeekUnit);
    }

    i18n.setLang('en');
    fixture.detectChanges();

    await fixture.componentInstance.startOneTimeEventRegistration();
    expect(navSpy).toHaveBeenCalledWith(['/register'], {
      queryParams: {
        vamo_ref: 'amb_01',
        vamo_qr: 'qr_02',
        utm_source: 'flyer',
        lang: 'en',
      },
    });

    await fixture.componentInstance.signInForOneTimeEvent();
    expect(navSpy).toHaveBeenCalledWith(['/login'], {
      queryParams: {
        vamo_ref: 'amb_01',
        vamo_qr: 'qr_02',
        utm_source: 'flyer',
        lang: 'en',
        returnUrl: '/app/billing?package=featured',
      },
    });

    await fixture.componentInstance.signInForBoosts();
    expect(navSpy).toHaveBeenCalledWith(['/login'], {
      queryParams: {
        vamo_ref: 'amb_01',
        vamo_qr: 'qr_02',
        utm_source: 'flyer',
        lang: 'en',
        returnUrl: '/app/promotions',
      },
    });
  });
});
