/**
 * Real Device-Based Biometric Authentication (WebAuthn / Passkeys)
 * Uses native Android Fingerprint / Face Unlock, iOS Face ID / Touch ID, or Windows Hello.
 * Cryptographic credentials never expose raw biometric data.
 */

import type { Session, User } from '@supabase/supabase-js';

const BIOMETRIC_DEVICE_KEY = 'brainstine_biometric_device_enrolled';
const BIOMETRIC_PROMPT_DISMISSED_KEY = 'brainstine_biometric_first_login_dismissed';

export interface BiometricAvailability {
  isSupported: boolean;
  hasPlatformSensor: boolean;
  isEnrolledOnDevice: boolean;
  enrolledEmail?: string;
  enrolledUserId?: string;
  credentialId?: string;
  registeredAt?: string;
  deviceLabel?: string;
}

export interface EnrolledBiometricInfo {
  credentialId: string;
  userId: string;
  email: string;
  registeredAt: string;
  deviceLabel: string;
}

export function bufferToBase64Url(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBuffer(base64url: string): Uint8Array<ArrayBuffer> {
  let base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function getLocalEnrolledBiometric(): EnrolledBiometricInfo | null {
  try {
    const raw = localStorage.getItem(BIOMETRIC_DEVICE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EnrolledBiometricInfo;
    if (!parsed?.credentialId || !parsed?.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearLocalEnrolledBiometric(): void {
  try {
    localStorage.removeItem(BIOMETRIC_DEVICE_KEY);
  } catch {
    // ignore storage errors
  }
}

function parseErrorMessage(rawText: string, fallback: string): string {
  if (!rawText) return fallback;
  try {
    const parsed = JSON.parse(rawText) as { error?: string; message?: string };
    if (typeof parsed.error === 'string' && parsed.error.trim()) return parsed.error.trim();
    if (typeof parsed.message === 'string' && parsed.message.trim()) return parsed.message.trim();
  } catch {
    // not JSON
  }
  return fallback;
}

/**
 * Checks whether this device and browser support real platform biometric authentication.
 */
export async function checkBiometricAvailability(
  forEmail?: string
): Promise<BiometricAvailability> {
  if (
    typeof window === 'undefined' ||
    !window.PublicKeyCredential ||
    !navigator.credentials ||
    typeof navigator.credentials.create !== 'function'
  ) {
    return {
      isSupported: false,
      hasPlatformSensor: false,
      isEnrolledOnDevice: false,
    };
  }

  let hasPlatformSensor = false;
  try {
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      hasPlatformSensor =
        await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
  } catch {
    hasPlatformSensor = false;
  }

  const enrolled = getLocalEnrolledBiometric();
  const normalizedTarget = forEmail?.trim().toLowerCase();
  const matchesTarget =
    !normalizedTarget || (enrolled?.email || '').trim().toLowerCase() === normalizedTarget;

  return {
    isSupported: true,
    hasPlatformSensor,
    isEnrolledOnDevice: Boolean(enrolled?.credentialId && matchesTarget),
    enrolledEmail: enrolled?.email,
    enrolledUserId: enrolled?.userId,
    credentialId: enrolled?.credentialId,
    registeredAt: enrolled?.registeredAt,
    deviceLabel: enrolled?.deviceLabel,
  };
}

/**
 * Verifies with the server whether the current user's stored biometric credential is still active.
 */
export async function fetchServerBiometricStatus(accessToken: string): Promise<{
  enrolled: boolean;
  credentialId?: string;
  registeredAt?: string;
  deviceLabel?: string;
} | null> {
  try {
    const res = await fetch('/api/auth/webauthn/status', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      enrolled: boolean;
      credentialId?: string;
      registeredAt?: string;
      deviceLabel?: string;
    };
  } catch {
    return null;
  }
}

/**
 * Registers real device biometric authentication for the current user.
 * Triggers the native phone system dialog (Fingerprint or Face).
 */
export async function registerDeviceBiometrics(params: {
  userId: string;
  email: string;
  displayName: string;
  accessToken: string;
}): Promise<{ ok: boolean; credentialId: string }> {
  const { userId, email, displayName, accessToken } = params;

  const avail = await checkBiometricAvailability();
  if (!avail.isSupported || !avail.hasPlatformSensor) {
    throw new Error(
      'Biometric authentication is not available on this device or browser. You can continue signing in with your password.'
    );
  }

  const optRes = await fetch('/api/auth/webauthn/register-options', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ userId, email, displayName }),
  });

  if (!optRes.ok) {
    const errText = await optRes.text().catch(() => '');
    throw new Error(
      parseErrorMessage(errText, 'Unable to initialize biometric registration right now.')
    );
  }

  const options = (await optRes.json()) as {
    challenge: string;
    rp?: { id?: string; name?: string };
    user: { id: string; name?: string; displayName?: string };
  };
  const challengeBuffer = base64UrlToBuffer(options.challenge);
  const userBuffer = base64UrlToBuffer(options.user.id);

  const publicKeyCredentialCreationOptions: PublicKeyCredentialCreationOptions = {
    challenge: challengeBuffer,
    rp: {
      name: options.rp?.name || 'Brainstine',
      id: options.rp?.id || window.location.hostname,
    },
    user: {
      id: userBuffer,
      name: email,
      displayName: displayName || email.split('@')[0] || 'Learner',
    },
    pubKeyCredParams: [
      { alg: -7, type: 'public-key' },
      { alg: -257, type: 'public-key' },
    ],
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      userVerification: 'required',
      residentKey: 'preferred',
      requireResidentKey: false,
    },
    timeout: 60000,
    attestation: 'none',
  };

  let credential: PublicKeyCredential | null = null;
  try {
    const created = await navigator.credentials.create({
      publicKey: publicKeyCredentialCreationOptions,
    });
    credential = created instanceof PublicKeyCredential ? created : null;
  } catch (err: unknown) {
    const e = err as { name?: string; message?: string };
    if (e.name === 'NotAllowedError') {
      throw new Error(
        'Biometric setup was cancelled or no screen lock/fingerprint is enrolled on this device.'
      );
    }
    if (e.name === 'InvalidStateError') {
      throw new Error('This device already has a biometric passkey enrolled.');
    }
    throw new Error(e.message || 'Unable to access your device biometric sensor.');
  }

  if (!credential) {
    throw new Error('No biometric credential was created by this device.');
  }

  const rawIdBase64 = bufferToBase64Url(credential.rawId);
  const response = credential.response as AuthenticatorAttestationResponse;
  const clientDataJSONBase64 = bufferToBase64Url(response.clientDataJSON);
  const attestationObjectBase64 = bufferToBase64Url(response.attestationObject);

  const verifyRes = await fetch('/api/auth/webauthn/register-verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      credentialId: credential.id,
      rawId: rawIdBase64,
      clientDataJSON: clientDataJSONBase64,
      attestationObject: attestationObjectBase64,
      expectedChallenge: options.challenge,
      deviceLabel: getFriendlyDeviceLabel(),
    }),
  });

  if (!verifyRes.ok) {
    const errText = await verifyRes.text().catch(() => '');
    throw new Error(
      parseErrorMessage(errText, 'Failed to verify biometric credential with server.')
    );
  }

  const enrolledInfo: EnrolledBiometricInfo = {
    credentialId: credential.id,
    userId,
    email: email.trim().toLowerCase(),
    registeredAt: new Date().toISOString(),
    deviceLabel: getFriendlyDeviceLabel(),
  };
  localStorage.setItem(BIOMETRIC_DEVICE_KEY, JSON.stringify(enrolledInfo));

  return { ok: true, credentialId: credential.id };
}

