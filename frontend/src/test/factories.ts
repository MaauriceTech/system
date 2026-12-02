import {
  Area,
  AuthSession,
  CommissionPayment,
  Errand,
  ErrandStatus,
  Message,
  Notification,
  ProviderCardItem,
  ProviderProfile,
  Rating,
  Report,
  ServiceType,
  SupportTicket,
  Urgency,
  User,
} from '../types';

let nextId = 1;

export function createTestUser(overrides: Partial<User> = {}): User {
  const id = overrides.id || `usr_test_${nextId++}`;
  return {
    id,
    name: overrides.name || 'Test User',
    email: overrides.email || `user${nextId}@example.com`,
    phone: overrides.phone || '+254712345678',
    role: overrides.role || 'customer',
    status: overrides.status || 'active',
    createdAt: overrides.createdAt || new Date().toISOString(),
    ...overrides,
  };
}

export function createTestProfile(overrides: Partial<ProviderProfile> = {}): ProviderProfile {
  const userId = overrides.userId || `usr_prov_${nextId++}`;
  return {
    userId,
    serviceType: overrides.serviceType || 'Delivery',
    area: overrides.area || 'Nyeri CBD',
    price: overrides.price ?? 350,
    expressFee: overrides.expressFee ?? 500,
    isAvailable: overrides.isAvailable ?? true,
    expressEligible: overrides.expressEligible ?? true,
    adminVerified: overrides.adminVerified ?? true,
    verificationRequested: overrides.verificationRequested ?? false,
    verificationRequestedAt: overrides.verificationRequestedAt ?? null,
    acceptsExpress: overrides.acceptsExpress ?? true,
    commissionOwed: overrides.commissionOwed ?? 0,
    commissionBlocked: overrides.commissionBlocked ?? false,
    rating: overrides.rating ?? 4.9,
    ratingCount: overrides.ratingCount ?? 12,
    completedCount: overrides.completedCount ?? 15,
    ...overrides,
  };
}

export function createTestProviderCard(overrides: Partial<ProviderCardItem> = {}): ProviderCardItem {
  const userId = overrides.userId || `usr_prov_${nextId++}`;
  const price = overrides.price ?? 350;
  return {
    userId,
    name: overrides.name || 'Test Provider',
    phone: overrides.phone || '+254712345678',
    serviceType: overrides.serviceType || 'Delivery',
    area: overrides.area || 'Nyeri CBD',
    price,
    expressFee: overrides.expressFee ?? 500,
    applicableFee: overrides.applicableFee ?? price,
    isAvailable: overrides.isAvailable ?? true,
    expressEligible: overrides.expressEligible ?? true,
    acceptsExpress: overrides.acceptsExpress ?? true,
    rating: overrides.rating ?? 4.9,
    ratingCount: overrides.ratingCount ?? 12,
    completedCount: overrides.completedCount ?? 15,
    adminVerified: overrides.adminVerified ?? true,
    ...overrides,
  };
}

export function createTestErrand(overrides: Partial<Errand> = {}): Errand {
  const id = overrides.id || `err_test_${nextId++}`;
  const now = new Date().toISOString();
  return {
    id,
    customerId: overrides.customerId || `usr_cust_${nextId++}`,
    providerId: overrides.providerId || `usr_prov_${nextId++}`,
    retryOf: overrides.retryOf || null,
    serviceType: (overrides.serviceType as ServiceType) || 'Delivery',
    area: (overrides.area as Area) || 'Nyeri CBD',
    urgency: (overrides.urgency as Urgency) || 'standard',
    scheduledFor: overrides.scheduledFor || null,
    description: overrides.description || 'Deliver documents across Nyeri town',
    status: (overrides.status as ErrandStatus) || 'pending',
    serviceFee: overrides.serviceFee ?? 350,
    commissionAmount: overrides.commissionAmount ?? 35,
    completedAt: overrides.completedAt || null,
    autoConfirmed: overrides.autoConfirmed ?? false,
    proofUrl: overrides.proofUrl || null,
    createdAt: overrides.createdAt || now,
    ...overrides,
  };
}

