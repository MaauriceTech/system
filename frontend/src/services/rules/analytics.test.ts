import { afterEach, describe, expect, it } from 'vitest';
import * as analytics from './analytics';
import { mockApi } from '../mockApi';
import { useAppStore } from '../../store';
import {
  createTestCommissionPayment,
  createTestErrand,
  createTestProfile,
  createTestRating,
  createTestSession,
  createTestUser,
} from '../../test/factories';

describe('Dashboard analytics rules', () => {
  const weeks = ['2026-11-02', '2026-11-09', '2026-11-16'];

  it('groups Nairobi weeks starting Monday 00:00 EAT', () => {
    expect(analytics.nairobiMonday(new Date('2026-11-15T20:59:00.000Z'))).toBe('2026-11-09'); // Sun 23:59 EAT
    expect(analytics.nairobiMonday(new Date('2026-11-15T21:00:00.000Z'))).toBe('2026-11-16'); // Mon 00:00 EAT
    expect(analytics.lastNWeekStarts(new Date('2026-11-18T09:00:00.000Z'), 3)).toEqual(weeks);
    expect(analytics.weekLabel('2026-11-16')).toBe('16 Nov');
  });

  it('collapses statuses into open / done / closed outcome groups', () => {
    expect(
      ['pending', 'accepted', 'in_progress', 'completed'].map((s) =>
        analytics.statusGroup(s as never),
      ),
    ).toEqual(['open', 'open', 'open', 'open']);
    expect(analytics.statusGroup('confirmed')).toBe('done');
    expect(analytics.statusGroup('rejected')).toBe('closed');
    expect(analytics.statusGroup('cancelled')).toBe('closed');
  });

  it('builds zero-filled breakdowns by status, service type and area', () => {
    const errands = [
      createTestErrand({
        id: 'e1',
        status: 'confirmed',
        serviceType: 'Shopping',
        area: 'Karatina',
      }),
      createTestErrand({ id: 'e2', status: 'pending', serviceType: 'Shopping', area: 'Karatina' }),
      createTestErrand({ id: 'e3', status: 'cancelled', serviceType: 'Delivery', area: 'Othaya' }),
    ];
    const byStatus = analytics.countByStatus(errands);
    expect(byStatus).toHaveLength(7);
    expect(byStatus.find((s) => s.status === 'confirmed')?.count).toBe(1);

    const byService = analytics.errandsByService(errands);
    expect(byService).toHaveLength(4);
    expect(byService[0]).toEqual({
      serviceType: 'Shopping',
      count: 2,
      open: 1,
      done: 1,
      closed: 0,
    });
    expect(byService.find((s) => s.serviceType === 'Queueing')).toEqual({
      serviceType: 'Queueing',
      count: 0,
      open: 0,
      done: 0,
      closed: 0,
    });

    const byArea = analytics.errandsByArea(errands);
    expect(byArea).toHaveLength(6);
    expect(byArea.find((a) => a.area === 'Othaya')).toEqual({
      area: 'Othaya',
      count: 1,
      open: 0,
      done: 0,
      closed: 1,
    });
  });

  it('computes weekly volume, rating averages, commission accrued vs settled, and earnings', () => {
    const volume = analytics.weeklyVolume(weeks, [
      createTestErrand({ id: 'a', status: 'confirmed', createdAt: '2026-11-10T08:00:00.000Z' }),
      createTestErrand({ id: 'b', status: 'rejected', createdAt: '2026-11-10T09:00:00.000Z' }),
      createTestErrand({ id: 'c', status: 'pending', createdAt: '2026-10-01T09:00:00.000Z' }), // outside
    ]);
    expect(volume.map((v) => v.count)).toEqual([0, 2, 0]);
    expect(volume[1]).toMatchObject({ weekLabel: '9 Nov', done: 1, closed: 1, open: 0 });

    const ratings = analytics.weeklyRatings(weeks, [
      createTestRating({ score: 5, createdAt: '2026-11-17T08:00:00.000Z' }),
      createTestRating({ score: 4, createdAt: '2026-11-17T09:00:00.000Z' }),
    ]);
    expect(ratings.map((r) => r.average)).toEqual([null, null, 4.5]);

    const commission = analytics.weeklyCommission(weeks, {
      confirmedErrands: [
        createTestErrand({
          serviceFee: 350,
          commissionAmount: null,
          completedAt: '2026-11-03T08:00:00.000Z',
        }),
      ],
      payments: [
        createTestCommissionPayment({
          amount: 150,
          status: 'success',
          completedAt: '2026-11-17T08:00:00.000Z',
        }),
        createTestCommissionPayment({
          amount: 999,
          status: 'failed',
          completedAt: '2026-11-17T08:00:00.000Z',
        }),
      ],
    });
    expect(commission.map((c) => [c.amount, c.settled])).toEqual([
      [35, 0],
      [0, 0],
      [0, 150],
    ]);

    const earnings = analytics.weeklyEarnings(weeks, [
      createTestErrand({
        serviceFee: 225,
        commissionAmount: 23,
        completedAt: '2026-11-10T08:00:00.000Z',
      }),
    ]);
    expect(earnings[1]).toMatchObject({ gross: 225, commission: 23, net: 202 });
  });

  it('ranks providers, averages a distribution and measures week-over-week change', () => {
    const ranked = analytics.rankProviders([
      { userId: 'a', name: 'Amina', rating: 4.2, ratingCount: 3 },
      { userId: 'b', name: 'Brian', rating: 4.8, ratingCount: 2 },
      { userId: 'c', name: 'Cate', rating: 4.8, ratingCount: 9 },
      { userId: 'd', name: 'Dan', rating: 0, ratingCount: 0 },
    ]);
    expect(ranked.map((r) => r.userId)).toEqual(['c', 'b', 'a']);

    expect(
      analytics.averageFromDistribution([
        { score: 5, count: 3 },
        { score: 4, count: 1 },
      ]),
    ).toBe(4.8);
    expect(analytics.averageFromDistribution([])).toBeNull();

    expect(analytics.weekOverWeek([2, 4])).toBe(100);
    expect(analytics.weekOverWeek([4, 3])).toBe(-25);
    expect(analytics.weekOverWeek([0, 3])).toBeNull();
    expect(analytics.weekOverWeek([3])).toBeNull();
  });

  it('rolling 7-day change ignores the half-finished calendar week', () => {
    const now = new Date('2026-12-02T09:00:00.000Z'); // Wednesday, nothing yet this calendar week
    const pair = analytics.rolling7(now, [
      { at: '2026-11-30T07:00:00.000Z', value: 3 }, // 2 days ago -> current
      { at: '2026-11-24T07:00:00.000Z', value: 2 }, // 8 days ago -> previous
      { at: '2026-11-20T07:00:00.000Z', value: 2 }, // 12 days ago -> previous
      { at: '2026-11-10T07:00:00.000Z', value: 9 }, // too old
      { at: undefined, value: 5 },
    ]);
    expect(pair).toEqual({ current: 3, previous: 4 });
    expect(analytics.rollingChange(pair)).toBe(-25);
    expect(analytics.rollingChange({ current: 6, previous: 3 })).toBe(100);
    expect(analytics.rollingChange({ current: 2, previous: 0 })).toBeNull();
    expect(analytics.rollingChange(undefined)).toBeNull();
  });
});

