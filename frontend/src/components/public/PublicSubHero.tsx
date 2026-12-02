import React from 'react';
import { Link } from 'react-router-dom';

interface PublicSubHeroProps {
  crumb: string;
  title: string;
  description?: string;
  eyebrow?: string;
  bgImage?: string;
  actions?: React.ReactNode;
  side?: React.ReactNode;
}

export const PublicSubHero: React.FC<PublicSubHeroProps> = ({
  crumb,
  title,
  actions,
}) => {
  return (
    <div className="pub-breadcrumb-bar pt-20 pb-3.5 sm:pt-[86px] sm:pb-4 border-b border-[var(--pub-line-soft)]">
      <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="Breadcrumb"
          className="text-xs sm:text-sm font-semibold pub-ink-soft flex items-center gap-2 min-h-[32px]"
        >
          <Link to="/" className="pub-accent hover:underline font-bold">
            Home
          </Link>
          <span aria-hidden="true" className="opacity-50">/</span>
          <span aria-current="page" className="pub-ink font-semibold">
            {crumb}
          </span>
        </nav>

        <h1 className="sr-only">{title}</h1>

        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
    </div>
  );
};
