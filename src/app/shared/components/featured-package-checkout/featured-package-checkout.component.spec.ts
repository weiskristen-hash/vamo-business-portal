import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import {
  FeaturedPackageCheckoutComponent,
  FeaturedPackagePurchaseEvent,
} from './featured-package-checkout.component';
import {
  FeaturedPackageOffer,
  FeaturedPackageSlotTakenError,
  StripeService,
} from '../../../core/services/stripe.service';
import { CheckoutAuditService } from '../../../core/services/checkout-audit.service';
import { I18nService } from '../../../core/i18n/i18n.service';

function makeOffer(overrides: Partial<FeaturedPackageOffer> = {}): FeaturedPackageOffer {
  return {
    enabled: true,
    today: '2026-12-10',
    eventEnd: '2027-04-30',
    endsWithBanner: false,
    options: [
      {
        priceId: 'price_fp_4w',
        weeks: 4,
        months: 1,
        amount: 9900,
        currency: 'usd',
        available: true,
        earliestStart: '2026-12-10',
        latestStart: '2027-04-02',
        startRanges: [{ from: '2026-12-10', to: '2027-04-02' }],
      },
      {
        priceId: 'price_fp_8w',
        weeks: 8,
        months: 2,
        amount: 19800,
        currency: 'usd',
        available: true,
        earliestStart: '2026-12-10',
        latestStart: '2027-03-05',
        startRanges: [{ from: '2026-12-10', to: '2027-03-05' }],
      },
      {
        priceId: 'price_fp_12w',
        weeks: 12,
        months: 3,
        amount: 29700,
        currency: 'usd',
        available: false,
        earliestStart: null,
        latestStart: null,
        startRanges: [],
      },
    ],
    ...overrides,
  };
}

