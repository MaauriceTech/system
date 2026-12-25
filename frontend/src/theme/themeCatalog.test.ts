import { describe, expect, it } from 'vitest';
import {
  LEGACY_THEME_IDS,
  PUBLIC_DEFAULT_THEME,
  THEME_CATALOG,
  WORKSPACE_DEFAULT_THEME,
  resolveThemeId,
} from './themeCatalog';

describe('theme catalogue', () => {
  it('offers Warm Night (default) first, the 12 dark and black-and-white themes, then the 12 white themes (no cream, no light themes)', () => {
    expect(THEME_CATALOG.map((t) => t.id)).toEqual([
      'warm-night',
      'flamingo-wine',
      'cisco',
      'mono-rose',
      'cornflower-night',
      'slate-noir',
      'aberdare-forest',
      'mt-kenya-night',
      'maasai-red',
      'emerald-noir',
      'sunset-orange',
      'ocean-night',
      'royal-purple',
      'white-emerald',
      'white-cobalt',
      'white-crimson',
      'white-violet',
      'white-tangerine',
      'white-magenta',
      'white-navy-gold',
      'white-teal-coral',
      'white-purple-pink',
      'white-black-green',
      'white-navy-sky',
      'white-forest-lime',
    ]);
    expect(THEME_CATALOG.find((t) => t.id === 'cisco')?.primary).toBe('#00BCEB');
    expect(THEME_CATALOG[0].id).toBe('warm-night');
    expect(WORKSPACE_DEFAULT_THEME).toBe('warm-night');
    expect(PUBLIC_DEFAULT_THEME).toBe('warm-night');
    const groups = THEME_CATALOG.reduce<Record<string, number>>(
      (acc, t) => ({ ...acc, [t.group]: (acc[t.group] ?? 0) + 1 }),
      {},
    );
    expect(groups).toEqual({ oled: 5, dusk: 7, mono: 1, white: 9, whitebar: 3 });
  });

  it('gives every theme a primary and a distinct matching secondary accent', () => {
    for (const t of THEME_CATALOG) {
      expect(t.primary).toMatch(/^#[0-9A-F]{6}$/);
      expect(t.pop).toMatch(/^#[0-9A-F]{6}$/);
      expect(t.pop).not.toBe(t.primary);
    }
  });

  it('maps every retired theme id to a current theme so saved choices keep working', () => {
    const ids = new Set(THEME_CATALOG.map((t) => t.id));
    expect(Object.keys(LEGACY_THEME_IDS)).toHaveLength(104);
    for (const target of Object.values(LEGACY_THEME_IDS)) expect(ids.has(target)).toBe(true);
    expect(resolveThemeId('flamingo-wine', PUBLIC_DEFAULT_THEME)).toBe('flamingo-wine');
    expect(resolveThemeId('flamingo-noir', PUBLIC_DEFAULT_THEME)).toBe('flamingo-wine');
    // Cream themes were removed: saved choices open the closest theme without cream.
    expect(resolveThemeId('nyeri-coffee', WORKSPACE_DEFAULT_THEME)).toBe('warm-night');
    expect(resolveThemeId('cream-cobalt', WORKSPACE_DEFAULT_THEME)).toBe('white-cobalt');
    expect(THEME_CATALOG.some((t) => /cream/i.test(t.id) || /cream/i.test(t.tone))).toBe(false);
    // Light · white themes were replaced by dark themes: saved choices open the dark version.
    expect(resolveThemeId('warm', PUBLIC_DEFAULT_THEME)).toBe('warm-night');
    expect(resolveThemeId('mt-kenya-dawn', PUBLIC_DEFAULT_THEME)).toBe('mt-kenya-night');
    expect(THEME_CATALOG.some((t) => (t.group as string) === 'light')).toBe(false);
    // Themes removed in the cull resolve to the closest kept theme.
    expect(resolveThemeId('volt-noir', WORKSPACE_DEFAULT_THEME)).toBe('cisco');
    expect(resolveThemeId('navy-tangerine', PUBLIC_DEFAULT_THEME)).toBe('cornflower-night');
    expect(resolveThemeId('emerald-coral', PUBLIC_DEFAULT_THEME)).toBe('slate-noir');
    expect(resolveThemeId('mono-cobalt', WORKSPACE_DEFAULT_THEME)).toBe('mono-rose');
    expect(resolveThemeId('avocado-noir', WORKSPACE_DEFAULT_THEME)).toBe('cisco');
    expect(resolveThemeId('maasai-shuka', WORKSPACE_DEFAULT_THEME)).toBe('flamingo-wine');
    expect(resolveThemeId('not-a-theme', WORKSPACE_DEFAULT_THEME)).toBe(WORKSPACE_DEFAULT_THEME);
    expect(resolveThemeId(null, PUBLIC_DEFAULT_THEME)).toBe(PUBLIC_DEFAULT_THEME);
  });
});
