#!/usr/bin/env node
/**
 * ClairEPUB — Offline Ed25519 Keygen & License Signer (Zero-dep Node.js 22+)
 *
 * Usage:
 *   1) Generate a production Ed25519 keypair:
 *      node scripts/keygen-license.mjs generate [--out-private ./clairepub-ed25519.key]
 *
 *      - Copy the printed Public JWK into `DEFAULT_LICENSE_PUBLIC_KEY_JWK`
 *        in `src/metadata/license.ts`.
 *      - Store the PKCS#8 Base64 private key offline (chmod 600) and/or upload it
 *        to Cloudflare via: `wrangler secret put ED25519_PRIVATE_KEY_PKCS8_B64`.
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

function printHelp() {
  console.log(`ClairEPUB — Offline Ed25519 License Keygen (Node.js 22+, zero dependencies)

Commands:
  generate [--out-private <file>]
      Generate a new Ed25519 keypair (Public JWK for client + PKCS#8 Base64 private key).

  sign --private-key <b64-or-file> --tier <indie|studio> [--seats <n>] [--id <id>] [--holder <name>]
      Sign an offline CLAIR-<payload>.<signature> license key and self-verify it.

  verify --public-key <jwk-json-or-file> --key <CLAIR-...>
      Verify a CLAIR-... license key offline and print its decoded JSON payload.
`);
}

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const name = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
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
    console.log(`Saved PKCS#8 private key (mode 0600) to: ${flags['out-private']}`);
  }

  console.log('\n=== PUBLIC KEY JWK (paste into src/metadata/license.ts) ===');
  console.log(JSON.stringify(publicJwk, null, 2));

  if (!flags['out-private']) {
    console.log(
      '\n=== PRIVATE KEY PKCS#8 BASE64 (keep offline / wrangler secret put ED25519_PRIVATE_KEY_PKCS8_B64) ===',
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
  const seats = flags['seats'] ? Number.parseInt(flags['seats'], 10) : defaultSeats;
  if (!Number.isInteger(seats) || seats < 1 || seats > 10000) {
    console.error('Error: --seats must be an integer between 1 and 10000.');
    process.exit(1);
  }

  const id = flags['id']?.trim() || `CLAIR-${Date.now()}`;
  const issuedAt = flags['issued-at']?.trim() || new Date().toISOString();
  const payload = { tier, seats, issuedAt, id };
  if (flags['holder']?.trim()) {
    payload.holder = flags['holder'].trim();
  }

  const privateKey = crypto.createPrivateKey({
    key: Buffer.from(rawPrivate.replace(/\s+/g, ''), 'base64'),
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
  if (!payloadB64Url || !sigB64Url || extra !== undefined) {
    console.error('Invalid format: expected CLAIR-<payload>.<signature>.');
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
    fromBase64Url(sigB64Url),
  );

  if (!valid) {
    console.error('INVALID SIGNATURE');
    process.exit(1);
  }

  const payload = JSON.parse(fromBase64Url(payloadB64Url).toString('utf8'));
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
