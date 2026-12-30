import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OnboardingComponent } from './onboarding.component';
import { AuthService } from '../../../core/services/auth.service';
import { GoogleAuthService } from '../../../core/services/google-auth.service';
import { BusinessService } from '../../../core/services/business.service';
import { CustomerErrorService } from '../../../core/services/customer-error.service';
import { ActivatedRoute, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { Area } from '../../../core/models/event.model';

describe('OnboardingComponent (Canonical Source Parity)', () => {
  let component: OnboardingComponent;
  let fixture: ComponentFixture<OnboardingComponent>;
  let authServiceSpy: any;
  let businessServiceSpy: any;
  let routerSpy: any;
  let userSubject: BehaviorSubject<any>;

  const mockAreas: Area[] = [
    {
      id: 'area-lt',
      name: 'Las Terrenas/Samana',
      slug: 'las_terrenas',
      emoji: '🏖️',
      latitude: 19.31,
      longitude: -69.5444,
    },
    {
      id: 'area-pc',
      name: 'Punta Cana',
      slug: 'punta_cana',
      emoji: '🌴',
      latitude: 18.5622,
      longitude: -68.4044,
    },
  ];

  beforeEach(async () => {
    userSubject = new BehaviorSubject<any>(null);

    authServiceSpy = {
      userSubject,
      get currentUser() {
        return userSubject.getValue();
      },
      register: vi.fn().mockResolvedValue(undefined),
      login: vi.fn(),
      createProviderAndLink: vi.fn().mockResolvedValue(undefined),
      loginWithProvider: vi.fn(),
      loginWithGoogle: vi.fn().mockResolvedValue({ id: 'google-user', first_name: 'Mateo', last_name: 'Peralta', email: 'mateo@google.com', provider_link: null }),
      loginWithGoogleCredential: vi.fn().mockResolvedValue({ id: 'google-user', first_name: 'Mateo', last_name: 'Peralta', email: 'mateo@google.com', provider_link: null }),
    };

    businessServiceSpy = {
      getAreas: vi.fn().mockResolvedValue(mockAreas),
    };

    routerSpy = {
      navigate: vi.fn().mockResolvedValue(true),
      navigateByUrl: vi.fn().mockResolvedValue(true),
    };

    await TestBed.configureTestingModule({
      imports: [OnboardingComponent],
      providers: [
        { provide: AuthService, useValue: authServiceSpy },
        { provide: GoogleAuthService, useValue: { loadGoogleScript: vi.fn().mockRejectedValue(new Error('GOOGLE_SDK_UNAVAILABLE')), renderButton: vi.fn() } },
        { provide: BusinessService, useValue: businessServiceSpy },
        { provide: Router, useValue: routerSpy },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: {
                get: vi.fn().mockReturnValue(null),
              },
            },
          },
        },
        CustomerErrorService,
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OnboardingComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('1. starts directly on the first business pitch with loaded areas', () => {
    expect(component).toBeTruthy();
    expect(component.currentStep()).toBe('business-pitch');
    expect(component.areas().length).toBe(2);
    expect(businessServiceSpy.getAreas).toHaveBeenCalled();
  });

  it('2. requestLocation detects nearest area within Dominican Republic radius (<=300km)', async () => {
    // Mock navigator.geolocation in Las Terrenas
    const mockGeolocation = {
      getCurrentPosition: vi.fn().mockImplementation((success) =>
        success({
          coords: {
            latitude: 19.32,
            longitude: -69.54,
          },
        })
      ),
    };
    vi.stubGlobal('navigator', { geolocation: mockGeolocation });

    await component.requestLocation();

    expect(component.nearestArea()?.id).toBe('area-lt');
    expect(component.selectedArea()?.id).toBe('area-lt');
    expect(component.notInDR()).toBe(false);
    expect(component.currentStep()).toBe('area');

    vi.unstubAllGlobals();
  });

  it('3. requestLocation sets notInDR = true when location is > 300km from any DR area', async () => {
    // Mock navigator.geolocation in New York (lat: 40.71, lon: -74.00)
    const mockGeolocation = {
      getCurrentPosition: vi.fn().mockImplementation((success) =>
        success({
          coords: {
            latitude: 40.7128,
            longitude: -74.006,
          },
        })
      ),
    };
    vi.stubGlobal('navigator', { geolocation: mockGeolocation });

    await component.requestLocation();

    expect(component.notInDR()).toBe(true);
    expect(component.nearestArea()).toBeNull();
    expect(component.currentStep()).toBe('area');

    vi.unstubAllGlobals();
  });

  it('4. does not allow business details until an area is selected', () => {
    component.currentStep.set('area');
    component.isLoggedInUser.set(true);
    component.continueFromArea();
    expect(component.currentStep()).toBe('area');
    expect(component.isBusinessFormValid()).toBe(false);
  });

  it('5. area selection continues directly to business details for an authenticated new user', () => {
    component.isLoggedInUser.set(true);
    component.selectArea(mockAreas[1]);
    component.continueFromArea();
    expect(component.selectedArea()?.id).toBe('area-pc');
    expect(component.currentStep()).toBe('business-details');
  });

  it('6. presents the business pitch without an explore or consumer registration choice', () => {
    expect(component.pitchSlide()).toBe(0);
    expect(fixture.nativeElement.querySelector('.ob-step--pitch')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.ob-step--intent')).toBeNull();
    expect(fixture.nativeElement.querySelector('.ob-step--location')).toBeNull();
    expect(fixture.nativeElement.querySelector('.ob-step--browse')).toBeNull();
  });

  it('7. pitch slides advance sequentially (0 -> 1 -> 2 -> business-register)', () => {
    component.currentStep.set('business-pitch');
    component.pitchSlide.set(0);

    component.nextPitchSlide();
    expect(component.pitchSlide()).toBe(1);

    component.nextPitchSlide();
    expect(component.pitchSlide()).toBe(2);

    component.nextPitchSlide();
    expect(component.currentStep()).toBe('business-register');
  });

  it('8. back navigation stays within the business flow and exits to login from the first pitch', () => {
    component.currentStep.set('business-register');
    component.goBack();
    expect(component.currentStep()).toBe('business-pitch');
    expect(component.pitchSlide()).toBe(2);
    component.goBack();
    expect(component.pitchSlide()).toBe(1);
    component.goBack();
    expect(component.pitchSlide()).toBe(0);
    component.goBack();
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
    component.currentStep.set('business-details');
    component.goBack();
    expect(component.currentStep()).toBe('area');
    component.goBack();
    expect(component.currentStep()).toBe('business-pitch');
    expect(component.pitchSlide()).toBe(2);
  });

  it('9. cancelOnboarding redirects to /login for guest user', async () => {
    await component.cancelOnboarding();
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
  });

  it('10. user form validation validates names, email format, password minlength 6, confirmation match, and terms', () => {
    component.firstName = '';
    component.lastName = '';
    component.email = 'not-an-email';
    component.password = '123';
    component.confirmPassword = '456';
    component.agreedToTerms = false;
    expect(component.isUserFormValid()).toBe(false);

    component.firstName = 'Elena';
    component.lastName = 'Gomez';
    component.email = 'elena@vamo.do';
    component.password = 'pass123';
    component.confirmPassword = 'pass123';
    component.agreedToTerms = true;
    expect(component.isUserFormValid()).toBe(true);
  });

  it('11. email registration collects an area before proceeding to business details', async () => {
    authServiceSpy.login.mockResolvedValueOnce({
      id: 'usr-browse',
      provider_link: null,
    });

    component.firstName = 'Elena';
    component.lastName = 'Gomez';
    component.email = 'elena@consumer.do';
    component.password = 'pass123';
    component.confirmPassword = 'pass123';
    component.agreedToTerms = true;

    await component.registerBusinessUser();

    expect(authServiceSpy.register).toHaveBeenCalledWith({
      first_name: 'Elena',
      last_name: 'Gomez',
      email: 'elena@consumer.do',
      password: 'pass123',
    });
    expect(authServiceSpy.login).toHaveBeenCalledWith('elena@consumer.do', 'pass123');
    expect(component.currentStep()).toBe('area');
    expect(component.isLoggedInUser()).toBe(true);
    expect(routerSpy.navigate).not.toHaveBeenCalled();
    expect(authServiceSpy.createProviderAndLink).not.toHaveBeenCalled();
  });

  it('12. registerBusinessUser registers, logs in, and advances to business-details', async () => {
    authServiceSpy.login.mockResolvedValueOnce({
      id: 'usr-biz',
      email: 'owner@resort.do',
    });

    component.firstName = 'Marco';
    component.lastName = 'Diaz';
    component.email = 'owner@resort.do';
    component.password = 'secret123';
    component.confirmPassword = 'secret123';
    component.agreedToTerms = true;

    component.selectedArea.set(mockAreas[0]);
    await component.registerBusinessUser();

    expect(authServiceSpy.register).toHaveBeenCalled();
    expect(authServiceSpy.login).toHaveBeenCalledWith('owner@resort.do', 'secret123');
    expect(component.currentStep()).toBe('business-details');
  });

  it('13. business form validation requires name, type, >=20 char description, valid phone, and address', () => {
    component.selectedArea.set(mockAreas[0]);
    component.businessName = 'Playa Grill';
    component.businessType = 'restaurant';
    component.businessDescription = 'Too short'; // < 20 chars
    component.businessPhone = '123'; // invalid
    component.businessAddress = 'Playa Bonita';
    expect(component.isBusinessFormValid()).toBe(false);

    component.businessDescription = 'Authentic Caribbean seafood right on the beachfront.';
    component.businessPhone = '+1 809-555-0199';
    expect(component.isBusinessFormValid()).toBe(true);
  });

  it('14. submitBusinessDetails builds canonical provider payload and routes to /app/listings/create', async () => {
    component.selectedArea.set(mockAreas[0]);
    component.email = 'owner@playagrill.do';
    component.businessName = 'Playa Grill';
    component.businessType = 'restaurant_and_bar';
    component.businessDescription = 'Authentic Caribbean seafood and fresh cocktails on the beach.';
    component.businessPhone = '+1 809-555-0199';
    component.waNumberSameAsPhone = true;
    component.businessAddress = 'Playa Bonita #42';

    await component.submitBusinessDetails();

    expect(authServiceSpy.createProviderAndLink).toHaveBeenCalledWith({
      name: 'Playa Grill',
      business_type: 'restaurant_and_bar',
      description: 'Authentic Caribbean seafood and fresh cocktails on the beach.',
      phone: '+1 809-555-0199',
      wa_number: '+1 809-555-0199',
      email: 'owner@playagrill.do',
      address: 'Playa Bonita #42',
      city: 'Las Terrenas/Samana',
      area: 'area-lt',
      location: {
        type: 'Point',
        coordinates: [-69.5444, 19.31],
      },
      status: 'published',
    });

    expect(routerSpy.navigate).toHaveBeenCalledWith(['/app/listings/create'], { replaceUrl: true });
  });

  it('15. Google signup avoids hosted OAuth and renders Apple alongside Google in business registration', async () => {
    component.currentStep.set('business-register');
    fixture.detectChanges();
    await component.onGoogleSignUp();
    expect(authServiceSpy.loginWithGoogle).toHaveBeenCalledOnce();
    expect(authServiceSpy.loginWithProvider).not.toHaveBeenCalled();
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('.ob-social-row button')) as HTMLButtonElement[];
    expect(buttons.some((b) => b.textContent?.includes('Apple'))).toBe(true);
    expect(buttons.some((b) => b.textContent?.includes('Google'))).toBe(true);
    component.onAppleSignUp();
    expect(authServiceSpy.loginWithProvider).toHaveBeenCalledWith('apple', '/app/listings/create');
  });

  it('16. progress dots match pitch, account, area, and business details', () => {
    expect(component.progressDots.length).toBe(4);
    expect(component.progressDots.filter((d) => d.active).length).toBe(1);
    component.currentStep.set('business-register');
    expect(component.progressDots.filter((d) => d.active).length).toBe(2);
    component.currentStep.set('area');
    expect(component.progressDots.filter((d) => d.active).length).toBe(3);
    component.currentStep.set('business-details');
    expect(component.progressDots.every((d) => d.active)).toBe(true);
  });

  it('17. Google popup resumes business details with the selected area and authenticated profile', async () => {
    component.selectedArea.set(mockAreas[1]);
    component.businessName = 'Existing form value';
    component.currentStep.set('business-register');
    await component.onGoogleCredentialSuccess('mock-google-credential');
    expect(authServiceSpy.loginWithGoogleCredential).toHaveBeenCalledWith('mock-google-credential');
    expect(authServiceSpy.loginWithProvider).not.toHaveBeenCalled();
    expect(component.currentStep()).toBe('business-details');
    expect(component.selectedArea()).toEqual(mockAreas[1]);
    expect(component.businessName).toBe('Existing form value');
    expect(component.email).toBe('mateo@google.com');
    expect(component.isLoggedInUser()).toBe(true);
    expect(authServiceSpy.createProviderAndLink).not.toHaveBeenCalled();
    expect(routerSpy.navigate).not.toHaveBeenCalled();
    expect(component.loading()).toBe(false);
  });

  it('Google signup routes a linked business to overview without creating another business', async () => {
    authServiceSpy.loginWithGoogleCredential.mockResolvedValue({ id: 'owner', provider_link: { id: 'provider' } });
    await component.onGoogleCredentialSuccess('credential');
    expect(routerSpy.navigateByUrl).toHaveBeenCalledWith('/app/overview');
    expect(authServiceSpy.createProviderAndLink).not.toHaveBeenCalled();
  });

  it('Google signup asks for an area when a new business user has not chosen one', async () => {
    component.currentStep.set('business-register');
    await component.onGoogleCredentialSuccess('credential');
    expect(component.currentStep()).toBe('area');
    expect(component.isLoggedInUser()).toBe(true);
    component.selectArea(mockAreas[0]);
    component.continueFromArea();
    expect(component.currentStep()).toBe('business-details');
    expect(authServiceSpy.createProviderAndLink).not.toHaveBeenCalled();
    expect(routerSpy.navigate).not.toHaveBeenCalled();
  });

  it.each(['GOOGLE_POPUP_CLOSED', 'GOOGLE_SDK_UNAVAILABLE', 'GOOGLE_FLOW_FAILED_500'])('Google %s failure preserves the onboarding step and area', async (message) => {
    component.currentStep.set('business-register');
    component.selectedArea.set(mockAreas[0]);
    authServiceSpy.loginWithGoogleCredential.mockRejectedValue(new Error(message));
    await component.onGoogleCredentialSuccess('credential');
    expect(component.currentStep()).toBe('business-register');
    expect(component.selectedArea()).toEqual(mockAreas[0]);
    expect(component.loading()).toBe(false);
    expect(component.errorMessage()).toBeTruthy();
    expect(component.errorMessage()).not.toContain(message);
    expect(routerSpy.navigate).not.toHaveBeenCalled();
    expect(authServiceSpy.createProviderAndLink).not.toHaveBeenCalled();
  });

  it('ignores a repeated Google credential while authentication is in progress', async () => {
    let resolve!: (user: any) => void;
    authServiceSpy.loginWithGoogleCredential.mockImplementation(() => new Promise((r) => { resolve = r; }));
    const first = component.onGoogleCredentialSuccess('first');
    await component.onGoogleCredentialSuccess('second');
    expect(authServiceSpy.loginWithGoogleCredential).toHaveBeenCalledOnce();
    resolve({ id: 'user', provider_link: null });
    await first;
    expect(component.loading()).toBe(false);
  });

  it('18. ngOnInit resumes business onboarding at business-details step when social=business query param is present', async () => {
    const route = TestBed.inject(ActivatedRoute);
    (route.snapshot as any).queryParamMap = {
      get: (key: string) => (key === 'social' ? 'business' : null),
    };
    const mockGoogleUser = {
      id: 'usr-google',
      first_name: 'Mateo',
      last_name: 'Peralta',
      email: 'mateo@google.com',
      provider_link: null,
    };
    userSubject.next(mockGoogleUser);
    authServiceSpy.waitForInitialAuth = vi.fn().mockResolvedValue(mockGoogleUser);
    sessionStorage.setItem('ob_area', JSON.stringify({
      id: 'area-lt',
      name: 'Las Terrenas/Samana',
      emoji: '🌴',
      latitude: 19.31,
      longitude: -69.5444,
    }));

    const fixtureNew = TestBed.createComponent(OnboardingComponent);
    const compNew = fixtureNew.componentInstance;
    await compNew.ngOnInit();

    expect(compNew.currentStep()).toBe('business-details');
    expect(compNew.firstName).toBe('Mateo');
    expect(compNew.lastName).toBe('Peralta');
    expect(compNew.email).toBe('mateo@google.com');
    expect(compNew.selectedArea()?.id).toBe('area-lt');
  });
  it('an authenticated user without a business resumes at area selection without another account form', async () => {
    userSubject.next({ id: 'existing-user', email: 'existing@vamo.do', provider_link: null });
    const resumed = TestBed.createComponent(OnboardingComponent).componentInstance;
    await resumed.ngOnInit();
    expect(resumed.currentStep()).toBe('area');
    expect(resumed.email).toBe('existing@vamo.do');
    expect(authServiceSpy.register).not.toHaveBeenCalled();
  });

  it('an authenticated business user goes to overview instead of creating another business', async () => {
    userSubject.next({ id: 'owner', provider_link: { id: 'provider' } });
    const resumed = TestBed.createComponent(OnboardingComponent).componentInstance;
    await resumed.ngOnInit();
    expect(routerSpy.navigateByUrl).toHaveBeenCalledWith('/app/overview');
    expect(authServiceSpy.createProviderAndLink).not.toHaveBeenCalled();
  });

  it('an authenticated user going back from area can return without being asked to register again', () => {
    component.isLoggedInUser.set(true);
    component.currentStep.set('area');
    component.goBack();
    component.nextPitchSlide();
    expect(component.currentStep()).toBe('area');
    expect(authServiceSpy.register).not.toHaveBeenCalled();
  });

  it('opens business-register step directly when route is /register', async () => {
    const route = TestBed.inject(ActivatedRoute);
    (route.snapshot as any).routeConfig = { path: 'register' };
    (route.snapshot as any).queryParamMap = { get: () => null };

    const regComp = TestBed.createComponent(OnboardingComponent).componentInstance;
    await regComp.ngOnInit();

    expect(regComp.currentStep()).toBe('business-register');
    expect(regComp.isDirectEntry()).toBe(true);
  });

  it('opens business-register step directly when step=register query param is present', async () => {
    const route = TestBed.inject(ActivatedRoute);
    (route.snapshot as any).routeConfig = { path: 'onboarding' };
    (route.snapshot as any).queryParamMap = {
      get: (key: string) => (key === 'step' ? 'register' : null),
    };

    const regComp = TestBed.createComponent(OnboardingComponent).componentInstance;
    await regComp.ngOnInit();

    expect(regComp.currentStep()).toBe('business-register');
    expect(regComp.isDirectEntry()).toBe(true);
  });

  it('navigates to /login when clicking goBack on business-register if entered directly', async () => {
    const route = TestBed.inject(ActivatedRoute);
    (route.snapshot as any).routeConfig = { path: 'register' };
    (route.snapshot as any).queryParamMap = { get: () => null };

    const regComp = TestBed.createComponent(OnboardingComponent).componentInstance;
    await regComp.ngOnInit();

    regComp.goBack();
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
  });

  it('navigates to /login when clicking cancelOnboarding on business-register', async () => {
    const route = TestBed.inject(ActivatedRoute);
    (route.snapshot as any).routeConfig = { path: 'register' };
    (route.snapshot as any).queryParamMap = { get: () => null };

    const regComp = TestBed.createComponent(OnboardingComponent).componentInstance;
    await regComp.ngOnInit();

    await regComp.cancelOnboarding();
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
  });

  describe('Registration Error Handling Regressions', () => {
    beforeEach(() => {
      component.currentStep.set('business-register');
      component.firstName = 'Marco';
      component.lastName = 'Diaz';
      component.email = 'existing@resort.do';
      component.password = 'secret123';
      component.confirmPassword = 'secret123';
      component.agreedToTerms = true;
      component.i18n.setLang('en');
      fixture.detectChanges();
    });

    afterEach(() => {
      component.i18n.setLang('en');
    });

    it('shows duplicate email banner with Sign in and reset password links in EN and ES when Directus returns RECORD_NOT_UNIQUE', async () => {
      authServiceSpy.register.mockRejectedValueOnce({
        errors: [{ extensions: { code: 'RECORD_NOT_UNIQUE' }, message: 'Email is already registered' }],
      });

      await component.registerBusinessUser();
      fixture.detectChanges();

      expect(component.emailTaken()).toBe(true);
      expect(component.errorMessage()).toBeNull();
      expect(component.loading()).toBe(false);

      const warning = fixture.nativeElement.querySelector('.ob-alert-warning') as HTMLElement;
      expect(warning).toBeTruthy();
      expect(warning.textContent).toContain('This email address is already registered.');
      expect(warning.textContent).toContain('Already have a VAMO account?');
      expect(warning.textContent).toContain('Sign in');
      expect(warning.textContent).toContain('reset your password');
      expect(warning.textContent).not.toContain('session has expired');

      const links = Array.from(warning.querySelectorAll('a')) as HTMLAnchorElement[];
      expect(links.length).toBe(2);

      // Switch to Spanish
      component.i18n.setLang('es');
      fixture.detectChanges();
      expect(warning.textContent).toContain('Esta dirección de correo electrónico ya está registrada.');
      expect(warning.textContent).toContain('¿Ya tienes una cuenta de VAMO?');
      expect(warning.textContent).toContain('Inicia sesión');
      expect(warning.textContent).toContain('restablece tu contraseña');
    });

    it('does NOT show "Your session has expired" when registering an existing email with a different password (post-registration login 401)', async () => {
      authServiceSpy.register.mockResolvedValueOnce(undefined);
      authServiceSpy.login.mockRejectedValueOnce({
        status: 401,
        errors: [{ extensions: { code: 'INVALID_CREDENTIALS' }, message: 'Invalid user credentials.' }],
      });

      await component.registerBusinessUser();
      fixture.detectChanges();

      expect(component.emailTaken()).toBe(false);
      expect(component.showAuthRecoveryLinks()).toBe(true);
      expect(component.errorMessage()).toBe(
        "We couldn't complete registration with this email. If you already have a VAMO account, sign in or reset your password."
      );
      expect(component.errorMessage()).not.toContain('session has expired');

      const errorAlert = fixture.nativeElement.querySelector('.ob-alert-error') as HTMLElement;
      expect(errorAlert).toBeTruthy();
      expect(errorAlert.textContent).toContain('Sign in');
      expect(errorAlert.textContent).toContain('reset your password');

      // Switch to Spanish reactively
      component.i18n.setLang('es');
      fixture.detectChanges();
      expect(component.errorMessage()).toBe(
        'No pudimos completar el registro con este correo electrónico. Si ya tienes una cuenta de VAMO, inicia sesión o restablece tu contraseña.'
      );
    });

    it('shows network error message when registration fails due to network connection issue', async () => {
      authServiceSpy.register.mockRejectedValueOnce(new Error('NetworkError when attempting to fetch resource.'));

      await component.registerBusinessUser();
      fixture.detectChanges();

      expect(component.errorMessage()).toBe("We're having trouble connecting. Check your connection and try again.");
      expect(component.errorMessage()).not.toContain('session has expired');
    });

    it('shows safe configuration error message in EN and ES when Directus rejects verification_url with INVALID_PAYLOAD', async () => {
      authServiceSpy.register.mockRejectedValueOnce({
        status: 400,
        errors: [
          {
            message: 'Invalid payload. URL "https://vamo-app.com/verify.html" can\'t be used to verify registered users.',
            extensions: {
              reason: 'URL "https://vamo-app.com/verify.html" can\'t be used to verify registered users',
              code: 'INVALID_PAYLOAD',
            },
          },
        ],
      });

      await component.registerBusinessUser();
      fixture.detectChanges();

      expect(component.errorMessage()).toBe(
        'Account registration is temporarily unavailable due to a configuration issue. Please try again later.'
      );
      expect(component.errorMessage()).not.toContain('verify.html');
      expect(component.showAuthRecoveryLinks()).toBe(false);

      component.i18n.setLang('es');
      fixture.detectChanges();
      expect(component.errorMessage()).toBe(
        'El registro de cuentas no está disponible temporalmente debido a un problema de configuración. Por favor inténtalo más tarde.'
      );
    });

    it('shows post-registration sign-in recovery message in EN and ES when registration succeeds but immediate login fails', async () => {
      authServiceSpy.register.mockResolvedValueOnce(undefined);
      authServiceSpy.login.mockRejectedValueOnce(new Error('Login request timed out'));

      await component.registerBusinessUser();
      fixture.detectChanges();

      expect(component.errorMessage()).toBe(
        "Your account was created, but we couldn't sign you in automatically. Please sign in to continue."
      );
      expect(component.showAuthRecoveryLinks()).toBe(true);

      component.i18n.setLang('es');
      fixture.detectChanges();
      expect(component.errorMessage()).toBe(
        'Tu cuenta fue creada, pero no pudimos iniciar sesión automáticamente. Por favor inicia sesión para continuar.'
      );
    });

    it('shows email verification required message in EN and ES when post-registration login indicates unverified account', async () => {
      authServiceSpy.register.mockResolvedValueOnce(undefined);
      authServiceSpy.login.mockRejectedValueOnce({
        errors: [{ extensions: { code: 'UNVERIFIED_USER' }, message: 'Please verify your email before logging in.' }],
      });

      await component.registerBusinessUser();
      fixture.detectChanges();

      expect(component.errorMessage()).toBe(
        'Your account has been created. Please check your inbox and verify your email address before signing in.'
      );
      expect(component.showAuthRecoveryLinks()).toBe(true);

      component.i18n.setLang('es');
      fixture.detectChanges();
      expect(component.errorMessage()).toBe(
        'Tu cuenta ha sido creada. Por favor revisa tu bandeja de entrada y verifica tu correo electrónico antes de iniciar sesión.'
      );
    });
  });

  describe('Business Category & Published Areas Alignment', () => {
    afterEach(() => {
      component.i18n.setLang('en');
    });

    it('displays "Business Category" label, placeholder, and validation message in EN and ES with the exact 14 VAMO app options in order', () => {
      component.currentStep.set('business-details');
      component.i18n.setLang('en');
      fixture.detectChanges();

      const label = fixture.nativeElement.querySelector('label[for="businessType"]') as HTMLElement;
      expect(label).toBeTruthy();
      expect(label.textContent?.trim()).toBe('Business Category *');

      const select = fixture.nativeElement.querySelector('select#businessType') as HTMLSelectElement;
      expect(select).toBeTruthy();
      const options = Array.from(select.querySelectorAll('option')) as HTMLOptionElement[];
      expect(options[0].textContent?.trim()).toBe('Select business category');

      const optionValues = options.slice(1).map((o) => o.value);
      const optionLabels = options.slice(1).map((o) => o.textContent?.trim());
      expect(optionValues).toEqual([
        'restaurant_and_bar',
        'restaurant',
        'bar',
        'disco_club',
        'bakery',
        'wellness',
        'car_rental',
        'excursions',
        'sports',
        'shopping',
        'hair-dresser',
        'arts_and_culture',
        'services',
        'other',
      ]);
      expect(optionLabels).toEqual([
        'Restaurant & Bar',
        'Restaurant',
        'Bar',
        'Disco / Club',
        'Bakery / Café',
        'Wellness & Spa',
        'Car Rental',
        'Excursions & Tours',
        'Sports & Outdoor',
        'Shopping',
        'Hair & Beauty',
        'Art & Culture',
        'Other Services',
        'Other',
      ]);

      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      const errorEl = select.parentElement?.querySelector('.field-error') as HTMLElement;
      expect(errorEl?.textContent?.trim()).toBe('Please select a business category');

      // Switch to Spanish
      component.i18n.setLang('es');
      fixture.detectChanges();
      expect(label.textContent?.trim()).toBe('Categoría del negocio *');
      expect(options[0].textContent?.trim()).toBe('Selecciona la categoría de negocio');
      expect(errorEl?.textContent?.trim()).toBe('Por favor selecciona la categoría de negocio');
    });

    it('shows published-areas unavailable notice and retries loading when getAreas() returns empty or fails', async () => {
      businessServiceSpy.getAreas.mockRejectedValueOnce(new Error('Directus unavailable'));
      await component.loadAreas();
      component.currentStep.set('area');
      fixture.detectChanges();

      expect(component.areasError()).toBe(true);
      expect(component.areas()).toEqual([]);
      const notice = fixture.nativeElement.querySelector('.ob-areas-unavailable') as HTMLElement;
      expect(notice).toBeTruthy();
      expect(notice.textContent).toContain('Published areas could not be loaded right now. Please try again.');

      // Clicking retry reloads published areas
      businessServiceSpy.getAreas.mockResolvedValueOnce(mockAreas);
      const retryBtn = notice.querySelector('button') as HTMLButtonElement;
      retryBtn.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.areasError()).toBe(false);
      expect(component.areas().length).toBe(2);
      expect(fixture.nativeElement.querySelector('.ob-areas-unavailable')).toBeNull();
    });
  });

  describe('Onboarding UX Improvements — Personal Account, Location & Profile Helpers', () => {
    afterEach(() => {
      component.i18n.setLang('en');
    });

    it('Req 1: displays personal account title, description, and email supporting helper in EN and ES', () => {
      component.currentStep.set('business-register');
      component.i18n.setLang('en');
      fixture.detectChanges();

      const title = fixture.nativeElement.querySelector('.ob-title') as HTMLElement;
      const subtitle = fixture.nativeElement.querySelector('.ob-subtitle') as HTMLElement;
      const emailHint = fixture.nativeElement.querySelector('#ob-personal-email-hint') as HTMLElement;
      const emailInput = fixture.nativeElement.querySelector('#email') as HTMLInputElement;

      expect(title.textContent?.trim()).toBe('Create your personal account');
      expect(subtitle.textContent?.trim()).toBe(
        'Enter your personal information below. You’ll add your business details in the next steps.'
      );
      expect(emailHint.textContent?.trim()).toBe(
        'Use your own email address. Your business contact information can be added separately.'
      );
      expect(emailInput.getAttribute('aria-describedby')).toBe('ob-personal-email-hint');
      expect(emailInput.getAttribute('placeholder')).toBe('you@example.com');

      component.i18n.setLang('es');
      fixture.detectChanges();

      expect(title.textContent?.trim()).toBe('Crea tu cuenta personal');
      expect(subtitle.textContent?.trim()).toBe(
        'Ingresa tu información personal a continuación. Agregarás los datos de tu negocio en los siguientes pasos.'
      );
      expect(emailHint.textContent?.trim()).toBe(
        'Usa tu propio correo electrónico. La información de contacto de tu negocio se puede agregar por separado.'
      );
      expect(emailInput.getAttribute('placeholder')).toBe('tunombre@correo.com');
    });

    it('Req 2: displays business-specific location title, subtitle, and "Use my current location" button in EN and ES', () => {
      component.currentStep.set('area');
      component.i18n.setLang('en');
      fixture.detectChanges();

      const title = fixture.nativeElement.querySelector('.ob-title') as HTMLElement;
      const subtitle = fixture.nativeElement.querySelector('.ob-subtitle') as HTMLElement;
      const locBtn = fixture.nativeElement.querySelector('.ob-footer .btn-ghost') as HTMLButtonElement;

      expect(title.textContent?.trim()).toBe('Where is your business located?');
      expect(subtitle.textContent?.trim()).toBe('Select the area where your business operates.');
      expect(locBtn.textContent?.trim()).toBe('Use my current location');

      component.i18n.setLang('es');
      fixture.detectChanges();

      expect(title.textContent?.trim()).toBe('¿Dónde está ubicado tu negocio?');
      expect(subtitle.textContent?.trim()).toBe('Selecciona la zona donde opera tu negocio.');
      expect(locBtn.textContent?.trim()).toBe('Usar mi ubicación actual');
    });

    it('Req 3: displays visible blue VAMO Tip on Business Description, updated EN/ES placeholders, and preserves min-20 validation', () => {
      component.selectedArea.set(mockAreas[0]);
      component.currentStep.set('business-details');
      component.i18n.setLang('en');
      fixture.detectChanges();

      const descTip = fixture.nativeElement.querySelector('#ob-business-desc-tip') as HTMLElement;
      const descTextarea = fixture.nativeElement.querySelector('#businessDescription') as HTMLTextAreaElement;
      const nameInput = fixture.nativeElement.querySelector('#businessName') as HTMLInputElement;
      const addrInput = fixture.nativeElement.querySelector('#businessAddress') as HTMLInputElement;

      expect(descTip).toBeTruthy();
      expect(descTip.classList.contains('vamo-tip-box')).toBe(true);
      expect(descTip.textContent?.trim()).toBe(
        'VAMO Tip: This is what customers will see on your business profile, so describe your business clearly and simply.'
      );
      expect(descTextarea.getAttribute('aria-describedby')).toBe('ob-business-desc-tip');
      expect(descTextarea.getAttribute('placeholder')).toBe(
        'Describe your business, what you offer, and what customers can expect.'
      );
      expect(nameInput.getAttribute('placeholder')).toBe('e.g. Las Terrenas Beach Club');
      expect(addrInput.getAttribute('placeholder')).toBe('e.g. Calle Principal #14, Las Terrenas');

      // Switch to Spanish
      component.i18n.setLang('es');
      fixture.detectChanges();

      expect(descTip.textContent?.trim()).toBe(
        'Consejo VAMO: Esto es lo que verán los clientes en el perfil de tu negocio, así que descríbelo de forma clara y sencilla.'
      );
      expect(descTextarea.getAttribute('placeholder')).toBe(
        'Describe tu negocio, lo que ofreces y lo que los clientes pueden esperar.'
      );
      expect(nameInput.getAttribute('placeholder')).toBe('ej. Las Terrenas Beach Club');
      expect(addrInput.getAttribute('placeholder')).toBe('ej. Calle Principal #14, Las Terrenas');
    });
  });

  describe('Multi-Source Quick Setup: Manual Overwrite Protection, Conflicts & Multi-Location Discovery', () => {
    it('never overwrites manually entered values without confirmation, surfaces conflicts, places verified pin, and requires confirmation for discovered extra locations', async () => {
      component.selectedArea.set(mockAreas[0]);
      component.currentStep.set('business-details');
      component.businessName = 'My Custom Restaurant Name';
      component.businessPhone = '+1 809 555 9999';
      fixture.detectChanges();

      await component.applyQuickSetup({
        details: {
          isBusinessInfo: true,
          name: 'Extracted Restaurant Name',
          description: 'Warm coastal kitchen with fresh seafood, cocktails, and sunset music.',
          businessType: 'restaurant',
          address: 'Francisco Alberto Camaño Deño 11, Las Terrenas',
          destination: 'Las Terrenas',
          phone: '+1 809 555 1111',
          whatsapp: '+1 809 555 1111',
          email: 'hola@chinas.do',
          website: 'https://chinas.do',
          instagram: '@chinas.lt',
          facebook: null,
          googleBusinessLink: 'https://maps.app.goo.gl/96iWbWgaMy6pZCeK6',
          openingHours: null,
          hasLogoCandidate: false,
          uncertainFields: [],
          conflictingFields: [
            { field: 'phone', values: ['+1 809 555 1111', '+1 809 555 2222'], note: 'Website vs Maps' },
          ],
          additionalLocations: [
            {
              name: 'CHIÑAS Cabarete',
              address: 'Playa Cabarete 5',
              destination: 'Cabarete',
              phone: '+1 809 555 3333',
              whatsapp: null,
              email: null,
              website: null,
              instagram: null,
              facebook: null,
              openingHours: null,
              googleMapsUrl: null,
              verifiedPin: { lat: 19.751, lng: -70.411, source: 'google_places' },
              source: 'google_maps',
            },
          ],
          verifiedPin: { lat: 19.3124, lng: -69.5418, source: 'google_places' },
          notes: null,
        },
        meta: null,
        logoFile: null,
      });
      fixture.detectChanges();

      // Manually typed name and phone were NOT overwritten silently
      expect(component.businessName).toBe('My Custom Restaurant Name');
      expect(component.businessPhone).toBe('+1 809 555 9999');
      expect(component.pendingManualOverwrites().map((o) => o.field)).toContain('name');
      expect(component.pendingManualOverwrites().map((o) => o.field)).toContain('phone');

      // Empty fields WERE populated automatically
      expect(component.businessDescription).toContain('Warm coastal kitchen');
      expect(component.businessEmail).toBe('hola@chinas.do');
      expect(component.businessGoogleMapsLink).toBe('https://maps.app.goo.gl/96iWbWgaMy6pZCeK6');

      // Verified Google Places pin placed accurately
      expect(component.businessPinLat).toBe(19.3124);
      expect(component.businessPinLng).toBe(-69.5418);

      // Conflicts and discovered extra locations require explicit user action
      expect(component.quickSetupConflicts().length).toBe(1);
      expect(component.discoveredLocations().length).toBe(1);
      expect(component.discoveredLocations()[0].selected).toBe(false);

      // Owner confirms overwrite for name and selects the discovered extra location
      component.confirmOverwriteSuggestion('name');
      expect(component.businessName).toBe('Extracted Restaurant Name');
      component.dismissOverwriteSuggestion('phone');
      expect(component.businessPhone).toBe('+1 809 555 9999');
      component.toggleDiscoveredLocation(0);
      expect(component.discoveredLocations()[0].selected).toBe(true);
    });

    it('handles 7 El Mosquito locations with distinct Instagrams/hours, refuses silent primary address substitution, and retries only failed saves without duplicates', async () => {
      component.selectedArea.set(mockAreas[0]);
      component.currentStep.set('business-details');
      component.businessName = 'El Mosquito';
      component.businessType = 'restaurant_and_bar';
      component.businessDescription = 'Iconic coastal cocktail bar and live music venue in the Dominican Republic.';
      component.businessPhone = '+1 809 555 0100';
      component.businessAddress = 'Calle Principal 1, Las Terrenas';
      component.setBusinessPin(19.3175, -69.5422);

      // 6 additional "El Mosquito" locations (7 total) with distinct Instagrams & opening hours
      const extraBranches = [
        { name: 'El Mosquito', address: 'Playa Bonita 22', destination: 'Las Terrenas', instagram: '@elmosquito.bonita', pin: { lat: 19.322, lng: -69.571, source: 'google_maps_url' as const } },
        { name: 'El Mosquito', address: 'Punta Popy 8', destination: 'Las Terrenas', instagram: '@elmosquito.popy', pin: { lat: 19.326, lng: -69.528, source: 'google_maps_url' as const } },
        { name: 'El Mosquito', address: 'Playa Cabarete 4', destination: 'Cabarete', instagram: '@elmosquito.cabarete', pin: { lat: 19.7498, lng: -70.4083, source: 'google_maps_url' as const } },
        { name: 'El Mosquito', address: 'Pedro Clisante 19', destination: 'Sosúa', instagram: '@elmosquito.sosua', pin: { lat: 19.754, lng: -70.517, source: 'google_maps_url' as const } },
        // Branch #5 deliberately missing address & pin -> MUST fail rather than substituting primary address/pin!
        { name: 'El Mosquito', address: null, destination: 'Santo Domingo', instagram: '@elmosquito.sdq', pin: null },
        { name: 'El Mosquito', address: 'Bávaro Plaza 3', destination: 'Punta Cana', instagram: '@elmosquito.bavaro', pin: { lat: 18.681, lng: -68.426, source: 'google_maps_url' as const } },
      ];

      await component.applyQuickSetup({
        details: {
          isBusinessInfo: true,
          name: 'El Mosquito',
          description: 'Iconic coastal cocktail bar and live music venue in the Dominican Republic.',
          businessType: 'restaurant_and_bar',
          address: 'Calle Principal 1, Las Terrenas',
          destination: 'Las Terrenas',
          phone: '+1 809 555 0100',
          whatsapp: '+1 809 555 0100',
          email: 'hola@elmosquito.do',
          website: 'https://elmosquito.do',
          instagram: '@elmosquito.lt',
          facebook: null,
          googleBusinessLink: null,
          openingHours: null,
          hasLogoCandidate: false,
          uncertainFields: [],
          conflictingFields: [],
          additionalLocations: extraBranches.map((b) => ({
            name: b.name,
            address: b.address,
            destination: b.destination,
            phone: '+1 809 555 0199',
            whatsapp: null,
            email: null,
            website: null,
            instagram: b.instagram,
            facebook: null,
            openingHours: [{ day: 'friday' as const, opens_at: '18:00', closes_at: '02:00', closed: false }],
            googleMapsUrl: null,
            verifiedPin: b.pin,
            source: 'google_maps' as const,
          })),
          verifiedPin: { lat: 19.3175, lng: -69.5422, source: 'google_maps_url' },
          notes: null,
        },
        meta: null,
        logoFile: null,
      });

      // Confirm all 6 extra locations
      for (let i = 0; i < 6; i++) {
        component.toggleDiscoveredLocation(i);
      }

      const createdPayloads: any[] = [];
      let failSosuaOnce = true;
      const fakeLocationsService = {
        createLocationAndVerifyActive: vi.fn(async (payload: any) => {
          if (payload.instagram === '@elmosquito.sosua' && failSosuaOnce) {
            failSosuaOnce = false;
            throw new Error('Transient Directus timeout');
          }
          createdPayloads.push(payload);
          return { providerId: `prov-extra-${createdPayloads.length}`, user: { id: 'u1' } };
        }),
        switchTo: vi.fn().mockResolvedValue(true),
      };
      (component as any).locationsService = fakeLocationsService;
      const auth = TestBed.inject(AuthService) as any;
      vi.spyOn(auth, 'currentUser', 'get').mockReturnValue({
        id: 'u1',
        email: 'owner@elmosquito.do',
        provider_link: { id: 'prov-primary' },
      });

      await component.submitBusinessDetails();

      // Primary created once; 4 valid branches saved; Sosúa failed transiently; Santo Domingo failed due to missing unique address/pin (NEVER substituted primary!)
      expect(component.primaryCreatedProviderId).toBe('prov-primary');
      expect(createdPayloads.length).toBe(4);
      expect(createdPayloads.some((p) => p.instagram === '@elmosquito.sdq')).toBe(false);
      expect(component.hasFailedDiscoveredLocations()).toBe(true);
      expect(component.discoveredLocations()[3].saveStatus).toBe('failed');
      expect(component.discoveredLocations()[4].saveStatus).toBe('failed');

      // Owner fills Santo Domingo's unique address & pin, then retries ONLY failed locations
      component.discoveredLocations.update((arr) =>
        arr.map((item, idx) =>
          idx === 4
            ? {
                ...item,
                address: 'Calle El Conde 10, Zona Colonial',
                verifiedPin: { lat: 18.473, lng: -69.884, source: 'google_maps_url' },
              }
            : item,
        ),
      );
      await component.retryFailedLocations();

      // Retry saved ONLY the 2 failed locations (6 total additional created, ZERO duplicates, primary NOT recreated!)
      expect(createdPayloads.length).toBe(6);
      expect(component.hasFailedDiscoveredLocations()).toBe(false);
      expect(component.discoveredLocations().every((l) => l.saveStatus === 'saved' && Boolean(l.savedProviderId))).toBe(true);
      expect(fakeLocationsService.switchTo).toHaveBeenCalledWith('prov-primary');
    });
  });

});

