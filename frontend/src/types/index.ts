export type Role = 'customer' | 'provider' | 'admin';
export type UserStatus = 'active' | 'suspended';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  status: UserStatus;
  avatarUrl?: string | null;
  createdAt: string;
  hasListing?: boolean;
  providerProfile?: ProviderProfile | null;
}

export type ServiceType =
  | 'Shopping'
  | 'Delivery'
  | 'Document collection'
  | 'Queueing';

export type Area =
  | 'Nyeri CBD'
  | 'Karatina'
  | 'Ruringu'
  | 'Kamakwa'
  | 'Mukurweini'
  | 'Othaya';

export interface ProviderProfile {
  userId: string;
  serviceType: ServiceType;
  area: Area;
  price: number;
  expressFee: number | null;
  avatarUrl?: string | null;
  isAvailable: boolean;
  expressEligible: boolean;
  adminVerified: boolean;
  verificationRequested: boolean;
  verificationRequestedAt: string | null;
  acceptsExpress: boolean;
  commissionOwed: number;
  commissionBlocked: boolean;
  rating: number;
  ratingCount: number;
  completedCount: number;
}

export interface ProviderCardItem {
  userId: string;
  name: string;
  phone: string;
  serviceType: ServiceType;
  area: Area;
  price: number;
  expressFee: number | null;
  applicableFee: number;
  avatarUrl?: string | null;
  isAvailable: boolean;
  expressEligible: boolean;
  acceptsExpress: boolean;
  rating: number;
  ratingCount: number;
  completedCount: number;
  adminVerified: boolean;
}

export type Urgency = 'standard' | 'scheduled' | 'express';

export type ErrandStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'in_progress'
  | 'completed'
  | 'confirmed'
  | 'cancelled';

export interface Errand {
  id: string;
  customerId: string;
  providerId: string;
  retryOf: string | null;
  serviceType: ServiceType;
  area: Area;
  urgency: Urgency;
  scheduledFor: string | null;
  description: string;
  status: ErrandStatus;
  serviceFee: number;
  commissionAmount: number | null;
  completedAt: string | null;
  autoConfirmed: boolean;
  proofUrl: string | null;
  createdAt: string;
  customer?: { id: string; name: string; avatarUrl?: string | null; phone?: string };
  provider?: { id: string; name: string; avatarUrl?: string | null; phone?: string };
  providerProfile?: { userId: string; avatarUrl?: string | null } | null;
  rating?: { score: number; comment: string | null } | null;
  canRate?: boolean;
  isUnresponsive?: boolean;
  responseDueAt?: string;
}

export interface Message {
  id: string;
  errandId: string;
  senderId: string;
  text: string;
  sentAt: string;
}

export interface Rating {
  id?: string;
  errandId: string;
  customerId: string;
  providerId: string;
  score: 1 | 2 | 3 | 4 | 5;
  comment: string | null;
  createdAt: string;
}

export interface Transaction {
  id: string;
  errandId: string;
  serviceFee: number;
  commissionAmount: number;
  providerEarnings: number;
  createdAt: string;
}

export type ReportStatus = 'open' | 'upheld' | 'dismissed';

export type SupportTicketCategory =
  | 'errand_issue'
  | 'payment_commission'
  | 'verification_account'
  | 'safety_conduct'
  | 'technical_other';

export type SupportTicketStatus = 'open' | 'in_progress' | 'resolved';

export interface SupportMessage {
  id: string;
  ticketId: string;
  senderId: string;
  senderName: string;
  senderRole: Role;
  message: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  requesterId: string;
  requesterRole: 'customer' | 'provider';
  requesterName: string;
  requesterEmail: string;
  requesterPhone: string | null;
  errandId: string | null;
  errand?: {
    id: string;
    serviceType: ServiceType;
    area: Area;
    status: string;
  } | null;
  category: SupportTicketCategory;
  subject: string;
  description: string;
  status: SupportTicketStatus;
  messageCount: number;
  lastMessageAt: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  messages?: SupportMessage[];
}

export interface Report {
  id: string;
  errandId: string;
  reporterId: string;
  reason: string;
  status: ReportStatus;
  createdAt: string;
  reviewedAt: string | null;
  errand?: {
    id: string;
    serviceType: ServiceType;
    area: Area;
  };
  provider?: {
    userId: string;
    name: string;
    rating: number;
    expressEligible: boolean;
  };
  reporter?: {
    id: string;
    name: string;
  };
}

export type PaymentStatus = 'pending' | 'success' | 'failed' | 'cancelled';

export interface CommissionPayment {
  id: string;
  providerId: string;
  providerName?: string;
  amount: number;
  phone: string;
  checkoutRequestId: string;
  status: PaymentStatus;
  mpesaReceipt: string | null;
  createdAt: string;
  completedAt: string | null;
}

export type NotificationKind =
  | 'scheduled_reminder_24h'
  | 'scheduled_reminder_1h'
  | 'request_rejected'
  | 'payment_settled'
  | 'verification_requested'
  | 'errand_reported'
  | 'support_ticket_created'
  | 'support_ticket_reply';

export interface Notification {
  id: string;
  userId: string;
  errandId?: string | null;
  kind: NotificationKind;
  message: string;
  readAt: string | null;
  createdAt: string;
}

export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_FAILED'
  | 'INVALID_CREDENTIALS'
  | 'ACCOUNT_SUSPENDED'
  | 'ALREADY_REGISTERED'
  | 'INVALID_TRANSITION'
  | 'DUPLICATE_REQUEST'
  | 'PROVIDER_NO_LONGER_AVAILABLE'
  | 'NOT_ELIGIBLE_FOR_EXPRESS'
  | 'PAYMENT_EXCEEDS_BALANCE';

export interface AppError {
  code: ErrorCode;
  message: string;
  fieldErrors?: Record<string, string>;
}

export interface AuthSession {
  user: User;
  token: string;
  confirmationRequired?: boolean;
  message?: string;
}

export interface ProviderStats {
  rating: number;
  ratingCount: number;
  completedCount: number;
  commissionOwed: number;
  commissionBlocked: boolean;
  isAvailable: boolean;
  expressEligible: boolean;
  acceptsExpress: boolean;
  adminVerified: boolean;
  verificationRequested: boolean;
  weeklyErrands: { weekLabel: string; count: number; weekStart?: string }[];
  ratingDistribution: { score: number; count: number }[];
  weeklyEarnings: { weekLabel: string; earnings: number; weekStart?: string }[];
}

export interface AdminStats {
  totalErrands: number;
  totalProviders: number;
  totalCustomers: number;
  commissionCollected: number;
  commissionOwed: number;
  errandsByStatus: { status: ErrandStatus; count: number }[];
  errandsByService: { serviceType: ServiceType; count: number }[];
  errandsByArea: { area: Area; count: number }[];
  providerRatingDistribution: { score: number; count: number }[];
  weeklyCommission: { weekLabel: string; amount: number }[];
}

export type ErrandLifecycleAction =
  | 'accept'
  | 'reject'
  | 'start'
  | 'complete'
  | 'confirm'
  | 'cancel';

