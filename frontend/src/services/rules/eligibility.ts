import { ProviderProfile, User } from '../../types';
import { MIN_RATED_ERRANDS, RATING_THRESHOLD } from '../../data/constants';

/**
 * Pure calculation of Express eligibility for a provider (same rule as the server).
 * expressEligible is true when:
 * 1. The provider user is active
 * 2. Express is NOT switched off by strikes (2+ active strikes = off for 30 days, then back automatically)
 * 3. AND either:
 *    a) rating >= 4.0 with ratingCount >= 5
 *    b) adminVerified = true
 * A single strike is a warning only and does not affect Express.
 */
export function calculateExpressEligibility(
  user: User,
  profile: ProviderProfile,
  expressOff = false,
): boolean {
  if (user.status !== 'active') {
    return false;
  }

  // 2+ active strikes override admin verification and high ratings until the Express-off date.
  if (expressOff) {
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
  expressOff = false,
): ProviderProfile {
  const isEligible = calculateExpressEligibility(user, profile, expressOff);
  return {
    ...profile,
    expressEligible: isEligible,
    acceptsExpress: isEligible ? profile.acceptsExpress : false,
  };
}
