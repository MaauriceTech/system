import { describe, expect, it } from 'vitest';
import {
  LEGACY_THEME_IDS,
  PUBLIC_DEFAULT_THEME,
  THEME_CATALOG,
  WORKSPACE_DEFAULT_THEME,
  resolveThemeId,
} from './themeCatalog';

describe('theme catalogue', () => {
  it('offers 15 themes with Flamingo Noir first and as the default', () => {
    expect(THEME_CATALOG).toHaveLength(15);
    expect(THEME_CATALOG[0].id).toBe('flamingo-noir');
    expect(WORKSPACE_DEFAULT_THEME).toBe('flamingo-noir');
    expect(PUBLIC_DEFAULT_THEME).toBe('flamingo-noir');
    const groups = THEME_CATALOG.reduce<Record<string, number>>(
      (acc, t) => ({ ...acc, [t.group]: (acc[t.group] ?? 0) + 1 }),
      {},
    );
    expect(groups).toEqual({ dusk: 5, oled: 4, light: 6 });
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
    expect(Object.keys(LEGACY_THEME_IDS)).toHaveLength(42);
    for (const target of Object.values(LEGACY_THEME_IDS)) expect(ids.has(target)).toBe(true);
    expect(resolveThemeId('flamingo-noir', PUBLIC_DEFAULT_THEME)).toBe('flamingo-noir');
    expect(resolveThemeId('nyeri-coffee', WORKSPACE_DEFAULT_THEME)).toBe('copper-noir');
    expect(resolveThemeId('maasai-shuka', WORKSPACE_DEFAULT_THEME)).toBe('flamingo-noir');
    expect(resolveThemeId('not-a-theme', WORKSPACE_DEFAULT_THEME)).toBe(WORKSPACE_DEFAULT_THEME);
    expect(resolveThemeId(null, PUBLIC_DEFAULT_THEME)).toBe(PUBLIC_DEFAULT_THEME);
  });
});
