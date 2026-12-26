import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { VamoWebsiteMenuComponent } from './vamo-website-menu.component';
import { MobileBusinessLandingComponent } from './mobile-business-landing.component';
import { LoginComponent } from './login.component';
import { AuthService } from '../../../core/services/auth.service';
import { StripeService } from '../../../core/services/stripe.service';
import { I18nService } from '../../../core/i18n/i18n.service';

describe('VamoWebsiteMenuComponent — 5-Item Shared Website Navigation on Business Portal', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('renders the exact 5 consumer website menu items (Home, Explore, Travel Guides, For Business, Support), social links, EN/ES/FR translations, and attribution forwarding without Destinations', async () => {
    await TestBed.configureTestingModule({
      imports: [VamoWebsiteMenuComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParams: {
                vamo_ref: 'amb_lt_01',
                utm_source: 'instagram',
              },
            },
          },
        },
      ],
    }).compileComponents();

    const i18n = TestBed.inject(I18nService);
    i18n.setLang('en');

    const fixture = TestBed.createComponent(VamoWebsiteMenuComponent);
    fixture.detectChanges();

    const toggle = fixture.nativeElement.querySelector(
      '[data-testid="vamo-website-menu-toggle"]',
    ) as HTMLButtonElement;
    const dropdown = fixture.nativeElement.querySelector(
      '[data-testid="vamo-website-menu"]',
    ) as HTMLElement;

    // Closed by default
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(dropdown.classList.contains('active')).toBe(false);

    // Open menu
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(dropdown.classList.contains('active')).toBe(true);

    const getItems = () =>
      (Array.from(fixture.nativeElement.querySelectorAll('.vwm-dropdown-item')) as HTMLAnchorElement[]).map(
        (a) => ({
          text: a.textContent?.trim(),
          href: a.getAttribute('href') || '',
          active: a.classList.contains('active'),
        }),
      );

    // EN labels & URLs (exact 5 items, no Destinations)
    const enItems = getItems();
    expect(enItems.map((i) => i.text)).toEqual([
      'Home',
      'Explore',
      'Travel Guides',
      'For Business',
      'Support',
    ]);
    expect(enItems[0].href).toBe('https://vamo-app.com/?utm_source=instagram&vamo_ref=amb_lt_01');
    expect(enItems[1].href).toBe('https://vamo-app.com/discover/?utm_source=instagram&vamo_ref=amb_lt_01');
    expect(enItems[2].href).toBe('https://vamo-app.com/guides/?utm_source=instagram&vamo_ref=amb_lt_01');
    expect(enItems[3].active).toBe(true);
    expect(enItems[4].href).toBe('https://vamo-app.com/support?utm_source=instagram&vamo_ref=amb_lt_01');
    expect(enItems.some((i) => i.href.includes('/destinations'))).toBe(false);

    // Follow VAMO social row
    const socialLinks = Array.from(
      fixture.nativeElement.querySelectorAll('[data-testid="vamo-website-menu-social"] a'),
    ) as HTMLAnchorElement[];
    expect(socialLinks.map((a) => a.href)).toEqual([
      'https://www.instagram.com/vamo.dr/',
      'https://www.facebook.com/profile.php?id=61583162084174',
    ]);

    // ES translations & localized URLs
    i18n.setLang('es');
    fixture.detectChanges();
    const esItems = getItems();
    expect(esItems.map((i) => i.text)).toEqual([
      'Inicio',
      'Explorar',
      'Guías de Viaje',
      'Para Negocios',
      'Soporte',
    ]);
    expect(esItems[0].href).toContain('https://vamo-app.com/?lang=es');
    expect(esItems[1].href).toContain('https://vamo-app.com/discover/?lang=es');
    expect(esItems[2].href).toContain('https://vamo-app.com/es/guias/');
    expect(esItems[4].href).toContain('https://vamo-app.com/support?lang=es');

    // FR translations & localized URLs
    i18n.setLang('fr');
    fixture.detectChanges();
    const frItems = getItems();
    expect(frItems.map((i) => i.text)).toEqual([
      'Accueil',
      'Explorer',
      'Guides de Voyage',
      'Entreprises',
      'Support',
    ]);
    expect(frItems[0].href).toContain('https://vamo-app.com/?lang=fr');
    expect(frItems[1].href).toContain('https://vamo-app.com/discover/?lang=fr');
    expect(frItems[2].href).toContain('https://vamo-app.com/fr/guides/');
    expect(frItems[4].href).toContain('https://vamo-app.com/support?lang=fr');

    // Escape closes menu
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(dropdown.classList.contains('active')).toBe(false);

    i18n.setLang('en');
  });

  it('integrates into MobileBusinessLandingComponent and LoginComponent while preserving Partner Log in and language selector', async () => {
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
          },
        },
      ],
    }).compileComponents();

    const mobileFixture = TestBed.createComponent(MobileBusinessLandingComponent);
    mobileFixture.detectChanges();
    const mobileHeader = mobileFixture.nativeElement.querySelector('header.mbl-header') as HTMLElement;
    expect(mobileHeader.querySelector('[data-testid="mobile-header-login-btn"]')).toBeTruthy();
    expect(mobileHeader.querySelector('app-language-selector')).toBeTruthy();
    expect(mobileHeader.querySelector('[data-testid="vamo-website-menu"]')).toBeTruthy();

    const loginFixture = TestBed.createComponent(LoginComponent);
    loginFixture.detectChanges();
    const cardTopActions = loginFixture.nativeElement.querySelector('.card-top-actions') as HTMLElement;
    expect(cardTopActions.querySelector('app-language-selector')).toBeTruthy();
    expect(cardTopActions.querySelector('[data-testid="vamo-website-menu"]')).toBeTruthy();
  });
});
