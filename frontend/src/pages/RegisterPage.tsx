import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { VERIFY_ID_PATH } from '../app/providerAccess';
import { mockApi } from '../services/mockApi';
import { STRINGS } from '../data/strings';
import { Role } from '../types';
import { FormField } from '../components/common/FormField';
import { PasswordInput } from '../components/common/PasswordInput';
import { BrandLogo } from '../components/common/BrandLogo';
import { ImageSlot } from '../components/common/ImageSlot';
import { PublicHeader } from '../components/layout/PublicHeader';
import { AlertCircle, ArrowLeft, Briefcase, Check, MailCheck, RefreshCw, UserCheck } from 'lucide-react';
import { validateRegistration } from '../services/rules/validation';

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

      <div className="min-h-screen pt-16 sm:pt-[70px] grid grid-cols-1 md:grid-cols-[0.88fr_1.12fr] lg:grid-cols-2">
        {/* Left Sticky Visual Panel */}
        <aside className="hidden md:flex sticky top-16 sm:top-[70px] h-[calc(100vh-4rem)] sm:h-[calc(100vh-70px)] bg-black text-white p-8 lg:p-14 flex-col justify-end overflow-hidden border-r border-[var(--pub-line-soft)]">
          <div className="absolute inset-0">
            <ImageSlot
              slot="auth_panel"
              className="w-full h-full object-cover object-[center_25%]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/62 to-black/30" />
          </div>
          <div className="relative z-10 max-w-md space-y-4">
            <h2
              className="pub-hero-enter text-2xl lg:text-[2.15rem] font-bold tracking-[-0.03em] leading-tight text-white"
              style={{ '--d': '40ms' } as React.CSSProperties}
            >
              Join Nyeri Errands Connect
            </h2>
            <p
              className="pub-hero-enter text-sm lg:text-[15px] text-gray-100 font-medium leading-relaxed"
              style={{ '--d': '110ms' } as React.CSSProperties}
            >
              Get errands done, or earn by doing them. Free to join, takes about a minute.
            </p>
            <ul
              className="pub-hero-enter space-y-2.5 text-sm font-bold pt-1"
              style={{ '--d': '180ms' } as React.CSSProperties}
            >
              <li className="flex items-center gap-2 text-white">
                <Check className="w-4 h-4 shrink-0 pub-accent" />
                <span>Customers: no platform fee</span>
              </li>
              <li className="flex items-center gap-2 text-white">
                <Check className="w-4 h-4 shrink-0 pub-accent" />
                <span>Providers: keep 90% of every fee</span>
              </li>
              <li className="flex items-center gap-2 text-white">
                <Check className="w-4 h-4 shrink-0 pub-accent" />
                <span>Chat, ratings and clear rules</span>
              </li>
            </ul>
          </div>
        </aside>

        {/* Right Themed Form Panel */}
        <main className="pub-auth-panel flex items-center justify-center px-5 sm:px-6 lg:px-10 py-8 sm:py-10">
          <div
            className="pub-hero-enter max-w-[440px] w-full space-y-5"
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
              <div className="inline-flex items-center gap-2.5 mb-3">
                <BrandLogo className="w-7 h-7 shrink-0" />
                <span className="font-bold text-base tracking-tight pub-ink">
                  Nyeri Errands Connect
                </span>
              </div>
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
                {/* Role Toggle Switcher */}
                <div className="pub-tabs p-1 rounded-xl grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRole('customer')}
                    className={`py-3 px-3 rounded-lg text-sm sm:text-base font-semibold flex items-center justify-center gap-2 transition-all min-h-[48px] ${role === 'customer'
                      ? 'bg-[var(--pub-primary)] text-[var(--pub-primary-ink)] font-bold'
                      : 'pub-ink-soft hover:text-[var(--pub-ink)]'
                      }`}
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>Customer</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRole('provider')}
                    className={`py-3 px-3 rounded-lg text-sm sm:text-base font-semibold flex items-center justify-center gap-2 transition-all min-h-[48px] ${role === 'provider'
                      ? 'bg-[var(--pub-primary)] text-[var(--pub-primary-ink)] font-bold'
                      : 'pub-ink-soft hover:text-[var(--pub-ink)]'
                      }`}
                  >
                    <Briefcase className="w-4 h-4" />
                    <span>Provider</span>
                  </button>
                </div>

                {/* Dual Role Notice */}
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

                <form onSubmit={handleSubmit} className="space-y-5">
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

            <div className="text-center pt-2">
              <span className="text-sm pub-ink-soft">
                {STRINGS.auth.alreadyRegistered}{' '}
                <Link
                  to="/login"
                  className="font-semibold pub-accent hover:underline"
                >
                  {STRINGS.nav.login}
                </Link>
              </span>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};
