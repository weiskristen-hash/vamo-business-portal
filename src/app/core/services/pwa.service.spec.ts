import { TestBed } from '@angular/core/testing';
import {
  PWA_INSTALL_DISMISSED_KEY,
  PwaService,
  detectPwaPlatform,
  isSafeStaticCacheUrl,
  isStandaloneDisplayMode,
} from './pwa.service';
import { handlePortalRequest, PortalWorkerEnv } from '../../../server/worker';

describe('VAMO Business PWA — PwaService, Security Cache Policy & Worker Headers', () => {
  const ORIGIN = 'https://staging-business.vamo-app.com';

  beforeEach(() => {
    localStorage.clear();
    document.body.classList.remove('vamo-pwa-standalone', 'vamo-keyboard-open');
  });

  afterEach(() => {
    localStorage.clear();
    document.body.classList.remove('vamo-pwa-standalone', 'vamo-keyboard-open');
  });

  describe('Strict Zero-Sensitive-Data Cache Allowlist (isSafeStaticCacheUrl)', () => {
    it('allows only public static brand icons, assets, manifest, and hashed build chunks', () => {
      const allowed = [
        `${ORIGIN}/manifest.webmanifest`,
        `${ORIGIN}/android-chrome-192x192.png`,
        `${ORIGIN}/android-chrome-512x512.png`,
        `${ORIGIN}/android-chrome-maskable-192x192.png`,
        `${ORIGIN}/android-chrome-maskable-512x512.png`,
        `${ORIGIN}/apple-touch-icon.png`,
        `${ORIGIN}/favicon-32x32.png`,
        `${ORIGIN}/favicon.ico`,
        `${ORIGIN}/assets/vamo-logo.png`,
        `${ORIGIN}/assets/brand/logo-160.webp`,
        `${ORIGIN}/main-A1B2C3D4.js`,
        `${ORIGIN}/chunk-9F8E7D6C.js`,
        `${ORIGIN}/styles-1234ABCD.css`,
      ];

      for (const url of allowed) {
        expect(isSafeStaticCacheUrl(url, ORIGIN), `Expected static asset to be allowed: ${url}`).toBe(true);
      }
    });

    it('NEVER caches authentication, account, API, payment, Directus, Stripe, or SW URLs', () => {
      const denied = [
        `${ORIGIN}/sw.js`,
        `${ORIGIN}/api/quick-post/analyze`,
        `${ORIGIN}/api/referral/registration`,
        `${ORIGIN}/auth/callback?code=123`,
        `${ORIGIN}/login`,
        `${ORIGIN}/register`,
        `${ORIGIN}/onboarding`,
        `${ORIGIN}/forgot-password`,
        `${ORIGIN}/app/overview`,
        `${ORIGIN}/app/billing`,
        `${ORIGIN}/app/settings`,
        `${ORIGIN}/app/listings/create`,
        `${ORIGIN}/billing`,
        `${ORIGIN}/stripe/webhook`,
        `${ORIGIN}/checkout`,
        `${ORIGIN}/users/me`,
        `${ORIGIN}/items/providers`,
        `${ORIGIN}/flows/trigger/abc`,
        // Cross-origin Directus & Stripe & Google/Apple Auth
        'https://quepasa-api.c1oud7.de/users/me',
        'https://api.vamo-app.com/items/events',
        'https://api.stripe.com/v1/checkout/sessions',
        'https://checkout.stripe.com/c/pay/cs_test_123',
        'https://accounts.google.com/o/oauth2/v2/auth',
        // Sensitive query parameters on otherwise static paths
        `${ORIGIN}/assets/vamo-logo.png?access_token=secret123`,
        `${ORIGIN}/main-A1B2C3D4.js?session=abc`,
      ];

      for (const url of denied) {
        expect(isSafeStaticCacheUrl(url, ORIGIN), `Expected sensitive URL to be denied: ${url}`).toBe(false);
      }
    });
  });

  describe('Platform & Standalone Detection', () => {
    it('detects iOS, iPadOS, Android, and Desktop user agents accurately', () => {
      expect(detectPwaPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15')).toBe('ios');
      expect(detectPwaPlatform('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)')).toBe('ios');
      expect(detectPwaPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('ios');
      expect(detectPwaPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/125.0')).toBe('android');
      expect(detectPwaPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0')).toBe('desktop');
    });

    it('detects standalone display mode via matchMedia or iOS navigator.standalone', () => {
      const iosStandaloneWin = { navigator: { standalone: true } } as unknown as Window;
      expect(isStandaloneDisplayMode(iosStandaloneWin)).toBe(true);

      const androidStandaloneWin = {
        navigator: {},
        matchMedia: (q: string) => ({ matches: q === '(display-mode: standalone)' }),
      } as unknown as Window;
      expect(isStandaloneDisplayMode(androidStandaloneWin)).toBe(true);

      const browserWin = {
        navigator: {},
        matchMedia: () => ({ matches: false }),
      } as unknown as Window;
      expect(isStandaloneDisplayMode(browserWin)).toBe(false);
    });
  });

  describe('PwaService State, Install Prompt & Update Lifecycle', () => {
    let service: PwaService;

    beforeEach(() => {
      TestBed.configureTestingModule({ providers: [PwaService] });
      service = TestBed.inject(PwaService);
    });

    it('shows install banner on mobile when not standalone and hides it after dismissal', () => {
      service.platform.set('ios');
      service.isStandalone.set(false);
      service.installDismissed.set(false);

      expect(service.shouldShowInstallBanner()).toBe(true);

      service.dismissInstallBanner();
      expect(service.shouldShowInstallBanner()).toBe(false);
      expect(localStorage.getItem(PWA_INSTALL_DISMISSED_KEY)).toBeTruthy();
    });

    it('hides install banner and install option completely when running in standalone mode', () => {
      service.platform.set('android');
      service.canPromptInstall.set(true);
      service.isStandalone.set(true);

      expect(service.shouldShowInstallBanner()).toBe(false);
      expect(service.canShowInstallOption()).toBe(false);
    });

    it('opens install guide modal when native beforeinstallprompt is unavailable (e.g. iOS Safari)', async () => {
      service.platform.set('ios');
      const result = await service.promptInstall();
      expect(result).toBe('guide');
      expect(service.showInstallGuide()).toBe(true);

      service.closeInstallGuide();
      expect(service.showInstallGuide()).toBe(false);
    });

    it('triggers native beforeinstallprompt and switches to standalone when accepted', async () => {
      service.initialize();
      const promptSpy = vi.fn().mockResolvedValue(undefined);
      const fakeEvent = new Event('beforeinstallprompt') as any;
      fakeEvent.prompt = promptSpy;
      fakeEvent.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });

      window.dispatchEvent(fakeEvent);
      expect(service.canPromptInstall()).toBe(true);

      const outcome = await service.promptInstall();
      expect(promptSpy).toHaveBeenCalledTimes(1);
      expect(outcome).toBe('accepted');
      expect(service.isStandalone()).toBe(true);
      expect(service.shouldShowInstallBanner()).toBe(false);
    });

    it('posts SKIP_WAITING to waiting Service Worker on applyUpdate()', () => {
      const postMessage = vi.fn();
      (service as any).swRegistration = { waiting: { postMessage } };

      service.applyUpdate();

      expect(service.isUpdating()).toBe(true);
      expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    });
  });

  describe('Cloudflare Worker PWA Cache-Control & MIME Headers', () => {
    function makeWorkerEnv(assets: Record<string, { body: string; contentType: string }>): PortalWorkerEnv {
      return {
        ENVIRONMENT: 'staging',
        ASSETS: {
          async fetch(req: Request): Promise<Response> {
            const path = new URL(req.url).pathname;
            const entry = assets[path] ?? assets['/index.html'];
            if (!entry) return new Response('Not Found', { status: 404 });
            return new Response(entry.body, {
              status: 200,
              headers: { 'Content-Type': entry.contentType },
            });
          },
        },
      };
    }

    it('serves /sw.js with no-cache headers and Service-Worker-Allowed: /', async () => {
      const env = makeWorkerEnv({
        '/sw.js': { body: '// sw', contentType: 'text/javascript' },
      });

      const res = await handlePortalRequest(new Request(`${ORIGIN}/sw.js`), env);
      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('application/javascript; charset=utf-8');
      expect(res.headers.get('Cache-Control')).toBe('no-cache, no-store, must-revalidate');
      expect(res.headers.get('Service-Worker-Allowed')).toBe('/');
      expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    });

    it('serves /manifest.webmanifest with application/manifest+json and no-cache', async () => {
      const env = makeWorkerEnv({
        '/manifest.webmanifest': { body: '{"name":"VAMO Business"}', contentType: 'application/octet-stream' },
      });

      const res = await handlePortalRequest(new Request(`${ORIGIN}/manifest.webmanifest`), env);
      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('application/manifest+json; charset=utf-8');
      expect(res.headers.get('Cache-Control')).toBe('no-cache, must-revalidate');
    });

    it('serves SPA HTML with no-store Cache-Control so PWA updates are never stuck on stale index.html', async () => {
      const env = makeWorkerEnv({
        '/index.html': {
          body: '<!doctype html><html lang="en"><head><title>VAMO</title></head><body><app-root></app-root></body></html>',
          contentType: 'text/html; charset=UTF-8',
        },
      });

      const res = await handlePortalRequest(new Request(`${ORIGIN}/app/overview`), env);
      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toBe('no-cache, no-store, must-revalidate');
    });
  });
});
