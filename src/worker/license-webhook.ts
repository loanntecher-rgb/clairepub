import type { LicensePayload } from '../types/epub';

/**
 * Environment secrets bound to the Cloudflare Worker via `wrangler secret put`:
 * - CREEM_WEBHOOK_SECRET: Creem webhook signing secret (HMAC-SHA256)
 * - ED25519_PRIVATE_KEY_PKCS8_B64: Base64-encoded PKCS#8 DER Ed25519 private key
 *   generated via `node scripts/keygen-license.mjs generate`
 * - CREEM_STUDIO_PRODUCT_ID (optional): Creem product ID mapped to `studio` (5 seats)
 */
export interface LicenseWebhookEnv {
  CREEM_WEBHOOK_SECRET: string;
  ED25519_PRIVATE_KEY_PKCS8_B64: string;
  CREEM_STUDIO_PRODUCT_ID?: string;
}

export interface CreemCheckoutCompletedEvent {
  id?: string;
  eventType?: string;
  created_at?: number | string;
  object?: {
    id?: string;
    order?: {
      id?: string;
      product?: string;
      status?: string;
    };
    product?: {
      id?: string;
      name?: string;
    };
    customer?: {
      id?: string;
      email?: string;
      name?: string;
    };
    metadata?: Record<string, unknown>;
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return globalThis
    .btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const cleaned = b64.replace(/\s+/g, '');
  const binary = globalThis.atob(cleaned);
  const buffer = new ArrayBuffer(binary.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    view[i] = binary.charCodeAt(i);
  }
  return buffer;
}

function hexToBytes(hex: string): Uint8Array | null {
  const cleaned = hex.trim().replace(/^sha256=/i, '').toLowerCase();
  if (cleaned.length === 0 || cleaned.length % 2 !== 0 || !/^[0-9a-f]+$/.test(cleaned)) {
    return null;
  }
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function encodeUtf8ToArrayBuffer(value: string): ArrayBuffer {
  const encoded = new TextEncoder().encode(value);
  const buffer = new ArrayBuffer(encoded.byteLength);
  new Uint8Array(buffer).set(encoded);
  return buffer;
}

/**
 * Verifies Creem's HMAC-SHA256 `creem-signature` header against the raw request body
 * using constant-time byte comparison.
 */
export async function verifyCreemSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string,
): Promise<boolean> {
  if (!signatureHeader || !webhookSecret) {
    return false;
  }

  const providedBytes = hexToBytes(signatureHeader);
  if (!providedBytes || providedBytes.length !== 32) {
    return false;
  }

  const hmacKey = await globalThis.crypto.subtle.importKey(
    'raw',
    encodeUtf8ToArrayBuffer(webhookSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  const expectedSig = await globalThis.crypto.subtle.sign(
    'HMAC',
    hmacKey,
    encodeUtf8ToArrayBuffer(rawBody),
  );

  return timingSafeEqual(new Uint8Array(expectedSig), providedBytes);
}

/**
 * Signs a ClairEPUB `LicensePayload` into an offline Ed25519 license key
 * (`CLAIR-<payloadBase64Url>.<sigBase64Url>`) using a PKCS#8 Base64 private key.
 */
export async function signLicensePayloadPkcs8(
  payload: LicensePayload,
  privateKeyPkcs8Base64: string,
): Promise<string> {
  const pkcs8Buffer = base64ToArrayBuffer(privateKeyPkcs8Base64);
  const privateKey = await globalThis.crypto.subtle.importKey(
    'pkcs8',
    pkcs8Buffer,
    { name: 'Ed25519' },
    false,
    ['sign'],
  );

  const payloadJson = JSON.stringify(payload);
  const payloadB64Url = bytesToBase64Url(new TextEncoder().encode(payloadJson));
  const sigBuffer = await globalThis.crypto.subtle.sign(
    { name: 'Ed25519' },
    privateKey,
    encodeUtf8ToArrayBuffer(payloadB64Url),
  );

  const sigB64Url = bytesToBase64Url(new Uint8Array(sigBuffer));
  return `CLAIR-${payloadB64Url}.${sigB64Url}`;
}

function resolveLicensePayload(
  event: CreemCheckoutCompletedEvent,
  env: LicenseWebhookEnv,
): LicensePayload {
  const obj = event.object ?? {};
  const meta = obj.metadata ?? {};
  const productId = obj.product?.id ?? obj.order?.product ?? '';

  const explicitTier = meta['tier'];
  const isStudio =
    explicitTier === 'studio' ||
    (typeof env.CREEM_STUDIO_PRODUCT_ID === 'string' &&
      env.CREEM_STUDIO_PRODUCT_ID.length > 0 &&
      productId === env.CREEM_STUDIO_PRODUCT_ID) ||
    (typeof obj.product?.name === 'string' &&
      /\bstudio|editeur|éditeur|publisher\b/i.test(obj.product.name));

  const tier: LicensePayload['tier'] = isStudio ? 'studio' : 'indie';
  const explicitSeats = meta['seats'];
  const seats =
    typeof explicitSeats === 'number' &&
    Number.isInteger(explicitSeats) &&
    explicitSeats >= 1 &&
    explicitSeats <= 10000
      ? explicitSeats
      : tier === 'studio'
        ? 5
        : 1;

  const id =
    obj.order?.id?.trim() ||
    obj.id?.trim() ||
    event.id?.trim() ||
    `creem-${Date.now()}`;

  const holder =
    obj.customer?.email?.trim() || obj.customer?.name?.trim() || undefined;

  const payload: LicensePayload = {
    tier,
    seats,
    issuedAt: new Date().toISOString(),
    id,
  };
  if (holder) {
    payload.holder = holder;
  }
  return payload;
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

/**
 * Reference Cloudflare Worker handler for Creem `checkout.completed` webhooks.
 * Verifies `creem-signature` (HMAC-SHA256) and mints an offline Ed25519 license key.
 */
export async function handleCreemWebhook(
  request: Request,
  env: LicenseWebhookEnv,
): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'method-not-allowed' }, 405);
  }

