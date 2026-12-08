#!/usr/bin/env node
/**
 * Theme generator - single source of truth for every colour theme.
 *
 * Idea: each theme is ONE colour family - canvas, rail, lines and primary share a hue, and every
 * other accent is a TONE of that colour (lighter or deeper, never a different hue): the "pop"
 * accent (counters, KPI icons), the paired chart series and the five status-chart steps.
 * A theme may set `pop` explicitly (it must be a tone of its primary).
 *
 * Writes:
 *   src/theme/themeCatalog.ts        ids, names, groups, favicon colours, legacy-id map
 *   src/workspaces/workspace.css     region between @generated-themes markers
 *   src/styles/publicTheme.css       regions between @generated-public-themes markers
 *
 * Every theme is contrast-checked (WCAG 2.1); the script fails if any pair falls short.
 * Run: npm run themes:generate
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// `--preview <themes.json>`: derive + contrast-check candidate themes and print their tokens
// as JSON (no files written). Used to render comparison swatches before adopting a palette.
const previewIdx = process.argv.indexOf('--preview');
const PREVIEW_FILE = previewIdx > -1 ? process.argv[previewIdx + 1] : null;

/* ------------------------------------------------------------------ */
/* Theme definitions                                                    */
/* ------------------------------------------------------------------ */
// base: hue that tints neutrals · primary: main accent · pop (optional): override the derived
// tonal accent
// exact (optional): token values that replace the derived ones (still contrast-checked)
const THEMES = [
  // 60 / 30 / 10 themes: `main` fills ~60% (page, cards, top bar), `second` ~30% (sidebar, brand
  // tile, avatar, secondary chart series) and `loud` the last ~10% (buttons, active states, badges,
  // the key chart series). Text, lines and status colours are derived and contrast-checked below.
  // True black
  { id: 'flamingo-wine', name: 'Flamingo Wine', tone: 'True black, deep wine & flamingo', group: 'oled', main: '#000000', second: '#3A0F27', loud: '#FF5C8A' },
  { id: 'volt-noir', name: 'Volt Noir', tone: 'True black, deep navy & volt', group: 'oled', main: '#000000', second: '#0F2440', loud: '#C6F432' },
  { id: 'ember-noir', name: 'Ember Noir', tone: 'True black, burnt umber & ember', group: 'oled', main: '#000000', second: '#2E1709', loud: '#FF7A1A' },
  { id: 'jade-gold', name: 'Jade Gold', tone: 'True black, deep jade & gold', group: 'oled', main: '#000000', second: '#06302B', loud: '#FFC53D' },
  // All-black (the dark twin of the all-white set): black page, sidebar and cards. `second` (30 %)
  // colours selection, counters, badges, icons and headings; `loud` (10 %) buttons and links.
  { id: 'ice-tangerine', name: 'Ice Tangerine', tone: 'Black, ice blue & tangerine', group: 'oled', black: true, second: '#9DB4FF', loud: '#FF8A3D' },
  { id: 'mint-coral', name: 'Mint Coral', tone: 'Black, mint & coral', group: 'oled', black: true, second: '#6EE7B7', loud: '#FF6B6B' },
  { id: 'silver-crimson', name: 'Silver Crimson', tone: 'Black, silver & crimson', group: 'oled', black: true, second: '#C9CED6', loud: '#FF4D5E' },
  { id: 'rose-teal', name: 'Rose Teal', tone: 'Black, rose & teal', group: 'oled', black: true, second: '#F9A8C9', loud: '#2DD4BF' },
  { id: 'sky-fuchsia', name: 'Sky Fuchsia', tone: 'Black, sky & fuchsia', group: 'oled', black: true, second: '#7DD3FC', loud: '#E879F9' },
  { id: 'lilac-orange', name: 'Lilac Orange', tone: 'Black, lilac & orange', group: 'oled', black: true, second: '#C4B5FD', loud: '#FB923C' },
  { id: 'lime-violet', name: 'Lime Violet', tone: 'Black, lime & violet', group: 'oled', black: true, second: '#BEF264', loud: '#A78BFA' },
  { id: 'sand-sky', name: 'Sand Sky', tone: 'Black, sand & sky blue', group: 'oled', black: true, second: '#E7C9A9', loud: '#38BDF8' },
  { id: 'gold-emerald', name: 'Gold Emerald', tone: 'Black, gold & emerald', group: 'oled', black: true, second: '#FCD34D', loud: '#34D399' },
  { id: 'aqua-rose', name: 'Aqua Rose', tone: 'Black, aqua & rose', group: 'oled', black: true, second: '#67E8F9', loud: '#FB7185' },
  // Soft dark
  { id: 'midnight-saffron', name: 'Midnight Saffron', tone: 'Ink navy, indigo & saffron', group: 'dusk', main: '#11141C', second: '#1E2C52', loud: '#FFB020' },
  { id: 'plum-mint', name: 'Plum Mint', tone: 'Night violet, plum & mint', group: 'dusk', main: '#15111B', second: '#3A1F4D', loud: '#3EE6B0' },
  { id: 'pine-coral', name: 'Pine Coral', tone: 'Forest night, pine & coral', group: 'dusk', main: '#0F1714', second: '#1B3D33', loud: '#FF6B57' },
  { id: 'kahawa-cyan', name: 'Kahawa Cyan', tone: 'Dark roast, espresso & cyan', group: 'dusk', main: '#17120F', second: '#3D2A1E', loud: '#2BD9F0' },
  { id: 'lagoon-magenta', name: 'Lagoon Magenta', tone: 'Deep sea, lagoon & magenta', group: 'dusk', main: '#0D1720', second: '#0F3B4C', loud: '#FF4FA3' },
  // Cisco brand palette: dark navy #07192D (60%), deep blue #0060AD (30%), cyan #00BCEB (10%).
  { id: 'cisco', name: 'Cisco', tone: 'Cisco navy, deep blue & cyan', group: 'dusk', main: '#07192D', second: '#0060AD', loud: '#00BCEB' },
  // All-white (like Paper Slate): white page, sidebar and cards. `second` (30 %) colours the
  // details - selected nav item, counters, badges, icons, headings, secondary chart series;
  // `loud` (10 %) colours buttons, links and the key chart series.
  { id: 'navy-tangerine', name: 'Navy Tangerine', tone: 'White, navy & tangerine', group: 'light', white: true, second: '#14213D', loud: '#E85D04' },
  { id: 'emerald-coral', name: 'Emerald Coral', tone: 'White, emerald & coral', group: 'light', white: true, second: '#065F46', loud: '#E5484D' },
  { id: 'graphite-crimson', name: 'Graphite Crimson', tone: 'White, graphite & crimson', group: 'light', white: true, second: '#1F2328', loud: '#D7263D' },
  { id: 'wine-teal', name: 'Wine Teal', tone: 'White, wine & teal', group: 'light', white: true, second: '#6B1A35', loud: '#0F8B8D' },
  { id: 'cobalt-fuchsia', name: 'Cobalt Fuchsia', tone: 'White, cobalt & fuchsia', group: 'light', white: true, second: '#1E40AF', loud: '#C026D3' },
  { id: 'plum-orange', name: 'Plum Orange', tone: 'White, plum & orange', group: 'light', white: true, second: '#4C1D95', loud: '#EA580C' },
  { id: 'indigo-emerald', name: 'Indigo Emerald', tone: 'White, indigo & emerald', group: 'light', white: true, second: '#312E81', loud: '#059669' },
  { id: 'cocoa-sky', name: 'Cocoa Sky', tone: 'White, cocoa & sky blue', group: 'light', white: true, second: '#4A2C1D', loud: '#0284C7' },
  { id: 'slate-violet', name: 'Slate Violet', tone: 'White, slate & violet', group: 'light', white: true, second: '#334155', loud: '#7C3AED' },
  { id: 'pine-rose', name: 'Pine Rose', tone: 'White, pine & rose', group: 'light', white: true, second: '#1F4D3A', loud: '#DB2777' },
  // Black & white: white page and cards (60 %), black sidebar (30 %), one loud colour (10 %) for
  // buttons, links, the selected-item marker and the key chart series.
  { id: 'mono-tangerine', name: 'Mono Tangerine', tone: 'White, black sidebar & tangerine', group: 'mono', mono: true, second: '#0B0B0D', loud: '#F26B1D' },
  { id: 'mono-crimson', name: 'Mono Crimson', tone: 'White, black sidebar & crimson', group: 'mono', mono: true, second: '#0B0B0D', loud: '#E11D48' },
  { id: 'mono-emerald', name: 'Mono Emerald', tone: 'White, black sidebar & emerald', group: 'mono', mono: true, second: '#0B0B0D', loud: '#10B981' },
  { id: 'mono-cobalt', name: 'Mono Cobalt', tone: 'White, black sidebar & cobalt', group: 'mono', mono: true, second: '#0B0B0D', loud: '#2563EB' },
  { id: 'mono-violet', name: 'Mono Violet', tone: 'White, black sidebar & violet', group: 'mono', mono: true, second: '#0B0B0D', loud: '#7C3AED' },
  { id: 'mono-fuchsia', name: 'Mono Fuchsia', tone: 'White, black sidebar & fuchsia', group: 'mono', mono: true, second: '#0B0B0D', loud: '#D946EF' },
  { id: 'mono-teal', name: 'Mono Teal', tone: 'White, black sidebar & teal', group: 'mono', mono: true, second: '#0B0B0D', loud: '#0D9488' },
  { id: 'mono-amber', name: 'Mono Amber', tone: 'White, black sidebar & amber', group: 'mono', mono: true, second: '#0B0B0D', loud: '#F59E0B' },
  { id: 'mono-rose', name: 'Mono Rose', tone: 'White, black sidebar & rose', group: 'mono', mono: true, second: '#0B0B0D', loud: '#F43F5E' },
  { id: 'mono-sky', name: 'Mono Sky', tone: 'White, black sidebar & sky blue', group: 'mono', mono: true, second: '#0B0B0D', loud: '#0EA5E9' },
  {
    id: 'cornflower-field',
    name: 'Cornflower Field',
    tone: 'Periwinkle paper, cornflower & sky',
    group: 'light',
    base: '#8C9BD0',
    primary: '#3557C2',
  },
  // Clean white & slate - modelled on a plain productivity dashboard (white cards, grey page,
  // near-black text, warm beige selection). Lines are still enforced below so cards stay visible.
  {
    id: 'paper-slate',
    name: 'Paper Slate',
    tone: 'Clean white, ink & slate',
    group: 'light',
    base: '#8F8B84',
    primary: '#2D3D49',
    pop: '#4F6475',
    exact: {
      canvas: '#F8F8F8',
      'canvas-deep': '#F2F2F2',
      surface: '#FFFFFF',
      'surface-raised': '#FFFFFF',
      forest: '#FFFFFF',
      'forest-deep': '#F8F8F8',
      ink: '#1A1A1A',
      'ink-soft': '#333333',
      muted: '#666666',
      'muted-2': '#6B6B6B',
      'rail-ink': '#1A1A1A',
      'rail-muted': '#333333',
      'rail-subtle': '#666666',
      'rail-hover': '#F7F6F3',
      'rail-current': '#F2F0EC',
      'rail-tint': '#F2F0EC',
      'rail-accent': '#1A1A1A',
    },
  },
];

