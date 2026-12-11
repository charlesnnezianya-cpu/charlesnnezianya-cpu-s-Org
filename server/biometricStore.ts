/**
 * Server-side Biometric Store and WebAuthn Challenge Management.
 * Manages device-enrolled passkeys and cryptographic challenges.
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
}

interface StoredChallenge {
  challenge: string;
  userId?: string;
  email?: string;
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
      return JSON.parse(raw) as StoredBiometricCredential[];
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
  type: 'register' | 'login';
}): string {
  const challenge = crypto.randomBytes(32).toString('base64url');
  activeChallenges.set(challenge, {
    challenge,
    userId: params.userId,
    email: params.email?.trim().toLowerCase(),
    type: params.type,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });

  // Prune expired challenges
  const now = Date.now();
  for (const [key, ch] of activeChallenges.entries()) {
    if (ch.expiresAt <= now) {
      activeChallenges.delete(key);
    }
  }

  return challenge;
}

/**
 * Validates and consumes an active WebAuthn challenge.
 */
export function verifyAndConsumeChallenge(
  challenge: string,
  expectedType: 'register' | 'login'
): boolean {
  const record = activeChallenges.get(challenge);
  if (!record) return false;
  if (record.expiresAt < Date.now()) {
    activeChallenges.delete(challenge);
    return false;
  }
  if (record.type !== expectedType) {
    return false;
  }
  activeChallenges.delete(challenge);
  return true;
}

/**
 * Saves a new biometric credential for a user.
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

/**
 * Finds an enrolled credential by user ID.
 */
export function getCredentialByUserId(userId: string): StoredBiometricCredential | null {
  const all = loadCredentials();
  return all.find((c) => c.userId === userId) || null;
}

/**
 * Finds an enrolled credential by user email.
 */
export function getCredentialByEmail(email: string): StoredBiometricCredential | null {
  const cleaned = email.trim().toLowerCase();
  const all = loadCredentials();
  return all.find((c) => c.email === cleaned) || null;
}

/**
 * Finds an enrolled credential by credential ID.
 */
export function getCredentialById(credentialId: string): StoredBiometricCredential | null {
  const all = loadCredentials();
  return all.find((c) => c.credentialId === credentialId) || null;
}

/**
 * Deletes an enrolled credential for a user.
 */
export function removeCredentialByUserId(userId: string): void {
  const all = loadCredentials();
  const filtered = all.filter((c) => c.userId !== userId);
  saveCredentials(filtered);
}
