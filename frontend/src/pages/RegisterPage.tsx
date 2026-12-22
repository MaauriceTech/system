import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { VERIFY_ID_PATH } from '../app/providerAccess';
import { mockApi } from '../services/mockApi';
import { STRINGS } from '../data/strings';
import { Role } from '../types';
import { FormField } from '../components/common/FormField';
import { PasswordInput } from '../components/common/PasswordInput';
import { PublicHeader } from '../components/layout/PublicHeader';
import { AlertCircle, ArrowLeft, Briefcase, Check, CheckCircle2, MailCheck, RefreshCw, UserCheck } from 'lucide-react';
import { validateRegistration } from '../services/rules/validation';

/** 0–4: length, upper+lower case, a digit, a symbol or a long phrase. Advice only; the rule is 8+ characters. */
const passwordStrength = (pw: string) => {
  if (!pw) return { score: 0, label: '' };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 14) score += 1;
  if (pw.length < 8) score = Math.min(score, 1);
  return { score, label: ['Too short', 'Weak', 'Fair', 'Good', 'Strong'][score] as string };
};

export const RegisterPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const roleParam = searchParams.get('role');
  const initialRole: Role = roleParam === 'provider' ? 'provider' : 'customer';

  const [role, setRole] = useState<'customer' | 'provider'>(initialRole);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [pendingActivationEmail, setPendingActivationEmail] = useState<string | null>(null);
  const [activationMessage, setActivationMessage] = useState<string | null>(null);
  const [resendFeedback, setResendFeedback] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);

  const strength = passwordStrength(password);

  const validateField = (field: string) => {
    const fieldErrors = validateRegistration({
      name,
      email,
      phone,
      password,
      role,
    });

    if (field === 'confirmPassword' && confirmPassword && password !== confirmPassword) {
      setErrors((prev) => ({ ...prev, confirmPassword: STRINGS.validation.passwordMismatch }));
      return;
    }

    if (fieldErrors[field]) {
      setErrors((prev) => ({ ...prev, [field]: fieldErrors[field] }));
    } else {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        if (field === 'password' && confirmPassword && password === confirmPassword) {
          delete next.confirmPassword;
        }
        return next;
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);

    const fieldErrors = validateRegistration({
      name,
      email,
      phone,
      password,
      role,
    });

    if (password !== confirmPassword) {
      fieldErrors.confirmPassword = STRINGS.validation.passwordMismatch;
    }

    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await mockApi.register({
        name,
        email,
        phone,
        password,
        role,
      });

      if (result.confirmationRequired || !result.token) {
        const normalizedEmail = email.trim().toLowerCase();
        try {
          sessionStorage.setItem('nec_pending_activation_email', normalizedEmail);
        } catch {
          // ignore storage restrictions
        }
        setPendingActivationEmail(normalizedEmail);
        setActivationMessage(
          result.message ||
          `We sent an activation link to ${normalizedEmail}. Click the link in your email to activate your account before signing in.`,
        );
        return;
      }

      if (role === 'customer') {
        navigate('/home', { replace: true });
      } else {
        // New runners send their ID first; the listing comes after an admin approves it.
        navigate(VERIFY_ID_PATH, { replace: true });
      }
    } catch (err: unknown) {
      const appErr = err as { code?: string; message?: string; fieldErrors?: Record<string, string> };
      if (appErr.fieldErrors) {
        setErrors(appErr.fieldErrors);
      }
      setGeneralError(appErr.message || 'Registration failed. Please check your details.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendActivation = async () => {
    if (!pendingActivationEmail) return;
    setIsResending(true);
    setResendFeedback(null);
    setGeneralError(null);
    try {
      const res = await mockApi.resendConfirmation(pendingActivationEmail);
      setResendFeedback(res.message);
    } catch (err: unknown) {
      const appErr = err as { message?: string };
      setGeneralError(appErr.message || 'Could not resend activation email. Please try again shortly.');
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="pub-page font-sans">
      <PublicHeader />

      <div className="pub-slide-stage">
        <div className="pub-slide is-register">
          <aside className="pub-slide-panel">
            <div className="pub-slide-panel-in">
              <h2>Have an account?</h2>
              <p>Sign in to see your errands and chats.</p>
              <Link to="/login" className="pub-slide-ghost">Sign in</Link>
            </div>
          </aside>
          <main className="pub-slide-form pub-auth-panel">
          <div
            className="pub-hero-enter max-w-[440px] w-full space-y-5"
            style={{ '--d': '60ms' } as React.CSSProperties}
          >
            <Link
              to="/" data-slide-hide
              className="inline-flex items-center gap-2 text-sm font-bold pub-ink-soft hover:text-[var(--pub-primary)] transition-colors min-h-[44px]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to home</span>
            </Link>

            <div>
              <h1 className="text-[1.75rem] sm:text-[26px] font-bold pub-ink tracking-[-0.03em]">
                {STRINGS.auth.registerTitle}
              </h1>
              <p className="mt-1 text-base pub-ink-soft font-medium leading-relaxed">
                {STRINGS.auth.registerSubtitle}
              </p>
            </div>

            {pendingActivationEmail ? (
              <div
                role="status"
                aria-live="polite"
                className="pub-card--static p-6 rounded-2xl space-y-4"
              >
                <div className="pub-icon-tile w-12 h-12 rounded-2xl flex items-center justify-center">
                  <MailCheck className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-xl font-bold pub-ink">
                    Check your email to activate your account
                  </h2>
                  <p className="text-base pub-ink-soft leading-relaxed">
                    {activationMessage}
                  </p>
                </div>

                {generalError && (
                  <div
                    role="alert"
                    className="pub-alert-danger p-4 rounded-xl text-sm flex items-center gap-2 leading-relaxed"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{generalError}</span>
                  </div>
                )}

                {resendFeedback && (
                  <div className="pub-alert-ok p-4 rounded-xl text-sm font-semibold leading-relaxed">
                    {resendFeedback}
                  </div>
                )}

                <div className="space-y-3 pt-1">
                  <Link
                    to="/login"
                    className="w-full pub-btn-primary text-base"
                  >
                    Proceed to Sign In
                  </Link>
                  <button
                    type="button"
                    onClick={handleResendActivation}
                    disabled={isResending}
                    className="w-full pub-btn-outline text-sm disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${isResending ? 'animate-spin' : ''}`} />
                    <span>{isResending ? 'Sending link...' : 'Resend activation email'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Role cards */}
                <div className="pub-role-grid" role="group" aria-label="I am joining as">
                  {(
                    [
                      { id: 'customer', name: 'Customer', hint: 'I need errands done', Icon: UserCheck },
                      { id: 'provider', name: 'Provider', hint: 'I want to earn doing errands', Icon: Briefcase },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      aria-label={r.name}
                      aria-pressed={role === r.id}
                      onClick={() => setRole(r.id)}
                      className={`pub-role-card${role === r.id ? ' is-on' : ''}`}
                    >
                      <span className="pub-role-ico" aria-hidden="true">
                        <r.Icon className="w-5 h-5" />
                      </span>
                      <span className="pub-role-copy" aria-hidden="true">
                        <b>{r.name}</b>
                        <small>{r.hint}</small>
                      </span>
                      <span className="pub-role-tick" aria-hidden="true">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    </button>
                  ))}
                </div>

                <div className="pub-pill p-3.5 rounded-xl text-sm leading-relaxed">
                  {STRINGS.auth.roleNotice}
                </div>

                {generalError && (
                  <div
                    role="alert"
                    className="pub-alert-danger p-4 rounded-xl text-sm flex items-center gap-2 leading-relaxed"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{generalError}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="pub-auth-card space-y-5">
                  <FormField id="name" label={STRINGS.auth.nameLabel} error={errors.name} required>
                    <input
                      id="name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      onBlur={() => validateField('name')}
                      placeholder={STRINGS.auth.namePlaceholder}
                      className="pub-input"
                      disabled={isSubmitting}
                    />
                  </FormField>

                  <FormField id="email" label={STRINGS.auth.emailLabel} error={errors.email} required>
                    <input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      onBlur={() => validateField('email')}
                      placeholder={STRINGS.auth.emailPlaceholder}
                      className="pub-input"
                      disabled={isSubmitting}
                    />
                  </FormField>

                  <FormField
                    id="phone"
                    label={STRINGS.auth.phoneLabel}
                    error={errors.phone}
                    hint={role === 'provider' ? undefined : STRINGS.auth.phoneOptionalCustomer}
                    required={role === 'provider'}
                  >
                    <input
                      id="phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      onBlur={() => validateField('phone')}
                      placeholder={STRINGS.auth.phonePlaceholder}
                      className="pub-input"
                      disabled={isSubmitting}
                    />
                  </FormField>

                  <FormField
                    id="password"
                    label={STRINGS.auth.passwordLabel}
                    error={errors.password}
                    required
                  >
                    <PasswordInput
                      id="password"
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onBlur={() => validateField('password')}
                      placeholder={STRINGS.auth.passwordPlaceholder}
                      className="pub-input"
                      disabled={isSubmitting}
                    />
                  </FormField>

                  {password && (
                    <div className="pub-strength -mt-2" aria-live="polite">
                      <span className="pub-strength-bar" aria-hidden="true">
                        {[1, 2, 3, 4].map((i) => (
                          <i key={i} className={i <= strength.score ? `is-on s${strength.score}` : ''} />
                        ))}
                      </span>
                      <span className="pub-strength-text">Strength: {strength.label}</span>
                    </div>
                  )}

                  <FormField
                    id="confirmPassword"
                    label={STRINGS.auth.confirmPasswordLabel}
                    error={errors.confirmPassword}
                    required
                  >
                    <PasswordInput
                      id="confirmPassword"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      onBlur={() => validateField('confirmPassword')}
                      placeholder={STRINGS.auth.confirmPasswordPlaceholder}
                      className="pub-input"
                      disabled={isSubmitting}
                    />
                  </FormField>

                  {confirmPassword && password === confirmPassword && !errors.confirmPassword && (
                    <p className="pub-match -mt-2">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> Passwords match
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full mt-4 pub-btn-primary text-base disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? STRINGS.common.submitting : STRINGS.auth.registerButton}
                  </button>
                </form>
              </>
            )}


            <div className="pub-auth-switch">
              <span>
                {STRINGS.auth.alreadyRegistered}{' '}
                <Link
                  to="/login"
                  className="pub-auth-switch-link"
                >
                  {STRINGS.nav.login}
                </Link>
              </span>
            </div>
          </div>
        </main>
        </div>
      </div>
    </div>
  );
};
