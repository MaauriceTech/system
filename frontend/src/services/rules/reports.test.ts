import { describe, it, expect } from 'vitest';
import { validateReport } from './validation';
import { calculateExpressEligibility, applyEligibilityUpdate } from './eligibility';
import { createTestUser, createTestProfile, createTestReport } from '../../test/factories';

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

  describe('Report Eligibility Impact', () => {
    it('when admin upholds report, permanently revokes express eligibility and resets acceptsExpress', () => {
      const upheldReport = createTestReport({ errandId: 'err_1', status: 'upheld' });
      expect(calculateExpressEligibility(provider, profile, [upheldReport])).toBe(false);

      const updated = applyEligibilityUpdate(provider, profile, [upheldReport]);
      expect(updated.expressEligible).toBe(false);
      expect(updated.acceptsExpress).toBe(false);
    });

    it('when admin dismisses report, provider eligibility and acceptsExpress are preserved', () => {
      const dismissedReport = createTestReport({ errandId: 'err_1', status: 'dismissed' });
      expect(calculateExpressEligibility(provider, profile, [dismissedReport])).toBe(true);

      const updated = applyEligibilityUpdate(provider, profile, [dismissedReport]);
      expect(updated.expressEligible).toBe(true);
      expect(updated.acceptsExpress).toBe(true);
    });

    it('open reports do not revoke eligibility before admin determination', () => {
      const openReport = createTestReport({ errandId: 'err_1', status: 'open' });
      expect(calculateExpressEligibility(provider, profile, [openReport])).toBe(true);
    });
  });
});
