import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { PricingMoreOptionsComponent } from './pricing-more-options.component';
import { VamoWebsiteMenuComponent } from './vamo-website-menu.component';
import { MobileBusinessLandingComponent } from './mobile-business-landing.component';
import { LoginComponent } from './login.component';
import { OnboardingComponent } from '../onboarding/onboarding.component';
import { BillingComponent } from '../../billing/billing.component';
import { PromotionsComponent } from '../../promotions/promotions.component';
import { FeaturedPackageCheckoutComponent } from '../../../shared/components/featured-package-checkout/featured-package-checkout.component';
import { AuthService } from '../../../core/services/auth.service';
import { BusinessService } from '../../../core/services/business.service';
import { GoogleAuthService } from '../../../core/services/google-auth.service';
import { CustomerErrorService } from '../../../core/services/customer-error.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import {
  AUTHORITATIVE_ADDON_PRODUCT_IDS,
  AUTHORITATIVE_FEATURED_EVENT_PRODUCT_ID,
  StripePlan,
  StripeService,
  classifyAuthoritativeAddonKey,
  resolvePublicAdditionalOptionsCatalog,
} from '../../../core/services/stripe.service';
import {
  capturePromoOffer,
  getAutoApplyPromoCode,
  getSavedPromoCode,
  isFirstMonthFreeSubscriptionOnlyPromo,
} from '../../../core/utils/promo-code.util';
import {
  captureBusinessAcquisition,
  getSavedAcquisitionContext,
  getSavedFeaturedPackageIntent,
  getSavedPlanSelection,
  setSavedPlanSelection,
} from '../../../core/utils/business-acquisition.util';

