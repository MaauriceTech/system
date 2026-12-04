/** Illustrated welcome card used at the top of both Overview pages (day / dusk drawing). */
import React from 'react';
import { fmt } from './workspaceCore';
import { greetingFor, useDarkTheme } from './overviewShared';
import heroDay from './assets/overview-hero-day.jpg';
import heroDusk from './assets/overview-hero-dusk.jpg';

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
      <img className="ow-hero-art" src={dark ? heroDusk : heroDay} alt="" />
    </header>
  );
};
