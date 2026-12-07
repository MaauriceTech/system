import { ProviderEarningsOverviewChart } from './DashboardCharts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AdminAnalyticsDashboard } from './AdminAnalyticsDashboard';
import { ProviderAnalyticsDashboard } from './ProviderAnalyticsDashboard';
import { mockApi } from '../../services/mockApi';
import type { AdminStats, ProviderStats } from '../../types';

const weeks = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    weekStart: `2026-11-${String(2 + i * 7).padStart(2, '0')}`,
    weekLabel: `W${i + 1}`,
  }));

function adminFixture(n = 3): AdminStats {
  return {
    // Arrows use the rolling last 7 days vs the 7 before, not the calendar weeks below.
    rolling7: { errands: { current: 3, previous: 4 }, commission: { current: 40, previous: 20 } },
    totalErrands: 10,
    totalProviders: 3,
    totalCustomers: 6,
    commissionCollected: 150,
    commissionOwed: 88,
    errandsByStatus: [
      { status: 'pending', count: 2 },
      { status: 'accepted', count: 1 },
      { status: 'in_progress', count: 0 },
      { status: 'completed', count: 1 },
      { status: 'confirmed', count: 5 },
      { status: 'rejected', count: 0 },
      { status: 'cancelled', count: 1 },
    ],
    errandsByService: [
      { serviceType: 'Shopping', count: 6, open: 2, done: 3, closed: 1 },
      { serviceType: 'Delivery', count: 4, open: 2, done: 2, closed: 0 },
      {
        serviceType: 'Document collection',
        count: 0,
        open: 0,
        done: 0,
        closed: 0,
      },
      { serviceType: 'Queueing', count: 0, open: 0, done: 0, closed: 0 },
    ],
    errandsByArea: [
      { area: 'Nyeri CBD', count: 7, open: 3, done: 4, closed: 0 },
      { area: 'Karatina', count: 3, open: 1, done: 1, closed: 1 },
    ],
    providerRatingDistribution: [
      { score: 1, count: 0 },
      { score: 2, count: 0 },
      { score: 3, count: 1 },
      { score: 4, count: 1 },
      { score: 5, count: 2 },
    ],
    providerRatings: [
      {
        userId: 'p2',
        name: 'Kevin Githinji',
        rating: 3.9,
        ratingCount: 1,
        serviceType: 'Delivery',
        area: 'Karatina',
      },
      {
        userId: 'p1',
        name: 'Faith Wambui',
        rating: 4.7,
        ratingCount: 3,
        serviceType: 'Shopping',
        area: 'Nyeri CBD',
      },
    ],
    weeklyCommission: weeks(n).map((w, i) => ({
      ...w,
      amount: [10, 20, 40][i % 3]!,
      settled: i === n - 1 ? 150 : 0,
    })),
    weeklyErrands: weeks(n).map((w, i) => ({
      ...w,
      count: i + 1,
      open: i,
      done: 1,
      closed: 0,
    })),
    weeklyRatings: weeks(n).map((w, i) => ({
      ...w,
      average: i ? 4.5 : null,
      count: i ? 2 : 0,
    })),
    range: { weeks: n, from: '2026-11-02', to: '2026-11-16' },
  };
}

function providerFixture(): ProviderStats {
  return {
    rating: 4.5,
    ratingCount: 2,
    completedCount: 2,
    commissionOwed: 88,
    commissionBlocked: false,
    isAvailable: true,
    expressEligible: false,
    acceptsExpress: false,
    adminVerified: false,
    verificationRequested: false,
    weeklyErrands: weeks(3).map((w, i) => ({ ...w, count: [0, 2, 3][i]! })),
    ratingDistribution: [
      { score: 1, count: 0 },
      { score: 2, count: 0 },
      { score: 3, count: 0 },
      { score: 4, count: 1 },
      { score: 5, count: 1 },
    ],
    weeklyEarnings: weeks(3).map((w, i) => ({
      ...w,
      earnings: [0, 315, 202][i]!,
    })),
    weeklyEarningsBreakdown: weeks(3).map((w, i) => ({
      ...w,
      gross: [0, 350, 225][i]!,
      commission: [0, 35, 23][i]!,
      net: [0, 315, 202][i]!,
    })),
    weeklyCommission: weeks(3).map((w, i) => ({
      ...w,
      amount: [0, 35, 23][i]!,
      settled: i === 2 ? 50 : 0,
    })),
    weeklyRatings: weeks(3).map((w, i) => ({
      ...w,
      average: i === 1 ? 5 : i === 2 ? 4 : null,
      count: i ? 1 : 0,
    })),
    errandsByStatus: [
      { status: 'pending', count: 1 },
      { status: 'accepted', count: 3 },
      { status: 'in_progress', count: 0 },
      { status: 'completed', count: 0 },
      { status: 'confirmed', count: 2 },
      { status: 'rejected', count: 1 },
      { status: 'cancelled', count: 0 },
    ],
    errandsByArea: [
      { area: 'Nyeri CBD', count: 5, open: 2, done: 2, closed: 1 },
      { area: 'Othaya', count: 1, open: 1, done: 0, closed: 0 },
    ],
    range: { weeks: 3, from: '2026-11-02', to: '2026-11-16' },
  };
}