describe('Integrated Business Portal — 5-Item Website Navigation, Authoritative Additional Pricing & Billing Safeguards', () => {
  const authoritativePlans: StripePlan[] = [
    {
      id: 'price_starter_29',
      name: 'Starter Plan',
      description: '1 active listing',
      amount: 2900,
      currency: 'usd',
      interval: 'month',
      tier: 'starter',
      maxPosts: 1,
      features: ['1 active listing'],
    },
    {
      id: 'price_basic_59',
      name: 'Basic Plan',
      description: '4 active listings',
      amount: 5900,
      currency: 'usd',
      interval: 'month',
      tier: 'basic',
      maxPosts: 4,
      features: ['4 active listings'],
    },
    {
      id: 'price_advanced_99',
      name: 'Advanced Plan',
      description: '8 active listings',
      amount: 9900,
      currency: 'usd',
      interval: 'month',
      tier: 'advanced',
      maxPosts: 8,
      features: ['8 active listings'],
    },
  ];

  const liveStripeAddonPrices = [
    {
      id: 'price_1UkMlx2aqrJCvAj30SfUI41i',
      active: true,
      currency: 'usd',
      type: 'one_time',
      unit_amount: 9900,
      metadata: { vamo_package: 'featured_event', weeks: '4' },
      product: {
        id: AUTHORITATIVE_FEATURED_EVENT_PRODUCT_ID,
        active: true,
        metadata: { package_type: 'featured_event' },
        name: 'VAMO Featured Event Package',
      },
    },
    {
      id: 'price_1UkMlx2aqrJCvAj3NWA6pzHt',
      active: true,
      currency: 'usd',
      type: 'one_time',
      unit_amount: 19800,
      metadata: { vamo_package: 'featured_event', weeks: '8' },
      product: {
        id: AUTHORITATIVE_FEATURED_EVENT_PRODUCT_ID,
        active: true,
        metadata: { package_type: 'featured_event' },
        name: 'VAMO Featured Event Package',
      },
    },
    {
      id: 'price_1UkMly2aqrJCvAj3YweU36ck',
      active: true,
      currency: 'usd',
      type: 'one_time',
      unit_amount: 29700,
      metadata: { vamo_package: 'featured_event', weeks: '12' },
      product: {
        id: AUTHORITATIVE_FEATURED_EVENT_PRODUCT_ID,
        active: true,
        metadata: { package_type: 'featured_event' },
        name: 'VAMO Featured Event Package',
      },
    },
    {
      id: 'price_1U6qKN2aqrJCvAj373PKfuc9',
      active: true,
      currency: 'usd',
      type: 'one_time',
      unit_amount: 3000,
      metadata: {},
      product: {
        id: AUTHORITATIVE_ADDON_PRODUCT_IDS.main_banner,
        active: true,
        name: 'Main Banner',
      },
    },
    {
      id: 'price_1U6qKN2aqrJCvAj3VlXsdcIf',
      active: true,
      currency: 'usd',
      type: 'one_time',
      unit_amount: 1500,
      metadata: {},
      product: {
        id: AUTHORITATIVE_ADDON_PRODUCT_IDS.whats_hot,
        active: true,
        name: 'What’s Hot',
      },
    },
    {
      id: 'price_1U6qKS2aqrJCvAj3usX8mCIS',
      active: true,
      currency: 'usd',
      type: 'one_time',
      unit_amount: 2000,
      metadata: {},
      product: {
        id: AUTHORITATIVE_ADDON_PRODUCT_IDS.single_post,
        active: true,
        name: 'Single post add on',
      },
    },
  ];

  const verifiedCatalog = () =>
    resolvePublicAdditionalOptionsCatalog(liveStripeAddonPrices, {
      stripeVerified: true,
      settingsVerified: true,
      featuredPackageEnabled: true,
    });

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  describe('1. Combined Integration: 5-Item Website Navigation + Collapsible Pricing Running Together', () => {
    it('renders both the 5-item website menu (with Partner Log in & language selector) and collapsed-by-default more-options pricing on mobile and desktop', async () => {
      let resolveCatalog!: (val: any) => void;
      const getCatalogSpy = vi.fn().mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveCatalog = resolve;
          }),
      );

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
              getPlans: vi.fn().mockResolvedValue(authoritativePlans),
              getPublicAdditionalOptionsCatalog: getCatalogSpy,
            },
          },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: {
                data: { surface: 'landing' },
                queryParams: { vamo_ref: 'amb_dr_09', vamo_qr: 'qr_table_4', utm_source: 'flyer' },
                queryParamMap: { get: () => null },
              },
            },
          },
        ],
      }).compileComponents();

      const i18n = TestBed.inject(I18nService);
      i18n.setLang('en');

      // A. Mobile Landing Surface
      const mobileFixture = TestBed.createComponent(MobileBusinessLandingComponent);
      mobileFixture.detectChanges();
      await mobileFixture.whenStable();
      mobileFixture.detectChanges();

      // Header has Partner Log in + EN/ES/FR selector + 5-item website menu
      const mHeader = mobileFixture.nativeElement.querySelector('header.mbl-header') as HTMLElement;
      expect(mHeader.querySelector('[data-testid="mobile-header-login-btn"]')).toBeTruthy();
      expect(mHeader.querySelector('app-language-selector')).toBeTruthy();
      const mMenuToggle = mHeader.querySelector('[data-testid="vamo-website-menu-toggle"]') as HTMLButtonElement;
      expect(mMenuToggle).toBeTruthy();
      mMenuToggle.click();
      mobileFixture.detectChanges();
      const mMenuItems = (Array.from(mHeader.querySelectorAll('.vwm-dropdown-item')) as HTMLAnchorElement[]).map((a) => ({
        text: a.textContent?.trim(),
        href: a.getAttribute('href') || '',
      }));
      expect(mMenuItems.map((i) => i.text)).toEqual([
        'Home',
        'Explore',
        'Travel Guides',
        'For Business',
        'Support',
      ]);
      expect(mMenuItems[0].href).toContain('https://vamo-app.com/');
      expect(mMenuItems[0].href).toContain('vamo_ref=amb_dr_09');
      expect(mMenuItems[0].href).toContain('vamo_qr=qr_table_4');
      expect(mMenuItems[0].href).toContain('utm_source=flyer');
      expect(mMenuItems[1].href).toContain('https://vamo-app.com/discover/');
      expect(mMenuItems[2].href).toContain('https://vamo-app.com/guides/');
      expect(mMenuItems[4].href).toContain('https://vamo-app.com/support');

      // Pricing section keeps 3 plans + First Month Free CTA unchanged, and collapses more-options by default
      const pricingSection = mobileFixture.nativeElement.querySelector('#pricing') as HTMLElement;
      const planCards = Array.from(pricingSection.querySelectorAll('.mbl-plan-card')) as HTMLElement[];
      expect(planCards.length).toBe(3);
      expect(pricingSection.querySelector('.mbl-pricing-cta-wrap')?.textContent).toContain('Start First Month Free');

      const toggleBtn = pricingSection.querySelector('[data-testid="pricing-more-options-toggle"]') as HTMLButtonElement;
      const panel = pricingSection.querySelector('[data-testid="pricing-more-options-panel"]') as HTMLElement;
      expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
      expect(panel.hidden).toBe(true);
      expect(getCatalogSpy).not.toHaveBeenCalled();

      // Expand -> lightweight loading state shown with ZERO unverified prices flashed
      toggleBtn.click();
      mobileFixture.detectChanges();
      expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
      expect(panel.hidden).toBe(false);
      expect(panel.querySelector('[data-testid="more-options-loading"]')).toBeTruthy();
      expect(panel.textContent).not.toContain('$99');
      expect(panel.textContent).not.toContain('$30');

      // Resolve live verified catalog
      resolveCatalog(verifiedCatalog());
      await mobileFixture.whenStable();
      mobileFixture.detectChanges();

      expect(panel.querySelector('[data-testid="more-options-loading"]')).toBeNull();
      const oneTimeCard = panel.querySelector('[data-testid="more-options-one-time-event"]') as HTMLElement;
      expect(oneTimeCard.textContent).toContain('4 weeks');
      expect(oneTimeCard.textContent).toContain('$99');
      expect(oneTimeCard.textContent).toContain('8 weeks');
      expect(oneTimeCard.textContent).toContain('$198');
      expect(oneTimeCard.textContent).toContain('12 weeks');
      expect(oneTimeCard.textContent).toContain('$297');
      expect(oneTimeCard.textContent).toContain('no automatic renewal');

      const boostsCard = panel.querySelector('[data-testid="more-options-boosts"]') as HTMLElement;
      expect(boostsCard.textContent).toContain('Main Banner');
      expect(boostsCard.textContent).toContain('$30/week');
      expect(boostsCard.textContent).toContain("What's Hot");
      expect(boostsCard.textContent).toContain('$15/week');
      expect(boostsCard.textContent).toContain('Additional Post');
      expect(boostsCard.textContent).toContain('$20');

      // B. Desktop LoginComponent has BOTH 5-item website menu in .card-top-actions AND dark-surface collapsed more-options
      const desktopFixture = TestBed.createComponent(LoginComponent);
      desktopFixture.detectChanges();
      expect(desktopFixture.nativeElement.querySelector('.card-top-actions [data-testid="vamo-website-menu"]')).toBeTruthy();
      const desktopMoreOptions = desktopFixture.nativeElement.querySelector(
        'section.login-pricing [data-testid="pricing-more-options"]',
      ) as HTMLElement;
      expect(desktopMoreOptions).toBeTruthy();
      expect(desktopMoreOptions.classList.contains('pmo-shell--dark')).toBe(true);
      expect(
        desktopMoreOptions.querySelector('[data-testid="pricing-more-options-toggle"]')?.getAttribute('aria-expanded'),
      ).toBe('false');
    });

    it('translates both the 5-item navigation and expanded pricing options cleanly across EN, ES, and FR', async () => {
      await TestBed.configureTestingModule({
        imports: [VamoWebsiteMenuComponent, PricingMoreOptionsComponent],
        providers: [
          provideRouter([]),
          {
            provide: StripeService,
            useValue: {
              getPublicAdditionalOptionsCatalog: vi.fn().mockResolvedValue(verifiedCatalog()),
            },
          },
          { provide: ActivatedRoute, useValue: { snapshot: { queryParams: {} } } },
        ],
      }).compileComponents();

      const i18n = TestBed.inject(I18nService);
      i18n.setLang('en');

      const menuFix = TestBed.createComponent(VamoWebsiteMenuComponent);
      const priceFix = TestBed.createComponent(PricingMoreOptionsComponent);
      menuFix.detectChanges();
      priceFix.detectChanges();

      priceFix.componentInstance.toggle();
      await priceFix.whenStable();
      priceFix.detectChanges();

      // Switch to ES
      i18n.setLang('es');
      menuFix.detectChanges();
      priceFix.detectChanges();
      expect(
        Array.from(menuFix.nativeElement.querySelectorAll('.vwm-dropdown-item')).map((el: any) => el.textContent.trim()),
      ).toEqual(['Inicio', 'Explorar', 'Guías de Viaje', 'Para Negocios', 'Soporte']);
      expect(priceFix.nativeElement.textContent).toContain('¿Buscas más opciones?');
      expect(priceFix.nativeElement.textContent).toContain('4 semanas');
      expect(priceFix.nativeElement.textContent).toContain('$30/semana');
      expect(priceFix.nativeElement.textContent).toContain('Publicación Adicional');

      // Switch to FR
      i18n.setLang('fr');
      menuFix.detectChanges();
      priceFix.detectChanges();
      expect(
        Array.from(menuFix.nativeElement.querySelectorAll('.vwm-dropdown-item')).map((el: any) => el.textContent.trim()),
      ).toEqual(['Accueil', 'Explorer', 'Guides de Voyage', 'Entreprises', 'Support']);
      expect(priceFix.nativeElement.textContent).toContain('Vous cherchez d’autres options ?');
      expect(priceFix.nativeElement.textContent).toContain('4 semaines');
      expect(priceFix.nativeElement.textContent).toContain('$30/semaine');
      expect(priceFix.nativeElement.textContent).toContain('Annonce Supplémentaire');

      i18n.setLang('en');
    });
  });

  describe('2. Authoritative Pricing, Failure Handling, Retry & Checkout Price Parity (No Unverified Fallbacks)', () => {
    it('Stripe unavailable: displays zero fallback prices, disables purchase actions, and recovers via localized Retry button', async () => {
      const navigateSpy = vi.fn().mockResolvedValue(true);
      const getCatalogSpy = vi
        .fn()
        .mockResolvedValueOnce(
          resolvePublicAdditionalOptionsCatalog(null, {
            stripeVerified: false,
            settingsVerified: true,
            featuredPackageEnabled: true,
          }),
        )
        .mockResolvedValueOnce(verifiedCatalog());

      await TestBed.configureTestingModule({
        imports: [PricingMoreOptionsComponent],
        providers: [
          { provide: StripeService, useValue: { getPublicAdditionalOptionsCatalog: getCatalogSpy } },
          { provide: Router, useValue: { navigate: navigateSpy } },
          { provide: ActivatedRoute, useValue: { snapshot: { queryParams: {} } } },
        ],
      }).compileComponents();

      const i18n = TestBed.inject(I18nService);
      i18n.setLang('en');

      const fixture = TestBed.createComponent(PricingMoreOptionsComponent);
      fixture.detectChanges();
      fixture.componentInstance.toggle();
      await fixture.whenStable();
      fixture.detectChanges();

      const panelText = fixture.nativeElement.textContent as string;
      // Zero misleading fallback prices shown when Stripe fails
      expect(panelText).not.toContain('$99');
      expect(panelText).not.toContain('$198');
      expect(panelText).not.toContain('$297');
      expect(panelText).not.toContain('$30');
      expect(panelText).not.toContain('$15');
      expect(panelText).not.toContain('$20');

      expect(fixture.nativeElement.querySelector('[data-testid="more-options-one-time-verify-error"]')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('[data-testid="more-options-boosts-verify-error"]')).toBeTruthy();

      // Affected purchase actions are strictly disabled in DOM and blocked programmatically
      const oneTimeBtn = fixture.nativeElement.querySelector(
        '[data-testid="more-options-one-time-register-btn"]',
      ) as HTMLButtonElement;
      const boostBtn = fixture.nativeElement.querySelector(
        '[data-testid="more-options-boosts-login-btn"]',
      ) as HTMLButtonElement;
      expect(oneTimeBtn.disabled).toBe(true);
      expect(boostBtn.disabled).toBe(true);

      await fixture.componentInstance.startOneTimeEventRegistration();
      await fixture.componentInstance.signInForBoosts();
      expect(navigateSpy).not.toHaveBeenCalled();

      // Retry button translates in ES and re-fetches verified catalog cleanly
      i18n.setLang('es');
      fixture.detectChanges();
      const retryBtn = fixture.nativeElement.querySelector(
        '[data-testid="more-options-one-time-retry-btn"]',
      ) as HTMLButtonElement;
      expect(retryBtn.textContent).toContain('Reintentar');

      retryBtn.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(getCatalogSpy).toHaveBeenCalledTimes(2);
      expect(oneTimeBtn.disabled).toBe(false);
      expect(boostBtn.disabled).toBe(false);
      expect(fixture.nativeElement.textContent).toContain('$99');
      expect(fixture.nativeElement.textContent).toContain('$30/semana');
      i18n.setLang('en');
    });

    it('Directus unavailable: never assumes featured package is enabled and disables One-Time Event purchase while keeping Boost Your Visibility active', async () => {
      const navigateSpy = vi.fn().mockResolvedValue(true);
      const directusDownCatalog = resolvePublicAdditionalOptionsCatalog(liveStripeAddonPrices, {
        stripeVerified: true,
        settingsVerified: false,
        featuredPackageEnabled: true, // Even if caller mistakenly passed true, settingsVerified=false must force false!
      });
      expect(directusDownCatalog.featuredPackageEnabled).toBe(false);

      await TestBed.configureTestingModule({
        imports: [PricingMoreOptionsComponent],
        providers: [
          { provide: StripeService, useValue: { getPublicAdditionalOptionsCatalog: vi.fn().mockResolvedValue(directusDownCatalog) } },
          { provide: Router, useValue: { navigate: navigateSpy } },
          { provide: ActivatedRoute, useValue: { snapshot: { queryParams: {} } } },
        ],
      }).compileComponents();

      const fixture = TestBed.createComponent(PricingMoreOptionsComponent);
      fixture.detectChanges();
      fixture.componentInstance.toggle();
      await fixture.whenStable();
      fixture.detectChanges();

      // One-Time Event shows verification alert + Retry, hides unverified package activation, and disables CTA
      expect(fixture.nativeElement.querySelector('[data-testid="more-options-featured-tiers"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="more-options-one-time-verify-error"]')).toBeTruthy();
      const oneTimeBtn = fixture.nativeElement.querySelector(
        '[data-testid="more-options-one-time-register-btn"]',
      ) as HTMLButtonElement;
      expect(oneTimeBtn.disabled).toBe(true);
      await fixture.componentInstance.startOneTimeEventRegistration();
      expect(navigateSpy).not.toHaveBeenCalled();

      // Unaffected Boost Your Visibility still renders live Stripe boost options and remains actionable
      const boostItems = fixture.nativeElement.querySelectorAll('.pmo-boost-item');
      expect(boostItems.length).toBe(3);
      const boostBtn = fixture.nativeElement.querySelector(
        '[data-testid="more-options-boosts-login-btn"]',
      ) as HTMLButtonElement;
      expect(boostBtn.disabled).toBe(false);
      await fixture.componentInstance.signInForBoosts();
      expect(navigateSpy).toHaveBeenCalledTimes(1);
    });

    it('Featured package disabled (settings.featured_package_enabled === false): blocks One-Time Event purchase while preserving Boosts', async () => {
      const navigateSpy = vi.fn().mockResolvedValue(true);
      const disabledCatalog = resolvePublicAdditionalOptionsCatalog(liveStripeAddonPrices, {
        stripeVerified: true,
        settingsVerified: true,
        featuredPackageEnabled: false,
      });

      await TestBed.configureTestingModule({
        imports: [PricingMoreOptionsComponent],
        providers: [
          { provide: StripeService, useValue: { getPublicAdditionalOptionsCatalog: vi.fn().mockResolvedValue(disabledCatalog) } },
          { provide: Router, useValue: { navigate: navigateSpy } },
          { provide: ActivatedRoute, useValue: { snapshot: { queryParams: {} } } },
        ],
      }).compileComponents();

      const fixture = TestBed.createComponent(PricingMoreOptionsComponent);
      fixture.detectChanges();
      fixture.componentInstance.toggle();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="more-options-one-time-unavailable"]')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('[data-testid="more-options-one-time-login-btn"]')).toBeNull();
      const oneTimeBtn = fixture.nativeElement.querySelector(
        '[data-testid="more-options-one-time-register-btn"]',
      ) as HTMLButtonElement;
      expect(oneTimeBtn.disabled).toBe(true);
      await fixture.componentInstance.startOneTimeEventRegistration();
      expect(navigateSpy).not.toHaveBeenCalled();

      expect(fixture.nativeElement.querySelectorAll('.pmo-boost-item').length).toBe(3);
    });

    it('excludes inactive Stripe prices, archived products, recurring prices, and ambiguous product names while guaranteeing advertised prices match checkout prices', () => {
      const mixedStripePrices = [
        // Active 4-week package ($99)
        liveStripeAddonPrices[0],
        // Inactive 8-week package -> must be excluded (NOT replaced by hardcoded $198!)
        { ...liveStripeAddonPrices[1], active: false },
        // Active 12-week package on archived product -> must be excluded
        {
          ...liveStripeAddonPrices[2],
          product: { ...liveStripeAddonPrices[2].product, active: false },
        },
        // Unrelated product with ambiguous "Post" / "Banner" name -> must NEVER match!
        {
          id: 'price_unrelated_blog_post',
          active: true,
          currency: 'usd',
          type: 'one_time',
          unit_amount: 500,
          metadata: {},
          product: { id: 'prod_UNRELATED_999', active: true, name: 'Sponsored Blog Post Banner' },
        },
        // Active Main Banner ($30) and Additional Post ($20); inactive What's Hot excluded
        liveStripeAddonPrices[3],
        { ...liveStripeAddonPrices[4], active: false },
        liveStripeAddonPrices[5],
      ];

      expect(classifyAuthoritativeAddonKey(mixedStripePrices[3])).toBeNull();

      const resolved = resolvePublicAdditionalOptionsCatalog(mixedStripePrices, {
        stripeVerified: true,
        settingsVerified: true,
        featuredPackageEnabled: true,
      });

      // Only the 1 active Featured Event duration (4 weeks = $99) is included
      expect(resolved.featuredEventOptions.map((o) => ({ weeks: o.weeks, priceId: o.priceId, amount: o.amountCents }))).toEqual([
        { weeks: 4, priceId: 'price_1UkMlx2aqrJCvAj30SfUI41i', amount: 9900 },
      ]);

      // Only the 2 active verified Boosts (Main Banner $30, Additional Post $20) are included
      expect(resolved.boostOptions.map((b) => ({ key: b.key, priceId: b.priceId, amount: b.amountCents }))).toEqual([
        { key: 'main_banner', priceId: 'price_1U6qKN2aqrJCvAj373PKfuc9', amount: 3000 },
        { key: 'single_post', priceId: 'price_1U6qKS2aqrJCvAj3usX8mCIS', amount: 2000 },
      ]);

      // Verify advertised prices & priceIds match authoritative checkout prices 1:1
      const fullCatalog = verifiedCatalog();
      for (const advertised of fullCatalog.boostOptions) {
        const rawCheckoutSource = liveStripeAddonPrices.find((p) => p.id === advertised.priceId)!;
        expect(rawCheckoutSource).toBeTruthy();
        expect(advertised.amountCents).toBe(rawCheckoutSource.unit_amount);
        expect(advertised.currency).toBe(rawCheckoutSource.currency);
      }
      for (const advertisedPkg of fullCatalog.featuredEventOptions) {
        const rawPkgSource = liveStripeAddonPrices.find((p) => p.id === advertisedPkg.priceId)!;
        expect(rawPkgSource).toBeTruthy();
        expect(advertisedPkg.amountCents).toBe(rawPkgSource.unit_amount);
        expect(advertisedPkg.currency).toBe(rawPkgSource.currency);
      }
    });
  });

  describe('3. Billing, Promotional (Vamo_go), Attribution, Subscriber Boost Workflow & Duplicate-Click Safeguards', () => {
    it('preserves ambassador vamo_ref, vamo_qr, and UTMs while stripping Vamo_go on One-Time Event registration and syncing referral through Onboarding -> /app/billing?package=featured', async () => {
      capturePromoOffer('Vamo_go');
      setSavedPlanSelection('basic');
      const navigateSpy = vi.fn().mockResolvedValue(true);

      await TestBed.configureTestingModule({
        imports: [PricingMoreOptionsComponent],
        providers: [
          { provide: StripeService, useValue: { getPublicAdditionalOptionsCatalog: vi.fn().mockResolvedValue(verifiedCatalog()) } },
          { provide: Router, useValue: { navigate: navigateSpy } },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: {
                queryParams: {
                  vamo_ref: 'amb_lt_carlos',
                  vamo_qr: 'qr_poster_07',
                  utm_source: 'instagram',
                  utm_campaign: 'lt_festival',
                  promo: 'Vamo_go',
                  offer: 'first_month_free',
                  plan: 'basic',
                },
              },
            },
          },
        ],
      }).compileComponents();

      const fixture = TestBed.createComponent(PricingMoreOptionsComponent);
      fixture.detectChanges();
      fixture.componentInstance.toggle();
      await fixture.whenStable();
      fixture.detectChanges();

      await fixture.componentInstance.startOneTimeEventRegistration();
      expect(getAutoApplyPromoCode()).toBeNull();
      expect(getSavedPromoCode()).toBeNull();
      expect(getSavedPlanSelection()).toBeNull();
      expect(getSavedFeaturedPackageIntent()).toBe(true);
      expect(navigateSpy).toHaveBeenCalledWith(['/register'], {
        queryParams: {
          vamo_ref: 'amb_lt_carlos',
          vamo_qr: 'qr_poster_07',
          utm_source: 'instagram',
          utm_campaign: 'lt_festival',
          lang: 'en',
          package: 'featured',
        },
      });

      // Verify Onboarding completion syncs ambassador referral & routes to /app/billing?package=featured without Vamo_go
      TestBed.resetTestingModule();
      capturePromoOffer('Vamo_go');
      captureBusinessAcquisition(null, '/register?package=featured&vamo_ref=amb_lt_carlos&vamo_qr=qr_poster_07&lang=en');

      const userSubject = new BehaviorSubject<any>({
        id: 'u-feat-1',
        email: 'festival@vamo.do',
        provider_link: null,
      });
      const authSpy: any = {
        userSubject,
        get currentUser() {
          return userSubject.getValue();
        },
        getAccessToken: vi.fn().mockResolvedValue('tok_live_123'),
        register: vi.fn(),
        login: vi.fn(),
        createProviderAndLink: vi.fn().mockImplementation(async () => {
          userSubject.next({
            id: 'u-feat-1',
            email: 'festival@vamo.do',
            provider_link: { id: 'prov-feat-99', name: 'Bachata Beach Fest' },
          });
        }),
      };
      const obRouterSpy = {
        url: '/register?package=featured&vamo_ref=amb_lt_carlos&vamo_qr=qr_poster_07&lang=en',
        navigate: vi.fn().mockResolvedValue(true),
        navigateByUrl: vi.fn().mockResolvedValue(true),
      };
      const fetchSpy = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ synced: true }),
      });
      vi.stubGlobal('fetch', fetchSpy);

      try {
        await TestBed.configureTestingModule({
          imports: [OnboardingComponent],
          providers: [
            { provide: AuthService, useValue: authSpy },
            {
              provide: GoogleAuthService,
              useValue: {
                loadGoogleScript: vi.fn().mockRejectedValue(new Error('GOOGLE_SDK_UNAVAILABLE')),
                renderButton: vi.fn(),
              },
            },
            {
              provide: BusinessService,
              useValue: {
                getAreas: vi.fn().mockResolvedValue([
                  { id: 'area-lt', name: 'Las Terrenas', slug: 'las_terrenas', emoji: '🏖️', latitude: 19.31, longitude: -69.54 },
                ]),
              },
            },
            { provide: Router, useValue: obRouterSpy },
            {
              provide: ActivatedRoute,
              useValue: {
                snapshot: {
                  routeConfig: { path: 'register' },
                  queryParams: { package: 'featured', vamo_ref: 'amb_lt_carlos', vamo_qr: 'qr_poster_07', lang: 'en' },
                  queryParamMap: {
                    get: (k: string) =>
                      k === 'package'
                        ? 'featured'
                        : k === 'vamo_ref'
                          ? 'amb_lt_carlos'
                          : k === 'vamo_qr'
                            ? 'qr_poster_07'
                            : null,
                  },
                },
              },
            },
            CustomerErrorService,
          ],
        }).compileComponents();

        const obFixture = TestBed.createComponent(OnboardingComponent);
        const ob = obFixture.componentInstance;
        await ob.ngOnInit();

        expect(ob.hasAutoPromoOffer()).toBe(false);
        expect(getSavedAcquisitionContext().vamo_ref).toBe('amb_lt_carlos');
        expect(getSavedAcquisitionContext().vamo_qr).toBe('qr_poster_07');

        ob.selectedArea.set({ id: 'area-lt', name: 'Las Terrenas', slug: 'las_terrenas', emoji: '🏖️', latitude: 19.31, longitude: -69.54 });
        ob.businessName = 'Bachata Beach Fest';
        ob.businessType = 'other';
        ob.businessDescription = 'Annual beachfront music and cultural celebration in Las Terrenas.';
        ob.businessPhone = '+1 809-555-0144';
        ob.waNumberSameAsPhone = true;
        ob.businessAddress = 'Playa Las Ballenas';

        await ob.submitBusinessDetails();

        expect(fetchSpy).toHaveBeenCalledWith(
          '/api/referral/registration',
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining('"vamo_ref":"amb_lt_carlos"'),
          }),
        );
        expect(obRouterSpy.navigate).toHaveBeenCalledWith(['/app/billing'], {
          queryParams: { package: 'featured' },
          replaceUrl: true,
        });
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('accepts Vamo_go on eligible monthly subscriptions, rejects Vamo_go on all one-time purchases/boosts, and preserves legitimate unrelated one-time promo codes', async () => {
      expect(isFirstMonthFreeSubscriptionOnlyPromo('Vamo_go')).toBe(true);
      expect(isFirstMonthFreeSubscriptionOnlyPromo('promo_1UY9f82aqrJCvAj3oufjJ81Z')).toBe(true);
      expect(isFirstMonthFreeSubscriptionOnlyPromo('SUB_REPEAT', { duration: 'repeating' })).toBe(true);
      expect(isFirstMonthFreeSubscriptionOnlyPromo('BOOST10', { promoCodeId: 'promo_once_10', duration: 'once' })).toBe(false);

      // A. Monthly subscription with Vamo_go -> Accepted ($0 due today)
      capturePromoOffer('Vamo_go');
      const subStripeSpy: any = {
        getSubscription: vi.fn().mockResolvedValue(null),
        getPlans: vi.fn().mockResolvedValue(authoritativePlans),
        getAddonPrices: vi.fn().mockResolvedValue([]),
        getSavedPaymentMethods: vi.fn().mockResolvedValue({ paymentMethods: [], defaultPaymentMethodId: null, defaultVerified: true }),
        getBillingHistory: vi.fn().mockResolvedValue([]),
        getCheckoutPromo: vi.fn().mockResolvedValue(null),
        getFeaturedPackageEnabled: vi.fn().mockResolvedValue(true),
        previewSubscriptionCheckout: vi.fn().mockResolvedValue({
          verified: true,
          verificationStatus: 'verified',
          couponState: 'verified_applied',
          verificationReference: 'sref_sub_vamo_go',
          priceId: 'price_basic_59',
          planName: 'Basic Plan',
          interval: 'month',
          currency: 'usd',
          subtotal: 5900,
          discountAmount: 5900,
          tax: 0,
          amountDueToday: 0,
          renewalAmount: 5900,
          renewalInterval: 'month',
          promoCode: 'Vamo_go',
          promoCodeId: 'promo_1UY9f82aqrJCvAj3oufjJ81Z',
          promoPercentOff: 100,
          couponDuration: 'repeating',
          couponDurationInMonths: 1,
          expiresAt: Date.now() + 600_000,
        }),
        mountDeferredPaymentElement: vi.fn().mockResolvedValue({ stripe: {}, elements: {} }),
        planTitleKey: vi.fn((n: string) => n || ''),
        formatPrice: vi.fn((amt: number) => `$${((amt || 0) / 100).toFixed(0)}`),
        formatExactPrice: vi.fn((amt: number) => `$${((amt || 0) / 100).toFixed(2)}`),
        isPlanChangePromoSupported: vi.fn().mockReturnValue(false),
        cleanup: vi.fn(),
        cleanupCardSetup: vi.fn(),
      };

      await TestBed.configureTestingModule({
        imports: [BillingComponent],
        providers: [
          { provide: StripeService, useValue: subStripeSpy },
          {
            provide: AuthService,
            useValue: {
              currentUser: { id: 'u1', email: 'new@vamo.do', provider_link: { id: 'p1', name: 'Sol' } },
              waitForInitialAuth: vi.fn().mockResolvedValue({ id: 'u1', email: 'new@vamo.do', provider_link: { id: 'p1', name: 'Sol' } }),
            },
          },
          { provide: BusinessService, useValue: { getEventsForProvider: vi.fn().mockResolvedValue([]), getFeaturedPackagesForProvider: vi.fn().mockResolvedValue([]) } },
          { provide: Router, useValue: { url: '/app/billing?plan=basic', navigate: vi.fn() } },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: {
                queryParams: { plan: 'basic' },
                queryParamMap: { get: (k: string) => (k === 'plan' ? 'basic' : null) },
              },
            },
          },
        ],
      }).compileComponents();

      const subBillingFix = TestBed.createComponent(BillingComponent);
      const subBilling = subBillingFix.componentInstance;
      await subBilling.ngOnInit();
      await subBillingFix.whenStable();
      expect(subBilling.couponCode()).toBe('Vamo_go');
      expect(subBilling.couponState()).toBe('verified_applied');
      expect(subBilling.checkoutPreview()?.amountDueToday).toBe(0);

      // B. Single Post Add-On rejects Vamo_go, but accepts legitimate one-time BOOST10 promo code
      TestBed.resetTestingModule();
      const addonValidateSpy = vi.fn().mockResolvedValue({
        valid: true,
        promoCodeId: 'promo_once_10',
        name: '10% Off Add-On',
        percentOff: 10,
        duration: 'once',
      });
      await TestBed.configureTestingModule({
        imports: [BillingComponent],
        providers: [
          {
            provide: StripeService,
            useValue: {
              ...subStripeSpy,
              getAddonPrices: vi.fn().mockResolvedValue([
                {
                  id: 'price_1U6qKS2aqrJCvAj3usX8mCIS',
                  name: 'Single post add on',
                  productName: 'Single post add on',
                  productId: AUTHORITATIVE_ADDON_PRODUCT_IDS.single_post,
                  addonKey: 'single_post',
                  description: '+1 post',
                  amount: 2000,
                  currency: 'usd',
                  interval: 'one_time',
                },
              ]),
              validatePromoCode: addonValidateSpy,
            },
          },
          {
            provide: AuthService,
            useValue: {
              currentUser: { id: 'u-b1', email: 'org@vamo.do', provider_link: { id: 'p-b1', name: 'LT Events' } },
              waitForInitialAuth: vi.fn().mockResolvedValue({ id: 'u-b1', email: 'org@vamo.do', provider_link: { id: 'p-b1', name: 'LT Events' } }),
            },
          },
          { provide: BusinessService, useValue: { getEventsForProvider: vi.fn().mockResolvedValue([]), getFeaturedPackagesForProvider: vi.fn().mockResolvedValue([]) } },
          { provide: Router, useValue: { url: '/app/billing?package=featured', navigate: vi.fn() } },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: {
                queryParams: { package: 'featured' },
                queryParamMap: { get: (k: string) => (k === 'package' ? 'featured' : null) },
              },
            },
          },
        ],
      }).compileComponents();

      const addonBilling = TestBed.createComponent(BillingComponent).componentInstance;
      await addonBilling.ngOnInit();
      addonBilling.addonCouponCode.set('Vamo_go');
      await addonBilling.applyAddonPromoCode();
      expect(addonValidateSpy).not.toHaveBeenCalled();
      expect(addonBilling.addonPromoResult()).toBeNull();
      expect(addonBilling.addonCouponError()).toContain('cannot be used');

      addonBilling.addonCouponCode.set('BOOST10');
      await addonBilling.applyAddonPromoCode();
      expect(addonValidateSpy).toHaveBeenCalledWith('BOOST10', 'price_1U6qKS2aqrJCvAj3usX8mCIS');
      expect(addonBilling.addonPromoResult()?.promoCodeId).toBe('promo_once_10');
      expect(addonBilling.addonCouponError()).toBeNull();
    });

    it('completes existing subscriber boost purchase workflow and prevents duplicate checkout creation across rapid double-clicks', async () => {
      // 1. Duplicate navigation clicks on PricingMoreOptionsComponent trigger router.navigate only ONCE
      let resolveNav!: (ok: boolean) => void;
      const slowNavigateSpy = vi.fn().mockImplementation(
        () =>
          new Promise<boolean>((r) => {
            resolveNav = r;
          }),
      );

      await TestBed.configureTestingModule({
        imports: [PricingMoreOptionsComponent],
        providers: [
          { provide: StripeService, useValue: { getPublicAdditionalOptionsCatalog: vi.fn().mockResolvedValue(verifiedCatalog()) } },
          { provide: Router, useValue: { navigate: slowNavigateSpy } },
          { provide: ActivatedRoute, useValue: { snapshot: { queryParams: { vamo_ref: 'amb_dup_1' } } } },
        ],
      }).compileComponents();

      const pmoFix = TestBed.createComponent(PricingMoreOptionsComponent);
      pmoFix.detectChanges();
      pmoFix.componentInstance.toggle();
      await pmoFix.whenStable();
      pmoFix.detectChanges();

      const click1 = pmoFix.componentInstance.startOneTimeEventRegistration();
      const click2 = pmoFix.componentInstance.startOneTimeEventRegistration();
      expect(slowNavigateSpy).toHaveBeenCalledTimes(1);
      resolveNav(true);
      await Promise.all([click1, click2]);

      // 2. Duplicate purchase clicks on FeaturedPackageCheckoutComponent create PaymentIntent only ONCE
      TestBed.resetTestingModule();
      let resolveFpCreate!: (res: any) => void;
      const createFpPaymentSpy = vi.fn().mockImplementation(
        () =>
          new Promise((r) => {
            resolveFpCreate = r;
          }),
      );
      await TestBed.configureTestingModule({
        imports: [FeaturedPackageCheckoutComponent],
        providers: [
          {
            provide: StripeService,
            useValue: {
              getFeaturedPackageOffer: vi.fn().mockResolvedValue({
                enabled: true,
                today: '2026-12-26',
                eventEnd: '2027-03-01',
                endsWithBanner: false,
                options: [
                  {
                    priceId: 'price_1UkMlx2aqrJCvAj30SfUI41i',
                    weeks: 4,
                    months: 1,
                    amount: 9900,
                    currency: 'usd',
                    available: true,
                    earliestStart: '2026-12-27',
                    latestStart: '2027-01-20',
                    startRanges: [{ from: '2026-12-27', to: '2027-01-20' }],
                  },
                ],
              }),
              createFeaturedPackagePayment: createFpPaymentSpy,
              mountPaymentElement: vi.fn().mockResolvedValue({ stripe: {}, elements: {} }),
              cleanup: vi.fn(),
            },
          },
        ],
      }).compileComponents();

      const fpFix = TestBed.createComponent(FeaturedPackageCheckoutComponent);
      fpFix.componentInstance.eventId = 'ev-festival-1';
      await fpFix.componentInstance.loadOffer();
      fpFix.componentInstance.acceptTerms.set(true);
      fpFix.detectChanges();

      const fpClick1 = fpFix.componentInstance.initiatePayment();
      const fpClick2 = fpFix.componentInstance.initiatePayment();
      expect(createFpPaymentSpy).toHaveBeenCalledTimes(1);
      resolveFpCreate({
        packageId: 'pkg_1',
        clientSecret: 'pi_fp_secret_1',
        paymentIntentId: 'pi_fp_1',
        bannerStart: '2026-12-27',
        bannerEnd: '2027-01-24',
        amount: 9900,
        currency: 'usd',
      });
      await Promise.all([fpClick1, fpClick2]);

      // 3. Existing subscriber boost purchase workflow + duplicate purchase click prevention in PromotionsComponent
      TestBed.resetTestingModule();
      let resolveBoostCreate!: (res: any) => void;
      const createAddonPaymentSpy = vi.fn().mockImplementation(
        () =>
          new Promise((r) => {
            resolveBoostCreate = r;
          }),
      );
      const applyAddonSpy = vi.fn().mockResolvedValue({ success: true });
      const confirmSavedSpy = vi.fn().mockResolvedValue({ paymentIntentId: 'pi_boost_1' });

      await TestBed.configureTestingModule({
        imports: [PromotionsComponent],
        providers: [
          provideRouter([]),
          {
            provide: StripeService,
            useValue: {
              getAddonPrices: vi.fn().mockResolvedValue([
                {
                  id: 'price_1U6qKN2aqrJCvAj373PKfuc9',
                  name: 'Main Banner',
                  productName: 'Main Banner',
                  productId: AUTHORITATIVE_ADDON_PRODUCT_IDS.main_banner,
                  addonKey: 'main_banner',
                  description: 'Main banner 7 days',
                  amount: 3000,
                  currency: 'usd',
                  interval: 'one_time',
                },
              ]),
              getSavedPaymentMethods: vi.fn().mockResolvedValue([
                { id: 'pm_card_visa', brand: 'visa', last4: '4242', expMonth: 12, expYear: 2028 },
              ]),
              getBoostAvailability: vi.fn().mockResolvedValue({
                mainBanner: { count: 1, limit: 5, nextAvailableDate: null },
                whatsHot: { count: 2, limit: 10, nextAvailableDate: null },
              }),
              createAddonPayment: createAddonPaymentSpy,
              confirmWithSavedMethod: confirmSavedSpy,
              applyAddon: applyAddonSpy,
              formatPrice: vi.fn((amt: number) => `$${((amt || 0) / 100).toFixed(0)}`),
              formatExactPrice: vi.fn((amt: number) => `$${((amt || 0) / 100).toFixed(2)}`),
              cleanup: vi.fn(),
            },
          },
          {
            provide: AuthService,
            useValue: {
              currentUser: {
                id: 'u-sub-1',
                email: 'partner@vamo.do',
                provider_link: { id: 'prov-sub-1', name: 'Playa Club', subscription_tier: 'basic' },
              },
              waitForInitialAuth: vi.fn().mockResolvedValue({
                id: 'u-sub-1',
                email: 'partner@vamo.do',
                provider_link: { id: 'prov-sub-1', name: 'Playa Club', subscription_tier: 'basic' },
              }),
            },
          },
          {
            provide: BusinessService,
            useValue: {
              getEventsForProvider: vi.fn().mockResolvedValue([
                {
                  id: 'ev-pub-1',
                  name: 'Friday Sunset DJ',
                  status: 'published',
                  startDate: '2027-01-15T18:00:00Z',
                  is_main_banner: false,
                  is_whats_hot: false,
                  areas: [{ areas_id: 'area-lt' }],
                },
              ]),
              getAreas: vi.fn().mockResolvedValue([]),
            },
          },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: { queryParamMap: { get: () => null } },
              queryParamMap: of({ get: () => null }),
            },
          },
        ],
      }).compileComponents();

      const promoFix = TestBed.createComponent(PromotionsComponent);
      const promo = promoFix.componentInstance;
      promoFix.detectChanges();
      await promo.loadData();
      await promo.onEventSelected('ev-pub-1');

      // What's Hot was omitted from Stripe prices -> disabled & unselectable; Main Banner ($30) is selectable
      expect(promo.isWhatsHotDisabled()).toBe(true);
      expect(promo.isMainBannerDisabled()).toBe(false);

      promo.togglePlacement('main_banner');
      expect(promo.selectedPlacements().has('main_banner')).toBe(true);

      // Rapid double-click on proceedToPayment creates only ONE addon payment
      const boostClick1 = promo.proceedToPayment();
      const boostClick2 = promo.proceedToPayment();
      await Promise.resolve();
      await Promise.resolve();
      expect(createAddonPaymentSpy).toHaveBeenCalledTimes(1);
      expect(createAddonPaymentSpy).toHaveBeenCalledWith(
        'price_1U6qKN2aqrJCvAj373PKfuc9',
        'main_banner',
        'prov-sub-1',
        'ev-pub-1',
        undefined,
      );

      resolveBoostCreate({ clientSecret: 'pi_boost_secret_1', paymentIntentId: 'pi_boost_1' });
      await Promise.all([boostClick1, boostClick2]);
      expect(confirmSavedSpy).toHaveBeenCalledTimes(1);
      expect(applyAddonSpy).toHaveBeenCalledWith('main_banner', undefined, 'ev-pub-1', undefined);
    });
  });
});
