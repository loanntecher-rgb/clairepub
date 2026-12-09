import type {
  LicenseCapabilities,
  LicensePayload,
  LicenseState,
} from '../types/epub';

const STORAGE_KEY = 'clairepub:license:v1';
const LICENSE_PREFIX = 'CLAIR-';
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const ED25519_SIGNATURE_BYTES = 64;

export const PLACEHOLDER_LICENSE_PUBLIC_KEY_X =
  'XPx9fZGBifdvIPsMMJGV9o4wMzYj7B-vNN3JIg7fTUs';

/**
 * Embedded Ed25519 public key (JWK) for 100% offline license verification.
 * NEVER place a private key anywhere in client-side source code.
 * Production deployments can replace this public key with one generated via
 * `node scripts/keygen-license.mjs generate`.
 */
export const DEFAULT_LICENSE_PUBLIC_KEY_JWK: JsonWebKey = {
  kty: 'OKP',
  crv: 'Ed25519',
  alg: 'Ed25519',
  x: PLACEHOLDER_LICENSE_PUBLIC_KEY_X,
  ext: true,
  key_ops: ['verify'],
};

/**
 * Trusted Ed25519 public keys checked in order during offline verification.
 * To perform zero-downtime key rotation, keep previous public key(s) in this
 * array alongside the new `DEFAULT_LICENSE_PUBLIC_KEY_JWK`.
 */
export const TRUSTED_LICENSE_PUBLIC_KEYS: readonly JsonWebKey[] = [
  DEFAULT_LICENSE_PUBLIC_KEY_JWK,
];

/**
 * Returns true if the supplied public key (or active default key) is still
 * the repository development placeholder key rather than a user-generated key.
 */
export function isPlaceholderLicenseKey(
  jwk: JsonWebKey = DEFAULT_LICENSE_PUBLIC_KEY_JWK,
): boolean {
  return jwk.x === PLACEHOLDER_LICENSE_PUBLIC_KEY_X;
}

function createFreeState(
  error?: LicenseState['error'],
): LicenseState {
  const state: LicenseState = {
    tier: 'free',
    valid: false,
    key: null,
    payload: null,
  };
  if (error) {
    state.error = error;
  }
  return state;
}

/**
 * Pure Web-API base64url decoder returning an ArrayBuffer-backed Uint8Array
 * (zero Node Buffer dependency; works in browsers, Workers, and Node/jsdom).
 */
function base64UrlToArrayBuffer(input: string): ArrayBuffer | null {
  if (!input || !BASE64URL_RE.test(input)) {
    return null;
  }
  const padded = input
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(input.length / 4) * 4, '=');

  try {
    const binary = globalThis.atob(padded);
    const buffer = new ArrayBuffer(binary.length);
    const view = new Uint8Array(buffer);
    for (let i = 0; i < binary.length; i += 1) {
      view[i] = binary.charCodeAt(i);
    }
    return buffer;
  } catch {
    return null;
  }
}

function encodeUtf8ToArrayBuffer(value: string): ArrayBuffer {
  const encoded = new TextEncoder().encode(value);
  const buffer = new ArrayBuffer(encoded.byteLength);
  new Uint8Array(buffer).set(encoded);
  return buffer;
}

function parseLicensePayload(buffer: ArrayBuffer): LicensePayload | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(buffer));
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return null;
    }

    const record = parsed as Record<string, unknown>;
    const { tier, seats, issuedAt, id, holder } = record;

    if (tier !== 'indie' && tier !== 'studio') {
      return null;
    }
    if (
      typeof seats !== 'number' ||
      !Number.isInteger(seats) ||
      seats < 1 ||
      seats > 10000
    ) {
      return null;
    }
    if (
      typeof issuedAt !== 'string' ||
      issuedAt.trim().length === 0 ||
      Number.isNaN(Date.parse(issuedAt))
    ) {
      return null;
    }
    if (typeof id !== 'string' || id.trim().length === 0) {
      return null;
    }
    if (
      holder !== undefined &&
      (typeof holder !== 'string' || holder.trim().length === 0)
    ) {
      return null;
    }

    const payload: LicensePayload = {
      tier,
      seats,
      issuedAt: issuedAt.trim(),
      id: id.trim(),
    };
    if (typeof holder === 'string') {
      payload.holder = holder.trim();
    }
    return payload;
  } catch {
    return null;
  }
}

