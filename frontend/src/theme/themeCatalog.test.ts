import { describe, expect, it } from 'vitest';
import {
  LEGACY_THEME_IDS,
  PUBLIC_DEFAULT_THEME,
  THEME_CATALOG,
  WORKSPACE_DEFAULT_THEME,
  resolveThemeId,
} from './themeCatalog';

describe('theme catalogue', () => {
  it('offers Warm (default) first, the 13 earlier themes, the 12 white themes, then the 6 cream + white card themes', () => {
    expect(THEME_CATALOG.map((t) => t.id)).toEqual([
      'warm',
      'flamingo-wine',
      'cisco',
      'mono-rose',
      'cornflower-field',
      'paper-slate',
      'nyeri-coffee',
      'aberdare-forest',
      'mt-kenya-dawn',
      'maasai-red',
      'emerald',
      'sunset-orange',
      'ocean-teal',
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
      'cream-green',
      'cream-cobalt',
      'cream-crimson',
      'cream-violet',
      'cream-terracotta',
      'cream-teal',
    ]);
    expect(THEME_CATALOG.find((t) => t.id === 'cisco')?.primary).toBe('#00BCEB');
    expect(THEME_CATALOG[0].id).toBe('warm');
    expect(WORKSPACE_DEFAULT_THEME).toBe('warm');
    expect(PUBLIC_DEFAULT_THEME).toBe('warm');
    const groups = THEME_CATALOG.reduce<Record<string, number>>(
      (acc, t) => ({ ...acc, [t.group]: (acc[t.group] ?? 0) + 1 }),
      {},
    );
    expect(groups).toEqual({ oled: 2, dusk: 4, mono: 1, light: 7, white: 9, whitebar: 3, cream: 6 });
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
    expect(Object.keys(LEGACY_THEME_IDS)).toHaveLength(91);
    for (const target of Object.values(LEGACY_THEME_IDS)) expect(ids.has(target)).toBe(true);
    expect(resolveThemeId('flamingo-wine', PUBLIC_DEFAULT_THEME)).toBe('flamingo-wine');
    expect(resolveThemeId('flamingo-noir', PUBLIC_DEFAULT_THEME)).toBe('flamingo-wine');
    // Old saved 'nyeri-coffee' / 'mt-kenya-dawn' now open the new themes of the same name.
    expect(resolveThemeId('nyeri-coffee', WORKSPACE_DEFAULT_THEME)).toBe('nyeri-coffee');
    expect(resolveThemeId('mt-kenya-dawn', PUBLIC_DEFAULT_THEME)).toBe('mt-kenya-dawn');
    // Themes removed in the cull resolve to the closest kept theme.
    expect(resolveThemeId('volt-noir', WORKSPACE_DEFAULT_THEME)).toBe('cisco');
    expect(resolveThemeId('navy-tangerine', PUBLIC_DEFAULT_THEME)).toBe('cornflower-field');
    expect(resolveThemeId('emerald-coral', PUBLIC_DEFAULT_THEME)).toBe('paper-slate');
    expect(resolveThemeId('mono-cobalt', WORKSPACE_DEFAULT_THEME)).toBe('mono-rose');
    expect(resolveThemeId('avocado-noir', WORKSPACE_DEFAULT_THEME)).toBe('cisco');
    expect(resolveThemeId('maasai-shuka', WORKSPACE_DEFAULT_THEME)).toBe('flamingo-wine');
    expect(resolveThemeId('not-a-theme', WORKSPACE_DEFAULT_THEME)).toBe(WORKSPACE_DEFAULT_THEME);
    expect(resolveThemeId(null, PUBLIC_DEFAULT_THEME)).toBe(PUBLIC_DEFAULT_THEME);
  });
});