export function createTestSession(userOverrides: Partial<User> = {}): AuthSession {
  const user = createTestUser(userOverrides);
  return {
    user,
    token: `test_token_${user.id}`,
  };
}

export function createTestMessage(overrides: Partial<Message> = {}): Message {
  const id = overrides.id || `msg_test_${nextId++}`;
  return {
    id,
    errandId: overrides.errandId || 'err_test_1',
    senderId: overrides.senderId || 'usr_cust_1',
    text: overrides.text || 'Hello, I have sent the details.',
    sentAt: overrides.sentAt || new Date().toISOString(),
    ...overrides,
  };
}

export function createTestNotification(overrides: Partial<Notification> = {}): Notification {
  const id = overrides.id || `notif_test_${nextId++}`;
  return {
    id,
    userId: overrides.userId || 'usr_cust_1',
    errandId: overrides.errandId || 'err_test_1',
    kind: overrides.kind || 'scheduled_reminder_24h',
    message: overrides.message || 'Reminder for your scheduled errand tomorrow.',
    readAt: overrides.readAt || null,
    createdAt: overrides.createdAt || new Date().toISOString(),
    ...overrides,
  };
}

export function createTestRating(overrides: Partial<Rating> = {}): Rating {
  return {
    id: overrides.id || `rat_test_${nextId++}`,
    errandId: overrides.errandId || 'err_test_1',
    customerId: overrides.customerId || 'usr_cust_1',
    providerId: overrides.providerId || 'usr_prov_1',
    score: overrides.score || 5,
    comment: overrides.comment ?? 'Excellent service!',
    createdAt: overrides.createdAt || new Date().toISOString(),
    ...overrides,
  };
}

export function createTestReport(overrides: Partial<Report> = {}): Report {
  return {
    id: overrides.id || `rep_test_${nextId++}`,
    errandId: overrides.errandId || 'err_test_1',
    reporterId: overrides.reporterId || 'usr_cust_1',
    reason: overrides.reason || 'Provider did not arrive.',
    status: overrides.status || 'open',
    createdAt: overrides.createdAt || new Date().toISOString(),
    reviewedAt: overrides.reviewedAt || null,
    ...overrides,
  };
}

export function createTestSupportTicket(overrides: Partial<SupportTicket> = {}): SupportTicket {
  const now = new Date().toISOString();
  return {
    id: overrides.id || `sup_test_${nextId++}`,
    requesterId: overrides.requesterId || 'usr_cust_1',
    requesterRole: overrides.requesterRole || 'customer',
    requesterName: overrides.requesterName || 'Test Requester',
    requesterEmail: overrides.requesterEmail || 'requester@example.com',
    requesterPhone: overrides.requesterPhone ?? '+254712345678',
    errandId: overrides.errandId ?? null,
    errand: overrides.errand ?? null,
    category: overrides.category || 'errand_issue',
    subject: overrides.subject || 'Help with errand handover',
    description: overrides.description || 'Need assistance checking receipt details for my errand.',
    status: overrides.status || 'open',
    messageCount: overrides.messageCount ?? 0,
    lastMessageAt: overrides.lastMessageAt ?? null,
    createdAt: overrides.createdAt || now,
    updatedAt: overrides.updatedAt || now,
    resolvedAt: overrides.resolvedAt ?? null,
    messages: overrides.messages || [],
    ...overrides,
  };
}

export function createTestCommissionPayment(overrides: Partial<CommissionPayment> = {}): CommissionPayment {
  return {
    id: overrides.id || `pay_test_${nextId++}`,
    providerId: overrides.providerId || 'usr_prov_1',
    amount: overrides.amount ?? 350,
    phone: overrides.phone || '+254712345678',
    checkoutRequestId: overrides.checkoutRequestId || `ws_CO_${Date.now()}`,
    status: overrides.status || 'success',
    mpesaReceipt: overrides.mpesaReceipt || 'QWE1234567',
    createdAt: overrides.createdAt || new Date().toISOString(),
    completedAt: overrides.completedAt || new Date().toISOString(),
    ...overrides,
  };
}
