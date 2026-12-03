import { LEGACY_THEME_IDS, THEME_CATALOG, WORKSPACE_DEFAULT_THEME } from '../theme/themeCatalog';

/** Tab icon colours (primary tile + readable ink), from the generated theme catalogue. */
export const THEME_FAVICON_COLORS: Record<string, { bg: string; fg: string }> = Object.fromEntries(
  THEME_CATALOG.map((t) => [t.id, { bg: t.primary, fg: t.primaryInk }]),
);

function buildFaviconDataUri(bg: string, fg: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" fill="none">` +
    `<rect x="2" y="2" width="36" height="36" rx="11" fill="${bg}"/>` +
    `<circle cx="22.5" cy="10" r="2.7" fill="${fg}"/>` +
    `<path d="M11.5 17L17.5 14L22 17L18 22.5L23.5 27.5L21 32.5" stroke="${fg}" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="M18 22.5L12.5 27L9.5 31.5" stroke="${fg}" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="M25.2 18.5V16.8C25.2 15.8 26 15 27 15C28 15 28.8 15.8 28.8 16.8V18.5" stroke="${fg}" stroke-width="1.8" stroke-linecap="round"/>` +
    `<path d="M23.5 18.5H30.5L31.4 26.5C31.5 27.1 31 27.6 30.4 27.6H23.6C23 27.6 22.5 27.1 22.6 26.5L23.5 18.5Z" fill="${fg}"/>` +
    `<path d="M6.5 15.5H10.5M5.5 20.5H9.8" stroke="${fg}" stroke-width="2.1" stroke-linecap="round"/>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function syncThemeFavicon(themeId: string): void {
  if (typeof document === 'undefined' || !document.head) return;
  const palette =
    THEME_FAVICON_COLORS[themeId] ||
    THEME_FAVICON_COLORS[LEGACY_THEME_IDS[themeId] ?? ''] ||
    THEME_FAVICON_COLORS[WORKSPACE_DEFAULT_THEME];
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/svg+xml';
    document.head.appendChild(link);
  }
  link.type = 'image/svg+xml';
  link.href = buildFaviconDataUri(palette.bg, palette.fg);
}
