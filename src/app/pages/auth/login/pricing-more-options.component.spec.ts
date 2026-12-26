import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { PricingMoreOptionsComponent } from './pricing-more-options.component';
import { MobileBusinessLandingComponent } from './mobile-business-landing.component';
import { LoginComponent } from './login.component';
import { OnboardingComponent } from '../onboarding/onboarding.component';
import { BillingComponent } from '../../billing/billing.component';
import { PromotionsComponent } from '../../promotions/promotions.component';
import { AuthService } from '../../../core/services/auth.service';
import { BusinessService } from '../../../core/services/business.service';
import { GoogleAuthService } from '../../../core/services/google-auth.service';
import { CustomerErrorService } from '../../../core/services/customer-error.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import {
  StripePlan,
  StripeService,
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

describe('Landing Page Pricing — Collapsible "Looking for more options?" Section & Billing Safeguards', () => {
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
      metadata: { months: '1', vamo_package: 'featured_event', weeks: '4' },
      product: { id: 'prod_Vlubw4uSqTOOMn', name: 'VAMO Featured Event Package' },
    },
    {
      id: 'price_1UkMlx2aqrJCvAj3NWA6pzHt',
      active: true,
      currency: 'usd',
      type: 'one_time',
      unit_amount: 19800,
      metadata: { months: '2', vamo_package: 'featured_event', weeks: '8' },
      product: { id: 'prod_Vlubw4uSqTOOMn', name: 'VAMO Featured Event Package' },
    },
    {
      id: 'price_1UkMly2aqrJCvAj3YweU36ck',
      active: true,
      currency: 'usd',
      type: 'one_time',
      unit_amount: 29700,
      metadata: { months: '3', vamo_package: 'featured_event', weeks: '12' },
      product: { id: 'prod_Vlubw4uSqTOOMn', name: 'VAMO Featured Event Package' },
    },
    {
      id: 'price_1U6qKS2aqrJCvAj3usX8mCIS',
      active: true,
      currency: 'usd',
      type: 'one_time',
      unit_amount: 2000,
      metadata: {},
      product: { id: 'prod_UAJqAO7BLExR2Q', name: 'Single post add on' },
    },
    {
      id: 'price_1U6qKN2aqrJCvAj373PKfuc9',
      active: true,
      currency: 'usd',
      type: 'one_time',
      unit_amount: 3000,
      metadata: {},
      product: { id: 'prod_U9wYG5q2FswzWb', name: 'Main Banner' },
    },
    {
      id: 'price_1U6qKN2aqrJCvAj3VlXsdcIf',
      active: true,
      currency: 'usd',
      type: 'one_time',
      unit_amount: 1500,
      metadata: {},
      product: { id: 'prod_U9wXJmWoSk6Tc4', name: 'What’s Hot' },
    },
  ];

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  describe('1. Placement, Default Collapsed State & Mobile/Desktop Design Parity', () => {
    it('renders collapsed by default below the 3 subscription plans and first-month-free CTA on mobile without altering existing plans', async () => {
      const getCatalogSpy = vi
        .fn()
        .mockResolvedValue(resolvePublicAdditionalOptionsCatalog(liveStripeAddonPrices, true));

      await TestBed.configureTestingModule({
        imports: [MobileBusinessLandingComponent],
        providers: [
          {
            provide: StripeService,
            useValue: {
              getPlans: vi.fn().mockResolvedValue(authoritativePlans),
              getPublicAdditionalOptionsCatalog: getCatalogSpy,
            },
          },
          {
            provide: Router,
            useValue: { url: '/', navigate: vi.fn().mockResolvedValue(true) },
          },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: { queryParams: {}, queryParamMap: { get: () => null } },
            },
          },
        ],
      }).compileComponents();

      const i18n = TestBed.inject(I18nService);
      i18n.setLang('en');

      const fixture = TestBed.createComponent(MobileBusinessLandingComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const pricingSection = fixture.nativeElement.querySelector('#pricing') as HTMLElement;
      expect(pricingSection).toBeTruthy();

      // Verify 3 existing subscription plans and First Month Free CTA remain untouched
      const planCards = Array.from(pricingSection.querySelectorAll('.mbl-plan-card')) as HTMLElement[];
      expect(planCards.length).toBe(3);
      expect(planCards[0].textContent).toContain('Starter');
      expect(planCards[0].textContent).toContain('$29');
      expect(planCards[1].textContent).toContain('Basic');
      expect(planCards[1].textContent).toContain('$59');
      expect(planCards[2].textContent).toContain('Advanced');
      expect(planCards[2].textContent).toContain('$99');

      const pricingContainer = pricingSection.querySelector('.mbl-container') as HTMLElement;
      const pricingCtaWrap = pricingContainer.querySelector('.mbl-pricing-cta-wrap') as HTMLElement;
      expect(pricingCtaWrap.textContent).toContain('Start First Month Free');

      // Verify more-options component is placed AFTER .mbl-pricing-cta-wrap inside #pricing .mbl-container
      const moreOptionsEl = pricingContainer.querySelector('[data-testid="pricing-more-options"]') as HTMLElement;
      expect(moreOptionsEl).toBeTruthy();
      expect(moreOptionsEl.classList.contains('pmo-shell--light')).toBe(true);
      const children = Array.from(pricingContainer.children);
      const ctaIdx = children.indexOf(pricingCtaWrap);
      const moreOptionsHostIdx = children.findIndex((el) => Boolean(el.querySelector('app-pricing-more-options')));
      expect(ctaIdx).toBeGreaterThan(-1);
      expect(moreOptionsHostIdx).toBeGreaterThan(ctaIdx);

      // Default collapsed state + zero extra catalog fetch prior to user expansion
      const toggleBtn = moreOptionsEl.querySelector('[data-testid="pricing-more-options-toggle"]') as HTMLButtonElement;
      const panel = moreOptionsEl.querySelector('[data-testid="pricing-more-options-panel"]') as HTMLElement;
      expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
      expect(panel.hidden).toBe(true);
      expect(toggleBtn.textContent).toContain('Looking for more options?');
      expect(toggleBtn.textContent).toContain('One-time events & promotional boosts.');
      expect(getCatalogSpy).not.toHaveBeenCalled();

      // Expand and verify lazy catalog hydration + exact required subsections
      toggleBtn.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
      expect(panel.hidden).toBe(false);
      expect(getCatalogSpy).toHaveBeenCalledTimes(1);

      const oneTimeCard = panel.querySelector('[data-testid="more-options-one-time-event"]') as HTMLElement;
      const boostsCard = panel.querySelector('[data-testid="more-options-boosts"]') as HTMLElement;
      expect(oneTimeCard.textContent).toContain('One-Time Event');
      expect(oneTimeCard.textContent).toContain(
        'Promote a single event without committing to a monthly subscription.',
      );
      expect(oneTimeCard.textContent).toContain('One-time payment · No subscription');
      expect(oneTimeCard.textContent).toContain('$99 USD');
      expect(oneTimeCard.textContent).toContain('$198 USD');
      expect(oneTimeCard.textContent).toContain('$297 USD');

      expect(boostsCard.textContent).toContain('Boost Your Visibility');
      expect(boostsCard.textContent).toContain(
        'Give your listings additional exposure with VAMO promotional boosts.',
      );
      expect(boostsCard.textContent).toContain('One-time add-ons · Active subscription required');
      expect(boostsCard.textContent).toContain('Main Banner Boost');
      expect(boostsCard.textContent).toContain('$30 USD');
      expect(boostsCard.textContent).toContain("What's Hot Boost");
      expect(boostsCard.textContent).toContain('$15 USD');
      expect(boostsCard.textContent).toContain('Single Post Add-On');
      expect(boostsCard.textContent).toContain('$20 USD');
    });

    it('renders collapsed by default with dark surface styling below the 3 subscription cards on desktop LoginComponent', async () => {
      await TestBed.configureTestingModule({
        imports: [LoginComponent],
        providers: [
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
              getPublicAdditionalOptionsCatalog: vi
                .fn()
                .mockResolvedValue(resolvePublicAdditionalOptionsCatalog(liveStripeAddonPrices, true)),
            },
          },
          {
            provide: Router,
            useValue: { url: '/', navigate: vi.fn().mockResolvedValue(true), navigateByUrl: vi.fn() },
          },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: { data: { surface: 'landing' }, queryParams: {}, queryParamMap: { get: () => null } },
            },
          },
        ],
      }).compileComponents();

      const i18n = TestBed.inject(I18nService);
      i18n.setLang('en');

      const fixture = TestBed.createComponent(LoginComponent);
      fixture.detectChanges();

      const desktopPricing = fixture.nativeElement.querySelector('section.login-pricing') as HTMLElement;
      expect(desktopPricing).toBeTruthy();
      const desktopPlanTitles = Array.from(desktopPricing.querySelectorAll(':scope > div > div > h3')).map((h) =>
        h.textContent?.trim(),
      );
      expect(desktopPlanTitles).toEqual(['Starter', 'Basic', 'Advanced']);

      const desktopMoreOptions = desktopPricing.querySelector(
        '[data-testid="pricing-more-options"]',
      ) as HTMLElement;
      expect(desktopMoreOptions).toBeTruthy();
      expect(desktopMoreOptions.classList.contains('pmo-shell--dark')).toBe(true);

      const toggle = desktopMoreOptions.querySelector(
        '[data-testid="pricing-more-options-toggle"]',
      ) as HTMLButtonElement;
      const panel = desktopMoreOptions.querySelector(
        '[data-testid="pricing-more-options-panel"]',
      ) as HTMLElement;
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(panel.hidden).toBe(true);
    });
  });

  describe('2. Multilingual EN / ES / FR Localization & Dynamic Catalog Resolution', () => {
    it('translates headings, descriptions, payment badges, durations, and eligibility notes across EN, ES, and FR', async () => {
      await TestBed.configureTestingModule({
        imports: [PricingMoreOptionsComponent],
        providers: [
          {
            provide: StripeService,
            useValue: {
              getPublicAdditionalOptionsCatalog: vi
                .fn()
                .mockResolvedValue(resolvePublicAdditionalOptionsCatalog(liveStripeAddonPrices, true)),
            },
          },
          { provide: Router, useValue: { navigate: vi.fn().mockResolvedValue(true) } },
          { provide: ActivatedRoute, useValue: { snapshot: { queryParams: {} } } },
        ],
      }).compileComponents();

      const i18n = TestBed.inject(I18nService);
      i18n.setLang('en');

      const fixture = TestBed.createComponent(PricingMoreOptionsComponent);
      fixture.detectChanges();

      const toggle = fixture.nativeElement.querySelector(
        '[data-testid="pricing-more-options-toggle"]',
      ) as HTMLButtonElement;
      toggle.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain('Looking for more options?');
      expect(fixture.nativeElement.textContent).toContain('One-time events & promotional boosts.');
      expect(fixture.nativeElement.textContent).toContain('One-Time Event');
      expect(fixture.nativeElement.textContent).toContain('Boost Your Visibility');

      i18n.setLang('es');
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('¿Buscas más opciones?');
      expect(fixture.nativeElement.textContent).toContain('Eventos únicos e impulsos promocionales.');
      expect(fixture.nativeElement.textContent).toContain('Evento Único');
      expect(fixture.nativeElement.textContent).toContain(
        'Promociona un solo evento sin comprometerte a una suscripción mensual.',
      );
      expect(fixture.nativeElement.textContent).toContain('Impulsa tu Visibilidad');
      expect(fixture.nativeElement.textContent).toContain(
        'Dale mayor exposición a tus publicaciones con los impulsos promocionales de VAMO.',
      );

      i18n.setLang('fr');
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Vous cherchez d’autres options ?');
      expect(fixture.nativeElement.textContent).toContain('Événements ponctuels et boosts promotionnels.');
      expect(fixture.nativeElement.textContent).toContain('Événement Ponctuel');
      expect(fixture.nativeElement.textContent).toContain(
        'Faites la promotion d’un seul événement sans souscrire à un abonnement mensuel.',
      );
      expect(fixture.nativeElement.textContent).toContain('Boostez votre Visibilité');
      expect(fixture.nativeElement.textContent).toContain(
        'Offrez davantage de visibilité à vos annonces grâce aux boosts promotionnels VAMO.',
      );

      i18n.setLang('en');
    });

    it('resolves authoritative Stripe prices dynamically and hides One-Time Event purchase buttons when featured_package_enabled is false', () => {
      const updatedPrices = liveStripeAddonPrices.map((p) =>
        p.id === 'price_1UkMlx2aqrJCvAj30SfUI41i' ? { ...p, unit_amount: 10900 } : p,
      );
      const resolved = resolvePublicAdditionalOptionsCatalog(updatedPrices, false);
      expect(resolved.featuredPackageEnabled).toBe(false);
      expect(resolved.featuredEventOptions.map((o) => o.amountMajor)).toEqual([109, 198, 297]);
      expect(resolved.boostOptions.map((b) => ({ key: b.key, amount: b.amountMajor }))).toEqual([
        { key: 'main_banner', amount: 30 },
        { key: 'whats_hot', amount: 15 },
        { key: 'single_post', amount: 20 },
      ]);
    });
  });

  describe('3. Registration, Login Routing, Ambassador Attribution & First-Month-Free (Vamo_go) Safeguards', () => {
    it('strips Vamo_go promo/offer/plan while preserving ambassador vamo_ref, vamo_qr, UTMs, and lang on One-Time Event and Boost actions', async () => {
      // Simulate visitor who previously triggered Vamo_go and selected Basic plan on an ambassador referral link
      capturePromoOffer('Vamo_go');
      setSavedPlanSelection('basic');
      expect(getAutoApplyPromoCode()).toBe('Vamo_go');
      expect(getSavedPromoCode()).toBe('Vamo_go');
      expect(getSavedPlanSelection()).toBe('basic');

      const navigateSpy = vi.fn().mockResolvedValue(true);

      await TestBed.configureTestingModule({
        imports: [PricingMoreOptionsComponent],
        providers: [
          {
            provide: StripeService,
            useValue: {
              getPublicAdditionalOptionsCatalog: vi
                .fn()
                .mockResolvedValue(resolvePublicAdditionalOptionsCatalog(liveStripeAddonPrices, true)),
            },
          },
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

      const i18n = TestBed.inject(I18nService);
      i18n.setLang('es');

      const fixture = TestBed.createComponent(PricingMoreOptionsComponent);
      fixture.detectChanges();
      fixture.componentInstance.toggle();
      fixture.detectChanges();

      // 1. One-Time Event new registration CTA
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
          lang: 'es',
          package: 'featured',
        },
      });
      const regParams = navigateSpy.mock.calls[0][1].queryParams;
      expect(regParams.promo).toBeUndefined();
      expect(regParams.offer).toBeUndefined();
      expect(regParams.plan).toBeUndefined();

      // 2. One-Time Event existing partner sign-in CTA
      capturePromoOffer('Vamo_go');
      navigateSpy.mockClear();
      await fixture.componentInstance.signInForOneTimeEvent();
      expect(getAutoApplyPromoCode()).toBeNull();
      expect(getSavedPromoCode()).toBeNull();
      expect(navigateSpy).toHaveBeenCalledWith(['/login'], {
        queryParams: {
          vamo_ref: 'amb_lt_carlos',
          vamo_qr: 'qr_poster_07',
          utm_source: 'instagram',
          utm_campaign: 'lt_festival',
          lang: 'es',
          returnUrl: '/app/billing?package=featured',
        },
      });

      // 3. Boost Your Visibility partner sign-in CTA
      capturePromoOffer('Vamo_go');
      navigateSpy.mockClear();
      await fixture.componentInstance.signInForBoosts();
      expect(getAutoApplyPromoCode()).toBeNull();
      expect(getSavedPromoCode()).toBeNull();
      expect(navigateSpy).toHaveBeenCalledWith(['/login'], {
        queryParams: {
          vamo_ref: 'amb_lt_carlos',
          vamo_qr: 'qr_poster_07',
          utm_source: 'instagram',
          utm_campaign: 'lt_festival',
          lang: 'es',
          returnUrl: '/app/promotions',
        },
      });

      i18n.setLang('en');
    });

    it('routes completed OnboardingComponent with ?package=featured directly to /app/billing?package=featured without Vamo_go while syncing ambassador vamo_ref', async () => {
      capturePromoOffer('Vamo_go');
      captureBusinessAcquisition(null, '/register?package=featured&vamo_ref=amb_maria_01&lang=en');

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
      const routerSpy = {
        url: '/register?package=featured&vamo_ref=amb_maria_01&lang=en',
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
                  {
                    id: 'area-lt',
                    name: 'Las Terrenas',
                    slug: 'las_terrenas',
                    emoji: '🏖️',
                    latitude: 19.31,
                    longitude: -69.54,
                  },
                ]),
              },
            },
            { provide: Router, useValue: routerSpy },
            {
              provide: ActivatedRoute,
              useValue: {
                snapshot: {
                  routeConfig: { path: 'register' },
                  queryParams: { package: 'featured', vamo_ref: 'amb_maria_01', lang: 'en' },
                  queryParamMap: {
                    get: (k: string) =>
                      k === 'package' ? 'featured' : k === 'vamo_ref' ? 'amb_maria_01' : null,
                  },
                },
              },
            },
            CustomerErrorService,
          ],
        }).compileComponents();

        const fixture = TestBed.createComponent(OnboardingComponent);
        const comp = fixture.componentInstance;
        await comp.ngOnInit();

        // Confirm Vamo_go first-month-free badge is suppressed for one-time event signup
        expect(comp.hasAutoPromoOffer()).toBe(false);
        expect(getAutoApplyPromoCode()).toBeNull();
        expect(getSavedPromoCode()).toBeNull();
        expect(getSavedAcquisitionContext().vamo_ref).toBe('amb_maria_01');

        comp.selectedArea.set({
          id: 'area-lt',
          name: 'Las Terrenas',
          slug: 'las_terrenas',
          emoji: '🏖️',
          latitude: 19.31,
          longitude: -69.54,
        });
        comp.businessName = 'Bachata Beach Fest';
        comp.businessType = 'other';
        comp.businessDescription = 'Annual beachfront music and cultural celebration in Las Terrenas.';
        comp.businessPhone = '+1 809-555-0144';
        comp.waNumberSameAsPhone = true;
        comp.businessAddress = 'Playa Las Ballenas';

        await comp.submitBusinessDetails();

        // Ambassador registration referral synced + user routed directly to /app/billing?package=featured
        expect(fetchSpy).toHaveBeenCalledWith(
          '/api/referral/registration',
          expect.objectContaining({
            method: 'POST',
            body: expect.stringContaining('"vamo_ref":"amb_maria_01"'),
          }),
        );
        expect(routerSpy.navigate).toHaveBeenCalledWith(['/app/billing'], {
          queryParams: { package: 'featured' },
          replaceUrl: true,
        });
        expect(getSavedFeaturedPackageIntent()).toBe(false);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('rejects Vamo_go and repeating subscription coupons on Single Post Add-On, Promotional Boosts, and createAddonPayment while keeping subscription Vamo_go intact', async () => {
      expect(isFirstMonthFreeSubscriptionOnlyPromo('Vamo_go')).toBe(true);
      expect(isFirstMonthFreeSubscriptionOnlyPromo('vamo_go')).toBe(true);
      expect(
        isFirstMonthFreeSubscriptionOnlyPromo('CUSTOM_REPEAT', {
          promoCodeId: 'promo_1UY9f82aqrJCvAj3oufjJ81Z',
        }),
      ).toBe(true);
      expect(
        isFirstMonthFreeSubscriptionOnlyPromo('SUB_ONLY_COUPON', {
          duration: 'repeating',
        }),
      ).toBe(true);
      expect(
        isFirstMonthFreeSubscriptionOnlyPromo('BOOST10', {
          promoCodeId: 'promo_once_10',
          name: '10% Off Boost',
          duration: 'once',
        }),
      ).toBe(false);

      // A. BillingComponent: entering with ?package=featured clears stale Vamo_go and rejects Vamo_go on Single Post Add-On
      capturePromoOffer('Vamo_go');
      const validatePromoSpy = vi.fn();
      const billingStripeSpy: any = {
        getSubscription: vi.fn().mockResolvedValue(null),
        getPlans: vi.fn().mockResolvedValue(authoritativePlans),
        getAddonPrices: vi.fn().mockResolvedValue([
          {
            id: 'price_1U6qKS2aqrJCvAj3usX8mCIS',
            name: 'Single post add on',
            description: '+1 post',
            amount: 2000,
            currency: 'usd',
            interval: 'one_time',
          },
        ]),
        getSavedPaymentMethods: vi
          .fn()
          .mockResolvedValue({ paymentMethods: [], defaultPaymentMethodId: null, defaultVerified: true }),
        getBillingHistory: vi.fn().mockResolvedValue([]),
        getCheckoutPromo: vi.fn().mockResolvedValue(null),
        getFeaturedPackageEnabled: vi.fn().mockResolvedValue(true),
        validatePromoCode: validatePromoSpy,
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
          { provide: StripeService, useValue: billingStripeSpy },
          {
            provide: AuthService,
            useValue: {
              currentUser: {
                id: 'u-b1',
                email: 'organizer@vamo.do',
                provider_link: { id: 'p-b1', name: 'LT Events' },
              },
              waitForInitialAuth: vi.fn().mockResolvedValue({
                id: 'u-b1',
                email: 'organizer@vamo.do',
                provider_link: { id: 'p-b1', name: 'LT Events' },
              }),
            },
          },
          {
            provide: BusinessService,
            useValue: {
              getEventsForProvider: vi.fn().mockResolvedValue([]),
              getFeaturedPackagesForProvider: vi.fn().mockResolvedValue([]),
            },
          },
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

      const billingFixture = TestBed.createComponent(BillingComponent);
      const billing = billingFixture.componentInstance;
      await billing.ngOnInit();

      expect(getAutoApplyPromoCode()).toBeNull();
      expect(getSavedPromoCode()).toBeNull();
      expect(billing.selectedPlan()).toBeNull();
      expect(billing.couponCode()).toBe('');

      billing.addonCouponCode.set('Vamo_go');
      await billing.applyAddonPromoCode();
      expect(validatePromoSpy).not.toHaveBeenCalled();
      expect(billing.addonPromoResult()).toBeNull();
      expect(billing.addonCouponError()).toContain('cannot be used for this plan or account');

      // B. PromotionsComponent: rejects Vamo_go on Main Banner / What's Hot boosts
      TestBed.resetTestingModule();
      const promoValidateSpy = vi.fn();
      await TestBed.configureTestingModule({
        imports: [PromotionsComponent],
        providers: [
          {
            provide: StripeService,
            useValue: {
              getSubscription: vi.fn().mockResolvedValue({
                subscriptionId: 'sub_active_1',
                status: 'active',
                cancelAtPeriodEnd: false,
                currentPeriodStart: 1700000000,
                currentPeriodEnd: 1702500000,
                plan: {
                  priceId: 'price_basic_59',
                  productName: 'Basic Plan',
                  amount: 5900,
                  currency: 'usd',
                  interval: 'month',
                },
              }),
              getAddonPrices: vi.fn().mockResolvedValue([
                {
                  id: 'price_1U6qKN2aqrJCvAj373PKfuc9',
                  name: 'Main Banner',
                  description: 'Main banner',
                  amount: 3000,
                  currency: 'usd',
                  interval: 'one_time',
                },
              ]),
              getSavedPaymentMethods: vi
                .fn()
                .mockResolvedValue({ paymentMethods: [], defaultPaymentMethodId: null, defaultVerified: true }),
              getBoostAvailability: vi.fn().mockResolvedValue({
                mainBanner: { count: 1, limit: 5, nextAvailableDate: null },
                whatsHot: { count: 1, limit: 10, nextAvailableDate: null },
              }),
              validatePromoCode: promoValidateSpy,
              formatPrice: vi.fn((amt: number) => `$${((amt || 0) / 100).toFixed(0)}`),
              formatExactPrice: vi.fn((amt: number) => `$${((amt || 0) / 100).toFixed(2)}`),
              cleanup: vi.fn(),
            },
          },
          {
            provide: AuthService,
            useValue: {
              currentUser: {
                id: 'u-p1',
                email: 'sub@vamo.do',
                provider_link: { id: 'p-p1', name: 'Playa Club' },
              },
              waitForInitialAuth: vi.fn().mockResolvedValue({
                id: 'u-p1',
                email: 'sub@vamo.do',
                provider_link: { id: 'p-p1', name: 'Playa Club' },
              }),
            },
          },
          {
            provide: BusinessService,
            useValue: {
              getEventsForProvider: vi.fn().mockResolvedValue([]),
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

      const promotionsFixture = TestBed.createComponent(PromotionsComponent);
      const promotions = promotionsFixture.componentInstance;
      promotions.couponCode.set('Vamo_go');
      await promotions.applyPromoCode();
      expect(promoValidateSpy).not.toHaveBeenCalled();
      expect(promotions.promoResult()).toBeNull();
      expect(promotions.couponError()).toContain('cannot be used for this placement or account');

      // C. StripeService.createAddonPayment defense-in-depth rejection
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        providers: [StripeService],
      });
      const realStripeService = TestBed.inject(StripeService);
      await expect(
        realStripeService.createAddonPayment(
          'price_1U6qKN2aqrJCvAj373PKfuc9',
          'main_banner',
          'p-p1',
          'ev-1',
          undefined,
          'promo_1UY9f82aqrJCvAj3oufjJ81Z',
        ),
      ).rejects.toThrow(/cannot be used/i);
    });
  });
});
