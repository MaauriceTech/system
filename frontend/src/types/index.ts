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
  /** Runners only: where their ID check stands ('none' = not sent yet). Missing on old sessions. */
  idCheck?: IdCheckStatus;
  providerProfile?: ProviderProfile | null;
}

export type IdCheckStatus = 'none' | 'pending' | 'approved' | 'reupload' | 'rejected';
export type IdDocType = 'national_id' | 'passport';

/** The runner's own view of their ID check. */
export interface MyIdCheck {
  status: IdCheckStatus;
  idType: IdDocType | null;
  /** Only set when an admin asked for a re-upload or rejected the ID. */
  reason: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
}

export type IdQueueFilter = 'all' | 'old' | 'again' | 'flag';

export interface IdQueueQuery {
  /** 1-based. */
  page?: number;
  /** Default 20, max 50. */
  pageSize?: number;
  /** Name, email, phone or ID number. */
  q?: string;
  filter?: IdQueueFilter;
  sort?: 'old' | 'new';
}

/** One row of the admin ID queue: no photos, only the last 4 digits. */
export interface AdminIdCheckRow {
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  idType: IdDocType;
  idLast4: string;
  submittedAt: string;
  resubmitted: boolean;
  previousReason: string | null;
  sameNumber: boolean;
  /** Another admin has this runner open right now. */
  reviewingBy: string | null;
}

export interface AdminIdCheckPage {
  items: AdminIdCheckRow[];
  /** Rows matching the filter and search. */
  total: number;
  page: number;
  pageSize: number;
  /** The whole queue (ignores filter and search). */
  counts: Record<IdQueueFilter, number>;
  reviewedToday: number;
  oldestSubmittedAt: string | null;
}

/** One ID opened for review, with the full number and short-lived photo links. */
export interface AdminIdCheck {
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  idType: IdDocType;
  idNumber: string;
  submittedAt: string;
  resubmitted: boolean;
  previousReason: string | null;
  photos: { front: string | null; back: string | null; selfie: string | null };
  sameNumberOn: { userId: string; name: string }[];
  /** Another admin opened this runner in the last 2 minutes. */
  reviewingBy?: string | null;
}

/** approve / reupload / reject a waiting ID; reopen a rejected one (the runner may send again). */
export type IdReviewDecision = 'approve' | 'reupload' | 'reject' | 'reopen';

export type ReviewedIdFilter = 'all' | 'approved' | 'reupload' | 'rejected';

export interface ReviewedIdQuery {
  page?: number;
  pageSize?: number;
  q?: string;
  filter?: ReviewedIdFilter;
  /** Default 'new' (latest decision first). */
  sort?: 'old' | 'new';
}

/** One decided ID in the admin's "Reviewed" list (last 4 digits only, no photos). */
export interface AdminReviewedIdRow {
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  status: Exclude<IdCheckStatus, 'none' | 'pending'>;
  /** Runner who existed before ID checks: approved automatically, no photos. */
  legacy: boolean;
  idType: IdDocType | null;
  idLast4: string | null;
  reason: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
}

export interface AdminReviewedIdPage {
  items: AdminReviewedIdRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<ReviewedIdFilter, number>;
}

/** A decided ID opened read-only, with the full number and short-lived photo links. */
export interface AdminIdCheckRecord extends AdminReviewedIdRow {
  idNumber: string | null;
  photos: { front: string | null; back: string | null; selfie: string | null };
  sameNumberOn: { userId: string; name: string }[];
}

