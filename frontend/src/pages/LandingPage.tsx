import React, { useState } from 'react';
import { Link } from 'react-router';
import { PublicHeader } from '../components/layout/PublicHeader';
import { PublicFooter } from '../components/public/PublicFooter';
import { PublicStatsBar } from '../components/public/PublicStatsBar';
import { Accordion } from '../components/common/Accordion';
import { useScrollReveals } from '../components/public/publicTheme';
import {
  HOME_FAQS,
  JOURNEY_STEPS,
  NYERI_ZONE_DETAILS,
  SAFEGUARDS,
  SERVICE_OVERVIEW_CARDS,
} from '../data/publicContent';

const SERVICE_IMAGES: Record<string, string> = {
  shopping: '/images/service-shopping.jpg',
  delivery: '/images/service-delivery.jpg',
  documents: '/images/service-documents.jpg',
  queueing: '/images/service-queueing.jpg',
};

export const LandingPage: React.FC = () => {
  const [journeyRole, setJourneyRole] = useState<'customer' | 'provider'>('customer');
  const [selectedZone, setSelectedZone] = useState<(typeof NYERI_ZONE_DETAILS)[number]['name']>(
    NYERI_ZONE_DETAILS[0].name,
  );

  useScrollReveals();

  const steps = JOURNEY_STEPS[journeyRole];
  const activeZone =
    NYERI_ZONE_DETAILS.find((z) => z.name === selectedZone) || NYERI_ZONE_DETAILS[0];

  return (
    <div className="pub-page font-sans">
      <PublicHeader />

      <main>
        {/* 1. Split Hero with Theme Aura & Staggered Entrance */}
        <section className="pub-hero pt-24 pb-12 sm:pt-28 sm:pb-14 lg:pt-32 lg:pb-16">
          <div className="relative z-10 max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-12 lg:gap-16 items-center">
              <div className="min-w-0">
                <span
                  className="pub-eyebrow pub-hero-enter mb-4"
                  style={{ '--d': '0ms' } as React.CSSProperties}
                >
                  <span className="pub-brand-dot pub-pulse-dot !w-1.5 !h-1.5" aria-hidden="true" />
                  <span>Nyeri CBD · Karatina · Ruringu · Kamakwa · Mukurweini · Othaya</span>
                </span>

                <h1
                  className="pub-hero-enter text-[2.15rem] sm:text-5xl lg:text-[3.4rem] 2xl:text-[3.8rem] font-extrabold tracking-[-0.045em] leading-[1.06] mb-5 pub-ink"
                  style={{ '--d': '80ms' } as React.CSSProperties}
                >
                  Where everyday errands across Nyeri get handled right.
                </h1>

                <p
                  className="pub-hero-enter text-base sm:text-[17.5px] pub-ink-soft font-medium leading-relaxed max-w-[46ch] mb-7"
                  style={{ '--d': '150ms' } as React.CSSProperties}
                >
                  Hire verified local runners for shopping, boda delivery, stamped documents, and
                  queue standby - with clear upfront fees and direct settlement.
                </p>

                <div
                  className="pub-hero-enter flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3.5"
                  style={{ '--d': '220ms' } as React.CSSProperties}
                >
                  <Link
                    to="/register?role=customer"
                    className="group w-full sm:w-auto pub-btn-primary pub-btn-primary--badged text-base sm:text-[15px]"
                  >
                    <span>Post an errand</span>
                    <span aria-hidden="true" className="pub-btn-badge">
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M5 12h14" />
                        <path d="m12 5 7 7-7 7" />
                      </svg>
                    </span>
                  </Link>
                  <Link
                    to="/register?role=provider"
                    className="w-full sm:w-auto pub-btn-outline text-base sm:text-[15px]"
                  >
                    <span>Become a provider</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </div>

              <div className="min-w-0 relative">
                <div
                  aria-hidden="true"
                  className="pub-hero-back absolute -inset-3 rotate-2 rounded-[38px] pointer-events-none"
                />
                <div className="pub-hero-media relative z-10 rounded-[32px] overflow-hidden border-[6px] border-[var(--pub-surface-raised)]">
                  <img
                    src="/images/hero-courier.jpg"
                    alt="Verified Nyeri Errands Connect courier smiling with delivery parcel"
                    className="w-full h-[380px] sm:h-[500px] object-cover object-[center_22%] block"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/65"
                  />

                  <div className="absolute bottom-5 left-5 right-5 z-10 flex items-center gap-2 text-white/95">
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="shrink-0 text-amber-400"
                      aria-hidden="true"
                    >
                      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                    <p className="text-[13.5px] font-medium">
                      Nyeri Town, Kenya - coverage expanding every month
                    </p>
                  </div>
                </div>

                <div className="pub-media-float absolute bottom-16 -left-3 sm:-left-8 z-20 flex items-center gap-3 rounded-2xl p-3.5 shadow-lg">
                  <div className="w-10 h-10 rounded-full bg-[var(--pub-surface)] border border-[var(--pub-line)] flex items-center justify-center text-xs font-bold pub-ink shrink-0">
                    WK
                  </div>
                  <div>
                    <p className="text-sm font-semibold pub-ink leading-tight">Wanjiku K.</p>
                    <p className="text-xs pub-muted mt-0.5">
                      <span className="text-amber-400" aria-hidden="true">★</span> 4.8 · Karatina
                    </p>
                  </div>
                </div>

                <div className="absolute top-8 -right-2 sm:-right-6 z-20 rounded-2xl bg-[var(--pub-ink)] text-[var(--pub-canvas)] px-4 py-3 border border-white/15 shadow-lg">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] opacity-70">
                    Avg. response
                  </p>
                  <p className="text-2xl font-bold leading-none mt-1">12 min</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <PublicStatsBar />

        {/* 2. Four Core Services */}
        <section className="pub-section--tinted py-16 sm:py-20 lg:py-24">
          <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
            <div
              data-reveal=""
              className="mb-10"
            >
              <div>
                <span className="pub-eyebrow mb-3">Four Core Services</span>
                <h2 className="text-[1.85rem] sm:text-4xl lg:text-[2.45rem] font-bold tracking-[-0.035em] leading-[1.12] pub-ink">
                  Everyday tasks handled across six zones.
                </h2>
                <p className="text-base pub-ink-soft mt-3 max-w-[540px] leading-relaxed">
                  Providers list one service and one Nyeri area. Only active, unblocked runners appear
                  when you request.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-6">
              {SERVICE_OVERVIEW_CARDS.map((card, idx) => (
                <Link
                  key={card.id}
                  to={card.href}
                  data-reveal=""
                  style={{ '--reveal-delay': `${idx * 75}ms` } as React.CSSProperties}
                  className="group pub-service-card rounded-[20px] overflow-hidden flex flex-col"
                >
                  <div className="aspect-[4/3] overflow-hidden bg-[var(--pub-surface)] border-b border-[var(--pub-line-soft)]">
                    <img
                      src={SERVICE_IMAGES[card.id]}
                      alt={`${card.title} service in Nyeri County`}
                      loading="lazy"
                      className="w-full h-full object-cover object-[center_20%] group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
                        <h3 className="text-lg font-bold pub-ink">{card.title}</h3>
                        <span className="pub-pill text-xs font-bold px-2.5 py-1 rounded-full whitespace-nowrap">
                          {card.fee}
                        </span>
                      </div>
                      <p className="text-[14.5px] pub-ink-soft leading-relaxed mb-4">{card.desc}</p>
                    </div>
                    <span className="text-sm font-bold pub-accent group-hover:underline underline-offset-4">
                      {card.ctaLabel}
                    </span>
                  </div>
                </Link>
              ))}
            </div>

            <div
              data-reveal=""
              className="mt-10 text-center flex justify-center"
            >
              <Link
                to="/services"
                className="w-full sm:w-auto pub-btn-primary pub-btn-primary--badged text-base sm:text-[15px]"
              >
                <span>Explore all services &amp; tips</span>
                <span aria-hidden="true" className="pub-btn-badge">→</span>
              </Link>
            </div>
          </div>
        </section>

        {/* 3. Editorial About + Interactive 6-Zone Explorer */}
        <section className="py-16 sm:py-20 lg:py-24">
          <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-10 lg:gap-16 items-center">
            <div
              data-reveal=""
              className="pub-photo-frame relative max-w-md mx-auto md:max-w-none w-full aspect-square rounded-[22px] overflow-hidden"
            >
              <img
                src="/images/about-us.jpg"
                alt="Trusted runner completing direct customer handover along Kimathi Way in Nyeri"
                loading="lazy"
                className="w-full h-full object-cover object-[center_22%]"
              />
              <span className="absolute left-4 bottom-4 px-3.5 py-2 rounded-full bg-black/80 backdrop-blur-md border border-white/20 text-xs font-semibold text-white">
                Kimathi Way · Direct Customer Handover
              </span>
            </div>

            <div
              data-reveal=""
              style={{ '--reveal-delay': '100ms' } as React.CSSProperties}
              className="min-w-0"
            >
              <span className="pub-eyebrow mb-3">About Nyeri Errands Connect</span>
              <h2 className="text-[1.85rem] sm:text-4xl lg:text-[2.35rem] font-bold tracking-[-0.03em] leading-[1.14] pub-ink">
                Built around how Nyeri County actually moves.
              </h2>
              <p className="text-base pub-ink-soft leading-relaxed mt-4 max-w-[52ch]">
                From Mudavadi Market stalls and county offices on Kimathi Way to family homesteads
                across Othaya and Karatina, we connect households short on time with trustworthy
                local runners ready to work.
              </p>
              <p className="text-base pub-ink-soft leading-relaxed mt-3.5 max-w-[52ch]">
                We never mark up groceries or lock shopping budgets inside in-app wallets. Fees sit
                upfront before dispatch, conversations stay private between matched users, and
                payment moves directly via Cash or M-Pesa.
              </p>

              {/* Interactive 6-Zone Explorer */}
              <div className="pub-card--static rounded-2xl p-4 mt-6">
                <div className="flex flex-wrap gap-1.5 mb-3" role="group" aria-label="Explore Nyeri County areas">
                  {NYERI_ZONE_DETAILS.map((zone) => (
                    <button
                      key={zone.name}
                      type="button"
                      aria-pressed={selectedZone === zone.name}
                      onClick={() => setSelectedZone(zone.name)}
                      className="pub-filter-pill px-3 py-1.5 rounded-full text-xs font-semibold min-h-[34px]"
                    >
                      {zone.name}
                    </button>
                  ))}
                </div>
                <p key={activeZone.name} className="pub-swap-in text-[13.5px] pub-ink-soft leading-relaxed">
                  <strong className="pub-forest-mid font-bold">{activeZone.name}:</strong>{' '}
                  {activeZone.desc}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 my-6">
                <div className="pub-card--static rounded-2xl p-3.5">
                  <b className="block text-xl font-bold pub-ink tracking-tight">6 Areas</b>
                  <span className="text-xs pub-muted">CBD to Othaya &amp; Karatina</span>
                </div>
                <div className="pub-card--static rounded-2xl p-3.5">
                  <b className="block text-xl font-bold pub-ink tracking-tight">10% Fee</b>
                  <span className="text-xs pub-muted">Provider-only commission</span>
                </div>
                <div className="pub-card--static rounded-2xl p-3.5">
                  <b className="block text-xl font-bold pub-ink tracking-tight">48h Cover</b>
                  <span className="text-xs pub-muted">Auto-confirm protection</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <Link
                  to="/about"
                  className="w-full sm:w-auto pub-btn-soft text-base sm:text-[15px]"
                >
                  Read our story &amp; FAQ →
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Interactive "Start your journey" */}
        <section className="pub-section--tinted py-16 sm:py-20 lg:py-24">
          <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
            <div
              data-reveal=""
              className="flex flex-col sm:flex-row sm:items-end justify-between gap-5 mb-9 sm:mb-11"
            >
              <div>
                <span className="pub-eyebrow mb-3">How it works</span>
                <h2 className="text-[1.85rem] sm:text-4xl lg:text-[2.35rem] font-bold tracking-[-0.03em] leading-[1.14] pub-ink">
                  Start your journey.
                </h2>
              </div>

              <div
                role="tablist"
                aria-label="Journey role"
                className="pub-tabs w-full sm:w-auto grid grid-cols-2 sm:inline-grid rounded-full p-1 gap-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={journeyRole === 'customer'}
                  onClick={() => setJourneyRole('customer')}
                  className="pub-tab px-4 py-2 rounded-full text-sm font-semibold min-h-[42px]"
                >
                  Customer journey
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={journeyRole === 'provider'}
                  onClick={() => setJourneyRole('provider')}
                  className="pub-tab px-4 py-2 rounded-full text-sm font-semibold min-h-[42px]"
                >
                  Provider journey
                </button>
              </div>
            </div>

            <div key={journeyRole} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {steps.map((s, idx) => (
                <article
                  key={s.step}
                  style={{ '--d': `${idx * 60}ms` } as React.CSSProperties}
                  className="pub-swap-in pub-card rounded-[18px] p-5 sm:p-6"
                >
                  <span className="pub-pill inline-flex items-center px-2.5 py-1 rounded-full text-[11.5px] font-bold uppercase tracking-wider mb-3.5">
                    {s.step}
                  </span>
                  <h3 className="text-[17px] font-bold pub-ink mb-2">{s.title}</h3>
                  <p className="text-[14.5px] pub-ink-soft leading-relaxed">{s.desc}</p>
                </article>
              ))}
            </div>

            <div
              data-reveal=""
              className="mt-8 pt-6 border-t border-[var(--pub-line-soft)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <Link
                to={journeyRole === 'customer' ? '/register?role=customer' : '/register?role=provider'}
                className="w-full sm:w-auto pub-btn-primary pub-btn-primary--badged text-base sm:text-[15px]"
              >
                <span>
                  {journeyRole === 'customer'
                    ? 'Start your first errand'
                    : 'Apply as a runner'}
                </span>
                <span aria-hidden="true" className="pub-btn-badge">→</span>
              </Link>
              <span className="text-sm pub-muted font-medium">
                Typical rates KES 250–500 · KES 0 customer booking fee
              </span>
            </div>
          </div>
        </section>

        {/* 5. 6-Card Built-In Safeguards Bento */}
        <section className="py-16 sm:py-20 lg:py-24">
          <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
            <div data-reveal="" className="mb-9">
              <span className="pub-eyebrow mb-3">Built-In Safeguards</span>
              <h2 className="text-[1.85rem] sm:text-4xl lg:text-[2.35rem] font-bold tracking-[-0.03em] leading-[1.14] pub-ink">
                Clear rules protecting both sides.
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {SAFEGUARDS.map((item, idx) => (
                <article
                  key={item.num}
                  data-reveal=""
                  style={{ '--reveal-delay': `${idx * 65}ms` } as React.CSSProperties}
                  className="pub-card rounded-[18px] p-6 flex flex-col justify-start"
                >
                  <span className="pub-num-badge w-8 h-8 text-[13px] mb-4">{item.num}</span>
                  <h3 className="text-[17px] font-bold pub-ink mb-2 tracking-tight">
                    {item.title}
                  </h3>
                  <p className="text-[14.5px] pub-ink-soft leading-relaxed">{item.desc}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 6. Rounded Quick Registration CTA Showcase */}
        <section className="pb-16 sm:pb-20 lg:pb-24">
          <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
            <div
              data-reveal=""
              className="pub-cta-band rounded-[26px] p-7 sm:p-12 lg:p-14"
            >
              <div
                aria-hidden="true"
                className="absolute inset-0 lg:left-auto lg:w-[54%] pointer-events-none"
              >
                <img
                  src="/images/auth-side-panel.jpg"
                  alt=""
                  loading="lazy"
                  className="w-full h-full object-cover object-[center_26%] grayscale opacity-25 lg:opacity-45"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(90deg, var(--pub-surface-raised) 0%, color-mix(in srgb, var(--pub-surface-raised) 76%, transparent) 55%, color-mix(in srgb, var(--pub-surface-raised) 28%, transparent) 100%)',
                  }}
                />
              </div>

              <div className="relative z-10 max-w-[540px]">
                <span className="pub-eyebrow mb-3.5">Quick Registration</span>
                <h2 className="text-[1.9rem] sm:text-[2.5rem] font-bold tracking-[-0.035em] leading-[1.1] mb-4 pub-ink">
                  Create your account in minutes.
                </h2>
                <p className="text-base sm:text-[17px] pub-ink-soft font-medium leading-relaxed mb-7">
                  Accounts remain single-role (Customer or Provider) so your workspace stays
                  uncluttered from the very first tap.
                </p>
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3.5">
                  <Link
                    to="/register?role=customer"
                    className="w-full sm:w-auto pub-btn-primary pub-btn-primary--badged text-base sm:text-[15px]"
                  >
                    <span>Create customer profile</span>
                    <span aria-hidden="true" className="pub-btn-badge">→</span>
                  </Link>
                  <Link
                    to="/register?role=provider"
                    className="w-full sm:w-auto pub-btn-outline text-base sm:text-[15px]"
                  >
                    Become a provider
                  </Link>
                </div>
                <span className="block mt-5 text-sm pub-ink-soft font-medium">
                  Already have an account?{' '}
                  <Link
                    to="/login"
                    className="pub-accent font-bold underline underline-offset-4"
                  >
                    Sign in here
                  </Link>
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 7. Frequently Asked Accordion */}
        <section className="pub-section--tinted py-16 sm:py-20 lg:py-24">
          <div className="max-w-[820px] mx-auto px-4 sm:px-6">
            <div data-reveal="" className="text-center mb-8 sm:mb-10">
              <span className="pub-eyebrow mb-3">Questions Answered</span>
              <h2 className="text-[1.8rem] sm:text-[2.35rem] font-bold tracking-[-0.03em] pub-ink">
                Frequently asked.
              </h2>
            </div>
            <div data-reveal="" style={{ '--reveal-delay': '80ms' } as React.CSSProperties}>
              <Accordion items={[...HOME_FAQS]} variant="minimal" />
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
};
