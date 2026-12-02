import React from 'react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '../common/BrandLogo';

export const PublicFooter: React.FC<{ solidBlack?: boolean }> = () => {
  return (
    <footer className="pub-footer pt-12 sm:pt-14 pb-10 text-sm">
      <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr] gap-9 pb-10 border-b border-[var(--pub-line-soft)]">
          <div>
            <Link
              to="/"
              className="inline-flex items-center gap-2.5 font-bold text-base tracking-tight pub-ink mb-3"
            >
              <BrandLogo className="w-6 h-6 shrink-0" />
              <span>Nyeri Errands Connect</span>
            </Link>
            <p className="leading-relaxed max-w-[320px] pub-ink-soft font-medium text-[15px]">
              Community errand marketplace for Nyeri County. Shopping, delivery, document
              collection, and queueing with upfront fees.
            </p>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider pub-ink mb-3.5">
              Explore
            </h4>
            <ul className="space-y-2.5 font-medium">
              <li>
                <Link to="/" className="pub-ink-soft hover:text-[var(--pub-primary)] transition-colors">
                  Home
                </Link>
              </li>
              <li>
                <Link to="/services" className="pub-ink-soft hover:text-[var(--pub-primary)] transition-colors">
                  Services &amp; Pricing
                </Link>
              </li>
              <li>
                <Link to="/how-it-works" className="pub-ink-soft hover:text-[var(--pub-primary)] transition-colors">
                  How it works
                </Link>
              </li>
              <li>
                <Link to="/for-providers" className="pub-ink-soft hover:text-[var(--pub-primary)] transition-colors">
                  For providers
                </Link>
              </li>
              <li>
                <Link to="/about" className="pub-ink-soft hover:text-[var(--pub-primary)] transition-colors">
                  About &amp; FAQ
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider pub-ink mb-3.5">
              Accounts
            </h4>
            <ul className="space-y-2.5 font-medium">
              <li>
                <Link
                  to="/register?role=customer"
                  className="pub-ink-soft hover:text-[var(--pub-primary)] transition-colors"
                >
                  Customer sign up
                </Link>
              </li>
              <li>
                <Link
                  to="/register?role=provider"
                  className="pub-ink-soft hover:text-[var(--pub-primary)] transition-colors"
                >
                  Provider sign up
                </Link>
              </li>
              <li>
                <Link to="/login" className="pub-ink-soft hover:text-[var(--pub-primary)] transition-colors">
                  Sign in
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider pub-ink mb-3.5">
              Nyeri Areas
            </h4>
            <ul className="space-y-2.5 pub-ink-soft font-medium">
              <li>Nyeri CBD · Ruringu</li>
              <li>Karatina · Kamakwa</li>
              <li>Mukurweini · Othaya</li>
            </ul>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 text-xs sm:text-sm pub-muted font-medium leading-relaxed">
          <span>© 2026 Nyeri Errands Connect · Kimathi Way, Nyeri</span>
          <span>KES 0 customer platform fee · Flat 10% provider commission via M-Pesa STK Push</span>
        </div>
      </div>
    </footer>
  );
};
