import { describe, expect, it } from 'vitest';
import {
  LEGACY_THEME_IDS,
  PUBLIC_DEFAULT_THEME,
  THEME_CATALOG,
  WORKSPACE_DEFAULT_THEME,
  resolveThemeId,
} from './themeCatalog';

describe('theme catalogue', () => {
  it('offers 25 fresh themes in 5 groups of 5, with Midnight Gold (default) first and no cream', () => {
    expect(THEME_CATALOG.map((t) => t.id)).toEqual([
      'midnight-gold',
      'graphite-blue',
      'slate-rose',
      'pine-mint',
      'charcoal-orange',
      'black-sky',
      'black-lime',
      'black-violet',
      'black-crimson',
      'black-amber',
      'deep-ocean',
      'deep-forest',
      'deep-plum',
      'deep-wine',
      'deep-indigo',
      'white-blue',
      'white-green',
      'white-red',
      'white-purple',
      'white-teal',
      'bar-navy-sky',
      'bar-black-green',
      'bar-plum-pink',
      'bar-forest-gold',
      'bar-indigo-orange',
    ]);
    expect(THEME_CATALOG[0].id).toBe('midnight-gold');
    expect(WORKSPACE_DEFAULT_THEME).toBe('midnight-gold');
    expect(PUBLIC_DEFAULT_THEME).toBe('midnight-gold');
    const groups = THEME_CATALOG.reduce<Record<string, number>>(
      (acc, t) => ({ ...acc, [t.group]: (acc[t.group] ?? 0) + 1 }),
      {},
    );
    expect(groups).toEqual({ dusk: 5, oled: 5, deep: 5, white: 5, whitebar: 5 });
    expect(THEME_CATALOG.some((t) => /cream/i.test(t.id) || /cream/i.test(t.tone))).toBe(false);
  });

  it('gives every theme a primary and a distinct matching secondary accent', () => {
    for (const t of THEME_CATALOG) {
      expect(t.primary).toMatch(/^#[0-9A-F]{6}$/);
      expect(t.pop).toMatch(/^#[0-9A-F]{6}$/);
      expect(t.pop).not.toBe(t.primary);
    }
  });

  it('maps every retired theme id to a new theme so saved choices keep working', () => {
    const ids = new Set(THEME_CATALOG.map((t) => t.id));
    expect(Object.keys(LEGACY_THEME_IDS)).toHaveLength(129);
    for (const target of Object.values(LEGACY_THEME_IDS)) expect(ids.has(target)).toBe(true);
    expect(resolveThemeId('black-sky', PUBLIC_DEFAULT_THEME)).toBe('black-sky');
    expect(resolveThemeId('warm-night', WORKSPACE_DEFAULT_THEME)).toBe('midnight-gold');
    expect(resolveThemeId('cisco', WORKSPACE_DEFAULT_THEME)).toBe('black-sky');
    expect(resolveThemeId('white-cobalt', PUBLIC_DEFAULT_THEME)).toBe('white-blue');
    expect(resolveThemeId('white-navy-sky', PUBLIC_DEFAULT_THEME)).toBe('bar-navy-sky');
    expect(resolveThemeId('nyeri-coffee', WORKSPACE_DEFAULT_THEME)).toBe('midnight-gold');
    expect(resolveThemeId('not-a-theme', WORKSPACE_DEFAULT_THEME)).toBe(WORKSPACE_DEFAULT_THEME);
    expect(resolveThemeId(null, PUBLIC_DEFAULT_THEME)).toBe(PUBLIC_DEFAULT_THEME);
  });
});