/**
 * Authenticates using the phone's native fingerprint or face sensor.
 * Issues and returns a genuine Supabase session upon cryptographic verification.
 */
export async function authenticateWithBiometrics(params?: {
  email?: string;
}): Promise<{ session: Session; user: User }> {
  const avail = await checkBiometricAvailability(params?.email);
  if (!avail.isSupported || !avail.hasPlatformSensor) {
    throw new Error(
      'Biometric authentication is not supported on this device. Please sign in with your password.'
    );
  }

  const localEnrolled = getLocalEnrolledBiometric();
  const targetEmail = params?.email?.trim() || localEnrolled?.email;

  if (!targetEmail && !localEnrolled?.credentialId) {
    throw new Error('Enter your account email or sign in once with your password first.');
  }

  const optRes = await fetch('/api/auth/webauthn/login-options', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: targetEmail,
      credentialId: localEnrolled?.credentialId,
    }),
  });

  if (!optRes.ok) {
    const errText = await optRes.text().catch(() => '');
    if (optRes.status === 404) {
      clearLocalEnrolledBiometric();
    }
    throw new Error(
      parseErrorMessage(
        errText,
        'Biometric login is not enabled for this device. Please sign in with your password.'
      )
    );
  }

  const options = (await optRes.json()) as {
    challenge: string;
    credentialId?: string;
    rpId?: string;
  };
  const challengeBuffer = base64UrlToBuffer(options.challenge);

  const allowCredentials: PublicKeyCredentialDescriptor[] = [];
  if (options.credentialId) {
    allowCredentials.push({
      type: 'public-key',
      id: base64UrlToBuffer(options.credentialId),
      transports: ['internal'],
    });
  }

  const publicKeyCredentialRequestOptions: PublicKeyCredentialRequestOptions = {
    challenge: challengeBuffer,
    rpId: options.rpId || window.location.hostname,
    userVerification: 'required',
    allowCredentials: allowCredentials.length > 0 ? allowCredentials : undefined,
    timeout: 60000,
  };

  let assertion: PublicKeyCredential | null = null;
  try {
    const got = await navigator.credentials.get({
      publicKey: publicKeyCredentialRequestOptions,
    });
    assertion = got instanceof PublicKeyCredential ? got : null;
  } catch (err: unknown) {
    const e = err as { name?: string; message?: string };
    if (e.name === 'NotAllowedError') {
      throw new Error('Biometric sign-in was cancelled. You can retry or sign in with your password.');
    }
    if (e.name === 'InvalidStateError' || e.name === 'SecurityError') {
      throw new Error('Biometric passkey could not be used on this device. Please sign in with your password.');
    }
    throw new Error(
      e.message || 'Biometric authentication was not recognized. Please sign in with your password.'
    );
  }

  if (!assertion) {
    throw new Error('Biometric verification did not complete. Please sign in with your password.');
  }

  const rawIdBase64 = bufferToBase64Url(assertion.rawId);
  const response = assertion.response as AuthenticatorAssertionResponse;
  const clientDataJSONBase64 = bufferToBase64Url(response.clientDataJSON);
  const authenticatorDataBase64 = bufferToBase64Url(response.authenticatorData);
  const signatureBase64 = bufferToBase64Url(response.signature);

  const verifyRes = await fetch('/api/auth/webauthn/login-verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: targetEmail,
      credentialId: assertion.id,
      rawId: rawIdBase64,
      clientDataJSON: clientDataJSONBase64,
      authenticatorData: authenticatorDataBase64,
      signature: signatureBase64,
      expectedChallenge: options.challenge,
    }),
  });

  if (!verifyRes.ok) {
    const errText = await verifyRes.text().catch(() => '');
    if (verifyRes.status === 404) {
      clearLocalEnrolledBiometric();
    }
    throw new Error(
      parseErrorMessage(
        errText,
        'Biometric verification failed. Please sign in with your password.'
      )
    );
  }

  const authData = (await verifyRes.json()) as { session?: Session; user?: User };
  if (!authData.session || !authData.user) {
    throw new Error('Authentication server did not return a valid session.');
  }

  return { session: authData.session, user: authData.user };
}

