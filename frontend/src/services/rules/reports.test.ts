import { describe, it, expect } from 'vitest';
import { validateReport } from './validation';
import { calculateExpressEligibility, applyEligibilityUpdate } from './eligibility';
import { createTestUser, createTestProfile } from '../../test/factories';

describe('T-5.3: Reports System & Admin Review', () => {
  const provider = createTestUser({ id: 'usr_prov_rep', role: 'provider' });
  const profile = createTestProfile({
    userId: provider.id,
    rating: 4.8,
    ratingCount: 15,
    expressEligible: true,
    acceptsExpress: true,
  });

  describe('Report Input Validation', () => {
    it('validates a proper report reason between 10 and 500 characters', () => {
      const errors = validateReport('Provider was extremely late and unreachable by phone.');
      expect(Object.keys(errors).length).toBe(0);
    });

    it('rejects reports shorter than 10 characters or longer than 500 characters', () => {
      const shortErrors = validateReport('Too late');
      expect(shortErrors.reason).toBeDefined();

      const longErrors = validateReport('a'.repeat(501));
      expect(longErrors.reason).toBeDefined();
    });
  });

  describe('Report Eligibility Impact (strikes)', () => {
    it('an upheld report that leads to 2+ strikes turns Express off and resets acceptsExpress', () => {
      expect(calculateExpressEligibility(provider, profile, true)).toBe(false);
      const updated = applyEligibilityUpdate(provider, profile, true);
      expect(updated.expressEligible).toBe(false);
      expect(updated.acceptsExpress).toBe(false);
    });

    it('a dismissed report, or a single strike (warning only), keeps Express and acceptsExpress', () => {
      expect(calculateExpressEligibility(provider, profile, false)).toBe(true);
      const updated = applyEligibilityUpdate(provider, profile, false);
      expect(updated.expressEligible).toBe(true);
      expect(updated.acceptsExpress).toBe(true);
    });
  });
});
