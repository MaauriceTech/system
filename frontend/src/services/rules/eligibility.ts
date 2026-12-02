import { ProviderProfile, Report, User } from '../../types';
import { MIN_RATED_ERRANDS, RATING_THRESHOLD } from '../../data/constants';

/**
 * Pure calculation of Express eligibility for a provider.
 * expressEligible is true when:
 * 1. The provider user is active
 * 2. Has NO upheld reports (upheld reports override admin verification and high ratings permanently)
 * 3. AND either:
 *    a) rating >= 4.0 with ratingCount >= 5
 *    b) adminVerified = true
 */
export function calculateExpressEligibility(
  user: User,
  profile: ProviderProfile,
  reports: Report[],
): boolean {
  if (user.status !== 'active') {
    return false;
  }

  // Any upheld report overrides everything and revokes express eligibility
  const hasUpheldReport = reports.some(
    (r) => r.status === 'upheld',
  );
  if (hasUpheldReport) {
    return false;
  }

  // Either admin verified or earned threshold
  if (profile.adminVerified) {
    return true;
  }

  return (
    profile.rating >= RATING_THRESHOLD &&
    profile.ratingCount >= MIN_RATED_ERRANDS
  );
}

/**
 * Pure helper to apply eligibility update to a provider profile.
 * If provider loses eligibility, automatically resets acceptsExpress to false.
 */
export function applyEligibilityUpdate(
  user: User,
  profile: ProviderProfile,
  providerReports: Report[],
): ProviderProfile {
  const isEligible = calculateExpressEligibility(user, profile, providerReports);
  return {
    ...profile,
    expressEligible: isEligible,
    acceptsExpress: isEligible ? profile.acceptsExpress : false,
  };
}

