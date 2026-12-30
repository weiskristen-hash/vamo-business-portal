import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, BehaviorSubject } from 'rxjs';
import { ShellComponent } from './shell.component';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { BusinessService } from '../../core/services/business.service';
import { PwaService } from '../../core/services/pwa.service';
import { I18nService, LANG_PREF_KEY } from '../../core/i18n/i18n.service';

describe('ShellComponent', () => {
  let component: ShellComponent;
  let fixture: ComponentFixture<ShellComponent>;

  const mockUser = {
    id: 'usr-1',
    first_name: 'Elena',
    last_name: 'Gomez',
    email: 'elena@casabonaire.com',
    provider_link: {
      id: 'prov-1',
      name: 'Casa Bonaire Suites',
      subscription_tier: 'starter',
    },
  };

  beforeEach(async () => {
    const authServiceSpy = {
      currentUser: mockUser,
      logout: vi.fn(),
      sessionExpiring$: of(false),
      staySignedIn: vi.fn().mockResolvedValue(true),
    };

    const businessServiceSpy = {
      getAssetUrl: vi.fn().mockReturnValue(''),
    };

    await TestBed.configureTestingModule({
      imports: [ShellComponent],
      providers: [
        provideRouter([]),
        I18nService,
        { provide: AuthService, useValue: authServiceSpy },
        { provide: BusinessService, useValue: businessServiceSpy },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ShellComponent);
    component = fixture.componentInstance;
  });

  it('should create the shell component', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('should render sidebar and topbar elements', () => {
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-sidebar')).toBeTruthy();
    expect(compiled.querySelector('app-topbar')).toBeTruthy();
  });

  it('should toggle mobile navigation drawer and close on escape', () => {
    fixture.detectChanges();
    expect(component.mobileNavOpen).toBe(false);

    component.mobileNavOpen = true;
    expect(component.mobileNavOpen).toBe(true);

    component.onEscape();
    expect(component.mobileNavOpen).toBe(false);
  });

  describe('Authenticated Shell Localization', () => {
    it('should render authenticated LanguageSelectorComponent inside topbar', () => {
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      const langSelector = compiled.querySelector('app-topbar app-language-selector');
      expect(langSelector).toBeTruthy();
    });

    it('should immediately switch shell labels between EN and ES without reload', () => {
      const i18n = TestBed.inject(I18nService);
      i18n.setLang('en');
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      const sidebar = compiled.querySelector('app-sidebar')!;

      // English labels
      expect(sidebar.textContent).toContain('Overview');
      expect(sidebar.textContent).toContain('Business Profile');
      expect(sidebar.textContent).toContain('Posts');
      expect(sidebar.textContent).toContain('Sign Out');

      // Switch to ES
      i18n.setLang('es');
      fixture.detectChanges();

      expect(sidebar.textContent).toContain('Visión general');
      expect(sidebar.textContent).toContain('Perfil del negocio');
      expect(sidebar.textContent).toContain('Publicaciones');
      expect(sidebar.textContent).toContain('Cerrar sesión');

      // Switch back to EN
      i18n.setLang('en');
      fixture.detectChanges();

      expect(sidebar.textContent).toContain('Overview');
      expect(sidebar.textContent).toContain('Sign Out');
    });

    it('should persist language preference and sync documentElement lang', () => {
      const i18n = TestBed.inject(I18nService);

      i18n.setLang('es');
      expect(localStorage.getItem(LANG_PREF_KEY)).toBe('es');
      expect(document.documentElement.lang).toBe('es');

      i18n.setLang('en');
      expect(localStorage.getItem(LANG_PREF_KEY)).toBe('en');
      expect(document.documentElement.lang).toBe('en');
    });

    it('should keep language selector accessible on mobile viewport', () => {
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      const selector = compiled.querySelector('app-topbar app-language-selector');
      expect(selector).toBeTruthy();
      // Ensure it is not nested inside hidden-on-mobile containers (.business-meta)
      const hiddenContainer = compiled.querySelector('.business-meta app-language-selector');
      expect(hiddenContainer).toBeFalsy();
    });
  });

  describe('Predictable Session Expiry Warning Modal', () => {
    it('renders session expiring modal with bilingual buttons when sessionExpiring$ is true', async () => {
      const auth = TestBed.inject(AuthService);
      const expiringSubject = new BehaviorSubject<boolean>(true);
      (auth as any).sessionExpiring$ = expiringSubject.asObservable();

      fixture = TestBed.createComponent(ShellComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      const modal = compiled.querySelector('.session-warning-modal');
      expect(modal).toBeTruthy();
      expect(modal?.textContent).toContain('Session Expiring Soon');
      expect(modal?.textContent).toContain('Stay signed in');
      expect(modal?.textContent).toContain('Sign out');

      // Stay signed in button invokes authService.staySignedIn
      const stayBtn = modal?.querySelectorAll('button')[1] as HTMLButtonElement;
      stayBtn.click();
      expect(auth.staySignedIn).toHaveBeenCalled();

      // Sign out button invokes authService.logout
      const signOutBtn = modal?.querySelectorAll('button')[0] as HTMLButtonElement;
      signOutBtn.click();
      expect(auth.logout).toHaveBeenCalled();
    });
  });

  describe('Mobile-First PWA Navigation, Install Guide & Update Banner', () => {
    it('renders mobile bottom navigation with 5 actions including Create Post while preserving sidebar', () => {
      fixture.detectChanges();
      const compiled = fixture.nativeElement as HTMLElement;
      const navItems = compiled.querySelectorAll('.pwa-bottom-nav .pwa-bottom-nav-item');
      expect(navItems.length).toBe(5);
      expect(compiled.querySelector('app-sidebar')).toBeTruthy();
      expect(compiled.querySelector('.pwa-bottom-nav-item--create')).toBeTruthy();
    });

    it('renders localized install banner on mobile and opens iOS instructions modal', async () => {
      const pwa = TestBed.inject(PwaService);
      const i18n = TestBed.inject(I18nService);
      i18n.setLang('es');
      pwa.platform.set('ios');
      pwa.isStandalone.set(false);
      pwa.installDismissed.set(false);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      const banner = compiled.querySelector('.pwa-install-banner');
      expect(banner).toBeTruthy();
      expect(banner?.textContent).toContain('Instalar VAMO Business');

      await component.onInstallApp();
      fixture.detectChanges();

      const modal = compiled.querySelector('.pwa-guide-modal');
      expect(modal).toBeTruthy();
      expect(modal?.textContent).toContain('Agregar a inicio');

      component.onEscape();
      fixture.detectChanges();
      expect(compiled.querySelector('.pwa-guide-modal')).toBeFalsy();
      i18n.setLang('en');
    });

    it('renders update available banner and invokes PwaService.applyUpdate on click', () => {
      const pwa = TestBed.inject(PwaService);
      const applySpy = vi.spyOn(pwa, 'applyUpdate').mockImplementation(() => {});
      pwa.setUpdateAvailableForTesting(true);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      const updateBtn = compiled.querySelector('.pwa-update-btn') as HTMLButtonElement;
      expect(updateBtn).toBeTruthy();
      updateBtn.click();
      expect(applySpy).toHaveBeenCalledTimes(1);
    });
  });
});
