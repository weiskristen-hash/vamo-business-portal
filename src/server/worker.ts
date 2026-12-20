export interface WorkerAssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface PortalWorkerEnv {
  ASSETS?: WorkerAssetsBinding;
  VAMO_CRM_URL?: string;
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
    return new Response(JSON.stringify({ status: 'ignored', reason: 'no_referral_identifier' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if ((vamoRef && !REF_TOKEN_RE.test(vamoRef)) || (vamoQr && !REF_TOKEN_RE.test(vamoQr))) {
    return new Response(JSON.stringify({ status: 'ignored', reason: 'invalid_referral_format' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Strictly allowlisted server-to-server fields — never forward arbitrary client ambassador IDs
  const sanitizedPayload = {
    event_id: String(body['event_id'] || '').slice(0, 120),
    directus_provider_id: String(body['directus_provider_id'] || '').slice(0, 64),
    business_name: String(body['business_name'] || '').slice(0, 255),
    vamo_ref: vamoRef || null,
    vamo_qr: vamoQr || null,
    business_email: String(body['business_email'] || '').slice(0, 255),
    business_phone: String(body['business_phone'] || '').slice(0, 64),
    business_whatsapp: String(body['business_whatsapp'] || '').slice(0, 64),
    business_city: String(body['business_city'] || '').slice(0, 120),
    business_type: String(body['business_type'] || '').slice(0, 80),
    utm_source: String(body['utm_source'] || '').slice(0, 120),
    utm_medium: String(body['utm_medium'] || '').slice(0, 120),
    utm_campaign: String(body['utm_campaign'] || '').slice(0, 120),
  };

  const secret = (env.VAMO_CRM_SYNC_SECRET || '').trim();
  const crmBase = (env.VAMO_CRM_URL || 'https://crm.vamo-app.com').trim().replace(/\/+$/, '');
  const path = '/api/internal/portal/business-registration';
  if (!secret) {
    // Non-blocking: never break business registration if secret is not yet configured
    return new Response(JSON.stringify({ status: 'queued_for_retry', forwarded: false }), {
      status: 202,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const rawBody = JSON.stringify(sanitizedPayload);
  const enc = new TextEncoder();
  const bodySha = await sha256Hex(enc.encode(rawBody));
  const ts = String(Math.floor(Date.now() / 1000));
  const nonce = crypto.randomUUID();
  const signingStr = `POST\n${path}\n${ts}\n${nonce}\n${bodySha}`;
  const sig = await hmacSha256Hex(secret, signingStr);

  try {
    const upstream = await fetchFn(`${crmBase}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-VAMO-Timestamp': ts,
        'X-VAMO-Nonce': nonce,
        'X-VAMO-Signature': sig,
      },
      body: rawBody,
    });
    if (upstream.ok) {
      const upstreamJson = await upstream.text();
      return new Response(upstreamJson, {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ status: 'queued_for_retry', forwarded: false, upstream_status: upstream.status }), {
      status: 202,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ status: 'queued_for_retry', forwarded: false }), {
      status: 202,
      headers: { 'Content-Type': 'application/json' },
    });
  }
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
