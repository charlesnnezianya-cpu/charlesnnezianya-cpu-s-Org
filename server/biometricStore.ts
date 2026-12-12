/**
 * Server-side Biometric Store and WebAuthn Cryptographic Verification.
 * Manages device-enrolled passkeys, challenge lifecycles, and real signature verification.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');
const STORE_FILE = path.join(DATA_DIR, 'biometrics.json');

export interface StoredBiometricCredential {
  credentialId: string;
  rawId: string;
  userId: string;
  email: string;
  deviceLabel: string;
  registeredAt: string;
  publicKeyPem: string;
  alg: number;
  signCount: number;
  rpId: string;
}

export interface StoredChallenge {
  challenge: string;
  userId?: string;
  email?: string;
  rpId: string;
  type: 'register' | 'login';
  expiresAt: number;
}

const activeChallenges = new Map<string, StoredChallenge>();

function ensureStoreDir(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch {
    // Ignore error
  }
}

function loadCredentials(): StoredBiometricCredential[] {
  ensureStoreDir();
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as StoredBiometricCredential[]) : [];
    }
  } catch {
    // Return empty on parse error
  }
  return [];
}

function saveCredentials(creds: StoredBiometricCredential[]): void {
  ensureStoreDir();
  try {
    fs.writeFileSync(STORE_FILE, JSON.stringify(creds, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to write biometrics.json:', err);
  }
}

/**
 * Creates and stores a secure cryptographic challenge with a 5-minute TTL.
 */
export function generateWebAuthnChallenge(params: {
  userId?: string;
  email?: string;
  rpId: string;
  type: 'register' | 'login';
}): string {
  const challenge = crypto.randomBytes(32).toString('base64url');
  activeChallenges.set(challenge, {
    challenge,
    userId: params.userId,
    email: params.email?.trim().toLowerCase(),
    rpId: params.rpId,
    type: params.type,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });

  const now = Date.now();
  for (const [key, ch] of activeChallenges.entries()) {
    if (ch.expiresAt <= now) {
      activeChallenges.delete(key);
    }
  }

  return challenge;
}

/**
 * Validates and consumes an active WebAuthn challenge, returning the bound challenge record.
 */
export function consumeWebAuthnChallenge(
  challenge: string,
  expectedType: 'register' | 'login'
): StoredChallenge | null {
  const record = activeChallenges.get(challenge);
  if (!record) return null;
  activeChallenges.delete(challenge);
  if (record.expiresAt < Date.now()) {
    return null;
  }
  if (record.type !== expectedType) {
    return null;
  }
  return record;
}

/**
 * Saves or updates a biometric credential for a user + credentialId.
 */
export function registerCredential(cred: StoredBiometricCredential): void {
  const all = loadCredentials();
  const filtered = all.filter(
    (c) => c.credentialId !== cred.credentialId && c.userId !== cred.userId
  );
  filtered.push({
    ...cred,
    email: cred.email.trim().toLowerCase(),
  });
  saveCredentials(filtered);
}

export function updateCredentialSignCount(credentialId: string, newSignCount: number): void {
  const all = loadCredentials();
  const idx = all.findIndex((c) => c.credentialId === credentialId);
  if (idx >= 0) {
    all[idx] = { ...all[idx], signCount: newSignCount };
    saveCredentials(all);
  }
}

export function getCredentialByUserId(userId: string): StoredBiometricCredential | null {
  const all = loadCredentials();
  return all.find((c) => c.userId === userId) || null;
}

export function getCredentialByEmail(email: string): StoredBiometricCredential | null {
  const cleaned = email.trim().toLowerCase();
  const all = loadCredentials();
  return all.find((c) => c.email === cleaned) || null;
}

export function getCredentialById(credentialId: string): StoredBiometricCredential | null {
  const all = loadCredentials();
  return all.find((c) => c.credentialId === credentialId) || null;
}

export function removeCredentialByUserId(userId: string): void {
  const all = loadCredentials();
  const filtered = all.filter((c) => c.userId !== userId);
  saveCredentials(filtered);
}

