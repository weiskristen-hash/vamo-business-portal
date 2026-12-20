export interface WorkerAssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface PortalWorkerEnv {
  ASSETS?: WorkerAssetsBinding;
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

export default {
  async fetch(request: Request, env: PortalWorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/referral/registration') {
      return handleReferralRegistrationProxy(request, env);
    }

    if (env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
