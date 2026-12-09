import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  clearStoredLicense,
  DEFAULT_LICENSE_PUBLIC_KEY_JWK,
  getLicenseCapabilities,
  loadStoredLicense,
  saveLicenseKey,
  verifyLicenseKey,
} from '../../src/metadata/license';
import type { LicensePayload } from '../../src/types/epub';
import {
  handleCreemWebhook,
  signLicensePayloadPkcs8,
  verifyCreemSignature,
} from '../../src/worker/license-webhook';

function toBase64Url(buf: Uint8Array): string {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function generateTestEd25519Keypair(): {
  publicKeyJwk: JsonWebKey;
  privateKeyPkcs8B64: string;
} {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const publicKeyJwk: JsonWebKey = {
    ...(publicKey.export({ format: 'jwk' }) as JsonWebKey),
    alg: 'Ed25519',
    ext: true,
    key_ops: ['verify'],
  };
  const privateKeyPkcs8B64 = privateKey
    .export({ format: 'der', type: 'pkcs8' })
    .toString('base64');
  return { publicKeyJwk, privateKeyPkcs8B64 };
}

describe('license (offline Ed25519)', () => {
  beforeEach(() => {
    clearStoredLicense();
  });

  it('embeds only a public Ed25519 key in DEFAULT_LICENSE_PUBLIC_KEY_JWK (never a private key)', () => {
    expect(DEFAULT_LICENSE_PUBLIC_KEY_JWK.kty).toBe('OKP');
    expect(DEFAULT_LICENSE_PUBLIC_KEY_JWK.crv).toBe('Ed25519');
    expect(typeof DEFAULT_LICENSE_PUBLIC_KEY_JWK.x).toBe('string');
    expect(DEFAULT_LICENSE_PUBLIC_KEY_JWK.d).toBeUndefined();
  });

  it('verifies a genuinely signed Ed25519 license key for indie and studio tiers', async () => {
    const { publicKeyJwk, privateKeyPkcs8B64 } = generateTestEd25519Keypair();

    const indiePayload: LicensePayload = {
      tier: 'indie',
      seats: 1,
      issuedAt: '2026-12-09T10:00:00Z',
      id: 'ORD-2026-001',
      holder: 'alice@editions.example',
    };

    const indieKey = await signLicensePayloadPkcs8(indiePayload, privateKeyPkcs8B64);
    expect(indieKey.startsWith('CLAIR-')).toBe(true);

    const verified = await verifyLicenseKey(indieKey, publicKeyJwk);
    expect(verified).toEqual({
      tier: 'indie',
      valid: true,
      key: indieKey,
      payload: indiePayload,
    });

    const studioPayload: LicensePayload = {
      tier: 'studio',
      seats: 5,
      issuedAt: '2026-12-09T11:00:00Z',
      id: 'ORD-2026-002',
    };
    const studioKey = await signLicensePayloadPkcs8(studioPayload, privateKeyPkcs8B64);
    const verifiedStudio = await verifyLicenseKey(studioKey, publicKeyJwk);
    expect(verifiedStudio.valid).toBe(true);
    expect(verifiedStudio.tier).toBe('studio');
    expect(verifiedStudio.payload?.seats).toBe(5);
  });

  it('rejects tampered payloads, forged signatures, foreign keys, and malformed inputs', async () => {
    const { publicKeyJwk, privateKeyPkcs8B64 } = generateTestEd25519Keypair();
    const validKey = await signLicensePayloadPkcs8(
      {
        tier: 'indie',
        seats: 1,
        issuedAt: '2026-12-09T10:00:00Z',
        id: 'ORD-001',
      },
      privateKeyPkcs8B64,
    );

    // 1. Tampered payload (upgrading indie -> studio without re-signing)
    const [, sigPart] = validKey.slice('CLAIR-'.length).split('.');
    const forgedPayloadB64 = toBase64Url(
      Buffer.from(
        JSON.stringify({
          tier: 'studio',
          seats: 99,
          issuedAt: '2026-12-09T10:00:00Z',
          id: 'ORD-001',
        }),
      ),
    );
    const tamperedKey = `CLAIR-${forgedPayloadB64}.${sigPart}`;
    const tamperedState = await verifyLicenseKey(tamperedKey, publicKeyJwk);
    expect(tamperedState.valid).toBe(false);
    expect(tamperedState.tier).toBe('free');
    expect(tamperedState.error).toBe('invalid-signature');

    // 2. Corrupted signature byte
    const sigBytes = Buffer.from(sigPart, 'base64url');
    sigBytes[0] ^= 0xff;
    const [payloadPart] = validKey.slice('CLAIR-'.length).split('.');
    const badSigKey = `CLAIR-${payloadPart}.${toBase64Url(sigBytes)}`;
    const badSigState = await verifyLicenseKey(badSigKey, publicKeyJwk);
    expect(badSigState.valid).toBe(false);
    expect(badSigState.error).toBe('invalid-signature');

    // 3. Valid key signed by test keypair is rejected by DEFAULT_LICENSE_PUBLIC_KEY_JWK
    const wrongPubState = await verifyLicenseKey(validKey);
    expect(wrongPubState.valid).toBe(false);
    expect(wrongPubState.error).toBe('invalid-signature');

    // 4. Invalid formats
    expect((await verifyLicenseKey('NOT-A-KEY', publicKeyJwk)).error).toBe(
      'invalid-format',
    );
    expect((await verifyLicenseKey('CLAIR-onlyonepart', publicKeyJwk)).error).toBe(
      'invalid-format',
    );
    expect((await verifyLicenseKey('CLAIR-a.b.c', publicKeyJwk)).error).toBe(
      'invalid-format',
    );

    // 5. Malformed payload (invalid tier / invalid seats)
    const badTierPayload = toBase64Url(
      Buffer.from(
        JSON.stringify({
          tier: 'enterprise',
          seats: 1,
          issuedAt: '2026-12-09T10:00:00Z',
          id: 'X',
        }),
      ),
    );
    const badTierState = await verifyLicenseKey(
      `CLAIR-${badTierPayload}.${sigPart}`,
      publicKeyJwk,
    );
    expect(badTierState.valid).toBe(false);
    expect(badTierState.error).toBe('malformed-payload');
  });

  it('unlocks all capabilities for the built-in demo book and gates personal books by valid paid license', () => {
    const freeState = {
      tier: 'free' as const,
      valid: false,
      key: null,
      payload: null,
    };

    expect(getLicenseCapabilities(freeState, true)).toEqual({
      canExportEpub: true,
      canUseAltStudioExport: true,
      canExportFullReports: true,
    });

    expect(getLicenseCapabilities(freeState, false)).toEqual({
      canExportEpub: false,
      canUseAltStudioExport: false,
      canExportFullReports: false,
    });

    const paidState = {
      tier: 'indie' as const,
      valid: true,
      key: 'CLAIR-test.sig',
      payload: {
        tier: 'indie' as const,
        seats: 1,
        issuedAt: '2026-12-09T10:00:00Z',
        id: 'ORD-1',
      },
    };
    expect(getLicenseCapabilities(paidState, false)).toEqual({
      canExportEpub: true,
      canUseAltStudioExport: true,
      canExportFullReports: true,
    });
  });

  it('does not persist invalid license keys in localStorage and cleanly clears storage', async () => {
    const initial = await loadStoredLicense();
    expect(initial.valid).toBe(false);
    expect(initial.tier).toBe('free');

    const failedSave = await saveLicenseKey('CLAIR-invalid.key');
    expect(failedSave.valid).toBe(false);

    const afterFailed = await loadStoredLicense();
    expect(afterFailed.valid).toBe(false);
    expect(afterFailed.key).toBeNull();

    const cleared = clearStoredLicense();
    expect(cleared).toEqual({
      tier: 'free',
      valid: false,
      key: null,
      payload: null,
    });
  });

  it('verifies Creem webhook HMAC-SHA256 and mints a valid offline Ed25519 license key', async () => {
    const { publicKeyJwk, privateKeyPkcs8B64 } = generateTestEd25519Keypair();
    const webhookSecret = 'whsec_test_clairepub_secret';

    const body = JSON.stringify({
      id: 'evt_123',
      eventType: 'checkout.completed',
      object: {
        id: 'chk_999',
        order: { id: 'ord_studio_42', product: 'prod_studio_eu' },
        product: { id: 'prod_studio_eu', name: 'ClairEPUB Studio' },
        customer: { email: 'studio@editeur.fr' },
      },
    });

    const validHmac = crypto
      .createHmac('sha256', webhookSecret)
      .update(body, 'utf8')
      .digest('hex');

    expect(await verifyCreemSignature(body, validHmac, webhookSecret)).toBe(true);
    expect(await verifyCreemSignature(body, '00'.repeat(32), webhookSecret)).toBe(false);

    const env = {
      CREEM_WEBHOOK_SECRET: webhookSecret,
      ED25519_PRIVATE_KEY_PKCS8_B64: privateKeyPkcs8B64,
      CREEM_STUDIO_PRODUCT_ID: 'prod_studio_eu',
    };

    // Valid webhook request
    const res = await handleCreemWebhook(
      new Request('https://worker.example/webhook', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'creem-signature': validHmac,
        },
        body,
      }),
      env,
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      licenseKey: string;
      payload: LicensePayload;
    };
    expect(json.ok).toBe(true);
    expect(json.payload.tier).toBe('studio');
    expect(json.payload.seats).toBe(5);
    expect(json.payload.holder).toBe('studio@editeur.fr');

    const verified = await verifyLicenseKey(json.licenseKey, publicKeyJwk);
    expect(verified.valid).toBe(true);
    expect(verified.tier).toBe('studio');

    // Invalid signature rejected with 401
    const badRes = await handleCreemWebhook(
      new Request('https://worker.example/webhook', {
        method: 'POST',
        headers: { 'creem-signature': 'ff'.repeat(32) },
        body,
      }),
      env,
    );
    expect(badRes.status).toBe(401);
  });

  it('produces compatible Ed25519 license keys from scripts/keygen-license.mjs', async () => {
    const { publicKeyJwk, privateKeyPkcs8B64 } = generateTestEd25519Keypair();
    const scriptPath = path.resolve(process.cwd(), 'scripts/keygen-license.mjs');

    const cliKey = execFileSync(
      process.execPath,
      [
        scriptPath,
        'sign',
        '--private-key',
        privateKeyPkcs8B64,
        '--tier',
        'studio',
        '--seats',
        '5',
        '--id',
        'SOLIDAIRE-2026-01',
        '--holder',
        'Bibliothèque Adaptée',
      ],
      { encoding: 'utf8' },
    ).trim();

    const verified = await verifyLicenseKey(cliKey, publicKeyJwk);
    expect(verified.valid).toBe(true);
    expect(verified.tier).toBe('studio');
    expect(verified.payload?.id).toBe('SOLIDAIRE-2026-01');
    expect(verified.payload?.holder).toBe('Bibliothèque Adaptée');
  });
});
