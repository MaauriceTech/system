import { describe, it, expect } from 'vitest';
import {
  calculateCommission,
  shouldBlockForCommission,
  applyCommissionPayment,
} from './commission';
import { COMMISSION_BLOCK_THRESHOLD } from '../../data/constants';

describe('T-6.1: Commission Ledger and Block Rule', () => {
  describe('Pure Commission Math', () => {
    it('calculates 10% commission and 90% provider earnings matching specification', () => {
      // Direct requirement from SPEC Section 6: "Example: fee KES 350 gives commission KES 35 and earnings KES 315"
      const result350 = calculateCommission(350);
      expect(result350.commissionAmount).toBe(35);
      expect(result350.providerEarnings).toBe(315);
      expect(result350.commissionAmount + result350.providerEarnings).toBe(350);

      // KES 150 fee
      const result150 = calculateCommission(150);
      expect(result150.commissionAmount).toBe(15);
      expect(result150.providerEarnings).toBe(135);

      // KES 400 fee
      const result400 = calculateCommission(400);
      expect(result400.commissionAmount).toBe(40);
      expect(result400.providerEarnings).toBe(360);

      // Whole shilling rounding check (KES 275 * 0.10 = 27.5 => 28)
      const result275 = calculateCommission(275);
      expect(result275.commissionAmount).toBe(28);
      expect(result275.providerEarnings).toBe(247);
      expect(result275.commissionAmount + result275.providerEarnings).toBe(275);
    });

    it('identifies when provider balance reaches or exceeds KES 500 block threshold', () => {
      // Under threshold
      expect(shouldBlockForCommission(0)).toBe(false);
      expect(shouldBlockForCommission(499)).toBe(false);

      // Exactly at threshold (>= 500 blocks)
      expect(shouldBlockForCommission(COMMISSION_BLOCK_THRESHOLD)).toBe(true);
      expect(shouldBlockForCommission(500)).toBe(true);

      // Over threshold
      expect(shouldBlockForCommission(501)).toBe(true);
      expect(shouldBlockForCommission(1250)).toBe(true);
    });

    it('correctly reduces balance and unblocks provider when payment drops balance below KES 500', () => {
      // Partial payment still at or above threshold
      const stillBlocked = applyCommissionPayment(600, 100);
      expect(stillBlocked.newBalance).toBe(500);
      expect(stillBlocked.isBlocked).toBe(true);

      // Payment bringing balance below threshold unblocks provider
      const unblocked = applyCommissionPayment(550, 60);
      expect(unblocked.newBalance).toBe(490);
      expect(unblocked.isBlocked).toBe(false);

      // Full balance payment
      const fullPay = applyCommissionPayment(550, 550);
      expect(fullPay.newBalance).toBe(0);
      expect(fullPay.isBlocked).toBe(false);

      // Never drops below zero
      const overPay = applyCommissionPayment(100, 200);
      expect(overPay.newBalance).toBe(0);
      expect(overPay.isBlocked).toBe(false);
    });

    it('handles cumulative commission ledger additions', () => {
      let balance = 450;
      expect(shouldBlockForCommission(balance)).toBe(false);

      // Errand 1: KES 350 fee => KES 35 commission
      const c1 = calculateCommission(350);
      balance += c1.commissionAmount; // 485
      expect(shouldBlockForCommission(balance)).toBe(false);

      // Errand 2: KES 200 fee => KES 20 commission
      const c2 = calculateCommission(200);
      balance += c2.commissionAmount; // 505 => Blocked!
      expect(shouldBlockForCommission(balance)).toBe(true);

      // Settle KES 100 => 405 => Unblocked!
      const settled = applyCommissionPayment(balance, 100);
      expect(settled.newBalance).toBe(405);
      expect(settled.isBlocked).toBe(false);
    });
  });
});