// ============================================================================
// Minimal CBOR Decoder & WebAuthn Cryptographic Verification Helpers
// ============================================================================

function decodeCborValue(buf: Buffer, offset: number): { value: unknown; nextOffset: number } {
  if (offset >= buf.length) {
    throw new Error('Unexpected end of CBOR buffer');
  }
  const initialByte = buf[offset];
  const majorType = initialByte >> 5;
  const additionalInfo = initialByte & 0x1f;
  let pos = offset + 1;

  const readUint = (info: number): number => {
    if (info < 24) return info;
    if (info === 24) {
      if (pos + 1 > buf.length) throw new Error('CBOR uint8 out of bounds');
      return buf[pos++];
    }
    if (info === 25) {
      if (pos + 2 > buf.length) throw new Error('CBOR uint16 out of bounds');
      const v = buf.readUInt16BE(pos);
      pos += 2;
      return v;
    }
    if (info === 26) {
      if (pos + 4 > buf.length) throw new Error('CBOR uint32 out of bounds');
      const v = buf.readUInt32BE(pos);
      pos += 4;
      return v;
    }
    if (info === 27) {
      if (pos + 8 > buf.length) throw new Error('CBOR uint64 out of bounds');
      const v = Number(buf.readBigUInt64BE(pos));
      pos += 8;
      return v;
    }
    throw new Error(`Unsupported CBOR additional info: ${info}`);
  };

  if (majorType === 0) {
    return { value: readUint(additionalInfo), nextOffset: pos };
  }
  if (majorType === 1) {
    return { value: -1 - readUint(additionalInfo), nextOffset: pos };
  }
  if (majorType === 2) {
    const len = readUint(additionalInfo);
    if (pos + len > buf.length) throw new Error('CBOR byte string out of bounds');
    const slice = buf.subarray(pos, pos + len);
    return { value: slice, nextOffset: pos + len };
  }
  if (majorType === 3) {
    const len = readUint(additionalInfo);
    if (pos + len > buf.length) throw new Error('CBOR text string out of bounds');
    const str = buf.subarray(pos, pos + len).toString('utf8');
    return { value: str, nextOffset: pos + len };
  }
  if (majorType === 4) {
    const arr: unknown[] = [];
    if (additionalInfo === 31) {
      while (pos < buf.length && buf[pos] !== 0xff) {
        const item = decodeCborValue(buf, pos);
        arr.push(item.value);
        pos = item.nextOffset;
      }
      return { value: arr, nextOffset: pos + 1 };
    }
    const len = readUint(additionalInfo);
    for (let i = 0; i < len; i++) {
      const item = decodeCborValue(buf, pos);
      arr.push(item.value);
      pos = item.nextOffset;
    }
    return { value: arr, nextOffset: pos };
  }
  if (majorType === 5) {
    const map = new Map<unknown, unknown>();
    if (additionalInfo === 31) {
      while (pos < buf.length && buf[pos] !== 0xff) {
        const k = decodeCborValue(buf, pos);
        const v = decodeCborValue(buf, k.nextOffset);
        map.set(k.value, v.value);
        pos = v.nextOffset;
      }
      return { value: map, nextOffset: pos + 1 };
    }
    const len = readUint(additionalInfo);
    for (let i = 0; i < len; i++) {
      const k = decodeCborValue(buf, pos);
      const v = decodeCborValue(buf, k.nextOffset);
      map.set(k.value, v.value);
      pos = v.nextOffset;
    }
    return { value: map, nextOffset: pos };
  }
  if (majorType === 6) {
    readUint(additionalInfo);
    return decodeCborValue(buf, pos);
  }
  if (majorType === 7) {
    if (additionalInfo === 20) return { value: false, nextOffset: pos };
    if (additionalInfo === 21) return { value: true, nextOffset: pos };
    if (additionalInfo === 22) return { value: null, nextOffset: pos };
    if (additionalInfo === 23) return { value: undefined, nextOffset: pos };
    if (additionalInfo === 25) return { value: 0, nextOffset: pos + 2 };
    if (additionalInfo === 26) return { value: buf.readFloatBE(pos), nextOffset: pos + 4 };
    if (additionalInfo === 27) return { value: buf.readDoubleBE(pos), nextOffset: pos + 8 };
    return { value: null, nextOffset: pos };
  }

  throw new Error(`Unsupported CBOR major type: ${majorType}`);
}

