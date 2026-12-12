import React, { useState, useRef, useEffect } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  Mail,
  Phone,
  Search,
  User,
  X,
} from 'lucide-react';
import { AuthDisplayError, useAuth } from '../contexts/AuthContext';
import { isBrowserOffline, sanitizeUserErrorMessage } from '../lib/apiClient';
import { checkBiometricAvailability, type BiometricAvailability } from '../lib/biometrics';
import { BrandLogo } from './BrandLogo';
import { getAllCountries, validateAndFormatInternationalPhone, type CountryOption } from '../lib/phoneUtils';

export type AuthModalMode = 'signin' | 'signup' | 'forgot' | 'recovery';

interface AuthModalProps {
  isOpen: boolean;
  initialMode: AuthModalMode;
  onClose: () => void;
}

const REMEMBERED_EMAIL_KEY = 'brainstine_remembered_email';
const REMEMBERED_NAME_KEY = 'brainstine_remembered_name';

export function AuthModal({ isOpen, initialMode, onClose }: AuthModalProps) {
  const {
    isConfigured,
    signInWithEmail,
    signInWithBiometrics,
    signUpWithEmail,
    requestPasswordReset,
    updatePassword,
    clearPasswordRecovery,
  } = useAuth();

  const countries = getAllCountries();
  const [selectedCountry, setSelectedCountry] = useState<CountryOption>(
    countries.find((c) => c.code === 'US') || countries[0]
  );
  const [countrySearchQuery, setCountrySearchQuery] = useState('');
  const [showCountryDropdown, setShowCountryDropdown] = useState(false);
  const countryDropdownRef = useRef<HTMLDivElement>(null);

  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [rememberedEmail, setRememberedEmail] = useState<string | null>(null);
  const [rememberedName, setRememberedName] = useState<string | null>(null);
  const [useExplicitEmail, setUseExplicitEmail] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [nationalPhone, setNationalPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [biometricSubmitting, setBiometricSubmitting] = useState(false);
  const [biometricAvailability, setBiometricAvailability] = useState<BiometricAvailability | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);
  const [recoveryComplete, setRecoveryComplete] = useState(false);
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      const storedEmail = localStorage.getItem(REMEMBERED_EMAIL_KEY);
      const storedName = localStorage.getItem(REMEMBERED_NAME_KEY);
      setRememberedEmail(storedEmail);
      setRememberedName(storedName);
      if (storedEmail && initialMode === 'signin') {
        setEmail(storedEmail);
        setUseExplicitEmail(false);
      } else {
        setUseExplicitEmail(true);
      }
    }
  }, [isOpen, initialMode]);

  const formatModalAuthError = (err: unknown): string => {
    if (err instanceof AuthDisplayError) {
      return err.message;
    }
    return sanitizeUserErrorMessage(err, 'sign in');
  };

  useEffect(() => {
    submitLockRef.current = false;
    setSubmitting(false);
    setBiometricSubmitting(false);
    setMode(initialMode);
    setErrorMsg(null);
    setResetSentTo(null);
    setRecoveryComplete(false);
    setNationalPhone('');
    setPassword('');
    setConfirmPassword('');
  }, [initialMode, isOpen]);

  useEffect(() => {
    if (!isOpen || mode !== 'signin') return;
    let active = true;
    const targetEmail =
      rememberedEmail && !useExplicitEmail ? rememberedEmail : email.trim();
    checkBiometricAvailability(targetEmail || undefined)
      .then((avail) => {
        if (active) setBiometricAvailability(avail);
      })
      .catch(() => {
        if (active) setBiometricAvailability(null);
      });
    return () => {
      active = false;
    };
  }, [isOpen, mode, rememberedEmail, useExplicitEmail, email]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (mode === 'recovery') {
          clearPasswordRecovery();
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, mode, clearPasswordRecovery, onClose]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (countryDropdownRef.current && !countryDropdownRef.current.contains(e.target as Node)) {
        setShowCountryDropdown(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  if (!isOpen) return null;

  const switchMode = (next: AuthModalMode) => {
    submitLockRef.current = false;
    setMode(next);
    setErrorMsg(null);
    setResetSentTo(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;
    setErrorMsg(null);

    if (!isConfigured) {
      setErrorMsg('Account sign-in is temporarily unavailable. Please try again shortly.');
      return;
    }
    if (isBrowserOffline()) {
      setErrorMsg('Network connection error. Please check your internet connection and try again.');
      return;
    }

    const activeEmail =
      mode === 'signup'
        ? email.trim()
        : rememberedEmail && !useExplicitEmail
        ? rememberedEmail
        : email.trim();

    if (mode === 'signup') {
      if (!displayName.trim() || displayName.trim().length < 2) {
        setErrorMsg('Please enter your full name (at least 2 characters).');
        return;
      }
      if (!activeEmail || !activeEmail.includes('@')) {
        setErrorMsg('Please enter a valid email address.');
        return;
      }
      const phoneValidation = validateAndFormatInternationalPhone(nationalPhone, selectedCountry.code);
      if (!phoneValidation.isValid || !phoneValidation.e164) {
        setErrorMsg(phoneValidation.error || 'Please enter a valid phone number with country code.');
        return;
      }
      if (password.length < 8) {
        setErrorMsg('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match. Please verify both fields.');
        return;
      }
    }

    if (mode === 'signin') {
      if (!activeEmail || !activeEmail.includes('@')) {
        setErrorMsg('Please enter a valid email address.');
        return;
      }
      if (!password) {
        setErrorMsg('Please enter your password.');
        return;
      }
    }

    if (mode === 'forgot') {
      if (!activeEmail || !activeEmail.includes('@')) {
        setErrorMsg('Please enter your account email address.');
        return;
      }
    }

    if (mode === 'recovery') {
      if (password.length < 8) {
        setErrorMsg('New password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match. Please verify both fields.');
        return;
      }
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail({ email: activeEmail, password });
        localStorage.setItem(REMEMBERED_EMAIL_KEY, activeEmail);
        onClose();
      } else if (mode === 'signup') {
        const phoneValidation = validateAndFormatInternationalPhone(nationalPhone, selectedCountry.code);
        await signUpWithEmail({
          email: activeEmail,
          password,
          displayName: displayName.trim(),
          phone: phoneValidation.e164 || undefined,
        });
        localStorage.setItem(REMEMBERED_EMAIL_KEY, activeEmail);
        localStorage.setItem(REMEMBERED_NAME_KEY, displayName.trim());
        onClose();
      } else if (mode === 'forgot') {
        await requestPasswordReset(activeEmail);
        setResetSentTo(activeEmail);
      } else if (mode === 'recovery') {
        await updatePassword(password);
        setRecoveryComplete(true);
      }
    } catch (err: unknown) {
      setErrorMsg(formatModalAuthError(err));
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleBiometricSignIn = async () => {
    if (submitLockRef.current || submitting || biometricSubmitting) return;
    setErrorMsg(null);

    if (!isConfigured) {
      setErrorMsg('Account sign-in is temporarily unavailable. Please try again shortly.');
      return;
    }
    if (isBrowserOffline()) {
      setErrorMsg('Network connection error. Please check your internet connection and try again.');
      return;
    }

    const activeEmail =
      rememberedEmail && !useExplicitEmail
        ? rememberedEmail
        : email.trim() || biometricAvailability?.enrolledEmail || '';

    submitLockRef.current = true;
    setBiometricSubmitting(true);
    try {
      await signInWithBiometrics(activeEmail || undefined);
      if (activeEmail) {
        localStorage.setItem(REMEMBERED_EMAIL_KEY, activeEmail);
      }
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : formatModalAuthError(err));
      const refreshed = await checkBiometricAvailability(activeEmail || undefined).catch(() => null);
      if (refreshed) setBiometricAvailability(refreshed);
    } finally {
      submitLockRef.current = false;
      setBiometricSubmitting(false);
    }
  };

  const handleClose = () => {
    if (mode === 'recovery') {
      clearPasswordRecovery();
    }
    onClose();
  };

  const filteredCountries = countries.filter(
    (c) =>
      c.name.toLowerCase().includes(countrySearchQuery.toLowerCase()) ||
      c.dialCode.includes(countrySearchQuery) ||
      c.code.toLowerCase().includes(countrySearchQuery.toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-[#0D162B] sm:p-8">
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close authentication modal"
          className="absolute top-3.5 right-3.5 inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 select-none sm:top-4 sm:right-4 sm:h-9 sm:w-9 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="mb-6">
          <BrandLogo size="sm" />
          <h2
            id="auth-modal-title"
            className="mt-4 font-display text-2xl font-bold tracking-tight text-slate-900 select-none dark:text-white"
          >
            {mode === 'signin' && (rememberedEmail && !useExplicitEmail ? `Welcome back${rememberedName ? `, ${rememberedName}` : ''}` : 'Sign in to Brainstine')}
            {mode === 'signup' && 'Create your student account'}
            {mode === 'forgot' && 'Reset your password'}
            {mode === 'recovery' && 'Set a new password'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            {mode === 'signin' && (rememberedEmail && !useExplicitEmail ? `Continue as ${rememberedEmail}` : 'Access your saved summaries, uploaded materials, and study history.')}
            {mode === 'signup' && 'Personalize your workspace and sync your academic notes securely.'}
            {mode === 'forgot' && 'Enter your account email and we will send a recovery link.'}
            {mode === 'recovery' && 'Choose a strong password for your Brainstine account.'}
          </p>
        </div>

        {!isConfigured && (
          <div className="mb-5 border-l-2 border-amber-500 pl-3.5 py-1 text-xs text-amber-800 dark:border-amber-400 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="font-semibold select-none">Sign-In Temporarily Unavailable</p>
                <p className="leading-relaxed">
                  Account sign-in and cloud library sync are temporarily unavailable right now.
                  Please try again shortly.
                </p>
              </div>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2 border-l-2 border-red-500 pl-3.5 py-1 text-sm text-red-700 dark:border-red-400 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {resetSentTo ? (
          <div className="space-y-4 rounded-xl border border-blue-200 bg-blue-50 p-5 dark:border-blue-900/60 dark:bg-blue-950/30">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <div>
                <h3 className="font-semibold text-slate-900 select-none dark:text-white">
                  Reset email dispatched
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  If an account exists for <span className="font-medium">{resetSentTo}</span>, a password
                  reset link has been sent.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 select-none dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              Back to Sign In
            </button>
          </div>
        ) : recoveryComplete ? (
          <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <div>
                <h3 className="font-semibold text-emerald-950 select-none dark:text-emerald-200">
                  Password updated
                </h3>
                <p className="mt-1 text-sm text-emerald-800 dark:text-emerald-300">
                  Your password has been reset. You can now continue into your dashboard.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 select-none"
            >
              Continue to Brainstine
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <>
                <div>
                  <label
                    htmlFor="auth-display-name"
                    className="mb-1.5 block text-xs font-medium text-slate-700 select-none dark:text-slate-300"
                  >
                    Full name <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-display-name"
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Jordan Alvarez"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-3.5 pl-9.5 text-sm text-slate-900 select-text focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-blue-500 dark:focus:bg-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="auth-signup-email"
                    className="mb-1.5 block text-xs font-medium text-slate-700 select-none dark:text-slate-300"
                  >
                    Email address <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-signup-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="student@university.edu"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-3.5 pl-9.5 text-sm text-slate-900 select-text focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-blue-500 dark:focus:bg-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="auth-national-phone"
                    className="mb-1.5 block text-xs font-medium text-slate-700 select-none dark:text-slate-300"
                  >
                    Phone number (profile info) <span className="text-red-500">*</span>
                  </label>
                  <div className="flex gap-2 relative">
                    {/* Country Selector Dropdown */}
                    <div className="relative" ref={countryDropdownRef}>
                      <button
                        type="button"
                        onClick={() => setShowCountryDropdown((prev) => !prev)}
                        className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <span className="text-base leading-none">{selectedCountry.flag}</span>
                        <span>{selectedCountry.dialCode}</span>
                        <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      </button>

                      {showCountryDropdown && (
                        <div className="absolute top-12 left-0 z-50 w-[min(18rem,calc(100vw-3rem))] rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xl dark:border-slate-700 dark:bg-[#0D162B]">
                          <div className="relative mb-2">
                            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                            <input
                              type="text"
                              autoFocus
                              value={countrySearchQuery}
                              onChange={(e) => setCountrySearchQuery(e.target.value)}
                              placeholder="Search country or code..."
                              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 select-text focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500 placeholder:text-slate-400"
                            />
                          </div>
                          <div className="max-h-56 overflow-y-auto space-y-0.5">
                            {filteredCountries.map((c) => (
                              <button
                                key={c.code}
                                type="button"
                                onClick={() => {
                                  setSelectedCountry(c);
                                  setShowCountryDropdown(false);
                                  setCountrySearchQuery('');
                                }}
                                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs text-left transition-colors ${
                                  selectedCountry.code === c.code
                                    ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                                }`}
                              >
                                <div className="flex items-center gap-2 truncate">
                                  <span className="text-base">{c.flag}</span>
                                  <span className="truncate">{c.name}</span>
                                </div>
                                <span className="font-mono text-slate-500 dark:text-slate-400">{c.dialCode}</span>
                              </button>
                            ))}
                            {filteredCountries.length === 0 && (
                              <p className="py-3 text-center text-xs text-slate-400">No countries found</p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* National Phone Input */}
                    <div className="relative flex-1">
                      <Phone
                        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-national-phone"
                        type="tel"
                        required
                        autoComplete="tel"
                        value={nationalPhone}
                        onChange={(e) => setNationalPhone(e.target.value)}
                        placeholder="415 555 2671"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-3.5 pl-9.5 text-sm text-slate-900 select-text focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-blue-500 dark:focus:bg-slate-900"
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            {mode === 'signin' && (
              <>
                {rememberedEmail && !useExplicitEmail ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">Signing in as</p>
                        <p className="mt-0.5 font-mono text-blue-600 dark:text-blue-400">{rememberedEmail}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setUseExplicitEmail(true)}
                        className="text-xs font-medium text-slate-500 hover:text-slate-800 underline dark:text-slate-400 dark:hover:text-white"
                      >
                        Switch account
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="auth-email"
                      className="mb-1.5 block text-xs font-medium text-slate-700 select-none dark:text-slate-300"
                    >
                      Email address
                    </label>
                    <div className="relative">
                      <Mail
                        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="student@university.edu"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-3.5 pl-9.5 text-sm text-slate-900 select-text focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-blue-500 dark:focus:bg-slate-900"
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {mode === 'forgot' && (
              <div>
                <label
                  htmlFor="auth-forgot-email"
                  className="mb-1.5 block text-xs font-medium text-slate-700 select-none dark:text-slate-300"
                >
                  Account email address
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-forgot-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@university.edu"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-3.5 pl-9.5 text-sm text-slate-900 select-text focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-blue-500 dark:focus:bg-slate-900"
                  />
                </div>
              </div>
            )}

            {mode !== 'forgot' && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-slate-700 select-none dark:text-slate-300"
                  >
                    {mode === 'recovery' ? 'New password' : 'Password'}
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-medium text-blue-600 hover:text-blue-700 select-none dark:text-blue-400 dark:hover:text-blue-300"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'signin' ? 6 : 8}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signin' ? 'Enter your password' : 'At least 8 characters'}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-10 pl-9.5 text-sm text-slate-900 select-text focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-blue-500 dark:focus:bg-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-1.5 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-slate-600 select-none dark:hover:text-slate-200"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {(mode === 'signup' || mode === 'recovery') && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="mb-1.5 block text-xs font-medium text-slate-700 select-none dark:text-slate-300"
                >
                  Confirm password
                </label>
                <div className="relative">
                  <KeyRound
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-3.5 pl-9.5 text-sm text-slate-900 select-text focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-blue-500 dark:focus:bg-slate-900"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || biometricSubmitting}
              className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0F1E3D] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#192F5D] disabled:opacity-60 select-none dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <span>
                {submitting
                  ? 'Processing...'
                  : mode === 'signin'
                    ? 'Sign In'
                    : mode === 'signup'
                      ? 'Create Account'
                      : mode === 'forgot'
                        ? 'Send Reset Link'
                        : 'Update Password'}
              </span>
              {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </button>

            {mode === 'signin' &&
              biometricAvailability?.isSupported &&
              biometricAvailability.hasPlatformSensor &&
              biometricAvailability.isEnrolledOnDevice && (
                <div className="pt-1">
                  <div className="relative my-3 flex items-center">
                    <div className="grow border-t border-slate-200 dark:border-slate-800" />
                    <span className="mx-3 shrink-0 text-[11px] font-medium uppercase tracking-wider text-slate-400 select-none">
                      or
                    </span>
                    <div className="grow border-t border-slate-200 dark:border-slate-800" />
                  </div>
                  <button
                    type="button"
                    disabled={submitting || biometricSubmitting}
                    onClick={handleBiometricSignIn}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-60 select-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    <Fingerprint className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                    <span>
                      {biometricSubmitting
                        ? 'Waiting for device sensor...'
                        : 'Sign in with Fingerprint / Face'}
                    </span>
                  </button>
                </div>
              )}
          </form>
        )}

        <div className="mt-5 border-t border-slate-100 pt-4 text-center text-sm text-slate-600 select-none dark:border-slate-800 dark:text-slate-400">
          {mode === 'signin' && (
            <>
              New to Brainstine?{' '}
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                Create an account
              </button>
            </>
          )}
          {mode === 'signup' && (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                Sign in
              </button>
            </>
          )}
          {mode === 'forgot' && (
            <>
              Remembered your password?{' '}
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                Back to sign in
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
