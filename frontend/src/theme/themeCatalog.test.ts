import { describe, expect, it } from 'vitest';
import {
  LEGACY_THEME_IDS,
  PUBLIC_DEFAULT_THEME,
  THEME_CATALOG,
  WORKSPACE_DEFAULT_THEME,
  resolveThemeId,
} from './themeCatalog';

describe('theme catalogue', () => {
  it('offers 25 themes in 5 groups of 5, with Tokyo Night (default) first and no cream', () => {
    expect(THEME_CATALOG.map((t) => t.id)).toEqual([
      'tokyo-night',
      'dracula',
      'nord',
      'catppuccin',
      'one-dark',
      'synthwave',
      'cyberpunk',
      'neon-mint',
      'laser-pink',
      'electric-ice',
      'jewel-sapphire',
      'jewel-emerald',
      'jewel-ruby',
      'jewel-amethyst',
      'jewel-onyx',
      'github-light',
      'nord-snow',
      'latte',
      'lavender-light',
      'sky-light',
      'app-spotify',
      'app-discord',
      'app-slack',
      'app-x-dim',
      'app-mpesa',
    ]);
    expect(THEME_CATALOG[0].id).toBe('tokyo-night');
    expect(WORKSPACE_DEFAULT_THEME).toBe('tokyo-night');
    expect(PUBLIC_DEFAULT_THEME).toBe('tokyo-night');
    const groups = THEME_CATALOG.reduce<Record<string, number>>(
      (acc, t) => ({ ...acc, [t.group]: (acc[t.group] ?? 0) + 1 }),
      {},
    );
    expect(groups).toEqual({ editor: 5, neon: 5, jewel: 5, light: 5, app: 5 });
    expect(THEME_CATALOG.some((t) => /cream/i.test(t.id) || /cream/i.test(t.tone))).toBe(false);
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
    expect(Object.keys(LEGACY_THEME_IDS)).toHaveLength(164);
    for (const target of Object.values(LEGACY_THEME_IDS)) expect(ids.has(target)).toBe(true);
    expect(resolveThemeId('dracula', PUBLIC_DEFAULT_THEME)).toBe('dracula');
    expect(resolveThemeId('midnight-gold', WORKSPACE_DEFAULT_THEME)).toBe('tokyo-night');
    expect(resolveThemeId('white-blue', PUBLIC_DEFAULT_THEME)).toBe('github-light');
    expect(resolveThemeId('nyeri-coffee', WORKSPACE_DEFAULT_THEME)).toBe('tokyo-night');
    expect(resolveThemeId('not-a-theme', WORKSPACE_DEFAULT_THEME)).toBe(WORKSPACE_DEFAULT_THEME);
    expect(resolveThemeId(null, PUBLIC_DEFAULT_THEME)).toBe(PUBLIC_DEFAULT_THEME);
  });
});
