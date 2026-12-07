import { describe, expect, it } from 'vitest';
import { greetingFor, heroArtFor } from './overviewShared';

/** Nairobi is UTC+3 all year, so 06:00 in Nyeri is 03:00Z. */
const eat = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(Date.UTC(2026, 11, 7, h! - 3, m!));
};

describe('heroArtFor (Nyeri time)', () => {
  it.each([
    ['00:00', 'night'],
    ['05:59', 'night'],
    ['06:00', 'sunrise'],
    ['11:59', 'sunrise'],
    ['12:00', 'day'],
    ['17:59', 'day'],
    ['18:00', 'evening'],
    ['18:59', 'evening'],
    ['19:00', 'night'],
    ['23:59', 'night'],
  ])('%s → %s', (time, art) => {
    expect(heroArtFor(eat(time))).toBe(art);
  });

  it('ignores the device time zone', () => {
    // 2 pm in Nyeri is still "day" however the moment was created.
    expect(heroArtFor(new Date('2026-12-07T11:00:00Z'))).toBe('day');
  });
});

describe('greetingFor (unchanged)', () => {
  it.each([
    ['08:00', 'Habari ya asubuhi'],
    ['14:00', 'Habari ya mchana'],
    ['17:00', 'Habari ya jioni'],
    ['21:00', 'Habari ya jioni'],
  ])('%s → %s', (time, greeting) => {
    expect(greetingFor(eat(time))).toBe(greeting);
  });
});