function parseClientDataJson(
  clientDataBase64Url: string,
  expectedType: 'webauthn.create' | 'webauthn.get',
  expectedChallenge: string,
  isAllowedOrigin: (origin: string) => boolean
): { clientDataBuf: Buffer; origin: string } {
  const clientDataBuf = Buffer.from(clientDataBase64Url, 'base64url');
  let parsed: { type?: string; challenge?: string; origin?: string };
  try {
    parsed = JSON.parse(clientDataBuf.toString('utf8'));
  } catch {
    throw new Error('Malformed WebAuthn clientDataJSON.');
  }
  if (parsed.type !== expectedType) {
    throw new Error(`Unexpected WebAuthn ceremony type: ${parsed.type}`);
  }
  if (parsed.challenge !== expectedChallenge) {
    throw new Error('WebAuthn challenge mismatch.');
  }
  if (!parsed.origin || !isAllowedOrigin(parsed.origin)) {
    throw new Error('WebAuthn origin is not authorized.');
  }
  return { clientDataBuf, origin: parsed.origin };
}

function coseKeyToPemAndAlg(coseMap: Map<unknown, unknown>): { publicKeyPem: string; alg: number } {
  const kty = coseMap.get(1);
  const alg = Number(coseMap.get(3) ?? -7);

  if (kty === 2) {
    // EC2 (P-256 / ES256)
    const crv = coseMap.get(-1);
    const xBuf = coseMap.get(-2);
    const yBuf = coseMap.get(-3);
    if (!Buffer.isBuffer(xBuf) || !Buffer.isBuffer(yBuf)) {
      throw new Error('Invalid EC2 COSE key coordinates.');
    }
    const crvName = crv === 1 ? 'P-256' : crv === 2 ? 'P-384' : crv === 3 ? 'P-521' : null;
    if (!crvName) {
      throw new Error(`Unsupported EC curve in WebAuthn key: ${String(crv)}`);
    }
    const keyObj = crypto.createPublicKey({
      key: {
        kty: 'EC',
        crv: crvName,
        x: xBuf.toString('base64url'),
        y: yBuf.toString('base64url'),
      },
      format: 'jwk',
    });
    return {
      publicKeyPem: keyObj.export({ type: 'spki', format: 'pem' }).toString(),
      alg,
    };
  }

  if (kty === 3) {
    // RSA (RS256)
    const nBuf = coseMap.get(-1);
    const eBuf = coseMap.get(-2);
    if (!Buffer.isBuffer(nBuf) || !Buffer.isBuffer(eBuf)) {
      throw new Error('Invalid RSA COSE key parameters.');
    }
    const keyObj = crypto.createPublicKey({
      key: {
        kty: 'RSA',
        n: nBuf.toString('base64url'),
        e: eBuf.toString('base64url'),
      },
      format: 'jwk',
    });
    return {
      publicKeyPem: keyObj.export({ type: 'spki', format: 'pem' }).toString(),
      alg,
    };
  }

  throw new Error(`Unsupported WebAuthn COSE key type: ${String(kty)}`);
}

/**
 * Cryptographically verifies a WebAuthn registration response and extracts the public key.
 */