/**
 * Verifies an offline ClairEPUB Ed25519 license key (`CLAIR-<payloadB64Url>.<sigB64Url>`)
 * using Web Crypto (`globalThis.crypto.subtle`) with zero network calls.
 * Supports passing a single JWK or a list of trusted JWKs for zero-downtime key rotation.
 */
export async function verifyLicenseKey(
  key: string,
  publicKeyOrKeys: JsonWebKey | readonly JsonWebKey[] = TRUSTED_LICENSE_PUBLIC_KEYS,
): Promise<LicenseState> {
  const normalized = key.trim();
  if (!normalized.startsWith(LICENSE_PREFIX)) {
    return createFreeState('invalid-format');
  }

  const body = normalized.slice(LICENSE_PREFIX.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0 || dotIdx === body.length - 1 || body.indexOf('.', dotIdx + 1) !== -1) {
    return createFreeState('invalid-format');
  }

  const payloadB64Url = body.slice(0, dotIdx);
  const sigB64Url = body.slice(dotIdx + 1);

  if (!BASE64URL_RE.test(payloadB64Url) || !BASE64URL_RE.test(sigB64Url)) {
    return createFreeState('invalid-format');
  }

  const payloadBuffer = base64UrlToArrayBuffer(payloadB64Url);
  const sigBuffer = base64UrlToArrayBuffer(sigB64Url);
  if (!payloadBuffer || !sigBuffer) {
    return createFreeState('invalid-format');
  }

  const payload = parseLicensePayload(payloadBuffer);
  if (!payload) {
    return createFreeState('malformed-payload');
  }

  if (sigBuffer.byteLength !== ED25519_SIGNATURE_BYTES) {
    return createFreeState('invalid-signature');
  }

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    return createFreeState('crypto-unavailable');
  }

  const candidateKeys: readonly JsonWebKey[] = Array.isArray(publicKeyOrKeys)
    ? publicKeyOrKeys
    : [publicKeyOrKeys];

  if (candidateKeys.length === 0) {
    return createFreeState('crypto-unavailable');
  }

  const signingInput = encodeUtf8ToArrayBuffer(payloadB64Url);
  let verifiedAnyKeyImport = false;

  for (const jwk of candidateKeys) {
    let cryptoKey: CryptoKey;
    try {
      cryptoKey = await subtle.importKey(
        'jwk',
        jwk,
        { name: 'Ed25519' },
        false,
        ['verify'],
      );
    } catch {
      continue;
    }

    verifiedAnyKeyImport = true;

    try {
      const isValid = await subtle.verify(
        { name: 'Ed25519' },
        cryptoKey,
        sigBuffer,
        signingInput,
      );

      if (isValid) {
        return {
          tier: payload.tier,
          valid: true,
          key: normalized,
          payload,
        };
      }
    } catch {
      return createFreeState('crypto-unavailable');
    }
  }

  if (!verifiedAnyKeyImport) {
    return createFreeState('crypto-unavailable');
  }

  return createFreeState('invalid-signature');
}

function safeReadStorage(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode security errors
  }
}

function safeRemoveStorage(key: string): void {
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Loads and cryptographically re-verifies any locally stored license key.
 */
export async function loadStoredLicense(): Promise<LicenseState> {
  const stored = safeReadStorage(STORAGE_KEY);
  if (!stored || stored.trim().length === 0) {
    return createFreeState();
  }
  return verifyLicenseKey(stored);
}

/**
 * Verifies a user-supplied license key and persists it to localStorage only if valid.
 */
export async function saveLicenseKey(key: string): Promise<LicenseState> {
  const state = await verifyLicenseKey(key);
  if (state.valid && state.key) {
    safeWriteStorage(STORAGE_KEY, state.key);
  }
  return state;
}

/**
 * Clears any stored license key from localStorage and resets to the free tier.
 */
export function clearStoredLicense(): LicenseState {
  safeRemoveStorage(STORAGE_KEY);
  return createFreeState();
}

/**
 * Determines export capabilities for the current book.
 * The built-in demo book always unlocks all export capabilities without a license.
 */
export function getLicenseCapabilities(
  state: LicenseState,
  isDemoBook: boolean,
): LicenseCapabilities {
  const unlocked = isDemoBook || (state.valid && state.tier !== 'free');
  return {
    canExportEpub: unlocked,
    canUseAltStudioExport: unlocked,
    canExportFullReports: unlocked,
  };
}
