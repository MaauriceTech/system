import { describe, it, expect } from 'vitest';
import { calculateExpressEligibility, applyEligibilityUpdate } from './eligibility';
import { createTestUser, createTestProfile } from '../../test/factories';

describe('T-5.5: Provider Verification Requests & Admin Verification Queue', () => {
  const provider = createTestUser({ id: 'usr_prov_verif', role: 'provider' });

  describe('Verification Eligibility Impact', () => {
    it('ineligible unverified provider becomes express eligible upon admin verification', () => {
      const unverifiedProfile = createTestProfile({
        userId: provider.id,
        rating: 0,
        ratingCount: 0,
        adminVerified: false,
        expressEligible: false,
        acceptsExpress: false,
      });

      expect(calculateExpressEligibility(provider, unverifiedProfile, [])).toBe(false);

      const verifiedProfile = {
        ...unverifiedProfile,
        adminVerified: true,
      };

      expect(calculateExpressEligibility(provider, verifiedProfile, [])).toBe(true);

      const updated = applyEligibilityUpdate(provider, verifiedProfile, []);
      expect(updated.expressEligible).toBe(true);
    });

    it('declining verification leaves provider ineligible without verified badge', () => {
      const profile = createTestProfile({
        userId: provider.id,
        rating: 3.5,
        ratingCount: 2,
        adminVerified: false,
        expressEligible: false,
      });

      expect(calculateExpressEligibility(provider, profile, [])).toBe(false);
      const updated = applyEligibilityUpdate(provider, profile, []);
      expect(updated.expressEligible).toBe(false);
      expect(updated.adminVerified).toBe(false);
    });
  });
});
