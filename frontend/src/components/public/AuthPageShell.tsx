import React from 'react';
import { Link } from 'react-router';
import { ArrowLeft, Check } from 'lucide-react';
import { PublicHeader } from '../layout/PublicHeader';

interface AuthPageShellProps {
  asideTitle: string;
  asideSubtitle: string;
  asidePoints: string[];
  backTo?: string;
  backLabel?: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

/** Shared two-column atmospheric auth layout used by pre-auth account pages. */
export const AuthPageShell: React.FC<AuthPageShellProps> = ({
  asideTitle,
  asideSubtitle,
  asidePoints,
  backTo = '/login',
  backLabel = 'Back to sign in',
  title,
  subtitle,
  children,
}) => {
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
              to={backTo}
              className="inline-flex items-center gap-2 text-sm font-bold pub-ink-soft hover:text-[var(--pub-primary)] transition-colors min-h-[44px]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{backLabel}</span>
            </Link>

            <div>
              <h1 className="text-[1.75rem] sm:text-[28px] font-bold pub-ink tracking-[-0.03em]">
                {title}
              </h1>
              <p className="mt-1.5 text-base pub-ink-soft font-medium leading-relaxed">
                {subtitle}
              </p>
            </div>

            {children}
          </div>
        </main>
        <aside className="pub-slide-panel">
          <div className="pub-slide-panel-in">
            <h2>{asideTitle}</h2>
            <p>{asideSubtitle}</p>
            <ul className="pub-slide-points">
              {asidePoints.map((point) => (
                <li key={point}>
                  <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
        </div>
      </div>
    </div>
  );
};
