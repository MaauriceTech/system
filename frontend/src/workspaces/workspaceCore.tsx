/* eslint-disable react-refresh/only-export-components */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NOTIFICATION_TITLES } from '../services/rules/conduct';
import {
  THEME_CATALOG,
  THEME_GROUPS,
  WORKSPACE_DEFAULT_THEME,
  resolveThemeId,
  type ThemeGroup as CatalogThemeGroup,
  type ThemeId,
} from '../theme/themeCatalog';
import { mockApi } from '../services/mockApi';
import { syncThemeFavicon } from '../utils/themeFavicon';
import { THEME_PICKER_VISIBLE } from '../theme/themeLock';
import {
  AppError,
  Errand,
  Notification,
  Report,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketStatus,
} from '../types';
import { CountUp } from '../components/common/CountUp';
import { IncidentReportsPanel } from './IncidentReportsPanel';
import './workspaceFonts.css';
import { applyFont, FONTS, readFont, saveFont, type FontId } from '../lib/fonts';
import { applyTextSize, readTextSize, saveTextSize, TEXT_SIZES, type TextSizeId } from '../lib/textSize';

export const TIME_ZONE = 'Africa/Nairobi';
export const MS_MIN = 60_000;
export const MS_HOUR = 60 * MS_MIN;
export const MS_DAY = 24 * MS_HOUR;
export const COMMISSION_RATE = 0.1;
export const COMMISSION_BLOCK_LIMIT_KES = 500;
/** Commission reminders: gentle at 250, warning at 400, listing paused at 500. */
export const COMMISSION_REMIND_KES = 250;
export const COMMISSION_WARN_KES = 400;
export const REPLY_WINDOW_MIN = { express: 15, standard: 90 } as const;
export const AUTO_CONFIRM_HOURS = 48;
export const FEE_MIN_KES = 50;
export const FEE_MAX_KES = 5000;
export const EXPRESS_FEE_MAX_KES = 10000;
export const CHART_WEEKS = 8;
export const CHAT_MESSAGE_LIMIT = 1000;
export const PROFILE_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PROFILE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PROFILE_PHOTO_EDGE = 512;

export const SYSTEM_SERVICES = [
  'Shopping',
  'Delivery',
  'Document collection',
  'Queueing',
] as const;

export const SYSTEM_AREAS = [
  'Nyeri CBD',
  'Karatina',
  'Ruringu',
  'Kamakwa',
  'Mukurweini',
  'Othaya',
] as const;

export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c),
  );

export const initials = (name: string): string =>
  String(name || 'U')
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'U';

export function maskPhone(phone?: string | null): string {
  const raw = String(phone || '').trim();
  if (!raw) return 'Not provided';
  const digits = raw.replace(/\s+/g, '');
  if (digits.length < 7) return raw;
  return `${digits.slice(0, 4)} ••• ${digits.slice(-3)}`;
}

export interface ParsedErrandBrief {
  title: string;
  summary: string;
  items: Array<[string, string, string]>;
  hasStructuredItems: boolean;
  budgetKes: number | null;
}

export function parseErrandDescription(
  errand: Pick<Errand, 'description' | 'serviceType' | 'area'>,
): ParsedErrandBrief {
  const raw = (errand.description || '').trim();
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let title = `${errand.serviceType} in ${errand.area}`;
  let summary = raw;
  let budgetKes: number | null = null;
  const items: Array<[string, string, string]> = [];

  if (lines.length > 0) {
    const first = lines[0];
    const sepMatch = first.match(/\s(?:-|\u2014)\s/);
    if (sepMatch && sepMatch.index !== undefined) {
      const head = first.slice(0, sepMatch.index);
      const rest = first.slice(sepMatch.index + sepMatch[0].length);
      if (head.length <= 64) {
        title = head.trim();
        summary = rest.trim() || raw;
      }
    } else if (first.length <= 56 && lines.length > 1) {
      title = first;
      summary = lines[1];
    } else {
      title = first.length > 48 ? `${first.slice(0, 45)}…` : first;
      summary = first;
    }

    for (const ln of lines.slice(1)) {
      const budgetMatch = ln.match(/^Budget:\s*KES\s*([\d,]+)/i);
      if (budgetMatch) {
        budgetKes = Number(budgetMatch[1].replace(/,/g, '')) || null;
        continue;
      }
      if (ln.startsWith('- ') || ln.startsWith('• ')) {
        const clean = ln.slice(2).trim();
        const [itemName, qty] = clean.split('·').map((s) => s.trim());
        if (itemName) {
          items.push([itemName, qty || '1', 'Confirm details in Chat.']);
        }
      }
    }
  }

  const hasStructuredItems = items.length > 0;
  if (!hasStructuredItems) {
    items.push([
      summary || errand.serviceType,
      '1 errand',
      `${errand.serviceType} · ${errand.area}`,
    ]);
  }

  return { title, summary, items, hasStructuredItems, budgetKes };
}

/**
 * the full errand name for the errand's own page. Lists keep the short
 * (cut) title from parseErrandDescription; the details page shows the whole name, like the
 * Warm (5341) task page.
 */
export function fullErrandTitle(
  errand: Pick<Errand, 'description' | 'serviceType' | 'area'>,
  parsed: ParsedErrandBrief = parseErrandDescription(errand),
): string {
  if (!parsed.title.endsWith('\u2026')) return parsed.title;
  const first = (errand.description || '').split(/\r?\n/)[0]?.trim();
  return first || parsed.title;
}

const nf = new Intl.NumberFormat('en-KE', { maximumFractionDigits: 0 });
const dtFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
const dmFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
});
const ymdFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const longFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

export const fmt = {
  n: nf,
  dt: dtFmt,
  dm: dmFmt,
  ymd: ymdFmt,
  long: longFmt,
  kes(v: number): string {
    return 'KES ' + nf.format(Math.round(Number(v) || 0));
  },
  when(iso?: string | Date | null): string {
    if (!iso) return '-';
    const d = iso instanceof Date ? iso : new Date(iso);
    if (Number.isNaN(d.getTime())) return '-';
    const parts = dtFmt.formatToParts(d);
    const g = (t: string) => parts.find((x) => x.type === t)?.value || '';
    return `${g('day')} ${g('month')}, ${g('hour')}:${g('minute')} ${g('dayPeriod').toUpperCase()}`;
  },
  dur(ms: number): string {
    const safeMs = Math.max(0, ms);
    const m = Math.round(safeMs / MS_MIN);
    if (safeMs > 0 && m === 0) return '< 1 min';
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h} h ${r} min` : `${h} h`;
  },
};

export function timeAgo(iso?: string | null): string {
  if (!iso) return '-';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return '-';
  const m = Math.max(0, Math.round((Date.now() - parsed) / MS_MIN));
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`;
}

export function byLocalDate(iso: string | number | Date): string {
  return fmt.ymd.format(new Date(iso));
}

