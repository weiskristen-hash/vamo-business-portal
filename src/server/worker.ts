import { FlyerAnalysisEnv, handleFlyerAnalysis } from './flyer-analysis';
import { BusinessSetupEnv, handleBusinessSetupExtraction } from './business-setup-analysis';
export interface WorkerAssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface PortalWorkerEnv extends FlyerAnalysisEnv, BusinessSetupEnv {
  ASSETS?: WorkerAssetsBinding;
  ENVIRONMENT?: string;
  DIRECTUS_URL?: string;
  VAMO_CRM_URL?: string;
  VAMO_COMMAND_CENTER_URL?: string;
  VAMO_CRM_SYNC_SECRET?: string;
}

const REF_TOKEN_RE = /^[A-Za-z0-9_-]{3,80}$/;

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function signInternalHeaders(secret: string, path: string, rawBody: string): Promise<Record<string, string>> {
  const enc = new TextEncoder();
  const bodySha = await sha256Hex(enc.encode(rawBody));
  const ts = String(Math.floor(Date.now() / 1000));
  const nonce = crypto.randomUUID();
  const signingStr = `POST\n${path}\n${ts}\n${nonce}\n${bodySha}`;
  const sig = await hmacSha256Hex(secret, signingStr);
  return {
    'Content-Type': 'application/json',
    'X-VAMO-Timestamp': ts,
    'X-VAMO-Nonce': nonce,
    'X-VAMO-Signature': sig,
  };
}

interface VerifiedDirectusProvider {
  userId: string;
  userEmail: string;
  providerId: string;
  businessName: string;
  businessEmail: string;
  businessPhone: string;
  businessWhatsapp: string;
  businessCity: string;
  businessType: string;
}

