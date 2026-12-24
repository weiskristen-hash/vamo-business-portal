import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { MobileBusinessLandingComponent } from './mobile-business-landing.component';
import { LoginComponent } from './login.component';
import { OnboardingComponent } from '../onboarding/onboarding.component';
import { BillingComponent } from '../../billing/billing.component';
import { AuthService } from '../../../core/services/auth.service';
import { BusinessService } from '../../../core/services/business.service';
import { GoogleAuthService } from '../../../core/services/google-auth.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { StripePlan, StripeService } from '../../../core/services/stripe.service';
import {
  clearSavedPromoCode,
  getAutoApplyPromoCode,
  getSavedPromoCode,
  capturePromoOffer,
} from '../../../core/utils/promo-code.util';
import {
  clearSavedPlanSelection,
  getSavedPlanSelection,
} from '../../../core/utils/business-acquisition.util';
import { handlePortalRequest } from '../../../../server/worker';

describe('MobileBusinessLandingComponent & End-to-End Promo / SEO Redesign', () => {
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
      features: ['1 active post (event or activity)'],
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
      features: ['Up to 4 active posts (events or activities)'],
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
      features: ['Up to 8 active posts (events or activities)'],
    },
  ];

  let stripeSpy: any;
  let routerSpy: any;

  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    clearSavedPromoCode();
    clearSavedPlanSelection();

    stripeSpy = {
      getPlans: vi.fn().mockResolvedValue(authoritativePlans),
    };
    routerSpy = {
      url: '/',
      navigate: vi.fn().mockResolvedValue(true),
      navigateByUrl: vi.fn().mockResolvedValue(true),
    };
  });

  afterEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  describe('Mobile Landing Component Structure, Copy, Pricing & Localization', () => {
    let fixture: ComponentFixture<MobileBusinessLandingComponent>;
    let component: MobileBusinessLandingComponent;

    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [MobileBusinessLandingComponent],
        providers: [
          { provide: StripeService, useValue: stripeSpy },
          { provide: Router, useValue: routerSpy },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: {
                data: { surface: 'landing' },
                queryParams: { utm_source: 'instagram', vamo_ref: 'vf_ambassador1' },
                queryParamMap: {
                  get: (k: string) =>
                    k === 'utm_source' ? 'instagram' : k === 'vamo_ref' ? 'vf_ambassador1' : null,
                },
              },
            },
          },
        ],
      }).compileComponents();

      fixture = TestBed.createComponent(MobileBusinessLandingComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    });

    it('renders all 7 required sections in exact order with real app screenshots and approved copy', () => {
      const el = fixture.nativeElement as HTMLElement;

      // 1. Header (Aligned 1:1 with VAMO Unified Website Header — official logo, no duplicate text lockup)
      expect(el.querySelector('.mbl-header .mbl-logo')?.getAttribute('src')).toBe('/assets/brand/logo.png');
      expect(el.querySelector('.mbl-header .mbl-logo')?.getAttribute('srcset')).toContain('/assets/brand/logo-320.webp');
      expect(el.querySelector('.mbl-header .mbl-brand-name')).toBeNull();
      expect(el.querySelector('.mbl-header .mbl-brand-tag')).toBeNull();
      expect(el.querySelector('app-language-selector .lang-selector--vamo-web')).toBeTruthy();
      expect(el.querySelector('[data-testid="mobile-header-login-btn"]')?.textContent?.trim()).toBe('Log in');

      // 2. Hero
      expect(el.querySelector('#mbl-hero-heading')?.textContent?.trim()).toBe(
        'Get discovered. Get more customers.',
      );
      expect(el.querySelector('.mbl-hero-desc')?.textContent?.trim()).toBe(
        'Connect your business with locals and travelers looking for things to do in the Dominican Republic.',
      );
      expect(el.querySelector('[data-testid="mobile-hero-start-free-cta"]')?.textContent?.trim()).toBe(
        'Start Your First Month Free',
      );
      expect(el.querySelector('.mbl-partner-row')?.textContent).toContain('Already a partner?');
      expect(el.querySelector('[data-testid="mobile-hero-login-link"]')?.textContent?.trim()).toBe('Log in');

      const screens = Array.from(el.querySelectorAll('.mbl-phone-frame img')) as HTMLImageElement[];
      expect(screens.length).toBe(2);
      expect(screens[0].getAttribute('src')).toContain('app-home-discovery-390.webp');
      expect(screens[1].getAttribute('src')).toContain('app-business-profile-390.webp');

      // 2B. Official VAMO Business Categories (immediately after Hero, before Why VAMO)
      const allSections = Array.from(el.querySelectorAll('.mbl-shell section')) as HTMLElement[];
      const heroIdx = allSections.findIndex((s) => s.classList.contains('mbl-hero'));
      const catIdx = allSections.findIndex((s) => s.id === 'business-categories');
      const whyIdx = allSections.findIndex((s) => s.id === 'why-vamo');
      expect(heroIdx).toBe(0);
      expect(catIdx).toBe(1);
      expect(whyIdx).toBe(2);

      expect(el.querySelector('#mbl-categories-heading')?.textContent?.trim()).toBe(
        'Your Business Belongs on VAMO',
      );
      const categoryCards = Array.from(
        el.querySelectorAll('[data-testid="vamo-business-categories-grid"] .vbc-card'),
      ) as HTMLElement[];
      expect(categoryCards.length).toBe(8);
      expect(categoryCards.map((c) => c.querySelector('.vbc-label')?.textContent?.trim())).toEqual([
        'Live Music & Nightlife',
        'Food & Drink',
        'Excursions & Rentals',
        'Yoga & Wellness',
        'Arts & Culture',
        'Sports & Outdoor',
        'Personalized Services',
        'Celebrations & Festivities',
      ]);
      expect(
        categoryCards.map((c) => (c.querySelector('img.vbc-icon-img') as HTMLImageElement)?.getAttribute('src')),
      ).toEqual([
        '/assets/category-icons/music_nightlife.png',
        '/assets/category-icons/Food_drink.png',
        '/assets/category-icons/excursion.png',
        '/assets/category-icons/Wellness.png',
        '/assets/category-icons/arts_and_culture.png',
        '/assets/category-icons/sports_outdoor.png',
        '/assets/category-icons/personalized.png',
        '/assets/category-icons/celebrations_festivities.png',
      ]);
      expect(
        el.querySelector('[data-testid="vamo-business-categories-more"]')?.textContent?.trim(),
      ).toBe('And so much more.');

      // 3. Why VAMO? (5 concise items)
      expect(el.querySelectorAll('.mbl-why-item').length).toBe(5);
      expect(el.querySelector('#why-vamo')?.textContent).toContain('Zero commission on customer sales');

      // 4. How It Works (3 simple steps)
      const steps = el.querySelectorAll('.mbl-step-card');
      expect(steps.length).toBe(3);
      expect(steps[0].textContent).toContain('Create your business profile.');
      expect(steps[1].textContent).toContain('Publish your events, offers or experiences.');
      expect(steps[2].textContent).toContain('Get discovered and connect directly with customers.');

      // 5. Pricing (3 authoritative tiers + Vamo_go promotion)
      expect(stripeSpy.getPlans).toHaveBeenCalled();
      expect(el.querySelector('[data-testid="mobile-pricing-promo-banner"]')?.textContent).toContain('Vamo_go');
      expect(el.querySelector('[data-testid="mobile-plan-card-starter"]')?.textContent).toContain('$29');
      expect(el.querySelector('[data-testid="mobile-plan-card-starter"]')?.textContent).toContain('1 active listing');
      expect(el.querySelector('[data-testid="mobile-plan-card-basic"]')?.textContent).toContain('$59');
      expect(el.querySelector('[data-testid="mobile-plan-card-basic"]')?.textContent).toContain('4 active listings');
      expect(el.querySelector('[data-testid="mobile-plan-card-advanced"]')?.textContent).toContain('$99');
      expect(el.querySelector('[data-testid="mobile-plan-card-advanced"]')?.textContent).toContain('8 active listings');

      // 6. FAQ (7 expandable items)
      const faqs = el.querySelectorAll('.mbl-faq-item');
      expect(faqs.length).toBe(7);
      expect(faqs[0].textContent).toContain('What is VAMO?');
      expect(faqs[3].textContent).toContain('Does VAMO charge commissions?');
      expect(faqs[6].textContent).toContain('How do I get started?');

      // 7. Final CTA & Unified VAMO Light Footer
      expect(el.querySelector('#mbl-final-heading')?.textContent?.trim()).toBe(
        'Ready to get your business discovered?',
      );
      expect(el.querySelector('[data-testid="mobile-final-create-account-cta"]')?.textContent?.trim()).toBe(
        'Create Your Business Account',
      );
      const unifiedFooter = el.querySelector('[data-testid="mobile-unified-footer"]') as HTMLElement;
      expect(unifiedFooter).toBeTruthy();
      expect(el.querySelector('#mbl-final-cta [data-testid="mobile-unified-footer"]')).toBeNull();
      expect(unifiedFooter.querySelector('.mbl-footer-logo')?.getAttribute('src')).toBe('/assets/brand/logo.png');
      expect(unifiedFooter.querySelector('a[href="https://www.instagram.com/vamo.dr/"]')).toBeTruthy();
      expect(unifiedFooter.querySelector('a[href="https://www.facebook.com/profile.php?id=61583162084174"]')).toBeTruthy();
    });

    it('enforces VAMO website typography & modular design tokens without Anton or Montserrat overrides', () => {
      const el = fixture.nativeElement as HTMLElement;
      const styleTexts = Array.from(document.querySelectorAll('style'))
        .map((s) => s.textContent || '')
        .join('\n');
      expect(styleTexts).not.toContain("'Anton'");
      expect(styleTexts).toContain('var(--vamo-web-font-display)');
      expect(styleTexts).toContain('var(--vamo-web-radius-pill)');
      expect(el.querySelector('.mbl-hero-title')).toBeTruthy();
    });

    it('switches cleanly across EN, ES, and FR', () => {
      const i18n = TestBed.inject(I18nService);
      const el = fixture.nativeElement as HTMLElement;

      i18n.setLang('es');
      fixture.detectChanges();
      expect(el.querySelector('#mbl-hero-heading')?.textContent?.trim()).toBe(
        'Haz que te descubran. Consigue más clientes.',
      );
      expect(el.querySelector('#mbl-categories-heading')?.textContent?.trim()).toBe(
        'Tu negocio tiene su lugar en VAMO',
      );
      expect(el.querySelector('[data-testid="vamo-business-categories-more"]')?.textContent?.trim()).toBe(
        'Y mucho más.',
      );
      expect(el.querySelector('[data-testid="mobile-hero-start-free-cta"]')?.textContent?.trim()).toBe(
        'Comienza tu primer mes gratis',
      );

      i18n.setLang('fr');
      fixture.detectChanges();
      expect(el.querySelector('#mbl-hero-heading')?.textContent?.trim()).toBe(
        'Faites-vous découvrir. Attirez plus de clients.',
      );
      expect(el.querySelector('#mbl-categories-heading')?.textContent?.trim()).toBe(
        'Votre entreprise a sa place sur VAMO',
      );
      expect(el.querySelector('[data-testid="vamo-business-categories-more"]')?.textContent?.trim()).toBe(
        'Et bien plus encore.',
      );
      expect(el.querySelector('[data-testid="mobile-hero-start-free-cta"]')?.textContent?.trim()).toBe(
        'Commencez votre premier mois gratuit',
      );

      i18n.setLang('en');
      fixture.detectChanges();
    });

    it('captures Vamo_go auto-apply offer, preserves UTM/referral params, and routes to /register on CTA clicks', async () => {
      component.selectPlanTier('advanced');
      fixture.detectChanges();
      expect(getSavedPlanSelection()).toBe('advanced');

      await component.startRegistration('pricing_start_free', component.selectedTier());

      expect(getSavedPromoCode()).toBe('Vamo_go');
      expect(getAutoApplyPromoCode()).toBe('Vamo_go');
      expect(routerSpy.navigate).toHaveBeenCalledWith(['/register'], {
        queryParams: {
          utm_source: 'instagram',
          vamo_ref: 'vf_ambassador1',
          promo: 'Vamo_go',
          offer: 'first_month_free',
          lang: 'en',
          plan: 'advanced',
        },
      });
    });
  });

  describe('Separation of Mobile Landing (/) vs Partner Login (/login)', () => {
    it('activates mobile landing surface on root route (/) and switches to auth surface on /login or auth redirects', async () => {
      const authSpy = {
        login: vi.fn(),
        requestPasswordReset: vi.fn(),
        loginWithGoogle: vi.fn(),
        loginWithProvider: vi.fn(),
        sanitizeReturnUrl: (u: string) => u || '/app/overview',
      };

      await TestBed.configureTestingModule({
        imports: [LoginComponent],
        providers: [
          { provide: AuthService, useValue: authSpy },
          { provide: StripeService, useValue: stripeSpy },
          { provide: GoogleAuthService, useValue: { loadGoogleScript: vi.fn().mockRejectedValue(new Error('off')), isLoaded: () => false } },
          { provide: Router, useValue: routerSpy },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: {
                data: { surface: 'landing' },
                queryParams: {},
                queryParamMap: { get: () => null },
              },
            },
          },
        ],
      }).compileComponents();

      const landingFixture = TestBed.createComponent(LoginComponent);
      landingFixture.detectChanges();
      expect(landingFixture.componentInstance.isMobileLandingSurface).toBe(true);
      expect(
        landingFixture.nativeElement.querySelector('.login-page').classList.contains('login-page--mobile-landing'),
      ).toBe(true);

      // Now simulate /login route
      const route = TestBed.inject(ActivatedRoute);
      (route.snapshot as any).data = { surface: 'login' };
      const loginFixture = TestBed.createComponent(LoginComponent);
      loginFixture.detectChanges();
      expect(loginFixture.componentInstance.isMobileLandingSurface).toBe(false);
      expect(
        loginFixture.nativeElement.querySelector('.login-page').classList.contains('login-page--mobile-auth'),
      ).toBe(true);
    });
  });

  describe('Vamo_go Automatic Checkout Verification & Eligibility Protection', () => {
    it('automatically validates and applies Vamo_go ($0.00 due today) on /app/billing when customer entered via first-month-free offer, and safely falls back if ineligible', async () => {
      capturePromoOffer('Vamo_go');
      const billingStripeSpy: any = {
        getSubscription: vi.fn().mockResolvedValue(null),
        getPlans: vi.fn().mockResolvedValue(authoritativePlans),
        getAddonPrices: vi.fn().mockResolvedValue([]),
        getSavedPaymentMethods: vi.fn().mockResolvedValue({ paymentMethods: [], defaultPaymentMethodId: null, defaultVerified: true }),
        getBillingHistory: vi.fn().mockResolvedValue([]),
        getCheckoutPromo: vi.fn().mockResolvedValue(null),
        getFeaturedPackageEnabled: vi.fn().mockResolvedValue(false),
        previewSubscriptionCheckout: vi.fn().mockResolvedValueOnce({
          verified: true,
          verificationStatus: 'verified',
          couponState: 'verified_applied',
          verificationReference: 'sref_vamo_go_offer_1',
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
          promoCodeName: 'First Month Free',
          promoPercentOff: 100,
          couponDuration: 'repeating',
          couponDurationInMonths: 1,
          expiresAt: Date.now() + 600_000,
        }),
        mountDeferredPaymentElement: vi.fn().mockResolvedValue({ stripe: {}, elements: {} }),
        planTitleKey: vi.fn((n: string) => n || 'Basic Plan'),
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
              currentUser: { id: 'u1', email: 'newbiz@vamo.do', first_name: 'Ana', last_name: 'Reyes', provider_link: { id: 'p1', name: 'Cafe Sol' } },
              waitForInitialAuth: vi.fn().mockResolvedValue({ id: 'u1', email: 'newbiz@vamo.do', provider_link: { id: 'p1', name: 'Cafe Sol' } }),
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

      const billingFixture = TestBed.createComponent(BillingComponent);
      const billing = billingFixture.componentInstance;
      await billing.ngOnInit();
      await billingFixture.whenStable();

      expect(billing.selectedPlan()?.tier).toBe('basic');
      expect(billingStripeSpy.previewSubscriptionCheckout).toHaveBeenCalledWith(
        expect.objectContaining({
          priceId: 'price_basic_59',
          promotionCode: 'Vamo_go',
        }),
      );
      expect(billing.couponCode()).toBe('Vamo_go');
      expect(billing.couponState()).toBe('verified_applied');
      expect(billing.checkoutPreview()?.amountDueToday).toBe(0);
      expect(billing.checkoutPreview()?.renewalAmount).toBe(5900);
      expect(billingStripeSpy.mountDeferredPaymentElement).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'setup', currency: 'usd' }),
        'portal-payment-element',
        expect.any(Object),
      );
    });

    it('clears auto-apply state and falls back to full-price verified preview when an account is ineligible for Vamo_go', async () => {
      capturePromoOffer('Vamo_go');
      const ineligibleStripeSpy: any = {
        getSubscription: vi.fn().mockResolvedValue(null),
        getPlans: vi.fn().mockResolvedValue(authoritativePlans),
        getAddonPrices: vi.fn().mockResolvedValue([]),
        getSavedPaymentMethods: vi.fn().mockResolvedValue({ paymentMethods: [], defaultPaymentMethodId: null, defaultVerified: true }),
        getBillingHistory: vi.fn().mockResolvedValue([]),
        getCheckoutPromo: vi.fn().mockResolvedValue(null),
        getFeaturedPackageEnabled: vi.fn().mockResolvedValue(false),
        previewSubscriptionCheckout: vi
          .fn()
          .mockResolvedValueOnce({
            verified: false,
            verificationStatus: 'unverified',
            couponState: 'invalid_or_ineligible',
            verificationReference: null,
            priceId: 'price_starter_29',
            planName: 'Starter Plan',
            interval: 'month',
            currency: 'usd',
            subtotal: 2900,
            discountAmount: 0,
            tax: 0,
            amountDueToday: 2900,
            renewalAmount: 2900,
            renewalInterval: 'month',
            promoCode: 'Vamo_go',
            promoCodeId: null,
            errorCode: 'FIRST_TIME_CUSTOMER_ONLY',
          })
          .mockResolvedValueOnce({
            verified: true,
            verificationStatus: 'verified',
            couponState: 'not_applied',
            verificationReference: 'sref_starter_full_29',
            priceId: 'price_starter_29',
            planName: 'Starter Plan',
            interval: 'month',
            currency: 'usd',
            subtotal: 2900,
            discountAmount: 0,
            tax: 0,
            amountDueToday: 2900,
            renewalAmount: 2900,
            renewalInterval: 'month',
            expiresAt: Date.now() + 600_000,
          }),
        mountDeferredPaymentElement: vi.fn().mockResolvedValue({ stripe: {}, elements: {} }),
        planTitleKey: vi.fn((n: string) => n || 'Starter Plan'),
        formatPrice: vi.fn((amt: number) => `$${((amt || 0) / 100).toFixed(0)}`),
        formatExactPrice: vi.fn((amt: number) => `$${((amt || 0) / 100).toFixed(2)}`),
        isPlanChangePromoSupported: vi.fn().mockReturnValue(false),
        cleanup: vi.fn(),
        cleanupCardSetup: vi.fn(),
      };

      await TestBed.configureTestingModule({
        imports: [BillingComponent],
        providers: [
          { provide: StripeService, useValue: ineligibleStripeSpy },
          {
            provide: AuthService,
            useValue: {
              currentUser: { id: 'u2', email: 'returning@vamo.do', first_name: 'Luis', last_name: 'Mora', provider_link: { id: 'p2', name: 'Surf DR' } },
              waitForInitialAuth: vi.fn().mockResolvedValue({ id: 'u2', email: 'returning@vamo.do', provider_link: { id: 'p2', name: 'Surf DR' } }),
            },
          },
          { provide: BusinessService, useValue: { getEventsForProvider: vi.fn().mockResolvedValue([]), getFeaturedPackagesForProvider: vi.fn().mockResolvedValue([]) } },
          { provide: Router, useValue: { url: '/app/billing?plan=starter', navigate: vi.fn() } },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: {
                queryParams: { plan: 'starter' },
                queryParamMap: { get: (k: string) => (k === 'plan' ? 'starter' : null) },
              },
            },
          },
        ],
      }).compileComponents();

      const billingFixture = TestBed.createComponent(BillingComponent);
      const billing = billingFixture.componentInstance;
      await billing.ngOnInit();
      await billingFixture.whenStable();

      expect(getAutoApplyPromoCode()).toBeNull();
      expect(billing.couponCode()).toBe('');
      expect(billing.couponState()).toBe('not_applied');
      expect(billing.checkoutPreview()?.amountDueToday).toBe(2900);
      expect(ineligibleStripeSpy.mountDeferredPaymentElement).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'subscription', amount: 2900, currency: 'usd' }),
        'portal-payment-element',
        expect.any(Object),
      );
    });
  });

  describe('Cloudflare Edge Worker SEO, Crawlability & Duplicate-Indexing Protection', () => {
    const sampleSpaIndex = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>VAMO for Business</title>
  <meta name="description" content="Default">
  <link rel="canonical" href="https://business.vamo-app.com/">
  <link rel="alternate" hreflang="en" href="https://business.vamo-app.com/">
  <link rel="alternate" hreflang="es" href="https://business.vamo-app.com/?lang=es">
  <link rel="alternate" hreflang="fr" href="https://business.vamo-app.com/?lang=fr">
  <link rel="alternate" hreflang="x-default" href="https://business.vamo-app.com/">
  <meta property="og:title" content="Default">
  <meta property="og:description" content="Default">
  <meta property="og:url" content="https://business.vamo-app.com/">
</head>
<body>
  <app-root></app-root>
</body>
</html>`;

    const mockEnv = {
      ASSETS: {
        fetch: vi.fn(async () =>
          new Response(sampleSpaIndex, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=UTF-8' },
          }),
        ),
      },
    };

    it('serves crawlable public marketing HTML, JSON-LD, canonical, and index,follow on GET / in EN, ES, and FR', async () => {
      const enRes = await handlePortalRequest(new Request('https://business.vamo-app.com/'), mockEnv);
      const enHtml = await enRes.text();
      expect(enRes.status).toBe(200);
      expect(enRes.headers.get('X-Robots-Tag')).toBe('index, follow');
      expect(enHtml).toContain('<h1>Get discovered. Get more customers.</h1>');
      expect(enHtml).toContain('<h2>Your Business Belongs on VAMO</h2>');
      expect(enHtml).toContain('<li>Celebrations &amp; Festivities</li>');
      expect(enHtml).toContain('<p>And so much more.</p>');
      expect(enHtml).toContain('Starter — $29/month');
      expect(enHtml).toContain('Basic — $59/month');
      expect(enHtml).toContain('Advanced — $99/month');
      expect(enHtml).toContain('"@type":"FAQPage"');
      expect(enHtml).toContain('<link rel="canonical" href="https://business.vamo-app.com/">');

      const esRes = await handlePortalRequest(new Request('https://business.vamo-app.com/?lang=es'), mockEnv);
      const esHtml = await esRes.text();
      expect(esHtml).toContain('<html lang="es">');
      expect(esHtml).toContain('<h1>Haz que te descubran. Consigue más clientes.</h1>');
      expect(esHtml).toContain('<h2>Tu negocio tiene su lugar en VAMO</h2>');
      expect(esHtml).toContain('<link rel="canonical" href="https://business.vamo-app.com/?lang=es">');

      const frRes = await handlePortalRequest(new Request('https://business.vamo-app.com/?lang=fr'), mockEnv);
      const frHtml = await frRes.text();
      expect(frHtml).toContain('<html lang="fr">');
      expect(frHtml).toContain('<h1>Faites-vous découvrir. Attirez plus de clients.</h1>');
      expect(frHtml).toContain('<h2>Votre entreprise a sa place sur VAMO</h2>');
      expect(frHtml).toContain('<link rel="canonical" href="https://business.vamo-app.com/?lang=fr">');
    });

    it('marks /login and /register as noindex, nofollow to eliminate duplicate indexed routes', async () => {
      for (const authPath of ['/login', '/register', '/onboarding', '/forgot-password']) {
        const res = await handlePortalRequest(new Request(`https://business.vamo-app.com${authPath}`), mockEnv);
        const html = await res.text();
        expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
        expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
        expect(html).not.toContain('ssr-marketing-fallback');
      }
    });

    it('serves valid robots.txt and XML sitemap instead of SPA fallback HTML, and forces noindex on preview hosts', async () => {
      const robotsRes = await handlePortalRequest(new Request('https://business.vamo-app.com/robots.txt'), mockEnv);
      const robotsTxt = await robotsRes.text();
      expect(robotsRes.status).toBe(200);
      expect(robotsRes.headers.get('Content-Type')).toContain('text/plain');
      expect(robotsTxt).toContain('Sitemap: https://business.vamo-app.com/sitemap.xml');
      expect(robotsTxt).not.toContain('<app-root>');

      const sitemapRes = await handlePortalRequest(new Request('https://business.vamo-app.com/sitemap.xml'), mockEnv);
      const sitemapXml = await sitemapRes.text();
      expect(sitemapRes.status).toBe(200);
      expect(sitemapRes.headers.get('Content-Type')).toContain('application/xml');
      expect(sitemapXml).toContain('<loc>https://business.vamo-app.com/</loc>');
      expect(sitemapXml).toContain('hreflang="fr"');

      const previewRes = await handlePortalRequest(
        new Request('https://vamo-business-portal-staging.islavibe-dr.workers.dev/'),
        { ...mockEnv, ENVIRONMENT: 'staging' },
      );
      expect(previewRes.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    });
  });
});
