import React, { useState } from 'react';
import { Link } from 'react-router';
import {
  Award,
  Banknote,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Flag,
  Lock,
  Star,
  Zap,
} from 'lucide-react';
import { PublicHeader } from '../components/layout/PublicHeader';
import { PublicSubHero } from '../components/public/PublicSubHero';
import { PublicClosingBand } from '../components/public/PublicClosingBand';
import { PublicFooter } from '../components/public/PublicFooter';
import { useScrollReveals } from '../components/public/publicTheme';
import { JOURNEY_STEPS } from '../data/publicContent';

const LIFECYCLE_STAGES = [
  { label: 'Pending', desc: 'Customer sends the request', actor: 'Customer', Icon: Clock },
  { label: 'Accepted', desc: 'Provider accepts. Chat opens', actor: 'Provider', Icon: CheckCircle2 },
  { label: 'In progress', desc: 'Provider starts the errand', actor: 'Provider', Icon: Zap },
  {
    label: 'Completed',
    desc: 'Provider marks done, optional photo',
    actor: 'Provider',
    Icon: Camera,
  },
  {
    label: 'Confirmed',
    desc: 'Customer confirms, or auto after 48h',
    actor: 'Customer',
    Icon: Award,
  },
] as const;

const PROTECTION_RULES = [
  {
    title: 'Payment',
    desc: 'Customers pay the provider directly, in cash or M-Pesa. The platform takes 10% from the provider only. Example: KES 350 fee, KES 35 commission, KES 315 earned.',
    Icon: Banknote,
  },
  {
    title: 'Response times',
    desc: 'Providers should answer Express requests within 15 minutes and standard ones within 1 hour 30 minutes. If not, you can re-send to others.',
    Icon: Clock,
  },
  {
    title: 'Ratings',
    desc: 'Only the customer of a confirmed errand can rate it, once, from 1 to 5 stars with an optional comment.',
    Icon: Star,
  },
  {
    title: 'Private chat',
    desc: 'Only you and your provider can read the chat. It stays closed for rejected or cancelled errands.',
    Icon: Lock,
  },
  {
    title: 'Scheduled errands',
    desc: 'Schedule at least 4 hours ahead. Both sides get in-app reminders 24 hours and 1 hour before.',
    Icon: Calendar,
  },
  {
    title: 'Problem reports',
    desc: 'Describe the issue in 10 to 500 characters. An admin upholds or dismisses it. Serious reports give the runner a strike: 2 strikes turn Express off for 30 days, 3 hide them for at least 7 days, until the Nyeri team has reviewed them.',
    Icon: Flag,
  },
] as const;