async function verifyDirectusRegistrationContext(
  bearerToken: string,
  expectedProviderId: string,
  directusBase: string,
  fetchFn: typeof fetch,
): Promise<{ ok: true; data: VerifiedDirectusProvider } | { ok: false; status: number; error: string }> {
  const fields = [
    'id',
    'email',
    'provider_link.id',
    'provider_link.name',
    'provider_link.email',
    'provider_link.phone',
    'provider_link.wa_number',
    'provider_link.city',
    'provider_link.business_type',
    'provider_link.status',
  ].join(',');

  let resp: Response;
  try {
    resp = await fetchFn(`${directusBase}/users/me?fields=${encodeURIComponent(fields)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        Accept: 'application/json',
      },
    });
  } catch {
    return { ok: false, status: 503, error: 'Unable to verify registration with Directus.' };
  }

  if (!resp.ok) {
    return { ok: false, status: 401, error: 'Invalid or expired authentication token.' };
  }

  let parsed: any;
  try {
    parsed = await resp.json();
  } catch {
    return { ok: false, status: 502, error: 'Malformed Directus verification response.' };
  }

  const user = parsed?.data;
  const provider = user?.provider_link;
  const providerId = provider && typeof provider === 'object' ? String(provider.id || '').trim() : '';
  if (!user?.id || !providerId) {
    return { ok: false, status: 403, error: 'Authenticated user has no completed business registration.' };
  }

  if (expectedProviderId && expectedProviderId !== providerId) {
    return { ok: false, status: 403, error: 'Authenticated user does not own the specified business.' };
  }

  return {
    ok: true,
    data: {
      userId: String(user.id),
      userEmail: String(user.email || '').trim(),
      providerId,
      businessName: String(provider.name || '').trim().slice(0, 255),
      businessEmail: String(provider.email || user.email || '').trim().slice(0, 255),
      businessPhone: String(provider.phone || '').trim().slice(0, 64),
      businessWhatsapp: String(provider.wa_number || '').trim().slice(0, 64),
      businessCity: String(provider.city || '').trim().slice(0, 120),
      businessType: String(provider.business_type || '').trim().slice(0, 80),
    },
  };
}

export async function handleReferralRegistrationProxy(
  request: Request,
  env: PortalWorkerEnv,
  fetchFn: typeof fetch = fetch,
): Promise<Response> {
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // 1. Require authenticated Directus Bearer token (no unauthenticated browser submissions)
  const authHdr = request.headers.get('Authorization') || '';
  const bearerMatch = authHdr.match(/^Bearer\s+(.+)$/i);
  const bearerToken = bearerMatch ? bearerMatch[1].trim() : '';
  if (!bearerToken) {
    return new Response(JSON.stringify({ error: 'Authentication required to record business registration referral.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const vamoRef = typeof body['vamo_ref'] === 'string' ? body['vamo_ref'].trim() : '';
  const vamoQr = typeof body['vamo_qr'] === 'string' ? body['vamo_qr'].trim() : '';
  if (!vamoRef && !vamoQr) {
    return new Response(JSON.stringify({ status: 'ignored', synced: true, reason: 'no_referral_identifier' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if ((vamoRef && !REF_TOKEN_RE.test(vamoRef)) || (vamoQr && !REF_TOKEN_RE.test(vamoQr))) {
    return new Response(JSON.stringify({ status: 'rejected', synced: false, reason: 'invalid_referral_format' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // 2. Independently verify completed registration & user->provider ownership against authoritative Directus
  const directusBase = (env.DIRECTUS_URL || 'https://api.vamo-app.com').trim().replace(/\/+$/, '');
  const expectedProviderId = typeof body['directus_provider_id'] === 'string' ? body['directus_provider_id'].trim() : '';
  const verified = await verifyDirectusRegistrationContext(bearerToken, expectedProviderId, directusBase, fetchFn);
  if (!verified.ok) {
    return new Response(JSON.stringify({ error: verified.error, synced: false, durable_queued: false }), {
      status: verified.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // 3. Build authoritative payload strictly from Directus-verified provider data (never trust client business/ambassador fields)
  const v = verified.data;
  const eventId = `portal_reg_${v.providerId}_${vamoRef || vamoQr}`.slice(0, 120);
  const authoritativePayload = {
    event_id: eventId,
    directus_provider_id: v.providerId,
    business_name: v.businessName,
    vamo_ref: vamoRef || null,
    vamo_qr: vamoQr || null,
    business_email: v.businessEmail,
    business_phone: v.businessPhone,
    business_whatsapp: v.businessWhatsapp,
    business_city: v.businessCity,
    business_type: v.businessType,
    utm_source: String(body['utm_source'] || '').slice(0, 120),
    utm_medium: String(body['utm_medium'] || '').slice(0, 120),
    utm_campaign: String(body['utm_campaign'] || '').slice(0, 120),
  };

  const secret = (env.VAMO_CRM_SYNC_SECRET || '').trim();
  if (!secret) {
    return new Response(JSON.stringify({ status: 'unconfigured', synced: false, durable_queued: false }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const rawBody = JSON.stringify(authoritativePayload);
  const crmBase = (env.VAMO_CRM_URL || 'https://crm.vamo-app.com').trim().replace(/\/+$/, '');
  const crmPath = '/api/internal/portal/business-registration';

  // 4. Primary delivery to VAMO CRM
  try {
    const hdrs = await signInternalHeaders(secret, crmPath, rawBody);
    const upstream = await fetchFn(`${crmBase}${crmPath}`, {
      method: 'POST',
      headers: hdrs,
      body: rawBody,
    });
    if (upstream.ok) {
      const upstreamData = await upstream.json().catch(() => ({}));
      return new Response(
        JSON.stringify({ ...(upstreamData as Record<string, unknown>), synced: true, durable_queued: false, event_id: eventId }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
  } catch {
    // Fall through to durable server-side outbox on Command Center
  }

  // 5. Durable server-side fallback outbox on Command Center (survives browser close, storage clear, CRM downtime, Worker restarts)
  const ccBase = (env.VAMO_COMMAND_CENTER_URL || 'https://command.vamo-app.com').trim().replace(/\/+$/, '');
  const outboxPath = '/api/internal/portal/referral-outbox';
  try {
    const outboxHdrs = await signInternalHeaders(secret, outboxPath, rawBody);
    const outboxResp = await fetchFn(`${ccBase}${outboxPath}`, {
      method: 'POST',
      headers: outboxHdrs,
      body: rawBody,
    });
    if (outboxResp.ok) {
      return new Response(
        JSON.stringify({ status: 'durably_queued', synced: false, durable_queued: true, event_id: eventId }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
  } catch {
    // Both CRM and Command Center unreachable — return 503 so caller never marks unsynchronized referral as completed
  }

  return new Response(
    JSON.stringify({ status: 'delivery_failed', synced: false, durable_queued: false, event_id: eventId }),
    { status: 503, headers: { 'Content-Type': 'application/json' } },
  );
}

type WorkerLang = 'en' | 'es' | 'fr';

const CANONICAL_PORTAL_ORIGIN = 'https://business.vamo-app.com';

interface WorkerLandingCopy {
  title: string;
  description: string;
  headline: string;
  lead: string;
  cta: string;
  categoriesTitle: string;
  categories: string[];
  categoriesMore: string;
  whyTitle: string;
  whyItems: string[];
  howTitle: string;
  howSteps: string[];
  pricingTitle: string;
  plans: Array<{ name: string; price: string; listings: string; desc: string }>;
  promoNote: string;
  faqTitle: string;
  faqs: Array<{ q: string; a: string }>;
  finalTitle: string;
  finalCta: string;
}

const WORKER_LANDING_COPY: Record<WorkerLang, WorkerLandingCopy> = {
  en: {
    title: 'VAMO for Business | Get Discovered by Locals & Travelers in the Dominican Republic',
    description:
      'Connect your business with locals and travelers looking for things to do in the Dominican Republic. Promote events, experiences, and offers with 0% commission — start your first month free.',
    headline: 'Get discovered. Get more customers.',
    lead: 'Connect your business with locals and travelers looking for things to do in the Dominican Republic.',
    cta: 'Start Your First Month Free',
    categoriesTitle: 'Your Business Belongs on VAMO',
    categories: [
      'Live Music & Nightlife',
      'Food & Drink',
      'Excursions & Rentals',
      'Yoga & Wellness',
      'Arts & Culture',
      'Sports & Outdoor',
      'Personalized Services',
      'Celebrations & Festivities',
    ],
    categoriesMore: 'And so much more.',
    whyTitle: 'Why VAMO?',
    whyItems: [
      'Reach locals and travelers across the Dominican Republic on mobile app and web.',
      'Promote events, activities, experiences, and special VAMO Secrets offers.',
      'Receive direct customer inquiries via WhatsApp, phone, website, and map directions.',
      'Zero commission on customer sales — keep 100% of your revenue.',
      'Track customer engagement views and clicks in real time.',
    ],
    howTitle: 'How It Works',
    howSteps: [
      'Create your business profile.',
      'Publish your events, offers or experiences.',
      'Get discovered and connect directly with customers.',
    ],
    pricingTitle: 'Monthly Subscription Plans',
    plans: [
      {
        name: 'Starter',
        price: '$29/month',
        listings: '1 active listing',
        desc: 'Ideal for businesses promoting a single experience or recurring activity.',
      },
      {
        name: 'Basic',
        price: '$59/month',
        listings: '4 active listings',
        desc: 'Ideal for businesses with multiple events or experiences.',
      },
      {
        name: 'Advanced',
        price: '$99/month',
        listings: '8 active listings',
        desc: 'Ideal for high-frequency event organizers and businesses with a larger variety of experiences.',
      },
    ],
    promoNote: 'First month free with promotional code Vamo_go for eligible new businesses.',
    faqTitle: 'Frequently Asked Questions',
    faqs: [
      {
        q: 'What is VAMO?',
        a: 'VAMO is a destination discovery platform on mobile app and web that connects locals, expats, and travelers in the Dominican Republic with local businesses, events, restaurants, excursions, and VAMO Secrets.',
      },
      {
        q: 'Who can advertise on VAMO?',
        a: 'Verified local businesses, restaurants, bars, beach clubs, nightclubs, tour and excursion operators, wellness and sports studios, cultural venues, and event organizers in supported Dominican Republic destinations.',
      },
      {
        q: 'How do customers contact my business?',
        a: 'Customers contact you directly via WhatsApp, phone, email, website, social media links, and map directions configured on your profile and listings.',
      },
      {
        q: 'Does VAMO charge commissions?',
        a: 'No. VAMO charges 0% commission on your bookings, ticket sales, or customer inquiries.',
      },
      {
        q: 'How do subscriptions work?',
        a: 'Subscriptions are billed month-to-month via Stripe ($29/mo Starter, $59/mo Basic, $99/mo Advanced). Eligible new businesses receive their first month free ($0 due today) with code Vamo_go and can cancel anytime.',
      },
      {
        q: 'Can I promote individual events?',
        a: 'Yes. Subscribers can add one-time Single Post capacity, boost active posts in Main Banner or What’s Hot placements, or purchase Featured Event Packages for major events and festivals.',
      },
      {
        q: 'How do I get started?',
        a: 'Create your business account with email, Google, or Apple, complete your business profile, and select your monthly plan in Subscription & Billing.',
      },
    ],
    finalTitle: 'Ready to get your business discovered?',
    finalCta: 'Create Your Business Account',
  },
  es: {
    title: 'VAMO para Negocios | Haz que descubran tu negocio en República Dominicana',
    description:
      'Conecta tu negocio con residentes y viajeros que buscan qué hacer en la República Dominicana. Publica eventos, experiencias y ofertas con 0% de comisión — comienza tu primer mes gratis.',
    headline: 'Haz que te descubran. Consigue más clientes.',
    lead: 'Conecta tu negocio con residentes y viajeros que buscan qué hacer en la República Dominicana.',
    cta: 'Comienza tu primer mes gratis',
    categoriesTitle: 'Tu negocio tiene su lugar en VAMO',
    categories: [
      'Música en Vivo y Vida Nocturna',
      'Comida y Bebida',
      'Excursiones & Alquileres',
      'Yoga y Bienestar',
      'Arte y Cultura',
      'Deportes y Aire Libre',
      'Servicios personalizados',
      'Celebraciones y Festividades',
    ],
    categoriesMore: 'Y mucho más.',
    whyTitle: '¿Por qué VAMO?',
    whyItems: [
      'Llega a residentes y viajeros en República Dominicana en la app móvil y web.',
      'Promociona eventos, actividades, experiencias y ofertas especiales VAMO Secrets.',
      'Recibe consultas directas de clientes por WhatsApp, teléfono, sitio web y mapa.',
      'Cero comisión sobre tus ventas — conserva el 100% de tus ingresos.',
      'Mide la interacción y clics de tus clientes en tiempo real.',
    ],
    howTitle: 'Cómo Funciona',
    howSteps: [
      'Crea el perfil de tu negocio.',
      'Publica tus eventos, ofertas o experiencias.',
      'Haz que te descubran y conecta directamente con clientes.',
    ],
    pricingTitle: 'Planes de Suscripción Mensual',
    plans: [
      {
        name: 'Starter',
        price: '$29/mes',
        listings: '1 publicación activa',
        desc: 'Ideal para negocios que promocionan una sola experiencia o actividad recurrente.',
      },
      {
        name: 'Basic',
        price: '$59/mes',
        listings: '4 publicaciones activas',
        desc: 'Ideal para negocios con múltiples eventos o experiencias.',
      },
      {
        name: 'Advanced',
        price: '$99/mes',
        listings: '8 publicaciones activas',
        desc: 'Ideal para organizadores frecuentes y negocios con una mayor variedad de experiencias.',
      },
    ],
    promoNote: 'Primer mes gratis con el código promocional Vamo_go para nuevos negocios elegibles.',
    faqTitle: 'Preguntas Frecuentes',
    faqs: [
      {
        q: '¿Qué es VAMO?',
        a: 'VAMO es una plataforma de descubrimiento local en aplicación móvil y web que conecta a residentes, expatriados y viajeros en República Dominicana con negocios locales, eventos, restaurantes, excursiones y VAMO Secrets.',
      },
      {
        q: '¿Quién puede anunciarse en VAMO?',
        a: 'Negocios locales verificados, restaurantes, bares, clubes de playa, discotecas, operadores de excursiones, centros deportivos y de bienestar, espacios culturales y organizadores de eventos en destinos activos de República Dominicana.',
      },
      {
        q: '¿Cómo se comunican los clientes con mi negocio?',
        a: 'Los clientes te contactan directamente por WhatsApp, teléfono, correo electrónico, sitio web, redes sociales y mapa.',
      },
      {
        q: '¿VAMO cobra comisiones?',
        a: 'No. VAMO cobra 0% de comisión sobre tus ventas, entradas o reservas.',
      },
      {
        q: '¿Cómo funcionan las suscripciones?',
        a: 'Las suscripciones son mensuales a través de Stripe ($29/mes Starter, $59/mes Basic, $99/mes Advanced). Los nuevos negocios elegibles reciben su primer mes gratis ($0 hoy) con el código Vamo_go y pueden cancelar cuando quieran.',
      },
      {
        q: '¿Puedo promocionar eventos individuales?',
        a: 'Sí. Puedes añadir publicaciones únicas adicionales, impulsar publicaciones en Main Banner o What’s Hot, o contratar Paquetes de Evento Destacado para grandes eventos y festivales.',
      },
      {
        q: '¿Cómo empiezo?',
        a: 'Crea tu cuenta de negocio con correo, Google o Apple, completa el perfil de tu negocio y activa tu plan mensual en Suscripción y Facturación.',
      },
    ],
    finalTitle: '¿Listo para que descubran tu negocio?',
    finalCta: 'Crea tu cuenta de negocio',
  },
  fr: {
    title: 'VAMO Entreprises | Faites découvrir votre activité en République dominicaine',
    description:
      'Connectez votre établissement aux résidents et voyageurs qui cherchent quoi faire en République dominicaine. Publiez événements, activités et offres sans commission — premier mois gratuit.',
    headline: 'Faites-vous découvrir. Attirez plus de clients.',
    lead: 'Connectez votre entreprise aux résidents et voyageurs qui cherchent quoi faire en République dominicaine.',
    cta: 'Commencez votre premier mois gratuit',
    categoriesTitle: 'Votre entreprise a sa place sur VAMO',
    categories: [
      'Musique live & vie nocturne',
      'Restauration & boissons',
      'Excursions & locations',
      'Yoga & bien-être',
      'Art & culture',
      'Sport & plein air',
      'Services personnalisés',
      'Fêtes & festivités',
    ],
    categoriesMore: 'Et bien plus encore.',
    whyTitle: 'Pourquoi VAMO ?',
    whyItems: [
      'Touchez résidents et voyageurs en République dominicaine sur mobile et web.',
      'Promouvez vos événements, activités, expériences et offres exclusives VAMO Secrets.',
      'Recevez des demandes clients en direct via WhatsApp, téléphone, site web et itinéraire.',
      'Zéro commission sur vos ventes — conservez 100 % de vos revenus.',
      'Suivez les vues et clics clients en temps réel.',
    ],
    howTitle: 'Comment ça marche',
    howSteps: [
      'Créez le profil de votre entreprise.',
      'Publiez vos événements, offres ou expériences.',
      'Faites-vous découvrir et échangez directement avec vos clients.',
    ],
    pricingTitle: 'Forfaits Mensuels',
    plans: [
      {
        name: 'Starter',
        price: '29 $/mois',
        listings: '1 annonce active',
        desc: 'Idéal pour les établissements mettant en avant une expérience unique ou une activité récurrente.',
      },
      {
        name: 'Basic',
        price: '59 $/mois',
        listings: '4 annonces actives',
        desc: 'Idéal pour les établissements proposant plusieurs événements ou expériences.',
      },
      {
        name: 'Advanced',
        price: '99 $/mois',
        listings: '8 annonces actives',
        desc: 'Idéal pour les organisateurs réguliers et établissements offrant une large variété d’expériences.',
      },
    ],
    promoNote: 'Premier mois gratuit avec le code promotionnel Vamo_go pour les nouvelles entreprises éligibles.',
    faqTitle: 'Questions Fréquentes',
    faqs: [
      {
        q: 'Qu’est-ce que VAMO ?',
        a: 'VAMO est une plateforme de découverte locale sur application mobile et web qui relie résidents, expatriés et voyageurs en République dominicaine aux établissements locaux, événements, restaurants, excursions et VAMO Secrets.',
      },
      {
        q: 'Qui peut annoncer sur VAMO ?',
        a: 'Les établissements locaux vérifiés : restaurants, bars, beach clubs, discothèques, agences d’excursions, clubs de sport et bien-être, lieux culturels et organisateurs d’événements dans les destinations couvertes en République dominicaine.',
      },
      {
        q: 'Comment les clients contactent-ils mon entreprise ?',
        a: 'Les clients vous contactent directement via WhatsApp, téléphone, e-mail, site web, réseaux sociaux et itinéraire carte.',
      },
      {
        q: 'VAMO prend-il une commission ?',
        a: 'Non. VAMO applique 0 % de commission sur vos réservations, billets ou ventes clients.',
      },
      {
        q: 'Comment fonctionnent les abonnements ?',
        a: 'Les abonnements sont mensuels via Stripe (29 $/mois Starter, 59 $/mois Basic, 99 $/mois Advanced). Les nouvelles entreprises éligibles bénéficient du premier mois gratuit (0 $ aujourd’hui) avec le code Vamo_go et peuvent résilier à tout moment.',
      },
      {
        q: 'Puis-je promouvoir des événements ponctuels ?',
        a: 'Oui. Vous pouvez acheter une annonce unitaire supplémentaire, booster vos annonces en Bannière Principale ou Tendances, ou réserver un Forfait Événement Vedette.',
      },
      {
        q: 'Comment démarrer ?',
        a: 'Créez votre compte entreprise par e-mail, Google ou Apple, complétez votre profil et activez votre forfait dans Abonnement et facturation.',
      },
    ],
    finalTitle: 'Prêt à faire découvrir votre établissement ?',
    finalCta: 'Créer votre compte entreprise',
  },
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveWorkerLang(url: URL): WorkerLang {
  const param = (url.searchParams.get('lang') || '').trim().toLowerCase();
  if (param === 'es' || param === 'fr') return param;
  return 'en';
}

function isPreviewOrStagingHost(url: URL, env: PortalWorkerEnv): boolean {
  const host = url.hostname.toLowerCase();
  if (env.ENVIRONMENT === 'staging') return true;
  return host.endsWith('.workers.dev') || host.includes('staging') || host.includes('preview');
}

function buildPortalRobotsTxt(isPreviewHost: boolean): string {
  if (isPreviewHost) {
    return 'User-agent: *\nAllow: /\n';
  }
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /app/',
    'Disallow: /auth/',
    'Disallow: /login',
    'Disallow: /register',
    'Disallow: /onboarding',
    'Disallow: /forgot-password',
    'Disallow: /no-business',
    '',
    `Sitemap: ${CANONICAL_PORTAL_ORIGIN}/sitemap.xml`,
    '',
  ].join('\n');
}

function buildPortalSitemapXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url>
    <loc>${CANONICAL_PORTAL_ORIGIN}/</loc>
    <xhtml:link rel="alternate" hreflang="en" href="${CANONICAL_PORTAL_ORIGIN}/" />
    <xhtml:link rel="alternate" hreflang="es" href="${CANONICAL_PORTAL_ORIGIN}/?lang=es" />
    <xhtml:link rel="alternate" hreflang="fr" href="${CANONICAL_PORTAL_ORIGIN}/?lang=fr" />
    <xhtml:link rel="alternate" hreflang="x-default" href="${CANONICAL_PORTAL_ORIGIN}/" />
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`;
}

function buildLandingStructuredDataJson(lang: WorkerLang, canonicalUrl: string): string {
  const copy = WORKER_LANDING_COPY[lang];
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${CANONICAL_PORTAL_ORIGIN}/#organization`,
        name: 'VAMO',
        url: 'https://vamo-app.com/',
        logo: `${CANONICAL_PORTAL_ORIGIN}/assets/vamo-logo.png`,
      },
      {
        '@type': 'WebPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: copy.title,
        description: copy.description,
        inLanguage: lang,
        isPartOf: { '@id': `${CANONICAL_PORTAL_ORIGIN}/#organization` },
      },
      {
        '@type': 'OfferCatalog',
        name: 'VAMO Business Monthly Subscriptions',
        itemListElement: [
          {
            '@type': 'Offer',
            name: 'Starter',
            price: '29.00',
            priceCurrency: 'USD',
            description: copy.plans[0].desc,
          },
          {
            '@type': 'Offer',
            name: 'Basic',
            price: '59.00',
            priceCurrency: 'USD',
            description: copy.plans[1].desc,
          },
          {
            '@type': 'Offer',
            name: 'Advanced',
            price: '99.00',
            priceCurrency: 'USD',
            description: copy.plans[2].desc,
          },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: copy.faqs.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: {
            '@type': 'Answer',
            text: f.a,
          },
        })),
      },
    ],
  };
  return JSON.stringify(graph);
}

