/* VAMO Business Portal — Security-First Service Worker
 *
 * Caching Policy (Strict Allowlist):
 *   - Caches ONLY public, non-sensitive static shell assets (hashed JS/CSS/font bundles,
 *     official brand icons, and /assets/* static files) on the same origin.
 *   - NEVER intercepts or caches cross-origin requests (Directus API, Stripe, Google/Apple Auth, Maps).
 *   - NEVER caches /api/*, /auth/*, /login, /register, /onboarding, /app/* HTML, payment routes,
 *     or any request carrying Authorization / Cookie / private / no-store semantics.
 *   - Always fetches navigation HTML fresh from the network (with a lightweight branded offline fallback).
 */

const SW_VERSION = '2026-12-30-v1';
const CACHE_PREFIX = 'vamo-business-static-';
const STATIC_CACHE_NAME = `${CACHE_PREFIX}${SW_VERSION}`;

const PRECACHE_URLS = [
  '/manifest.webmanifest',
  '/android-chrome-192x192.png',
  '/android-chrome-512x512.png',
  '/android-chrome-maskable-192x192.png',
  '/android-chrome-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/favicon-32x32.png',
  '/assets/vamo-logo.png',
];

const DENY_PREFIXES = [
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

function isSafeStaticRequest(request) {
  if (!request || request.method !== 'GET') return false;
  if (request.headers && (request.headers.has('authorization') || request.headers.has('x-vamo-signature'))) {
    return false;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return false;
  }

  // Strictly same-origin only: never intercept Directus, Stripe, OAuth, or external APIs
  if (url.origin !== self.location.origin) return false;

  const pathname = url.pathname;
  if (pathname === '/sw.js') return false;

  for (const prefix of DENY_PREFIXES) {
    if (pathname === prefix.replace(/\/$/, '') || pathname.startsWith(prefix)) {
      return false;
    }
  }

  // Never cache requests with sensitive query strings
  if (url.search && /(?:token|code|secret|session|auth|key|password|stripe|checkout)/i.test(url.search)) {
    return false;
  }

  return (
    STATIC_ICON_RE.test(pathname) ||
    PUBLIC_ASSET_RE.test(pathname) ||
    HASHED_BUNDLE_RE.test(pathname)
  );
}

function isCacheableResponse(response) {
  if (!response || !response.ok || response.status !== 200) return false;
  if (response.type !== 'basic') return false;
  if (response.headers.has('set-cookie')) return false;
  const cacheControl = (response.headers.get('cache-control') || '').toLowerCase();
  if (cacheControl.includes('no-store') || cacheControl.includes('private')) return false;
  return true;
}

function buildOfflineResponse() {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#8070C0">
  <title>VAMO Business — Offline</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100dvh;
      display: grid;
      place-items: center;
      padding: max(24px, env(safe-area-inset-top)) 20px max(24px, env(safe-area-inset-bottom));
      background: #f8fafc;
      color: #0f172a;
      font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .card {
      width: 100%;
      max-width: 380px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 20px;
      padding: 28px 24px;
      text-align: center;
      box-shadow: 0 14px 32px rgba(15, 23, 42, 0.08);
    }
    .logo { width: 64px; height: 64px; margin: 0 auto 14px; display: block; }
    h1 { font-size: 1.25rem; font-weight: 800; margin-bottom: 8px; }
    p { font-size: 0.92rem; color: #475569; line-height: 1.5; margin-bottom: 20px; }
    button {
      width: 100%;
      min-height: 46px;
      border: none;
      border-radius: 999px;
      background: linear-gradient(135deg, #F93CAD 0%, #8070C0 55%, #0AB2DC 100%);
      color: #ffffff;
      font-size: 0.95rem;
      font-weight: 700;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <main class="card">
    <img class="logo" src="/android-chrome-192x192.png" alt="VAMO Business" />
    <h1>You’re offline</h1>
    <p>Reconnect to the internet to manage your VAMO Business posts, profile, and account safely.</p>
    <button type="button" onclick="window.location.reload()">Try again</button>
  </main>
</body>
</html>`;

  return new Response(html, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => {
        // Non-fatal: app continues working online even if precache fails partially
      }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== STATIC_CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  const data = event && event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CLEAR_CACHES') {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key)))),
    );
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (!request || request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Never intercept cross-origin requests (Directus, Stripe, OAuth, Maps, external APIs)
  if (url.origin !== self.location.origin) return;

  // Navigation requests: always network-first, NEVER cache authenticated or account HTML
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => buildOfflineResponse()),
    );
    return;
  }

  // Only handle allowlisted public static assets; everything else goes straight to the network
  if (!isSafeStaticRequest(request)) return;

  // Manifest uses network-first so icon/shortcut updates arrive promptly
  if (url.pathname === '/manifest.webmanifest') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheableResponse(response)) {
            const copy = response.clone();
            caches.open(STATIC_CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request)),
    );
    return;
  }

  // Hashed immutable bundles & static branding icons: cache-first with safe network backfill
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (isCacheableResponse(response)) {
          const copy = response.clone();
          caches.open(STATIC_CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      });
    }),
  );
});
