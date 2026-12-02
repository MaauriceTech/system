/* eslint-disable react-refresh/only-export-components */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { syncThemeFavicon } from '../../utils/themeFavicon';

export const PUBLIC_THEME_KEY = 'nyeri-public-theme';
const WORKSPACE_THEME_KEY = 'nyeri-workspace-theme';

export type PublicThemeGroup = 'dusk' | 'light' | 'oled';

export const PUBLIC_THEMES = [
  // Dusk & Twilight · Soft Dim (9)
  { id: 'mauve-dusk', name: 'Mauve Dusk', mode: 'Rose-slate · Coral', group: 'dusk' as PublicThemeGroup },
  { id: 'velvet-plum', name: 'Velvet Plum', mode: 'Pink-orchid · Twilight dim', group: 'dusk' as PublicThemeGroup },
  { id: 'plum-dusk', name: 'Plum Dusk', mode: 'Wine-plum · Orchid', group: 'dusk' as PublicThemeGroup },
  { id: 'amethyst-dusk', name: 'Amethyst Dusk', mode: 'Violet-slate · Lavender', group: 'dusk' as PublicThemeGroup },
  { id: 'berry-dusk', name: 'Berry Dusk', mode: 'Blackberry · Raspberry', group: 'dusk' as PublicThemeGroup },
  { id: 'fig-dusk', name: 'Fig Dusk', mode: 'Burgundy · Rose gold', group: 'dusk' as PublicThemeGroup },
  { id: 'sage-dusk', name: 'Sage Dusk', mode: 'Forest-slate · Mint', group: 'dusk' as PublicThemeGroup },
  { id: 'slate-dusk', name: 'Slate Dusk', mode: 'Midnight-slate · Sky', group: 'dusk' as PublicThemeGroup },
  { id: 'amber-dusk', name: 'Amber Dusk', mode: 'Espresso-slate · Gold', group: 'dusk' as PublicThemeGroup },
  // Light Editorial · Pink & Purple (3)
  { id: 'rosewater-silk', name: 'Rosewater Silk', mode: 'Blush rose · Light editorial', group: 'light' as PublicThemeGroup },
  { id: 'blush-orchid', name: 'Blush Orchid', mode: 'Pink-lilac · Light editorial', group: 'light' as PublicThemeGroup },
  { id: 'lavender-mist', name: 'Lavender Mist', mode: 'Soft violet · Light editorial', group: 'light' as PublicThemeGroup },
  // Noir · OLED Black (8)
  { id: 'flamingo-noir', name: 'Flamingo Noir', mode: 'Hot coral · OLED black', group: 'oled' as PublicThemeGroup },
  { id: 'peach-noir', name: 'Peach Noir', mode: 'Silk apricot · OLED black', group: 'oled' as PublicThemeGroup },
  { id: 'champagne-noir', name: 'Champagne Noir', mode: 'Warm gold · OLED black', group: 'oled' as PublicThemeGroup },
  { id: 'mint-noir', name: 'Mint Noir', mode: 'Kenyan mint · OLED black', group: 'oled' as PublicThemeGroup },
  { id: 'sky-noir', name: 'Sky Noir', mode: 'Electric sky · OLED black', group: 'oled' as PublicThemeGroup },
  { id: 'lavender-noir', name: 'Lavender Noir', mode: 'Soft lavender · OLED black', group: 'oled' as PublicThemeGroup },
  { id: 'orchid-noir', name: 'Orchid Noir', mode: 'Pastel orchid · OLED black', group: 'oled' as PublicThemeGroup },
  { id: 'ruby-noir', name: 'Ruby Noir', mode: 'Soft ruby · OLED black', group: 'oled' as PublicThemeGroup },
] as const;

export type PublicThemeId = (typeof PUBLIC_THEMES)[number]['id'];

function resolvePublicTheme(val?: string | null): (typeof PUBLIC_THEMES)[number] {
  return PUBLIC_THEMES.find((t) => t.id === val) || PUBLIC_THEMES[0];
}

