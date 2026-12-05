#!/usr/bin/env node
/**
 * Theme generator — single source of truth for every colour theme.
 *
 * Idea: each theme is ONE colour family — canvas, rail, lines and primary share a hue, and every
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
  // 1 — the original look from the first dashboards preview, reproduced token-for-token.
  {
    id: 'flamingo-noir',
    name: 'Flamingo Noir',
    tone: 'True black, flamingo pink & soft rose',
    group: 'oled',
    base: '#8A2A45',
    primary: '#FB7185',
    pop: '#FDA4AF',
    exact: {
      canvas: '#000000',
      'canvas-deep': '#000000',
      surface: '#0C0709',
      'surface-raised': '#160C11',
      forest: '#000000',
      'forest-deep': '#08080A',
      line: '#321A24',
      'line-soft': '#231219',
      'line-strong': '#542B3C',
      ink: '#FFFFFF',
      'ink-soft': '#E5E7EB',
      muted: '#A1A1AA',
      'muted-2': '#8A8A93',
      'rail-ink': '#FFFFFF',
      'rail-muted': '#D4D4D8',
      'rail-subtle': '#8E8E99',
      'rail-hover': '#170D12',
      'rail-current': '#361321',
      'rail-line': '#2B151F',
      'rail-tint': '#421627',
      'rail-accent': '#FB7185',
      'forest-mid': '#FDA4AF',
      primary: '#FB7185',
      'primary-ink': '#21040B',
      lime: '#FB7185',
      'lime-soft': '#33121D',
      'lime-ink': '#21040B',
      chart: '#F43F5E',
      'amber-soft': '#3B3021',
      'danger-soft': '#42272B',
      'ok-soft': '#213E33',
      'info-soft': '#243653',
      'shadow-card': '0 1px 2px rgba(0, 0, 0, .78)',
      'shadow-float': '0 24px 56px -14px rgba(0, 0, 0, .92)',
    },
  },
  // Soft dark — tinted night surfaces
  {
    id: 'lamu-lagoon',
    name: 'Lamu Lagoon',
    tone: 'Deep lagoon, turquoise & sea green',
    group: 'dusk',
    base: '#1F5C5C',
    primary: '#4FD1C5',
  },
  {
    id: 'malindi-midnight',
    name: 'Malindi Midnight',
    tone: 'Ocean navy, cobalt & cornflower',
    group: 'dusk',
    base: '#27407A',
    primary: '#7AA2FF',
  },
  {
    id: 'jacaranda-dusk',
    name: 'Jacaranda Dusk',
    tone: 'Twilight violet, jacaranda & lilac',
    group: 'dusk',
    base: '#4F4280',
    primary: '#B79CFF',
  },
  {
    id: 'laikipia-olive',
    name: 'Laikipia Olive',
    tone: 'Olive night, khaki & dry grass',
    group: 'dusk',
    base: '#55552C',
    primary: '#CFCB6A',
  },
  {
    id: 'chalbi-dunes',
    name: 'Chalbi Dunes',
    tone: 'Desert dusk, sand & warm wheat',
    group: 'dusk',
    base: '#6B5A3E',
    primary: '#E6C690',
  },
  // True black — OLED
  {
    id: 'avocado-noir',
    name: 'Avocado Noir',
    tone: 'True black, avocado & lime',
    group: 'oled',
    base: '#3F5A22',
    primary: '#A3E635',
  },
  {
    id: 'glacier-noir',
    name: 'Glacier Noir',
    tone: 'True black, glacier ice & aqua',
    group: 'oled',
    base: '#1E4E5C',
    primary: '#67E8F9',
  },
  {
    id: 'copper-noir',
    name: 'Copper Noir',
    tone: 'True black, copper & apricot',
    group: 'oled',
    base: '#6A3A1E',
    primary: '#FB923C',
  },
  // Light — paper
  {
    id: 'terracotta-clay',
    name: 'Terracotta Clay',
    tone: 'Sandstone paper, terracotta & rust',
    group: 'light',
    base: '#C08A64',
    primary: '#A4482A',
  },
  {
    id: 'burgundy-linen',
    name: 'Burgundy Linen',
    tone: 'Warm linen, burgundy & mulberry',
    group: 'light',
    base: '#B88A8E',
    primary: '#7A1F3D',
  },
  {
    id: 'plum-paper',
    name: 'Plum Paper',
    tone: 'Lilac paper, plum & orchid',
    group: 'light',
    base: '#9C86A8',
    primary: '#6B2D6B',
  },
  {
    id: 'marigold-sun',
    name: 'Marigold Sun',
    tone: 'Butter paper, marigold & bronze',
    group: 'light',
    base: '#C9A84A',
    primary: '#8A5A00',
  },
  {
    id: 'sage-linen',
    name: 'Sage Linen',
    tone: 'Sage paper, olive & fern',
    group: 'light',
    base: '#8FA382',
    primary: '#4A6328',
  },
  {
    id: 'cornflower-field',
    name: 'Cornflower Field',
    tone: 'Periwinkle paper, cornflower & sky',
    group: 'light',
    base: '#8C9BD0',
    primary: '#3557C2',
  },
  // Clean white & slate — modelled on a plain productivity dashboard (white cards, grey page,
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

const WORKSPACE_DEFAULT = 'flamingo-noir';
const PUBLIC_DEFAULT = 'flamingo-noir';

// Retired theme ids → closest current theme, so saved preferences keep working.
const LEGACY = {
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

function derive(t) {
  const { base, group } = t;
  const v = {};
  if (group === 'light') {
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
    v.primary = ensure(t.primary, ['#FFFFFF', v.surface], 4.8, '#000000');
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
    v.primary = ensure(t.primary, [v['surface-raised'], v.surface], 6, '#FFFFFF');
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
  // A theme may pin exact token values (used to reproduce the original Flamingo Noir look).
  if (t.exact) Object.assign(v, t.exact);

  // Boundaries: borders get a guaranteed minimum contrast against the card colour, for every
  // theme (including pinned ones), so cards, tables and inputs never melt into the page.
  const light = group === 'light';
  const edge = light ? mix('#0A0A0F', base, 0.45) : mix('#FFFFFF', base, 0.4);
  const card = v['surface-raised'];
  v['line-soft'] = lineAt(card, light ? 1.32 : 1.3, edge);
  v.line = lineAt(card, light ? 1.6 : 1.55, edge);
  v['line-strong'] = lineAt(card, light ? 2.2 : 2.1, edge);
  v['rail-line'] = light ? v.line : v['line-soft'];
  check(t, 'line', v.line, card, light ? 1.6 : 1.55);
  if (!t.exact) check(t, 'card vs page', card, v.canvas, light ? 1.12 : 1.1);

  // Chart colours: tones (lighter / deeper shades) of the ONE theme colour — never a different
  // hue — so status bars, paired series and rating bands always belong together.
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
  '/* Generated by scripts/generate-themes.mjs — edit the theme list there, then run `npm run themes:generate`.',
  '   Each theme = one colour family: primary plus tones of it (accent, chart series). */',
  ...derived.map((t) => {
    const sel = [`${W}[data-theme="${t.id}"]`, `${W} .theme-swatch[data-sample="${t.id}"]`];
    if (t.id === WORKSPACE_DEFAULT) sel.unshift(W);
    return `/* ${t.name} — ${t.tone} */\n${sel.join(',\n')} {\n${decls(t.v)}\n}`;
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
  '/* Generated by scripts/generate-themes.mjs — do not edit by hand. */',
  ...derived.map((t) => {
    const sel = [`${P}[data-theme="${t.id}"]`, `${P} .pub-theme-swatch[data-sample="${t.id}"]`];
    if (t.id === PUBLIC_DEFAULT) sel.unshift(P);
    const vars = Object.fromEntries(pubKeys.map((k) => [k, t.v[k]]));
    return `/* ${t.name} */\n${sel.join(',\n')} {\n${t.group === 'light' ? '  color-scheme: light;\n' : '  color-scheme: dark;\n'}${decls(vars, 'pub-')}\n}`;
  }),
].join('\n\n');

const lightIds = derived.filter((t) => t.group === 'light').map((t) => t.id);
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
const ts = `/* Generated by scripts/generate-themes.mjs — do not edit by hand. */

export type ThemeGroup = 'dusk' | 'light' | 'oled';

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
  { group: 'light', title: 'Light · paper', ariaLabel: 'Light themes' },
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