  if (!env.CREEM_WEBHOOK_SECRET || !env.ED25519_PRIVATE_KEY_PKCS8_B64) {
    return jsonResponse({ ok: false, error: 'worker-not-configured' }, 500);
  }

  const rawBody = await request.text();
  const signature = request.headers.get('creem-signature');
  const signatureValid = await verifyCreemSignature(
    rawBody,
    signature,
    env.CREEM_WEBHOOK_SECRET,
  );

  if (!signatureValid) {
    return jsonResponse({ ok: false, error: 'invalid-signature' }, 401);
  }

  let event: CreemCheckoutCompletedEvent;
  try {
    event = JSON.parse(rawBody) as CreemCheckoutCompletedEvent;
  } catch {
    return jsonResponse({ ok: false, error: 'invalid-json' }, 400);
  }

  if (event.eventType !== 'checkout.completed') {
    return jsonResponse(
      { ok: true, ignored: true, eventType: event.eventType ?? 'unknown' },
      200,
    );
  }

  try {
    const payload = resolveLicensePayload(event, env);
    const licenseKey = await signLicensePayloadPkcs8(
      payload,
      env.ED25519_PRIVATE_KEY_PKCS8_B64,
    );

    // Deployment note: forward `licenseKey` to the buyer via Creem custom fulfillment
    // or a transactional email provider of your choice. No database is required.
    return jsonResponse(
      {
        ok: true,
        licenseKey,
        payload,
      },
      200,
    );
  } catch {
    return jsonResponse({ ok: false, error: 'signing-failed' }, 500);
  }
}

export default {
  async fetch(request: Request, env: LicenseWebhookEnv): Promise<Response> {
    return handleCreemWebhook(request, env);
  },
};