/** The accessible data table that sits behind a chart card, located via the card heading. */
function tableFor(title: string): HTMLTableElement {
  const heading = screen.getByRole('heading', { name: title });
  const card = heading.closest('section')!;
  return within(card).getByRole('table', { hidden: true }) as HTMLTableElement;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AdminAnalyticsDashboard', () => {
  it('presents errand volume by status, service type and area, provider ratings, and commission revenue', async () => {
    vi.spyOn(mockApi, 'getAdminStats').mockResolvedValue(adminFixture());
    render(<AdminAnalyticsDashboard />);

    expect(await screen.findByRole('heading', { name: 'Errands by status' })).toBeInTheDocument();

    // KPI tiles
    const kpis = screen.getByRole('group', { name: 'Marketplace figures' });
    expect(within(kpis).getByText('Total errands')).toBeInTheDocument();
    expect(within(kpis).getByText('4.3 / 5')).toBeInTheDocument(); // (3+4+5+5)/4 = 4.25 -> 4.3
    expect(kpis).toHaveTextContent('KES70'); // 10 + 20 + 40 accrued (small KES prefix + value)
    expect(within(kpis).getByText('▲ 100%')).toBeInTheDocument(); // commission 20 -> 40 (rolling 7 days)
    expect(within(kpis).getByText('▼ 25%')).toBeInTheDocument(); // errands 4 -> 3 (rolling 7 days)

    // Status: every lifecycle status with its share
    const status = tableFor('Errands by status');
    expect(
      within(status).getByRole('rowheader', { name: 'Confirmed' }).closest('tr'),
    ).toHaveTextContent('Confirmed550%');

    // Service type and area split into outcome groups
    const service = tableFor('Errands by service type');
    expect(
      within(service).getByRole('rowheader', { name: 'Shopping' }).closest('tr'),
    ).toHaveTextContent('Shopping6321'); // total, confirmed, open, declined;
    const area = tableFor('Errands by area');
    expect(
      within(area).getByRole('rowheader', { name: 'Karatina' }).closest('tr'),
    ).toHaveTextContent('Karatina3111');

    // Provider ratings ranked best first
    const providers = within(tableFor('Ratings by provider'))
      .getAllByRole('rowheader')
      .map((c) => c.textContent);
    expect(providers).toEqual(['Faith Wambui', 'Kevin Githinji']);

    // Commission over time: accrued vs settled per week
    const commission = tableFor('Commission revenue over time');
    expect(
      within(commission).getByRole('rowheader', { name: 'W3' }).closest('tr'),
    ).toHaveTextContent('W3KES 40KES 150');
    expect(screen.getByText(/Outstanding now/)).toHaveTextContent('Outstanding now KES 88');
  });

  it('reloads with the chosen trend window and remembers it', async () => {
    const spy = vi
      .spyOn(mockApi, 'getAdminStats')
      .mockImplementation(async (q) => adminFixture(q?.weeks ?? 8));
    render(<AdminAnalyticsDashboard />);
    await screen.findByRole('heading', { name: 'Errands by status' });
    expect(spy).toHaveBeenLastCalledWith({ weeks: 8 });

    fireEvent.click(screen.getByRole('button', { name: '26w' }));
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith({ weeks: 26 }));
    expect(screen.getByRole('button', { name: '26w' })).toHaveAttribute('aria-pressed', 'true');
    expect(localStorage.getItem('nyeri-analytics-weeks-admin')).toBe('26');
    await waitFor(() =>
      expect(within(tableFor('Errand volume per week')).getAllByRole('rowheader')).toHaveLength(26),
    );
  });

  it('switches a card between chart and a visible data table', async () => {
    vi.spyOn(mockApi, 'getAdminStats').mockResolvedValue(adminFixture());
    render(<AdminAnalyticsDashboard />);
    const heading = await screen.findByRole('heading', {
      name: 'Errands by area',
    });
    const card = heading.closest('section')!;
    const toggle = within(card).getByRole('group', {
      name: 'Errands by area view',
    });

    fireEvent.click(within(toggle).getByRole('button', { name: 'Table' }));
    expect(within(toggle).getByRole('button', { name: 'Table' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(card.querySelector('.an-table-wrap table')).toBeTruthy();
    expect(card.querySelector('.an-chart')).toBeNull();
  });

  it('shows clear empty states when the marketplace has no activity', async () => {
    const empty = adminFixture();
    empty.errandsByStatus = empty.errandsByStatus.map((s) => ({
      ...s,
      count: 0,
    }));
    empty.errandsByService = empty.errandsByService.map((s) => ({
      ...s,
      count: 0,
      open: 0,
      done: 0,
      closed: 0,
    }));
    empty.errandsByArea = [];
    empty.providerRatings = [];
    empty.providerRatingDistribution = empty.providerRatingDistribution.map((d) => ({
      ...d,
      count: 0,
    }));
    empty.weeklyCommission = empty.weeklyCommission.map((w) => ({
      ...w,
      amount: 0,
      settled: 0,
    }));
    empty.weeklyErrands = empty.weeklyErrands!.map((w) => ({
      ...w,
      count: 0,
      open: 0,
      done: 0,
      closed: 0,
    }));
    vi.spyOn(mockApi, 'getAdminStats').mockResolvedValue(empty);
    render(<AdminAnalyticsDashboard />);

    expect(await screen.findByText(/No errands yet\. Status counts appear/)).toBeInTheDocument();
    expect(screen.getByText('No provider has been rated yet.')).toBeInTheDocument();
    expect(screen.getByText('No commission has accrued in this window yet.')).toBeInTheDocument();
  });

  it('reports a load failure and retries', async () => {
    const spy = vi
      .spyOn(mockApi, 'getAdminStats')
      .mockRejectedValueOnce({
        code: 'NETWORK',
        message: 'Network unavailable.',
      })
      .mockResolvedValue(adminFixture());
    render(<AdminAnalyticsDashboard />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Network unavailable.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Errands by status' })).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });
});

describe('ProviderAnalyticsDashboard', () => {
  it('presents the provider’s earnings vs commission, errand volume by status and area, and ratings', async () => {
    vi.spyOn(mockApi, 'getProviderStats').mockResolvedValue(providerFixture());
    render(<ProviderAnalyticsDashboard rating={4.5} ratingCount={2} commissionOwed={88} />);

    expect(
      await screen.findByRole('heading', {
        name: 'Earnings and commission per week',
      }),
    ).toBeInTheDocument();

    const kpis = screen.getByRole('group', { name: 'Your figures' });
    expect(within(kpis).getByText('4.5 / 5')).toBeInTheDocument();
    expect(kpis).toHaveTextContent('KES517'); // kept
    expect(kpis).toHaveTextContent('KES58'); // commission accrued
    expect(within(kpis).getByText(/KES 50 paid · KES 88 due now/)).toBeInTheDocument();

    const earnings = tableFor('Earnings and commission per week');
    expect(within(earnings).getByRole('rowheader', { name: 'W2' }).closest('tr')).toHaveTextContent(
      'W2KES 350KES 35KES 315',
    );

    const commission = tableFor('Commission over time');
    expect(
      within(commission).getByRole('columnheader', { name: 'Paid (M-Pesa)' }),
    ).toBeInTheDocument();

    const status = tableFor('Your errands by status');
    expect(
      within(status).getByRole('rowheader', { name: 'Accepted' }).closest('tr'),
    ).toHaveTextContent('Accepted3');

    const area = tableFor('Where your errands come from');
    expect(
      within(area).getByRole('rowheader', { name: 'Nyeri CBD' }).closest('tr'),
    ).toHaveTextContent('Nyeri CBD5221');

    expect(screen.getByRole('heading', { name: 'Your rating distribution' })).toBeInTheDocument();
    expect(
      within(tableFor('Your rating trend')).getByRole('rowheader', { name: 'W2' }).closest('tr'),
    ).toHaveTextContent('W25.01');
  });

  it('still renders from an older stats payload without the extended series', async () => {
    const legacy = providerFixture();
    delete legacy.weeklyEarningsBreakdown;
    delete legacy.weeklyCommission;
    delete legacy.weeklyRatings;
    delete legacy.errandsByStatus;
    delete legacy.errandsByArea;
    vi.spyOn(mockApi, 'getProviderStats').mockResolvedValue(legacy);
    render(<ProviderAnalyticsDashboard />);

    const earnings = await screen.findByRole('heading', {
      name: 'Earnings and commission per week',
    });
    expect(earnings).toBeInTheDocument();
    // net 315 -> gross 350, commission 35 reconstructed from the 10% rate
    expect(
      within(tableFor('Earnings and commission per week'))
        .getByRole('rowheader', { name: 'W2' })
        .closest('tr'),
    ).toHaveTextContent('W2KES 350KES 35KES 315');
    expect(screen.queryByRole('heading', { name: 'Your errands by status' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Errands accepted per week' })).toBeInTheDocument();
  });

  it('requests the selected trend window', async () => {
    const spy = vi.spyOn(mockApi, 'getProviderStats').mockResolvedValue(providerFixture());
    render(<ProviderAnalyticsDashboard />);
    await screen.findByRole('heading', {
      name: 'Earnings and commission per week',
    });
    fireEvent.click(screen.getByRole('button', { name: '12m' }));
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith({ weeks: 52 }));
    expect(localStorage.getItem('nyeri-analytics-weeks-provider')).toBe('52');
  });
});

describe('Recharts rendering with real layout', () => {
  it('draws SVG charts for both dashboards without runtime errors', async () => {
    // jsdom has no layout; give every element a real size so Recharts draws its SVG.
    const original = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'getBoundingClientRect',
    );
    Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        width: 760,
        height: 260,
        top: 0,
        left: 0,
        right: 760,
        bottom: 260,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });
    const errors = vi.spyOn(console, 'error');
    try {
      vi.spyOn(mockApi, 'getAdminStats').mockResolvedValue(adminFixture(8));
      vi.spyOn(mockApi, 'getProviderStats').mockResolvedValue(providerFixture());

      const admin = render(<AdminAnalyticsDashboard />);
      await screen.findByRole('heading', { name: 'Errands by status' });
      await waitFor(() =>
        expect(
          document.querySelectorAll('.an-chart svg.recharts-surface').length,
        ).toBeGreaterThanOrEqual(7),
      );
      expect(document.querySelectorAll('.recharts-pie-sector').length).toBe(5); // non-zero statuses only
      expect(document.querySelector('.an-donut-total')?.textContent).toBe('10');
      expect(document.querySelectorAll('.recharts-area-area').length).toBe(1); // commission accrued
      expect(document.querySelectorAll('.recharts-bar-rectangle').length).toBeGreaterThan(10);
      admin.unmount();

      render(<ProviderAnalyticsDashboard />);
      await screen.findByRole('heading', {
        name: 'Earnings and commission per week',
      });
      await waitFor(() =>
        expect(
          document.querySelectorAll('.an-chart svg.recharts-surface').length,
        ).toBeGreaterThanOrEqual(6),
      );
      expect(errors).not.toHaveBeenCalled();
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', original);
      else
        delete (HTMLElement.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect;
    }
  });
});

describe('ProviderEarningsOverviewChart (provider home page)', () => {
  const weeks = [
    { weekLabel: '2 Nov', weekStart: '2026-11-02', net: 900, errands: 3 },
    { weekLabel: '9 Nov', weekStart: '2026-11-09', net: 1350, errands: 4 },
    { weekLabel: '16 Nov', weekStart: '2026-11-16', net: 600, errands: 2 },
    { weekLabel: '30 Nov', weekStart: '2026-11-30', net: 270, errands: 1 },
  ];

  it('summarises kept earnings, marks the running week and draws one bar per week', () => {
    const original = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'getBoundingClientRect',
    );
    Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        width: 700,
        height: 230,
        top: 0,
        left: 0,
        right: 700,
        bottom: 230,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });
    try {
      render(
        <ProviderEarningsOverviewChart
          data={weeks}
          actions={<button type="button">View performance</button>}
        />,
      );
      expect(screen.getByRole('heading', { level: 2, name: 'Your earnings' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'View performance' })).toBeInTheDocument();
      const stats = document.querySelector('.trend-stats')!;
      expect(stats).toHaveTextContent('Total keptKES 3,12010 errands');
      expect(stats).toHaveTextContent('This week so farKES 2701 errandBest week');
      expect(stats).toHaveTextContent('Best weekKES 1,350Week of 9 Nov'); // running week excluded
      expect(stats).toHaveTextContent('Per errandKES 312');
      const table = tableFor('Your earnings');
      expect(within(table).getByRole('rowheader', { name: '30 Nov (so far)' })).toBeInTheDocument();
      expect(
        document.querySelectorAll('.an-earnings-overview .recharts-bar-rectangle').length,
      ).toBe(4);
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', original);
    }
  });

  it('shows a friendly empty state with no confirmed errands', () => {
    render(
      <ProviderEarningsOverviewChart data={weeks.map((w) => ({ ...w, net: 0, errands: 0 }))} />,
    );
    expect(screen.getByText(/Earnings appear here once customers confirm/)).toBeInTheDocument();
  });
});
