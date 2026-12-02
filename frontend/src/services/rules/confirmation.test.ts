import { describe, it, expect } from 'vitest';
import { evaluateLifecycleTransition, shouldAutoConfirm } from './lifecycle';
import { calculateCommission } from './commission';
import { createTestErrand } from '../../test/factories';

describe('T-5.1: Errand Confirmation & 48-Hour Lazy Auto-Confirmation', () => {
  it('allows customer to manually confirm a completed errand and calculates 10% commission', () => {
    const transition = evaluateLifecycleTransition('completed', 'confirm', 'customer');
    expect(transition.allowed).toBe(true);
    expect(transition.nextStatus).toBe('confirmed');

    const commission = calculateCommission(350);
    expect(commission.commissionAmount).toBe(35);
    expect(commission.providerEarnings).toBe(315);
  });

  it('rejects provider or non-customer attempting to confirm the errand', () => {
    const providerTransition = evaluateLifecycleTransition('completed', 'confirm', 'provider');
    expect(providerTransition.allowed).toBe(false);
    expect(providerTransition.reason).toContain('customer');

    const invalidStatus = evaluateLifecycleTransition('in_progress', 'confirm', 'customer');
    expect(invalidStatus.allowed).toBe(false);
  });

  it('performs lazy auto-confirmation after 48 hours and is strictly idempotent', () => {
    const now = new Date();
    const fiftyHoursAgo = new Date(now.getTime() - 50 * 60 * 60 * 1000).toISOString();

    const errand = createTestErrand({
      status: 'completed',
      completedAt: fiftyHoursAgo,
      autoConfirmed: false,
    });

    expect(shouldAutoConfirm(errand, now)).toBe(true);

    // Once already confirmed, shouldAutoConfirm returns false (idempotent)
    const alreadyConfirmed = { ...errand, status: 'confirmed' as const, autoConfirmed: true };
    expect(shouldAutoConfirm(alreadyConfirmed, now)).toBe(false);
  });

  it('does not auto-confirm completed errand if less than 48 hours have passed (e.g. 47 hours)', () => {
    const now = new Date();
    const fortySevenHoursAgo = new Date(now.getTime() - 47 * 60 * 60 * 1000).toISOString();

    const errand = createTestErrand({
      status: 'completed',
      completedAt: fortySevenHoursAgo,
      autoConfirmed: false,
    });

    expect(shouldAutoConfirm(errand, now)).toBe(false);
  });
});
