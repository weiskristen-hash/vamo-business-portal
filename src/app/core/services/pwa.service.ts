import { Injectable, OnDestroy, computed, signal } from '@angular/core';

export type PwaPlatform = 'ios' | 'android' | 'desktop';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export const PWA_INSTALL_DISMISSED_KEY = 'vamo_pwa_install_dismissed_at';
export const PWA_INSTALL_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
const KEYBOARD_HEIGHT_DELTA_PX = 140;

const SW_DENY_PREFIXES = [
  '/api/',
  '/auth/',
  '/login',
  '/register',
  '/onboarding',
  '/forgot-password',
  '/billing',
  '/stripe',
  '/checkout',
  '/users/',
  '/items/',
  '/flows/',
  '/app/',
];

const STATIC_ICON_RE =
  /^\/(android-chrome(?:-maskable)?-(?:192x192|512x512)\.png|apple-touch-icon\.png|favicon(?:-\d+x\d+)?\.(?:png|ico)|manifest\.webmanifest)$/i;
const HASHED_BUNDLE_RE =
  /^\/[A-Za-z0-9._/-]+-[A-Za-z0-9_-]{6,16}\.(?:js|css|woff2?|ttf|eot|svg|png|jpg|jpeg|webp|ico)$/i;
const PUBLIC_ASSET_RE =
  /^\/assets\/.+\.(?:png|jpe?g|webp|svg|ico|woff2?|ttf|css)$/i;

/**
 * Pure mirror of public/sw.js cache security allowlist so unit tests verify
 * zero sensitive account, auth, API, Directus, or Stripe URLs are ever cached.
 */
export function isSafeStaticCacheUrl(urlString: string, origin: string): boolean {
  let url: URL;
  try {
    url = new URL(urlString, origin);
  } catch {
    return false;
  }

  if (url.origin !== origin) return false;
  const pathname = url.pathname;
  if (pathname === '/sw.js') return false;

  for (const prefix of SW_DENY_PREFIXES) {
    if (pathname === prefix.replace(/\/$/, '') || pathname.startsWith(prefix)) {
      return false;
    }
  }

  if (url.search && /(?:token|code|secret|session|auth|key|password|stripe|checkout)/i.test(url.search)) {
    return false;
  }

  return (
    STATIC_ICON_RE.test(pathname) ||
    PUBLIC_ASSET_RE.test(pathname) ||
    HASHED_BUNDLE_RE.test(pathname)
  );
}

export function detectPwaPlatform(userAgent: string, maxTouchPoints = 0): PwaPlatform {
  const ua = (userAgent || '').toLowerCase();
  const isIosDevice =
    /iphone|ipad|ipod/.test(ua) ||
    (/macintosh/.test(ua) && maxTouchPoints > 1);
  if (isIosDevice) return 'ios';
  if (/android/.test(ua)) return 'android';
  return 'desktop';
}

export function isStandaloneDisplayMode(win?: Window): boolean {
  if (!win) return false;
  try {
    if ((win.navigator as any)?.standalone === true) return true;
    if (typeof win.matchMedia === 'function') {
      if (win.matchMedia('(display-mode: standalone)').matches) return true;
      if (win.matchMedia('(display-mode: fullscreen)').matches) return true;
    }
  } catch {
    // Ignore in restricted environments
  }
  return false;
}

@Injectable({
  providedIn: 'root',
})
export class PwaService implements OnDestroy {
  readonly isStandalone = signal<boolean>(false);
  readonly platform = signal<PwaPlatform>('desktop');
  readonly canPromptInstall = signal<boolean>(false);
  readonly installDismissed = signal<boolean>(false);
  readonly showInstallGuide = signal<boolean>(false);
  readonly updateAvailable = signal<boolean>(false);
  readonly isUpdating = signal<boolean>(false);
  readonly isOnline = signal<boolean>(true);
  readonly isKeyboardOpen = signal<boolean>(false);

  /** True when we should display the subtle mobile install banner inside the authenticated shell. */
  readonly shouldShowInstallBanner = computed(() => {
    if (this.isStandalone() || this.installDismissed()) return false;
    return this.canPromptInstall() || this.platform() === 'ios' || this.platform() === 'android';
  });

  /** True whenever the user is not yet running inside the installed standalone PWA. */
  readonly canShowInstallOption = computed(() => !this.isStandalone());

