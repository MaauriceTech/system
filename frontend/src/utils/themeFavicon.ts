export const THEME_FAVICON_COLORS: Record<string, { bg: string; fg: string }> = {
  // Dusk & Twilight · Soft Dim
  'mauve-dusk': { bg: '#FB7185', fg: '#23060E' },
  'velvet-plum': { bg: '#F472B6', fg: '#24071B' },
  'plum-dusk': { bg: '#F472B6', fg: '#24071B' },
  'amethyst-dusk': { bg: '#C4B5FD', fg: '#160B2E' },
  'berry-dusk': { bg: '#F980A0', fg: '#260613' },
  'fig-dusk': { bg: '#F5A3B7', fg: '#240910' },
  'sage-dusk': { bg: '#6EE7B7', fg: '#042117' },
  'slate-dusk': { bg: '#7DD3FC', fg: '#051B29' },
  'amber-dusk': { bg: '#FCD34D', fg: '#1C1302' },
  // Light Editorial
  'rosewater-silk': { bg: '#E11D48', fg: '#FFFFFF' },
  'blush-orchid': { bg: '#C026D3', fg: '#FFFFFF' },
  'lavender-mist': { bg: '#7C3AED', fg: '#FFFFFF' },
  // Noir · OLED Black
  'flamingo-noir': { bg: '#FB7185', fg: '#21040B' },
  'peach-noir': { bg: '#FDBA74', fg: '#241003' },
  'champagne-noir': { bg: '#FCD34D', fg: '#1C1302' },
  'mint-noir': { bg: '#6EE7B7', fg: '#042117' },
  'sky-noir': { bg: '#7DD3FC', fg: '#051B29' },
  'lavender-noir': { bg: '#C4B5FD', fg: '#160B2E' },
  'orchid-noir': { bg: '#F0ABFC', fg: '#24062A' },
  'ruby-noir': { bg: '#F87171', fg: '#240507' },
};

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
  const palette = THEME_FAVICON_COLORS[themeId] || THEME_FAVICON_COLORS['mauve-dusk'];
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
