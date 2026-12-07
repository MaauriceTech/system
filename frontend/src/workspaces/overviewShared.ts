/** Helpers shared by the customer and provider Overview pages. */
import React from 'react';

export const TZ = 'Africa/Nairobi';
export const HOUR = 60 * 60 * 1000;

export const dayFmt = new Intl.DateTimeFormat('en-KE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: TZ,
});
export const slotFmt = new Intl.DateTimeFormat('en-KE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: TZ,
});
const hourFmt = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: TZ });
export const ymdFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });

/** Swahili greeting for the time of day in Nyeri. */
export const greetingFor = (date: Date) => {
  const h = Number(hourFmt.format(date)) % 24;
  return h < 12 ? 'Habari ya asubuhi' : h < 16 ? 'Habari ya mchana' : 'Habari ya jioni';
};

/** Which hero drawing fits the time of day in Nyeri. */
export type HeroArt = 'sunrise' | 'day' | 'evening' | 'night';
export const heroArtFor = (date: Date): HeroArt => {
  const h = Number(hourFmt.format(date)) % 24;
  if (h >= 6 && h < 12) return 'sunrise';
  if (h >= 12 && h < 18) return 'day';
  if (h === 18) return 'evening';
  return 'night';
};

/** "Today" / "Tomorrow" (Nairobi time) for a timestamp, otherwise null. */
export const dayTagFor = (iso: string, now: Date) => {
  const ymd = ymdFmt.format(new Date(iso));
  if (ymd === ymdFmt.format(now)) return 'Today';
  if (ymd === ymdFmt.format(new Date(now.getTime() + 24 * HOUR))) return 'Tomorrow';
  return null;
};

/** True while the active workspace theme is a dark one; follows theme switches. */
export const useDarkTheme = () => {
  const read = () =>
    typeof window !== 'undefined' &&
    typeof window.getComputedStyle === 'function' &&
    (window.getComputedStyle(document.documentElement).colorScheme || '').includes('dark');
  const [dark, setDark] = React.useState(read);
  React.useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const mo = new MutationObserver(() => setDark(read()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    setDark(read());
    return () => mo.disconnect();
  }, []);
  return dark;
};
