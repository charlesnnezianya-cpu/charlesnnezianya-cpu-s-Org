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
}

export interface EnrolledBiometricInfo {
  credentialId: string;
  userId: string;
  email: string;
  registeredAt: string;
  deviceLabel: string;
}

/**
 * Encodes Uint8Array or ArrayBuffer to base64url string.
 */
export function bufferToBase64Url(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Decodes base64url string to Uint8Array.
 */
export function base64UrlToBuffer(base64url: string): Uint8Array {
  let base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Checks whether this device and browser support real platform biometric authentication.
 */
export async function checkBiometricAvailability(): Promise<BiometricAvailability> {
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
      hasPlatformSensor = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
  } catch {
    hasPlatformSensor = false;
  }

  const enrolled = getLocalEnrolledBiometric();

  return {
    isSupported: true,
    hasPlatformSensor,
    isEnrolledOnDevice: Boolean(enrolled?.credentialId),
    enrolledEmail: enrolled?.email,
    enrolledUserId: enrolled?.userId,
    credentialId: enrolled?.credentialId,
  };
}

/**
 * Retrieves the locally enrolled biometric metadata for this browser.
 */
export function getLocalEnrolledBiometric(): EnrolledBiometricInfo | null {
  try {
    const raw = localStorage.getItem(BIOMETRIC_DEVICE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as EnrolledBiometricInfo;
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

  // 1. Fetch registration challenge options from backend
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
    throw new Error(errText || 'Unable to initialize biometric registration on server.');
  }

  const options = await optRes.json();
  const challengeBuffer = base64UrlToBuffer(options.challenge);
  const userBuffer = base64UrlToBuffer(options.user.id);

  const publicKeyCredentialCreationOptions: PublicKeyCredentialCreationOptions = {
    challenge: challengeBuffer,
    rp: {
      name: 'Brainstine',
      id: window.location.hostname,
    },
    user: {
      id: userBuffer,
      name: email,
      displayName: displayName || email.split('@')[0] || 'Learner',
    },
    pubKeyCredParams: [
      { alg: -7, type: 'public-key' },   // ES256
      { alg: -257, type: 'public-key' }, // RS256
    ],
    authenticatorSelection: {
      authenticatorAttachment: 'platform', // Guarantees built-in device biometrics (fingerprint/face)
      userVerification: 'required',        // Demands real user verification via phone sensor
      requireResidentKey: false,
    },
    timeout: 60000,
    attestation: 'none',
  };

  // 2. Invoke the native phone system prompt!
  let credential: any = null;
  try {
    credential = await navigator.credentials.create({
      publicKey: publicKeyCredentialCreationOptions,
    });
  } catch (err: any) {
    if (err.name === 'NotAllowedError') {
      throw new Error('Biometric setup was cancelled or timed out.');
    }
    if (err.name === 'InvalidStateError') {
      throw new Error('This device biometric credential is already registered.');
    }
    throw new Error(err.message || 'Biometric hardware sensor error.');
  }

  if (!credential) {
    throw new Error('No biometric credential was created by device.');
  }

  // 3. Serialize credential response to send to verification endpoint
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
      deviceLabel: navigator.userAgent.slice(0, 120),
    }),
  });

  if (!verifyRes.ok) {
    const errBody = await verifyRes.json().catch(() => ({}));
    throw new Error(errBody.error || 'Failed to verify biometric credential with server.');
  }

  // 4. Save local enrolled state
  const enrolledInfo: EnrolledBiometricInfo = {
    credentialId: credential.id,
    userId,
    email,
    registeredAt: new Date().toISOString(),
    deviceLabel: navigator.userAgent.slice(0, 80),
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
  const localEnrolled = getLocalEnrolledBiometric();
  const targetEmail = params?.email?.trim() || localEnrolled?.email;

  if (!targetEmail) {
    throw new Error('No registered account found for biometric login on this device.');
  }

  // 1. Fetch authentication challenge from backend
  const optRes = await fetch('/api/auth/webauthn/login-options', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: targetEmail,
      credentialId: localEnrolled?.credentialId,
    }),
  });

  if (!optRes.ok) {
    const errBody = await optRes.json().catch(() => ({}));
    throw new Error(
      errBody.error || 'Biometric authentication is not configured for this account. Please use password.'
    );
  }

  const options = await optRes.json();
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
    rpId: window.location.hostname,
    userVerification: 'required', // Demands real fingerprint or face match
    allowCredentials: allowCredentials.length > 0 ? allowCredentials : undefined,
    timeout: 60000,
  };

  // 2. Invoke the phone's system biometric prompt!
  let assertion: any = null;
  try {
    assertion = await navigator.credentials.get({
      publicKey: publicKeyCredentialRequestOptions,
    });
  } catch (err: any) {
    if (err.name === 'NotAllowedError') {
      throw new Error('Biometric authentication was cancelled.');
    }
    throw new Error(err.message || 'Biometric authentication was not recognized. Please use password.');
  }

  if (!assertion) {
    throw new Error('Biometric verification failed.');
  }

  // 3. Serialize assertion response
  const rawIdBase64 = bufferToBase64Url(assertion.rawId);
  const response = assertion.response as AuthenticatorAssertionResponse;
  const clientDataJSONBase64 = bufferToBase64Url(response.clientDataJSON);
  const authenticatorDataBase64 = bufferToBase64Url(response.authenticatorData);
  const signatureBase64 = bufferToBase64Url(response.signature);

  // 4. Send signature to backend to verify and mint authentic Supabase session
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
    const errBody = await verifyRes.json().catch(() => ({}));
    throw new Error(errBody.error || 'Biometric signature could not be verified.');
  }

  const authData = await verifyRes.json();
  if (!authData.session || !authData.user) {
    throw new Error('Authentication server did not return a valid session.');
  }

  return authData as { session: Session; user: User };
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

  localStorage.removeItem(BIOMETRIC_DEVICE_KEY);
}

/**
 * Checks if the user dismissed the first-login biometric prompt.
 */
export function isFirstLoginBiometricPromptDismissed(): boolean {
  try {
    return localStorage.getItem(BIOMETRIC_PROMPT_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * Dismisses the first-login biometric prompt so the user isn't pestered.
 */
export function dismissFirstLoginBiometricPrompt(): void {
  try {
    localStorage.setItem(BIOMETRIC_PROMPT_DISMISSED_KEY, 'true');
  } catch {
    // ignore
  }
}