/**
 * Removes the biometric credential for the current user and clears device storage.
 */
export async function removeBiometricCredential(params: {
  userId: string;
  accessToken?: string;
}): Promise<void> {
  const { userId, accessToken } = params;

  try {
    if (accessToken) {
      await fetch('/api/auth/webauthn/remove', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ userId }),
      });
    }
  } catch {
    // Continue and clean local state
  }

  clearLocalEnrolledBiometric();
}

function getFriendlyDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'This device';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'Android Device Biometrics';
  if (/iPhone|iPad/i.test(ua)) return 'Apple Face ID / Touch ID';
  if (/Mac/i.test(ua)) return 'Mac Touch ID';
  if (/Windows/i.test(ua)) return 'Windows Hello';
  return 'This Device';
}

export function isFirstLoginBiometricPromptDismissed(userId?: string): boolean {
  try {
    const key = userId ? `${BIOMETRIC_PROMPT_DISMISSED_KEY}_${userId}` : BIOMETRIC_PROMPT_DISMISSED_KEY;
    return localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
}

export function dismissFirstLoginBiometricPrompt(userId?: string): void {
  try {
    const key = userId ? `${BIOMETRIC_PROMPT_DISMISSED_KEY}_${userId}` : BIOMETRIC_PROMPT_DISMISSED_KEY;
    localStorage.setItem(key, 'true');
  } catch {
    // ignore
  }
}