  private initialized = false;
  private deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
  private swRegistration: ServiceWorkerRegistration | null = null;
  private updateIntervalId: ReturnType<typeof setInterval> | null = null;
  private baselineViewportHeight = 0;
  private reloadingForUpdate = false;
  private standaloneMediaQuery: MediaQueryList | null = null;

  private readonly onBeforeInstallPrompt = (event: Event) => {
    event.preventDefault();
    this.deferredInstallPrompt = event as BeforeInstallPromptEvent;
    this.canPromptInstall.set(true);
  };

  private readonly onAppInstalled = () => {
    this.deferredInstallPrompt = null;
    this.canPromptInstall.set(false);
    this.isStandalone.set(true);
    this.showInstallGuide.set(false);
    this.syncBodyClasses();
  };

  private readonly onOnline = () => {
    this.isOnline.set(true);
    void this.checkForUpdates();
  };

  private readonly onOffline = () => {
    this.isOnline.set(false);
  };

  private readonly onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      void this.checkForUpdates();
    }
  };

  private readonly onDisplayModeChange = () => {
    if (typeof window !== 'undefined') {
      this.isStandalone.set(isStandaloneDisplayMode(window));
      this.syncBodyClasses();
    }
  };

  private readonly onControllerChange = () => {
    if (this.reloadingForUpdate) return;
    this.reloadingForUpdate = true;
    this.isUpdating.set(true);
    if (typeof window !== 'undefined' && window.location) {
      window.location.reload();
    }
  };

  private readonly onViewportResize = () => {
    this.evaluateKeyboardState();
  };

  private readonly onFocusChange = () => {
    this.evaluateKeyboardState();
  };

  initialize(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    this.platform.set(
      detectPwaPlatform(window.navigator?.userAgent || '', window.navigator?.maxTouchPoints || 0),
    );
    this.isStandalone.set(isStandaloneDisplayMode(window));
    this.isOnline.set(typeof navigator === 'undefined' ? true : navigator.onLine);
    this.installDismissed.set(this.readInstallDismissed());
    this.baselineViewportHeight = window.innerHeight || 0;
    this.syncBodyClasses();

    window.addEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
    window.addEventListener('appinstalled', this.onAppInstalled);
    window.addEventListener('online', this.onOnline);
    window.addEventListener('offline', this.onOffline);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    if (typeof window.matchMedia === 'function') {
      this.standaloneMediaQuery = window.matchMedia('(display-mode: standalone)');
      if (typeof this.standaloneMediaQuery.addEventListener === 'function') {
        this.standaloneMediaQuery.addEventListener('change', this.onDisplayModeChange);
      }
    }

    // Track virtual keyboard open state so mobile bottom navigation and floating pills never collide with inputs
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', this.onViewportResize);
    }
    document.addEventListener('focusin', this.onFocusChange);
    document.addEventListener('focusout', this.onFocusChange);

    void this.registerServiceWorker();
  }

  async registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return null;
    }
    // Skip SW registration in non-secure or headless unit test hosts (e.g. about:blank)
    if (
      typeof window !== 'undefined' &&
      window.location &&
      window.location.protocol !== 'https:' &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1'
    ) {
      return null;
    }

    try {
      navigator.serviceWorker.addEventListener('controllerchange', this.onControllerChange);
      const registration = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
      this.swRegistration = registration;

      if (registration.waiting && navigator.serviceWorker.controller) {
        this.updateAvailable.set(true);
      }

      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            this.updateAvailable.set(true);
          }
        });
      });

      this.updateIntervalId = setInterval(() => {
        void this.checkForUpdates();
      }, UPDATE_CHECK_INTERVAL_MS);

      // Immediate background freshness check on launch
      void registration.update().catch(() => {});

      return registration;
    } catch {
      return null;
    }
  }

  async checkForUpdates(): Promise<void> {
    if (!this.swRegistration || !this.isOnline()) return;
    try {
      await this.swRegistration.update();
      if (this.swRegistration.waiting && navigator.serviceWorker?.controller) {
        this.updateAvailable.set(true);
      }
    } catch {
      // Network hiccup while checking for updates — ignore silently
    }
  }

  /**
   * Triggers native browser install prompt when available (Android/Chromium),
   * or opens clear platform-specific instructions (iOS Safari Share -> Add to Home Screen).
   */
  async promptInstall(): Promise<'accepted' | 'dismissed' | 'guide'> {
    if (this.deferredInstallPrompt) {
      const promptEvent = this.deferredInstallPrompt;
      this.deferredInstallPrompt = null;
      this.canPromptInstall.set(false);
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice.outcome === 'accepted') {
          this.isStandalone.set(true);
          this.syncBodyClasses();
        }
        return choice.outcome;
      } catch {
        this.showInstallGuide.set(true);
        return 'guide';
      }
    }

    this.showInstallGuide.set(true);
    return 'guide';
  }

  openInstallGuide(): void {
    this.showInstallGuide.set(true);
  }

  closeInstallGuide(): void {
    this.showInstallGuide.set(false);
  }

  dismissInstallBanner(): void {
    this.installDismissed.set(true);
    try {
      localStorage.setItem(PWA_INSTALL_DISMISSED_KEY, String(Date.now()));
    } catch {
      // Storage unavailable
    }
  }

  /**
   * Activates a waiting Service Worker and refreshes into the latest release.
   */
  applyUpdate(): void {
    this.isUpdating.set(true);
    const waiting = this.swRegistration?.waiting;
    if (waiting) {
      waiting.postMessage({ type: 'SKIP_WAITING' });
      // Fallback reload if controllerchange does not fire within 2.5s
      setTimeout(() => {
        if (!this.reloadingForUpdate && typeof window !== 'undefined' && window.location) {
          this.reloadingForUpdate = true;
          window.location.reload();
        }
      }, 2500);
      return;
    }

    if (typeof window !== 'undefined' && window.location) {
      this.reloadingForUpdate = true;
      window.location.reload();
    }
  }

  /**
   * Defense-in-depth hook called on sign-out: clears any Service Worker caches.
   * (No sensitive account/payment/auth responses are ever stored in SW caches.)
   */
  clearCachesOnLogout(): void {
    try {
      if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_CACHES' });
      }
    } catch {
      // Ignore if SW not active
    }
  }

  /** Exposed for tests and diagnostics. */
  setUpdateAvailableForTesting(value: boolean): void {
    this.updateAvailable.set(value);
  }

  private readInstallDismissed(): boolean {
    try {
      const raw = localStorage.getItem(PWA_INSTALL_DISMISSED_KEY);
      if (!raw) return false;
      const ts = Number(raw);
      if (!Number.isFinite(ts)) return false;
      return Date.now() - ts < PWA_INSTALL_SNOOZE_MS;
    } catch {
      return false;
    }
  }

  private evaluateKeyboardState(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const active = document.activeElement as HTMLElement | null;
    const isEditableFocused = Boolean(
      active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable) &&
        !['checkbox', 'radio', 'button', 'submit', 'file'].includes(
          (active as HTMLInputElement).type || '',
        ),
    );

    const vvHeight = window.visualViewport?.height ?? window.innerHeight;
    if (!isEditableFocused && vvHeight > this.baselineViewportHeight) {
      this.baselineViewportHeight = vvHeight;
    }
    const baseHeight = Math.max(this.baselineViewportHeight, window.innerHeight || 0);
    const heightDrop = baseHeight - vvHeight;
    const keyboardVisible = isEditableFocused && heightDrop >= KEYBOARD_HEIGHT_DELTA_PX;

    if (this.isKeyboardOpen() !== keyboardVisible) {
      this.isKeyboardOpen.set(keyboardVisible);
      this.syncBodyClasses();
    }
  }

  private syncBodyClasses(): void {
    if (typeof document === 'undefined' || !document.body) return;
    document.body.classList.toggle('vamo-pwa-standalone', this.isStandalone());
    document.body.classList.toggle('vamo-keyboard-open', this.isKeyboardOpen());
  }

  ngOnDestroy(): void {
    if (this.updateIntervalId) {
      clearInterval(this.updateIntervalId);
      this.updateIntervalId = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', this.onAppInstalled);
      window.removeEventListener('online', this.onOnline);
      window.removeEventListener('offline', this.onOffline);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', this.onViewportResize);
      }
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
      document.removeEventListener('focusin', this.onFocusChange);
      document.removeEventListener('focusout', this.onFocusChange);
    }
    if (this.standaloneMediaQuery && typeof this.standaloneMediaQuery.removeEventListener === 'function') {
      this.standaloneMediaQuery.removeEventListener('change', this.onDisplayModeChange);
    }
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.removeEventListener('controllerchange', this.onControllerChange);
    }
  }
}
