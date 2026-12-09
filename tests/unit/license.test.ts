import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  clearStoredLicense,
  DEFAULT_LICENSE_PUBLIC_KEY_JWK,
  getLicenseCapabilities,
  isPlaceholderLicenseKey,
  loadStoredLicense,
  PLACEHOLDER_LICENSE_PUBLIC_KEY_X,
  saveLicenseKey,
  TRUSTED_LICENSE_PUBLIC_KEYS,
  verifyLicenseKey,
} from '../../src/metadata/license';
import type { LicensePayload } from '../../src/types/epub';
import webhookWorker, {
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
  privateKeyPem: string;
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
  const privateKeyPem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
  return { publicKeyJwk, privateKeyPkcs8B64, privateKeyPem };
}

function signHmacHex(body: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(body, 'utf8').digest('hex');
}

describe('license (offline Ed25519)', () => {
  beforeEach(() => {
    clearStoredLicense();
  });

  it('embeds only a public Ed25519 key in DEFAULT_LICENSE_PUBLIC_KEY_JWK (never a private key) and detects placeholder state', () => {
    expect(DEFAULT_LICENSE_PUBLIC_KEY_JWK.kty).toBe('OKP');
    expect(DEFAULT_LICENSE_PUBLIC_KEY_JWK.crv).toBe('Ed25519');
    expect(typeof DEFAULT_LICENSE_PUBLIC_KEY_JWK.x).toBe('string');
    expect(DEFAULT_LICENSE_PUBLIC_KEY_JWK.x).toBe(PLACEHOLDER_LICENSE_PUBLIC_KEY_X);
    expect(DEFAULT_LICENSE_PUBLIC_KEY_JWK.d).toBeUndefined();
    expect(TRUSTED_LICENSE_PUBLIC_KEYS).toContain(DEFAULT_LICENSE_PUBLIC_KEY_JWK);

    expect(isPlaceholderLicenseKey()).toBe(true);
    expect(isPlaceholderLicenseKey(DEFAULT_LICENSE_PUBLIC_KEY_JWK)).toBe(true);

    const { publicKeyJwk } = generateTestEd25519Keypair();
    expect(isPlaceholderLicenseKey(publicKeyJwk)).toBe(false);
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

  it('supports zero-downtime multi-key rotation via trusted public keys array', async () => {
    const oldPair = generateTestEd25519Keypair();
    const newPair = generateTestEd25519Keypair();
    const untrustedPair = generateTestEd25519Keypair();

    const oldKey = await signLicensePayloadPkcs8(
      { tier: 'indie', seats: 1, issuedAt: '2026-11-01T00:00:00Z', id: 'OLD-1' },
      oldPair.privateKeyPkcs8B64,
    );
    const newKey = await signLicensePayloadPkcs8(
      { tier: 'studio', seats: 5, issuedAt: '2026-12-09T00:00:00Z', id: 'NEW-1' },
      newPair.privateKeyPkcs8B64,
    );
    const untrustedKey = await signLicensePayloadPkcs8(
      { tier: 'indie', seats: 1, issuedAt: '2026-12-09T00:00:00Z', id: 'BAD-1' },
      untrustedPair.privateKeyPkcs8B64,
    );

    const rotationSet = [newPair.publicKeyJwk, oldPair.publicKeyJwk];

    expect((await verifyLicenseKey(newKey, rotationSet)).valid).toBe(true);
    expect((await verifyLicenseKey(oldKey, rotationSet)).valid).toBe(true);

    const rejected = await verifyLicenseKey(untrustedKey, rotationSet);
    expect(rejected.valid).toBe(false);
    expect(rejected.error).toBe('invalid-signature');

    // Empty key set fails cleanly
    expect((await verifyLicenseKey(newKey, [])).error).toBe('crypto-unavailable');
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

    const validHmac = signHmacHex(body, webhookSecret);

    expect(await verifyCreemSignature(body, validHmac, webhookSecret)).toBe(true);
    expect(await verifyCreemSignature(body, `sha256=${validHmac}`, webhookSecret)).toBe(true);
    expect(await verifyCreemSignature(body, '00'.repeat(32), webhookSecret)).toBe(false);

    const env = {
      CREEM_WEBHOOK_SECRET: webhookSecret,
      ED25519_PRIVATE_KEY_PKCS8_B64: privateKeyPkcs8B64,
      CREEM_STUDIO_PRODUCT_ID: 'prod_studio_eu',
    };

    // Valid webhook request via default export worker.fetch()
    const res = await webhookWorker.fetch(
      new Request('https://worker.example/webhook', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'creem-signature': `sha256=${validHmac}`,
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

  it('handles all webhook edge cases: 405+Allow, 500 missing env, 413 oversized, 400 malformed/null/array JSON, 200 ignored event, indie/studio regex, PEM key, and 500 bad key', async () => {
    const { publicKeyJwk, privateKeyPkcs8B64, privateKeyPem } = generateTestEd25519Keypair();
    const webhookSecret = 'whsec_edge_case_secret';
    const env = {
      CREEM_WEBHOOK_SECRET: webhookSecret,
      ED25519_PRIVATE_KEY_PKCS8_B64: privateKeyPkcs8B64,
    };

    // 1. 405 Method Not Allowed with Allow: POST
    const getRes = await handleCreemWebhook(
      new Request('https://worker.example/webhook', { method: 'GET' }),
      env,
    );
    expect(getRes.status).toBe(405);
    expect(getRes.headers.get('allow')).toBe('POST');

    // 2. 500 missing env secrets
    const missingEnvRes = await handleCreemWebhook(
      new Request('https://worker.example/webhook', { method: 'POST', body: '{}' }),
      { CREEM_WEBHOOK_SECRET: '', ED25519_PRIVATE_KEY_PKCS8_B64: '' },
    );
    expect(missingEnvRes.status).toBe(500);
    expect(((await missingEnvRes.json()) as { error: string }).error).toBe('worker-not-configured');

    // 3. 413 payload-too-large (> 256 KiB)
    const oversizedBody = 'a'.repeat(256 * 1024 + 10);
    const tooLargeRes = await handleCreemWebhook(
      new Request('https://worker.example/webhook', {
        method: 'POST',
        headers: { 'creem-signature': signHmacHex(oversizedBody, webhookSecret) },
        body: oversizedBody,
      }),
      env,
    );
    expect(tooLargeRes.status).toBe(413);
    expect(((await tooLargeRes.json()) as { error: string }).error).toBe('payload-too-large');

    // 4. 400 invalid JSON (syntax error, null, array, primitive)
    for (const badBody of ['{not-json', 'null', '[]', '"hello"', '42']) {
      const badJsonRes = await handleCreemWebhook(
        new Request('https://worker.example/webhook', {
          method: 'POST',
          headers: { 'creem-signature': signHmacHex(badBody, webhookSecret) },
          body: badBody,
        }),
        env,
      );
      expect(badJsonRes.status, `Expected 400 for body=${badBody}`).toBe(400);
      expect(((await badJsonRes.json()) as { error: string }).error).toBe('invalid-json');
    }

    // 5. 200 ignored non-checkout event
    const ignoredBody = JSON.stringify({ eventType: 'refund.created', id: 'evt_refund' });
    const ignoredRes = await handleCreemWebhook(
      new Request('https://worker.example/webhook', {
        method: 'POST',
        headers: { 'creem-signature': signHmacHex(ignoredBody, webhookSecret) },
        body: ignoredBody,
      }),
      env,
    );
    expect(ignoredRes.status).toBe(200);
    expect(await ignoredRes.json()).toEqual({
      ok: true,
      ignored: true,
      eventType: 'refund.created',
    });

    // 6. Indie default + false-positive substring "crediteur" must NOT trigger studio + non-string order.id safe fallback
    const indieBody = JSON.stringify({
      id: 'evt_indie_1',
      eventType: 'checkout.completed',
      object: {
        order: { id: 12345 }, // numeric, not string
        product: { id: 'prod_indie', name: 'Licence Indépendant (sans crediteur)' },
        customer: { name: 'Camille Auteur' },
        metadata: { seats: 0 }, // invalid seats -> fallback to tier default (1)
      },
    });
    const indieRes = await handleCreemWebhook(
      new Request('https://worker.example/webhook', {
        method: 'POST',
        headers: { 'creem-signature': signHmacHex(indieBody, webhookSecret) },
        body: indieBody,
      }),
      env,
    );
    expect(indieRes.status).toBe(200);
    const indieJson = (await indieRes.json()) as { ok: boolean; licenseKey: string; payload: LicensePayload };
    expect(indieJson.payload.tier).toBe('indie');
    expect(indieJson.payload.seats).toBe(1);
    expect(indieJson.payload.id).toBe('evt_indie_1');
    expect(indieJson.payload.holder).toBe('Camille Auteur');
    expect((await verifyLicenseKey(indieJson.licenseKey, publicKeyJwk)).valid).toBe(true);

    // 7. French accented "Éditeur" triggers studio + explicit metadata.seats override + PEM-armored private key
    const editeurBody = JSON.stringify({
      id: 'evt_editeur_1',
      eventType: 'checkout.completed',
      object: {
        id: 'chk_ed_1',
        product: { name: 'ClairEPUB — Éditeur Indépendant' },
        metadata: { seats: 12 },
      },
    });
    const pemRes = await handleCreemWebhook(
      new Request('https://worker.example/webhook', {
        method: 'POST',
        headers: { 'creem-signature': signHmacHex(editeurBody, webhookSecret) },
        body: editeurBody,
      }),
      {
        CREEM_WEBHOOK_SECRET: webhookSecret,
        ED25519_PRIVATE_KEY_PKCS8_B64: privateKeyPem,
      },
    );
    expect(pemRes.status).toBe(200);
    const pemJson = (await pemRes.json()) as { ok: boolean; licenseKey: string; payload: LicensePayload };
    expect(pemJson.payload.tier).toBe('studio');
    expect(pemJson.payload.seats).toBe(12);
    expect((await verifyLicenseKey(pemJson.licenseKey, publicKeyJwk)).valid).toBe(true);

    // 8. Explicit metadata.tier='studio' with invalid seats > 10000 falls back to 5
    const metaTierBody = JSON.stringify({
      eventType: 'checkout.completed',
      object: {
        order: { id: 'ord_meta_1' },
        metadata: { tier: 'studio', seats: 99999 },
      },
    });
    const metaTierRes = await handleCreemWebhook(
      new Request('https://worker.example/webhook', {
        method: 'POST',
        headers: { 'creem-signature': signHmacHex(metaTierBody, webhookSecret) },
        body: metaTierBody,
      }),
      env,
    );
    expect(metaTierRes.status).toBe(200);
    const metaTierJson = (await metaTierRes.json()) as { payload: LicensePayload };
    expect(metaTierJson.payload.tier).toBe('studio');
    expect(metaTierJson.payload.seats).toBe(5);

    // 9. 500 signing-failed on corrupted private key
    const badKeyRes = await handleCreemWebhook(
      new Request('https://worker.example/webhook', {
        method: 'POST',
        headers: { 'creem-signature': signHmacHex(indieBody, webhookSecret) },
        body: indieBody,
      }),
      {
        CREEM_WEBHOOK_SECRET: webhookSecret,
        ED25519_PRIVATE_KEY_PKCS8_B64: 'NOT_A_VALID_PKCS8_KEY!!!',
      },
    );
    expect(badKeyRes.status).toBe(500);
    expect(((await badKeyRes.json()) as { error: string }).error).toBe('signing-failed');
  });

  it('supports keygen-license.mjs generate (--out-private & --out-public), sign, and hardened verify', async () => {
    const scriptPath = path.resolve(process.cwd(), 'scripts/keygen-license.mjs');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clairepub-keygen-'));

    try {
      const privFile = path.join(tmpDir, 'test-ed25519.key');
      const pubFile = path.join(tmpDir, 'test-public.jwk.json');

      execFileSync(
        process.execPath,
        [scriptPath, 'generate', '--out-private', privFile, '--out-public', pubFile],
        { encoding: 'utf8' },
      );

      expect(fs.existsSync(privFile)).toBe(true);
      expect(fs.existsSync(pubFile)).toBe(true);
      const generatedPubJwk = JSON.parse(fs.readFileSync(pubFile, 'utf8')) as JsonWebKey;
      expect(generatedPubJwk.kty).toBe('OKP');
      expect(generatedPubJwk.crv).toBe('Ed25519');
      expect(generatedPubJwk.d).toBeUndefined();

      const cliKey = execFileSync(
        process.execPath,
        [
          scriptPath,
          'sign',
          '--private-key',
          privFile,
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

      // Verify in Web Crypto
      const verified = await verifyLicenseKey(cliKey, generatedPubJwk);
      expect(verified.valid).toBe(true);
      expect(verified.tier).toBe('studio');
      expect(verified.payload?.id).toBe('SOLIDAIRE-2026-01');
      expect(verified.payload?.holder).toBe('Bibliothèque Adaptée');

      // Verify via CLI
      const cliVerifyOut = execFileSync(
        process.execPath,
        [scriptPath, 'verify', '--public-key', pubFile, '--key', cliKey],
        { encoding: 'utf8' },
      );
      expect(cliVerifyOut).toContain('VALID LICENSE');
      expect(cliVerifyOut).toContain('SOLIDAIRE-2026-01');

      // CLI verify rejects wrong signature length (< 64 bytes)
      const [payloadPart] = cliKey.slice('CLAIR-'.length).split('.');
      const shortSigKey = `CLAIR-${payloadPart}.${toBase64Url(new Uint8Array(16))}`;
      const shortSigRes = spawnSync(
        process.execPath,
        [scriptPath, 'verify', '--public-key', pubFile, '--key', shortSigKey],
        { encoding: 'utf8' },
      );
      expect(shortSigRes.status).not.toBe(0);
      expect(shortSigRes.stderr).toContain('expected 64 bytes');

      // CLI verify rejects malformed payload schema even if signed with valid key!
      const badSchemaPayloadB64 = toBase64Url(
        Buffer.from(
          JSON.stringify({
            tier: 'enterprise',
            seats: 0,
            issuedAt: 'not-a-date',
            id: '',
          }),
        ),
      );
      const privKeyObj = crypto.createPrivateKey({
        key: Buffer.from(fs.readFileSync(privFile, 'utf8').trim(), 'base64'),
        format: 'der',
        type: 'pkcs8',
      });
      const validSigForBadSchema = crypto.sign(
        null,
        Buffer.from(badSchemaPayloadB64, 'utf8'),
        privKeyObj,
      );
      const badSchemaKey = `CLAIR-${badSchemaPayloadB64}.${toBase64Url(validSigForBadSchema)}`;
      const badSchemaRes = spawnSync(
        process.execPath,
        [scriptPath, 'verify', '--public-key', pubFile, '--key', badSchemaKey],
        { encoding: 'utf8' },
      );
      expect(badSchemaRes.status).not.toBe(0);
      expect(badSchemaRes.stderr).toContain('MALFORMED PAYLOAD');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('hardens keygen-license.mjs against missing flag values, chmod 0600 overwrite, invalid seats/dates/schema on sign, and invalid UTF-8 on verify', async () => {
    const scriptPath = path.resolve(process.cwd(), 'scripts/keygen-license.mjs');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clairepub-keygen-reg-'));

    try {
      // 1. Missing value after --out-private must fail non-zero and NEVER create ./true
      const pubFile = path.join(tmpDir, 'pub.json');
      const missingValRes = spawnSync(
        process.execPath,
        [scriptPath, 'generate', '--out-private', '--out-public', pubFile],
        { cwd: tmpDir, encoding: 'utf8' },
      );
      expect(missingValRes.status).not.toBe(0);
      expect(missingValRes.stderr).toContain('--out-private');
      expect(fs.existsSync(path.join(tmpDir, 'true'))).toBe(false);
      expect(fs.existsSync(pubFile)).toBe(false);

      // 2. Overwriting an existing 0644 private key file tightens permissions to 0600
      const privFile = path.join(tmpDir, 'existing-644.key');
      fs.writeFileSync(privFile, 'old-content\n', { mode: 0o644 });
      fs.chmodSync(privFile, 0o644);
      expect(fs.statSync(privFile).mode & 0o777).toBe(0o644);

      const overwriteRes = spawnSync(
        process.execPath,
        [scriptPath, 'generate', '--out-private', privFile, '--out-public', pubFile],
        { cwd: tmpDir, encoding: 'utf8' },
      );
      expect(overwriteRes.status).toBe(0);
      expect(fs.statSync(privFile).mode & 0o777).toBe(0o600);

      // 3. sign rejects malformed --seats (5abc, 3.7), invalid --issued-at, and whitespace --id / --holder
      const badSignCases: Array<{ args: string[]; label: string }> = [
        { args: ['--tier', 'indie', '--seats', '5abc'], label: 'seats 5abc' },
        { args: ['--tier', 'indie', '--seats', '3.7'], label: 'seats 3.7' },
        { args: ['--tier', 'indie', '--issued-at', 'not-a-date'], label: 'invalid issued-at' },
        { args: ['--tier', 'indie', '--id', '   '], label: 'whitespace id' },
        { args: ['--tier', 'indie', '--holder', '   '], label: 'whitespace holder' },
      ];
      for (const testCase of badSignCases) {
        const signRes = spawnSync(
          process.execPath,
          [scriptPath, 'sign', '--private-key', privFile, ...testCase.args],
          { cwd: tmpDir, encoding: 'utf8' },
        );
        expect(signRes.status, `Expected non-zero exit for ${testCase.label}`).not.toBe(0);
        expect(signRes.stdout.trim()).toBe('');
      }

      // 4. verify rejects validly signed payload containing invalid UTF-8 bytes (0xff 0xfe) — parity with verifyLicenseKey()
      const generatedPubJwk = JSON.parse(fs.readFileSync(pubFile, 'utf8')) as JsonWebKey;
      const privKeyObj = crypto.createPrivateKey({
        key: Buffer.from(fs.readFileSync(privFile, 'utf8').trim(), 'base64'),
        format: 'der',
        type: 'pkcs8',
      });
      const invalidUtf8Payload = Buffer.concat([
        Buffer.from('{"tier":"indie","seats":1,"issuedAt":"2026-12-09T10:00:00Z","id":"UTF8-1","holder":"', 'utf8'),
        Buffer.from([0xff, 0xfe]),
        Buffer.from('"}', 'utf8'),
      ]);
      const invalidUtf8B64 = toBase64Url(invalidUtf8Payload);
      const validSigForInvalidUtf8 = crypto.sign(
        null,
        Buffer.from(invalidUtf8B64, 'utf8'),
        privKeyObj,
      );
      const invalidUtf8Key = `CLAIR-${invalidUtf8B64}.${toBase64Url(validSigForInvalidUtf8)}`;

      const cliUtf8Res = spawnSync(
        process.execPath,
        [scriptPath, 'verify', '--public-key', pubFile, '--key', invalidUtf8Key],
        { cwd: tmpDir, encoding: 'utf8' },
      );
      expect(cliUtf8Res.status).not.toBe(0);
      expect(cliUtf8Res.stderr).toContain('MALFORMED PAYLOAD');

      const browserUtf8Res = await verifyLicenseKey(invalidUtf8Key, generatedPubJwk);
      expect(browserUtf8Res.valid).toBe(false);
      expect(browserUtf8Res.error).toBe('malformed-payload');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('maps NFD accented and plural French/English publisher names to studio while rejecting crediteur/prepublisher', async () => {
    const { publicKeyJwk, privateKeyPkcs8B64 } = generateTestEd25519Keypair();
    const webhookSecret = 'whsec_nfc_plural_secret';
    const env = {
      CREEM_WEBHOOK_SECRET: webhookSecret,
      ED25519_PRIVATE_KEY_PKCS8_B64: privateKeyPkcs8B64,
    };

    const cases: Array<{ name: string; expectedTier: 'studio' | 'indie' }> = [
      { name: 'E\u0301diteur indépendant', expectedTier: 'studio' }, // NFD decomposed É
      { name: 'ClairEPUB Éditeurs', expectedTier: 'studio' }, // plural Éditeurs
      { name: 'ClairEPUB Publishers', expectedTier: 'studio' }, // plural Publishers
      { name: 'ClairEPUB Studios', expectedTier: 'studio' }, // plural Studios
      { name: 'Licence créditeur', expectedTier: 'indie' },
      { name: 'Licence crediteur', expectedTier: 'indie' },
      { name: 'Licence prepublisher', expectedTier: 'indie' },
    ];

    for (const c of cases) {
      const body = JSON.stringify({
        id: 'evt_name_test',
        eventType: 'checkout.completed',
        object: {
          order: { id: 'ord_name_test' },
          product: { name: c.name },
        },
      });
      const res = await handleCreemWebhook(
        new Request('https://worker.example/webhook', {
          method: 'POST',
          headers: { 'creem-signature': signHmacHex(body, webhookSecret) },
          body,
        }),
        env,
      );
      expect(res.status).toBe(200);
      const json = (await res.json()) as { licenseKey: string; payload: LicensePayload };
      expect(json.payload.tier, `Product "${c.name}"`).toBe(c.expectedTier);
      expect(json.payload.seats, `Product "${c.name}"`).toBe(c.expectedTier === 'studio' ? 5 : 1);
      expect((await verifyLicenseKey(json.licenseKey, publicKeyJwk)).valid).toBe(true);
    }
  });
});
