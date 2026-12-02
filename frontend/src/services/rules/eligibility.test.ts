import { describe, it, expect } from 'vitest';
import { calculateExpressEligibility, applyEligibilityUpdate } from './eligibility';
import { ProviderProfile, User } from '../../types';
import { createTestUser, createTestProfile, createTestReport } from '../../test/factories';

describe('T-5.4: Provider Express Eligibility & Automatic Reset Rules', () => {
  const baseUser = createTestUser({
    id: 'usr_prov_elig_1',
    role: 'provider',
    email: 'samuel.elig@example.com',
  });

  const baseProfile = createTestProfile({
    userId: baseUser.id,
    rating: 0,
    ratingCount: 0,
    expressEligible: false,
    acceptsExpress: false,
    adminVerified: false,
  });

  describe('Pure Eligibility Rule Calculations', () => {
    it('grants eligibility with exactly 5 ratings averaging 4.0', () => {
      const profile: ProviderProfile = {
        ...baseProfile,
        rating: 4.0,
        ratingCount: 5,
      };
      expect(calculateExpressEligibility(baseUser, profile, [])).toBe(true);
    });

    it('denies eligibility when 5 ratings average 3.9 (below 4.0 threshold)', () => {
      const profile: ProviderProfile = {
        ...baseProfile,
        rating: 3.9,
        ratingCount: 5,
      };
      expect(calculateExpressEligibility(baseUser, profile, [])).toBe(false);
    });

    it('denies eligibility when rating is 4.9 but ratingCount is 4 (below minimum 5 ratings)', () => {
      const profile: ProviderProfile = {
        ...baseProfile,
        rating: 4.9,
        ratingCount: 4,
      };
      expect(calculateExpressEligibility(baseUser, profile, [])).toBe(false);
    });

    it('grants eligibility via admin verification even with low rating and low ratingCount', () => {
      const profile: ProviderProfile = {
        ...baseProfile,
        rating: 2.0,
        ratingCount: 1,
        adminVerified: true,
      };
      expect(calculateExpressEligibility(baseUser, profile, [])).toBe(true);
    });

    it('upheld report permanently overrides both 5.0 rating and admin verification', () => {
      const profile: ProviderProfile = {
        ...baseProfile,
        rating: 5.0,
        ratingCount: 20,
        adminVerified: true,
      };
      const upheldReport = createTestReport({
        errandId: 'err_report_1',
        reporterId: 'usr_cust_1',
        status: 'upheld',
      });

      expect(calculateExpressEligibility(baseUser, profile, [upheldReport])).toBe(false);
    });

    it('open and dismissed reports have no effect on express eligibility', () => {
      const profile: ProviderProfile = {
        ...baseProfile,
        rating: 4.5,
        ratingCount: 8,
      };
      const openReport = createTestReport({ status: 'open' });
      const dismissedReport = createTestReport({ status: 'dismissed' });

      expect(calculateExpressEligibility(baseUser, profile, [openReport, dismissedReport])).toBe(true);
    });

    it('denies eligibility if provider account status is suspended', () => {
      const suspendedUser: User = { ...baseUser, status: 'suspended' };
      const profile: ProviderProfile = {
        ...baseProfile,
        rating: 4.9,
        ratingCount: 10,
        adminVerified: true,
      };
      expect(calculateExpressEligibility(suspendedUser, profile, [])).toBe(false);
    });
  });

  describe('Automatic Reset of acceptsExpress', () => {
    it('automatically resets acceptsExpress to false when provider loses eligibility', () => {
      const profile: ProviderProfile = {
        ...baseProfile,
        rating: 4.2,
        ratingCount: 6,
        expressEligible: true,
        acceptsExpress: true,
      };

      // Rating drops below 4.0
      const degradedProfile = { ...profile, rating: 3.8 };
      const updated = applyEligibilityUpdate(baseUser, degradedProfile, []);
      expect(updated.expressEligible).toBe(false);
      expect(updated.acceptsExpress).toBe(false);
    });

    it('preserves provider acceptsExpress preference when eligibility is maintained', () => {
      const profile: ProviderProfile = {
        ...baseProfile,
        rating: 4.5,
        ratingCount: 10,
        expressEligible: true,
        acceptsExpress: true,
      };
      const updated = applyEligibilityUpdate(baseUser, profile, []);
      expect(updated.expressEligible).toBe(true);
      expect(updated.acceptsExpress).toBe(true);
    });
  });

  describe('Eligibility Recompute at All 3 Call Sites', () => {
    it('Call Site 1 (Rating change): recomputes eligibility and resets toggle if rating drops below 4.0', () => {
      const profile: ProviderProfile = {
        ...baseProfile,
        rating: 3.8,
        ratingCount: 5,
        expressEligible: true,
        acceptsExpress: true,
      };
      const updated = applyEligibilityUpdate(baseUser, profile, []);
      expect(updated.expressEligible).toBe(false);
      expect(updated.acceptsExpress).toBe(false);
    });

    it('Call Site 2 (Report review): revokes eligibility when report is upheld', () => {
      const profile: ProviderProfile = {
        ...baseProfile,
        rating: 4.8,
        ratingCount: 15,
        expressEligible: true,
        acceptsExpress: true,
      };
      const upheldReport = createTestReport({ status: 'upheld' });
      const updated = applyEligibilityUpdate(baseUser, profile, [upheldReport]);
      expect(updated.expressEligible).toBe(false);
      expect(updated.acceptsExpress).toBe(false);
    });

    it('Call Site 3 (Verification review): grants eligibility on admin verification', () => {
      const unverifiedProfile: ProviderProfile = {
        ...baseProfile,
        rating: 0,
        ratingCount: 0,
        adminVerified: false,
        expressEligible: false,
        acceptsExpress: false,
      };
      const verifiedProfile = { ...unverifiedProfile, adminVerified: true };
      const updated = applyEligibilityUpdate(baseUser, verifiedProfile, []);
      expect(updated.expressEligible).toBe(true);
    });
  });
});
