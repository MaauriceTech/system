/** Illustrated welcome card used at the top of both Overview pages; the drawing follows the time of day. */
import React from 'react';
import { fmt } from './workspaceCore';
import { greetingFor, heroArtFor, useDarkTheme, type HeroArt } from './overviewShared';
import heroSunrise from './assets/overview-hero-sunrise.jpg';
import heroDay from './assets/overview-hero-day.jpg';
import heroEvening from './assets/overview-hero-evening.jpg';
import heroNight from './assets/overview-hero-night.jpg';

/** Sunrise 6 am–12 pm, day 12–6 pm, evening 6–7 pm, night 7 pm–6 am (Nyeri time). */
const HERO_ART: Record<HeroArt, string> = {
  sunrise: heroSunrise,
  day: heroDay,
  evening: heroEvening,
  night: heroNight,
};

export const OverviewHero: React.FC<{
  name: string;
  summary: React.ReactNode;
  meta?: React.ReactNode;
  /** 'offline' mutes the drawing and flags the summary (provider is hidden from customers). */
  tone?: 'offline';
  children: React.ReactNode;
}> = ({ name, summary, meta, tone, children }) => {
  const dark = useDarkTheme();
  const now = new Date();
  const art = heroArtFor(now);
  return (
    <header className={`ow-hero${dark ? ' is-dark' : ''}${tone ? ` is-${tone}` : ''}`}>
      <div className="ow-hero-main">
        <span className="ow-kicker">{fmt.long.format(now)}</span>
        <h1 tabIndex={-1} id="page-h">
          {greetingFor(now)}, {name.split(' ')[0]}
        </h1>
        <p className="ow-hero-sum">{summary}</p>
        {meta && <p className="ow-hero-meta">{meta}</p>}
        <div className="ow-head-acts">{children}</div>
      </div>
      <img className="ow-hero-art" src={HERO_ART[art]} data-art={art} alt="" />
    </header>
  );
};
