import { describe, expect, it } from 'vitest';
import {
  LEGACY_THEME_IDS,
  PUBLIC_DEFAULT_THEME,
  THEME_CATALOG,
  WORKSPACE_DEFAULT_THEME,
  resolveThemeId,
} from './themeCatalog';

describe('theme catalogue', () => {
  it('offers 42 themes (incl. Cisco) with Flamingo Wine first and as the default', () => {
    expect(THEME_CATALOG).toHaveLength(42);
    expect(THEME_CATALOG.some((t) => t.id === 'cisco' && t.primary === '#00BCEB')).toBe(true);
    expect(THEME_CATALOG[0].id).toBe('flamingo-wine');
    expect(WORKSPACE_DEFAULT_THEME).toBe('flamingo-wine');
    expect(PUBLIC_DEFAULT_THEME).toBe('flamingo-wine');
    const groups = THEME_CATALOG.reduce<Record<string, number>>(
      (acc, t) => ({ ...acc, [t.group]: (acc[t.group] ?? 0) + 1 }),
      {},
    );
    expect(groups).toEqual({ dusk: 6, oled: 14, light: 12, mono: 10 });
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
    expect(Object.keys(LEGACY_THEME_IDS)).toHaveLength(56);
    for (const target of Object.values(LEGACY_THEME_IDS)) expect(ids.has(target)).toBe(true);
    expect(resolveThemeId('flamingo-wine', PUBLIC_DEFAULT_THEME)).toBe('flamingo-wine');
    expect(resolveThemeId('flamingo-noir', PUBLIC_DEFAULT_THEME)).toBe('flamingo-wine');
    expect(resolveThemeId('nyeri-coffee', WORKSPACE_DEFAULT_THEME)).toBe('ember-noir');
    expect(resolveThemeId('maasai-shuka', WORKSPACE_DEFAULT_THEME)).toBe('flamingo-wine');
    expect(resolveThemeId('not-a-theme', WORKSPACE_DEFAULT_THEME)).toBe(WORKSPACE_DEFAULT_THEME);
    expect(resolveThemeId(null, PUBLIC_DEFAULT_THEME)).toBe(PUBLIC_DEFAULT_THEME);
  });
});
