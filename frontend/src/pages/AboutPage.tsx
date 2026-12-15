import React, { useState } from 'react';
import { Banknote, Lock, MapPin, ShieldCheck, Smartphone, Users, Zap } from 'lucide-react';
import { PublicHeader } from '../components/layout/PublicHeader';
import { PublicSubHero } from '../components/public/PublicSubHero';
import { PublicClosingBand } from '../components/public/PublicClosingBand';
import { PublicFooter } from '../components/public/PublicFooter';
import { Accordion } from '../components/common/Accordion';
import { useScrollReveals } from '../components/public/publicTheme';
import { ALL_FAQS, FaqCategory, NYERI_ZONE_DETAILS } from '../data/publicContent';

const PILLARS = [
  {
    title: 'Local Geography First',
    desc: "Built exclusively around Nyeri County's six core sub-zones. Customers only match with available runners active in their specific area.",
    Icon: MapPin,
  },
  {
    title: 'Direct Money Settlement',
    desc: 'Customers pay providers directly in cash or M-Pesa for service fees and items. We never lock up your grocery budget inside an in-app wallet.',
    Icon: Banknote,
  },
  {
    title: 'Merit-Earned Express Tier',
    desc: 'Providers cannot buy Express priority. They must maintain a 4.0★+ rating across at least 5 rated errands, or pass admin verification, and keep fewer than 2 active strikes.',
    Icon: Zap,
  },
  {
    title: 'Mobile-First, Data-Light Design',
    desc: 'Designed for everyday Android phones on limited Kenyan mobile data. Every stage relies on plain buttons - never cluttered multi-step wizards.',
    Icon: Smartphone,
  },
] as const;

const GOVERNANCE = [
  {
    title: 'Privacy Boundaries',
    desc: 'Unauthenticated guests see zero live provider profiles, phones, or reviews. Peer views format names as first name + last initial (e.g., Grace M.) while private chat locks automatically on errand confirmation.',
    Icon: Lock,
  },
  {
    title: 'Immutable Single Roles',
    desc: 'Every account is permanently either a Customer or a Provider (never dual-role), keeping dashboards focused and preventing fake self-reviews or rating manipulation.',
    Icon: ShieldCheck,
  },
  {
    title: 'Admin Oversight & Audit',
    desc: 'County operations admins review Express ID verification requests, review incident reports (a warning, a strike or a suspension, or dismissing the claim), and monitor commission compliance.',
    Icon: Users,
  },
] as const;

const FAQ_FILTER_OPTIONS: readonly { key: 'all' | FaqCategory; label: string }[] = [
  { key: 'all', label: 'All Questions (12)' },
  { key: 'customers', label: 'Ordering & Errands' },
  { key: 'payments', label: 'Money & Fees' },
  { key: 'providers', label: 'Providers & Express' },
  { key: 'safety', label: 'Privacy & Safety' },
];