export function formatMonthYear(iso?: string | null): string {
  if (!iso) return '2026';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '2026';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function getNairobiMondayUtc(now: Date = new Date()): Date {
  const nairobiYmd = fmt.ymd.format(now);
  const monday = new Date(`${nairobiYmd}T00:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday;
}

export function csvCell(value: unknown): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function downloadTextFile(
  filename: string,
  data: string,
  type = 'text/plain;charset=utf-8',
): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}

/* ===================== EXACT SVG ICON SET ===================== */
export const I: Record<string, string> = {
  check:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19.5 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  clock:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 7.5V12l3 1.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  alert:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l9 16H3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 10v4M12 17.3v.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2.5L5 13.5h6L9.5 21.5 19 10h-6z" fill="currentColor"/></svg>',
  arrow:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  upRight:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M8 7h9v9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 01-10.8 6.7L4 20l1.8-5A7.5 7.5 0 1120 11.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8 10.5V7.5a4 4 0 018 0v3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.8l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.4l6.2-.9z"/></svg>',
  shield:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l7.5 3v5.6c0 4.6-3.1 8.2-7.5 9.8-4.4-1.6-7.5-5.2-7.5-9.8V5.8z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8.7 11.8l2.2 2.2 4.4-4.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  sparkle:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c.5 5.3 3.5 8.4 8.5 9-5 .6-8 3.7-8.5 9-.5-5.3-3.5-8.4-8.5-9 5-.6 8-3.7 8.5-9z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  inbox:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h16v13H4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M4 13h4.5l1.5 2.5h4l1.5-2.5H20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 10.8L12 3.8l8.5 7v8.4a1.3 1.3 0 01-1.3 1.3H4.8a1.3 1.3 0 01-1.3-1.3z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9.5 20.5v-5.5h5v5.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  jobs: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="6.5" width="17" height="13" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M9 6.5V5a2 2 0 012-2h2a2 2 0 012 2v1.5M3.5 11.5h17M10 13.5h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  money:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3 10h18" stroke="currentColor" stroke-width="1.7"/><circle cx="16.5" cy="14.5" r="1.2" fill="currentColor"/></svg>',
  trend:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V13M10 19V8M16 19v-5M22 19V4M2 19h21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  listing:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5L12 3l8 6.5V19a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 19z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8.5 20.5v-6h7v6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  chevron:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 11v5M12 8v.3" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  support:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 0115 0v4.5a2.5 2.5 0 01-2.5 2.5h-1v-7h3.5M4.5 12v4.5A2.5 2.5 0 007 19h1v-7H4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.7 12S6.1 6.2 12 6.2 21.3 12 21.3 12 17.9 17.8 12 17.8 2.7 12 2.7 12z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.8" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>',
  receipt:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9 8h6M9 12h6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9a6 6 0 0112 0c0 5 2 6 2 7H4c0-1 2-2 2-7M10 20h4"/></svg>',
  palette:
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M4 12h16M12 4v16"/><path d="M12 12h8v4a4 4 0 0 1-4 4h-4z" fill="currentColor" stroke="none"/></svg>',
  font: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 19L8.5 5h1L15 19M5.3 14h7.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="18.2" cy="16.2" r="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M20.8 13v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  textSize: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 19l4.6-12h.8l4.6 12M4.3 14.5h6.4M14 19l3-8h.6l3 8M15.2 16.3h4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  logout:
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
  pulse:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12h4l3-7 4 14 3-7h6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  bookmark:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12a1 1 0 0 1 1 1v16l-7-4.5-7 4.5v-16a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

interface ParsedSvgDef {
  attrs: Record<string, string>;
  inner: string;
}

const PARSED_ICONS: Record<string, ParsedSvgDef> = Object.fromEntries(
  Object.entries(I).map(([key, raw]) => {
    const match = raw.match(/^<svg([^>]*)>([\s\S]*)<\/svg>$/i);
    if (!match) return [key, { attrs: {}, inner: '' }];
    const attrs: Record<string, string> = {};
    const attrRegex = /([a-zA-Z-]+)="([^"]*)"/g;
    let m: RegExpExecArray | null;
    while ((m = attrRegex.exec(match[1])) !== null) {
      const attrName = m[1];
      if (attrName === 'viewBox' || attrName === 'aria-hidden') continue;
      const reactKey = attrName.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      attrs[reactKey] = m[2];
    }
    return [key, { attrs, inner: match[2] }];
  }),
);

export const Icon: React.FC<{ name: keyof typeof I; className?: string }> = ({
  name,
  className,
}) => {
  const def = PARSED_ICONS[name];
  if (!def) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      aria-hidden="true"
      {...def.attrs}
      className={className}
      dangerouslySetInnerHTML={{ __html: def.inner }}
    />
  );
};

/**
 * Small "nothing here yet" note for panels and side cards. Same look as the full-page empty
 * state and the chart empty state: tinted icon circle + short text.
 */
export const EmptyNote: React.FC<{ children: React.ReactNode; icon?: keyof typeof I }> = ({
  children,
  icon = 'inbox',
}) => (
  <div className="desk-empty state state-compact">
    <span className="state-icon">
      <Icon name={icon} />
    </span>
    <p>{children}</p>
  </div>
);

/**
 * Loading placeholder shaped like a workspace page (KPI strip + a content card), matching the
 * Insights / Performance loading look. Shimmer style comes from .skel-card.
 */
export const PageSkeleton: React.FC = () => (
  <div className="stack" aria-hidden="true">
    <div className="kpi-strip">
      {[0, 1, 2, 3].map((i) => (
        <div data-w="" key={i}>
          <section className="card skel-card" style={{ height: 104 }} />
        </div>
      ))}
    </div>
    <section className="card skel-card" style={{ height: 300 }} />
  </div>
);

export const StarsView: React.FC<{ rating?: number | null }> = ({ rating }) => {
  const rounded = Math.round(Number(rating) || 0);
  return (
    <span className="stars" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) => (
        <svg key={n} viewBox="0 0 24 24" className={n <= rounded ? '' : 'empty'}>
          <path
            fill="currentColor"
            d="M12 2.8l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.4l6.2-.9z"
          />
        </svg>
      ))}
    </span>
  );
};

/* ===================== WORKSPACE THEMES (generated: src/theme/themeCatalog.ts) ===================== */
export const THEME_KEY = 'nyeri-workspace-theme';
export const PUBLIC_THEME_STORAGE_KEY = 'nyeri-public-theme';
export type ThemeGroup = CatalogThemeGroup;

/** One matching colour family per theme (primary + analogous accent). */
export const THEMES = THEME_CATALOG;

export type WorkspaceThemeId = ThemeId;

/* ===================== WORKSPACE FONTS (Google Fonts, self-hosted) ===================== */
export { FONT_KEY, FONTS } from '../lib/fonts';
export type WorkspaceFontId = FontId;

function resolveTheme(val?: string | null): (typeof THEMES)[number] {
  const id = resolveThemeId(val, WORKSPACE_DEFAULT_THEME);
  return THEMES.find((t) => t.id === id) || THEMES[0];
}

export function useWorkspaceTheme(): {
  themeId: WorkspaceThemeId;
  setThemeId: (id: WorkspaceThemeId) => void;
} {
  const [themeId, setThemeState] = useState<WorkspaceThemeId>(() => {
    if (!THEME_PICKER_VISIBLE) return WORKSPACE_DEFAULT_THEME;
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('theme');
      if (fromUrl) return resolveTheme(fromUrl).id;
      const saved =
        localStorage.getItem(THEME_KEY) ||
        localStorage.getItem(PUBLIC_THEME_STORAGE_KEY) ||
        localStorage.getItem('nyeri-provider-workspace-test-theme') ||
        localStorage.getItem('nyeri-provider-theme');
      if (saved) return resolveTheme(saved).id;
    } catch {
      // ignore storage access issues
    }
    return WORKSPACE_DEFAULT_THEME;
  });

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.necWorkspace = 'true';
    applyFont(readFont());
    applyTextSize(readTextSize());
    return () => {
      delete root.dataset.necWorkspace;
      delete root.dataset.theme;
      delete root.dataset.font;
      delete root.dataset.textSize;
    };
  }, []);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = themeId;
    syncThemeFavicon(themeId);
  }, [themeId]);

  const setThemeId = useCallback((nextId: WorkspaceThemeId) => {
    const resolved = resolveTheme(nextId).id;
    setThemeState(resolved);
    try {
      localStorage.setItem(THEME_KEY, resolved);
      localStorage.setItem(PUBLIC_THEME_STORAGE_KEY, resolved);
    } catch {
      // ignore storage errors
    }
  }, []);

  return { themeId, setThemeId };
}

/* ===================== CHARTS (EXACT SVG GENERATORS) ===================== */
export interface ChartPoint {
  label: string;
  value: number;
}

const CH = { w: 640, h: 226, l: 42, r: 12, t: 22, b: 34 };

function niceMaxCore(v: number): number {
  if (v <= 0) return 3;
  const raw = v / 3;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  const step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 3 ? 3 : m <= 5 ? 5 : 10) * p;
  return Math.max(3, step * 3);
}

function frame(o: Partial<typeof CH> = {}) {
  return {
    w: o.w || CH.w,
    h: o.h || CH.h,
    l: o.l ?? CH.l,
    r: o.r ?? CH.r,
    t: o.t ?? CH.t,
    b: o.b ?? CH.b,
  };
}

function tipSvg(x: number, y: number, t: string, w = 0, fw = CH.w): string {
  const tw = w || t.length * 5.7 + 16;
  const tx = Math.min(Math.max(x - tw / 2, 0), fw - tw);
  return `<g class="tip"><rect x="${tx}" y="${y - 27}" width="${tw}" height="21" rx="6"/><text x="${tx + tw / 2}" y="${y - 13}" text-anchor="middle">${esc(t)}</text></g>`;
}

function srTable(
  cap: string,
  rows: ChartPoint[],
  a: string,
  b: string,
  vt: (v: number) => string,
): string {
  return `<div class="sr-only"><table><caption>${esc(cap)}</caption><thead><tr><th scope="col">${esc(a)}</th><th scope="col">${esc(b)}</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.label)}</td><td>${esc(vt(r.value))}</td></tr>`).join('')}</tbody></table></div>`;
}

function axesSvg(max: number, unit: string, f = CH): string {
  const iw = f.w - f.l - f.r;
  const ih = f.h - f.t - f.b;
  let s = '';
  for (let i = 0; i <= 3; i++) {
    const y = f.t + ih - (ih * i) / 3;
    s += `<line class="gl" x1="${f.l}" x2="${f.l + iw}" y1="${y}" y2="${y}"/><text class="grid-num" x="${f.l - 8}" y="${y + 3.5}" text-anchor="end">${fmt.n.format((max * i) / 3)}</text>`;
  }
  return s + `<text class="axt" x="0" y="${Math.max(10, f.t - 12)}">${esc(unit)}</text>`;
}