describe('In-browser stats API mirrors the backend dashboard payload', () => {
  afterEach(() => useAppStore.getState().clearState());

  it('returns admin breakdowns, provider ratings and weekly trends for the requested window', async () => {
    const provider = createTestUser({ id: 'prov_an_1', role: 'provider', name: 'Wanjiru Maina' });
    const now = new Date().toISOString();
    useAppStore.getState().updateState(() => ({
      users: [provider],
      profiles: [
        createTestProfile({ userId: provider.id, rating: 4.6, ratingCount: 5, completedCount: 7 }),
      ],
      errands: [
        createTestErrand({
          id: 'x1',
          providerId: provider.id,
          status: 'confirmed',
          area: 'Ruringu',
          serviceFee: 400,
          commissionAmount: 40,
          completedAt: now,
          createdAt: now,
        }),
        createTestErrand({
          id: 'x2',
          providerId: provider.id,
          status: 'pending',
          area: 'Ruringu',
          createdAt: now,
        }),
      ],
      ratings: [createTestRating({ providerId: provider.id, score: 5, createdAt: now })],
      transactions: [],
      commissionPayments: [],
    }));

    const stats = await mockApi.getAdminStats({ weeks: 12 });
    expect(stats.range?.weeks).toBe(12);
    expect(stats.weeklyErrands).toHaveLength(12);
    expect(stats.weeklyCommission).toHaveLength(12);
    expect(stats.weeklyErrands?.at(-1)).toMatchObject({ count: 2, done: 1, open: 1 });
    expect(stats.weeklyCommission.at(-1)?.amount).toBe(40);
    expect(stats.errandsByArea.find((a) => a.area === 'Ruringu')).toMatchObject({
      count: 2,
      done: 1,
      open: 1,
    });
    expect(stats.providerRatings).toEqual([
      expect.objectContaining({
        userId: provider.id,
        name: 'Wanjiru Maina',
        rating: 4.6,
        ratingCount: 5,
      }),
    ]);
    expect(stats.providerRatingDistribution.find((d) => d.score === 5)?.count).toBe(1);
  });

  it('returns provider-scoped breakdowns and trends', async () => {
    const session = createTestSession({ id: 'prov_an_2', role: 'provider' });
    const now = new Date().toISOString();
    useAppStore.getState().updateState(() => ({
      currentSession: session,
      errands: [
        createTestErrand({
          id: 'y1',
          providerId: 'prov_an_2',
          status: 'confirmed',
          area: 'Kamakwa',
          serviceFee: 300,
          commissionAmount: 30,
          completedAt: now,
          createdAt: now,
        }),
        createTestErrand({
          id: 'y2',
          providerId: 'someone_else',
          status: 'confirmed',
          area: 'Kamakwa',
          createdAt: now,
        }),
      ],
      commissionPayments: [
        createTestCommissionPayment({
          providerId: 'prov_an_2',
          amount: 30,
          status: 'success',
          completedAt: now,
        }),
      ],
      transactions: [],
      ratings: [],
    }));

    const stats = await mockApi.getProviderStats({ weeks: 4 });
    expect(stats.range?.weeks).toBe(4);
    expect(stats.errandsByStatus?.find((s) => s.status === 'confirmed')?.count).toBe(1);
    expect(stats.errandsByArea?.find((a) => a.area === 'Kamakwa')?.count).toBe(1);
    expect(stats.weeklyEarningsBreakdown?.at(-1)).toMatchObject({
      gross: 300,
      commission: 30,
      net: 270,
    });
    expect(stats.weeklyCommission?.at(-1)).toMatchObject({ amount: 30, settled: 30 });
  });
});