describe('FeaturedPackageCheckoutComponent & Localization Parity', () => {
  let stripeMock: any;
  let auditService: CheckoutAuditService;

  beforeEach(async () => {
    stripeMock = {
      getFeaturedPackageOffer: vi.fn().mockResolvedValue(makeOffer()),
      createFeaturedPackagePayment: vi.fn().mockResolvedValue({
        packageId: 'pkg_001',
        clientSecret: 'pi_123_secret_abc',
        paymentIntentId: 'pi_123',
        bannerStart: '2026-12-10',
        bannerEnd: '2027-01-07',
        amount: 9900,
        currency: 'usd',
      }),
      confirmFeaturedPackage: vi.fn().mockResolvedValue({
        status: 'active',
        bannerStart: '2026-12-10',
        bannerEnd: '2027-01-07',
      }),
      mountPaymentElement: vi.fn().mockImplementation(async (_secret: string, _id: string, opts: any) => {
        opts?.onReady?.();
        return { stripe: {} as any, elements: {} as any };
      }),
      confirmPayment: vi.fn().mockResolvedValue({ paymentIntent: { id: 'pi_123', status: 'succeeded' } }),
      buildPortalReturnUrl: vi.fn().mockReturnValue('https://business.vamo-app.com/app/billing?package=featured'),
      cleanup: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [FeaturedPackageCheckoutComponent],
      providers: [
        { provide: StripeService, useValue: stripeMock },
        CheckoutAuditService,
        I18nService,
      ],
    }).compileComponents();

    auditService = TestBed.inject(CheckoutAuditService);
  });

  it('loads authoritative offer, selects first available duration, and disables unavailable durations', async () => {
    const fixture = TestBed.createComponent(FeaturedPackageCheckoutComponent);
    const comp = fixture.componentInstance;
    comp.eventId = 'ev_123';
    comp.acquisitionSource = 'vamo_website';
    await comp.loadOffer();
    fixture.detectChanges();

    expect(stripeMock.getFeaturedPackageOffer).toHaveBeenCalledWith('ev_123');
    expect(comp.selectedOption()?.priceId).toBe('price_fp_4w');
    expect(comp.startDate()).toBe('2026-12-10');
    expect(comp.computedBannerEnd()).toBe('2027-01-07');

    const el = fixture.nativeElement as HTMLElement;
    const btn4w = el.querySelector('[data-testid="fp-duration-4"]') as HTMLButtonElement;
    const btn8w = el.querySelector('[data-testid="fp-duration-8"]') as HTMLButtonElement;
    const btn12w = el.querySelector('[data-testid="fp-duration-12"]') as HTMLButtonElement;
    expect(btn4w.disabled).toBe(false);
    expect(btn8w.disabled).toBe(false);
    expect(btn12w.disabled).toBe(true);
  });

  it('requires mandatory terms acceptance and valid start range before initiating payment', async () => {
    const fixture = TestBed.createComponent(FeaturedPackageCheckoutComponent);
    const comp = fixture.componentInstance;
    comp.eventId = 'ev_123';
    await comp.loadOffer();
    fixture.detectChanges();

    // Terms unchecked -> blocked
    expect(comp.canInitiatePayment()).toBe(false);

    // Terms checked + valid date -> allowed
    comp.acceptTerms.set(true);
    expect(comp.canInitiatePayment()).toBe(true);

    // Date outside allowed startRanges -> blocked & warning shown
    comp.onStartDateChange('2027-06-01');
    fixture.detectChanges();
    expect(comp.isStartDateAllowed()).toBe(false);
    expect(comp.canInitiatePayment()).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="fp-start-date-taken"]')).toBeTruthy();
  });

  it('completes one-time checkout, confirms package, emits purchased, and records first-party audit events', async () => {
    const fixture = TestBed.createComponent(FeaturedPackageCheckoutComponent);
    const comp = fixture.componentInstance;
    comp.eventId = 'ev_123';
    comp.acquisitionSource = 'vamo_website';

    const purchases: FeaturedPackagePurchaseEvent[] = [];
    comp.purchased.subscribe((p) => purchases.push(p));

    await comp.loadOffer();
    comp.selectOption(comp.offer()!.options[1]); // 2 months / 8 weeks ($198)
    comp.acceptTerms.set(true);

    await comp.initiatePayment();
    expect(stripeMock.createFeaturedPackagePayment).toHaveBeenCalledWith('ev_123', 'price_fp_8w', '2026-12-10');
    expect(comp.paymentStepActive()).toBe(true);

    await comp.confirmPayment();
    expect(stripeMock.confirmPayment).toHaveBeenCalledTimes(1);
    expect(stripeMock.confirmFeaturedPackage).toHaveBeenCalledWith('pkg_001');
    expect(purchases.length).toBe(1);
    expect(purchases[0].packageId).toBe('pkg_001');
    expect(purchases[0].status).toBe('active');
    expect(comp.completedResult()?.status).toBe('active');

    const events = auditService.getEntries().map((e) => e.event);
    expect(events).toContain('featured_package_viewed');
    expect(events).toContain('featured_package_duration_selected');
    expect(events).toContain('featured_package_cta_clicked');
    expect(events).toContain('featured_package_checkout_initiated');
    expect(events).toContain('featured_package_payment_succeeded');
  });

  it('handles SLOT_TAKEN by surfacing localized error and reloading offer availability', async () => {
    stripeMock.createFeaturedPackagePayment.mockRejectedValueOnce(new FeaturedPackageSlotTakenError());
    const fixture = TestBed.createComponent(FeaturedPackageCheckoutComponent);
    const comp = fixture.componentInstance;
    comp.eventId = 'ev_123';
    await comp.loadOffer();
    comp.acceptTerms.set(true);

    await comp.initiatePayment();
    // Initial load + reload after SLOT_TAKEN
    expect(stripeMock.getFeaturedPackageOffer).toHaveBeenCalledTimes(2);
    expect(comp.paymentStepActive()).toBe(false);
    expect(auditService.getEntries().some((e) => e.event === 'featured_package_payment_failed' && e.errorCode === 'SLOT_TAKEN')).toBe(true);
  });

  it('handles payment cancellation cleanly and records cancellation audit event', async () => {
    const fixture = TestBed.createComponent(FeaturedPackageCheckoutComponent);
    const comp = fixture.componentInstance;
    comp.eventId = 'ev_123';
    let cancelCount = 0;
    comp.cancelled.subscribe(() => cancelCount++);

    await comp.loadOffer();
    comp.acceptTerms.set(true);
    await comp.initiatePayment();
    comp.cancelPaymentStep();

    expect(cancelCount).toBe(1);
    expect(comp.paymentStepActive()).toBe(false);
    expect(stripeMock.cleanup).toHaveBeenCalled();
    expect(auditService.getEntries().some((e) => e.event === 'featured_package_checkout_cancelled')).toBe(true);
  });

  it('shows localized unavailable reason when offer is disabled or sold out', async () => {
    TestBed.inject(I18nService).setLang('en');
    stripeMock.getFeaturedPackageOffer.mockResolvedValueOnce(
      makeOffer({ enabled: false, reason: 'sold_out', options: [] }),
    );
    const fixture = TestBed.createComponent(FeaturedPackageCheckoutComponent);
    const comp = fixture.componentInstance;
    comp.eventId = 'ev_123';
    await comp.loadOffer();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const notice = el.querySelector('[data-testid="featured-package-unavailable"]');
    expect(notice?.textContent).toContain('booked');
  });

  it('has complete EN, ES, and FR translations for PORTAL.FEATURED_PACKAGE matching official product names', () => {
    const i18n = TestBed.inject(I18nService);
    const keys = [
      'PORTAL.FEATURED_PACKAGE.TITLE',
      'PORTAL.FEATURED_PACKAGE.SUBTITLE',
      'PORTAL.FEATURED_PACKAGE.MONTH_ONE',
      'PORTAL.FEATURED_PACKAGE.MONTHS',
      'PORTAL.FEATURED_PACKAGE.WEEKS_BANNER',
      'PORTAL.FEATURED_PACKAGE.START_LABEL',
      'PORTAL.FEATURED_PACKAGE.START_TAKEN',
      'PORTAL.FEATURED_PACKAGE.FREE_STARTS',
      'PORTAL.FEATURED_PACKAGE.BANNER_RANGE',
      'PORTAL.FEATURED_PACKAGE.NO_SUBSCRIPTION',
      'PORTAL.FEATURED_PACKAGE.TERMS',
      'PORTAL.FEATURED_PACKAGE.BUY_BTN',
      'PORTAL.FEATURED_PACKAGE.SLOT_TAKEN',
      'PORTAL.FEATURED_PACKAGE.REASON.DISABLED',
      'PORTAL.FEATURED_PACKAGE.REASON.ALREADY_FEATURED',
      'PORTAL.FEATURED_PACKAGE.REASON.POST_TOO_SOON',
      'PORTAL.FEATURED_PACKAGE.REASON.SOLD_OUT',
      'PORTAL.PROMOTIONS.INCLUDED_IN_FEATURED_PACKAGE',
    ];

    i18n.setLang('en');
    expect(i18n.t('PORTAL.FEATURED_PACKAGE.TITLE')).toBe('Featured Event Package');
    for (const k of keys) expect(i18n.t(k)).not.toBe(k);

    i18n.setLang('es');
    expect(i18n.t('PORTAL.FEATURED_PACKAGE.TITLE')).toBe('Paquete Evento Destacado');
    for (const k of keys) expect(i18n.t(k)).not.toBe(k);

    i18n.setLang('fr');
    expect(i18n.t('PORTAL.FEATURED_PACKAGE.TITLE')).toBe('Pack Événement en vedette');
    for (const k of keys) expect(i18n.t(k)).not.toBe(k);

    i18n.setLang('en');
  });
});

