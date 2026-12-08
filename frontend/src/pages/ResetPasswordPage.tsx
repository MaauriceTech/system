import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { AlertCircle } from 'lucide-react';
import { AuthPageShell } from '../components/public/AuthPageShell';
import { FormField } from '../components/common/FormField';
import { PasswordInput } from '../components/common/PasswordInput';
import { PASSWORD_MIN_LENGTH } from '../data/constants';
import { STRINGS } from '../data/strings';
import { mockApi } from '../services/mockApi';

interface RecoveryParams {
  accessToken?: string;
  tokenHash?: string;
  linkError?: string;
}

interface RecoveryRouterState {
  recoveryAccessToken?: string;
  recoveryError?: string;
}

function readRecoveryFromLocation(location: ReturnType<typeof useLocation>): RecoveryParams {
  const state = (location.state as RecoveryRouterState | null) || null;
  if (state?.recoveryError) {
    return { linkError: state.recoveryError };
  }
  if (state?.recoveryAccessToken) {
    return { accessToken: state.recoveryAccessToken };
  }

  const rawHash = (location.hash || (typeof window !== 'undefined' ? window.location.hash : '')).replace(/^#/, '');
  const rawSearch = (location.search || (typeof window !== 'undefined' ? window.location.search : '')).replace(/^\?/, '');

  const hashParams = new URLSearchParams(rawHash);
  const queryParams = new URLSearchParams(rawSearch);

  const errDesc =
    hashParams.get('error_description') ||
    queryParams.get('error_description') ||
    hashParams.get('error') ||
    queryParams.get('error');
  if (errDesc) {
    return { linkError: errDesc };
  }

  const accessToken = hashParams.get('access_token') || undefined;
  const tokenHash = queryParams.get('token_hash') || undefined;
  return { accessToken, tokenHash };
}

export const ResetPasswordPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const [recovery] = useState<RecoveryParams>(() => readRecoveryFromLocation(location));
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(recovery.linkError || null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const hasToken = Boolean(recovery.accessToken || recovery.tokenHash) && !recovery.linkError;

  useEffect(() => {
    if (typeof window !== 'undefined' && (window.location.hash || window.location.search)) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);

    const nextErrors: Record<string, string> = {};
    if (password.length < PASSWORD_MIN_LENGTH) {
      nextErrors.password = STRINGS.validation.passwordLength;
    }
    if (password !== confirmPassword) {
      nextErrors.confirmPassword = STRINGS.validation.passwordMismatch;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);
    try {
      await mockApi.resetPassword({
        password,
        accessToken: recovery.accessToken,
        tokenHash: recovery.tokenHash,
      });
      navigate('/login?reset=1', { replace: true });
    } catch (err: unknown) {
      const appErr = err as { message?: string; fieldErrors?: Record<string, string> };
      if (appErr.fieldErrors) {
        setErrors(appErr.fieldErrors);
      }
      setGeneralError(
        appErr.message || 'Could not update your password. Please request a new reset link.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthPageShell
      asideTitle="Choose a new password"
      asideSubtitle="Keep your account secure before heading back to your errands."
      asidePoints={[
        'Minimum 8 characters required',
        'Previous reset link expires once used',
        'Sign in immediately afterwards',
      ]}
      backTo="/login"
      backLabel={STRINGS.auth.backToLogin}
      title={STRINGS.auth.resetTitle}
      subtitle={STRINGS.auth.resetSubtitle}
    >
      {generalError && (
        <div
          role="alert"
          className="pub-alert-danger p-4 rounded-xl text-sm flex items-center gap-2 leading-relaxed"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{generalError}</span>
        </div>
      )}

      {!hasToken ? (
        <div className="space-y-4">
          {!generalError && (
            <div
              role="alert"
              className="pub-alert-danger p-4 rounded-xl text-sm flex items-center gap-2 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                This password reset link is invalid or has expired. Please request a new one.
              </span>
            </div>
          )}
          <Link to="/forgot-password" className="w-full pub-btn-primary text-base inline-flex justify-center">
            Request a new reset link
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <FormField
            id="reset-password"
            label={STRINGS.auth.newPasswordLabel}
            error={errors.password}
            required
          >
            <PasswordInput
              id="reset-password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errors.password) setErrors((p) => ({ ...p, password: '' }));
              }}
              placeholder={STRINGS.auth.passwordPlaceholder}
              className="pub-input"
              disabled={isSubmitting}
              required
            />
          </FormField>

          <FormField
            id="reset-confirm-password"
            label={STRINGS.auth.confirmPasswordLabel}
            error={errors.confirmPassword}
            required
          >
            <PasswordInput
              id="reset-confirm-password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (errors.confirmPassword) setErrors((p) => ({ ...p, confirmPassword: '' }));
              }}
              placeholder={STRINGS.auth.confirmPasswordPlaceholder}
              className="pub-input"
              disabled={isSubmitting}
              required
            />
          </FormField>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full mt-2 pub-btn-primary text-base disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? STRINGS.common.saving : STRINGS.auth.resetButton}
          </button>
        </form>
      )}
    </AuthPageShell>
  );
};
