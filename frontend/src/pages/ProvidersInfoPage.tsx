import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Banknote,
  Calendar,
  Clock,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { PublicHeader } from '../components/layout/PublicHeader';
import { PublicSubHero } from '../components/public/PublicSubHero';
import { PublicClosingBand } from '../components/public/PublicClosingBand';
import { PublicFooter } from '../components/public/PublicFooter';
import { useScrollReveals } from '../components/public/publicTheme';
import { JOURNEY_STEPS } from '../data/publicContent';

const PROVIDER_TOOLS = [
  {
    title: 'You set the price',
    desc: "Charge between KES 50 and 5,000, plus an optional Express fee that can't be lower than your standard price.",
    Icon: Banknote,
  },
  {
    title: 'You control availability',
    desc: 'Switch on or off anytime. The system never changes it for you, and accepting one errand never cancels another.',
    Icon: Clock,
  },
  {
    title: 'Ratings build your ranking',
    desc: 'Matches are ranked by rating, then completed errands. Good work moves you up the list.',
    Icon: TrendingUp,
  },
  {
    title: 'Earn Express access',
    desc: 'A 4.0+ rating across 5 rated errands, or admin verification, unlocks higher-value Express requests.',
    Icon: Zap,
  },
  {
    title: 'Dashboard',
    desc: 'Track pending requests, completed errands, average rating, weekly earnings and upcoming scheduled jobs.',
    Icon: Calendar,
  },
  {
    title: 'Phone-first',
    desc: 'Designed for smartphones and light data use, so you can work on the move.',
    Icon: Smartphone,
  },
] as const;

