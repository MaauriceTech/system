/* eslint-disable react-refresh/only-export-components */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { syncThemeFavicon } from '../../utils/themeFavicon';
import { THEME_PICKER_VISIBLE } from '../../theme/themeLock';
import {
  PUBLIC_DEFAULT_THEME,
  THEME_CATALOG,
  THEME_GROUPS,
  resolveThemeId,
  type ThemeGroup,
  type ThemeId,
} from '../../theme/themeCatalog';

export const PUBLIC_THEME_KEY = 'nyeri-public-theme';
const WORKSPACE_THEME_KEY = 'nyeri-workspace-theme';

export type PublicThemeGroup = ThemeGroup;

/** Same generated catalogue as the workspaces; `mode` is the short description shown in the picker. */
export const PUBLIC_THEMES = THEME_CATALOG.map((t) => ({ ...t, mode: t.tone }));

export type PublicThemeId = ThemeId;

function resolvePublicTheme(val?: string | null): (typeof PUBLIC_THEMES)[number] {
  const id = resolveThemeId(val, PUBLIC_DEFAULT_THEME);
  return PUBLIC_THEMES.find((t) => t.id === id) || PUBLIC_THEMES[0];
}

export function usePublicTheme(): {
  themeId: PublicThemeId;
  setThemeId: (id: PublicThemeId) => void;
} {
  const [themeId, setThemeState] = useState<PublicThemeId>(() => {
    if (!THEME_PICKER_VISIBLE) return PUBLIC_DEFAULT_THEME;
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
    return PUBLIC_DEFAULT_THEME;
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

const GROUP_SECTIONS = THEME_GROUPS;

export const PublicThemePicker: React.FC<{
  themeId: PublicThemeId;
  onSelect: (id: PublicThemeId) => void;
}> = ({ themeId, onSelect }) => {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const current = resolvePublicTheme(themeId);

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      if (detailsRef.current?.open && ev.target instanceof Node && !detailsRef.current.contains(ev.target)) {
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

  if (!THEME_PICKER_VISIBLE) return null;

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
        <span className="hidden sm:inline pub-trigger-label">Themes</span>
        <span className="pub-theme-dot" aria-hidden="true" />
      </summary>

      <div className="pub-theme-panel" role="region" aria-labelledby="pub-theme-title">
        <h2 id="pub-theme-title">Color themes</h2>
        <p className="pub-theme-note">
          Active: <strong>{current.name}</strong>. Each theme is one colour family, with a matching accent.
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
