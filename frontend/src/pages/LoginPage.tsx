import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { mockApi } from '../services/mockApi';
import { STRINGS } from '../data/strings';
import { FormField } from '../components/common/FormField';
import { PasswordInput } from '../components/common/PasswordInput';
import { PublicHeader } from '../components/layout/PublicHeader';
import { AlertCircle, ArrowLeft, CheckCircle2, Lock, RefreshCw } from 'lucide-react';
import { useAppStore } from '../store';
import { safeNextPath } from '../utils/safeNextPath';
import { idCheckOf, isIdLocked, providerHomePath } from '../app/providerAccess';
import type { IdCheckStatus } from '../types';

export const LoginPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // searchParams already decodes the value once; validate it so login can only go to in-app pages.
  const nextPath = safeNextPath(searchParams.get('next'));
  const verifiedParam = searchParams.get('verified');
  const resetParam = searchParams.get('reset');
  const activationErrorParam = searchParams.get('activationError');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [generalError, setGeneralError] = useState<string | null>(activationErrorParam);
  const [verifiedBanner, setVerifiedBanner] = useState<string | null>(
    verifiedParam === '1'
      ? 'Email verified! Your account is now active - sign in below.'
      : resetParam === '1'
        ? 'Password updated! You can now sign in with your new password.'
        : null,
  );
  const [needsActivation, setNeedsActivation] = useState(false);
  const [resendInfo, setResendInfo] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    try {
      const savedEmail = sessionStorage.getItem('nec_pending_activation_email');
      if (savedEmail) {
        setEmail((prev) => prev || savedEmail);
      }
    } catch {
      // ignore storage restrictions
    }

    if (typeof window !== 'undefined' && window.location.hash) {
      const rawHash = window.location.hash.replace(/^#/, '');
      const hashParams = new URLSearchParams(rawHash);
      const errDesc = hashParams.get('error_description');
      const linkType = hashParams.get('type');
      const accessToken = hashParams.get('access_token');
      window.history.replaceState(null, '', window.location.pathname + window.location.search);

      if (linkType === 'recovery') {
        navigate('/reset-password', {
          replace: true,
          state: {
            recoveryAccessToken: accessToken || undefined,
            recoveryError: errDesc || undefined,
          },
        });
        return;
      }

      if (errDesc) {
        setGeneralError(errDesc);
        setVerifiedBanner(null);
      } else if (linkType === 'signup' || accessToken) {
        setVerifiedBanner('Email verified! Your account is now active - sign in below.');
      }
    }
  }, [navigate]);

  const profiles = useAppStore((state) => state.profiles);

  const handleRedirect = (
    role: string,
    userId: string,
    hasListingFromServer?: boolean,
    idCheck?: IdCheckStatus,
  ) => {
    if (role === 'admin') {
      navigate('/admin', { replace: true });
      return;
    }

    if (role === 'provider') {
      const hasListing =
        hasListingFromServer ??
        profiles.some((p) => p.userId === userId);
      const status = idCheckOf({ role: 'provider', idCheck });

      // ID not approved yet: the upload page or the waiting dashboard, whatever ?next says.
      if (isIdLocked(status)) {
        navigate(providerHomePath(status, hasListing), { replace: true });
        return;
      }

      if (hasListing) {
        const target =
          nextPath && nextPath !== '/provider/listing' ? nextPath : '/provider/dashboard';
        navigate(target, { replace: true });
      } else {
        navigate('/provider/listing', { replace: true });
      }
      return;
    }

    if (nextPath) {
      navigate(nextPath, { replace: true });
      return;
    }

    navigate('/home', { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);

    if (!email.trim()) {
      setGeneralError('Please enter your email address.');
      return;
    }

    if (!password) {
      setGeneralError('Please enter your password.');
      return;
    }

    setIsSubmitting(true);
    setNeedsActivation(false);
    setResendInfo(null);
    try {
      const session = await mockApi.login(email.trim(), password);
      try {
        sessionStorage.removeItem('nec_pending_activation_email');
      } catch {
        // ignore
      }
      const user = session.user as typeof session.user & { hasListing?: boolean };
      handleRedirect(session.user.role, session.user.id, user.hasListing, session.user.idCheck);
    } catch (err: unknown) {
      const appErr = err as { code?: string; message?: string };
      const msg = appErr.message || 'Login failed. Please check your credentials.';
      setGeneralError(msg);
      if (msg.toLowerCase().includes('activate your account')) {
        setNeedsActivation(true);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendActivation = async () => {
    if (!email.trim()) {
      setGeneralError('Enter your email address above first so we can resend your activation link.');
      return;
    }
    setIsResending(true);
    setResendInfo(null);
    try {
      const res = await mockApi.resendConfirmation(email.trim());
      setResendInfo(res.message);
    } catch (err: unknown) {
      const appErr = err as { message?: string };
      setGeneralError(appErr.message || 'Could not resend activation link.');
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="pub-page font-sans">
      <PublicHeader />

      <div className="pub-slide-stage">
        <div className="pub-slide is-login">
          <main className="pub-slide-form pub-auth-panel">
          <div
            className="pub-hero-enter max-w-[440px] w-full space-y-6"
            style={{ '--d': '60ms' } as React.CSSProperties}
          >
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-sm font-bold pub-ink-soft hover:text-[var(--pub-primary)] transition-colors min-h-[44px]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to home</span>
            </Link>

            <div>
              <h1 className="text-[1.75rem] sm:text-[28px] font-bold pub-ink tracking-[-0.03em]">
                {STRINGS.auth.loginTitle}
              </h1>
              <p className="mt-1.5 text-base pub-ink-soft font-medium leading-relaxed">
                {STRINGS.auth.loginSubtitle}
              </p>
            </div>

            {verifiedBanner && (
              <div
                role="status"
                className="pub-alert-ok p-4 rounded-xl text-sm font-semibold flex items-center gap-2.5 leading-relaxed"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{verifiedBanner}</span>
              </div>
            )}

            {resendInfo && (
              <div
                role="status"
                className="pub-alert-ok p-4 rounded-xl text-sm font-semibold leading-relaxed"
              >
                {resendInfo}
              </div>
            )}

            {generalError && (
              <div
                role="alert"
                className="pub-alert-danger p-4 rounded-xl text-sm space-y-2.5 leading-relaxed"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{generalError}</span>
                </div>
                {needsActivation && (
                  <button
                    type="button"
                    onClick={handleResendActivation}
                    disabled={isResending}
                    className="inline-flex items-center gap-1.5 text-sm font-bold underline hover:opacity-80 disabled:opacity-50 min-h-[40px]"
                  >
                    <RefreshCw className={`w-4 h-4 ${isResending ? 'animate-spin' : ''}`} />
                    <span>{isResending ? 'Sending...' : 'Resend activation link'}</span>
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="pub-auth-card space-y-5">
              <FormField id="login-email" label={STRINGS.auth.emailLabel} required>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={STRINGS.auth.emailPlaceholder}
                  className="pub-input"
                  disabled={isSubmitting}
                  required
                />
              </FormField>

              <FormField id="login-password" label={STRINGS.auth.passwordLabel} required>
                <PasswordInput
                  id="login-password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={STRINGS.auth.passwordPlaceholder}
                  className="pub-input"
                  disabled={isSubmitting}
                  required
                />
              </FormField>

              <div className="flex justify-end -mt-2">
                <Link
                  to={
                    email.trim()
                      ? `/forgot-password?email=${encodeURIComponent(email.trim())}`
                      : '/forgot-password'
                  }
                  className="text-sm font-semibold pub-accent hover:underline"
                >
                  {STRINGS.auth.forgotPasswordLink}
                </Link>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full mt-2 pub-btn-primary text-base disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  STRINGS.common.loading
                ) : (
                  <>
                    <Lock className="w-4 h-4" aria-hidden="true" />
                    {STRINGS.auth.loginButton}
                  </>
                )}
              </button>
            </form>


            <div className="pub-auth-switch">
              <span>
                {STRINGS.auth.needAccount}{' '}
                <Link
                  to="/register"
                  className="pub-auth-switch-link"
                >
                  {STRINGS.nav.register}
                </Link>
              </span>
            </div>
          </div>
        </main>
          <aside className="pub-slide-panel">
            <div className="pub-slide-panel-in">
              <h2>New here?</h2>
              <p>Join free and get errands done by people you trust.</p>
              <Link to="/register" className="pub-slide-ghost">Sign up</Link>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