export const HowItWorksPage: React.FC = () => {
  const [roleTab, setRoleTab] = useState<'customer' | 'provider'>('customer');
  useScrollReveals();

  return (
    <div className="pub-page font-sans">
      <PublicHeader />

      <PublicSubHero
        crumb="How it works"
        title="Exactly what happens, step by step"
      />

      {/* Interactive Role Step Cards */}
      <section className="pt-10 pb-16 sm:pt-12 sm:pb-20 lg:pb-24">
        <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
          <div data-reveal="" className="text-center mb-9 sm:mb-10">
            <div
              role="tablist"
              aria-label="Choose flow"
              className="pub-tabs w-full max-w-sm sm:w-auto sm:max-w-none grid grid-cols-2 sm:inline-grid mx-auto p-1 rounded-full gap-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={roleTab === 'customer'}
                onClick={() => setRoleTab('customer')}
                className="pub-tab px-4 sm:px-5 py-2.5 rounded-full text-sm font-semibold min-h-[44px]"
              >
                I need an errand
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={roleTab === 'provider'}
                onClick={() => setRoleTab('provider')}
                className="pub-tab px-4 sm:px-5 py-2.5 rounded-full text-sm font-semibold min-h-[44px]"
              >
                I want to earn
              </button>
            </div>
          </div>

          <div key={roleTab} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {JOURNEY_STEPS[roleTab].map((step, index) => (
              <div
                key={step.title}
                style={{ '--d': `${index * 60}ms` } as React.CSSProperties}
                className="pub-swap-in pub-card rounded-2xl p-6"
              >
                <span className="pub-num-badge w-7 h-7 text-xs mb-4">{index + 1}</span>
                <h3 className="text-lg font-bold pub-ink mb-2">{step.title}</h3>
                <p className="text-[15px] pub-ink-soft leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5-Stage Errand Lifecycle */}
      <section className="pub-section--tinted py-16 sm:py-20 lg:py-24">
        <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
          <div data-reveal="" className="text-center max-w-[600px] mx-auto mb-10 sm:mb-12">
            <span className="pub-eyebrow mb-3">Errand lifecycle</span>
            <h2 className="text-[1.8rem] sm:text-4xl lg:text-[2.3rem] font-bold tracking-[-0.03em] leading-[1.12] mb-3 pub-ink">
              Every errand moves through the same stages
            </h2>
            <p className="text-base pub-ink-soft leading-relaxed">
              Each change is a button press by the right person. Nothing happens behind your back.
            </p>
          </div>

          <div className="relative grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-7 text-center">
            <div
              aria-hidden="true"
              className="hidden lg:block absolute top-[24px] left-[10%] right-[10%] h-px bg-[var(--pub-line-strong)]"
            />
            {LIFECYCLE_STAGES.map(({ label, desc, actor, Icon }, idx) => (
              <div
                key={label}
                data-reveal=""
                style={{ '--reveal-delay': `${idx * 70}ms` } as React.CSSProperties}
                className="relative z-10 flex flex-col items-center"
              >
                <div className="w-12 h-12 rounded-full bg-[var(--pub-primary)] text-[var(--pub-primary-ink)] grid place-items-center mb-3 ring-4 ring-[var(--pub-surface)] shadow-md">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold pub-ink mb-1.5">{label}</h3>
                <p className="text-[15px] pub-ink-soft leading-relaxed max-w-[260px]">{desc}</p>
                <span className="pub-pill inline-block mt-2.5 text-xs font-semibold px-3 py-1 rounded-full">
                  {actor}
                </span>
              </div>
            ))}
          </div>

          <p className="text-center text-sm pub-muted mt-8 leading-relaxed">
            Customers can cancel while an errand is pending or accepted. Providers can reject a
            pending request.
          </p>
        </div>
      </section>

      {/* What Protects Both Sides */}
      <section className="py-16 sm:py-20 lg:py-24">
        <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
          <div data-reveal="" className="text-center mb-9 sm:mb-10">
            <span className="pub-eyebrow mb-3">The rules</span>
            <h2 className="text-[1.8rem] sm:text-4xl lg:text-[2.3rem] font-bold tracking-[-0.03em] pub-ink">
              What protects both sides
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 mb-12 sm:mb-14">
            {PROTECTION_RULES.map(({ title, desc, Icon }, idx) => (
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

          {/* Express Eligibility Highlight Card */}
          <div
            data-reveal=""
            className="pub-card-featured rounded-2xl p-6 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6"
          >
            <div>
              <h3 className="text-xl sm:text-2xl font-bold tracking-tight mb-2.5 pub-ink">
                How Express eligibility works
              </h3>
              <p className="text-base pub-ink-soft font-medium max-w-[540px] leading-relaxed">
                No subscription. A provider qualifies with a 4.0+ rating across at least 5 rated
                errands, or by admin verification, and must have fewer than 2 active strikes. They then choose
                whether to accept Express. Drop below 4.0 without verification and eligibility ends
                automatically.
              </p>
            </div>
            <Link
              to="/register?role=customer"
              className="w-full md:w-auto shrink-0 pub-btn-primary text-base sm:text-[15px]"
            >
              Get started
            </Link>
          </div>
        </div>
      </section>

      <PublicClosingBand
        title="See it in action"
        subtitle="Create a free account and post your first errand."
        primaryLabel="Sign up as a customer"
        primaryTo="/register?role=customer"
        secondaryLabel="Read the FAQ"
        secondaryTo="/about#faq"
      />
      <PublicFooter />
    </div>
  );
};