export function smoothPath(points: number[][], minY?: number, maxY?: number): string {
  if (points.length === 0) return '';
  if (points.length < 3) {
    return points.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  }
  const clampY = (y: number) => {
    let res = y;
    if (minY !== undefined) res = Math.max(minY, res);
    if (maxY !== undefined) res = Math.min(maxY, res);
    return res;
  };
  let d = `M${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = clampY(p1[1] + (p2[1] - p0[1]) / 6);
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = clampY(p2[1] - (p3[1] - p1[1]) / 6);
    d += `C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

export function barChartHtml(
  title: string,
  rows: ChartPoint[],
  unit: string,
  vt: (v: number) => string,
  o: Partial<typeof CH> & { title?: boolean; showLatestLabel?: boolean } = {},
): string {
  if (!rows.length) rows = [{ label: 'Now', value: 0 }];
  const f = frame(o);
  const max = niceMaxCore(Math.max(...rows.map((r) => r.value)));
  const iw = f.w - f.l - f.r;
  const ih = f.h - f.t - f.b;
  const slot = iw / rows.length;
  const bw = Math.min(32, slot * 0.48);
  const grid = axesSvg(max, unit, f);
  const g = rows
    .map((r, i) => {
      const h = Math.max(r.value ? 3 : 1.5, (r.value / max) * ih);
      const x = f.l + i * slot + (slot - bw) / 2;
      const y = f.t + ih - h;
      const latest = i === rows.length - 1;
      const t = `${r.label}: ${vt(r.value)}`;
      return `<g class="pt" tabindex="0" aria-label="${esc(t)}"><rect class="hit" x="${f.l + i * slot}" y="${f.t}" width="${slot}" height="${ih}" fill="transparent"/><rect class="bar" x="${x}" y="${y}" width="${bw}" height="${h}" rx="4" fill="var(--chart)" opacity="${latest ? 1 : 0.72}"/>${latest && o.showLatestLabel ? `<text class="bar-val" x="${x + bw / 2}" y="${y - 6}" text-anchor="middle">${esc(vt(r.value))}</text>` : latest ? `<circle cx="${x + bw / 2}" cy="${y - 7}" r="2" fill="var(--chart-2)"/>` : ''}${rows.length <= 8 || i % 2 === 1 || latest ? `<text class="ax" x="${x + bw / 2}" y="${f.t + ih + 17}" text-anchor="middle">${esc(r.label)}</text>` : ''}${tipSvg(x + bw / 2, Math.max(y - 5, f.t + 8), t, 0, f.w)}</g>`;
    })
    .join('');
  return `<figure class="chart" style="margin:0">${o.title === false ? '' : `<figcaption class="chart-title">${esc(title)}</figcaption>`}<svg viewBox="0 0 ${f.w} ${f.h}" role="group" aria-label="${esc(title || 'Chart')}">${grid}${g}</svg>${srTable(title || 'Chart', rows, 'Period', unit, vt)}</figure>`;
}

export function areaChartHtml(
  title: string,
  rows: ChartPoint[],
  unit: string,
  vt: (v: number) => string,
  o: Partial<typeof CH> & { title?: boolean } = {},
): string {
  if (rows.length < 2) {
    rows = rows.length === 1 ? [{ label: 'Prev', value: 0 }, rows[0]] : [
      { label: 'W1', value: 0 },
      { label: 'Now', value: 0 },
    ];
  }
  const f = frame(o);
  const max = niceMaxCore(Math.max(...rows.map((r) => r.value)));
  const iw = f.w - f.l - f.r;
  const ih = f.h - f.t - f.b;
  const st = iw / (rows.length - 1);
  const p = rows.map((r, i) => [f.l + i * st, f.t + ih - (r.value / max) * ih]);
  const line = smoothPath(p, f.t, f.t + ih);
  const area = `${line}L${p[p.length - 1][0].toFixed(1)},${f.t + ih}L${f.l},${f.t + ih}Z`;
  const dots = rows
    .map((r, i) => {
      const [x, y] = p[i];
      const t = `${r.label}: ${vt(r.value)}`;
      const latest = i === rows.length - 1;
      return `<g class="pt" tabindex="0" aria-label="${esc(t)}"><circle class="hit" cx="${x}" cy="${y}" r="11" fill="transparent"/><circle cx="${x}" cy="${y}" r="${latest ? 4.5 : 3}" fill="var(--surface-raised)" stroke="var(--chart)" stroke-width="${latest ? 2.4 : 1.6}"/>${rows.length <= 8 || i % 2 === 1 || latest ? `<text class="ax" x="${x}" y="${f.t + ih + 17}" text-anchor="middle">${esc(r.label)}</text>` : ''}${tipSvg(x, Math.max(y - 7, f.t + 8), t, 0, f.w)}</g>`;
    })
    .join('');
  const uid =
    'af' +
    String(title || 'trend')
      .replace(/\W+/g, '')
      .slice(0, 8) +
    Math.round(rows.length * 7);
  return `<figure class="chart" style="margin:0">${o.title === false ? '' : `<figcaption class="chart-title">${esc(title)}</figcaption>`}<svg viewBox="0 0 ${f.w} ${f.h}" role="group" aria-label="${esc(title || 'Weekly trend')}"><defs><linearGradient id="${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--chart)" stop-opacity=".2"/><stop offset="1" stop-color="var(--chart)" stop-opacity="0"/></linearGradient></defs>${axesSvg(max, unit, f)}<path d="${area}" fill="url(#${uid})"/><path d="${line}" fill="none" stroke="var(--chart)" stroke-width="2" stroke-linecap="round"/>${dots}</svg>${srTable(title || 'Weekly trend', rows, 'Week', unit, vt)}</figure>`;
}

export function miniSparkHtml(rows: ChartPoint[]): string {
  if (rows.length < 2 || !rows.some((r) => r.value)) return '';
  const w = 76;
  const h = 28;
  const max = Math.max(...rows.map((r) => r.value), 1);
  const st = w / (rows.length - 1);
  const p = rows.map((r, i) => [i * st, h - (r.value / max) * (h - 6) - 3]);
  const d = smoothPath(p);
  const last = p[p.length - 1];
  return `<svg class="kpi-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}" fill="none" stroke="var(--lime)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${last[0]}" cy="${last[1]}" r="2" fill="var(--lime)"/></svg>`;
}

export function ratingBarsHtml(dist: Record<number, number>): string {
  const total = Object.values(dist).reduce((a, b) => a + b, 0);
  if (!total) {
    return `<figure class="chart" style="margin:0"><figcaption class="chart-title">Ratings by stars</figcaption><p class="note">No ratings yet. Complete errands to start building your score.</p></figure>`;
  }
  const avg = (
    Object.entries(dist).reduce((a, [s, n]) => a + Number(s) * n, 0) / total
  ).toFixed(1);
  return `<figure class="chart" style="margin:0"><figcaption class="chart-title">Ratings by stars</figcaption>
    <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin-bottom:16px">
      <div><span class="display" style="font-size:calc(38px * var(--ts, 1))">${avg}</span><span class="note" style="margin-left:6px">/ 5</span></div>
      <span class="note" style="font-size:calc(10px * var(--ts, 1))">${total} rating${total === 1 ? '' : 's'}</span>
    </div>
    ${[5, 4, 3, 2, 1]
      .map(
        (s) =>
          `<div class="rating-row"><span class="star-label">${s}${I.star}</span><span class="meter"><span style="width:${((dist[s] || 0) / total) * 100}%"></span></span><span class="rating-count num">${dist[s] || 0}</span></div>`,
      )
      .join('')}</figure>`;
}

/* ===================== ADMIN WORKSPACE CHARTS (workspace-charts.js) ===================== */
const TONES: Record<string, string> = {
  info: 'var(--info)',
  accent: 'var(--chart)',
  ok: 'var(--ok)',
  warn: 'var(--amber)',
  danger: 'var(--danger)',
  muted: 'var(--muted-2)',
  deep: 'var(--chart-2)',
  s1: 'var(--ch-s1)',
  s2: 'var(--ch-s2)',
  s3: 'var(--ch-s3)',
  s4: 'var(--ch-s4)',
  s5: 'var(--ch-s5)',
  neutral: 'var(--ch-neutral)',
};

const pctOf = (value: number, total: number) => (total ? Math.round((value / total) * 100) : 0);
const fmtInt = (v: number) => nf.format(Math.round(Number(v) || 0));

function chHead(title: string, sub: string, total: string): string {
  return `<figcaption class="ch-head"><div><span class="ch-title">${esc(title)}</span>${sub ? `<span class="ch-sub">${esc(sub)}</span>` : ''}</div>${total ? `<span class="ch-total">${esc(total)}</span>` : ''}</figcaption>`;
}

export const Charts = {
  stack({
    title,
    sub = '',
    items = [],
    unit = 'errands',
    formatter = fmtInt,
  }: {
    title: string;
    sub?: string;
    items: Array<{ label: string; value: number; tone?: string }>;
    unit?: string;
    formatter?: (v: number) => string;
  }): string {
    const total = items.reduce((sum, item) => sum + (Number(item.value) || 0), 0);
    const positive = items.filter((item) => Number(item.value) > 0);
    const aria = `${title}: ${items.map((item) => `${item.label} ${formatter(item.value)}`).join(', ')}`;
    return `<figure class="chart-lib">
      ${chHead(title, sub, `${formatter(total)} ${unit}`)}
      ${total
        ? `<div class="ch-stack" role="img" aria-label="${esc(aria)}">${positive
          .map(
            (item) =>
              `<span class="ch-seg" style="flex:${item.value} 1 0%;background:${TONES[item.tone || 'accent'] || TONES.accent}" data-tip="${esc(item.label)}: ${formatter(item.value)} (${pctOf(item.value, total)}%)"></span>`,
          )
          .join('')}</div><ul class="ch-legend">${items
            .map(
              (item) =>
                `<li><i style="background:${TONES[item.tone || 'accent'] || TONES.accent}"></i><span>${esc(item.label)}</span><b>${formatter(item.value)}</b><small>${pctOf(item.value, total)}%</small></li>`,
            )
            .join('')}</ul>${srTable(title, items, 'Status', unit, formatter)}`
        : `<div class="ch-empty">No errands recorded yet.</div>`
      }
    </figure>`;
  },

  rankedBars({
    title,
    sub = '',
    items = [],
    unit = 'errands',
    formatter = fmtInt,
  }: {
    title: string;
    sub?: string;
    items: Array<{ label: string; value: number }>;
    unit?: string;
    formatter?: (v: number) => string;
  }): string {
    const rows = items
      .filter((item) => Number(item.value) > 0)
      .sort((a, b) => Number(b.value) - Number(a.value));
    const total = rows.reduce((sum, item) => sum + Number(item.value), 0);
    const max = Math.max(1, ...rows.map((item) => Number(item.value)));
    const aria = `${title}: ${rows.map((item) => `${item.label} ${formatter(item.value)}`).join(', ')}`;
    return `<figure class="chart-lib">
      ${chHead(title, sub, rows.length ? `${rows.length} ${rows.length === 1 ? 'category' : 'categories'}` : '')}
      ${rows.length
        ? `<div class="ch-rank" role="img" aria-label="${esc(aria)}">${rows
          .map(
            (item) =>
              `<div class="ch-rank-row" data-tip="${esc(item.label)}: ${formatter(item.value)} (${pctOf(item.value, total)}%)"><span class="ch-rank-label">${esc(item.label)}</span><span class="ch-track"><span class="ch-fill" style="width:${(Number(item.value) / max) * 100}%"></span></span><b class="ch-rank-value">${formatter(item.value)}</b><small class="ch-rank-share">${pctOf(item.value, total)}%</small></div>`,
          )
          .join('')}</div>${srTable(title, rows, 'Category', unit, formatter)}`
        : `<div class="ch-empty">No data recorded yet.</div>`
      }
    </figure>`;
  },

  histogram({
    title,
    sub = '',
    items = [],
    average = '',
    total,
    unit = 'ratings',
  }: {
    title: string;
    sub?: string;
    items: Array<{ label: string; value: number }>;
    average?: string;
    total?: number;
    unit?: string;
  }): string {
    const count =
      total == null ? items.reduce((sum, item) => sum + (Number(item.value) || 0), 0) : total;
    const max = Math.max(1, ...items.map((item) => Number(item.value) || 0));
    const aria = `${title}: ${items.map((item) => `${item.label} ${fmtInt(item.value)}`).join(', ')}`;
    return `<figure class="chart-lib">
      ${chHead(title, sub, average ? `${average} / 5` : `${fmtInt(count)} ${unit}`)}
      ${count
        ? `<div class="ch-hist" role="img" aria-label="${esc(aria)}">${items
          .map(
            (item) =>
              `<div class="ch-col"><b>${fmtInt(item.value)}</b><span class="ch-col-track" data-tip="${esc(item.label)}: ${fmtInt(item.value)}"><span style="height:${Math.max(item.value ? 4 : 0, (Number(item.value) / max) * 100)}%"></span></span><span class="ch-col-label">${esc(item.label)}</span></div>`,
          )
          .join('')}</div>${srTable(title, items, 'Rating', unit, fmtInt)}`
        : `<div class="ch-empty">No ratings recorded yet.</div>`
      }
      <div class="ch-meta"><span>${average ? `Average <b>${esc(average)} / 5</b>` : 'No average yet'}</span><span><b>${fmtInt(count)}</b> ${esc(unit)}</span></div>
    </figure>`;
  },

  area({
    title,
    sub = '',
    rows = [],
    unit = 'KES',
    formatter = fmtInt,
  }: {
    title: string;
    sub?: string;
    rows: ChartPoint[];
    unit?: string;
    formatter?: (v: number) => string;
  }): string {
    if (!rows.length) {
      return `<figure class="chart-lib">${chHead(title, sub, '')}<div class="ch-empty">No series recorded yet.</div></figure>`;
    }
    const safeRows = rows.length === 1 ? [{ label: 'Prev', value: 0 }, rows[0]] : rows;
    const W = 700,
      H = 226,
      L = 50,
      R = 14,
      T = 18,
      B = 34;
    const values = safeRows.map((row) => Number(row.value) || 0);
    const max = niceMaxCore(Math.max(...values));
    const iw = W - L - R,
      ih = H - T - B;
    const step = iw / Math.max(1, safeRows.length - 1);
    const points = values.map((value, index) => [L + index * step, T + ih - (value / max) * ih]);
    const line = smoothPath(points, T, T + ih);
    const areaPath = `${line}L${points[points.length - 1][0].toFixed(1)},${T + ih}L${L},${T + ih}Z`;
    const grad = `ch-grad-${String(title || 'area').replace(/\W+/g, '').toLowerCase().slice(0, 12)}-${safeRows.length}`;
    const total = values.reduce((sum, value) => sum + value, 0);
    const average = total / safeRows.length;
    const aria = `${title}: ${safeRows.map((row) => `${row.label} ${formatter(row.value)}`).join(', ')}`;
    const grid = [0, 1, 2, 3]
      .map((i) => {
        const y = T + ih - (ih * i) / 3;
        return `<line class="ch-grid" x1="${L}" x2="${L + iw}" y1="${y}" y2="${y}" vector-effect="non-scaling-stroke"/><text class="ch-axis" x="${L - 8}" y="${y + 3.5}" text-anchor="end">${fmtInt((max * i) / 3)}</text>`;
      })
      .join('');
    const axisUnit = `<text class="ch-axis ch-unit" x="0" y="${Math.max(9, T - 8)}">${esc(unit)}</text>`;
    const avgY = T + ih - (average / max) * ih;
    const averageMark = `<line class="ch-avg" x1="${L}" x2="${L + iw}" y1="${avgY}" y2="${avgY}" vector-effect="non-scaling-stroke"/><text class="ch-avg-label" x="${L + 6}" y="${Math.max(T + 7, avgY - 5)}" text-anchor="start">AVG ${fmtInt(Math.round(average))}</text>`;
    const labels = safeRows
      .map((row, index) => {
        const x = points[index][0];
        if (safeRows.length > 8 && index % 2 === 1 && index !== safeRows.length - 1) return '';
        return `<text class="ch-axis" x="${x}" y="${T + ih + 19}" text-anchor="middle">${esc(row.label)}</text>`;
      })
      .join('');
    const dots = safeRows
      .map((row, index) => {
        const [x, y] = points[index];
        const last = index === safeRows.length - 1;
        return `<g tabindex="0" class="ch-mark" data-tip="${esc(row.label)}: ${esc(formatter(row.value))}"><circle class="ch-hit" cx="${x}" cy="${y}" r="10" fill="transparent"/>${last ? `<circle class="ch-halo" cx="${x}" cy="${y}" r="7"/>` : ''}<circle class="${last ? 'ch-dot ch-dot-last' : 'ch-dot'}" cx="${x}" cy="${y}" r="${last ? 4.5 : 3}"/></g>`;
      })
      .join('');
    const lastPoint = points[points.length - 1];
    const endLabel = formatter(safeRows[safeRows.length - 1].value);
    const pillW = Math.max(36, String(endLabel).length * 5.2 + 14);
    const pillX = Math.min(lastPoint[0] - pillW / 2, W - R - pillW);
    let pillY = lastPoint[1] - 28;
    if (pillY < T + 1) pillY = lastPoint[1] + 10;
    const endPill = `<g class="ch-end" aria-hidden="true"><rect x="${pillX.toFixed(1)}" y="${pillY.toFixed(1)}" width="${pillW.toFixed(1)}" height="18" rx="6"/><text x="${(pillX + pillW / 2).toFixed(1)}" y="${(pillY + 12.5).toFixed(1)}" text-anchor="middle">${esc(endLabel)}</text></g>`;
    return `<figure class="chart-lib">
      ${chHead(title, sub, formatter(total))}
      <div class="ch-plot"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}"><defs><linearGradient id="${grad}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--chart)" stop-opacity=".2"/><stop offset="1" stop-color="var(--chart)" stop-opacity="0"/></linearGradient></defs>${axisUnit}${grid}<path d="${areaPath}" fill="url(#${grad})"/>${averageMark}<path d="${line}" fill="none" stroke="var(--chart)" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke"/>${dots}${endPill}${labels}</svg></div>
      ${srTable(title, safeRows, 'Period', unit, formatter)}
    </figure>`;
  },

  ring({
    title,
    sub = '',
    items = [],
    unit = 'errands',
    formatter = fmtInt,
  }: {
    title: string;
    sub?: string;
    items: Array<{ label: string; value: number; tone?: string }>;
    unit?: string;
    formatter?: (v: number) => string;
  }): string {
    const total = items.reduce((sum, item) => sum + (Number(item.value) || 0), 0);
    const R = 54,
      C = 2 * Math.PI * R,
      cx = 72,
      cy = 72,
      SW = 16;
    let offset = 0;
    const segments = items
      .filter((item) => Number(item.value) > 0)
      .map((item) => {
        const raw = (Number(item.value) / total) * C;
        const len = Math.max(0, raw - 2.5);
        const seg = `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${TONES[item.tone || 'accent'] || TONES.accent}" stroke-width="${SW}" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})" class="ch-ring-seg" data-tip="${esc(item.label)}: ${formatter(item.value)} (${pctOf(item.value, total)}%)"></circle>`;
        offset += raw;
        return seg;
      })
      .join('');
    const aria = `${title}: ${items.map((item) => `${item.label} ${formatter(item.value)}`).join(', ')}`;
    return `<figure class="chart-lib">
      ${chHead(title, sub, `${formatter(total)} ${unit}`)}
      ${total
        ? `<div class="ch-ring-wrap"><div class="ch-ring"><svg viewBox="0 0 144 144" role="img" aria-label="${esc(aria)}"><circle class="ch-ring-track" cx="${cx}" cy="${cy}" r="${R}"/>${segments}</svg><div class="ch-ring-center"><b>${formatter(total)}</b><span>${esc(unit)}</span></div></div><ul class="ch-ring-legend">${items
          .map(
            (item) =>
              `<li><i style="background:${TONES[item.tone || 'accent'] || TONES.accent}"></i><span>${esc(item.label)}</span><b>${formatter(item.value)}</b><small>${pctOf(item.value, total)}%</small></li>`,
          )
          .join('')}</ul></div>${srTable(title, items, 'Status', unit, formatter)}`
        : `<div class="ch-empty">No errands recorded yet.</div>`
      }
    </figure>`;
  },

  lollipop({
    title,
    sub = '',
    items = [],
    unit = 'errands',
    formatter = fmtInt,
  }: {
    title: string;
    sub?: string;
    items: Array<{ label: string; value: number }>;
    unit?: string;
    formatter?: (v: number) => string;
  }): string {
    const rows = items
      .filter((item) => Number(item.value) > 0)
      .sort((a, b) => Number(b.value) - Number(a.value));
    const total = rows.reduce((sum, item) => sum + Number(item.value), 0);
    const max = Math.max(1, ...rows.map((item) => Number(item.value)));
    const aria = `${title}: ${rows.map((item) => `${item.label} ${formatter(item.value)}`).join(', ')}`;
    return `<figure class="chart-lib">
      ${chHead(title, sub, rows.length ? `${rows.length} ${rows.length === 1 ? 'category' : 'categories'}` : '')}
      ${rows.length
        ? `<div class="ch-lolli" role="img" aria-label="${esc(aria)}">${rows
          .map((item) => {
            const width = (Number(item.value) / max) * 100;
            return `<div class="ch-lolli-row" data-tip="${esc(item.label)}: ${formatter(item.value)} (${pctOf(item.value, total)}%)"><span class="ch-rank-label">${esc(item.label)}</span><span class="ch-lolli-track"><span class="ch-lolli-line" style="width:${width}%"></span><span class="ch-lolli-dot" style="left:${width}%"></span></span><b class="ch-rank-value">${formatter(item.value)}</b><small class="ch-rank-share">${pctOf(item.value, total)}%</small></div>`;
          })
          .join('')}</div>${srTable(title, rows, 'Category', unit, formatter)}`
        : `<div class="ch-empty">No data recorded yet.</div>`
      }
    </figure>`;
  },

  ratingRows({
    title,
    sub = '',
    items = [],
    average = '',
    total,
  }: {
    title: string;
    sub?: string;
    items: Array<{ label: string; value: number }>;
    average?: string;
    total?: number;
  }): string {
    const count =
      total == null ? items.reduce((sum, item) => sum + (Number(item.value) || 0), 0) : total;
    const max = Math.max(1, ...items.map((item) => Number(item.value) || 0));
    const aria = `${title}: ${items.map((item) => `${item.label} ${fmtInt(item.value)}`).join(', ')}`;
    return `<figure class="chart-lib">
      ${chHead(title, sub, average ? `${average} / 5` : `${fmtInt(count)} ratings`)}
      ${count
        ? `<div class="ch-ratings" role="img" aria-label="${esc(aria)}">${items
          .map(
            (item) =>
              `<div class="ch-rating-row" data-tip="${esc(item.label)}: ${fmtInt(item.value)} (${pctOf(item.value, count)}%)"><span class="ch-rating-star">${esc(item.label)}</span><span class="ch-rating-track"><span style="width:${(Number(item.value) / max) * 100}%"></span></span><b>${fmtInt(item.value)}</b><small>${pctOf(item.value, count)}%</small></div>`,
          )
          .join('')}</div>${srTable(title, items, 'Rating', 'ratings', fmtInt)}`
        : `<div class="ch-empty">No ratings recorded yet.</div>`
      }
      <div class="ch-meta"><span>${average ? `Average <b>${esc(average)} / 5</b>` : 'No average yet'}</span><span><b>${fmtInt(count)}</b> ratings</span></div>
    </figure>`;
  },

  columns({
    title,
    sub = '',
    rows = [],
    unit = 'KES',
    formatter = fmtInt,
  }: {
    title: string;
    sub?: string;
    rows: ChartPoint[];
    unit?: string;
    formatter?: (v: number) => string;
  }): string {
    if (!rows.length) {
      return `<figure class="chart-lib">${chHead(title, sub, '')}<div class="ch-empty">No series recorded yet.</div></figure>`;
    }
    const W = 700,
      H = 226,
      L = 50,
      R = 16,
      T = 22,
      B = 34;
    const values = rows.map((row) => Number(row.value) || 0);
    const max = niceMaxCore(Math.max(...values));
    const iw = W - L - R,
      ih = H - T - B;
    const band = iw / rows.length,
      barW = Math.min(36, band * 0.56);
    const total = values.reduce((sum, value) => sum + value, 0);
    const average = total / rows.length;
    const avgY = T + ih - (average / max) * ih;
    const aria = `${title}: ${rows.map((row) => `${row.label} ${formatter(row.value)}`).join(', ')}`;
    const grid = [0, 1, 2, 3]
      .map((i) => {
        const y = T + ih - (ih * i) / 3;
        return `<line class="ch-grid" x1="${L}" x2="${L + iw}" y1="${y}" y2="${y}" vector-effect="non-scaling-stroke"/><text class="ch-axis" x="${L - 8}" y="${y + 3.5}" text-anchor="end">${fmtInt((max * i) / 3)}</text>`;
      })
      .join('');
    const bars = rows
      .map((row, index) => {
        const value = Number(row.value) || 0;
        const height = Math.max(2, (value / max) * ih);
        const x = L + band * index + (band - barW) / 2;
        const y = T + ih - height;
        const last = index === rows.length - 1;
        return `<g tabindex="0" class="ch-mark" data-tip="${esc(row.label)}: ${esc(formatter(row.value))}"><rect class="ch-hit" x="${(L + band * index).toFixed(1)}" y="${T}" width="${band.toFixed(1)}" height="${ih}" fill="transparent"/><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${height.toFixed(1)}" rx="4" class="ch-bar${last ? ' ch-bar-last' : ''}"/>${last ? `<text class="ch-bar-val" x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle">${esc(formatter(row.value))}</text>` : ''}</g>`;
      })
      .join('');
    const labels = rows
      .map((row, index) => {
        if (rows.length > 8 && index % 2 === 1 && index !== rows.length - 1) return '';
        const x = L + band * index + band / 2;
        return `<text class="ch-axis" x="${x.toFixed(1)}" y="${T + ih + 19}" text-anchor="middle">${esc(row.label)}</text>`;
      })
      .join('');
    return `<figure class="chart-lib">
      ${chHead(title, sub, formatter(total))}
      <div class="ch-plot"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}"><text class="ch-axis ch-unit" x="0" y="${Math.max(9, T - 8)}">${esc(unit)}</text>${grid}<line class="ch-avg" x1="${L}" x2="${L + iw}" y1="${avgY}" y2="${avgY}" vector-effect="non-scaling-stroke"/><text class="ch-avg-label" x="${L + 6}" y="${Math.max(T + 7, avgY - 5)}" text-anchor="start">AVG ${fmtInt(Math.round(average))}</text>${bars}${labels}</svg></div>
      ${srTable(title, rows, 'Period', unit, formatter)}
    </figure>`;
  },
};

export function useChartTooltip(): void {
  useEffect(() => {
    const tip = document.createElement('div');
    tip.id = 'ch-tip';
    tip.className = 'ch-tip';
    tip.setAttribute('role', 'tooltip');
    tip.hidden = true;
    document.body.appendChild(tip);

    const show = (el: Element, x?: number, y?: number) => {
      tip.textContent = el.getAttribute('data-tip') || '';
      tip.hidden = false;
      if (x == null || y == null) {
        const b = el.getBoundingClientRect();
        x = b.left + b.width / 2;
        y = b.top;
      }
      const r = tip.getBoundingClientRect();
      const left = Math.max(8, Math.min(x - r.width / 2, window.innerWidth - r.width - 8));
      let top = y - r.height - 12;
      if (top < 8) top = y + 16;
      tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    };

    const findTarget = (ev: Event) =>
      ev.target instanceof Element ? ev.target.closest('.chart-lib [data-tip]') : null;

    const onMove = (ev: PointerEvent) => {
      const el = findTarget(ev);
      if (el) show(el, ev.clientX, ev.clientY);
      else tip.hidden = true;
    };
    const onFocusIn = (ev: FocusEvent) => {
      const el = findTarget(ev);
      if (el) show(el);
    };
    const hide = () => {
      tip.hidden = true;
    };

    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', hide);
    window.addEventListener('scroll', hide, { passive: true, capture: true });

    return () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', hide);
      window.removeEventListener('scroll', hide, true);
      tip.remove();
    };
  }, []);
}

