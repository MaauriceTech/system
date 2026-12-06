import { describe, it, expect } from 'vitest';
import {
  evaluateLifecycleTransition,
  isErrandUnresponsive,
  requestDueMs,
  shouldAutoConfirm,
} from './lifecycle';
import { Errand } from '../../types';

describe('Lifecycle Rules (T-4.1)', () => {
  describe('evaluateLifecycleTransition', () => {
    it('allows provider to accept a pending errand', () => {
      const res = evaluateLifecycleTransition('pending', 'accept', 'provider');
      expect(res.allowed).toBe(true);
      expect(res.nextStatus).toBe('accepted');
    });

    it('allows provider to reject a pending errand', () => {
      const res = evaluateLifecycleTransition('pending', 'reject', 'provider');
      expect(res.allowed).toBe(true);
      expect(res.nextStatus).toBe('rejected');
    });

    it('allows provider to start an accepted errand', () => {
      const res = evaluateLifecycleTransition('accepted', 'start', 'provider');
      expect(res.allowed).toBe(true);
      expect(res.nextStatus).toBe('in_progress');
    });

    it('allows provider to complete an in_progress errand', () => {
      const res = evaluateLifecycleTransition('in_progress', 'complete', 'provider');
      expect(res.allowed).toBe(true);
      expect(res.nextStatus).toBe('completed');
    });

    it('allows customer to confirm a completed errand', () => {
      const res = evaluateLifecycleTransition('completed', 'confirm', 'customer');
      expect(res.allowed).toBe(true);
      expect(res.nextStatus).toBe('confirmed');
    });

    it('allows customer to cancel a pending or accepted errand', () => {
      const resPending = evaluateLifecycleTransition('pending', 'cancel', 'customer');
      expect(resPending.allowed).toBe(true);
      expect(resPending.nextStatus).toBe('cancelled');

      const resAccepted = evaluateLifecycleTransition('accepted', 'cancel', 'customer');
      expect(resAccepted.allowed).toBe(true);
      expect(resAccepted.nextStatus).toBe('cancelled');
    });

    it('rejects role mismatch attempts', () => {
      // Customer cannot accept or start
      const custAccept = evaluateLifecycleTransition('pending', 'accept', 'customer');
      expect(custAccept.allowed).toBe(false);
      expect(custAccept.reason).toMatch(/only be performed by a provider/i);

      // Provider cannot confirm or cancel
      const provConfirm = evaluateLifecycleTransition('completed', 'confirm', 'provider');
      expect(provConfirm.allowed).toBe(false);
      expect(provConfirm.reason).toMatch(/only be performed by a customer/i);
    });

    it('rejects invalid state transitions', () => {
      // Cannot cancel an errand that is in_progress, completed, or confirmed
      const invalidCancel = evaluateLifecycleTransition('in_progress', 'cancel', 'customer');
      expect(invalidCancel.allowed).toBe(false);

      // Cannot start an errand that is still pending (must be accepted first)
      const invalidStart = evaluateLifecycleTransition('pending', 'start', 'provider');
      expect(invalidStart.allowed).toBe(false);

      // Terminal states cannot transition
      const fromCancelled = evaluateLifecycleTransition('cancelled', 'accept', 'provider');
      expect(fromCancelled.allowed).toBe(false);

      const fromConfirmed = evaluateLifecycleTransition('confirmed', 'complete', 'provider');
      expect(fromConfirmed.allowed).toBe(false);
    });
  });

  describe('isErrandUnresponsive', () => {
    const baseErrand: Errand = {
      id: 'err_test',
      customerId: 'usr_c1',
      providerId: 'usr_p1',
      retryOf: null,
      serviceType: 'Delivery',
      area: 'Nyeri CBD',
      urgency: 'standard',
      scheduledFor: null,
      description: 'Test errand for timing',
      status: 'pending',
      serviceFee: 300,
      commissionAmount: 30,
      completedAt: null,
      autoConfirmed: false,
      proofUrl: null,
      createdAt: '2026-10-31T10:00:00Z',
    };

    it('returns false for non-pending errands regardless of elapsed time', () => {
      const acceptedErrand: Errand = {
        ...baseErrand,
        status: 'accepted',
      };
      const futureTime = new Date('2026-11-05T10:00:00Z');
      expect(isErrandUnresponsive(acceptedErrand, futureTime)).toBe(false);
    });

    it('identifies unresponsive express errands at 15 minutes', () => {
      const expressErrand: Errand = {
        ...baseErrand,
        urgency: 'express',
        createdAt: '2026-10-31T10:00:00Z',
      };
      expect(isErrandUnresponsive(expressErrand, new Date('2026-10-31T10:14:00Z'))).toBe(false);
      expect(isErrandUnresponsive(expressErrand, new Date('2026-10-31T10:15:00Z'))).toBe(true);
      expect(isErrandUnresponsive(expressErrand, new Date('2026-10-31T10:45:00Z'))).toBe(true);
    });

    it('identifies unresponsive standard errands at 1 h 30 min', () => {
      const standardErrand: Errand = {
        ...baseErrand,
        urgency: 'standard',
        createdAt: '2026-10-31T10:00:00Z',
      };
      expect(isErrandUnresponsive(standardErrand, new Date('2026-10-31T11:29:00Z'))).toBe(false);
      expect(isErrandUnresponsive(standardErrand, new Date('2026-10-31T11:30:00Z'))).toBe(true);
    });

    it('scheduled requests get the same 1 h 30 min as standard', () => {
      const sched: Errand = {
        ...baseErrand,
        urgency: 'scheduled',
        createdAt: '2026-10-31T10:00:00Z',
        scheduledFor: '2026-10-31T16:00:00Z',
      };
      expect(requestDueMs(sched)).toBe(Date.parse('2026-10-31T11:30:00Z'));
    });
  });

  describe('shouldAutoConfirm', () => {
    const completedErrand: Errand = {
      id: 'err_completed',
      customerId: 'usr_c1',
      providerId: 'usr_p1',
      retryOf: null,
      serviceType: 'Delivery',
      area: 'Nyeri CBD',
      urgency: 'standard',
      scheduledFor: null,
      description: 'Completed delivery errand',
      status: 'completed',
      serviceFee: 350,
      commissionAmount: 35,
      completedAt: '2026-10-31T10:00:00Z',
      autoConfirmed: false,
      proofUrl: null,
      createdAt: '2026-10-31T09:00:00Z',
    };

    it('returns false if errand is not completed or missing completedAt', () => {
      const pendingErrand: Errand = {
        ...completedErrand,
        status: 'pending',
        completedAt: null,
      };
      expect(shouldAutoConfirm(pendingErrand, new Date('2026-11-05T10:00:00Z'))).toBe(false);
    });

    it('evaluates 48-hour auto-confirmation grace period accurately', () => {
      // 47 hours later -> false
      const time47h = new Date('2026-11-02T09:00:00Z');
      expect(shouldAutoConfirm(completedErrand, time47h)).toBe(false);

      // Exactly 48 hours later -> true
      const time48h = new Date('2026-11-02T10:00:00Z');
      expect(shouldAutoConfirm(completedErrand, time48h)).toBe(true);

      // 49 hours later -> true
      const time49h = new Date('2026-11-02T11:00:00Z');
      expect(shouldAutoConfirm(completedErrand, time49h)).toBe(true);
    });
  });
});