function buildCrawlableLandingShellHtml(lang: WorkerLang): string {
  const c = WORKER_LANDING_COPY[lang];
  const regHref = `/register?promo=Vamo_go&amp;offer=first_month_free&amp;lang=${lang}`;
  const loginHref = `/login?lang=${lang}`;
  const categoriesHtml = c.categories.map((cat) => `<li>${escapeHtml(cat)}</li>`).join('');
  const whyHtml = c.whyItems.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
  const howHtml = c.howSteps.map((step) => `<li>${escapeHtml(step)}</li>`).join('');
  const plansHtml = c.plans
    .map(
      (p) =>
        `<article><h3>${escapeHtml(p.name)} — ${escapeHtml(p.price)}</h3><p>${escapeHtml(p.listings)}. ${escapeHtml(p.desc)}</p></article>`,
    )
    .join('');
  const faqHtml = c.faqs
    .map(
      (f) =>
        `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`,
    )
    .join('');

  return `<main class="ssr-marketing-fallback" style="max-width:720px;margin:0 auto;padding:24px 16px;font-family:Inter,system-ui,sans-serif;">
    <header style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;">
      <a href="/"><img src="/assets/vamo-logo.png" alt="VAMO" width="36" height="36" /></a>
      <a href="${loginHref}">Log in</a>
    </header>
    <section>
      <h1>${escapeHtml(c.headline)}</h1>
      <p>${escapeHtml(c.lead)}</p>
      <p><a href="${regHref}">${escapeHtml(c.cta)}</a></p>
    </section>
    <section>
      <h2>${escapeHtml(c.categoriesTitle)}</h2>
      <ul>${categoriesHtml}</ul>
      <p>${escapeHtml(c.categoriesMore)}</p>
    </section>
    <section>
      <h2>${escapeHtml(c.whyTitle)}</h2>
      <ul>${whyHtml}</ul>
    </section>
    <section>
      <h2>${escapeHtml(c.howTitle)}</h2>
      <ol>${howHtml}</ol>
    </section>
    <section>
      <h2>${escapeHtml(c.pricingTitle)}</h2>
      <p>${escapeHtml(c.promoNote)}</p>
      ${plansHtml}
    </section>
    <section>
      <h2>${escapeHtml(c.faqTitle)}</h2>
      ${faqHtml}
    </section>
    <section>
      <h2>${escapeHtml(c.finalTitle)}</h2>
      <p><a href="${regHref}">${escapeHtml(c.finalCta)}</a></p>
    </section>
  </main>`;
}

