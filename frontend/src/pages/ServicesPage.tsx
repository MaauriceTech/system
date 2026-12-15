import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { Banknote, ShieldCheck, ShoppingBag } from 'lucide-react';
import { PublicHeader } from '../components/layout/PublicHeader';
import { PublicSubHero } from '../components/public/PublicSubHero';
import { PublicClosingBand } from '../components/public/PublicClosingBand';
import { PublicFooter } from '../components/public/PublicFooter';
import { useScrollReveals } from '../components/public/publicTheme';
import { SERVICE_DEEP_DIVES } from '../data/publicContent';
import { AREAS } from '../data/constants';

const SERVICE_NAV_ITEMS = [
  { id: 'shopping', label: 'Shopping' },
  { id: 'delivery', label: 'Delivery' },
  { id: 'documents', label: 'Document collection' },
  { id: 'queueing', label: 'Queueing' },
  { id: 'pricing', label: 'Pricing' },
] as const;

type ServiceSectionId = (typeof SERVICE_NAV_ITEMS)[number]['id'];

function parseSectionHash(hash: string): ServiceSectionId | null {
  const clean = hash.replace(/^#/, '');
  const match = SERVICE_NAV_ITEMS.find((item) => item.id === clean);
  return match ? match.id : null;
}

export const ServicesPage: React.FC = () => {
  const { hash } = useLocation();
  const [activeSection, setActiveSection] = useState<ServiceSectionId>(
    () => parseSectionHash(hash) ?? 'shopping',
  );
  const clickLockUntilRef = useRef(0);
  const navScrollRef = useRef<HTMLDivElement>(null);
  const linkRefs = useRef<Partial<Record<ServiceSectionId, HTMLAnchorElement | null>>>({});

  useScrollReveals();

  useEffect(() => {
    const hashed = parseSectionHash(hash);
    if (hashed) {
      setActiveSection(hashed);
    }
  }, [hash]);

  useEffect(() => {
    let rafId: number | null = null;

    const updateActiveFromScroll = () => {
      rafId = null;
      if (Date.now() < clickLockUntilRef.current) return;

      const activationLine = 160;
      let current: ServiceSectionId = 'shopping';

      for (const item of SERVICE_NAV_ITEMS) {
        const el = document.getElementById(item.id);
        if (el && el.getBoundingClientRect().top <= activationLine) {
          current = item.id;
        }
      }

      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 24) {
        const pricingEl = document.getElementById('pricing');
        if (pricingEl && pricingEl.getBoundingClientRect().top < window.innerHeight) {
          current = 'pricing';
        }
      }

      setActiveSection(current);
    };

    const scheduleUpdate = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateActiveFromScroll);
      }
    };

    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });

    return () => {
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  useEffect(() => {
    const container = navScrollRef.current;
    const link = linkRefs.current[activeSection];
    if (!container || !link || typeof container.scrollTo !== 'function') return;

    const leftEdge = link.offsetLeft;
    const rightEdge = leftEdge + link.offsetWidth;
    if (leftEdge < container.scrollLeft || rightEdge > container.scrollLeft + container.clientWidth) {
      const targetLeft = Math.max(0, leftEdge - (container.clientWidth - link.offsetWidth) / 2);
      container.scrollTo({ left: targetLeft, behavior: 'smooth' });
    }
  }, [activeSection]);

  return (
    <div className="pub-page font-sans">
      <PublicHeader />

      <PublicSubHero
        crumb="Services"
        title="Errands we help with"
      />

      {/* Sticky Anchor Jump Nav */}
      <nav
        aria-label="Service sections"
        className="pub-sticky-subnav sticky top-16 sm:top-[70px] z-30"
      >
        <div
          ref={navScrollRef}
          className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 flex gap-6 sm:gap-7 overflow-x-auto text-sm sm:text-[15px] font-semibold"
        >
          {SERVICE_NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                ref={(el) => {
                  linkRefs.current[item.id] = el;
                }}
                aria-current={isActive ? 'location' : undefined}
                onClick={() => {
                  clickLockUntilRef.current = Date.now() + 450;
                  setActiveSection(item.id);
                }}
                className={`pub-subnav-link py-3.5 whitespace-nowrap min-h-[44px] flex items-center ${
                  isActive ? 'pub-subnav-link--active' : ''
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </div>
      </nav>

      {/* Alternating Service Deep-Dives */}
      {SERVICE_DEEP_DIVES.map((svc, idx) => {
        const isAlt = idx % 2 === 1;
        const imgSrc = `/images/real/service-${svc.id}.jpg`;

        return (
          <section
            key={svc.id}
            id={svc.id}
            className={`py-14 sm:py-20 lg:py-24 scroll-mt-28 ${isAlt ? 'pub-section--tinted' : ''
              }`}
          >
            <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-10 lg:gap-14 items-center">
              <div
                data-reveal=""
                className={`min-w-0 ${svc.reversed ? 'md:order-2' : 'md:order-1'}`}
              >
                <div className="pub-photo-frame max-w-lg mx-auto md:max-w-none rounded-2xl overflow-hidden aspect-[4/3]">
                  <img
                    src={imgSrc}
                    alt={`${svc.eyebrow} runner in Nyeri`}
                    loading="lazy"
                    className="w-full h-full object-cover object-[center_20%]"
                  />
                </div>
              </div>

              <div
                data-reveal=""
                style={{ '--reveal-delay': '90ms' } as React.CSSProperties}
                className={`min-w-0 ${svc.reversed ? 'md:order-1' : 'md:order-2'}`}
              >
                <span className="pub-eyebrow mb-3">{svc.eyebrow}</span>
                <h2 className="text-[1.8rem] sm:text-3xl lg:text-[2.2rem] font-bold tracking-[-0.03em] leading-[1.12] mb-3.5 pub-ink">
                  {svc.title}
                </h2>
                <p className="text-base pub-ink-soft leading-relaxed">{svc.lead}</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
                  {svc.boxes.map((box) => (
                    <div
                      key={box.heading}
                      className="pub-card--static p-4 sm:p-5 rounded-xl"
                    >
                      <h3 className="text-xs sm:text-[13px] font-bold uppercase tracking-[0.07em] pub-accent mb-1.5">
                        {box.heading}
                      </h3>
                      <p className="text-[15px] pub-ink-soft leading-relaxed">{box.body}</p>
                    </div>
                  ))}
                </div>

                <div className="pub-pill inline-flex items-center gap-2.5 mt-5 px-4 py-2.5 rounded-full text-sm font-semibold flex-wrap">
                  <Banknote className="w-4 h-4 shrink-0 pub-accent" />
                  <span>
                    Typical fee <strong className="font-bold pub-ink">{svc.typicalFee}</strong>{' '}
                    {svc.feeNote}
                  </span>
                </div>
              </div>
            </div>
          </section>
        );
      })}

      {/* Pricing Transparency & Covered Zones */}
      <section id="pricing" className="py-16 sm:py-20 lg:py-24 scroll-mt-28">
        <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
          <div data-reveal="" className="text-center max-w-[600px] mx-auto mb-10">
            <span className="pub-eyebrow mb-3">Pricing</span>
            <h2 className="text-[1.8rem] sm:text-4xl lg:text-[2.3rem] font-bold tracking-[-0.03em] leading-[1.12] mb-3 pub-ink">
              What you&apos;ll pay, and to whom
            </h2>
            <p className="text-base pub-ink-soft leading-relaxed">
              The fee is copied onto your errand when you send the request, so it can&apos;t change
              afterwards.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            <div
              data-reveal=""
              style={{ '--reveal-delay': '0ms' } as React.CSSProperties}
              className="pub-card rounded-2xl p-6"
            >
              <div className="pub-icon-tile w-10 h-10 rounded-xl grid place-items-center mb-4">
                <Banknote className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold pub-ink mb-2">Provider fee</h3>
              <p className="text-[15px] pub-ink-soft leading-relaxed">
                Set by the provider. Shown on every listing and match. You pay it directly in cash
                or M-Pesa.
              </p>
            </div>

            <div
              data-reveal=""
              style={{ '--reveal-delay': '75ms' } as React.CSSProperties}
              className="pub-card rounded-2xl p-6"
            >
              <div className="pub-icon-tile w-10 h-10 rounded-xl grid place-items-center mb-4">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold pub-ink mb-2">Cost of goods</h3>
              <p className="text-[15px] pub-ink-soft leading-relaxed">
                For shopping and pharmacy runs, you pay the shop or stall for items. Agree the budget
                in chat.
              </p>
            </div>

            <div
              data-reveal=""
              style={{ '--reveal-delay': '150ms' } as React.CSSProperties}
              className="pub-card rounded-2xl p-6 sm:col-span-2 lg:col-span-1"
            >
              <div className="pub-icon-tile w-10 h-10 rounded-xl grid place-items-center mb-4">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold pub-ink mb-2">Platform fee</h3>
              <p className="text-[15px] pub-ink-soft leading-relaxed">
                None for customers. The platform&apos;s 10% commission is taken from the
                provider&apos;s fee.
              </p>
            </div>
          </div>

          <div
            data-reveal=""
            className="flex flex-wrap justify-center gap-3 mt-9"
          >
            {AREAS.map((area) => (
              <span
                key={area}
                className="pub-card--static inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold pub-ink"
              >
                <span aria-hidden="true" className="pub-brand-dot !w-2 !h-2" />
                {area}
              </span>
            ))}
          </div>
        </div>
      </section>

      <PublicClosingBand
        title="Find your runner today"
        subtitle="Create a free account to see available providers in your area."
        primaryLabel="Sign up as a customer"
        primaryTo="/register?role=customer"
        secondaryLabel="Log in"
        secondaryTo="/login"
      />
      <PublicFooter />
    </div>
  );
};