export const AboutPage: React.FC = () => {
  const [faqCategory, setFaqCategory] = useState<'all' | FaqCategory>('all');
  useScrollReveals();

  const filteredFaqs =
    faqCategory === 'all' ? ALL_FAQS : ALL_FAQS.filter((item) => item.category === faqCategory);

  return (
    <div className="pub-page font-sans">
      <PublicHeader />

      <PublicSubHero
        crumb="About & FAQ"
        title="Built around how Nyeri actually moves."
      />

      {/* 2. Local Story & Philosophy */}
      <section className="pt-10 pb-16 sm:pt-12 sm:pb-20 lg:pb-24">
        <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-10 lg:gap-14 items-center">
          <div
            data-reveal=""
            className="pub-photo-frame max-w-lg mx-auto md:max-w-none w-full rounded-2xl overflow-hidden aspect-[4/3]"
          >
            <img
              src="/images/real/about-us.jpg"
              alt="Trusted community errand handover in Nyeri town"
              loading="lazy"
              className="w-full h-full object-cover object-[center_20%]"
            />
          </div>

          <div
            data-reveal=""
            style={{ '--reveal-delay': '90ms' } as React.CSSProperties}
            className="min-w-0"
          >
            <span className="pub-eyebrow mb-3">Why we built this</span>
            <h2 className="text-[1.8rem] sm:text-3xl lg:text-[2.2rem] font-bold tracking-[-0.03em] leading-[1.12] mb-3.5 pub-ink">
              Everyday trust, formalized without adding red tape
            </h2>
            <p className="text-base pub-ink-soft leading-relaxed">
              Spending three hours in a queue at Huduma Centre or coordinating multiple matatu stage
              parcels shouldn&apos;t derail a workday - especially when dependable boda riders and
              youth across Nyeri are looking for honest, flexible earnings.
            </p>
            <p className="text-base pub-ink-soft leading-relaxed mt-3.5">
              Instead of acting as a heavy middleman that marks up shop prices or hides fees, Nyeri
              Errands Connect keeps the structure direct: clear listed fees, private errand chat,
              verified post-completion ratings, and straight cash or M-Pesa handoffs.
            </p>
            <blockquote className="pub-blockquote mt-5 p-4 rounded-r-xl text-[15px] font-medium leading-relaxed">
              &ldquo;No hidden customer surcharges. No markups on market items. Just transparent fees
              agreed upfront and accountability earned job by job.&rdquo;
            </blockquote>
          </div>
        </div>
      </section>

      {/* 3. Four Core Operating Principles */}
      <section className="pub-section--tinted py-16 sm:py-20 lg:py-24">
        <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
          <div data-reveal="" className="text-center max-w-[600px] mx-auto mb-9 sm:mb-11">
            <span className="pub-eyebrow mb-3">Our principles</span>
            <h2 className="text-[1.8rem] sm:text-4xl lg:text-[2.3rem] font-bold tracking-[-0.03em] mb-3 pub-ink">
              Four pillars that shape every screen
            </h2>
            <p className="text-base pub-ink-soft leading-relaxed">
              Every business rule in the platform exists to protect real residents, elderly
              relatives, and independent providers.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {PILLARS.map(({ title, desc, Icon }, idx) => (
              <div
                key={title}
                data-reveal=""
                style={{ '--reveal-delay': `${idx * 70}ms` } as React.CSSProperties}
                className="pub-card rounded-2xl p-6 flex items-start gap-4"
              >
                <div className="pub-icon-tile w-10 h-10 rounded-xl grid place-items-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold pub-ink mb-1.5">{title}</h3>
                  <p className="text-[15px] pub-ink-soft leading-relaxed">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Honest Platform Economics Breakdown */}
      <section className="py-16 sm:py-20 lg:py-24">
        <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
          <div data-reveal="" className="text-center max-w-[600px] mx-auto">
            <span className="pub-eyebrow mb-3">Transparent pricing model</span>
            <h2 className="text-[1.8rem] sm:text-4xl lg:text-[2.3rem] font-bold tracking-[-0.03em] mb-3 pub-ink">
              How money actually moves
            </h2>
            <p className="text-base pub-ink-soft leading-relaxed">
              When a customer books a standard shopping or delivery errand (for example at KES 350),
              here is the exact financial split.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 mt-9">
            <div
              data-reveal=""
              style={{ '--reveal-delay': '0ms' } as React.CSSProperties}
              className="pub-card rounded-2xl p-6 sm:p-7"
            >
              <div className="text-3xl font-bold tracking-[-0.03em] pub-ink mb-2">
                KES 0
              </div>
              <h3 className="text-[17px] font-bold pub-ink mb-2">
                Customer platform fee
              </h3>
              <p className="text-[15px] pub-ink-soft leading-relaxed">
                You see KES 350 upfront and pay the provider KES 350 directly upon completion (plus
                actual stall receipts if shopping). Zero booking surcharge.
              </p>
            </div>

            <div
              data-reveal=""
              style={{ '--reveal-delay': '75ms' } as React.CSSProperties}
              className="pub-card-featured rounded-2xl p-6 sm:p-7"
            >
              <div className="text-3xl font-bold tracking-[-0.03em] pub-accent mb-2">
                KES 315
              </div>
              <h3 className="text-[17px] font-bold pub-ink mb-2">Provider keeps 90%</h3>
              <p className="text-[15px] pub-ink-soft leading-relaxed">
                On a KES 350 errand, KES 315 is pure net income retained immediately by the rider or
                runner when paid by the customer.
              </p>
            </div>

            <div
              data-reveal=""
              style={{ '--reveal-delay': '150ms' } as React.CSSProperties}
              className="pub-card rounded-2xl p-6 sm:p-7 sm:col-span-2 lg:col-span-1"
            >
              <div className="text-3xl font-bold tracking-[-0.03em] pub-ink mb-2">
                KES 35
              </div>
              <h3 className="text-[17px] font-bold pub-ink mb-2">
                10% platform commission
              </h3>
              <p className="text-[15px] pub-ink-soft leading-relaxed">
                Added to the provider&apos;s ledger only when confirmed, and paid later via 1-tap
                Safaricom M-Pesa STK Push. Accounts pause new jobs only at ≥ KES 500 owed.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Nyeri Service Coverage Directory */}
      <section className="pub-section--tinted py-16 sm:py-20 lg:py-24">
        <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
          <div data-reveal="" className="text-center max-w-[600px] mx-auto">
            <span className="pub-eyebrow mb-3">County coverage</span>
            <h2 className="text-[1.8rem] sm:text-4xl lg:text-[2.3rem] font-bold tracking-[-0.03em] mb-3 pub-ink">
              Serving six active zones across Nyeri County
            </h2>
            <p className="text-base pub-ink-soft leading-relaxed">
              Providers choose the zone they know best. Common local errands across each area
              include:
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 mt-8">
            {NYERI_ZONE_DETAILS.map((zone, idx) => (
              <div
                key={zone.name}
                data-reveal=""
                style={{ '--reveal-delay': `${idx * 60}ms` } as React.CSSProperties}
                className="pub-card rounded-2xl p-6"
              >
                <div className="flex items-center gap-2 mb-2">
                  <MapPin className="w-[18px] h-[18px] pub-accent shrink-0" />
                  <h3 className="text-lg font-bold pub-ink">{zone.name}</h3>
                </div>
                <p className="text-[15px] pub-ink-soft leading-relaxed">{zone.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Governance, Privacy & Safety Matrix */}
      <section className="py-16 sm:py-20 lg:py-24">
        <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
          <div data-reveal="" className="text-center max-w-[600px] mx-auto mb-10 sm:mb-11">
            <span className="pub-eyebrow mb-3">Governance &amp; privacy</span>
            <h2 className="text-[1.8rem] sm:text-4xl lg:text-[2.3rem] font-bold tracking-[-0.03em] mb-3 pub-ink">
              How accounts, data, and disputes are governed
            </h2>
            <p className="text-base pub-ink-soft font-medium leading-relaxed">
              Clear boundaries keep personal details private while ensuring genuine accountability
              when issues occur.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {GOVERNANCE.map(({ title, desc, Icon }, idx) => (
              <div
                key={title}
                data-reveal=""
                style={{ '--reveal-delay': `${idx * 70}ms` } as React.CSSProperties}
                className="pub-card rounded-2xl p-6"
              >
                <div className="pub-icon-tile w-10 h-10 rounded-xl grid place-items-center mb-4">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold pub-ink mb-2">{title}</h3>
                <p className="text-[15px] pub-ink-soft font-medium leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. Filterable Complete 12-Question FAQ Hub */}
      <section id="faq" className="pub-section--tinted py-16 sm:py-20 lg:py-24 scroll-mt-20">
        <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
          <div data-reveal="" className="text-center max-w-[600px] mx-auto mb-8">
            <span className="pub-eyebrow mb-3">Frequently asked questions</span>
            <h2 className="text-[1.8rem] sm:text-4xl lg:text-[2.3rem] font-bold tracking-[-0.03em] mb-3 pub-ink">
              Everything you need to know
            </h2>
            <p className="text-base pub-ink-soft leading-relaxed">
              Filter questions by topic to quickly inspect how payments, Express rules, safety, and
              accounts work.
            </p>
          </div>

          <div
            role="group"
            aria-label="Filter FAQs by category"
            className="flex flex-wrap justify-center gap-2.5 mb-8"
          >
            {FAQ_FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                aria-pressed={faqCategory === opt.key}
                onClick={() => setFaqCategory(opt.key)}
                className="pub-filter-pill px-4 py-2.5 rounded-full text-sm font-semibold min-h-[44px]"
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div key={faqCategory} className="pub-swap-in max-w-4xl mx-auto">
            <Accordion items={[...filteredFaqs]} />
          </div>
        </div>
      </section>

      <PublicClosingBand
        title="Join neighbours across Nyeri County"
        subtitle="Create your free account in under a minute - delegate daily errands or start earning on your own terms."
        primaryLabel="Sign up as a customer"
        primaryTo="/register?role=customer"
        secondaryLabel="Become a provider"
        secondaryTo="/register?role=provider"
      />
      <PublicFooter />
    </div>
  );
};
