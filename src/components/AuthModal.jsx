import React, { useEffect, useState } from 'react';
import {
  X,
  Lock,
  UserPlus,
  AlertCircle,
  CheckCircle2,
  Info,
  KeyRound,
  Mail,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { navigate } from '../lib/navigation';
import { FoodLoopLogo } from './FoodLoopLogo';

const PHONE_REGEX = /^[+\d\s().-]{5,30}$/;

const ROLE_OPTIONS = [
  { value: 'volunteer', label: 'Volunteer Courier' },
  { value: 'restaurant', label: 'Restaurant Partner' },
  { value: 'ngo', label: 'NGO Kitchen' },
];

function mapAuthErrorMessage(err) {
  const raw = err?.message || '';
  if (/already registered|already exists/i.test(raw)) {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (/password/i.test(raw) && /weak|least|short|characters/i.test(raw)) {
    return 'Password is too weak. Please use at least 8 characters.';
  }
  if (/expired|invalid.*link|invalid.*session|auth session missing|jwt/i.test(raw)) {
    return 'Your password recovery link is invalid or has expired. Please request a new recovery email.';
  }
  if (/same password|different from the old password/i.test(raw)) {
    return 'New password must be different from your previous password.';
  }
  if (/failed to fetch|network/i.test(raw)) {
    return 'Network error while reaching Supabase Authentication. Please check your connection.';
  }
  return raw || 'Authentication failed. Please try again.';
}

export function AuthModal() {
  const {
    authModalOpen,
    authModalMode,
    setAuthModalMode,
    closeAuthModal,
    signInWithPassword,
    signUpWithPassword,
    requestPasswordReset,
    completePasswordRecovery,
    dismissPasswordRecovery,
    passwordRecoveryActive,
    passwordRecoveryError,
    isSupabaseReady,
  } = useAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [requestedRole, setRequestedRole] = useState('volunteer');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [confirmationMessage, setConfirmationMessage] = useState(null);
  const [signInNotice, setSignInNotice] = useState(null);

  useEffect(() => {
    setErrorMessage(null);
    setConfirmationMessage(null);
    if (authModalMode !== 'signin') {
      setSignInNotice(null);
    }
    if (!authModalOpen) {
      setEmail('');
      setPassword('');
      setNewPassword('');
      setConfirmPassword('');
    }
  }, [authModalMode, authModalOpen]);

  if (!authModalOpen) {
    return null;
  }

  const isSignUp = authModalMode === 'signup';
  const isRecovery = authModalMode === 'recovery';
  const isForgot = authModalMode === 'forgot';

  async function handleSignIn(e) {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage('Please enter both your email and password.');
      return;
    }

    setSubmitting(true);
    try {
      await signInWithPassword(email, password);
      setEmail('');
      setPassword('');
      setSignInNotice(null);
      closeAuthModal();
      navigate('/dashboard');
    } catch (err) {
      setErrorMessage(mapAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRequestPasswordReset(e) {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);
    setConfirmationMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      await requestPasswordReset(trimmedEmail);
      setConfirmationMessage(
        'If an account exists for that email address, a password recovery link has been sent. Check your inbox and open the link to reset your password.'
      );
    } catch (err) {
      setErrorMessage(mapAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCompleteRecovery(e) {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    if (newPassword.length < 8) {
      setErrorMessage('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('New password and confirmation password do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await completePasswordRecovery(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setSignInNotice(
        'Password updated successfully. Please sign in with your new password.'
      );
      setAuthModalMode('signin');
    } catch (err) {
      setErrorMessage(mapAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignUp(e) {
    e.preventDefault();
    if (submitting) return;
    setErrorMessage(null);
    setConfirmationMessage(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();

    if (trimmedName.length < 2 || trimmedName.length > 200) {
      setErrorMessage('Full name must be between 2 and 200 characters.');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (!PHONE_REGEX.test(trimmedPhone)) {
      setErrorMessage(
        'Phone number must be 5 to 30 characters using digits, spaces, +, -, (, ), or .'
      );
      return;
    }
    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.');
      return;
    }
    if (!['volunteer', 'restaurant', 'ngo'].includes(requestedRole)) {
      setErrorMessage('Please select Volunteer, Restaurant, or NGO.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await signUpWithPassword({
        fullName: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone,
        password,
        requestedRole,
      });

      setPassword('');

      if (result.requiresEmailConfirmation) {
        setConfirmationMessage(
          requestedRole === 'volunteer'
            ? 'Account created! Please check your email inbox to confirm your email address, then sign in to finish creating your profile.'
            : `Account created! Please confirm your email address, then sign in. Note: ${requestedRole.toUpperCase()} role provisioning requires administrator approval before creating an organization.`
        );
        return;
      }

      if (result.profileError) {
        setErrorMessage(result.profileError);
        navigate('/dashboard');
        closeAuthModal();
        return;
      }

      setEmail('');
      closeAuthModal();
      navigate('/dashboard');
    } catch (err) {
      setErrorMessage(mapAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f240b]/70 px-4 py-6 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-[#dfe9d4] bg-white p-6 sm:p-7 shadow-[0_24px_60px_-15px_rgba(9,24,6,0.45)]">
        <button
          type="button"
          onClick={() => {
            if (isRecovery || isForgot || passwordRecoveryActive) {
              dismissPasswordRecovery();
            } else {
              closeAuthModal();
            }
          }}
          disabled={submitting}
          aria-label="Close authentication dialog"
          className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full text-[#5b6855] hover:bg-[#edf5e3] hover:text-[#15280f]"
        >
          <X className="h-4 w-4" />
        </button>

        <FoodLoopLogo variant="dashboard" />

        {/* Mode Switcher Tabs (hidden during dedicated password recovery/forgot flows) */}
        {!isRecovery && !isForgot && (
          <div className="mt-4 grid grid-cols-2 rounded-full border border-[#dce6cf] bg-[#f4f8ee] p-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setAuthModalMode('signin')}
              className={`rounded-full py-1.5 text-[12.5px] font-semibold transition-colors ${
                !isSignUp
                  ? 'bg-white text-[#14270f] shadow-2xs'
                  : 'text-[#5a6754] hover:text-[#14270f]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setAuthModalMode('signup')}
              className={`rounded-full py-1.5 text-[12.5px] font-semibold transition-colors ${
                isSignUp
                  ? 'bg-white text-[#14270f] shadow-2xs'
                  : 'text-[#5a6754] hover:text-[#14270f]'
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        <h2
          id="auth-modal-title"
          className="mt-4 font-serif text-[25px] font-medium leading-tight text-[#14270f]"
        >
          {isRecovery
            ? 'Reset your password'
            : isForgot
              ? 'Recover your password'
              : isSignUp
                ? 'Create your FoodLoop account'
                : 'Sign in to FoodLoop'}
        </h2>
        <p className="mt-1 text-[12.5px] text-[#5a6754]">
          {isRecovery
            ? 'Enter and confirm a new password (minimum 8 characters) to restore account access.'
            : isForgot
              ? 'Enter your account email address to receive a secure password reset link.'
              : isSignUp
                ? 'Join as a volunteer courier, partner restaurant, or NGO kitchen.'
                : 'Access your FoodLoop dashboard with your registered account.'}
        </p>

        {!isSupabaseReady && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#f6d6a8] bg-[#fff8eb] p-3 text-[12.5px] text-[#7c4d08]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Supabase environment variables (<code>VITE_SUPABASE_URL</code>,{' '}
              <code>VITE_SUPABASE_ANON_KEY</code>) are not configured.
            </span>
          </div>
        )}

        {signInNotice && !isSignUp && !isRecovery && !isForgot && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#c9e6a8] bg-[#eef7df] p-3 text-[12.5px] text-[#224d13]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{signInNotice}</span>
          </div>
        )}

        {(errorMessage || (isForgot && passwordRecoveryError)) && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#f5c2c0] bg-[#fef2f2] p-3 text-[12.5px] text-[#8f2420]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="flex-1">
              <span>{errorMessage || passwordRecoveryError}</span>
              {isRecovery && /expired|invalid/i.test(errorMessage || '') && (
                <div className="mt-2">
                  <button
                    type="button"
                    onClick={() => setAuthModalMode('forgot')}
                    className="text-[11.5px] font-semibold underline hover:text-[#661411]"
                  >
                    Request a new recovery email
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {confirmationMessage ? (
          <div className="mt-4 space-y-4">
            <div className="flex items-start gap-2 rounded-xl border border-[#c9e6a8] bg-[#eef7df] p-3.5 text-[12.5px] text-[#224d13]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{confirmationMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setAuthModalMode('signin')}
              className="inline-flex w-full items-center justify-center rounded-full bg-[#ccf44a] px-6 py-2.5 text-[13.5px] font-semibold text-[#11220b] hover:bg-[#d8fa68]"
            >
              Continue to Sign In
            </button>
          </div>
        ) : isRecovery ? (
          <form onSubmit={handleCompleteRecovery} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="recovery-new-password"
                className="block text-[12px] font-semibold text-[#1a2e13]"
              >
                New Password
              </label>
              <input
                id="recovery-new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={!isSupabaseReady || submitting}
                placeholder="Minimum 8 characters"
                className="mt-1.5 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3.5 py-2.5 text-[13.5px] text-[#14270f] outline-none focus:border-[#4c9028] focus:bg-white"
              />
            </div>

            <div>
              <label
                htmlFor="recovery-confirm-password"
                className="block text-[12px] font-semibold text-[#1a2e13]"
              >
                Confirm Password
              </label>
              <input
                id="recovery-confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={!isSupabaseReady || submitting}
                placeholder="Re-enter your new password"
                className="mt-1.5 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3.5 py-2.5 text-[13.5px] text-[#14270f] outline-none focus:border-[#4c9028] focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={!isSupabaseReady || submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#ccf44a] px-6 py-3 text-[14px] font-semibold text-[#11220b] shadow-sm transition-all hover:bg-[#d8fa68] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              <span>{submitting ? 'Updating Password...' : 'Update Password'}</span>
            </button>

            <div className="text-center">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setAuthModalMode('forgot')}
                className="text-[12px] font-medium text-[#3b6a24] hover:underline"
              >
                Link expired? Request another recovery email
              </button>
            </div>
          </form>
        ) : isForgot ? (
          <form onSubmit={handleRequestPasswordReset} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="forgot-email"
                className="block text-[12px] font-semibold text-[#1a2e13]"
              >
                Email Address
              </label>
              <input
                id="forgot-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={!isSupabaseReady || submitting}
                placeholder="you@example.com"
                className="mt-1.5 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3.5 py-2.5 text-[13.5px] text-[#14270f] outline-none focus:border-[#4c9028] focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={!isSupabaseReady || submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#ccf44a] px-6 py-3 text-[14px] font-semibold text-[#11220b] shadow-sm transition-all hover:bg-[#d8fa68] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Mail className="h-4 w-4" />
              <span>{submitting ? 'Sending Recovery Link...' : 'Send Recovery Email'}</span>
            </button>

            <div className="text-center">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setAuthModalMode('signin')}
                className="text-[12px] font-medium text-[#3b6a24] hover:underline"
              >
                Back to Sign In
              </button>
            </div>
          </form>
        ) : isSignUp ? (
          <form onSubmit={handleSignUp} className="mt-4 space-y-3.5 text-[12.5px]">
            <div>
              <label htmlFor="signup-role" className="block font-semibold text-[#1a2e13]">
                Account Role
              </label>
              <select
                id="signup-role"
                value={requestedRole}
                onChange={(e) => setRequestedRole(e.target.value)}
                disabled={!isSupabaseReady || submitting}
                className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3.5 py-2 text-[#14270f] outline-none focus:border-[#4c9028]"
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {(requestedRole === 'restaurant' || requestedRole === 'ngo') && (
              <div className="flex items-start gap-2 rounded-xl border border-[#e6dec0] bg-[#fffaf0] p-2.5 text-[11.5px] text-[#73510a]">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Restaurant and NGO access requires two server-side admin steps: (1) role
                  approval before organization creation, then (2) organization verification
                  before logging or reserving food. Self-signup starts in a pending state.
                </span>
              </div>
            )}

            <div>
              <label htmlFor="signup-name" className="block font-semibold text-[#1a2e13]">
                Full Name
              </label>
              <input
                id="signup-name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={!isSupabaseReady || submitting}
                placeholder="Aarav Sharma"
                className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3.5 py-2 text-[#14270f] outline-none focus:border-[#4c9028] focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="signup-email" className="block font-semibold text-[#1a2e13]">
                  Email Address
                </label>
                <input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={!isSupabaseReady || submitting}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3.5 py-2 text-[#14270f] outline-none focus:border-[#4c9028] focus:bg-white"
                />
              </div>

              <div>
                <label htmlFor="signup-phone" className="block font-semibold text-[#1a2e13]">
                  Phone Number
                </label>
                <input
                  id="signup-phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={!isSupabaseReady || submitting}
                  placeholder="+91 98765 43210"
                  className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3.5 py-2 text-[#14270f] outline-none focus:border-[#4c9028] focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label htmlFor="signup-password" className="block font-semibold text-[#1a2e13]">
                Password
              </label>
              <input
                id="signup-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={!isSupabaseReady || submitting}
                placeholder="Minimum 8 characters"
                className="mt-1 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3.5 py-2 text-[#14270f] outline-none focus:border-[#4c9028] focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={!isSupabaseReady || submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#ccf44a] px-6 py-2.5 text-[13.5px] font-semibold text-[#11220b] shadow-sm transition-all hover:bg-[#d8fa68] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <UserPlus className="h-4 w-4" />
              <span>{submitting ? 'Creating Account...' : 'Create Account'}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleSignIn} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="auth-email"
                className="block text-[12px] font-semibold text-[#1a2e13]"
              >
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={!isSupabaseReady || submitting}
                placeholder="kitchen@partner.org"
                className="mt-1.5 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3.5 py-2.5 text-[13.5px] text-[#14270f] outline-none focus:border-[#4c9028] focus:bg-white"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-[12px] font-semibold text-[#1a2e13]"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={!isSupabaseReady || submitting}
                placeholder="••••••••"
                className="mt-1.5 w-full rounded-xl border border-[#d6e2c8] bg-[#fafcf8] px-3.5 py-2.5 text-[13.5px] text-[#14270f] outline-none focus:border-[#4c9028] focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={!isSupabaseReady || submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#ccf44a] px-6 py-3 text-[14px] font-semibold text-[#11220b] shadow-sm transition-all hover:bg-[#d8fa68] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Lock className="h-4 w-4" />
              <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
            </button>

            <div className="text-center">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setAuthModalMode('forgot')}
                className="text-[12px] font-medium text-[#3b6a24] hover:underline"
              >
                Forgot your password?
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
