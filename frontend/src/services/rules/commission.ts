import { COMMISSION_BLOCK_THRESHOLD, COMMISSION_RATE } from '../../data/constants';

/**
 * Calculates commission and provider earnings from service fee.
 * Commission is 10% rounded to whole shillings.
 * Example: KES 350 => commission: 35, provider earnings: 315.
 */
export function calculateCommission(serviceFee: number): {
  commissionAmount: number;
  providerEarnings: number;
} {
  const commissionAmount = Math.round(serviceFee * COMMISSION_RATE);
  const providerEarnings = serviceFee - commissionAmount;
  return { commissionAmount, providerEarnings };
}

/**
 * Determines whether a provider should be blocked from receiving errands
 * due to reaching the commission threshold (>= KES 500).
 */
export function shouldBlockForCommission(commissionOwed: number): boolean {
  return commissionOwed >= COMMISSION_BLOCK_THRESHOLD;
}

/**
 * Applies a commission reduction after a payment.
 * Returns the updated commission balance (never below 0)
 * and whether the provider remains blocked.
 */
export function applyCommissionPayment(
  currentBalance: number,
  paidAmount: number,
): {
  newBalance: number;
  isBlocked: boolean;
} {
  const newBalance = Math.max(0, currentBalance - paidAmount);
  return {
    newBalance,
    isBlocked: shouldBlockForCommission(newBalance),
  };
}

