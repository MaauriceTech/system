import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import { ImageSlot } from '../common/ImageSlot';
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

      <div className="min-h-screen pt-16 sm:pt-[70px] grid grid-cols-1 md:grid-cols-[0.88fr_1.12fr] lg:grid-cols-2">
        <aside className="hidden md:flex relative bg-black text-white p-8 lg:p-14 flex-col justify-end overflow-hidden border-r border-[var(--pub-line-soft)]">
          <div className="absolute inset-0">
            <ImageSlot
              slot="auth_panel"
              className="w-full h-full object-cover object-[center_25%]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/62 to-black/30" />
          </div>
          <div className="relative z-10 max-w-md space-y-4">
            <h2
              className="pub-hero-enter text-3xl sm:text-[2.15rem] font-bold tracking-[-0.03em] leading-tight text-white"
              style={{ '--d': '40ms' } as React.CSSProperties}
            >
              {asideTitle}
            </h2>
            <p
              className="pub-hero-enter text-[15px] text-gray-100 font-medium leading-relaxed"
              style={{ '--d': '110ms' } as React.CSSProperties}
            >
              {asideSubtitle}
            </p>
            <ul
              className="pub-hero-enter space-y-2.5 text-sm font-bold pt-1"
              style={{ '--d': '180ms' } as React.CSSProperties}
            >
              {asidePoints.map((point) => (
                <li key={point} className="flex items-center gap-2 text-white">
                  <Check className="w-4 h-4 shrink-0 pub-accent" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        <main className="pub-auth-panel flex items-center justify-center px-5 sm:px-6 lg:px-12 py-10">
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
              <div className="inline-flex items-center gap-2.5 mb-4">
                <BrandLogo className="w-7 h-7 shrink-0" />
                <span className="font-bold text-base tracking-tight pub-ink">
                  Nyeri Errands Connect
                </span>
              </div>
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
      </div>
    </div>
  );
};