const WORKSPACE_DEFAULT = 'flamingo-wine';
const PUBLIC_DEFAULT = 'flamingo-wine';

// The 14 themes replaced by the 60 / 30 / 10 set → their closest successor.
const RETIRED = {
  'flamingo-noir': 'flamingo-wine',
  'avocado-noir': 'volt-noir',
  'glacier-noir': 'jade-gold',
  'copper-noir': 'ember-noir',
  'lamu-lagoon': 'lagoon-magenta',
  'malindi-midnight': 'midnight-saffron',
  'jacaranda-dusk': 'plum-mint',
  'laikipia-olive': 'pine-coral',
  'chalbi-dunes': 'kahawa-cyan',
  'terracotta-clay': 'navy-tangerine',
  'burgundy-linen': 'wine-teal',
  'plum-paper': 'cobalt-fuchsia',
  'marigold-sun': 'navy-tangerine',
  'sage-linen': 'emerald-coral',
};

// Retired theme ids → closest current theme, so saved preferences keep working.
const LEGACY_SOURCE = {
  // Previous set (replaced)
  'nyeri-coffee': 'copper-noir',
  'aberdare-mist': 'avocado-noir',
  'graphite-signal': 'jacaranda-dusk',
  'maasai-shuka': 'flamingo-noir',
  'obsidian-amber': 'copper-noir',
  'mt-kenya-dawn': 'cornflower-field',
  'tea-estate': 'sage-linen',
  'kitenge-indigo': 'cornflower-field',
  'paper-ink': 'cornflower-field',
  'porcelain-teal': 'cornflower-field',
  // Older sets
  'mauve-dusk': 'flamingo-noir',
  'velvet-plum': 'jacaranda-dusk',
  'plum-dusk': 'jacaranda-dusk',
  'amethyst-dusk': 'jacaranda-dusk',
  'berry-dusk': 'flamingo-noir',
  'fig-dusk': 'chalbi-dunes',
  'sage-dusk': 'lamu-lagoon',
  'slate-dusk': 'malindi-midnight',
  'amber-dusk': 'chalbi-dunes',
  'rosewater-silk': 'burgundy-linen',
  'blush-orchid': 'plum-paper',
  'lavender-mist': 'plum-paper',
  'peach-noir': 'copper-noir',
  'champagne-noir': 'copper-noir',
  'mint-noir': 'avocado-noir',
  'sky-noir': 'glacier-noir',
  'lavender-noir': 'jacaranda-dusk',
  'orchid-noir': 'flamingo-noir',
  'ruby-noir': 'flamingo-noir',
  'nairobi-night': 'malindi-midnight',
  'forest-ember': 'laikipia-olive',
  'plum-lime': 'jacaranda-dusk',
  'espresso-teal': 'lamu-lagoon',
  'wine-sky': 'malindi-midnight',
  'flamingo-volt': 'flamingo-noir',
  'cobalt-blaze': 'malindi-midnight',
  'jade-violet': 'glacier-noir',
  'linen-cobalt': 'cornflower-field',
  'mint-magenta': 'sage-linen',
  'lilac-teal': 'plum-paper',
  'savanna-sunset': 'terracotta-clay',
  'porcelain-coral': 'terracotta-clay',
};
const LEGACY = {
  ...Object.fromEntries(Object.entries(LEGACY_SOURCE).map(([k, v]) => [k, RETIRED[v] ?? v])),
  ...RETIRED,
};

