import React, { useState } from 'react';
import { useSearchParams } from 'react-router';
import { AlertCircle } from 'lucide-react';
import { AuthPageShell } from '../components/public/AuthPageShell';
import { FormField } from '../components/common/FormField';
import { ResetSentDialog } from '../components/public/ResetSentDialog';
import { STRINGS } from '../data/strings';
import { mockApi } from '../services/mockApi';
import { isValidEmail } from '../services/rules/validation';

export const ForgotPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialEmail = searchParams.get('email') || '';

  const [email, setEmail] = useState(initialEmail);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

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
      // Success is shown only in the "Password Reset" window; the form stays as it was.
      await mockApi.forgotPassword(trimmed);
      setDialogOpen(true);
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
      {dialogOpen && <ResetSentDialog onClose={() => setDialogOpen(false)} />}
      {generalError && (
        <div
          role="alert"
          className="pub-alert-danger p-4 rounded-xl text-sm flex items-center gap-2 leading-relaxed"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{generalError}</span>
        </div>
      )}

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
    </AuthPageShell>
  );
};
