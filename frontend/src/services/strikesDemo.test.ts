import { beforeEach, describe, expect, it } from 'vitest';
import { api } from './api';
import { useAppStore } from '../store';
import type { AppError } from '../types';
import {
  createTestErrand,
  createTestProfile,
  createTestReport,
  createTestUser,
} from '../test/factories';

/** In-browser (demo/test) mode must follow the same strike ladder as the server. */
describe('demo mode strike ladder', () => {
  const admin = createTestUser({ id: 'u_adm', role: 'admin', name: 'Grace Admin' });
  const runner = createTestUser({ id: 'u_run', role: 'provider', name: 'Faith Runner' });
  const cust = createTestUser({ id: 'u_cus', role: 'customer', name: 'Wanjiru' });
  let n = 0;

  const seed = () => {
    useAppStore.getState().updateState(() => ({
      users: [{ ...admin }, { ...runner }, { ...cust }],
      profiles: [
        createTestProfile({ userId: runner.id, rating: 4.8, ratingCount: 12, expressEligible: true, acceptsExpress: true, isAvailable: true }),
      ],
      errands: [],
      reports: [],
      notifications: [],
      supportTickets: [],
      strikes: [],
      strikeReview: {},
    }));
    useAppStore.getState().setSession({ user: admin, token: 'tok_admin' });
  };

  /** Files a report about the runner and upholds it with the given severity. */
  const uphold = async (severity?: 'minor' | 'standard' | 'severe') => {
    n += 1;
    const e = createTestErrand({ id: `e${n}`, customerId: cust.id, providerId: runner.id, status: 'confirmed' as never, description: `Errand ${n}` });
    const r = createTestReport({ id: `r${n}`, errandId: e.id, reporterId: cust.id, reason: `Reason number ${n}` });
    useAppStore.getState().updateState((s) => ({ errands: [...s.errands, e], reports: [...s.reports, r] }));
    await api.reviewReport(r.id, 'uphold', severity);
  };

  const profile = () => useAppStore.getState().profiles[0]!;
  const notes = (userId: string) => useAppStore.getState().notifications.filter((x) => x.userId === userId);

  beforeEach(seed);

  it('tells the person who filed the outcome, never the penalty', async () => {
    await uphold('severe');
    const told = notes(cust.id).find((x) => x.kind === 'report_decided');
    expect(told?.message).toBe('Your report about Faith was reviewed and the team took action. Thank you for telling us.');
    expect(useAppStore.getState().reports[0]!.severity).toBe('severe');

    useAppStore.getState().setSession({ user: cust, token: 'tok_cus' });
    const mine = await api.listMyReports();
    expect(mine[0]!.status).toBe('upheld');
    expect(mine[0]).not.toHaveProperty('severity');
    expect(mine[0]!.customer?.name).toBe('Wanjiru');
  });

  it('a dismissed report says so plainly', async () => {
    const e = createTestErrand({ id: 'e_dis', customerId: cust.id, providerId: runner.id, status: 'confirmed' as never, description: 'Errand dis' });
    const r = createTestReport({ id: 'r_dis', errandId: e.id, reporterId: cust.id, reason: 'Late by a lot today' });
    useAppStore.getState().updateState((s) => ({ errands: [...s.errands, e], reports: [...s.reports, r] }));
    await api.reviewReport(r.id, 'dismiss');
    expect(notes(cust.id).find((x) => x.kind === 'report_decided')?.message).toBe(
      "Your report about Faith was reviewed. The team didn't find enough to act on this time.",
    );
  });

  it('minor sends a warning only, with no strike', async () => {
    await uphold('minor');
    expect((await api.getProviderStrikes(runner.id)).activeCount).toBe(0);
    expect(notes(runner.id)[0]).toMatchObject({ kind: 'conduct_warning' });
    expect(profile().expressEligible).toBe(true);
  });

  it('1 = warning, 2 = Express off (and back after removal), 3 = hidden and accept blocked', async () => {
    await uphold();
    expect(profile().expressEligible).toBe(true);
    expect(notes(runner.id)[0]!.message).toMatch(/warning only/);

    await uphold('standard');
    expect(profile().expressEligible).toBe(false);
    expect(profile().acceptsExpress).toBe(false);
    expect(notes(runner.id)[0]!.message).toMatch(/Strike 2 of 3: Express is off/);

    await uphold('standard');
    const sum = await api.getProviderStrikes(runner.id);
    expect(sum.level).toBe(3);
    expect(sum.pausedUntil).not.toBeNull();
    expect(notes(admin.id).some((x) => x.kind === 'conduct_review')).toBe(true);
    expect((await api.listProviders()).some((p) => p.userId === runner.id)).toBe(false);

    const pending = createTestErrand({ id: 'p1', customerId: cust.id, providerId: runner.id, status: 'pending', description: 'New one' });
    useAppStore.getState().updateState((s) => ({ errands: [...s.errands, pending] }));
    await expect(api.updateErrandStatus('p1', 'accept')).rejects.toMatchObject({ code: 'LISTING_PAUSED' } as Partial<AppError>);

    // Admin removes two strikes given by mistake: the pause lifts, then Express returns.
    let after = await api.removeStrike(sum.strikes[0]!.id);
    expect(after.pausedUntil).toBeNull();
    expect((await api.listProviders()).some((p) => p.userId === runner.id)).toBe(true);
    after = await api.removeStrike(sum.strikes[1]!.id);
    expect(after.activeCount).toBe(1);
    expect(profile().expressEligible).toBe(true);
    expect(notes(runner.id)[0]).toMatchObject({ kind: 'strike_removed' });
  });

  it('severe suspends the runner and closes waiting and accepted errands', async () => {
    const waiting = createTestErrand({ id: 'w1', customerId: cust.id, providerId: runner.id, status: 'pending', description: 'Waiting' });
    const accepted = createTestErrand({ id: 'a1', customerId: cust.id, providerId: runner.id, status: 'accepted', description: 'Accepted' });
    useAppStore.getState().updateState((s) => ({ errands: [...s.errands, waiting, accepted] }));
    await uphold('severe');
    const st = useAppStore.getState();
    expect(st.users.find((u) => u.id === runner.id)!.status).toBe('suspended');
    expect(st.errands.find((e) => e.id === 'w1')!.status).toBe('rejected');
    expect(st.errands.find((e) => e.id === 'a1')!.status).toBe('cancelled');
  });

  it('3 strikes: stays hidden until an admin clears; a 4th strike says "4 strikes", not "4 of 3"', async () => {
    await uphold();
    await uphold();
    await uphold();
    let sum = await api.getProviderStrikes(runner.id);
    expect(sum).toMatchObject({ reviewPending: true, hidden: true });
    expect(notes(runner.id)[0]!.message).toMatch(/^Strike 3 of 3: .*stays hidden until the Nyeri team has reviewed/);
    await uphold();
    expect(notes(runner.id)[0]!.message).toMatch(/^You now have 4 strikes/);
    // Cleared during the 7 days: still hidden until the pause ends.
    sum = await api.clearStrikeReview(runner.id);
    expect(sum).toMatchObject({ reviewPending: false, hidden: true });
    expect(notes(runner.id)[0]!.message).toMatch(/comes back on/);
    await expect(api.clearStrikeReview(runner.id)).rejects.toMatchObject({ code: 'INVALID_TRANSITION' } as Partial<AppError>);
  });

  it('Express-off date is set by the 2nd strike, as on the server', async () => {
    await uphold();
    await uphold();
    const off2 = (await api.getProviderStrikes(runner.id)).expressOffUntil!;
    await uphold();
    const off3 = (await api.getProviderStrikes(runner.id)).expressOffUntil!;
    expect(Math.abs(Date.parse(off3) - Date.parse(off2))).toBeLessThan(5_000);
  });

  it('Get help: waits 3 hours after Start, tells admins and the runner, and puts urgent tickets first', async () => {
    const started = createTestErrand({ id: 'h1', customerId: cust.id, providerId: runner.id, status: 'in_progress', description: 'Help me', startedAt: new Date(Date.now() - 3600_000).toISOString() } as never);
    useAppStore.getState().updateState((s) => ({ errands: [...s.errands, started] }));
    useAppStore.getState().setSession({ user: cust, token: 'tok_cus' });
    await expect(api.requestErrandHelp('h1')).rejects.toMatchObject({ code: 'INVALID_TRANSITION' } as Partial<AppError>);
    useAppStore.getState().updateState((s) => ({
      errands: s.errands.map((e) => (e.id === 'h1' ? ({ ...e, startedAt: new Date(Date.now() - 4 * 3600_000).toISOString() } as typeof e) : e)),
    }));
    await api.createSupportTicket({ category: 'verification_account', subject: 'A normal question', description: 'Just asking something simple here.' });
    const t = await api.requestErrandHelp('h1', 'No reply since 11:00');
    expect(t.urgent).toBe(true);
    expect(notes(admin.id)[0]!.message).toMatch(/^URGENT/);
    expect(notes(runner.id)[0]).toMatchObject({ kind: 'errand_help_requested' });
    expect((await api.listSupportTickets())[0]!.id).toBe(t.id);
  });

  it('a runner with Express off by strikes cannot request admin approval', async () => {
    await uphold();
    await uphold();
    useAppStore.getState().setSession({ user: runner, token: 'tok_run' });
    await expect(api.requestVerification()).rejects.toMatchObject({ code: 'INVALID_TRANSITION' } as Partial<AppError>);
  });
});
