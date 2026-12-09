#!/usr/bin/env node
/**
 * ClairEPUB — Offline Ed25519 Keygen & License Signer (Zero-dep Node.js 22+)
 *
 * Usage:
 *   1) Generate a production Ed25519 keypair:
 *      node scripts/keygen-license.mjs generate [--out-private ./clairepub-ed25519.key] [--out-public ./public-jwk.json]
 *
 *      - Copy the printed Public JWK into `DEFAULT_LICENSE_PUBLIC_KEY_JWK`
 *        in `src/metadata/license.ts`.
 *      - Store the PKCS#8 Base64 private key offline (chmod 600) and/or upload it
 *        to Cloudflare via: `wrangler secret put ED25519_PRIVATE_KEY_PKCS8_B64 --config wrangler.webhook.jsonc`.
 *      - NEVER commit the private key to Git!
 *
 *   2) Sign an offline license key (solidarity 0 EUR, indie, or studio):
 *      node scripts/keygen-license.mjs sign \
 *        --private-key <pkcs8-b64-or-filepath> \
 *        --tier <indie|studio> \
 *        [--seats 1] \
 *        [--id LIC-2026-001] \
 *        [--holder "Association Valentin Haüy"]
 *
 *   3) Verify an offline license key against a Public JWK:
 *      node scripts/keygen-license.mjs verify \
 *        --public-key <jwk-json-or-filepath> \
 *        --key "CLAIR-..."
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import process from 'node:process';

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const ED25519_SIGNATURE_BYTES = 64;

function printHelp() {
  console.log(`ClairEPUB — Offline Ed25519 License Keygen (Node.js 22+, zero dependencies)

Commands:
  generate [--out-private <file>] [--out-public <file>]
      Generate a new Ed25519 keypair (Public JWK for client + PKCS#8 Base64 private key).

  sign --private-key <b64-or-file> --tier <indie|studio> [--seats <n>] [--id <id>] [--holder <name>]
      Sign an offline CLAIR-<payload>.<signature> license key and self-verify it.

  verify --public-key <jwk-json-or-file> --key <CLAIR-...>
      Verify a CLAIR-... license key offline (signature + schema) and print its decoded JSON payload.
`);
}

const VALUE_FLAGS = new Set([
  'out-private',
  'out-public',
  'private-key',
  'public-key',
  'tier',
  'seats',
  'id',
  'holder',
  'issued-at',
  'key',
]);

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        const name = token.slice(2, eqIdx);
        const value = token.slice(eqIdx + 1);
        if (VALUE_FLAGS.has(name) && value.length === 0) {
          console.error(`Error: --${name} requires a non-empty value.`);
          process.exit(1);
        }
        flags[name] = value;
        continue;
      }

      const name = token.slice(2);
      const next = argv[i + 1];
      if (VALUE_FLAGS.has(name)) {
        if (next === undefined || next.length === 0 || next.startsWith('--')) {
          console.error(`Error: --${name} requires a value.`);
          process.exit(1);
        }
        flags[name] = next;
        i += 1;
      } else if (next === undefined || next.startsWith('--')) {
        flags[name] = 'true';
      } else {
        flags[name] = next;
        i += 1;
      }
    }
  }
  return flags;
}

function readValueOrFile(input) {
  if (!input) {
    return '';
  }
  if (fs.existsSync(input) && fs.statSync(input).isFile()) {
    return fs.readFileSync(input, 'utf8').trim();
  }
  return input.trim();
}

function toBase64Url(buffer) {
  return Buffer.from(buffer)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(input) {
  const padded = input
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(input.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
}

function validateLicensePayload(parsed) {
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return 'Payload must be a JSON object.';
  }
  const { tier, seats, issuedAt, id, holder } = parsed;
  if (tier !== 'indie' && tier !== 'studio') {
    return 'Invalid payload.tier (expected "indie" or "studio").';
  }
  if (typeof seats !== 'number' || !Number.isInteger(seats) || seats < 1 || seats > 10000) {
    return 'Invalid payload.seats (expected integer between 1 and 10000).';
  }
  if (typeof issuedAt !== 'string' || issuedAt.trim().length === 0 || Number.isNaN(Date.parse(issuedAt))) {
    return 'Invalid payload.issuedAt (expected valid ISO-8601 date string).';
  }
  if (typeof id !== 'string' || id.trim().length === 0) {
    return 'Invalid payload.id (expected non-empty string).';
  }
  if (holder !== undefined && (typeof holder !== 'string' || holder.trim().length === 0)) {
    return 'Invalid payload.holder (expected non-empty string when present).';
  }
  return null;
}

function cmdGenerate(flags) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const publicJwk = {
    ...publicKey.export({ format: 'jwk' }),
    alg: 'Ed25519',
    ext: true,
    key_ops: ['verify'],
  };
  const privatePkcs8B64 = privateKey
    .export({ format: 'der', type: 'pkcs8' })
    .toString('base64');

  if (flags['out-private']) {
    fs.writeFileSync(flags['out-private'], `${privatePkcs8B64}\n`, { mode: 0o600 });
    fs.chmodSync(flags['out-private'], 0o600);
    console.log(`Saved PKCS#8 private key (mode 0600) to: ${flags['out-private']}`);
  }

  if (flags['out-public']) {
    fs.writeFileSync(flags['out-public'], `${JSON.stringify(publicJwk, null, 2)}\n`, 'utf8');
    console.log(`Saved Public JWK to: ${flags['out-public']}`);
  }

  console.log('\n=== PUBLIC KEY JWK (paste into src/metadata/license.ts) ===');
  console.log(JSON.stringify(publicJwk, null, 2));

  if (!flags['out-private']) {
    console.log(
      '\n=== PRIVATE KEY PKCS#8 BASE64 (keep offline / wrangler secret put ED25519_PRIVATE_KEY_PKCS8_B64 --config wrangler.webhook.jsonc) ===',
    );
    console.log(privatePkcs8B64);
  }
}

function cmdSign(flags) {
  const rawPrivate = readValueOrFile(flags['private-key']);
  if (!rawPrivate) {
    console.error('Error: --private-key <pkcs8-b64-or-file> is required.');
    process.exit(1);
  }

  const tier = flags['tier'];
  if (tier !== 'indie' && tier !== 'studio') {
    console.error('Error: --tier must be "indie" or "studio".');
    process.exit(1);
  }

  const defaultSeats = tier === 'studio' ? 5 : 1;
  let seats = defaultSeats;
  if (flags['seats'] !== undefined) {
    if (!/^\d+$/.test(flags['seats'])) {
      console.error('Error: --seats must be an integer between 1 and 10000.');
      process.exit(1);
    }
    seats = Number.parseInt(flags['seats'], 10);
  }
  if (!Number.isInteger(seats) || seats < 1 || seats > 10000) {
    console.error('Error: --seats must be an integer between 1 and 10000.');
    process.exit(1);
  }

  const id = flags['id'] !== undefined ? flags['id'].trim() : `CLAIR-${Date.now()}`;
  const issuedAt = flags['issued-at'] !== undefined ? flags['issued-at'].trim() : new Date().toISOString();
  const payload = { tier, seats, issuedAt, id };
  if (flags['holder'] !== undefined) {
    payload.holder = flags['holder'].trim();
  }

  const schemaError = validateLicensePayload(payload);
  if (schemaError) {
    console.error(`Error: ${schemaError}`);
    process.exit(1);
  }

  const cleanedPrivate = rawPrivate
    .replace(/-----BEGIN [A-Z0-9 ]+-----/g, '')
    .replace(/-----END [A-Z0-9 ]+-----/g, '')
    .replace(/\s+/g, '');

  const privateKey = crypto.createPrivateKey({
    key: Buffer.from(cleanedPrivate, 'base64'),
    format: 'der',
    type: 'pkcs8',
  });

  const payloadB64Url = toBase64Url(Buffer.from(JSON.stringify(payload), 'utf8'));
  const sig = crypto.sign(null, Buffer.from(payloadB64Url, 'utf8'), privateKey);
  const licenseKey = `CLAIR-${payloadB64Url}.${toBase64Url(sig)}`;

  // Self-verify against derived public key before printing
  const publicKey = crypto.createPublicKey(privateKey);
  const verified = crypto.verify(
    null,
    Buffer.from(payloadB64Url, 'utf8'),
    publicKey,
    sig,
  );
  if (!verified) {
    console.error('Error: Ed25519 self-verification failed.');
    process.exit(1);
  }

  console.log(licenseKey);
}

function cmdVerify(flags) {
  const rawPub = readValueOrFile(flags['public-key']);
  const key = (flags['key'] ?? '').trim();
  if (!rawPub || !key) {
    console.error('Error: --public-key and --key are required.');
    process.exit(1);
  }

  if (!key.startsWith('CLAIR-')) {
    console.error('Invalid format: missing CLAIR- prefix.');
    process.exit(1);
  }

  const [payloadB64Url, sigB64Url, extra] = key.slice('CLAIR-'.length).split('.');
  if (
    !payloadB64Url ||
    !sigB64Url ||
    extra !== undefined ||
    !BASE64URL_RE.test(payloadB64Url) ||
    !BASE64URL_RE.test(sigB64Url)
  ) {
    console.error('Invalid format: expected CLAIR-<payload>.<signature>.');
    process.exit(1);
  }

  const sigBytes = fromBase64Url(sigB64Url);
  if (sigBytes.byteLength !== ED25519_SIGNATURE_BYTES) {
    console.error(`INVALID SIGNATURE: expected ${ED25519_SIGNATURE_BYTES} bytes, got ${sigBytes.byteLength}.`);
    process.exit(1);
  }

  let payload;
  try {
    const payloadJson = new TextDecoder('utf-8', { fatal: true }).decode(
      fromBase64Url(payloadB64Url),
    );
    payload = JSON.parse(payloadJson);
  } catch {
    console.error('MALFORMED PAYLOAD: invalid UTF-8 or JSON.');
    process.exit(1);
  }

  const schemaError = validateLicensePayload(payload);
  if (schemaError) {
    console.error(`MALFORMED PAYLOAD: ${schemaError}`);
    process.exit(1);
  }

  const publicKey = crypto.createPublicKey({
    key: JSON.parse(rawPub),
    format: 'jwk',
  });

  const valid = crypto.verify(
    null,
    Buffer.from(payloadB64Url, 'utf8'),
    publicKey,
    sigBytes,
  );

  if (!valid) {
    console.error('INVALID SIGNATURE');
    process.exit(1);
  }

  console.log('VALID LICENSE');
  console.log(JSON.stringify(payload, null, 2));
}

const [, , command, ...rest] = process.argv;
const flags = parseFlags(rest);

switch (command) {
  case 'generate':
    cmdGenerate(flags);
    break;
  case 'sign':
    cmdSign(flags);
    break;
  case 'verify':
    cmdVerify(flags);
    break;
  default:
    printHelp();
    if (command && command !== 'help' && command !== '--help' && command !== '-h') {
      process.exit(1);
    }
    break;
}