describe('StripeService Featured Event Package Test-Mode Payment Lifecycle', () => {
  it('excludes metadata.vamo_package prices from getAddonPrices() and deduplicates concurrent createFeaturedPackagePayment calls', async () => {
    const authMock = {
      safeRequest: vi.fn((fn: any) => fn()),
      getAccessToken: vi.fn().mockResolvedValue('test_token'),
    };
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      providers: [
        StripeService,
        { provide: (await import('../../../core/services/auth.service')).AuthService, useValue: authMock },
        CheckoutAuditService,
        I18nService,
      ],
    }).compileComponents();

    const service = TestBed.inject(StripeService);
    const flowPostSpy = vi.spyOn(service as any, 'flowPost');

    // 1. getAddonPrices filters out Featured Event Package one-time prices
    flowPostSpy.mockResolvedValueOnce({
      data: [
        { id: 'price_whats_hot', active: true, unit_amount: 1500, currency: 'usd', recurring: null, product: { name: "What's Hot" }, metadata: {} },
        { id: 'price_fp_4w', active: true, unit_amount: 9900, currency: 'usd', recurring: null, product: { name: 'Featured Event Package' }, metadata: { vamo_package: 'featured_event', weeks: '4' } },
      ],
    });
    const addons = await service.getAddonPrices();
    expect(addons.map((a) => a.id)).toEqual(['price_whats_hot']);

    // 2. Concurrent createFeaturedPackagePayment for the same tuple deduplicates to 1 backend call
    let resolveFlow!: (val: any) => void;
    flowPostSpy.mockImplementationOnce(() => new Promise((r) => { resolveFlow = r; }));
    const p1 = service.createFeaturedPackagePayment('ev_1', 'price_fp_4w', '2026-12-15');
    const p2 = service.createFeaturedPackagePayment('ev_1', 'price_fp_4w', '2026-12-15');
    resolveFlow({
      packageId: 'pkg_test_1',
      clientSecret: 'pi_test_secret_1',
      paymentIntentId: 'pi_test_1',
      bannerStart: '2026-12-15',
      bannerEnd: '2027-01-12',
      amount: 9900,
      currency: 'usd',
    });
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.packageId).toBe('pkg_test_1');
    expect(r2.packageId).toBe('pkg_test_1');
    expect(flowPostSpy).toHaveBeenCalledTimes(2); // 1 for getAddonPrices + 1 deduplicated create

    // 3. SLOT_TAKEN throws FeaturedPackageSlotTakenError
    flowPostSpy.mockResolvedValueOnce({ code: 'SLOT_TAKEN', message: 'Taken' });
    await expect(service.createFeaturedPackagePayment('ev_1', 'price_fp_4w', '2026-12-15')).rejects.toBeInstanceOf(
      FeaturedPackageSlotTakenError,
    );

    // 4. confirmFeaturedPackage returns active/paid/pending
    flowPostSpy.mockResolvedValueOnce({ status: 'paid', bannerStart: '2026-12-15', bannerEnd: '2027-01-12' });
    const conf = await service.confirmFeaturedPackage('pkg_test_1');
    expect(conf.status).toBe('paid');
  });
});