function transformPortalHtmlResponse(
  rawHtml: string,
  url: URL,
  isPreviewHost: boolean,
): { html: string; robotsHeader: string } {
  const pathname = url.pathname || '/';
  const lang = resolveWorkerLang(url);
  const isRootLanding = pathname === '/' && !url.searchParams.has('returnUrl') && !url.searchParams.has('reason');

  let html = rawHtml.replace(/<html\s+lang="[^"]*"/i, `<html lang="${lang}"`);

  if (isRootLanding) {
    const copy = WORKER_LANDING_COPY[lang];
    const canonicalUrl =
      lang === 'en' ? `${CANONICAL_PORTAL_ORIGIN}/` : `${CANONICAL_PORTAL_ORIGIN}/?lang=${lang}`;
    const robotsDirective = isPreviewHost ? 'noindex, nofollow' : 'index, follow';

    html = html
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(copy.title)}</title>`)
      .replace(
        /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="description" content="${escapeHtml(copy.description)}">`,
      )
      .replace(
        /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
        `<link rel="canonical" href="${canonicalUrl}">`,
      )
      .replace(
        /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:title" content="${escapeHtml(copy.title)}">`,
      )
      .replace(
        /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:description" content="${escapeHtml(copy.description)}">`,
      )
      .replace(
        /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:url" content="${canonicalUrl}">`,
      );

    const jsonLd = buildLandingStructuredDataJson(lang, canonicalUrl);
    html = html.replace(
      '</head>',
      `  <meta name="robots" content="${robotsDirective}">\n  <script type="application/ld+json">${jsonLd}</script>\n</head>`,
    );

    // Inject crawlable public marketing HTML inside <app-root> (seamlessly replaced when Angular mounts)
    html = html.replace(
      /<app-root>\s*<\/app-root>/i,
      `<app-root>${buildCrawlableLandingShellHtml(lang)}</app-root>`,
    );

    return { html, robotsHeader: robotsDirective };
  }

  // Authentication and protected routes (/login, /register, /onboarding, /forgot-password, /auth/*, /app/*):
  // strictly excluded from search engine indexing to prevent duplicate content with the public landing page.
  const cleanPath = pathname.replace(/\/+$/, '') || '/login';
  const authTitle =
    cleanPath === '/register' || cleanPath === '/onboarding'
      ? lang === 'es'
        ? 'Crear cuenta de negocio | Portal de Negocios VAMO'
        : lang === 'fr'
          ? 'Créer un compte entreprise | Portail Entreprise VAMO'
          : 'Create Business Account | VAMO Business Portal'
      : lang === 'es'
        ? 'Iniciar sesión | Portal de Negocios VAMO'
        : lang === 'fr'
          ? 'Connexion Partenaire | Portail Entreprise VAMO'
          : 'Partner Login | VAMO Business Portal';

  html = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(authTitle)}</title>`)
    .replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${CANONICAL_PORTAL_ORIGIN}${escapeHtml(cleanPath)}">`,
    )
    .replace(/<link\s+rel="alternate"\s+hreflang="[^"]*"\s+href="[^"]*"\s*\/?>\s*/gi, '')
    .replace('</head>', '  <meta name="robots" content="noindex, nofollow">\n</head>');

  return { html, robotsHeader: 'noindex, nofollow' };
}

