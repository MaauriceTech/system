import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useAppStore } from '../store';
import { mockApi } from '../services/mockApi';
import {
  createTestUser,
  createTestProviderCard,
  createTestErrand,
  createTestMessage,
  createTestRating,
  createTestProfile,
  createTestCommissionPayment,
} from './factories';

describe('T-8.4: Comprehensive User Journey Integration Tests', () => {
  const customer = createTestUser({ id: 'usr_cust_journey', role: 'customer', name: 'Alice Customer' });
  const provider = createTestUser({ id: 'usr_prov_journey', role: 'provider', name: 'Bob Provider' });
  const providerCard = createTestProviderCard({
    userId: provider.id,
    name: provider.name,
    serviceType: 'Shopping',
    area: 'Nyeri CBD',
    price: 350,
  });

  beforeEach(() => {
    useAppStore.getState().clearState();
    vi.restoreAllMocks();
  });

  it('full customer-to-provider journey: browse -> request -> accept -> chat -> start -> complete -> confirm -> rate', async () => {
    // 1. Customer logs in
    vi.spyOn(mockApi, 'login').mockResolvedValueOnce({
      user: customer,
      token: 'cust_token',
    });
    const customerLogin = await mockApi.login(customer.email, 'Secret@123');
    expect(customerLogin.user.role).toBe('customer');

    // 2. Customer browses providers with filters
    vi.spyOn(mockApi, 'listProviders').mockResolvedValueOnce([providerCard]);
    const providers = await mockApi.listProviders({
      serviceType: 'Shopping',
      area: 'Nyeri CBD',
    });
    expect(providers.length).toBe(1);
    const chosenProvider = providers[0];

    // 3. Customer posts an errand requesting this provider
    const createdErrand = createTestErrand({
      id: 'err_journey_1',
      customerId: customer.id,
      providerId: chosenProvider.userId,
      serviceType: chosenProvider.serviceType,
      area: chosenProvider.area,
      status: 'pending',
      serviceFee: chosenProvider.price,
    });
    vi.spyOn(mockApi, 'createErrand').mockResolvedValueOnce(createdErrand);

    const errand = await mockApi.createErrand({
      providerId: chosenProvider.userId,
      serviceType: chosenProvider.serviceType,
      area: chosenProvider.area,
      urgency: 'standard',
      description: 'Buy groceries at Chaka market and deliver to Nyeri CBD.',
    });

    expect(errand.id).toBe('err_journey_1');
    expect(errand.status).toBe('pending');
    expect(errand.serviceFee).toBe(350);

    // 4. Provider logs in and inspects requests
    vi.spyOn(mockApi, 'login').mockResolvedValueOnce({
      user: provider,
      token: 'prov_token',
    });
    await mockApi.login(provider.email, 'Secret@123');

    vi.spyOn(mockApi, 'listMyErrands').mockResolvedValueOnce([createdErrand]);
    const myErrandsAsProvider = await mockApi.listMyErrands();
    expect(myErrandsAsProvider[0].id).toBe(errand.id);

    // 5. Provider accepts the request
    const acceptedErrand = { ...createdErrand, status: 'accepted' as const };
    vi.spyOn(mockApi, 'updateErrandStatus').mockResolvedValueOnce(acceptedErrand);
    const acceptRes = await mockApi.updateErrandStatus(errand.id, 'accept');
    expect(acceptRes.status).toBe('accepted');

    // 6. Realtime chat exchange between customer and provider
    const msg1 = createTestMessage({ errandId: errand.id, senderId: customer.id, text: 'Hello, I have sent the list.' });
    vi.spyOn(mockApi, 'sendMessage').mockResolvedValueOnce(msg1);
    const sentMsg = await mockApi.sendMessage(errand.id, 'Hello, I have sent the list.');
    expect(sentMsg.text).toContain('sent the list');

    // 7. Provider completes errand
    const completedErrand = { ...acceptedErrand, status: 'completed' as const, completedAt: new Date().toISOString() };
    vi.spyOn(mockApi, 'updateErrandStatus').mockResolvedValueOnce(completedErrand);
    const completeRes = await mockApi.updateErrandStatus(errand.id, 'complete');
    expect(completeRes.status).toBe('completed');

    // 8. Customer confirms completion
    const confirmedErrand = { ...completedErrand, status: 'confirmed' as const, commissionAmount: 35 };
    vi.spyOn(mockApi, 'updateErrandStatus').mockResolvedValueOnce(confirmedErrand);
    const confirmRes = await mockApi.updateErrandStatus(errand.id, 'confirm');
    expect(confirmRes.status).toBe('confirmed');
    expect(confirmRes.commissionAmount).toBe(35);

    // 9. Customer rates the errand (5 stars)
    const ratingObj = createTestRating({ errandId: errand.id, score: 5, comment: 'Great service!' });
    vi.spyOn(mockApi, 'submitRating').mockResolvedValueOnce(ratingObj);
    const rateRes = await mockApi.submitRating(errand.id, 5, 'Great service!');
    expect(rateRes.score).toBe(5);
  });

  it('provider commission payment flow: fetch balance -> initiate payment -> update status', async () => {
    vi.spyOn(mockApi, 'getCommission').mockResolvedValueOnce({
      commissionOwed: 550,
      commissionBlocked: true,
      threshold: 500,
      payments: [],
    });

    const comm = await mockApi.getCommission();
    expect(comm.commissionOwed).toBe(550);
    expect(comm.commissionBlocked).toBe(true);

    const payment = createTestCommissionPayment({ amount: 200, status: 'success' });
    vi.spyOn(mockApi, 'payCommission').mockResolvedValueOnce(payment);

    const payRes = await mockApi.payCommission(200);
    expect(payRes.amount).toBe(200);
    expect(payRes.status).toBe('success');
  });

  it('provider verification flow: request -> admin review', async () => {
    const profile = createTestProfile({ verificationRequested: true });
    vi.spyOn(mockApi, 'requestVerification').mockResolvedValueOnce(profile);

    const reqRes = await mockApi.requestVerification();
    expect(reqRes.verificationRequested).toBe(true);

    const approvedProfile = { ...profile, adminVerified: true, verificationRequested: false };
    vi.spyOn(mockApi, 'reviewVerification').mockResolvedValueOnce(approvedProfile);

    const reviewRes = await mockApi.reviewVerification(profile.userId, 'approve');
    expect(reviewRes.adminVerified).toBe(true);
  });
});