export interface IdCheckSubmission {
  idType: IdDocType;
  idNumber: string;
  front: Blob;
  back?: Blob | null;
  selfie: Blob;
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
  /** Admin user list only: hidden from customers by strikes (3 strikes = 7 days, or waiting for review). */
  strikePaused?: boolean;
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
  /** Pending request whose runner can't take new errands right now (reason not shown to customers). */
  providerPaused?: boolean;
  /** Confirmed errands: last moment a problem can be reported (7 days after confirmation). */
  reportOpenUntil?: string | null;
  responseDueAt?: string;
  /** A: when the runner accepted, and the time they must tap Start by. */
  acceptedAt?: string | null;
  startDueAt?: string | null;
  startOverdue?: boolean;
  /** G / C: cancelling (customer) or handing back (runner) right now is free. */
  cancelIsFree?: boolean;
  handbackIsFree?: boolean;
  /** Who ended a cancelled/declined errand and why. */
  endedBy?: 'customer' | 'provider' | 'admin' | 'system' | null;
  endedReason?: string | null;
  /** B: when the runner tapped Start, and when the customer's Get help button opens (3 h later). */
  startedAt?: string | null;
  helpAvailableAt?: string | null;
  canGetHelp?: boolean;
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
  /** B: opened from Get help on an errand that is taking too long. */
  urgent?: boolean;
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
  /** H: 'customer' when a runner reported the customer. */
  againstRole?: 'provider' | 'customer';
  category?: string | null;
  customer?: { id: string; name: string };
  /** Admin review target (48 h after the report). */
  reviewDueAt?: string;
  /** Admin only: how serious an upheld runner report was judged. */
  severity?: ReportSeverity | null;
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
  | 'payment_failed'
  | 'verification_requested'
  | 'errand_reported'
  | 'support_ticket_created'
  | 'support_ticket_reply'
  | 'start_reminder'
  | 'start_overdue'
  | 'errand_handed_back'
  | 'errand_cancelled'
  | 'runner_unavailable'
  | 'auto_offline'
  | 'commission_reminder'
  | 'conduct_warning'
  | 'conduct_review'
  | 'errand_help_requested'
  | 'strike_added'
  | 'strike_removed'
  | 'report_decided'
  | 'id_check_submitted'
  | 'id_check_approved'
  | 'id_check_reupload'
  | 'id_check_rejected';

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
  | 'PAYLOAD_TOO_LARGE'
  | 'INVALID_CREDENTIALS'
  | 'ACCOUNT_SUSPENDED'
  | 'ALREADY_REGISTERED'
  | 'INVALID_TRANSITION'
  | 'DUPLICATE_REQUEST'
  | 'PROVIDER_NO_LONGER_AVAILABLE'
  | 'NOT_ELIGIBLE_FOR_EXPRESS'
  | 'COMMISSION_LIMIT_REACHED'
  | 'REQUEST_EXPIRED'
  | 'REPORT_WINDOW_CLOSED'
  | 'EXPRESS_BLOCKED'
  | 'LISTING_PAUSED'
  | 'PAYMENT_EXCEEDS_BALANCE'
  | 'RATE_LIMITED';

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

/** Last 7 days vs the 7 days before (rolling window). */
export interface RollingPair {
  current: number;
  previous: number;
}

export interface ProviderStats {
  /** Last 7 days vs the 7 before: errands accepted and net kept (drives the KPI arrows). */
  rolling7?: { accepted: RollingPair; kept: RollingPair };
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
  /** Trend window the weekly series cover. */
  range?: StatsRange;
  /** All-time count of this provider's errands per lifecycle status. */
  errandsByStatus?: { status: ErrandStatus; count: number }[];
  /** All-time count of this provider's errands per area, split by outcome group. */
  errandsByArea?: GroupedVolume<{ area: Area }>[];
  /** All-time count of this provider's errands per service type, split by outcome group. */
  errandsByService?: GroupedVolume<{ serviceType: ServiceType }>[];
  /** Gross fee, commission and net kept per confirmation week. */
  weeklyEarningsBreakdown?: WeeklyEarningsPoint[];
  /** Commission accrued vs settled per week. */
  weeklyCommission?: WeeklyCommissionPoint[];
  weeklyRatings?: WeeklyRatingPoint[];
  /** F: requests answered in time over the last 30 days. */
  responseRate?: { answered: number; received: number; rate: number | null };
}

/** Outcome groups used by the dashboards: still moving / confirmed / rejected-or-cancelled. */
export type StatusGroup = 'open' | 'done' | 'closed';

export interface StatsRange {
  weeks: number;
  from: string;
  to: string;
}

export type GroupedVolume<K> = K & {
  count: number;
  open?: number;
  done?: number;
  closed?: number;
};

export interface WeeklyVolumePoint {
  weekLabel: string;
  weekStart?: string;
  count: number;
  open: number;
  done: number;
  closed: number;
}

export interface WeeklyCommissionPoint {
  weekLabel: string;
  weekStart?: string;
  /** Commission accrued on errands confirmed that week. */
  amount: number;
  /** Commission settled through M-Pesa that week. */
  settled?: number;
}

export interface WeeklyRatingPoint {
  weekLabel: string;
  weekStart?: string;
  average: number | null;
  count: number;
}

export interface WeeklyEarningsPoint {
  weekLabel: string;
  weekStart?: string;
  gross: number;
  commission: number;
  net: number;
}

export interface ProviderRatingRow {
  userId: string;
  name: string;
  rating: number;
  ratingCount: number;
  completedCount?: number;
  serviceType?: ServiceType;
  area?: Area;
  /** F: 30-day response rate in % (null = no requests). */
  responseRate?: number | null;
}

export interface AdminStats {
  /** Last 7 days vs the 7 before: errands posted and commission accrued (drives the KPI arrows). */
  rolling7?: { errands: RollingPair; commission: RollingPair };
  totalErrands: number;
  totalProviders: number;
  totalCustomers: number;
  commissionCollected: number;
  commissionOwed: number;
  errandsByStatus: { status: ErrandStatus; count: number }[];
  errandsByService: GroupedVolume<{ serviceType: ServiceType }>[];
  errandsByArea: GroupedVolume<{ area: Area }>[];
  providerRatingDistribution: { score: number; count: number }[];
  weeklyCommission: WeeklyCommissionPoint[];
  /** Trend window the weekly series cover. */
  range?: StatsRange;
  /** Providers with at least one rating, best first. */
  providerRatings?: ProviderRatingRow[];
  /** Errands created per week, split by current outcome group. */
  weeklyErrands?: WeeklyVolumePoint[];
  /** Platform-wide average rating per week. */
  weeklyRatings?: WeeklyRatingPoint[];
}

export interface StatsQuery {
  /** Trend window in weeks: 4, 8, 12, 26 or 52 (default 8). */
  weeks?: number;
}

/** Provider strikes: 1 = warning, 2 = Express off 30 days, 3 = hidden 7 days. Each lasts 90 days. */
export interface Strike {
  id: string;
  providerId: string;
  reportId: string | null;
  errandId: string | null;
  reason: string;
  createdAt: string;
  expiresAt: string;
  removedAt: string | null;
  active: boolean;
}

export interface StrikeSummary {
  activeCount: number;
  level: 0 | 1 | 2 | 3;
  expressOffUntil: string | null;
  pausedUntil: string | null;
  /** 3 strikes: hidden until an admin clears the account, even after the 7 days. */
  reviewPending: boolean;
  /** True while hidden from customers (7-day pause running or waiting for review). */
  hidden: boolean;
  strikes: Strike[];
}

export type ReportSeverity = 'minor' | 'standard' | 'severe';

export type ErrandLifecycleAction =
  | 'accept'
  | 'reject'
  | 'start'
  | 'complete'
  | 'confirm'
  | 'cancel'
  | 'handback';

/** Extra details for a hand-back (C) or a late cancel (G). */
export interface StatusActionDetails {
  reason?: string;
  note?: string;
}