export function verifyWebAuthnRegistration(params: {
  clientDataJSON: string;
  attestationObject: string;
  expectedChallenge: string;
  expectedRpId: string;
  isAllowedOrigin: (origin: string) => boolean;
}): {
  credentialIdBase64Url: string;
  publicKeyPem: string;
  alg: number;
  signCount: number;
} {
  parseClientDataJson(
    params.clientDataJSON,
    'webauthn.create',
    params.expectedChallenge,
    params.isAllowedOrigin
  );

  const attBuf = Buffer.from(params.attestationObject, 'base64url');
  const decodedAtt = decodeCborValue(attBuf, 0).value;
  if (!(decodedAtt instanceof Map)) {
    throw new Error('Invalid attestationObject CBOR map.');
  }

  const authData = decodedAtt.get('authData');
  if (!Buffer.isBuffer(authData) || authData.length < 55) {
    throw new Error('Invalid or truncated authenticatorData.');
  }

  const rpIdHash = authData.subarray(0, 32);
  const expectedRpIdHash = crypto.createHash('sha256').update(params.expectedRpId).digest();
  if (!crypto.timingSafeEqual(rpIdHash, expectedRpIdHash)) {
    throw new Error('Authenticator RP ID hash mismatch.');
  }

  const flags = authData[32];
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  const attestedCredDataPresent = (flags & 0x40) !== 0;

  if (!userPresent || !userVerified) {
    throw new Error('Device biometric verification flag was not confirmed.');
  }
  if (!attestedCredDataPresent) {
    throw new Error('Attested credential data missing from registration response.');
  }

  const signCount = authData.readUInt32BE(33);
  const credIdLen = authData.readUInt16BE(53);
  const credIdStart = 55;
  const credIdEnd = credIdStart + credIdLen;
  if (credIdEnd >= authData.length) {
    throw new Error('Invalid credentialId length in authenticatorData.');
  }

  const credIdBuf = authData.subarray(credIdStart, credIdEnd);
  const coseKeyDecoded = decodeCborValue(authData, credIdEnd).value;
  if (!(coseKeyDecoded instanceof Map)) {
    throw new Error('Invalid COSE public key structure.');
  }

  const { publicKeyPem, alg } = coseKeyToPemAndAlg(coseKeyDecoded);

  return {
    credentialIdBase64Url: credIdBuf.toString('base64url'),
    publicKeyPem,
    alg,
    signCount,
  };
}

/**
 * Cryptographically verifies a WebAuthn assertion signature against the stored public key.
 */
export function verifyWebAuthnAssertion(params: {
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
  expectedChallenge: string;
  expectedRpId: string;
  storedCredential: StoredBiometricCredential;
  isAllowedOrigin: (origin: string) => boolean;
}): { newSignCount: number } {
  const { clientDataBuf } = parseClientDataJson(
    params.clientDataJSON,
    'webauthn.get',
    params.expectedChallenge,
    params.isAllowedOrigin
  );

  const authDataBuf = Buffer.from(params.authenticatorData, 'base64url');
  if (authDataBuf.length < 37) {
    throw new Error('Invalid authenticatorData length.');
  }

  const rpIdHash = authDataBuf.subarray(0, 32);
  const expectedRpIdHash = crypto.createHash('sha256').update(params.expectedRpId).digest();
  if (!crypto.timingSafeEqual(rpIdHash, expectedRpIdHash)) {
    throw new Error('Authenticator RP ID hash mismatch.');
  }

  const flags = authDataBuf[32];
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  if (!userPresent || !userVerified) {
    throw new Error('Biometric user verification was not confirmed by device.');
  }

  const signCount = authDataBuf.readUInt32BE(33);
  if (
    params.storedCredential.signCount > 0 &&
    signCount > 0 &&
    signCount <= params.storedCredential.signCount
  ) {
    throw new Error('Credential counter check failed (possible replay).');
  }

  const clientDataHash = crypto.createHash('sha256').update(clientDataBuf).digest();
  const signedPayload = Buffer.concat([authDataBuf, clientDataHash]);
  const signatureBuf = Buffer.from(params.signature, 'base64url');

  const isValid = crypto.verify(
    'sha256',
    signedPayload,
    params.storedCredential.publicKeyPem,
    signatureBuf
  );
  if (!isValid) {
    throw new Error('Biometric cryptographic signature verification failed.');
  }

  return { newSignCount: signCount };
}