export async function handlePortalRequest(
  request: Request,
  env: PortalWorkerEnv,
  fetchFn: typeof fetch = fetch,
): Promise<Response> {
  const url = new URL(request.url);

  if (url.pathname === '/api/quick-post/analyze') {
    return handleFlyerAnalysis(request, env, fetchFn);
  }

  if (url.pathname === '/api/quick-setup/extract') {
    return handleBusinessSetupExtraction(request, env, fetchFn);
  }

  if (url.pathname === '/api/referral/registration') {
    return handleReferralRegistrationProxy(request, env, fetchFn);
  }

  const isPreviewHost = isPreviewOrStagingHost(url, env);

  if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/robots.txt') {
    const body = buildPortalRobotsTxt(isPreviewHost);
    return new Response(request.method === 'HEAD' ? null : body, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=UTF-8',
        'Cache-Control': 'public, max-age=3600',
        ...(isPreviewHost ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}),
      },
    });
  }

  if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/sitemap.xml') {
    const xml = buildPortalSitemapXml();
    return new Response(request.method === 'HEAD' ? null : xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=UTF-8',
        'Cache-Control': 'public, max-age=3600',
        ...(isPreviewHost ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}),
      },
    });
  }

  if (env.ASSETS && typeof env.ASSETS.fetch === 'function') {
    const assetRes = await env.ASSETS.fetch(request);
    const contentType = (assetRes.headers.get('Content-Type') || '').toLowerCase();

    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      assetRes.status === 200 &&
      url.pathname === '/sw.js'
    ) {
      const swHeaders = new Headers(assetRes.headers);
      swHeaders.set('Content-Type', 'application/javascript; charset=utf-8');
      swHeaders.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      swHeaders.set('Service-Worker-Allowed', '/');
      swHeaders.set('X-Content-Type-Options', 'nosniff');
      if (isPreviewHost) {
        swHeaders.set('X-Robots-Tag', 'noindex, nofollow');
      }
      return new Response(request.method === 'HEAD' ? null : assetRes.body, {
        status: assetRes.status,
        statusText: assetRes.statusText,
        headers: swHeaders,
      });
    }

    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      assetRes.status === 200 &&
      url.pathname === '/manifest.webmanifest'
    ) {
      const manifestHeaders = new Headers(assetRes.headers);
      manifestHeaders.set('Content-Type', 'application/manifest+json; charset=utf-8');
      manifestHeaders.set('Cache-Control', 'no-cache, must-revalidate');
      manifestHeaders.set('X-Content-Type-Options', 'nosniff');
      if (isPreviewHost) {
        manifestHeaders.set('X-Robots-Tag', 'noindex, nofollow');
      }
      return new Response(request.method === 'HEAD' ? null : assetRes.body, {
        status: assetRes.status,
        statusText: assetRes.statusText,
        headers: manifestHeaders,
      });
    }

    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      assetRes.status === 200 &&
      contentType.includes('text/html')
    ) {
      const rawHtml = await assetRes.clone().text().catch(() => '');
      if (rawHtml && rawHtml.includes('<app-root>')) {
        const { html, robotsHeader } = transformPortalHtmlResponse(rawHtml, url, isPreviewHost);
        const headers = new Headers(assetRes.headers);
        headers.delete('ETag');
        headers.delete('Content-Length');
        headers.set('Content-Type', 'text/html; charset=UTF-8');
        headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
        headers.set('X-Robots-Tag', robotsHeader);
        return new Response(request.method === 'HEAD' ? null : html, {
          status: assetRes.status,
          statusText: assetRes.statusText,
          headers,
        });
      }
    }

    if (isPreviewHost) {
      const previewHeaders = new Headers(assetRes.headers);
      previewHeaders.set('X-Robots-Tag', 'noindex, nofollow');
      return new Response(assetRes.body, {
        status: assetRes.status,
        statusText: assetRes.statusText,
        headers: previewHeaders,
      });
    }

    return assetRes;
  }

  return new Response('Not Found', { status: 404 });
}

export default {
  async fetch(request: Request, env: PortalWorkerEnv): Promise<Response> {
    return handlePortalRequest(request, env);
  },
};