export const ProvidersInfoPage: React.FC = () => {
  const [fee, setFee] = useState(350);
  useScrollReveals();

  const commission = Math.round(fee * 0.1);
  const earned = fee - commission;
  const errandsUntilCap = Math.ceil(500 / commission);

  return (
    <div className="pub-page font-sans">
      <PublicHeader />

      <PublicSubHero
        crumb="For providers"
        title="Turn your time into steady income"
        actions={
          <Link
            to="/register?role=provider"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--pub-primary)] text-[var(--pub-primary-ink)] text-xs sm:text-sm font-bold hover:brightness-105 transition-all min-h-[36px]"
          >
            <span>Become a provider</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        }
      />

      {/* Why Join Grid */}
      <section className="pt-10 pb-16 sm:pt-12 sm:pb-20 lg:pb-24">
        <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
          <div data-reveal="" className="text-center mb-9 sm:mb-10">
            <span className="pub-eyebrow mb-3">Why join</span>
            <h2 className="text-[1.8rem] sm:text-4xl lg:text-[2.3rem] font-bold tracking-[-0.03em] pub-ink">
              Tools that fit independent work
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {PROVIDER_TOOLS.map(({ title, desc, Icon }, idx) => (
              <div
                key={title}
                data-reveal=""
                style={{ '--reveal-delay': `${idx * 65}ms` } as React.CSSProperties}
                className="pub-card rounded-2xl p-6"
              >
                <div className="pub-icon-tile w-10 h-10 rounded-xl grid place-items-center mb-4">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold pub-ink mb-2">{title}</h3>
                <p className="text-[15px] pub-ink-soft leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Commission Split & Interactive Earnings Calculator */}
      <section className="pub-section--tinted py-16 sm:py-20 lg:py-24">
        <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-10 lg:gap-14 items-center">
          <div data-reveal="" className="min-w-0">
            <span className="pub-eyebrow mb-3">Commission</span>
            <h2 className="text-[1.8rem] sm:text-4xl lg:text-[2.25rem] font-bold tracking-[-0.03em] leading-[1.12] mb-3.5 pub-ink">
              A flat 10%, paid by M-Pesa
            </h2>
            <p className="text-base pub-ink-soft leading-relaxed">
              Customers pay you directly. After each confirmed errand, 10% is added to your
              commission balance, which you settle in one STK Push.
            </p>

            <div className="mt-6 space-y-5">
              <div className="flex gap-3.5 items-start">
                <div className="pub-icon-tile w-10 h-10 rounded-lg grid place-items-center shrink-0">
                  <Banknote className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold pub-ink">Pay your full balance</h3>
                  <p className="text-[15px] pub-ink-soft leading-relaxed mt-0.5">
                    Tap Pay, approve the M-Pesa prompt on your phone, and your balance clears.
                  </p>
                </div>
              </div>

              <div className="flex gap-3.5 items-start">
                <div className="pub-icon-tile w-10 h-10 rounded-lg grid place-items-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold pub-ink">Stay visible</h3>
                  <p className="text-[15px] pub-ink-soft leading-relaxed mt-0.5">
                    If your balance reaches KES 500, you&apos;re hidden from new requests until you
                    pay. Your availability setting stays unchanged.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div
            data-reveal=""
            style={{ '--reveal-delay': '90ms' } as React.CSSProperties}
            className="pub-card-featured min-w-0 rounded-2xl p-6 sm:p-8"
          >
            <h3 className="text-xl font-bold pub-ink mb-1">Earnings calculator</h3>
            <p className="text-sm pub-muted mb-5">
              Drag to see what you keep on a single errand.
            </p>

            <div className="flex items-baseline justify-between gap-2 mb-3">
              <label htmlFor="provider-fee-slider" className="text-[15px] font-semibold pub-ink-soft">
                Errand fee
              </label>
              <b className="text-2xl sm:text-3xl font-bold tracking-tight pub-ink">
                KES {fee.toLocaleString()}
              </b>
            </div>

            <input
              id="provider-fee-slider"
              type="range"
              min={50}
              max={2000}
              step={10}
              value={fee}
              onChange={(e) => setFee(Number(e.target.value))}
              className="w-full h-3 rounded-full bg-[var(--pub-line)] accent-[var(--pub-primary)] cursor-pointer mb-6"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="pub-card--static p-4 rounded-xl">
                <small className="block text-xs font-semibold uppercase tracking-wider pub-muted mb-1">
                  Commission (10%)
                </small>
                <b className="text-xl font-bold pub-ink">
                  KES {commission.toLocaleString()}
                </b>
              </div>
              <div className="pub-pill p-4 rounded-xl">
                <small className="block text-xs font-semibold uppercase tracking-wider pub-forest-mid mb-1">
                  You keep
                </small>
                <b className="text-xl font-bold pub-accent">
                  KES {earned.toLocaleString()}
                </b>
              </div>
            </div>

            <p className="mt-4 pt-3.5 border-t border-[var(--pub-line-soft)] text-sm pub-ink-soft leading-relaxed">
              Reaching KES 500 in unpaid commission takes about{' '}
              <strong className="pub-ink">{errandsUntilCap}</strong> errands at this fee.
            </p>
          </div>
        </div>
      </section>

      {/* Getting Started Steps */}
      <section className="py-16 sm:py-20 lg:py-24">
        <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
          <div data-reveal="" className="text-center mb-9 sm:mb-10">
            <span className="pub-eyebrow mb-3">Getting started</span>
            <h2 className="text-[1.8rem] sm:text-4xl lg:text-[2.3rem] font-bold tracking-[-0.03em] pub-ink">
              Live in four steps
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {JOURNEY_STEPS.provider.map((step, index) => (
              <div
                key={step.title}
                data-reveal=""
                style={{ '--reveal-delay': `${index * 70}ms` } as React.CSSProperties}
                className="pub-card rounded-2xl p-6"
              >
                <span className="pub-num-badge w-7 h-7 text-xs mb-4">{index + 1}</span>
                <h3 className="text-lg font-bold pub-ink mb-2">{step.title}</h3>
                <p className="text-[15px] pub-ink-soft leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <PublicClosingBand
        title="Ready to earn in Nyeri?"
        subtitle="Registration is free. One account has one role; to also be a customer, register a second account with a different email."
        primaryLabel="Become a provider"
        primaryTo="/register?role=provider"
        secondaryLabel="Log in"
        secondaryTo="/login"
      />
      <PublicFooter />
    </div>
  );
};
