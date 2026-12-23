/**
 * the landing-page hero from the Warm preview (port 5341,
 * mockups/bento-ui/src/landing.tsx → <section className="l-hero">), copied markup-for-markup:
 * kicker pill, "Busy day? Let a neighbour run your errands." with the sunshine underline,
 * two buttons (Find a runner / Become a runner — replaced the ask box on request), chips, avatar stack + rating, and the three-photo collage with
 * two floating notes. Same motion (mask-reveal headline, staged fade-ins).
 * Wired to the real system: "Find a runner" and the chips go to customer sign-up, "Become a runner" to runner sign-up.
 */
import React from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router';
import { AREAS } from '../../data/constants';
import { useAppStore } from '../../store';
import './warmLandingHero.css';

const EASE = [0.22, 1, 0.36, 1] as const;

function MaskText({ text, className, as = 'div', delay = 0 }: { text: string; className?: string; as?: 'div' | 'span'; delay?: number }) {
  const Tag = as as React.ElementType;
  const words = text.split(' ');
  return (
    <Tag className={className}>
      {words.map((w, k) => (
        <span key={k} aria-hidden style={{ display: 'inline-block', overflow: 'hidden', verticalAlign: 'top', paddingBottom: '0.08em', marginBottom: '-0.08em' }}>
          <motion.span style={{ display: 'inline-block' }} initial={{ y: '105%' }} animate={{ y: 0 }} transition={{ duration: 0.6, ease: EASE, delay: delay + k * 0.045 }}>
            {w}{k < words.length - 1 ? '\u00a0' : ''}
          </motion.span>
        </span>
      ))}
    </Tag>
  );
}

const AV_BG = ['#f3d9b1', '#cfe3d3', '#f6cdbf', '#d8d0ee', '#cfe0ec', '#f6e7b0'];
function Av({ name, url, size = '' }: { name: string; url?: string | null; size?: '' | 'sm' }) {
  const h = name.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const ini = name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <span className={`wl-av ${size}`} style={{ background: url ? `url(${url}) center 20%/cover` : AV_BG[h % AV_BG.length] }}>
      {url ? '' : ini}
    </span>
  );
}

export const WarmLandingHero: React.FC = () => {
  const navigate = useNavigate();
  const users = useAppStore((s) => s.users);
  const errands = useAppStore((s) => s.errands);
  const profiles = useAppStore((s) => s.profiles);

  const free = profiles.filter((p) => p.isAvailable).length;
  const done = errands.filter((e) => e.status === 'confirmed').length;
  const rated = profiles.filter((p) => p.ratingCount > 0);
  const avg = rated.length ? rated.reduce((s, p) => s + p.rating, 0) / rated.length : 0;
  const meet = profiles
    .filter((p) => p.avatarUrl)
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 4)
    .map((p) => ({ p, name: users.find((u) => u.id === p.userId)?.name || 'Runner' }));

  const start = () => navigate('/register?role=customer');

  return (
    <section className="wl">
      <div className="wl-hero">
        <div className="wl-copy">
          <motion.span className="wl-kicker" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ ease: EASE }}>
            {free > 0 && <b>{free} free now</b>} Runners in {AREAS.length} towns around Nyeri
          </motion.span>
          <h1 className="wl-title" aria-label="Busy day? Let a neighbour run your errands.">
            <MaskText text="Busy day?" />
            <div><MaskText as="span" text="Let a" delay={0.08} />{' '}<MaskText as="span" className="wl-accent" text="neighbour" delay={0.14} /></div>
            <MaskText text="run your errands." delay={0.22} />
          </h1>
          <motion.p className="wl-lead" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }}>
            Shopping, parcels, KRA papers or a long bank queue — a checked local runner handles it while you get on with your day.
          </motion.p>
          <motion.div className="wl-ctas" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45, ease: EASE }}>
            <motion.button type="button" className="wl-btn lg" onClick={start} whileTap={{ scale: 0.95 }}>
              Find a runner <span className="wl-arr" aria-hidden>→</span>
            </motion.button>
            <motion.button type="button" className="wl-btn lg ghost" onClick={() => navigate('/register?role=provider')} whileTap={{ scale: 0.95 }}>
              Become a runner
            </motion.button>
          </motion.div>
          <div className="wl-chips">
            {['Pay my KPLC bill', 'Collect parcel from Posta', 'Groceries from Naivas'].map((t, k) => (
              <motion.button key={t} type="button" className="wl-pill" onClick={start}
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55 + k * 0.06 }} whileTap={{ scale: 0.94 }}>
                {t}
              </motion.button>
            ))}
          </div>
          {rated.length > 0 && (
            <motion.div className="wl-proof" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 }}>
              <div className="wl-stack">{meet.map(({ p, name }) => <Av key={p.userId} name={name} url={p.avatarUrl} />)}</div>
              <span><b>{avg.toFixed(1)} <span className="wl-gold">★</span></b> from {done.toLocaleString('en-KE')} finished errands</span>
            </motion.div>
          )}
        </div>

        <div className="wl-photos" aria-hidden>
          <motion.div className="wl-ph a" style={{ backgroundImage: 'url(/images/real/hero-courier.jpg)' }} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.9, ease: EASE }} />
          <motion.div className="wl-ph b" style={{ backgroundImage: 'url(/images/real/hero-dispatch.jpg)' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.2, ease: EASE }} />
          <motion.div className="wl-ph c" style={{ backgroundImage: 'url(/images/real/about-handover.jpg)' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.32, ease: EASE }} />
          <motion.div className="wl-note" style={{ left: '-4%', bottom: '14%' }} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, ease: EASE }}>
            <Av name="Wanjiru Kamau" url="/images/people/wanjiru.jpg" />
            <span>“Faith picked up my medicine in 40 minutes.”<small><span className="wl-stars">★★★★★</span> Wanjiru · Karatina</small></span>
          </motion.div>
          <motion.div className="wl-note" style={{ left: '30%', top: '-3%' }} initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.1, ease: EASE }}>
            <Av name="Brian Kibet" url="/images/people/brian.jpg" size="sm" />
            <span>Brian is on his way<small>Parcel from Posta · 4 min</small></span>
          </motion.div>
        </div>
      </div>
    </section>
  );
};
