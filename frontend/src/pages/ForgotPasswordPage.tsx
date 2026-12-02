import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, MailCheck, RefreshCw } from 'lucide-react';
import { AuthPageShell } from '../components/public/AuthPageShell';
import { FormField } from '../components/common/FormField';
import { STRINGS } from '../data/strings';
import { mockApi } from '../services/mockApi';
import { isValidEmail } from '../services/rules/validation';

export const ForgotPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialEmail = searchParams.get('email') || '';

  const [email, setEmail] = useState(initialEmail);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldError(null);
    setGeneralError(null);

    const trimmed = email.trim();
    if (!trimmed || !isValidEmail(trimmed)) {
      setFieldError(STRINGS.validation.invalidEmail);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await mockApi.forgotPassword(trimmed);
      setSentMessage(res.message);
    } catch (err: unknown) {
      const appErr = err as { message?: string; fieldErrors?: Record<string, string> };
      if (appErr.fieldErrors?.email) {
        setFieldError(appErr.fieldErrors.email);
      }
      setGeneralError(appErr.message || 'Could not send reset email. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthPageShell
      asideTitle="Account recovery"
      asideSubtitle="Regain access to your errands, chats, and ratings in moments."
      asidePoints={[
        'Reset link delivered straight to your email',
        'Single-use recovery token for safety',
        'Return straight to your active errands',
      ]}
      backTo="/login"
      backLabel={STRINGS.auth.backToLogin}
      title={STRINGS.auth.forgotTitle}
      subtitle={STRINGS.auth.forgotSubtitle}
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

      {sentMessage ? (
        <div
          role="status"
          className="pub-alert-ok p-5 rounded-xl space-y-4 text-sm leading-relaxed"
        >
          <div className="flex items-start gap-3">
            <MailCheck className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <p className="font-bold text-base">Check your email</p>
              <p>{sentMessage}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setSentMessage(null)}
              className="inline-flex items-center gap-1.5 font-bold underline hover:opacity-80 min-h-[40px]"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Send again or use another email</span>
            </button>
            <Link
              to="/login"
              className="pub-btn-primary text-sm px-4 py-2"
            >
              {STRINGS.auth.backToLogin}
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <FormField
            id="forgot-email"
            label={STRINGS.auth.emailLabel}
            error={fieldError || undefined}
            required
          >
            <input
              id="forgot-email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldError) setFieldError(null);
              }}
              placeholder={STRINGS.auth.emailPlaceholder}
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
            {isSubmitting ? STRINGS.common.loading : STRINGS.auth.forgotButton}
          </button>
        </form>
      )}
    </AuthPageShell>
  );
};