/* ------------------------------------------------------------------ */
/* Colour maths                                                         */
/* ------------------------------------------------------------------ */
const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = (c) =>
  '#' +
  c
    .map((v) =>
      Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase();
/** Mix `b` into `a` by `t` (0–1). */
const mix = (a, b, t) => rgb2hex(hex2rgb(a).map((v, i) => v + (hex2rgb(b)[i] - v) * t));
const lum = (h) => {
  const [r, g, b] = hex2rgb(h).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
/** Move `color` toward `toward` until it reaches `min` contrast against every background. */
function ensure(color, bgs, min, toward) {
  let c = color;
  for (let i = 0; i < 40 && bgs.some((bg) => contrast(c, bg) < min); i += 1)
    c = mix(c, toward, 0.06);
  return c;
}
/** Best readable ink (tinted dark, or white) for text on a filled colour. */
function inkOn(fill) {
  const dark = mix('#000000', fill, 0.14);
  return contrast(dark, fill) >= contrast('#FFFFFF', fill) ? dark : '#FFFFFF';
}

/** Palest tint of `color` (toward white) that still has `min` contrast against `bg`. */
function tintAtLeast(color, bg, min) {
  let best = color;
  for (let t = 0; t <= 0.95; t += 0.01) {
    const c = mix(color, '#FFFFFF', t);
    if (contrast(c, bg) < min) break;
    best = c;
  }
  return best;
}

/** Colour between `bg` and `toward` that just reaches `min` contrast against `bg`. */
function lineAt(bg, min, toward) {
  for (let t = 0.02; t <= 1; t += 0.01) {
    const c = mix(bg, toward, t);
    if (contrast(c, bg) >= min) return c;
  }
  return toward;
}

const rgba = (h, a) => `rgba(${hex2rgb(h).join(', ')}, ${a})`;

/* ------------------------------------------------------------------ */
/* Token derivation                                                     */
/* ------------------------------------------------------------------ */
const failures = [];
function check(theme, label, fg, bg, min) {
  const r = contrast(fg, bg);
  if (r < min) failures.push(`${theme.id}: ${label} ${fg} on ${bg} = ${r.toFixed(2)} (< ${min})`);
}

/** 60 / 30 / 10 tokens: all-white / all-black themes colour the details; the rest colour the sidebar. */
function scheme603010(t) {
  const { main, second, loud, group } = t;
  const e = {};
  if (t.white) {
    // All-white: near-white page (2.5 % of the second colour), white sidebar and cards; the
    // second colour carries selection, counters, badges, icons and headings.
    const K = mix('#0A0A0F', second, 0.1);
    const page = mix('#F8F8F8', second, 0.025);
    const pop = ensure(second, ['#FFFFFF', page], 4.6, '#000000');
    return Object.assign(e, {
      canvas: page,
      'canvas-deep': mix(page, '#000000', 0.03),
      surface: '#FFFFFF',
      'surface-raised': '#FFFFFF',
      forest: '#FFFFFF',
      'forest-deep': page,
      'rail-ink': K,
      'rail-muted': mix(K, '#FFFFFF', 0.18),
      'rail-subtle': ensure(mix(K, '#FFFFFF', 0.45), ['#FFFFFF', mix('#FFFFFF', second, 0.12)], 4.6, K),
      'rail-hover': mix('#FFFFFF', second, 0.06),
      'rail-current': mix('#FFFFFF', second, 0.12),
      'rail-tint': mix('#FFFFFF', second, 0.09),
      'rail-accent': pop,
      pop,
      'pop-text': pop,
      'pop-soft': mix('#FFFFFF', second, 0.1),
      'pop-ink': inkOn(pop),
      'forest-mid': pop,
    });
  }
  if (t.mono) {
    // Black & white: near-white page, white cards, black sidebar; ink-black details, the loud
    // colour marks the selected item in the sidebar.
    const page = '#F6F6F7';
    const accent = ensure(loud, [second, mix(second, '#FFFFFF', 0.12)], 4.6, '#FFFFFF');
    const pop = '#18181B';
    return Object.assign(e, {
      canvas: page,
      'canvas-deep': '#EFEFF1',
      surface: '#FFFFFF',
      'surface-raised': '#FFFFFF',
      forest: second,
      'forest-deep': '#000000',
      'rail-ink': '#FFFFFF',
      'rail-muted': '#D4D4D8',
      'rail-subtle': ensure('#8E8E99', [second, mix(second, '#FFFFFF', 0.12)], 4.6, '#FFFFFF'),
      'rail-hover': mix(second, '#FFFFFF', 0.07),
      'rail-current': mix(second, '#FFFFFF', 0.12),
      'rail-tint': mix(second, accent, 0.25),
      'rail-accent': accent,
      pop,
      'pop-text': pop,
      'pop-soft': '#F1F1F3',
      'pop-ink': '#FFFFFF',
      'forest-mid': pop,
    });
  }
  if (t.black) {
    // All-black: black page and sidebar, near-black cards; the second colour carries the details.
    const card = lineAt('#000000', 1.15, mix('#26262A', second, 0.05));
    const surface = mix('#000000', card, 0.6);
    const pop = ensure(second, [card, surface], 4.6, '#FFFFFF');
    return Object.assign(e, {
      canvas: '#000000',
      'canvas-deep': '#000000',
      surface,
      'surface-raised': card,
      forest: '#000000',
      'forest-deep': surface,
      'rail-ink': '#FFFFFF',
      'rail-muted': '#D4D4D8',
      'rail-subtle': ensure('#8E8E99', ['#000000', mix('#000000', second, 0.18)], 4.6, '#FFFFFF'),
      'rail-hover': mix('#000000', second, 0.08),
      'rail-current': mix('#000000', second, 0.18),
      'rail-tint': mix('#000000', second, 0.14),
      'rail-accent': pop,
      pop,
      'pop-text': pop,
      'pop-soft': mix(card, second, 0.14),
      'pop-ink': inkOn(pop),
      'forest-mid': pop,
    });
  }
  // Dark: `main` page and cards, `second` sidebar with the loud accent on it.
  e.canvas = main;
  e['canvas-deep'] = main;
  e['surface-raised'] = lineAt(main, group === 'oled' ? 1.13 : 1.14, mix(second, '#FFFFFF', 0.12));
  e.surface = mix(main, e['surface-raised'], 0.55);
  const railAccent = ensure(loud, [second], 4.5, '#FFFFFF');
  let current = mix(second, railAccent, 0.3);
  for (let k = 0.3; k > 0.05 && contrast('#FFFFFF', current) < 4.5; k -= 0.03) {
    current = mix(second, railAccent, k);
  }
  return Object.assign(e, {
    forest: second,
    'forest-deep': mix(second, '#000000', 0.18),
    'rail-ink': '#FFFFFF',
    'rail-muted': mix('#FFFFFF', second, 0.2),
    'rail-subtle': ensure(mix('#FFFFFF', second, 0.42), [second, current], 4.5, '#FFFFFF'),
    'rail-hover': mix(second, '#FFFFFF', 0.08),
    'rail-current': current,
    'rail-tint': mix(second, railAccent, 0.38),
    'rail-accent': railAccent,
  });
}

const isLight = (g) => g === 'light' || g === 'mono';

function derive(t) {
  const { group } = t;
  // 60/30/10 themes tint text and lines with a mid-tone of their second colour.
  // All-black themes use a dark grey with a hint of it (their second colours are light pastels).
  const base = t.black
    ? mix('#4A4A52', t.second, 0.18)
    : t.second
      ? mix(t.second, '#FFFFFF', isLight(group) ? 0.45 : 0.25)
      : t.base;
  const v = {};
  if (isLight(group)) {
    v['color-scheme'] = 'light';
    // Page is tinted clearly darker than the white cards so every card reads as a panel.
    v.canvas = mix('#F4F4F6', base, 0.13);
    v['canvas-deep'] = mix('#F4F4F6', base, 0.18);
    v.surface = mix('#FFFFFF', base, 0.06);
    v['surface-raised'] = '#FFFFFF';
    v.forest = mix('#FFFFFF', base, 0.035);
    v['forest-deep'] = mix('#FFFFFF', base, 0.08);
    v.line = mix('#FFFFFF', base, 0.2);
    v['line-soft'] = mix('#FFFFFF', base, 0.11);
    v['line-strong'] = mix('#FFFFFF', base, 0.36);
    const K = mix('#0A0A0F', base, 0.1);
    v.ink = K;
    v['ink-soft'] = ensure(mix(K, base, 0.25), [v.surface, '#FFFFFF', v.forest], 9, K);
    v.muted = ensure(mix(K, base, 0.62), [v.surface, '#FFFFFF', v.canvas, v.forest], 5.4, K);
    v['muted-2'] = ensure(mix(K, base, 0.7), [v.surface, '#FFFFFF'], 4.6, K);
    v.primary = ensure(t.loud ?? t.primary, ['#FFFFFF', v.surface], 4.8, '#000000');
    v.pop = ensure(t.pop ?? mix(v.primary, '#000000', 0.3), ['#FFFFFF', v.surface], 4.5, '#000000');
    v['pop-text'] = v.pop;
    v['forest-mid'] = ensure(mix(v.primary, '#000000', 0.12), [v.surface, '#FFFFFF'], 5, '#000000');
    v['rail-ink'] = K;
    v['rail-muted'] = v['ink-soft'];
    v['rail-subtle'] = ensure(v.muted, [v.forest, mix('#FFFFFF', base, 0.18)], 4.5, K);
    v['rail-hover'] = mix('#FFFFFF', base, 0.14);
    v['rail-current'] = mix('#FFFFFF', v.primary, 0.16);
    v['rail-line'] = mix('#FFFFFF', base, 0.2);
    v['rail-tint'] = mix('#FFFFFF', v.primary, 0.1);
    v['rail-accent'] = v.primary;
    v.lime = v.primary;
    v['lime-soft'] = mix('#FFFFFF', v.primary, 0.1);
    v['pop-soft'] = mix('#FFFFFF', v.pop, 0.11);
    v['pop-text'] = ensure(v.pop, ['#FFFFFF', v.surface, v['pop-soft']], 4.6, '#000000');
    v.chart = v.primary;
    Object.assign(v, {
      amber: '#B45309',
      'amber-soft': '#FEF3C7',
      'amber-ink': '#78350F',
      danger: '#BE123C',
      'danger-soft': '#FFE4E6',
      'danger-on': '#FFFFFF',
      ok: '#047857',
      'ok-soft': '#D1FAE5',
      info: '#1D4ED8',
      'info-soft': '#DBEAFE',
      'shadow-card': `0 1px 2px ${rgba(K, 0.1)}, 0 3px 10px -2px ${rgba(K, 0.09)}`,
      'shadow-float': `0 20px 44px -12px ${rgba(K, 0.22)}`,
    });
  } else {
    const oled = group === 'oled';
    const K = '#09090C';
    v['color-scheme'] = 'dark';
    if (oled) {
      v.canvas = '#000000';
      v['canvas-deep'] = '#000000';
      // Cards lift off pure black by a guaranteed step, keeping the theme's hue.
      v['surface-raised'] = lineAt('#000000', 1.13, mix(base, '#FFFFFF', 0.15));
      v.surface = mix('#000000', v['surface-raised'], 0.6);
      v.forest = '#000000';
      v['forest-deep'] = v.surface;
      v['line-soft'] = mix('#000000', base, 0.18);
      v.line = mix('#000000', base, 0.26);
      v['line-strong'] = mix('#000000', base, 0.42);
    } else {
      v.canvas = mix(K, base, 0.11);
      v['canvas-deep'] = v.canvas;
      v['surface-raised'] = lineAt(v.canvas, 1.14, mix(base, '#FFFFFF', 0.15));
      v.surface = mix(v.canvas, v['surface-raised'], 0.55);
      v.forest = mix(K, base, 0.11);
      v['forest-deep'] = v.surface;
      v['line-soft'] = mix(K, base, 0.31);
      v.line = mix(K, base, 0.4);
      v['line-strong'] = mix(K, base, 0.58);
    }
    v.ink = mix('#FFFFFF', base, 0.03);
    v['ink-soft'] = mix('#FFFFFF', base, 0.12);
    v.muted = ensure(
      mix('#FFFFFF', base, 0.6),
      [v['surface-raised'], v.surface, v.canvas],
      5.6,
      '#FFFFFF',
    );
    v['muted-2'] = ensure(
      mix('#FFFFFF', base, 0.68),
      [v['surface-raised'], v.surface],
      4.6,
      '#FFFFFF',
    );
    v.primary = ensure(t.loud ?? t.primary, [v['surface-raised'], v.surface], 6, '#FFFFFF');
    v.pop = ensure(
      t.pop ?? mix(v.primary, '#FFFFFF', 0.4),
      [v['surface-raised'], v.surface],
      6,
      '#FFFFFF',
    );
    v['pop-text'] = v.pop;
    v['forest-mid'] = mix(v.primary, '#FFFFFF', 0.28);
    v['rail-ink'] = v.ink;
    v['rail-muted'] = mix('#FFFFFF', base, 0.2);
    v['rail-subtle'] = ensure(
      mix('#FFFFFF', base, 0.62),
      [v.forest, mix(v.forest, v.primary, 0.2)],
      4.5,
      '#FFFFFF',
    );
    v['rail-hover'] = mix(v.forest, base, 0.12);
    v['rail-current'] = mix(v.forest, v.primary, 0.17);
    v['rail-line'] = v['line-soft'];
    v['rail-tint'] = mix(v.forest, v.primary, 0.24);
    v['rail-accent'] = v.primary;
    v.lime = v.primary;
    v['lime-soft'] = mix(v.surface, v.primary, 0.18);
    v['pop-soft'] = mix(v['surface-raised'], v.pop, 0.17);
    v['pop-text'] = ensure(v.pop, [v['surface-raised'], v['pop-soft']], 4.6, '#FFFFFF');
    v.chart = v.primary;
    Object.assign(v, {
      amber: '#F2C46B',
      'amber-soft': mix(v['surface-raised'], '#F2C46B', 0.16),
      'amber-ink': '#F6D99F',
      danger: '#FF9188',
      'danger-soft': mix(v['surface-raised'], '#FF9188', 0.16),
      'danger-on': '#241013',
      ok: '#6ADFA7',
      'ok-soft': mix(v['surface-raised'], '#6ADFA7', 0.16),
      info: '#A8C9FF',
      'info-soft': mix(v['surface-raised'], '#A8C9FF', 0.16),
      'shadow-card': '0 1px 2px rgba(0, 0, 0, .7)',
      'shadow-float': '0 24px 56px -14px rgba(0, 0, 0, .9)',
    });
  }
  v['primary-ink'] = inkOn(v.primary);
  v['lime-ink'] = v['primary-ink'];
  v['pop-ink'] = inkOn(v.pop);
  if (t.second) {
    Object.assign(v, scheme603010(t));
    check(t, 'rail-ink on current', v['rail-ink'], v['rail-current'], 4.5);
  }
  // A theme may pin exact token values (used for the Paper Slate look).
  if (t.exact) Object.assign(v, t.exact);

  // Boundaries: borders get a guaranteed minimum contrast against the card colour, for every
  // theme (including pinned ones), so cards, tables and inputs never melt into the page.
  const light = isLight(group);
  const edge = light ? mix('#0A0A0F', base, 0.45) : mix('#FFFFFF', base, 0.4);
  const card = v['surface-raised'];
  v['line-soft'] = lineAt(card, light ? 1.32 : 1.3, edge);
  v.line = lineAt(card, light ? 1.6 : 1.55, edge);
  v['line-strong'] = lineAt(card, light ? 2.2 : 2.1, edge);
  v['rail-line'] = t.mono ? v.forest : light ? v.line : v['line-soft'];
  check(t, 'line', v.line, card, light ? 1.6 : 1.55);
  // White themes rely on the enforced borders (like Paper Slate) rather than a tinted page.
  if (!t.exact && !t.white && !t.mono) check(t, 'card vs page', card, v.canvas, light ? 1.12 : 1.1);

  // Chart colours: tones (lighter / deeper shades) of the ONE theme colour - never a different
  // hue - so status bars, paired series and rating bands always belong together.
  const P = v.chart;
  const paleTo = (min) => tintAtLeast(P, card, min);
  if (light) {
    v['chart-2'] = mix(P, '#FFFFFF', 0.5);
    v['ch-s1'] = mix(P, '#FFFFFF', 0.62);
    v['ch-s2'] = mix(P, '#FFFFFF', 0.38);
    v['ch-s3'] = mix(P, '#000000', 0.28);
    v['ch-s5'] = paleTo(1.45);
  } else {
    v['chart-2'] = mix(P, '#FFFFFF', 0.45);
    v['ch-s1'] = mix(P, card, 0.55);
    v['ch-s2'] = mix(P, card, 0.3);
    v['ch-s3'] = mix(P, '#FFFFFF', 0.25);
    v['ch-s5'] = mix(P, '#FFFFFF', 0.58);
  }
  v['ch-s4'] = P;
  if (t.second) {
    // 30 % colour carries the secondary series; steps run from it to the loud accent.
    const S = light || t.black ? t.second : mix(t.second, '#FFFFFF', 0.4);
    v['chart-2'] = S;
    v['ch-s1'] = mix(S, card, 0.55);
    v['ch-s2'] = S;
    v['ch-s3'] = mix(S, P, 0.5);
    v['ch-s5'] = mix(P, '#FFFFFF', light ? 0.45 : 0.4);
  }
  v['ch-neutral'] = mix(v.muted, card, 0.35);

  // WCAG checks: body text 4.5:1, large/UI 3:1
  check(t, 'ink', v.ink, v['surface-raised'], 7);
  check(t, 'muted', v.muted, v['surface-raised'], 4.5);
  check(t, 'muted', v.muted, v.surface, 4.5);
  check(t, 'muted-2', v['muted-2'], v.surface, 4.5);
  check(t, 'primary-ink', v['primary-ink'], v.primary, 4.5);
  check(t, 'pop-ink', v['pop-ink'], v.pop, 4.5);
  check(t, 'primary', v.primary, v['surface-raised'], 4.5);
  check(t, 'pop-text', v['pop-text'], v['surface-raised'], 4.5);
  check(t, 'pop-text', v['pop-text'], v['pop-soft'], 4.5);
  check(t, 'rail-subtle', v['rail-subtle'], v.forest, 4.5);
  check(t, 'forest-mid', v['forest-mid'], v.surface, 4.5);
  for (const k of ['amber', 'danger', 'ok', 'info']) check(t, k, v[k], v[`${k}-soft`], 4.5);
  return v;
}

const SOURCE = PREVIEW_FILE ? JSON.parse(readFileSync(resolve(PREVIEW_FILE), 'utf8')) : THEMES;
const derived = SOURCE.map((t) => ({ ...t, v: derive(t) }));
if (failures.length) {
  console.error('Contrast check failed:\n  ' + failures.join('\n  '));
  process.exit(1);
}
if (PREVIEW_FILE) {
  process.stdout.write(JSON.stringify(derived, null, 2));
  process.exit(0);
}

/* ------------------------------------------------------------------ */
/* Emit CSS                                                             */
/* ------------------------------------------------------------------ */
const decls = (obj, prefix = '') =>
  Object.entries(obj)
    .map(([k, val]) =>
      k === 'color-scheme' ? `  color-scheme: ${val};` : `  --${prefix}${k}: ${val};`,
    )
    .join('\n');

const W = 'html[data-nec-workspace="true"]';
const workspaceCss = [
  '/* Generated by scripts/generate-themes.mjs - edit the theme list there, then run `npm run themes:generate`.',
  '   Each theme = one colour family: primary plus tones of it (accent, chart series). */',
  ...derived.map((t) => {
    const sel = [`${W}[data-theme="${t.id}"]`, `${W} .theme-swatch[data-sample="${t.id}"]`];
    if (t.id === WORKSPACE_DEFAULT) sel.unshift(W);
    return `/* ${t.name} - ${t.tone} */\n${sel.join(',\n')} {\n${decls(t.v)}\n}`;
  }),
].join('\n\n');

const P = 'html[data-nec-public="true"]';
const pubKeys = [
  'canvas',
  'surface',
  'surface-raised',
  'forest',
  'rail-accent',
  'ink',
  'ink-soft',
  'muted',
  'line',
  'line-soft',
  'line-strong',
  'forest-mid',
  'lime-soft',
  'primary',
  'primary-ink',
  'pop',
  'pop-ink',
  'pop-soft',
];
const publicCss = [
  '/* Generated by scripts/generate-themes.mjs - do not edit by hand. */',
  ...derived.map((t) => {
    const sel = [`${P}[data-theme="${t.id}"]`, `${P} .pub-theme-swatch[data-sample="${t.id}"]`];
    if (t.id === PUBLIC_DEFAULT) sel.unshift(P);
    const vars = Object.fromEntries(pubKeys.map((k) => [k, t.v[k]]));
    return `/* ${t.name} */\n${sel.join(',\n')} {\n${isLight(t.group) ? '  color-scheme: light;\n' : '  color-scheme: dark;\n'}${decls(vars, 'pub-')}\n}`;
  }),
].join('\n\n');

const lightIds = derived.filter((t) => isLight(t.group)).map((t) => t.id);
const lightSel = (suffix) => lightIds.map((id) => `${P}[data-theme="${id}"] ${suffix}`).join(',\n');
const publicLightCss = `/* Generated: soft shadows for light themes. */
${lightSel('.pub-theme-panel')} {
  box-shadow: 0 20px 44px rgba(20, 16, 24, 0.14);
}

${lightSel('.pub-header.is-scrolled')} {
  box-shadow: 0 10px 28px rgba(20, 16, 24, 0.08);
}

${lightSel('.pub-photo-frame')} {
  box-shadow: 0 24px 52px color-mix(in srgb, var(--pub-primary) 16%, rgba(15, 17, 21, 0.08));
}

${[lightSel('.pub-service-card:hover'), lightSel('.pub-cta-band'), lightSel('.pub-card-featured')].join(',\n')} {
  box-shadow: 0 18px 40px color-mix(in srgb, var(--pub-primary) 12%, rgba(15, 17, 21, 0.08));
}

${lightSel('.pub-stats-bar')} {
  box-shadow: 0 14px 34px color-mix(in srgb, var(--pub-primary) 10%, rgba(15, 17, 21, 0.06));
}`;

function replaceRegion(file, name, content) {
  const path = resolve(root, file);
  const src = readFileSync(path, 'utf8');
  const start = `/* @${name}:start */`;
  const end = `/* @${name}:end */`;
  const i = src.indexOf(start);
  const j = src.indexOf(end);
  if (i < 0 || j < 0) throw new Error(`Markers for ${name} not found in ${file}`);
  writeFileSync(path, `${src.slice(0, i + start.length)}\n${content}\n${src.slice(j)}`);
}

replaceRegion('src/workspaces/workspace.css', 'generated-themes', workspaceCss);
replaceRegion('src/styles/publicTheme.css', 'generated-public-themes', publicCss);
replaceRegion('src/styles/publicTheme.css', 'generated-public-light', publicLightCss);

/* ------------------------------------------------------------------ */
/* Emit TS catalogue                                                    */
/* ------------------------------------------------------------------ */
const ts = `/* Generated by scripts/generate-themes.mjs - do not edit by hand. */

export type ThemeGroup = 'dusk' | 'light' | 'mono' | 'oled';

export const THEME_CATALOG = [
${derived
  .map(
    (t) =>
      `  { id: '${t.id}', name: '${t.name}', tone: '${t.tone}', group: '${t.group}', primary: '${t.v.primary}', primaryInk: '${t.v['primary-ink']}', pop: '${t.v.pop}' },`,
  )
  .join('\n')}
] as const satisfies ReadonlyArray<{
  id: string;
  name: string;
  tone: string;
  group: ThemeGroup;
  primary: string;
  primaryInk: string;
  pop: string;
}>;

export type ThemeId = (typeof THEME_CATALOG)[number]['id'];

export const WORKSPACE_DEFAULT_THEME: ThemeId = '${WORKSPACE_DEFAULT}';
export const PUBLIC_DEFAULT_THEME: ThemeId = '${PUBLIC_DEFAULT}';

/** Retired theme ids mapped to their closest replacement, so saved choices still resolve. */
export const LEGACY_THEME_IDS: Readonly<Record<string, ThemeId>> = {
${Object.entries(LEGACY)
  .map(([k, val]) => `  '${k}': '${val}',`)
  .join('\n')}
};

export const THEME_GROUPS: ReadonlyArray<{ group: ThemeGroup; title: string; ariaLabel: string }> = [
  { group: 'dusk', title: 'Soft dark · tinted night', ariaLabel: 'Soft dark themes' },
  { group: 'oled', title: 'True black · OLED', ariaLabel: 'True black OLED themes' },
  { group: 'light', title: 'Light · white', ariaLabel: 'Light themes' },
  { group: 'mono', title: 'Black & white', ariaLabel: 'Black and white themes' },
];

/** Resolve any stored or URL theme id (including retired ones) to a current theme id. */
export function resolveThemeId(val: string | null | undefined, fallback: ThemeId): ThemeId {
  if (!val) return fallback;
  const hit = THEME_CATALOG.find((t) => t.id === val);
  if (hit) return hit.id;
  return LEGACY_THEME_IDS[val] ?? fallback;
}
`;
writeFileSync(resolve(root, 'src/theme/themeCatalog.ts'), ts);

for (const t of derived) {
  console.log(
    `${t.id.padEnd(15)} primary ${t.v.primary} (ink ${contrast(t.v['primary-ink'], t.v.primary).toFixed(1)}:1)  pop ${t.v.pop}  muted ${contrast(t.v.muted, t.v['surface-raised']).toFixed(1)}:1`,
  );
}
console.log(`\n✓ ${derived.length} themes generated, all contrast checks passed.`);
