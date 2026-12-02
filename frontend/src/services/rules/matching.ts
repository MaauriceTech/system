import {
  Area,
  ProviderCardItem,
  ProviderProfile,
  ServiceType,
  Urgency,
  User,
} from '../../types';

export interface MatchingRequirements {
  serviceType: ServiceType;
  area: Area;
  urgency: Urgency;
  scheduledFor?: string | null;
}

/**
 * Pure function to match and rank providers based on the three-layer business logic:
 * Layer 1 (Express only): expressEligible === true
 * Layer 2 (Express only): acceptsExpress === true
 * Layer 3 (Always): same service type and area, isAvailable === true, commissionBlocked === false, user active
 *
 * Ranking: rating DESC, completedCount DESC
 */
export function matchAndRankProviders(
  requirements: MatchingRequirements,
  providers: { user: User; profile: ProviderProfile }[],
  excludedUserIds: string[] = [],
): ProviderCardItem[] {
  const isExpress = requirements.urgency === 'express';

  const matches: ProviderCardItem[] = [];

  for (const { user, profile } of providers) {
    if (excludedUserIds.includes(user.id)) {
      continue;
    }

    // Layer 3 Base checks
    if (user.status !== 'active') continue;
    if (profile.serviceType !== requirements.serviceType) continue;
    if (profile.area !== requirements.area) continue;
    if (!profile.isAvailable) continue;
    if (profile.commissionBlocked) continue;

    // Express-specific layers
    if (isExpress) {
      // Layer 1
      if (!profile.expressEligible) continue;
      // Layer 2
      if (!profile.acceptsExpress) continue;
    }

    // Determine applicable fee
    let applicableFee = profile.price;
    if (isExpress) {
      applicableFee = profile.expressFee !== null ? profile.expressFee : profile.price;
    }

    matches.push({
      userId: user.id,
      name: user.name,
      phone: user.phone,
      serviceType: profile.serviceType,
      area: profile.area,
      price: profile.price,
      expressFee: profile.expressFee,
      applicableFee,
      isAvailable: profile.isAvailable,
      expressEligible: profile.expressEligible,
      acceptsExpress: profile.acceptsExpress,
      rating: profile.rating,
      ratingCount: profile.ratingCount,
      completedCount: profile.completedCount,
      adminVerified: profile.adminVerified,
    });
  }

  // Rank by rating DESC, then completedCount DESC
  matches.sort((a, b) => {
    if (b.rating !== a.rating) {
      return b.rating - a.rating;
    }
    return b.completedCount - a.completedCount;
  });

  return matches;
}

/**
 * Single-provider compatibility re-check for errand creation
 */
export function checkProviderCompatibility(
  providerUser: User,
  providerProfile: ProviderProfile,
  requirements: MatchingRequirements,
): boolean {
  if (providerUser.status !== 'active') return false;
  if (!providerProfile.isAvailable) return false;
  if (providerProfile.commissionBlocked) return false;
  if (providerProfile.serviceType !== requirements.serviceType) return false;
  if (providerProfile.area !== requirements.area) return false;

  if (requirements.urgency === 'express') {
    if (!providerProfile.expressEligible) return false;
    if (!providerProfile.acceptsExpress) return false;
  }

  return true;
}