export function weekRowsFromValues(values: number[]): ChartPoint[] {
  const monday = getNairobiMondayUtc();
  return values.map((value, i) => {
    const d = new Date(monday.getTime() - (values.length - 1 - i) * 7 * MS_DAY);
    return { label: fmt.dm.format(d), value };
  });
}

/* ===================== TOASTS & DIALOGS ===================== */
export interface ToastItem {
  id: number;
  message: string;
  bad?: boolean;
}

export function useWorkspaceToasts() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const seqRef = useRef(0);

  const toast = useCallback((message: string, bad = false) => {
    const id = ++seqRef.current;
    setToasts((prev) => [...prev, { id, message, bad }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  return { toasts, toast };
}

export const WorkspaceToastRegion: React.FC<{ toasts: ToastItem[] }> = ({ toasts }) => (
  <div className="toasts" id="toasts" role="status" aria-live="polite">
    {toasts.map((t) => (
      <div key={t.id} className={`toast${t.bad ? ' bad' : ''}`}>
        <Icon name={t.bad ? 'alert' : 'check'} />
        <span>{t.message}</span>
      </div>
    ))}
  </div>
);

export interface ConfirmModalState {
  title: string;
  body: string;
  okLabel?: string;
  cancelLabel?: string;
  infoOnly?: boolean;
  danger?: boolean;
  onConfirm?: () => void | Promise<void>;
  /** Runs after the dialog closes via the cancel button (e.g. "Accept anyway"). */
  onCancel?: () => void | Promise<void>;
}

export interface ReasonDialogState {
  kicker?: string;
  title: string;
  body: string;
  reasons: ReadonlyArray<{ id: string; label: string; hint?: string }>;
  okLabel: string;
  /** Show a free-text box; `noteRequired` makes it mandatory (min 10 characters). */
  withNote?: boolean;
  noteRequired?: boolean;
  /** Reason ids that make the note mandatory (e.g. "Something else"). */
  noteRequiredFor?: ReadonlyArray<string>;
  /** Text of the close button (default "Keep it"). */
  cancelLabel?: string;
  notePlaceholder?: string;
  danger?: boolean;
  onSubmit: (reason: string, note: string) => void | Promise<void>;
}

/** Pick-a-reason dialog used for hand-backs (C), late cancels (G) and runner reports (H). */
export const ReasonDialog: React.FC<{ modal: ReasonDialogState | null; onClose: () => void }> = ({
  modal,
  onClose,
}) => {
  const dlgRef = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setReason('');
    setNote('');
    setBusy(false);
    const dlg = dlgRef.current;
    if (!dlg) return;
    if (modal) {
      if (typeof dlg.showModal === 'function') {
        if (!dlg.open) dlg.showModal();
      } else dlg.setAttribute('open', '');
    } else if (typeof dlg.close === 'function' && dlg.open) dlg.close();
    else dlg.removeAttribute('open');
  }, [modal]);

  if (!modal) return null;
  const noteNeeded = Boolean(modal.noteRequired) || Boolean(reason && modal.noteRequiredFor?.includes(reason));
  const noteOk = !noteNeeded || note.trim().length >= 10;
  const ready = Boolean(reason) && noteOk && !busy;

  return (
    <dialog
      ref={dlgRef}
      id="dlg-reason"
      aria-labelledby="dr-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <form
        className="dlg"
        onSubmit={async (ev) => {
          ev.preventDefault();
          if (!ready) return;
          setBusy(true);
          try {
            await modal.onSubmit(reason, note.trim());
            onClose();
          } finally {
            setBusy(false);
          }
        }}
      >
        <span className="kicker">{modal.kicker ?? 'One moment'}</span>
        <h2 id="dr-title">{modal.title}</h2>
        <p>{modal.body}</p>
        <fieldset className="reason-list">
          <legend className="sr-only">Reason</legend>
          {modal.reasons.map((r) => (
            <label key={r.id} className={`reason-opt${reason === r.id ? ' is-on' : ''}`}>
              <input
                type="radio"
                name="reason"
                value={r.id}
                checked={reason === r.id}
                onChange={() => setReason(r.id)}
              />
              <span>
                {r.label}
                {r.hint && <small className="reason-hint">{r.hint}</small>}
              </span>
            </label>
          ))}
        </fieldset>
        {modal.withNote && (
          <div className="field">
            <label htmlFor="dr-note">
              {modal.noteRequired ? 'What happened?' : noteNeeded ? 'Add a note' : 'Add a note (optional)'}
            </label>
            <textarea
              id="dr-note"
              className="input"
              rows={3}
              maxLength={modal.noteRequired ? 500 : 200}
              placeholder={modal.notePlaceholder}
              value={note}
              onChange={(ev) => setNote(ev.target.value)}
            />
          </div>
        )}
        <div className="dlg-actions">
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            {modal.cancelLabel ?? 'Keep it'}
          </button>
          <button
            type="submit"
            className={`btn ${modal.danger === false ? 'btn-primary' : 'btn-danger'}`}
            disabled={!ready}
          >
            {modal.okLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
};

export const WorkspaceConfirmDialog: React.FC<{
  modal: ConfirmModalState | null;
  onClose: () => void;
}> = ({ modal, onClose }) => {
  const dlgRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = dlgRef.current;
    if (!dlg) return;
    if (modal) {
      if (typeof dlg.showModal === 'function') {
        if (!dlg.open) dlg.showModal();
      } else {
        dlg.setAttribute('open', '');
      }
    } else {
      if (typeof dlg.close === 'function' && dlg.open) dlg.close();
      else dlg.removeAttribute('open');
    }
  }, [modal]);

  if (!modal) return null;

  return (
    <dialog
      ref={dlgRef}
      id="dlg-confirm"
      aria-labelledby="dc-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dlg">
        <span className="kicker">One moment</span>
        <h2 id="dc-title">{modal.title}</h2>
        <p id="dc-body">{modal.body}</p>
        <div className="dlg-actions">
          <button
            type="button"
            className="btn btn-quiet"
            onClick={async () => {
              const cb = modal.onCancel;
              onClose();
              if (cb) await cb();
            }}
          >
            {modal.infoOnly ? 'Close' : modal.cancelLabel || 'Keep it'}
          </button>
          {!modal.infoOnly && (
            <button
              type="button"
              className={`btn ${modal.danger === false ? 'btn-primary' : 'btn-danger'}`}
              onClick={async () => {
                const cb = modal.onConfirm;
                onClose();
                if (cb) await cb();
              }}
            >
              {modal.okLabel || 'Confirm'}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
};

/* ===================== THEME PICKER & NOTIFICATIONS DROPDOWNS ===================== */
const WORKSPACE_THEME_GROUPS = THEME_GROUPS;

export const ThemePickerDropdown: React.FC<{
  themeId: WorkspaceThemeId;
  onSelect: (id: WorkspaceThemeId) => void;
}> = React.memo(({ themeId, onSelect }) => {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const current = resolveTheme(themeId);

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      if (
        detailsRef.current?.open &&
        ev.target instanceof Element &&
        !ev.target.closest('#theme-picker')
      ) {
        detailsRef.current.open = false;
        setIsOpen(false);
      }
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && detailsRef.current?.open) {
        detailsRef.current.open = false;
        setIsOpen(false);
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
    <details
      className="theme-picker"
      id="theme-picker"
      ref={detailsRef}
      onToggle={(ev) => setIsOpen(ev.currentTarget.open)}
    >
      <summary
        className="icon-btn theme-trigger"
        id="theme-trigger"
        aria-label={`Choose color theme. Current theme: ${current.name}`}
        title={`Color theme: ${current.name}`}
      >
        <Icon name="palette" />
        <span className="theme-trigger-label">Themes</span>
      </summary>
      {isOpen && (
        <div className="theme-panel" role="region" aria-labelledby="theme-title">
          <h2 id="theme-title">Color themes</h2>
          <p className="note">Active: {current.name}. Each theme is one colour family, with a matching accent.</p>
          {WORKSPACE_THEME_GROUPS.map((sec) => {
            const items = THEMES.filter((t) => t.group === sec.group);
            return (
              <React.Fragment key={sec.group}>
                <div className="theme-group-label">{sec.title}</div>
                <div className="theme-options" role="group" aria-label={sec.ariaLabel}>
                  {items.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="theme-option"
                      data-theme-choice={t.id}
                      aria-pressed={t.id === themeId}
                      onClick={() => onSelect(t.id)}
                    >
                      <span className="theme-swatch" data-sample={t.id} aria-hidden="true">
                        <span className="theme-mini-rail" />
                        <span className="theme-mini-main">
                          <span className="theme-mini-card" />
                        </span>
                      </span>
                      <span className="theme-option-info">
                        <span>
                          <b className="theme-option-name">{t.name}</b>
                          <span className="theme-option-mode">{t.tone}</span>
                        </span>
                        <span className="theme-option-check" aria-hidden="true">
                          <Icon name="check" />
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </React.Fragment>
            );
          })}
        </div>
      )}
    </details>
  );
});

/** Font picker: its own top-bar button, next to Themes. Choice is saved per device. */
export const FontPickerDropdown: React.FC = React.memo(() => {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [fontId, setFontId] = useState<WorkspaceFontId>(readFont);
  const currentFont = FONTS.find((f) => f.id === fontId) || FONTS[0];
  const chooseFont = (id: WorkspaceFontId) => {
    setFontId(id);
    applyFont(id);
    saveFont(id);
  };

  useEffect(() => {
    const close = () => {
      if (detailsRef.current?.open) {
        detailsRef.current.open = false;
        setIsOpen(false);
      }
    };
    const onDocClick = (ev: MouseEvent) => {
      if (ev.target instanceof Element && !ev.target.closest('#font-picker')) close();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') close();
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <details
      className="theme-picker font-picker"
      id="font-picker"
      ref={detailsRef}
      onToggle={(ev) => setIsOpen(ev.currentTarget.open)}
    >
      <summary
        className="icon-btn theme-trigger"
        id="font-trigger"
        aria-label={`Choose font. Current font: ${currentFont.name}`}
        title={`Font: ${currentFont.name}`}
      >
        <Icon name="font" />
        <span className="theme-trigger-label">Fonts</span>
      </summary>
      {isOpen && (
        <div className="theme-panel font-panel" role="region" aria-labelledby="font-title">
          <h2 id="font-title">Fonts</h2>
          <p className="note">Active: {currentFont.name}. Changes the text across the workspace.</p>
          <div className="font-options" role="group" aria-label="Fonts">
            {FONTS.map((f) => (
              <button
                key={f.id}
                type="button"
                className="font-option"
                data-font-choice={f.id}
                aria-pressed={f.id === fontId}
                onClick={() => chooseFont(f.id)}
                style={{ fontFamily: `'${f.family}', ui-sans-serif, system-ui, sans-serif` }}
              >
                <span className="font-option-aa" aria-hidden="true">
                  Aa
                </span>
                <span className="font-option-info">
                  <b>{f.name}</b>
                  <small>{f.note}</small>
                </span>
                <span className="font-option-check" aria-hidden="true">
                  <Icon name="check" />
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </details>
  );
});

/** Text size: makes the words bigger without stretching the layout. Saved per device. */
export const TextSizeDropdown: React.FC = React.memo(() => {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [sizeId, setSizeId] = useState<TextSizeId>(readTextSize);
  const current = TEXT_SIZES.find((t) => t.id === sizeId) || TEXT_SIZES[0];
  const choose = (id: TextSizeId) => {
    setSizeId(id);
    applyTextSize(id);
    saveTextSize(id);
  };

  useEffect(() => {
    const close = () => {
      if (detailsRef.current?.open) {
        detailsRef.current.open = false;
        setIsOpen(false);
      }
    };
    const onDocClick = (ev: MouseEvent) => {
      if (ev.target instanceof Element && !ev.target.closest('#text-size-picker')) close();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') close();
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <details
      className="theme-picker font-picker text-size-picker"
      id="text-size-picker"
      ref={detailsRef}
      onToggle={(ev) => setIsOpen(ev.currentTarget.open)}
    >
      <summary
        className="icon-btn theme-trigger"
        id="text-size-trigger"
        aria-label={`Choose text size. Current size: ${current.name}`}
        title={`Text size: ${current.name}`}
      >
        <Icon name="textSize" />
        <span className="theme-trigger-label">Text size</span>
      </summary>
      {isOpen && (
        <div className="theme-panel font-panel text-size-panel" role="region" aria-labelledby="text-size-title">
          <h2 id="text-size-title">Text size</h2>
          <p className="note">Makes the words bigger. The page layout stays the same.</p>
          <div className="font-options text-size-options" role="group" aria-label="Text size">
            {TEXT_SIZES.map((t) => (
              <button
                key={t.id}
                type="button"
                className="font-option"
                data-text-size-choice={t.id}
                aria-pressed={t.id === sizeId}
                onClick={() => choose(t.id)}
              >
                <span className="font-option-aa" aria-hidden="true" style={{ fontSize: `${Math.round(17 * t.scale)}px` }}>
                  Aa
                </span>
                <span className="font-option-info">
                  <b>{t.name}</b>
                  <small>{t.note}</small>
                </span>
                <span className="font-option-check" aria-hidden="true">
                  <Icon name="check" />
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </details>
  );
});

export interface WorkspaceNoticeItem {
  id: string;
  icon: keyof typeof I;
  title: string;
  detail: string;
  onSelect: () => void;
}

export const NotificationsDropdown: React.FC<{
  items: WorkspaceNoticeItem[];
  serverNotifications?: Notification[];
  onMarkServerRead?: (id: string) => void;
  onSelectServerNotification?: (n: Notification) => void;
}> = ({ items, serverNotifications = [], onMarkServerRead, onSelectServerNotification }) => {
  const detailsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      if (
        detailsRef.current?.open &&
        ev.target instanceof Element &&
        !ev.target.closest('.notifications')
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

  const unreadServer = serverNotifications.filter((n) => !n.readAt);
  const totalCount = items.length + unreadServer.length;

  return (
    <details className="notifications" id="notifications" ref={detailsRef}>
      <summary
        className="icon-btn"
        aria-label={`Notifications${totalCount ? `, ${totalCount} active` : ''}`}
        title="Notifications"
      >
        <Icon name="bell" />
        {totalCount > 0 && (
          <span className="notify-count" id="notify-count" aria-hidden="true">
            {totalCount}
          </span>
        )}
      </summary>
      <div className="notifications-panel">
        <h2>Notifications</h2>
        {totalCount === 0 ? (
          <p className="note">No active reminders.</p>
        ) : (
          <ul className="notice-items" id="notice-items">
            {items.map((item) => (
              <li key={item.id}>
                <a
                  href="#notify"
                  onClick={(e) => {
                    e.preventDefault();
                    if (detailsRef.current) detailsRef.current.open = false;
                    item.onSelect();
                  }}
                >
                  <Icon name={item.icon} />
                  <span>
                    <strong>{item.title}</strong>
                    <small>{item.detail}</small>
                  </span>
                </a>
              </li>
            ))}
            {unreadServer.slice(0, 5).map((n) => (
              <li key={n.id}>
                <a
                  href="#server-notify"
                  onClick={(e) => {
                    e.preventDefault();
                    if (detailsRef.current) detailsRef.current.open = false;
                    onMarkServerRead?.(n.id);
                    onSelectServerNotification?.(n);
                  }}
                >
                  <Icon name="info" />
                  <span>
                    <strong>{NOTIFICATION_TITLES[n.kind] ?? n.kind.replace(/_/g, ' ')}</strong>
                    <small>{n.message}</small>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
        <p className="note">Live workspace alerts &amp; reminders.</p>
      </div>
    </details>
  );
};

/* ===================== SHARED SUPPORT HUB & THREAD DESK ===================== */
export const SUPPORT_STATUS_META: Record<
  SupportTicketStatus,
  [string, keyof typeof I, string]
> = {
  open: ['c-warn', 'clock', 'Open'],
  in_progress: ['c-info', 'pulse', 'In review'],
  resolved: ['c-ok', 'check', 'Resolved'],
};

export const SUPPORT_CATEGORIES: Array<{
  value: SupportTicketCategory;
  label: string;
  hint: string;
}> = [
  {
    value: 'errand_issue',
    label: 'Errand or handover issue',
    hint: 'Late arrival, missing items, client no-show, or disputed drop-off.',
  },
  {
    value: 'payment_commission',
    label: 'Payments, M-Pesa or commission',
    hint: 'Fee questions, STK Push failures, M-Pesa receipts, or commission ledger balance.',
  },
  {
    value: 'verification_account',
    label: 'Verification & account',
    hint: 'ID review status, Express 30-min eligibility, profile details, or account holds.',
  },
  {
    value: 'safety_conduct',
    label: 'Safety & conduct',
    hint: 'Unsafe behaviour, policy concerns, or urgent personal safety issues.',
  },
  {
    value: 'technical_other',
    label: 'App issue or general question',
    hint: 'Bug reports, notification issues, or anything else for County Operations.',
  },
];

export const SUPPORT_CATEGORY_LABEL: Record<SupportTicketCategory, string> = {
  errand_issue: 'Errand or handover issue',
  payment_commission: 'Payments & commission',
  verification_account: 'Verification & account',
  safety_conduct: 'Safety & conduct',
  technical_other: 'App & general',
};

/** Short labels for the category pills in the Report-an-issue form. */
export const SUPPORT_CATEGORY_SHORT: Record<SupportTicketCategory, string> = {
  errand_issue: 'Errand issue',
  payment_commission: 'Payments',
  verification_account: 'Verification',
  safety_conduct: 'Safety',
  technical_other: 'App / other',
};

const supportDayFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
});

const PICKER_STATUS: Record<string, [string, string]> = {
  pending: ['c-info', 'Waiting for reply'],
  accepted: ['c-ok', 'Accepted'],
  in_progress: ['c-ok', 'In progress'],
  completed: ['c-warn', 'Handed over'],
  confirmed: ['c-ok', 'Confirmed'],
  cancelled: ['c-muted', 'Cancelled'],
  rejected: ['c-muted', 'Declined'],
  expired: ['c-muted', 'Expired'],
};
const PICKER_ACTIVE = ['pending', 'accepted', 'in_progress', 'completed'];

interface ErrandPickerProps {
  role: 'customer' | 'provider';
  errands: Errand[];
  value: string;
  onChange: (id: string) => void;
}

/**
 * Searchable "Related errand" picker for the support form. Shows active errands and the last
 * 30 days by default, everything else through search, with the other party and date on each row.
 */
export const ErrandPicker: React.FC<ErrandPickerProps> = ({ role, errands, value, onChange }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = 'sup-errand-list';

  const other = (e: Errand) =>
    (role === 'provider' ? e.customer?.name : e.provider?.name) ||
    (role === 'provider' ? 'Customer' : 'Provider');
  const when = (e: Errand) => supportDayFmt.format(new Date(e.completedAt || e.createdAt));
  const isActive = (e: Errand) => PICKER_ACTIVE.includes(e.status);

  const sorted = errands
    .slice()
    .sort((a, b) => Date.parse(b.completedAt || b.createdAt) - Date.parse(a.completedAt || a.createdAt));
  const cutoff = Date.now() - 30 * MS_DAY;
  const q = query.trim().toLowerCase();

  let groups: Array<{ title: string; rows: Errand[] }>;
  let olderCount = 0;
  if (q) {
    const hits = sorted
      .filter((e) =>
        [other(e), e.serviceType, e.area, e.description, String(e.serviceFee), when(e)]
          .join(' ')
          .toLowerCase()
          .includes(q),
      )
      .slice(0, 30);
    groups = [{ title: hits.length ? 'Matching errands' : '', rows: hits }];
  } else {
    const act = sorted.filter(isActive);
    const recentAll = sorted.filter((e) => !isActive(e) && Date.parse(e.completedAt || e.createdAt) >= cutoff);
    const recent = recentAll.slice(0, 8);
    olderCount = sorted.length - act.length - recent.length;
    groups = [
      { title: 'Active now', rows: act },
      { title: 'Last 30 days', rows: recent },
    ].filter((g) => g.rows.length);
  }
  const flat = groups.flatMap((g) => g.rows);
  const selected = errands.find((e) => e.id === value) || null;

  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
    setQuery('');
  };
  const openPicker = () => {
    setOpen(true);
    setActive(0);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const Row: React.FC<{ e: Errand }> = ({ e }) => {
    const st = PICKER_STATUS[e.status] || ['c-muted', e.status];
    return (
      <>
        <span className="ep-main">
          <b>
            {e.serviceType} · {e.area}
          </b>
          <small>
            {other(e)} · {when(e)}
          </small>
        </span>
        <span className={`chip ${st[0]}`}>{st[1]}</span>
        <span className="ep-fee num">{fmt.kes(e.serviceFee)}</span>
      </>
    );
  };

  return (
    <div className="ep" role="group" aria-labelledby="sup-errand-label" data-value={value}>
      {!open && selected && (
        <div className="ep-selected">
          <Row e={selected} />
          <span className="ep-sel-actions">
            <button type="button" className="ep-link" onClick={openPicker}>
              Change
            </button>
            <button
              type="button"
              className="ep-x"
              aria-label="Remove linked errand"
              onClick={() => onChange('')}
            >
              <Icon name="x" />
            </button>
          </span>
        </div>
      )}

      {!open && !selected && (
        <button type="button" className="ep-empty" onClick={openPicker}>
          <Icon name="plus" />
          <span>
            <b>Link an errand</b>
            <small>Helps the team find it faster. Leave empty for a general issue.</small>
          </span>
        </button>
      )}

      {open && (
        <div className="ep-panel">
          <div className="ep-search">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              ref={inputRef}
              type="search"
              className="input"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={flat[active] ? `ep-opt-${flat[active].id}` : undefined}
              aria-label="Search your errands"
              placeholder={role === 'provider' ? 'Search customer, area, service…' : 'Search provider, area, service…'}
              value={query}
              onChange={(ev) => {
                setQuery(ev.target.value);
                setActive(0);
              }}
              onKeyDown={(ev) => {
                if (ev.key === 'ArrowDown') {
                  ev.preventDefault();
                  setActive((i) => Math.min(flat.length - 1, i + 1));
                } else if (ev.key === 'ArrowUp') {
                  ev.preventDefault();
                  setActive((i) => Math.max(0, i - 1));
                } else if (ev.key === 'Enter') {
                  ev.preventDefault();
                  if (flat[active]) pick(flat[active].id);
                } else if (ev.key === 'Escape') {
                  ev.preventDefault();
                  setOpen(false);
                  setQuery('');
                }
              }}
            />
            <button
              type="button"
              className="ep-link"
              onClick={() => {
                setOpen(false);
                setQuery('');
              }}
            >
              Cancel
            </button>
          </div>
          <ul className="ep-list" id={listId} role="listbox" aria-label="Your errands">
            {groups.map((g) => (
              <React.Fragment key={g.title || 'hits'}>
                {g.title && (
                  <li className="ep-group" role="presentation">
                    {g.title}
                  </li>
                )}
                {g.rows.map((e) => {
                  const idx = flat.indexOf(e);
                  return (
                    <li
                      key={e.id}
                      id={`ep-opt-${e.id}`}
                      role="option"
                      aria-selected={e.id === value}
                      className={`ep-opt${idx === active ? ' is-active' : ''}`}
                      onMouseEnter={() => setActive(idx)}
                      onMouseDown={(ev) => ev.preventDefault()}
                      onClick={() => pick(e.id)}
                    >
                      <Row e={e} />
                    </li>
                  );
                })}
              </React.Fragment>
            ))}
            {flat.length === 0 && (
              <li className="ep-none" role="presentation">
                {q ? 'No errands match your search.' : 'You have no errands yet.'}
              </li>
            )}
          </ul>
          <div className="ep-foot">
            {!q && olderCount > 0 ? (
              <span>
                {olderCount} older errand{olderCount === 1 ? '' : 's'}: type to search
              </span>
            ) : (
              <span>↑ ↓ to move · Enter to pick</span>
            )}
            {value && (
              <button type="button" className="ep-link" onClick={() => pick('')}>
                No linked errand
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export interface WorkspaceSupportDeskProps {
  role: 'customer' | 'provider';
  tickets: SupportTicket[];
  reports?: Report[];
  errands: Errand[];
  selectedTicketId?: string;
  prefillErrandId?: string;
  /** Scroll to the incident reports (opened from a "Report decided" bell notice). */
  focusReports?: boolean;
  onNavigate: (path: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (message: string, bad?: boolean) => void;
}

/**
 * Shared Support & Issue Reporting workspace for Customers and Providers.
 * Renders either the Support Hub (new ticket composer, ticket history, and optional
 * the incident reports this person filed) or an interactive two-way ticket thread.
 */
export const WorkspaceSupportDesk: React.FC<WorkspaceSupportDeskProps> = ({
  role,
  tickets,
  reports = [],
  errands,
  selectedTicketId = '',
  prefillErrandId = '',
  focusReports = false,
  onNavigate,
  onRefresh,
  onToast,
}) => {
  const basePath = role === 'provider' ? '/provider/support' : '/support';

  const [category, setCategory] = useState<SupportTicketCategory>(() =>
    prefillErrandId ? 'errand_issue' : role === 'provider' ? 'payment_commission' : 'errand_issue',
  );
  const [errandId, setErrandId] = useState<string>(prefillErrandId || '');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | SupportTicketStatus>('all');
  const [ticketQuery, setTicketQuery] = useState('');
  const [ticketsShown, setTicketsShown] = useState(6);

  const [loadedTicket, setLoadedTicket] = useState<SupportTicket | null>(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);
  const [replyBusy, setReplyBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);

  const subjectInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!prefillErrandId) return;
    setCategory('errand_issue');
    setErrandId(prefillErrandId);
    setTimeout(() => subjectInputRef.current?.focus(), 0);
  }, [prefillErrandId]);

  useEffect(() => {
    if (!selectedTicketId) {
      setLoadedTicket(null);
      setReplyBody('');
      setReplyError(null);
      return;
    }
    let cancelled = false;
    setThreadLoading(true);
    mockApi
      .getSupportTicket(selectedTicketId)
      .then((res) => {
        if (!cancelled) setLoadedTicket(res);
      })
      .catch(() => {
        if (!cancelled) setLoadedTicket(null);
      })
      .finally(() => {
        if (!cancelled) setThreadLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedTicketId]);


  if (selectedTicketId) {
    const fallbackTicket = tickets.find((t) => t.id === selectedTicketId) || null;
    const ticket =
      loadedTicket && loadedTicket.id === selectedTicketId ? loadedTicket : fallbackTicket;

    if (threadLoading && !ticket) {
      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Support ticket</div>
              <h1 className="page-title" id="page-h" tabIndex={-1}>
                Loading ticket
              </h1>
            </div>
            <button type="button" className="btn" onClick={() => onNavigate(basePath)}>
              Back to support
            </button>
          </div>
          <div className="card">
            <div className="skel h1" />
            <div className="skel line" style={{ marginTop: 12 }} />
          </div>
        </>
      );
    }

    if (!ticket) {
      return (
        <div className="page-head">
          <div>
            <div className="eyebrow">Support</div>
            <h1 className="page-title" id="page-h" tabIndex={-1}>
              Ticket not found
            </h1>
            <p className="masthead-sub">
              This support thread could not be found or you do not have access to it.
            </p>
          </div>
          <button type="button" className="btn" onClick={() => onNavigate(basePath)}>
            Back to support
          </button>
        </div>
      );
    }

    const stRow = SUPPORT_STATUS_META[ticket.status] || ['c-muted', 'info', ticket.status];
    const messages = ticket.messages || [];

    const handleSendReply = async (ev: React.FormEvent) => {
      ev.preventDefault();
      const trimmed = replyBody.trim();
      if (!trimmed) {
        setReplyError('Write a message before sending.');
        return;
      }
      setReplyBusy(true);
      setReplyError(null);
      try {
        const updated = await mockApi.replySupportTicket(ticket.id, trimmed);
        setLoadedTicket(updated);
        setReplyBody('');
        onToast('Reply sent to operations desk');
        await onRefresh();
      } catch (err) {
        setReplyError((err as AppError)?.message || 'Could not send reply.');
      } finally {
        setReplyBusy(false);
      }
    };

    const handleToggleStatus = async (nextStatus: SupportTicketStatus) => {
      setStatusBusy(true);
      try {
        const updated = await mockApi.updateSupportTicketStatus(ticket.id, nextStatus);
        setLoadedTicket(updated);
        onToast(nextStatus === 'resolved' ? 'Ticket marked resolved' : 'Ticket reopened');
        await onRefresh();
      } catch (err) {
        onToast((err as AppError)?.message || 'Could not update ticket status.', true);
      } finally {
        setStatusBusy(false);
      }
    };

    return (
      <>
        <div className="page-head">
          <div>
            <div className="eyebrow">
              Support ticket · {ticket.id.slice(0, 8).toUpperCase()}
            </div>
            <h1 className="page-title" id="page-h" tabIndex={-1}>
              {ticket.subject}
            </h1>
            <p className="masthead-sub">
              {SUPPORT_CATEGORY_LABEL[ticket.category]} · Opened {fmt.when(ticket.createdAt)}
            </p>
          </div>
          <button type="button" className="btn" onClick={() => onNavigate(basePath)}>
            Back to support
          </button>
        </div>

        <div className="split">
          <div className="stack">
            <section className="card" aria-labelledby="h-ticket-summary">
              <div className="card-head">
                <div>
                  <h2 id="h-ticket-summary">Reported details</h2>
                  <p className="sub">
                    Last updated {timeAgo(ticket.lastMessageAt || ticket.updatedAt)}
                  </p>
                </div>
                <span className={`chip ${stRow[0]}`}>
                  <Icon name={stRow[1]} />
                  {stRow[2]}
                </span>
              </div>

              <div className="support-note" style={{ marginTop: 0 }}>
                <b>Original report:</b> {ticket.description}
              </div>

              <div className="detail-actions">
                {ticket.status !== 'resolved' ? (
                  <button
                    type="button"
                    className="btn"
                    disabled={statusBusy}
                    aria-busy={statusBusy || undefined}
                    onClick={() => handleToggleStatus('resolved')}
                  >
                    <Icon name="check" />
                    Mark resolved
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn"
                    disabled={statusBusy}
                    aria-busy={statusBusy || undefined}
                    onClick={() => handleToggleStatus('open')}
                  >
                    Reopen ticket
                  </button>
                )}
                {ticket.errandId && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => onNavigate(`/errands/${ticket.errandId}`)}
                  >
                    View linked errand <Icon name="arrow" />
                  </button>
                )}
              </div>
            </section>

            <section className="card" aria-labelledby="h-ticket-thread">
              <div className="card-head">
                <div>
                  <h2 id="h-ticket-thread">Conversation with Nyeri Operations</h2>
                  <p className="sub">
                    {messages.length} {messages.length === 1 ? 'message' : 'messages'}
                  </p>
                </div>
              </div>

              {messages.length > 0 ? (
                <ul className="chat-messages">
                  {messages.map((m) => {
                    const isMine = m.senderRole === role;
                    return (
                      <li
                        key={m.id}
                        className={`chat-message${isMine ? ' outgoing' : ''}`}
                      >
                        <div className="chat-message-meta">
                          <b>
                            {m.senderRole === 'admin'
                              ? 'Nyeri Operations'
                              : isMine
                                ? 'You'
                                : m.senderName}
                          </b>
                          <time dateTime={m.createdAt}>{fmt.when(m.createdAt)}</time>
                        </div>
                        <div className="chat-bubble">{m.message}</div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="note">
                  No follow-up messages yet. Our operations desk will reply here shortly.
                </p>
              )}

              <div className="divider" />

              <form onSubmit={handleSendReply}>
                <div className="field">
                  <label htmlFor="ticket-reply-input">Add a follow-up message</label>
                  <textarea
                    id="ticket-reply-input"
                    className="input"
                    rows={3}
                    maxLength={2000}
                    placeholder="Share M-Pesa codes, updates, or answer admin questions…"
                    value={replyBody}
                    onChange={(ev) => {
                      setReplyBody(ev.target.value);
                      if (replyError) setReplyError(null);
                    }}
                    required
                  />
                </div>
                {replyError && (
                  <p className="err-global" role="alert">
                    {replyError}
                  </p>
                )}
                <div className="detail-actions">
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={replyBusy || !replyBody.trim()}
                    aria-busy={replyBusy || undefined}
                  >
                    Send reply <Icon name="arrow" />
                  </button>
                </div>
              </form>
            </section>
          </div>

          <aside className="col">
            <div className="info-card">
              <h3>
                <Icon name="clock" />
                Operations review
              </h3>
              <p>
                {ticket.status === 'resolved'
                  ? 'This ticket is marked resolved. Send a follow-up or reopen if the issue returns.'
                  : 'Admin operations receive your ticket immediately and reply right inside this thread.'}
              </p>
            </div>
            {ticket.errand && (
              <div className="card">
                <div className="card-head">
                  <div>
                    <h2>Linked errand</h2>
                    <p className="sub">
                      {ticket.errand.serviceType} · {ticket.errand.area}
                    </p>
                  </div>
                </div>
                <p className="note">
                  Status: <b>{ticket.errand.status.replace('_', ' ')}</b>
                </p>
                <div className="detail-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onNavigate(`/errands/${ticket.errandId}`)}
                  >
                    Open errand brief
                  </button>
                </div>
              </div>
            )}
          </aside>
        </div>
      </>
    );
  }

  const openCount = tickets.filter((t) => t.status === 'open').length;
  const reviewCount = tickets.filter((t) => t.status === 'in_progress').length;
  const resolvedCount = tickets.filter((t) => t.status === 'resolved').length;
  const q = ticketQuery.trim().toLowerCase();
  const visibleTickets = tickets
    .filter((t) => (statusFilter === 'all' ? true : t.status === statusFilter))
    .filter(
      (t) =>
        !q ||
        [t.subject, t.id, SUPPORT_CATEGORY_LABEL[t.category], t.errand?.serviceType, t.errand?.area]
          .join(' ')
          .toLowerCase()
          .includes(q),
    )
    .slice()
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const shownTickets = visibleTickets.slice(0, ticketsShown);

  const selectedCatMeta = SUPPORT_CATEGORIES.find((c) => c.value === category);

  const handleSubmitTicket = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const cleanSubj = subject.trim();
    const cleanDesc = description.trim();
    if (cleanSubj.length < 3) {
      setSubmitError('Please enter a short subject (at least 3 characters).');
      return;
    }
    if (cleanDesc.length < 10) {
      setSubmitError('Please describe the issue in at least 10 characters.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const created = await mockApi.createSupportTicket({
        category,
        subject: cleanSubj,
        description: cleanDesc,
        errandId: errandId || null,
      });
      setSubject('');
      setDescription('');
      setErrandId('');
      setLoadedTicket(created);
      onToast('Issue submitted to Nyeri Operations');
      await onRefresh();
      onNavigate(`${basePath}/${created.id}`);
    } catch (err) {
      setSubmitError((err as AppError)?.message || 'Could not submit support ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const stats: Array<{
    label: string;
    value: number;
    note: string;
    icon: keyof typeof I;
    tone: string;
  }> = [
    { label: 'Open tickets', value: openCount, note: 'awaiting pickup', icon: 'support', tone: 'warn' },
    { label: 'In review', value: reviewCount, note: 'with admin desk', icon: 'pulse', tone: 'info' },
    { label: 'Resolved', value: resolvedCount, note: 'closed', icon: 'check', tone: 'ok' },
    {
      label: 'Incident reports',
      value: reports.length,
      note: `${reports.filter((r) => r.status === 'open').length} waiting for a decision`,
      icon: 'alert',
      tone: 'muted',
    },
  ];

  const focusComposer = () => {
    document.getElementById('support-compose')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => subjectInputRef.current?.focus({ preventScroll: true }), 250);
  };

  return (
    <div className="sd-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">
            {role === 'provider' ? 'Provider help desk' : 'Customer concierge'}
          </div>
          <h1 className="page-title" id="page-h" tabIndex={-1}>
            Support &amp; issue reporting
          </h1>
          <p className="masthead-sub">
            {role === 'provider'
              ? 'Report errand disputes, M-Pesa commission settlement issues, verification queries or client no-shows directly to Admin Operations.'
              : 'Submit an errand complaint, payment question or account request to Nyeri County Operations and follow live replies here.'}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={focusComposer}>
          <Icon name="plus" />
          Report an issue
        </button>
      </div>

      <section className="card sd-stats" role="group" aria-label="Your support summary">
        {stats.map((st) => (
          <div key={st.label} className="sd-stat">
            <span className={`sd-stat-icon t-${st.tone}`} aria-hidden="true">
              <Icon name={st.icon} />
            </span>
            <div className="sd-stat-copy">
              <span className="sd-stat-label">{st.label}</span>
              <span className="sd-stat-value">
                <b>
                  <CountUp text={String(st.value)} />
                </b>
                <small>{st.note}</small>
              </span>
            </div>
          </div>
        ))}
      </section>

      <div className="sd-grid">
        <div className="sd-main">
          <section className="card sd-tickets" aria-labelledby="h-sup-tickets">
            <div className="sd-tickets-head">
              <h2 id="h-sup-tickets">Your support tickets</h2>
              <label className="sd-search">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <span className="sr-only">Search tickets</span>
                <input
                  type="search"
                  className="input"
                  placeholder="Search tickets"
                  value={ticketQuery}
                  onChange={(ev) => {
                    setTicketQuery(ev.target.value);
                    setTicketsShown(6);
                  }}
                />
              </label>
            </div>

            <div className="seg sd-seg" role="group" aria-label="Filter support tickets by status">
              {(
                [
                  ['all', 'All', tickets.length],
                  ['open', 'Open', openCount],
                  ['in_progress', 'In review', reviewCount],
                  ['resolved', 'Resolved', resolvedCount],
                ] as const
              ).map(([val, label, n]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={statusFilter === val}
                  onClick={() => {
                    setStatusFilter(val);
                    setTicketsShown(6);
                  }}
                >
                  {label}
                  <span className="seg-count">{n}</span>
                </button>
              ))}
            </div>

            {shownTickets.length > 0 ? (
              <ul className="sd-list">
                {shownTickets.map((t) => {
                  const stRow = SUPPORT_STATUS_META[t.status] || ['c-muted', 'info', t.status];
                  return (
                    <li key={t.id}>
                      <button
                        type="button"
                        className="sd-row"
                        onClick={() => onNavigate(`${basePath}/${t.id}`)}
                      >
                        <span className="sd-row-copy">
                          <strong>{t.subject}</strong>
                          <small>
                            #{t.id.slice(0, 8).toUpperCase()} · {SUPPORT_CATEGORY_SHORT[t.category]} ·{' '}
                            {t.errand ? `${t.errand.serviceType}, ${t.errand.area}` : 'General'}
                          </small>
                        </span>
                        <span className="sd-row-status">
                          <span className={`chip ${stRow[0]}`}>
                            <Icon name={stRow[1]} />
                            {stRow[2]}
                          </span>
                        </span>
                        <span className="sd-row-date">
                          {supportDayFmt.format(new Date(t.lastMessageAt || t.updatedAt))}
                        </span>
                        <span
                          className={`sd-row-msgs${t.messageCount ? '' : ' none'}`}
                          aria-label={`${t.messageCount} ${t.messageCount === 1 ? 'message' : 'messages'}`}
                        >
                          <Icon name="chat" />
                          {t.messageCount}
                        </span>
                        <span className="sd-row-chev" aria-hidden="true">
                          <Icon name="chevron" />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="sd-empty">
                <span className="sd-stat-icon t-muted" aria-hidden="true">
                  <Icon name="support" />
                </span>
                <div>
                  <strong>{tickets.length ? 'No tickets match' : 'No support tickets yet'}</strong>
                  <p>
                    {tickets.length
                      ? 'Try another search or status.'
                      : 'Use Report an issue whenever you need help with an errand, payment or account check.'}
                  </p>
                </div>
              </div>
            )}

            {visibleTickets.length > 0 && (
              <div className="sd-foot">
                <span>
                  Showing {shownTickets.length} of {visibleTickets.length}{' '}
                  {visibleTickets.length === 1 ? 'ticket' : 'tickets'}
                </span>
                {visibleTickets.length > ticketsShown && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setTicketsShown((n) => n + 6)}
                  >
                    Show more
                  </button>
                )}
              </div>
            )}
          </section>

          <IncidentReportsPanel role={role} reports={reports} onNavigate={onNavigate} focus={focusReports} />
        </div>

        <section className="card sd-compose" id="support-compose" aria-labelledby="h-sup-compose">
          <h2 id="h-sup-compose">Report an issue</h2>
          <p className="sd-sub">Goes directly to the County Ops team.</p>

          <form onSubmit={handleSubmitTicket} className="sd-form">
            <div className="field">
              <label htmlFor="sup-cat">Category</label>
              <div className="select-wrap sd-select">
                <select
                  id="sup-cat"
                  className="input"
                  value={category}
                  onChange={(ev) => setCategory(ev.target.value as SupportTicketCategory)}
                >
                  {SUPPORT_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <Icon name="chevron" />
              </div>
              {selectedCatMeta && <span className="note">{selectedCatMeta.hint}</span>}
            </div>

            <div className="field">
              <span className="sd-label" id="sup-errand-label">
                Related errand <span className="sd-opt">· optional</span>
              </span>
              <ErrandPicker role={role} errands={errands} value={errandId} onChange={setErrandId} />
            </div>

            <div className="field">
              <label htmlFor="sup-subject">Subject</label>
              <input
                ref={subjectInputRef}
                id="sup-subject"
                type="text"
                className="input"
                minLength={3}
                maxLength={160}
                placeholder={
                  role === 'provider'
                    ? 'e.g. M-Pesa receipt missing'
                    : 'e.g. Runner delayed at pickup'
                }
                value={subject}
                onChange={(ev) => {
                  setSubject(ev.target.value);
                  if (submitError) setSubmitError(null);
                }}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="sup-desc">Describe what happened</label>
              <textarea
                id="sup-desc"
                className="input"
                rows={5}
                minLength={10}
                maxLength={2000}
                placeholder="Include dates, M-Pesa codes, locations, or what help you need…"
                value={description}
                onChange={(ev) => {
                  setDescription(ev.target.value);
                  if (submitError) setSubmitError(null);
                }}
                aria-describedby="sup-desc-count"
                required
              />
              <span className="sd-count" id="sup-desc-count">
                {description.length} / 2000 · minimum 10 characters
              </span>
            </div>

            {submitError && (
              <p className="err-global" role="alert">
                {submitError}
              </p>
            )}

            <button
              type="submit"
              className="btn btn-primary sd-submit"
              disabled={submitting}
              aria-busy={submitting || undefined}
            >
              Submit to support <Icon name="arrow" />
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};

/* ===================== SHARED PROFILE PHOTO & MOBILE DRAWER HELPERS ===================== */

/** Reads an image File into a data URL fallback when canvas/decode is unavailable. */
function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.readAsDataURL(file);
  });
}

/** Crops an uploaded image file to a centered square JPEG data URL for avatars. */
export async function cropProfilePhotoToDataUrl(file: File): Promise<string> {
  if (typeof URL.createObjectURL !== 'function') {
    return readFileAsDataUrl(file);
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    if (typeof img.decode !== 'function') {
      return await readFileAsDataUrl(file);
    }
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = PROFILE_PHOTO_EDGE;
    canvas.height = PROFILE_PHOTO_EDGE;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx || !side) {
      return await readFileAsDataUrl(file);
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(
      img,
      (img.naturalWidth - side) / 2,
      (img.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch {
    return readFileAsDataUrl(file);
  } finally {
    if (typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  }
}

/** Renders a user's avatar image when present, falling back to monogram initials on error. */
export const AvatarContent: React.FC<{ name: string; avatarUrl?: string | null }> = ({
  name,
  avatarUrl,
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (avatarUrl && failedSrc !== avatarUrl) {
    return (
      <img
        className="profile-avatar-img"
        src={avatarUrl}
        alt=""
        onError={() => setFailedSrc(avatarUrl)}
      />
    );
  }
  return <>{initials(name)}</>;
};

/** Manages slide-in mobile navigation drawer state, Escape closing, and route transitions. */
export function useMobileDrawer(routeKey: string) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const toggleDrawer = useCallback(() => setDrawerOpen((prev) => !prev), []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [routeKey]);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  return { drawerOpen, setDrawerOpen, closeDrawer, toggleDrawer };
}

export interface ProfilePhotoEditorProps {
  name: string;
  avatarUrl?: string | null;
  hint: string;
  status?: { text: string; err?: boolean };
  inputId?: string;
  avatarId?: string;
  busy?: boolean;
  onSelectFile: (file: File) => void | Promise<void>;
  onRemove?: () => void | Promise<void>;
}

/** Shared avatar photo uploader & preview editor reused by Providers and Customers. */
export const ProfilePhotoEditor: React.FC<ProfilePhotoEditorProps> = ({
  name,
  avatarUrl,
  hint,
  status,
  inputId = 'profile-photo-file',
  avatarId = 'profile-photo-avatar',
  busy = false,
  onSelectFile,
  onRemove,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="photo-editor">
      <div className="avatar" id={avatarId} aria-hidden="true">
        <AvatarContent name={name} avatarUrl={avatarUrl} />
      </div>
      <div className="photo-editor-copy">
        <input
          ref={fileInputRef}
          id={inputId}
          type="file"
          accept={PROFILE_PHOTO_TYPES.join(',')}
          hidden
          onChange={async (ev) => {
            const file = ev.target.files?.[0];
            ev.target.value = '';
            if (file) await onSelectFile(file);
          }}
        />
        <div className="photo-editor-actions">
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            aria-busy={busy || undefined}
            onClick={() => fileInputRef.current?.click()}
          >
            {avatarUrl ? 'Change photo' : 'Upload photo'}
          </button>
          {avatarUrl && onRemove && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => onRemove()}
            >
              Remove photo
            </button>
          )}
        </div>
        <p className="photo-editor-hint">{hint}</p>
        {status?.text && (
          <p
            className="photo-editor-status"
            data-error={status.err ? 'true' : 'false'}
            role="status"
          >
            {status.text}
          </p>
        )}
      </div>
    </div>
  );
};