export function usePublicTheme(): {
  themeId: PublicThemeId;
  setThemeId: (id: PublicThemeId) => void;
} {
  const [themeId, setThemeState] = useState<PublicThemeId>(() => {
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('theme');
      if (fromUrl) return resolvePublicTheme(fromUrl).id;
      const saved =
        localStorage.getItem(PUBLIC_THEME_KEY) ||
        localStorage.getItem(WORKSPACE_THEME_KEY);
      if (saved) return resolvePublicTheme(saved).id;
    } catch {
      // ignore storage errors
    }
    return 'mauve-dusk';
  });

  const fadeTimerRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.necPublic = 'true';
    return () => {
      delete root.dataset.necPublic;
      root.classList.remove('pub-theme-transition');
      if (!root.dataset.necWorkspace) {
        delete root.dataset.theme;
      }
      if (fadeTimerRef.current !== null) {
        window.clearTimeout(fadeTimerRef.current);
      }
    };
  }, []);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = themeId;
    syncThemeFavicon(themeId);
  }, [themeId]);

  const setThemeId = useCallback((nextId: PublicThemeId) => {
    const resolved = resolvePublicTheme(nextId).id;
    const root = document.documentElement;
    root.classList.add('pub-theme-transition');
    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current);
    }
    fadeTimerRef.current = window.setTimeout(() => {
      root.classList.remove('pub-theme-transition');
      fadeTimerRef.current = null;
    }, 360);

    setThemeState(resolved);
    try {
      localStorage.setItem(PUBLIC_THEME_KEY, resolved);
      localStorage.setItem(WORKSPACE_THEME_KEY, resolved);
    } catch {
      // ignore storage errors
    }
  }, []);

  return { themeId, setThemeId };
}

export function useScrollReveals(deps: ReadonlyArray<unknown> = []): void {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const root = document.documentElement;
    root.classList.add('pub-js-ready');

    const revealEls = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (revealEls.length === 0) return;

    const observer = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const target = entry.target as HTMLElement;
          target.classList.add('is-visible');
          target.addEventListener(
            'transitionend',
            () => {
              target.removeAttribute('data-reveal');
              target.style.removeProperty('--reveal-delay');
            },
            { once: true },
          );
          obs.unobserve(target);
        });
      },
      { threshold: 0.1, rootMargin: '0px 0px -30px 0px' },
    );

    revealEls.forEach((el) => observer.observe(el));

    return () => {
      observer.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

const GROUP_SECTIONS: ReadonlyArray<{ group: PublicThemeGroup; title: string; ariaLabel: string }> = [
  { group: 'dusk', title: 'Dusk & Twilight · Soft Dim', ariaLabel: 'Dusk and twilight soft dim themes' },
  { group: 'light', title: 'Light Editorial · Pink & Purple', ariaLabel: 'Light editorial pink and purple themes' },
  { group: 'oled', title: 'Noir · OLED Black', ariaLabel: 'OLED Noir themes' },
];

export const PublicThemePicker: React.FC<{
  themeId: PublicThemeId;
  onSelect: (id: PublicThemeId) => void;
}> = ({ themeId, onSelect }) => {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const current = resolvePublicTheme(themeId);

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      if (
        detailsRef.current?.open &&
        ev.target instanceof Element &&
        !ev.target.closest('.pub-theme-picker')
      ) {
        detailsRef.current.open = false;
      }
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && detailsRef.current?.open) {
        detailsRef.current.open = false;
      }
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <details className="pub-theme-picker" ref={detailsRef}>
      <summary
        className="pub-theme-trigger"
        aria-label={`Choose color theme. Current theme: ${current.name}`}
        title={`Color theme: ${current.name}`}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
          <rect x="4" y="4" width="16" height="16" rx="4" />
          <path d="M4 12h16M12 4v16" />
          <path d="M12 12h8v4a4 4 0 0 1-4 4h-4z" fill="currentColor" stroke="none" />
        </svg>
        <span className="hidden sm:inline">Themes</span>
        <span className="pub-theme-dot" aria-hidden="true" />
      </summary>

      <div className="pub-theme-panel" role="region" aria-labelledby="pub-theme-title">
        <h2 id="pub-theme-title">Color themes</h2>
        <p className="pub-theme-note">
          Active: <strong>{current.name}</strong>. Switch across Soft Dim, Light Editorial, and OLED Noir palettes.
        </p>

        {GROUP_SECTIONS.map((sec) => {
          const items = PUBLIC_THEMES.filter((t) => t.group === sec.group);
          return (
            <React.Fragment key={sec.group}>
              <div className="pub-theme-group-label">{sec.title}</div>
              <div className="pub-theme-options" role="group" aria-label={sec.ariaLabel}>
                {items.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="pub-theme-option"
                    data-pub-theme-choice={t.id}
                    aria-pressed={t.id === themeId}
                    onClick={() => onSelect(t.id)}
                  >
                    <span className="pub-theme-swatch" data-sample={t.id} aria-hidden="true">
                      <span className="pub-mini-rail" />
                      <span className="pub-mini-main">
                        <span className="pub-mini-card" />
                      </span>
                    </span>
                    <span className="pub-theme-option-info">
                      <span>
                        <b className="pub-theme-option-name">{t.name}</b>
                        <span className="pub-theme-option-mode">{t.mode}</span>
                      </span>
                      <span className="pub-theme-check" aria-hidden="true">
                        <svg viewBox="0 0 24 24">
                          <path
                            d="M5 12.5l4.5 4.5L19.5 7"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </details>
  );
};
