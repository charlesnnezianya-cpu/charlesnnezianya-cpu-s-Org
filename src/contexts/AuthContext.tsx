import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  fetchUserProfile,
  isSupabaseConfigured,
  requireSupabase,
  supabase,
  upsertUserProfile,
} from '../lib/supabase';
import {
  isBrowserOffline,
  isDirectTransportError,
  sanitizeUserErrorMessage,
} from '../lib/apiClient';
import type { UserProfile } from '../types/brainstine';

type WelcomeAuthEvent =
  | 'signup'
  | 'oauth_callback'
  | 'email_verified'
  | 'phone_verified'
  | 'email_linked_after_phone_signup'
  | 'session_check';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  loading: boolean;
  isConfigured: boolean;
  isPasswordRecovery: boolean;
  verificationError: string | null;
  clearPasswordRecovery: () => void;
  clearVerificationError: () => void;
  signUpWithEmail: (params: {
    email: string;
    password: string;
    displayName: string;
    phone?: string;
  }) => Promise<{ needsEmailVerification: boolean }>;
  signInWithEmail: (params: { email: string; password: string }) => Promise<void>;
  signUpWithPhone: (params: {
    email: string;
    phone: string;
    password: string;
    displayName: string;
  }) => Promise<{ needsEmailVerification: boolean }>;
  signInWithPhoneMagicLink: (params: { email: string }) => Promise<void>;
  resendVerificationEmail: (email: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  updateDisplayName: (displayName: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

export class AuthDisplayError extends Error {
  readonly isAuthDisplayError = true;
  readonly code?: string;
  readonly status?: number;

  constructor(message: string, opts?: { code?: string; status?: number }) {
    super(message);
    this.name = 'AuthDisplayError';
    this.code = opts?.code;
    this.status = opts?.status;
  }
}

interface AuthErrorLike {
  message?: string;
  code?: string;
  status?: number;
  name?: string;
}

function toAuthErrorLike(input: unknown): AuthErrorLike {
  if (input && typeof input === 'object') {
    const o = input as Record<string, unknown>;
    return {
      message: typeof o.message === 'string' ? o.message : input instanceof Error ? input.message : '',
      code: typeof o.code === 'string' ? o.code : undefined,
      status: typeof o.status === 'number' ? o.status : undefined,
      name: typeof o.name === 'string' ? o.name : undefined,
    };
  }
  return {
    message: typeof input === 'string' ? input : String(input ?? ''),
  };
}

function shouldUseAuthProxyFallback(errInput: unknown): boolean {
  if (isBrowserOffline()) return false;
  const err = toAuthErrorLike(errInput);
  if (err.name === 'AuthRetryableFetchError') return true;
  if (typeof err.status === 'number' && (err.status === 0 || err.status >= 500)) return true;
  return isDirectTransportError(errInput);
}

function formatFriendlyAuthError(rawInput: unknown, fallback: string): string {
  if (rawInput instanceof AuthDisplayError) {
    return rawInput.message;
  }

  const err = toAuthErrorLike(rawInput);
  const rawMessage = (err.message || '').trim();
  const code = (err.code || '').trim().toLowerCase();
  const status = err.status;
  const lower = `${code} ${rawMessage}`.toLowerCase();

  if (isBrowserOffline()) {
    return 'Network connection error. Please check your internet connection and try again.';
  }
  if (code === 'invalid_credentials' || lower.includes('invalid login credentials') || lower.includes('invalid_credentials')) {
    return 'Incorrect email or password. Please check your details and try again.';
  }
  if (code === 'email_not_confirmed' || lower.includes('email not confirmed')) {
    return 'Please verify your email address from your inbox before signing in.';
  }
  if (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    lower.includes('already registered') ||
    lower.includes('already exists')
  ) {
    return 'An account with these details already exists. Please sign in instead.';
  }
  if (code === 'user_banned') {
    return 'This account has been temporarily restricted. Please contact support for assistance.';
  }
  if (code === 'weak_password' || (lower.includes('password') && lower.includes('at least'))) {
    return rawMessage || 'Password must be at least 8 characters long.';
  }
  if (lower.includes('phone') && lower.includes('provider') && lower.includes('not enabled')) {
    return 'Phone sign-in is temporarily unavailable. Please sign in with email or Google.';
  }
  if (lower.includes('invalid phone number') || lower.includes('unable to validate phone')) {
    return 'Please enter a valid phone number including country code (e.g. +14155552671).';
  }
  if (
    code === 'otp_expired' ||
    lower.includes('token has expired') ||
    lower.includes('otp_expired') ||
    lower.includes('invalid token')
  ) {
    return 'That verification code or link is invalid or has expired. Please request a new one.';
  }
  if (
    status === 429 ||
    code === 'over_request_rate_limit' ||
    code === 'over_email_send_rate_limit' ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (err.name === 'AbortError' || lower.includes('timed out') || lower.includes('timeout')) {
    return 'Sign-in took too long to respond. Please try again.';
  }
  if (isDirectTransportError(rawInput) || (typeof status === 'number' && (status === 0 || status >= 500))) {
    return 'Unable to reach our sign-in server right now. Please try again in a moment.';
  }
  if (status === 401 || status === 403) {
    if (rawMessage && !rawMessage.toLowerCase().includes('html')) {
      return rawMessage;
    }
    return 'Incorrect email or password, or authentication credentials were not accepted. Please check your details and try again.';
  }
  const safe = sanitizeUserErrorMessage(rawMessage, 'sign in');
  return safe === "We couldn't sign you in right now. Please try again." ? fallback : safe;
}

function clearCorruptLocalAuthTokens(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore storage access errors
  }
}



function normalizePhoneE164(raw: string): string {
  const trimmed = raw.trim();
  const digitsAndPlus = trimmed.replace(/[^\d+]/g, '');
  if (digitsAndPlus.startsWith('+')) {
    return digitsAndPlus;
  }
  return `+${digitsAndPlus}`;
}

function isCandidateForWelcomeCheck(user: User, authEvent: WelcomeAuthEvent): boolean {
  if (!user.email || !user.email.includes('@')) {
    return false;
  }
  const nowMs = Date.now();
  const createdMs = user.created_at ? Date.parse(user.created_at) : NaN;
  const confirmedMs = Date.parse(user.email_confirmed_at || user.confirmed_at || '');
  const phoneConfirmedMs = user.phone_confirmed_at ? Date.parse(user.phone_confirmed_at) : NaN;

  if (Number.isFinite(createdMs) && nowMs - createdMs <= 30 * 60 * 1000) return true;
  if (Number.isFinite(confirmedMs) && nowMs - confirmedMs <= 30 * 60 * 1000) return true;
  if (authEvent === 'phone_verified' && Number.isFinite(phoneConfirmedMs) && nowMs - phoneConfirmedMs <= 30 * 60 * 1000) {
    return true;
  }
  if (authEvent === 'email_linked_after_phone_signup' && Number.isFinite(createdMs) && nowMs - createdMs <= 24 * 60 * 60 * 1000) {
    return true;
  }
  return false;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);
  const welcomeAttemptedKeysRef = useRef<Set<string>>(new Set());
  const profileSyncInFlightRef = useRef<Map<string, Promise<void>>>(new Map());

  const callAuthProxyFallback = async <T,>(
    endpoint: string,
    payload: Record<string, unknown>,
    fallbackMessage: string
  ): Promise<T> => {
    if (isBrowserOffline()) {
      throw new AuthDisplayError(
        'Network connection error. Please check your internet connection and try again.'
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (fetchErr: unknown) {
      if (fetchErr instanceof Error && fetchErr.name === 'AbortError') {
        throw new AuthDisplayError('Sign-in took too long to respond. Please try again.');
      }
      throw new AuthDisplayError(
        isBrowserOffline()
          ? 'Network connection error. Please check your internet connection and try again.'
          : 'Unable to reach our sign-in server right now. Please try again in a moment.'
      );
    } finally {
      clearTimeout(timer);
    }

    const bodyText = await res.text().catch(() => '');
    let parsed: Record<string, unknown> = {};
    if (bodyText.trim()) {
      try {
        parsed = JSON.parse(bodyText) as Record<string, unknown>;
      } catch {
        parsed = {};
      }
    }

    if (!res.ok) {
      const msg = formatFriendlyAuthError(
        {
          message: typeof parsed.error === 'string' ? parsed.error : bodyText,
          code: typeof parsed.code === 'string' ? parsed.code : undefined,
          status: res.status,
        },
        fallbackMessage
      );
      throw new AuthDisplayError(msg, {
        code: typeof parsed.code === 'string' ? parsed.code : undefined,
        status: res.status,
      });
    }

    return parsed as T;
  };

  const [verificationError, setVerificationError] = useState<string | null>(null);

  const resendVerificationEmail = async (email: string) => {
    const client = requireSupabase();
    if (isBrowserOffline()) {
      throw new AuthDisplayError(
        'Network connection error. Please check your internet connection and try again.'
      );
    }
    const trimmedEmail = email.trim();
    const redirectTo = window.location.origin;
    const fallbackMsg = 'We could not resend the verification email. Please try again.';

    let directError: unknown = null;
    try {
      const result = await client.auth.resend({
        type: 'signup',
        email: trimmedEmail,
        options: {
          emailRedirectTo: redirectTo,
        },
      });
      directError = result.error;
    } catch (caught: unknown) {
      directError = caught;
    }

    if (directError && !shouldUseAuthProxyFallback(directError)) {
      throw new AuthDisplayError(formatFriendlyAuthError(directError, fallbackMsg));
    }

    if (directError && shouldUseAuthProxyFallback(directError)) {
      await callAuthProxyFallback(
        '/api/auth/resend',
        { email: trimmedEmail, redirectTo },
        fallbackMsg
      );
    }
  };

  const triggerWelcomeEmailNonBlocking = (
    activeSession: Session | null | undefined,
    authEvent: WelcomeAuthEvent
  ) => {
    const authUser = activeSession?.user;
    const accessToken = activeSession?.access_token;
    if (!authUser || !accessToken) return;
    if (!isCandidateForWelcomeCheck(authUser, authEvent)) return;

    const dedupeKey = `${authUser.id}:${(authUser.email || '').trim().toLowerCase()}`;
    if (welcomeAttemptedKeysRef.current.has(dedupeKey)) {
      return;
    }
    welcomeAttemptedKeysRef.current.add(dedupeKey);

    // Fire-and-forget asynchronous call so signup / sign-in flows never block or fail
    fetch('/api/auth/welcome-email', {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ authEvent }),
    }).catch(() => {
      // Do not surface background welcome email network errors to the user
    });
  };

  const loadOrCreateProfile = async (
    authUser: User,
    activeSession?: Session | null,
    authEvent: WelcomeAuthEvent = 'session_check'
  ) => {
    if (activeSession) {
      triggerWelcomeEmailNonBlocking(activeSession, authEvent);
    }

    const existingPromise = profileSyncInFlightRef.current.get(authUser.id);
    if (existingPromise) {
      return existingPromise;
    }

    const runSync = (async () => {
      try {
        const existing = await fetchUserProfile(authUser.id);
        if (existing) {
          setProfile(existing);
          return;
        }
        const fallbackName =
          (authUser.user_metadata?.display_name as string | undefined) ||
          (authUser.user_metadata?.full_name as string | undefined) ||
          (authUser.user_metadata?.name as string | undefined) ||
          authUser.email?.split('@')[0] ||
          'Learner';

        const created = await upsertUserProfile({
          id: authUser.id,
          email: authUser.email || '',
          phone: authUser.phone || (authUser.user_metadata?.phone as string | undefined) || null,
          display_name: fallbackName,
        });
        setProfile(created);
      } catch (err) {
        console.warn('Profile sync warning:', err);
        const fallbackName =
          (authUser.user_metadata?.display_name as string | undefined) ||
          (authUser.user_metadata?.full_name as string | undefined) ||
          (authUser.user_metadata?.name as string | undefined) ||
          authUser.email?.split('@')[0] ||
          'Learner';
        setProfile({
          id: authUser.id,
          email: authUser.email || '',
          phone: authUser.phone || null,
          display_name: fallbackName,
        });
      } finally {
        profileSyncInFlightRef.current.delete(authUser.id);
      }
    })();

    profileSyncInFlightRef.current.set(authUser.id, runSync);
    return runSync;
  };

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;
    const safetyTimer = setTimeout(() => {
      if (mounted) {
        setLoading(false);
      }
    }, 6000);

    const runAuthInit = async () => {
      const client = requireSupabase();
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const hashRaw = window.location.hash.startsWith('#')
          ? window.location.hash.slice(1)
          : window.location.hash;
        const hashParams = new URLSearchParams(hashRaw);

        const tokenHash = searchParams.get('token_hash') || hashParams.get('token_hash');
        const typeParam = searchParams.get('type') || hashParams.get('type');
        const code = searchParams.get('code') || hashParams.get('code');

        if (tokenHash && typeParam) {
          const { data, error } = await client.auth.verifyOtp({
            token_hash: tokenHash,
            type: typeParam as any,
          });

          for (const key of ['token_hash', 'type', 'code', 'error', 'error_code', 'error_description']) {
            searchParams.delete(key);
            hashParams.delete(key);
          }
          const nextSearch = searchParams.toString();
          const nextHash = hashParams.toString();
          const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${nextHash ? `#${nextHash}` : ''}`;
          window.history.replaceState(null, '', cleanUrl);

          if (error) {
            setVerificationError(
              'That email verification link has expired or is invalid. Please request a new verification link below.'
            );
          } else if (data?.session) {
            setSession(data.session);
            setUser(data.session.user);
            if (typeParam === 'recovery') {
              setIsPasswordRecovery(true);
            } else {
              await loadOrCreateProfile(data.session.user, data.session, 'email_verified');
            }
          }
        } else if (code) {
          const { data, error } = await client.auth.exchangeCodeForSession(code);
          searchParams.delete('code');
          const cleanUrl = `${window.location.pathname}${searchParams.toString() ? `?${searchParams.toString()}` : ''}${hashRaw ? `#${hashRaw}` : ''}`;
          window.history.replaceState(null, '', cleanUrl);

          if (error) {
            setVerificationError('Sign-in link verification failed. Please request a new link.');
          } else if (data?.session) {
            setSession(data.session);
            setUser(data.session.user);
            await loadOrCreateProfile(data.session.user, data.session, 'email_verified');
          }
        }
      } catch (err) {
        console.warn('Verification parsing exception:', err);
      }

      client.auth
        .getSession()
        .then(({ data, error }) => {
          if (!mounted) return;
          if (error) {
            const errMsg = (error.message || '').toLowerCase();
            if (
              errMsg.includes('refresh_token') ||
              errMsg.includes('invalid refresh token') ||
              errMsg.includes('session_not_found')
            ) {
              clearCorruptLocalAuthTokens();
            }
            setSession(null);
            setUser(null);
            setProfile(null);
            clearTimeout(safetyTimer);
            setLoading(false);
            return;
          }
          if (!session && data.session) {
            setSession(data.session ?? null);
            setUser(data.session?.user ?? null);
          }
          if (data.session?.user) {
            const initialEvent: WelcomeAuthEvent = 'session_check';
            loadOrCreateProfile(data.session.user, data.session, initialEvent).finally(() => {
              if (mounted) {
                clearTimeout(safetyTimer);
                setLoading(false);
              }
            });
          } else {
            clearTimeout(safetyTimer);
            setLoading(false);
          }
        })
        .catch(() => {
          if (mounted) {
            clearTimeout(safetyTimer);
            setLoading(false);
          }
        });
    };

    void runAuthInit();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
      setSession(nextSession ?? null);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        const welcomeEvent: WelcomeAuthEvent =
          event === 'USER_UPDATED' && nextSession.user.phone && nextSession.user.email
            ? 'email_linked_after_phone_signup'
            : event === 'SIGNED_IN'
              ? 'email_verified'
              : 'session_check';
        loadOrCreateProfile(nextSession.user, nextSession, welcomeEvent);
      } else {
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      clearTimeout(safetyTimer);
      subscription.unsubscribe();
    };
  }, []);

  const signUpWithEmail = async ({
    email,
    password,
    displayName,
    phone,
  }: {
    email: string;
    password: string;
    displayName: string;
    phone?: string;
  }) => {
    const client = requireSupabase();
    if (isBrowserOffline()) {
      throw new AuthDisplayError(
        'Network connection error. Please check your internet connection and try again.'
      );
    }

    const redirectTo = window.location.origin;
    const trimmedEmail = email.trim();
    const trimmedName = displayName.trim();
    const fallbackMsg = 'We could not create your account right now. Please try again.';

    // 1. Primary: Use backend /api/auth/signup which creates confirmed user without rate limit or email lockouts
    try {
      const proxied = await callAuthProxyFallback<{
        user?: User | null;
        session?: { access_token?: string; refresh_token?: string } | null;
      }>(
        '/api/auth/signup',
        {
          email: trimmedEmail,
          password,
          displayName: trimmedName,
          phone: phone || undefined,
          redirectTo,
        },
        fallbackMsg
      );

      if (
        proxied.user &&
        Array.isArray(proxied.user.identities) &&
        proxied.user.identities.length === 0
      ) {
        throw new AuthDisplayError(
          'An account with this email already exists. Please sign in instead.'
        );
      }

      if (proxied.session?.access_token && proxied.session?.refresh_token) {
        const { data: setSessData, error: setSessErr } = await client.auth.setSession({
          access_token: proxied.session.access_token,
          refresh_token: proxied.session.refresh_token,
        });
        if (setSessErr) {
          throw new AuthDisplayError(formatFriendlyAuthError(setSessErr, fallbackMsg));
        }
        const activeUser = setSessData.session?.user ?? setSessData.user ?? proxied.user ?? null;
        if (activeUser && setSessData.session) {
          setSession(setSessData.session);
          setUser(activeUser);
          await loadOrCreateProfile(activeUser, setSessData.session, 'signup');
          return { needsEmailVerification: false };
        }
      }

      // If user was created but session tokens were not in response, sign in immediately with credentials
      try {
        const directLogin = await client.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (directLogin.data.session?.user) {
          setSession(directLogin.data.session);
          setUser(directLogin.data.session.user);
          await loadOrCreateProfile(directLogin.data.session.user, directLogin.data.session, 'signup');
          return { needsEmailVerification: false };
        }
      } catch {
        // Continue
      }

      if (proxied.user) {
        return { needsEmailVerification: false };
      }
    } catch (proxyErr: unknown) {
      if (proxyErr instanceof AuthDisplayError) {
        throw proxyErr;
      }
      // If server route is unreachable, fall back to direct Supabase client signUp
    }

    // 2. Direct Supabase client fallback
    let directData: { user: User | null; session: Session | null } | null = null;
    let directError: unknown = null;
    try {
      const result = await client.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            display_name: trimmedName,
            phone: phone || null,
          },
        },
      });
      directData = result.data;
      directError = result.error;
    } catch (caught: unknown) {
      directError = caught;
    }

    if (directError) {
      throw new AuthDisplayError(formatFriendlyAuthError(directError, fallbackMsg));
    }

    if (
      directData?.user &&
      Array.isArray(directData.user.identities) &&
      directData.user.identities.length === 0
    ) {
      throw new AuthDisplayError(
        'An account with this email already exists. Please sign in instead.'
      );
    }

    if (directData?.session?.user) {
      setSession(directData.session);
      setUser(directData.session.user);
      await loadOrCreateProfile(directData.session.user, directData.session, 'signup');
      return { needsEmailVerification: false };
    }

    // Attempt direct sign in if session was not attached
    try {
      const directLogin = await client.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });
      if (directLogin.data.session?.user) {
        setSession(directLogin.data.session);
        setUser(directLogin.data.session.user);
        await loadOrCreateProfile(directLogin.data.session.user, directLogin.data.session, 'signup');
        return { needsEmailVerification: false };
      }
    } catch {
      // Continue
    }

    return { needsEmailVerification: false };
  };

  const signInWithEmail = async ({
    email,
    password,
  }: {
    email: string;
    password: string;
  }) => {
    const client = requireSupabase();
    if (isBrowserOffline()) {
      throw new AuthDisplayError(
        'Network connection error. Please check your internet connection and try again.'
      );
    }

    const trimmedEmail = email.trim();
    const fallbackMsg = 'We could not sign you in right now. Please try again.';

    let directData: { user: User | null; session: Session | null } | null = null;
    let directError: unknown = null;
    try {
      const result = await client.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });
      directData = result.data;
      directError = result.error;
    } catch (caught: unknown) {
      directError = caught;
    }

    // If direct login fails (e.g. unconfirmed email, proxy needed, or rate limit), try /api/auth/signin proxy
    if (directError) {
      try {
        const proxied = await callAuthProxyFallback<{
          session?: { access_token?: string; refresh_token?: string } | null;
          user?: User | null;
        }>(
          '/api/auth/signin',
          { email: trimmedEmail, password },
          fallbackMsg
        );

        if (proxied.session?.access_token && proxied.session?.refresh_token) {
          const { data: setSessData, error: setSessErr } = await client.auth.setSession({
            access_token: proxied.session.access_token,
            refresh_token: proxied.session.refresh_token,
          });
          if (setSessErr) {
            throw new AuthDisplayError(formatFriendlyAuthError(setSessErr, fallbackMsg));
          }
          const activeUser = setSessData.session?.user ?? setSessData.user ?? proxied.user ?? null;
          if (setSessData.session) {
            setSession(setSessData.session);
          }
          if (activeUser) {
            setUser(activeUser);
            await loadOrCreateProfile(activeUser, setSessData.session, 'session_check');
          }
          return;
        }
      } catch (proxyErr) {
        if (proxyErr instanceof AuthDisplayError) {
          throw proxyErr;
        }
      }

      throw new AuthDisplayError(formatFriendlyAuthError(directError, fallbackMsg));
    }

    if (directData?.user) {
      if (directData.session) {
        setSession(directData.session);
      }
      setUser(directData.user);
      await loadOrCreateProfile(directData.user, directData.session, 'session_check');
    }
  };

  const signUpWithPhone = async ({
    email,
    phone,
    password,
    displayName,
  }: {
    email: string;
    phone: string;
    password: string;
    displayName: string;
  }) => {
    const client = requireSupabase();
    if (isBrowserOffline()) {
      throw new AuthDisplayError(
        'Network connection error. Please check your internet connection and try again.'
      );
    }

    const redirectTo = window.location.origin;
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();
    const trimmedName = displayName.trim();
    const fallbackMsg = 'We could not create your account right now. Please try again.';

    let directData: { user: User | null; session: Session | null } | null = null;
    let directError: unknown = null;
    try {
      const result = await client.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            display_name: trimmedName,
            phone: trimmedPhone,
          },
        },
      });
      directData = result.data;
      directError = result.error;
    } catch (caught: unknown) {
      directError = caught;
    }

    if (directError && !shouldUseAuthProxyFallback(directError)) {
      throw new AuthDisplayError(formatFriendlyAuthError(directError, fallbackMsg));
    }

    if (directError && shouldUseAuthProxyFallback(directError)) {
      const proxied = await callAuthProxyFallback<{
        user?: User | null;
        session?: { access_token?: string; refresh_token?: string } | null;
      }>(
        '/api/auth/signup',
        {
          email: trimmedEmail,
          phone: trimmedPhone,
          password,
          displayName: trimmedName,
          redirectTo,
        },
        fallbackMsg
      );

      if (
        proxied.user &&
        Array.isArray(proxied.user.identities) &&
        proxied.user.identities.length === 0
      ) {
        throw new AuthDisplayError(
          'An account with this email already exists. Please sign in instead.'
        );
      }

      if (proxied.session?.access_token && proxied.session?.refresh_token) {
        const { data: setSessData, error: setSessErr } = await client.auth.setSession({
          access_token: proxied.session.access_token,
          refresh_token: proxied.session.refresh_token,
        });
        if (setSessErr) {
          throw new AuthDisplayError(formatFriendlyAuthError(setSessErr, fallbackMsg));
        }
        const activeUser = setSessData.session?.user ?? setSessData.user ?? proxied.user ?? null;
        if (activeUser && setSessData.session) {
          setSession(setSessData.session);
          setUser(activeUser);
          await loadOrCreateProfile(activeUser, setSessData.session, 'signup');
          return { needsEmailVerification: false };
        }
      }

      return { needsEmailVerification: true };
    }

    if (
      directData?.user &&
      Array.isArray(directData.user.identities) &&
      directData.user.identities.length === 0
    ) {
      throw new AuthDisplayError(
        'An account with this email already exists. Please sign in instead.'
      );
    }

    if (directData?.session?.user) {
      await loadOrCreateProfile(directData.session.user, directData.session, 'signup');
      return { needsEmailVerification: false };
    }

    return { needsEmailVerification: true };
  };

  const signInWithPhoneMagicLink = async ({ email }: { email: string }) => {
    const client = requireSupabase();
    if (isBrowserOffline()) {
      throw new AuthDisplayError(
        'Network connection error. Please check your internet connection and try again.'
      );
    }

    const redirectTo = window.location.origin;
    const trimmedEmail = email.trim();
    const fallbackMsg =
      'We could not send the sign-in magic link. Please check your email address and try again.';

    let directError: unknown = null;
    try {
      const result = await client.auth.signInWithOtp({
        email: trimmedEmail,
        options: {
          emailRedirectTo: redirectTo,
        },
      });
      directError = result.error;
    } catch (caught: unknown) {
      directError = caught;
    }

    if (directError && !shouldUseAuthProxyFallback(directError)) {
      throw new AuthDisplayError(formatFriendlyAuthError(directError, fallbackMsg));
    }

    if (directError && shouldUseAuthProxyFallback(directError)) {
      await callAuthProxyFallback(
        '/api/auth/magic-link',
        { email: trimmedEmail, redirectTo },
        fallbackMsg
      );
    }
  };



  const requestPasswordReset = async (email: string) => {
    const client = requireSupabase();
    if (isBrowserOffline()) {
      throw new AuthDisplayError(
        'Network connection error. Please check your internet connection and try again.'
      );
    }
    const trimmedEmail = email.trim();
    const redirectTo = window.location.origin;
    const fallbackMsg = 'We could not send the password reset email. Please try again.';

    let directError: unknown = null;
    try {
      const result = await client.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo,
      });
      directError = result.error;
    } catch (caught: unknown) {
      directError = caught;
    }

    if (directError && !shouldUseAuthProxyFallback(directError)) {
      throw new AuthDisplayError(formatFriendlyAuthError(directError, fallbackMsg));
    }

    if (directError && shouldUseAuthProxyFallback(directError)) {
      await callAuthProxyFallback(
        '/api/auth/reset-password',
        { email: trimmedEmail, redirectTo },
        fallbackMsg
      );
    }
  };

  const updatePassword = async (newPassword: string) => {
    const client = requireSupabase();
    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) {
      throw new AuthDisplayError(
        formatFriendlyAuthError(error, 'We could not update your password right now. Please try again.')
      );
    }
    setIsPasswordRecovery(false);
  };

  const updateDisplayName = async (displayName: string) => {
    const client = requireSupabase();
    if (!user) throw new Error('You must be signed in to update your profile.');
    const trimmed = displayName.trim();
    if (!trimmed) throw new Error('Display name cannot be empty.');

    const { error: authErr } = await client.auth.updateUser({
      data: { display_name: trimmed },
    });
    if (authErr) {
      throw new AuthDisplayError(
        formatFriendlyAuthError(authErr, 'We could not update your profile right now. Please try again.')
      );
    }

    const updated = await upsertUserProfile({
      id: user.id,
      email: user.email || '',
      display_name: trimmed,
    });
    setProfile(updated);
  };

  const signOut = async () => {
    const client = requireSupabase();
    const { error } = await client.auth.signOut();
    if (error) {
      clearCorruptLocalAuthTokens();
    }
    setSession(null);
    setUser(null);
    setProfile(null);
  };

  const refreshProfile = async () => {
    if (user) {
      await loadOrCreateProfile(user, session, 'session_check');
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        loading,
        isConfigured: isSupabaseConfigured,
        isPasswordRecovery,
        verificationError,
        clearPasswordRecovery: () => setIsPasswordRecovery(false),
        clearVerificationError: () => setVerificationError(null),
        signUpWithEmail,
        signInWithEmail,
        signUpWithPhone,
        signInWithPhoneMagicLink,
        resendVerificationEmail,
        requestPasswordReset,
        updatePassword,
        updateDisplayName,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
