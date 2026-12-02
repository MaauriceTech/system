import { describe, it, expect } from 'vitest';
import {
  matchAndRankProviders,
  checkProviderCompatibility,
} from './matching';
import { User, ProviderProfile, ServiceType, Area } from '../../types';

describe('T-8.4: Pure Matching Rules (matching.ts)', () => {
  const mockUser = (id: string, name: string, status: 'active' | 'suspended' = 'active'): User => ({
    id,
    name,
    email: `${id}@test.com`,
    phone: '+254712345678',
    role: 'provider',
    status,
    createdAt: new Date().toISOString(),
  });

  const mockProfile = (
    userId: string,
    overrides?: Partial<ProviderProfile>,
  ): ProviderProfile => ({
    userId,
    serviceType: 'Delivery' as ServiceType,
    area: 'Nyeri CBD' as Area,
    price: 250,
    expressFee: 350,
    isAvailable: true,
    expressEligible: true,
    acceptsExpress: true,
    adminVerified: false,
    verificationRequested: false,
    verificationRequestedAt: null,
    commissionOwed: 0,
    commissionBlocked: false,
    rating: 4.5,
    ratingCount: 10,
    completedCount: 20,
    ...overrides,
  });

  it('matches all 3 layers for express errands correctly', () => {
    // Provider 1: satisfies all 3 layers
    const p1 = { user: mockUser('p1', 'Valid Express'), profile: mockProfile('p1') };
    // Provider 2: fails Layer 1 (not express eligible)
    const p2 = {
      user: mockUser('p2', 'Ineligible Express'),
      profile: mockProfile('p2', { expressEligible: false }),
    };
    // Provider 3: fails Layer 2 (eligible but does not accept express)
    const p3 = {
      user: mockUser('p3', 'Declines Express'),
      profile: mockProfile('p3', { expressEligible: true, acceptsExpress: false }),
    };
    // Provider 4: fails Layer 3 (commission blocked)
    const p4 = {
      user: mockUser('p4', 'Blocked Provider'),
      profile: mockProfile('p4', { commissionBlocked: true }),
    };
    // Provider 5: fails Layer 3 (unavailable)
    const p5 = {
      user: mockUser('p5', 'Unavailable Provider'),
      profile: mockProfile('p5', { isAvailable: false }),
    };
    // Provider 6: fails Layer 3 (suspended user)
    const p6 = {
      user: mockUser('p6', 'Suspended Provider', 'suspended'),
      profile: mockProfile('p6'),
    };
    // Provider 7: fails Layer 3 (different area)
    const p7 = {
      user: mockUser('p7', 'Wrong Area'),
      profile: mockProfile('p7', { area: 'Karatina' }),
    };

    const providers = [p1, p2, p3, p4, p5, p6, p7];

    const expressResults = matchAndRankProviders(
      { serviceType: 'Delivery', area: 'Nyeri CBD', urgency: 'express' },
      providers,
    );

    expect(expressResults).toHaveLength(1);
    expect(expressResults[0].userId).toBe('p1');
    expect(expressResults[0].applicableFee).toBe(350); // Express fee applied
  });

  it('standard and scheduled errands skip layer 1 and layer 2', () => {
    // Provider with no express eligibility and acceptsExpress=false
    const p1 = {
      user: mockUser('p1', 'Standard Only'),
      profile: mockProfile('p1', {
        expressEligible: false,
        acceptsExpress: false,
        price: 200,
      }),
    };

    const standardResults = matchAndRankProviders(
      { serviceType: 'Delivery', area: 'Nyeri CBD', urgency: 'standard' },
      [p1],
    );

    expect(standardResults).toHaveLength(1);
    expect(standardResults[0].userId).toBe('p1');
    expect(standardResults[0].applicableFee).toBe(200);

    const scheduledResults = matchAndRankProviders(
      { serviceType: 'Delivery', area: 'Nyeri CBD', urgency: 'scheduled' },
      [p1],
    );

    expect(scheduledResults).toHaveLength(1);
    expect(scheduledResults[0].userId).toBe('p1');
  });

  it('uses standard price as applicable fee for express when expressFee is null', () => {
    const p1 = {
      user: mockUser('p1', 'No Express Fee Provider'),
      profile: mockProfile('p1', {
        price: 300,
        expressFee: null,
        expressEligible: true,
        acceptsExpress: true,
      }),
    };

    const results = matchAndRankProviders(
      { serviceType: 'Delivery', area: 'Nyeri CBD', urgency: 'express' },
      [p1],
    );

    expect(results).toHaveLength(1);
    expect(results[0].applicableFee).toBe(300);
  });

  it('ranks providers by rating descending, then completedCount descending', () => {
    const p1 = {
      user: mockUser('p1', 'Rating 4.2 High Completed'),
      profile: mockProfile('p1', { rating: 4.2, completedCount: 50 }),
    };
    const p2 = {
      user: mockUser('p2', 'Rating 4.8 Low Completed'),
      profile: mockProfile('p2', { rating: 4.8, completedCount: 5 }),
    };
    const p3 = {
      user: mockUser('p3', 'Rating 4.8 High Completed'),
      profile: mockProfile('p3', { rating: 4.8, completedCount: 25 }),
    };
    const p4 = {
      user: mockUser('p4', 'Rating 3.5 High Completed'),
      profile: mockProfile('p4', { rating: 3.5, completedCount: 100 }),
    };

    const results = matchAndRankProviders(
      { serviceType: 'Delivery', area: 'Nyeri CBD', urgency: 'standard' },
      [p1, p2, p3, p4],
    );

    expect(results.map((r) => r.userId)).toEqual(['p3', 'p2', 'p1', 'p4']);
  });

  it('excludes retry providers in chain', () => {
    const p1 = { user: mockUser('p1', 'P1'), profile: mockProfile('p1') };
    const p2 = { user: mockUser('p2', 'P2'), profile: mockProfile('p2') };

    const results = matchAndRankProviders(
      { serviceType: 'Delivery', area: 'Nyeri CBD', urgency: 'standard' },
      [p1, p2],
      ['p1'], // excluded
    );

    expect(results).toHaveLength(1);
    expect(results[0].userId).toBe('p2');
  });

  it('checks provider compatibility correctly for stale selection checks', () => {
    const user = mockUser('p1', 'Provider 1');
    const profile = mockProfile('p1');

    // Fully compatible
    expect(
      checkProviderCompatibility(user, profile, {
        serviceType: 'Delivery',
        area: 'Nyeri CBD',
        urgency: 'standard',
      }),
    ).toBe(true);

    // Stale check 1: Provider became unavailable
    expect(
      checkProviderCompatibility(user, { ...profile, isAvailable: false }, {
        serviceType: 'Delivery',
        area: 'Nyeri CBD',
        urgency: 'standard',
      }),
    ).toBe(false);

    // Stale check 2: Provider became commission blocked
    expect(
      checkProviderCompatibility(user, { ...profile, commissionBlocked: true }, {
        serviceType: 'Delivery',
        area: 'Nyeri CBD',
        urgency: 'standard',
      }),
    ).toBe(false);

    // Stale check 3: User suspended
    expect(
      checkProviderCompatibility({ ...user, status: 'suspended' }, profile, {
        serviceType: 'Delivery',
        area: 'Nyeri CBD',
        urgency: 'standard',
      }),
    ).toBe(false);

    // Stale check 4: Express requested but provider lost eligibility
    expect(
      checkProviderCompatibility(user, { ...profile, expressEligible: false }, {
        serviceType: 'Delivery',
        area: 'Nyeri CBD',
        urgency: 'express',
      }),
    ).toBe(false);

    // Stale check 5: Express requested but provider turned off acceptsExpress
    expect(
      checkProviderCompatibility(user, { ...profile, acceptsExpress: false }, {
        serviceType: 'Delivery',
        area: 'Nyeri CBD',
        urgency: 'express',
      }),
    ).toBe(false);
  });

  it('returns empty list when no providers match requirements (empty match case)', () => {
    const p1 = {
      user: mockUser('p1', 'Provider 1'),
      profile: mockProfile('p1', { serviceType: 'Delivery', area: 'Nyeri CBD' }),
    };

    const emptyResults = matchAndRankProviders(
      { serviceType: 'Document collection', area: 'Mukurweini', urgency: 'express' },
      [p1],
    );
    expect(emptyResults).toEqual([]);
  });
});

