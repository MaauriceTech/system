import {
  AdminStats,
  AppError,
  Area,
  AuthSession,
  CommissionPayment,
  Errand,
  ErrandLifecycleAction,
  StatusActionDetails,
  ReportSeverity,
  Strike,
  StrikeSummary,
  ErrandStatus,
  Message,
  Notification,
  PaymentStatus,
  ProviderCardItem,
  ProviderProfile,
  ProviderStats,
  Rating,
  ProviderRatingRow,
  Report,
  Role,
  ServiceType,
  StatsQuery,
  SupportMessage,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketStatus,
  Urgency,
  User,
  UserStatus,
  AdminIdCheck,
  AdminIdCheckPage,
  AdminIdCheckRecord,
  AdminReviewedIdPage,
  IdReviewDecision,
  ReviewedIdQuery,
  IdQueueQuery,
  IdCheckStatus,
  IdCheckSubmission,
  MyIdCheck,
} from '../types';
import { useAppStore } from '../store';
import { matchAndRankProviders, MatchingRequirements } from './rules/matching';
import { calculateCommission } from './rules/commission';
import { requestDueMs } from './rules/lifecycle';
import { cancelIsFree, startState } from './rules/conduct';
import * as analytics from './rules/analytics';
import { clock } from './clock';
import { DEFAULT_API_BASE_URL } from './apiBaseUrl';

const isTestEnv =
  typeof process !== 'undefined' &&
  (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST));

function buildAvatarFormData(photo: string | File): FormData {
  const formData = new FormData();
  if (typeof photo === 'string') {
    const parts = photo.split(',');
    const mime = parts[0]?.match(/:(.*?);/)?.[1] || 'image/jpeg';
    const bin = atob(parts[1] || '');
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    formData.append('file', new Blob([arr], { type: mime }), 'avatar.jpg');
  } else {
    formData.append('file', photo);
  }
  return formData;
}

function syncUserToStore(updatedUser: User): void {
  const store = useAppStore.getState();
  const normalized: User = { ...updatedUser, phone: updatedUser.phone || '' };
  store.updateState((s) => ({
    users: s.users.some((u) => u.id === normalized.id)
      ? s.users.map((u) => (u.id === normalized.id ? { ...u, ...normalized } : u))
      : s.users,
    currentSession:
      s.currentSession?.user.id === normalized.id
        ? { ...s.currentSession, user: { ...s.currentSession.user, ...normalized } }
        : s.currentSession,
  }));
}

const CONFIGURED_API_BASE_URL =
  (typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: { VITE_API_BASE_URL?: string } }).env?.VITE_API_BASE_URL) ||
  DEFAULT_API_BASE_URL;

/**
 * Some networks block *.vercel.app. When the site is opened through another address
 * (e.g. the Cloudflare Worker mirror at *.workers.dev, which forwards /api to the API),
 * call the API on the same address so the browser never contacts vercel.app.
 */
function resolveApiBaseUrl(configured: string): string {
  if (typeof window === 'undefined' || !window.location) return configured;
  const host = window.location.hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '';
  if (isLocal || host.endsWith('.vercel.app')) return configured;
  if (!/^https:\/\/[^/]+\.vercel\.app\//.test(configured)) return configured;
  return `${window.location.origin}/api`;
}

const API_BASE_URL = resolveApiBaseUrl(CONFIGURED_API_BASE_URL);

function getStoredToken(): string | null {
  const session = useAppStore.getState().currentSession;
  return session?.token || null;
}

function createError(code: AppError['code'], message: string, fieldErrors?: Record<string, string>): AppError {
  return { code, message, fieldErrors };
}

/** Applies an immutable update to the signed-in provider's profile in test state. */
function updateTestProviderProfile(updater: (profile: ProviderProfile) => ProviderProfile): ProviderProfile {
  const store = useAppStore.getState();
  const session = store.currentSession;
  if (!session) throw createError('UNAUTHENTICATED', 'Sign in required.');
  const existing = store.profiles.find((p) => p.userId === session.user.id);
  if (!existing) throw createError('NOT_FOUND', 'Listing not found.');
  const updated = updater(existing);
  store.updateState((s) => ({
    profiles: s.profiles.map((p) => (p.userId === session.user.id ? updated : p)),
  }));
  return updated;
}

async function handleResponse<T>(res: Response, path = ''): Promise<T> {
  if (res.status === 204) {
    return undefined as unknown as T;
  }

  let body: unknown;
  const contentType = res.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    try {
      body = await res.json();
    } catch {
      body = null;
    }
  } else {
    try {
      body = await res.text();
    } catch {
      body = null;
    }
  }

  if (!res.ok) {
    const errObj = body as { error?: { code?: AppError['code']; message?: string; fields?: Record<string, string> } };
    const code =
      errObj?.error?.code ||
      (res.status === 401
        ? 'UNAUTHENTICATED'
        : res.status === 403
          ? 'FORBIDDEN'
          : res.status === 404
            ? 'NOT_FOUND'
            : res.status === 429
              ? 'RATE_LIMITED'
              : 'VALIDATION_FAILED');
    if (
      res.status === 401 &&
      !path.startsWith('/auth/login') &&
      !path.startsWith('/auth/register') &&
      !path.startsWith('/auth/forgot-password') &&
      !path.startsWith('/auth/reset-password') &&
      useAppStore.getState().currentSession?.token
    ) {
      useAppStore.getState().setSession(null);
    }
    const message =
      errObj?.error?.message ||
      (res.status === 429
        ? 'Too many requests. Please wait a moment and try again.'
        : `Request failed with status ${res.status}`);
    const fieldErrors = errObj?.error?.fields;
    throw createError(code, message, fieldErrors);
  }

  return body as T;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;
  const headers = new Headers(options.headers || {});

  const token = getStoredToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  return handleResponse<T>(response, normalizedPath);
}

/** Keeps the signed-in runner's session in step with their ID check status. */
function syncIdCheckToSession(userId: string, status: IdCheckStatus): void {
  const store = useAppStore.getState();
  const cur = store.currentSession;
  store.updateState((s) => ({
    users: s.users.map((u) => (u.id === userId ? { ...u, idCheck: status } : u)),
  }));
  if (cur && cur.user.id === userId && cur.user.idCheck !== status) {
    store.setSession({ ...cur, user: { ...cur.user, idCheck: status } });
  }
}

/** Same rules as the server: National ID 7-8 digits, passport 1-2 letters then 6-8 digits. */
export function normalizeIdNumber(raw: string): string {
  return raw.replace(/[\s-]/g, '').toUpperCase();
}
export function idNumberError(idType: 'national_id' | 'passport', idNumber: string): string | null {
  const v = normalizeIdNumber(idNumber);
  if (idType === 'passport') {
    return /^[A-Z]{1,2}\d{6,8}$/.test(v) ? null : 'Should look like AK1234567';
  }
  return /^\d{7,8}$/.test(v) ? null : 'Should be 7 or 8 digits';
}

/** Test mode: a runner with no ID check entry existed before ID checks, so counts as approved. */
function testIdCheckStatus(userId: string): IdCheckStatus {
  return useAppStore.getState().idChecks?.[userId]?.status ?? 'approved';
}

function testBlobUrl(blob: Blob | null | undefined): string | null {
  if (!blob) return null;
  try {
    return typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : 'blob:test';
  } catch {
    return 'blob:test';
  }
}

// ==========================================
// Test In-Memory State Adapter (Vitest only)
// ==========================================
const testApi = {
  async register(input: {
    name: string;
    email: string;
    phone?: string;
    password?: string;
    role: Role;
  }): Promise<AuthSession> {
    const store = useAppStore.getState();
    const existing = store.users.find((u) => u.email.toLowerCase() === input.email.toLowerCase());
    if (existing) throw createError('ALREADY_REGISTERED', 'Email already registered.');

    const user: User = {
      id: `usr_${Date.now()}`,
      name: input.name,
      email: input.email.toLowerCase(),
      phone: input.phone || '',
      role: input.role,
      status: 'active',
      createdAt: clock.nowISO(),
      ...(input.role === 'provider' ? { idCheck: 'none' as const } : {}),
    };
    const session: AuthSession = { user, token: `token_${user.id}` };
    store.updateState((s) => ({
      users: [...s.users, user],
      currentSession: session,
      ...(input.role === 'provider'
        ? {
            idChecks: {
              ...(s.idChecks || {}),
              [user.id]: {
                status: 'none' as const,
                idType: null,
                idNumber: null,
                photos: { front: null, back: null, selfie: null },
                reason: null,
                submittedAt: null,
                reviewedAt: null,
              },
            },
          }
        : {}),
    }));
    return session;
  },

  async resendConfirmation(email: string): Promise<{ sent: boolean; message: string }> {
    return {
      sent: true,
      message: `Activation link sent to ${email.trim().toLowerCase()}. Please check your inbox and spam folder.`,
    };
  },

  async forgotPassword(email: string): Promise<{ sent: boolean; message: string }> {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      throw createError('VALIDATION_FAILED', 'Please provide a valid email address.', {
        email: 'Please provide a valid email address.',
      });
    }
    return {
      sent: true,
      message: `If an account exists for ${trimmed}, we sent a password reset link. Please check your inbox and spam folder.`,
    };
  },

  async resetPassword(input: {
    password: string;
    accessToken?: string;
    tokenHash?: string;
  }): Promise<{ reset: boolean; message: string }> {
    if (!input.password || input.password.length < 8) {
      throw createError('VALIDATION_FAILED', 'Password must be at least 8 characters.', {
        password: 'Password must be at least 8 characters.',
      });
    }
    const token = input.accessToken?.trim() || input.tokenHash?.trim() || '';
    if (!token || token === 'invalid' || token === 'expired') {
      throw createError(
        'UNAUTHENTICATED',
        'This password reset link is invalid or has expired. Please request a new one.',
      );
    }
    return {
      reset: true,
      message: 'Your password has been updated. You can now sign in with your new password.',
    };
  },

  async login(email: string, _password?: string): Promise<AuthSession> {
    const store = useAppStore.getState();
    const user = store.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
    if (!user) throw createError('INVALID_CREDENTIALS', 'Invalid email or password.');
    if (user.status === 'suspended') {
      throw createError(
        'ACCOUNT_SUSPENDED',
        'Your account has been suspended. Please contact county administration.',
      );
    }
    const withCheck: User = user.role === 'provider' ? { ...user, idCheck: testIdCheckStatus(user.id) } : user;
    const session: AuthSession = { user: withCheck, token: `token_${user.id}` };
    store.setSession(session);
    return session;
  },

  async logout(): Promise<void> {
    useAppStore.getState().setSession(null);
  },

  async getSession(): Promise<AuthSession | null> {
    return useAppStore.getState().currentSession;
  },

  async listProviders(filters?: { serviceType?: ServiceType; area?: Area }): Promise<ProviderCardItem[]> {
    const store = useAppStore.getState();
    // Strikes: 3 active strikes hide the runner for 7 days.
    let profiles = store.profiles.filter((p) => !syncStrikePenalties(p.userId).hidden);
    if (filters?.serviceType) {
      profiles = profiles.filter((p) => p.serviceType === filters.serviceType);
    }
    if (filters?.area) {
      profiles = profiles.filter((p) => p.area === filters.area);
    }

    return profiles.map((p) => {
      const user = store.users.find((u) => u.id === p.userId);
      return {
        userId: p.userId,
        name: user?.name || 'Provider',
        phone: user?.phone || '',
        serviceType: p.serviceType,
        area: p.area,
        price: p.price,
        expressFee: p.expressFee,
        applicableFee: p.price,
        avatarUrl: p.avatarUrl ?? user?.avatarUrl ?? null,
        isAvailable: p.isAvailable,
        expressEligible: p.expressEligible,
        acceptsExpress: p.acceptsExpress,
        rating: p.rating,
        ratingCount: p.ratingCount,
        completedCount: p.completedCount,
        adminVerified: p.adminVerified,
      };
    });
  },

  async getProvider(userId: string): Promise<{
    profile: ProviderProfile;
    user: User;
    reviews: Array<{ rating: number; comment: string | null; customerName: string; createdAt: string }>;
    recentReviews: Array<{ rating: number; comment: string | null; customerName: string; createdAt: string }>;
  }> {
    const store = useAppStore.getState();
    const profile = store.profiles.find((p) => p.userId === userId);
    const user = store.users.find((u) => u.id === userId);
    if (!profile || !user) throw createError('NOT_FOUND', 'Provider not found.');

    const ratings = store.ratings.filter((r) => r.providerId === userId);
    const mappedReviews = ratings.map((r) => {
      const cust = store.users.find((u) => u.id === r.customerId);
      return {
        rating: r.score,
        comment: r.comment,
        customerName: cust?.name || 'Customer',
        createdAt: r.createdAt,
      };
    });
    return { profile, user, reviews: mappedReviews, recentReviews: mappedReviews };
  },

  async getMyProfile(): Promise<ProviderProfile> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    if (!session) throw createError('UNAUTHENTICATED', 'Sign in required.');
    const profile = store.profiles.find((p) => p.userId === session.user.id);
    if (!profile) throw createError('NOT_FOUND', 'Provider profile not found.');
    return profile;
  },

  async saveListing(input: {
    serviceType: ServiceType;
    area: Area;
    price: number;
    expressFee?: number | null;
    isAvailable?: boolean;
  }): Promise<ProviderProfile> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    if (!session) throw createError('UNAUTHENTICATED', 'Sign in required.');
    // Same rule as the server: no listing until the runner's ID is approved.
    const idStatus = testIdCheckStatus(session.user.id);
    if (idStatus !== 'approved') {
      throw createError(
        'FORBIDDEN',
        idStatus === 'pending'
          ? 'Your ID is still being checked. You can set up your listing once it is approved.'
          : 'Please verify your ID before setting up your listing.',
      );
    }

    const existingIdx = store.profiles.findIndex((p) => p.userId === session.user.id);
    const existing = existingIdx >= 0 ? store.profiles[existingIdx] : undefined;
    const nextAvailable = input.isAvailable ?? existing?.isAvailable ?? true;
    const updated: ProviderProfile = {
      expressEligible: false,
      adminVerified: false,
      verificationRequested: false,
      verificationRequestedAt: null,
      commissionOwed: 0,
      commissionBlocked: false,
      rating: 0,
      ratingCount: 0,
      completedCount: 0,
      ...existing,
      userId: session.user.id,
      serviceType: input.serviceType,
      area: input.area,
      price: input.price,
      expressFee: input.expressFee ?? existing?.expressFee ?? null,
      isAvailable: nextAvailable,
      acceptsExpress: nextAvailable ? (existing?.acceptsExpress ?? false) : false,
    };

    store.updateState((s) => {
      const next = [...s.profiles];
      if (existingIdx >= 0) next[existingIdx] = updated;
      else next.push(updated);
      return { profiles: next };
    });
    return updated;
  },

  async setAvailability(isAvailable: boolean): Promise<ProviderProfile> {
    return updateTestProviderProfile((profile) => ({
      ...profile,
      isAvailable,
      acceptsExpress: isAvailable ? profile.acceptsExpress : false,
    }));
  },

  async setExpressToggle(acceptsExpress: boolean): Promise<ProviderProfile> {
    return updateTestProviderProfile((profile) => {
      if (acceptsExpress && !profile.expressEligible) {
        throw createError('NOT_ELIGIBLE_FOR_EXPRESS', 'You are not currently eligible for Express errands.');
      }
      if (acceptsExpress && !profile.isAvailable) {
        throw createError(
          'PROVIDER_NO_LONGER_AVAILABLE',
          'Turn directory availability on before accepting Express requests.',
        );
      }
      return { ...profile, acceptsExpress };
    });
  },

  async requestVerification(): Promise<ProviderProfile> {
    const me = useAppStore.getState().currentSession?.user.id;
    const off = me ? syncStrikePenalties(me).expressOffUntil : null;
    if (off) {
      throw createError(
        'INVALID_TRANSITION',
        `Express is off until ${shortDay(off)} because of your strikes. It comes back by itself on that date, so there is nothing to request.`,
      );
    }
    return updateTestProviderProfile((profile) => ({
      ...profile,
      verificationRequested: true,
      verificationRequestedAt: clock.nowISO(),
    }));
  },

  async uploadMyAvatar(photo: string | File): Promise<ProviderProfile> {
    const avatarUrl =
      typeof photo === 'string' ? photo : 'data:image/jpeg;base64,mockavatar';
    return updateTestProviderProfile((profile) => ({
      ...profile,
      avatarUrl,
    }));
  },

  async deleteMyAvatar(): Promise<ProviderProfile> {
    return updateTestProviderProfile((profile) => ({
      ...profile,
      avatarUrl: null,
    }));
  },

  async uploadUserAvatar(photo: string | File): Promise<User> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    if (!session) throw createError('UNAUTHENTICATED', 'Sign in required.');
    const avatarUrl =
      typeof photo === 'string' ? photo : 'data:image/jpeg;base64,mockuseravatar';
    const updatedUser: User = { ...session.user, avatarUrl };
    syncUserToStore(updatedUser);
    return updatedUser;
  },

  async deleteUserAvatar(): Promise<User> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    if (!session) throw createError('UNAUTHENTICATED', 'Sign in required.');
    const updatedUser: User = { ...session.user, avatarUrl: null };
    syncUserToStore(updatedUser);
    return updatedUser;
  },

  async listSavedProviders(): Promise<string[]> {
    const uid = useAppStore.getState().currentSession?.user.id || 'guest';
    try {
      const raw = localStorage.getItem(`nec_saved_providers:${uid}`);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  },

  async saveProvider(providerId: string): Promise<string[]> {
    const uid = useAppStore.getState().currentSession?.user.id || 'guest';
    const current = await this.listSavedProviders();
    const next = current.includes(providerId) ? current : [providerId, ...current];
    try {
      localStorage.setItem(`nec_saved_providers:${uid}`, JSON.stringify(next));
    } catch {
      // ignore
    }
    return next;
  },

  async unsaveProvider(providerId: string): Promise<string[]> {
    const uid = useAppStore.getState().currentSession?.user.id || 'guest';
    const current = await this.listSavedProviders();
    const next = current.filter((id) => id !== providerId);
    try {
      localStorage.setItem(`nec_saved_providers:${uid}`, JSON.stringify(next));
    } catch {
      // ignore
    }
    return next;
  },

  async matchProviders(requirements: MatchingRequirements, _retryOf?: string): Promise<ProviderCardItem[]> {
    const store = useAppStore.getState();
    const pairs = store.profiles.filter((p) => !syncStrikePenalties(p.userId).hidden).map((p) => {
      const u = store.users.find((user) => user.id === p.userId) || {
        id: p.userId,
        name: 'Provider',
        email: 'provider@example.com',
        phone: '0712345678',
        role: 'provider' as const,
        status: 'active' as const,
        createdAt: clock.nowISO(),
      };
      return { user: u, profile: p };
    });
    return matchAndRankProviders(requirements, pairs);
  },

  async createErrand(input: {
    providerId: string;
    serviceType: ServiceType;
    area: Area;
    urgency: Urgency;
    scheduledFor?: string | null;
    description: string;
    retryOf?: string | null;
  }): Promise<Errand> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    if (!session) throw createError('UNAUTHENTICATED', 'Sign in required.');

    const providerUser = store.users.find((u) => u.id === input.providerId);
    const providerProfile = store.profiles.find((p) => p.userId === input.providerId);
    if (
      (providerUser && providerUser.status === 'suspended') ||
      syncStrikePenalties(input.providerId).hidden ||
      (providerProfile &&
        (!providerProfile.isAvailable ||
          providerProfile.commissionBlocked ||
          (input.urgency === 'express' &&
            !(providerProfile.expressEligible && providerProfile.acceptsExpress))))
    ) {
      throw createError(
        'PROVIDER_NO_LONGER_AVAILABLE',
        'This provider is no longer available.',
      );
    }

    const serviceFee = providerProfile
      ? input.urgency === 'express' && providerProfile.expressFee !== null
        ? providerProfile.expressFee
        : providerProfile.price
      : 350;
    const { commissionAmount } = calculateCommission(serviceFee);

    const errand: Errand = {
      id: `err_${Date.now()}`,
      customerId: session.user.id,
      providerId: input.providerId,
      retryOf: input.retryOf || null,
      serviceType: input.serviceType,
      area: input.area,
      urgency: input.urgency,
      scheduledFor: input.scheduledFor || null,
      description: input.description,
      status: 'pending',
      serviceFee,
      commissionAmount,
      completedAt: null,
      autoConfirmed: false,
      proofUrl: null,
      createdAt: clock.nowISO(),
    };

    store.updateState((s) => ({ errands: [errand, ...s.errands] }));
    return errand;
  },

  async listMyErrands(): Promise<Errand[]> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    const rows = !session
      ? store.errands
      : store.errands.filter(
          (e) => e.customerId === session.user.id || e.providerId === session.user.id,
        );
    return rows.map((e) => {
      const cu = store.users.find((u) => u.id === e.customerId);
      const pu = store.users.find((u) => u.id === e.providerId);
      const pp = store.profiles.find((p) => p.userId === e.providerId);
      const provAvatar = pp?.avatarUrl ?? pu?.avatarUrl ?? null;
      return {
        ...e,
        ...(cu && cu.avatarUrl !== undefined
          ? {
              customer: {
                id: cu.id,
                name: cu.name,
                avatarUrl: cu.avatarUrl ?? null,
                ...(e.customer?.phone || cu.phone ? { phone: e.customer?.phone || cu.phone } : {}),
              },
            }
          : {}),
        ...(pu || provAvatar !== null
          ? {
              provider: {
                id: pu?.id || e.providerId,
                name: pu?.name || e.provider?.name || 'Provider',
                avatarUrl: provAvatar,
                ...(e.provider?.phone || pu?.phone ? { phone: e.provider?.phone || pu?.phone } : {}),
              },
            }
          : {}),
      };
    });
  },

  async getErrand(id: string): Promise<{
    errand: Errand;
    customer: User;
    provider: User;
    providerProfile: ProviderProfile;
    rating?: Rating | null;
    report?: Report | null;
    chatOpen?: boolean;
    isUnresponsive?: boolean;
  }> {
    const store = useAppStore.getState();
    const errand = store.errands.find((e) => e.id === id);
    if (!errand) throw createError('NOT_FOUND', 'Errand not found.');

    const customer = store.users.find((u) => u.id === errand.customerId) || {
      id: errand.customerId,
      name: 'Customer',
      email: '',
      phone: '',
      role: 'customer' as const,
      status: 'active' as const,
      createdAt: errand.createdAt,
    };
    const provider = store.users.find((u) => u.id === errand.providerId) || {
      id: errand.providerId,
      name: 'Provider',
      email: '',
      phone: '',
      role: 'provider' as const,
      status: 'active' as const,
      createdAt: errand.createdAt,
    };
    const providerProfile = store.profiles.find((p) => p.userId === errand.providerId) || {
      userId: errand.providerId,
      serviceType: errand.serviceType,
      area: errand.area,
      price: errand.serviceFee,
      expressFee: null,
      isAvailable: true,
      expressEligible: true,
      adminVerified: true,
      verificationRequested: false,
      verificationRequestedAt: null,
      acceptsExpress: true,
      commissionOwed: 0,
      commissionBlocked: false,
      rating: 5,
      ratingCount: 1,
      completedCount: 1,
    };
    const rating = store.ratings.find((r) => r.errandId === id) || null;
    const report = store.reports.find((r) => r.errandId === id) || null;

    return {
      errand,
      customer,
      provider,
      providerProfile,
      rating,
      report,
      chatOpen: ['accepted', 'in_progress', 'completed'].includes(errand.status),
      isUnresponsive: false,
    };
  },

  async updateErrandStatus(
    id: string,
    action: ErrandLifecycleAction,
    details: StatusActionDetails = {},
  ): Promise<Errand> {
    const store = useAppStore.getState();
    const errand = store.errands.find((e) => e.id === id);
    if (!errand) throw createError('NOT_FOUND', 'Errand not found.');

    if (action === 'accept') {
      if (errand.urgency === 'express') {
        const exProf = store.profiles.find((p) => p.userId === errand.providerId);
        if (exProf && !exProf.expressEligible) {
          throw createError(
            'NOT_ELIGIBLE_FOR_EXPRESS',
            "You no longer have Express, so you can't accept Express requests. The customer can choose another runner.",
          );
        }
      }
      if (errand.status === 'pending' && Date.now() >= requestDueMs(errand)) {
        throw createError(
          'REQUEST_EXPIRED',
          'This request timed out before it was accepted. The customer can now choose another runner.',
        );
      }
      const sk = errand.providerId ? syncStrikePenalties(errand.providerId) : null;
      if (sk?.hidden) {
        throw createError(
          'LISTING_PAUSED',
          sk.pausedUntil
            ? `Your listing is paused until ${shortDay(sk.pausedUntil)} because of 3 strikes${sk.reviewPending ? ', and then until the Nyeri team has reviewed your account' : ''}. Errands you already accepted can still be finished.`
            : 'Your listing is hidden until the Nyeri team finishes reviewing your account (3 strikes). Errands you already accepted can still be finished.',
        );
      }
      const prof = store.profiles.find((p) => p.userId === errand.providerId);
      if (prof && (prof.commissionBlocked || (prof.commissionOwed ?? 0) >= 500)) {
        throw createError(
          'COMMISSION_LIMIT_REACHED',
          `You owe KES ${prof.commissionOwed} in commission. Settle it to accept new errands. Errands you already accepted can still be finished.`,
        );
      }
    }

    if (action === 'handback' && !details.reason) {
      throw createError('VALIDATION_FAILED', 'Please choose a reason for handing this errand back.');
    }
    if (action === 'cancel' && errand.status === 'accepted' && !cancelIsFree(errand) && !details.reason) {
      throw createError(
        'VALIDATION_FAILED',
        'Your runner has already set off for this errand. Please tell them why you are cancelling.',
      );
    }

    const nextStatusMap: Record<ErrandLifecycleAction, Errand['status']> = {
      accept: 'accepted',
      reject: 'rejected',
      start: 'in_progress',
      complete: 'completed',
      confirm: 'confirmed',
      cancel: 'cancelled',
      handback: 'cancelled',
    };
    const runnerLate = action === 'cancel' && startState(errand).overdue;
    errand.status = nextStatusMap[action];
    if (action === 'accept') errand.acceptedAt = clock.nowISO();
    if (action === 'handback') {
      errand.endedBy = 'provider';
      errand.endedReason = details.reason ?? 'other';
    }
    if (action === 'cancel') {
      errand.endedBy = 'customer';
      errand.endedReason = runnerLate ? 'runner_late' : (details.reason ?? null);
    }
    if (action === 'start') errand.startedAt = clock.nowISO();
    if (action === 'complete') errand.completedAt = clock.nowISO();
    store.updateState((s) => ({ errands: [...s.errands] }));
    return errand;
  },

  async cancelErrand(id: string): Promise<Errand> {
    return this.updateErrandStatus(id, 'cancel');
  },

  async attachProof(errandId: string, proof: string | File): Promise<Errand> {
    const store = useAppStore.getState();
    const errand = store.errands.find((e) => e.id === errandId);
    if (!errand) throw createError('NOT_FOUND', 'Errand not found.');
    errand.proofUrl = typeof proof === 'string' ? proof : 'data:image/jpeg;base64,mockproof';
    store.updateState((s) => ({ errands: [...s.errands] }));
    return errand;
  },

  async listMessages(errandId: string): Promise<Message[]> {
    const store = useAppStore.getState();
    return store.messages.filter((m) => m.errandId === errandId);
  },

  async sendMessage(errandId: string, text: string): Promise<Message> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    const msg: Message = {
      id: `msg_${Date.now()}`,
      errandId,
      senderId: session?.user.id || 'usr_anon',
      text,
      sentAt: clock.nowISO(),
    };
    store.updateState((s) => ({ messages: [...s.messages, msg] }));
    return msg;
  },

  async submitRating(errandId: string, score: number, comment?: string): Promise<Rating> {
    const store = useAppStore.getState();
    const errand = store.errands.find((e) => e.id === errandId);
    const rating: Rating = {
      id: `rat_${Date.now()}`,
      errandId,
      customerId: errand?.customerId || 'usr_cust',
      providerId: errand?.providerId || 'usr_prov',
      score: score as 1 | 2 | 3 | 4 | 5,
      comment: comment || null,
      createdAt: clock.nowISO(),
    };
    store.updateState((s) => ({ ratings: [...s.ratings, rating] }));
    return rating;
  },

  async reportErrand(errandId: string, reason: string, category?: string): Promise<Report> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    const errand = store.errands.find((e) => e.id === errandId);
    if (errand?.status === 'confirmed') {
      const confirmedAt = errand.completedAt ?? errand.createdAt;
      if (Date.now() > new Date(confirmedAt).getTime() + 7 * 86_400_000) {
        throw createError(
          'REPORT_WINDOW_CLOSED',
          'Problems can be reported up to 7 days after an errand is confirmed. Please contact support instead.',
        );
      }
    }
    const byRunner = session?.user.role === 'provider';
    const report: Report = {
      id: `rep_${Date.now()}`,
      errandId,
      reporterId: session?.user.id || 'usr_cust',
      reason,
      status: 'open',
      createdAt: clock.nowISO(),
      reviewedAt: null,
      againstRole: byRunner ? 'customer' : 'provider',
      category: category ?? null,
      reviewDueAt: new Date(Date.now() + 48 * 3_600_000).toISOString(),
    };
    store.updateState((s) => ({ reports: [...s.reports, report] }));
    return report;
  },

  async listMyReports(): Promise<Report[]> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    if (!session) throw createError('UNAUTHENTICATED', 'Sign in required.');
    return store.reports
      .filter((r) => r.reporterId === session.user.id)
      .map(({ severity: _hidden, ...report }) => {
        void _hidden; // the reporter sees the outcome, not the penalty (same as the server)
        const errand = store.errands.find((e) => e.id === report.errandId);
        const customerUser = errand ? store.users.find((u) => u.id === errand.customerId) : null;
        const providerUser = errand ? store.users.find((u) => u.id === errand.providerId) : null;
        const providerProfile = errand
          ? store.profiles.find((p) => p.userId === errand.providerId)
          : null;
        return {
          ...report,
          ...(customerUser && !report.customer ? { customer: { id: customerUser.id, name: customerUser.name } } : {}),
          ...(errand && !report.errand
            ? { errand: { id: errand.id, serviceType: errand.serviceType, area: errand.area } }
            : {}),
          ...(errand && providerUser && !report.provider
            ? {
                provider: {
                  userId: providerUser.id,
                  name: providerUser.name,
                  rating: providerProfile?.rating ?? 0,
                  expressEligible: providerProfile?.expressEligible ?? false,
                },
              }
            : {}),
        };
      });
  },

  async listSupportTickets(status?: SupportTicketStatus): Promise<SupportTicket[]> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    if (!session) throw createError('UNAUTHENTICATED', 'Sign in required.');
    // Same order as the server: open urgent first, then open, in progress, resolved; newest first.
    const rank = (t: SupportTicket) => (t.status === 'open' ? 0 : t.status === 'in_progress' ? 1 : 2);
    return store.supportTickets
      .filter((t) => {
        if (session.user.role !== 'admin' && t.requesterId !== session.user.id) return false;
        if (status && t.status !== status) return false;
        return true;
      })
      .sort(
        (a, b) =>
          Number(!(a.urgent && a.status !== 'resolved')) - Number(!(b.urgent && b.status !== 'resolved')) ||
          rank(a) - rank(b) ||
          Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
      );
  },

  async getSupportTicket(id: string): Promise<SupportTicket> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    if (!session) throw createError('UNAUTHENTICATED', 'Sign in required.');
    const ticket = store.supportTickets.find((t) => t.id === id);
    if (!ticket) throw createError('NOT_FOUND', 'Support ticket not found.');
    if (session.user.role !== 'admin' && ticket.requesterId !== session.user.id) {
      throw createError('FORBIDDEN', 'You do not have access to this support ticket.');
    }
    return { ...ticket, messages: ticket.messages || [] };
  },

  async createSupportTicket(input: {
    category: SupportTicketCategory;
    subject: string;
    description: string;
    errandId?: string | null;
  }): Promise<SupportTicket> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    if (!session) throw createError('UNAUTHENTICATED', 'Sign in required.');
    if (session.user.role !== 'customer' && session.user.role !== 'provider') {
      throw createError('FORBIDDEN', 'Only customers and providers can open support tickets.');
    }
    const errand = input.errandId ? store.errands.find((e) => e.id === input.errandId) : null;
    if (input.errandId && !errand) {
      throw createError('NOT_FOUND', 'Linked errand not found.');
    }
    if (errand && errand.customerId !== session.user.id && errand.providerId !== session.user.id) {
      throw createError('FORBIDDEN', 'You can only link errands you are involved in.');
    }
    const nowIso = clock.nowISO();
    const ticket: SupportTicket = {
      id: `sup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      requesterId: session.user.id,
      requesterRole: session.user.role,
      requesterName: session.user.name,
      requesterEmail: session.user.email,
      requesterPhone: session.user.phone || null,
      errandId: errand ? errand.id : null,
      errand: errand
        ? { id: errand.id, serviceType: errand.serviceType, area: errand.area, status: errand.status }
        : null,
      category: input.category,
      subject: input.subject.trim(),
      description: input.description.trim(),
      status: 'open',
      messageCount: 0,
      lastMessageAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      resolvedAt: null,
      messages: [],
    };
    store.updateState((s) => ({ supportTickets: [ticket, ...s.supportTickets] }));
    return ticket;
  },

  async getMyStrikes(): Promise<StrikeSummary> {
    const session = useAppStore.getState().currentSession;
    if (!session) throw createError('UNAUTHENTICATED', 'Sign in required.');
    return syncStrikePenalties(session.user.id);
  },

  async getProviderStrikes(providerId: string): Promise<StrikeSummary> {
    return syncStrikePenalties(providerId);
  },

  async clearStrikeReview(providerId: string): Promise<StrikeSummary> {
    const store = useAppStore.getState();
    if (!store.strikeReview?.[providerId]) {
      throw createError('INVALID_TRANSITION', 'This runner is not waiting for a strike review.');
    }
    store.updateState((s) => ({ strikeReview: { ...(s.strikeReview ?? {}), [providerId]: false } }));
    const sum = syncStrikePenalties(providerId);
    testNotify(
      providerId,
      sum.pausedUntil ? 'conduct_review' : 'strike_removed',
      sum.pausedUntil
        ? `The Nyeri team has reviewed your account. Your listing comes back on ${shortDay(sum.pausedUntil)}, when the 7-day pause ends.`
        : 'The Nyeri team has reviewed your account. Your listing is visible to customers again. Welcome back.',
    );
    return sum;
  },

  async removeStrike(strikeId: string): Promise<StrikeSummary> {
    const store = useAppStore.getState();
    const s = (store.strikes ?? []).find((x) => x.id === strikeId);
    if (!s || s.removedAt) throw createError('NOT_FOUND', 'Strike not found or already removed.');
    s.removedAt = clock.nowISO();
    s.active = false;
    store.updateState((st) => ({ strikes: [...(st.strikes ?? [])] }));
    if (summarizeStrikes(s.providerId).activeCount < 3) {
      store.updateState((st) => ({ strikeReview: { ...(st.strikeReview ?? {}), [s.providerId]: false } }));
    }
    const summary = syncStrikePenalties(s.providerId);
    testNotify(
      s.providerId,
      'strike_removed',
      `A strike was removed by the Nyeri team ("${s.reason}"). You now have ${summary.activeCount} active strike${summary.activeCount === 1 ? '' : 's'}.`,
    );
    return summary;
  },

  async requestErrandHelp(errandId: string, note?: string): Promise<SupportTicket> {
    const store = useAppStore.getState();
    const errand = store.errands.find((e) => e.id === errandId);
    if (!errand) throw createError('NOT_FOUND', 'Errand not found.');
    const session = store.currentSession;
    if (!session || errand.customerId !== session.user.id) throw createError('NOT_FOUND', 'Errand not found.');
    if (errand.status !== 'in_progress') {
      throw createError('INVALID_TRANSITION', 'Get help is only for errands that are in progress.');
    }
    // Same gate as the server: 3 hours after Start, or straight away if the runner is suspended.
    const runner = store.users.find((u) => u.id === errand.providerId);
    const helpFrom = Date.parse(errand.startedAt || errand.acceptedAt || errand.createdAt);
    if (runner?.status !== 'suspended' && Date.now() < helpFrom + 3 * 3_600_000) {
      throw createError('INVALID_TRANSITION', 'Get help opens 3 hours after your runner starts. Until then, message them in Chat.');
    }
    const open = store.supportTickets.find((t) => t.errandId === errandId && t.urgent && t.status !== 'resolved');
    if (open) return open;
    const runnerName = runner?.name || 'your runner';
    const ticket = await this.createSupportTicket({
      category: 'errand_issue',
      subject: `Errand taking too long: ${errand.serviceType}`,
      description: `${errand.serviceType} errand with ${runnerName} has been in progress for a long time with no handover.${note ? ` Customer note: ${note}` : ''}`,
      errandId,
    });
    ticket.urgent = true;
    store.updateState((s) => ({ supportTickets: [...s.supportTickets] }));
    for (const a of store.users.filter((u) => u.role === 'admin')) {
      testNotify(a.id, 'support_ticket_created', `URGENT: ${session.user.name}'s errand with ${runnerName} is taking too long. Call both sides.`, errandId);
    }
    testNotify(
      errand.providerId,
      'errand_help_requested',
      `${session.user.name.split(' ')[0]} asked the Nyeri team for help because the errand is taking long. ${runnerName.split(' ')[0]}, please update them in Chat.`,
      errandId,
    );
    return ticket;
  },

  async adminCancelErrand(errandId: string, note?: string): Promise<{ id: string; status: 'cancelled' }> {
    const store = useAppStore.getState();
    const errand = store.errands.find((e) => e.id === errandId);
    if (!errand) throw createError('NOT_FOUND', 'Errand not found.');
    if (!['accepted', 'in_progress'].includes(errand.status)) {
      throw createError('INVALID_TRANSITION', 'Only accepted or in-progress errands can be cancelled here.');
    }
    void note;
    errand.status = 'cancelled';
    errand.endedBy = 'admin';
    errand.endedReason = 'admin_cancelled';
    store.supportTickets.forEach((t) => {
      if (t.errandId === errandId && t.urgent && t.status !== 'resolved') {
        t.status = 'resolved';
        t.resolvedAt = clock.nowISO();
        if (t.errand) t.errand = { ...t.errand, status: 'cancelled' };
      }
    });
    store.updateState((s) => ({ errands: [...s.errands], supportTickets: [...s.supportTickets] }));
    return { id: errandId, status: 'cancelled' };
  },

  async replySupportTicket(id: string, message: string): Promise<SupportTicket> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    if (!session) throw createError('UNAUTHENTICATED', 'Sign in required.');
    const existing = store.supportTickets.find((t) => t.id === id);
    if (!existing) throw createError('NOT_FOUND', 'Support ticket not found.');
    if (session.user.role !== 'admin' && existing.requesterId !== session.user.id) {
      throw createError('FORBIDDEN', 'You do not have access to reply to this ticket.');
    }
    if (existing.status === 'resolved') {
      throw createError('INVALID_TRANSITION', 'Resolved tickets cannot accept replies unless reopened.');
    }
    const nowIso = clock.nowISO();
    const msg: SupportMessage = {
      id: `supm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ticketId: id,
      senderId: session.user.id,
      senderName: session.user.name,
      senderRole: session.user.role,
      message: message.trim(),
      createdAt: nowIso,
    };
    const nextMessages = [...(existing.messages || []), msg];
    const updated: SupportTicket = {
      ...existing,
      status:
        session.user.role === 'admin' && existing.status === 'open'
          ? 'in_progress'
          : existing.status,
      messageCount: nextMessages.length,
      lastMessageAt: nowIso,
      updatedAt: nowIso,
      messages: nextMessages,
    };
    store.updateState((s) => ({
      supportTickets: s.supportTickets.map((t) => (t.id === id ? updated : t)),
    }));
    return updated;
  },

  async updateSupportTicketStatus(
    id: string,
    status: SupportTicketStatus,
  ): Promise<SupportTicket> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    if (!session) throw createError('UNAUTHENTICATED', 'Sign in required.');
    const existing = store.supportTickets.find((t) => t.id === id);
    if (!existing) throw createError('NOT_FOUND', 'Support ticket not found.');
    if (session.user.role !== 'admin' && existing.requesterId !== session.user.id) {
      throw createError('FORBIDDEN', 'You cannot update another user’s ticket.');
    }
    const nowIso = clock.nowISO();
    const updated: SupportTicket = {
      ...existing,
      status,
      resolvedAt: status === 'resolved' ? nowIso : null,
      updatedAt: nowIso,
    };
    store.updateState((s) => ({
      supportTickets: s.supportTickets.map((t) => (t.id === id ? updated : t)),
    }));
    return updated;
  },

  async getProviderStats(query: StatsQuery = {}): Promise<ProviderStats> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    const profile = store.profiles.find((p) => p.userId === session?.user.id) || {
      rating: 4.8,
      ratingCount: 10,
      completedCount: 12,
      commissionOwed: 200,
      commissionBlocked: false,
      isAvailable: true,
      expressEligible: true,
      acceptsExpress: true,
      adminVerified: true,
      verificationRequested: false,
    };
    return {
      rating: profile.rating,
      ratingCount: profile.ratingCount,
      completedCount: profile.completedCount,
      commissionOwed: profile.commissionOwed,
      commissionBlocked: profile.commissionBlocked,
      isAvailable: profile.isAvailable,
      expressEligible: profile.expressEligible,
      acceptsExpress: profile.acceptsExpress,
      adminVerified: profile.adminVerified,
      verificationRequested: profile.verificationRequested,
      // Same all-time 1–5 counts the backend returns; demo fallback when the store has no ratings.
      ratingDistribution: (() => {
        const mine = store.ratings.filter((r) => r.providerId === session?.user.id);
        return mine.length ? analytics.ratingDistribution(mine) : [{ score: 5, count: 8 }, { score: 4, count: 2 }];
      })(),
      ...buildProviderAnalytics(session?.user.id, query.weeks),
    };
  },

  async getCommission(): Promise<{
    commissionOwed: number;
    commissionBlocked: boolean;
    threshold: number;
    payments: CommissionPayment[];
    /** True when the on-screen M-Pesa prompt simulation is on (project demo). */
    simulation?: boolean;
  }> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    const profile = store.profiles.find((p) => p.userId === session?.user.id);
    return {
      commissionOwed: profile?.commissionOwed ?? 0,
      commissionBlocked: profile?.commissionBlocked ?? false,
      threshold: 500,
      payments: store.commissionPayments,
      simulation: false,
    };
  },

  /** Finishes a pending STK prompt from the on-screen M-Pesa simulation (test store). */
  async simulateStkPayment(
    paymentId: string,
    outcome: 'success' | 'cancelled',
  ): Promise<CommissionPayment> {
    const store = useAppStore.getState();
    const found = store.commissionPayments.find((p) => p.id === paymentId);
    if (!found) throw new Error('Payment not found.');
    if (found.status !== 'pending') return found;
    const done: CommissionPayment = {
      ...found,
      status: outcome,
      mpesaReceipt: outcome === 'success' ? 'QJSIM12345' : null,
      completedAt: clock.nowISO(),
    };
    store.updateState((s) => ({
      commissionPayments: s.commissionPayments.map((p) => (p.id === paymentId ? done : p)),
      profiles:
        outcome === 'success'
          ? s.profiles.map((p) =>
              p.userId === found.providerId
                ? { ...p, commissionOwed: Math.max(0, p.commissionOwed - found.amount) }
                : p,
            )
          : s.profiles,
    }));
    return done;
  },

  async payCommission(amount?: number, phone?: string): Promise<CommissionPayment> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    const profile = store.profiles.find((p) => p.userId === session?.user.id);
    const payAmt = amount ?? profile?.commissionOwed ?? 0;
    const targetPhone = phone?.trim() || session?.user.phone || '+254712345678';
    const payment: CommissionPayment = {
      id: `pay_${Date.now()}`,
      providerId: session?.user.id || 'usr_prov',
      amount: payAmt,
      phone: targetPhone,
      checkoutRequestId: `ws_CO_${Date.now()}`,
      status: 'success',
      mpesaReceipt: 'QWE1234567',
      createdAt: clock.nowISO(),
      completedAt: clock.nowISO(),
    };
    store.updateState((s) => ({
      commissionPayments: [payment, ...s.commissionPayments],
      profiles: s.profiles.map((p) =>
        p.userId === session?.user.id
          ? { ...p, commissionOwed: Math.max(0, p.commissionOwed - payAmt) }
          : p,
      ),
    }));
    return payment;
  },

  async listNotifications(): Promise<Notification[]> {
    return useAppStore.getState().notifications;
  },

  async markNotificationRead(id: string): Promise<void> {
    useAppStore.getState().updateState((s) => ({
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, readAt: clock.nowISO() } : n)),
    }));
  },

  async markAllNotificationsRead(): Promise<void> {
    useAppStore.getState().updateState((s) => ({
      notifications: s.notifications.map((n) => ({ ...n, readAt: clock.nowISO() })),
    }));
  },

  async listUsers(): Promise<User[]> {
    // Same extra runner fields as GET /admin/users: ID check status and strike pause.
    const store = useAppStore.getState();
    return store.users.map((u) => {
      if (u.role !== 'provider') return u;
      const prof = store.profiles.find((p) => p.userId === u.id);
      return {
        ...u,
        idCheck: testIdCheckStatus(u.id),
        hasListing: Boolean(prof),
        providerProfile: prof ? { ...prof, strikePaused: summarizeStrikes(u.id).hidden } : null,
      };
    });
  },

  async setUserStatus(id: string, status: UserStatus): Promise<User> {
    const store = useAppStore.getState();
    const user = store.users.find((u) => u.id === id);
    if (!user) throw createError('NOT_FOUND', 'User not found.');
    user.status = status;
    store.updateState((s) => ({ users: [...s.users] }));
    return user;
  },

  async listAllErrands(): Promise<Errand[]> {
    const store = useAppStore.getState();
    return store.errands.map((e) => {
      const customerUser = store.users.find((u) => u.id === e.customerId);
      const providerUser = store.users.find((u) => u.id === e.providerId);
      return {
        ...e,
        ...(e.customer || !customerUser
          ? {}
          : { customer: { id: customerUser.id, name: customerUser.name } }),
        ...(e.provider || !providerUser
          ? {}
          : { provider: { id: providerUser.id, name: providerUser.name } }),
      };
    });
  },

  async listReports(): Promise<Report[]> {
    const store = useAppStore.getState();
    return store.reports.map((report) => {
      const errand = store.errands.find((e) => e.id === report.errandId);
      const providerUser = errand ? store.users.find((u) => u.id === errand.providerId) : null;
      const providerProfile = errand
        ? store.profiles.find((p) => p.userId === errand.providerId)
        : null;
      const reporterUser = store.users.find((u) => u.id === report.reporterId);
      const customerUser = errand ? store.users.find((u) => u.id === errand.customerId) : null;
      return {
        ...report,
        ...(customerUser && !report.customer ? { customer: { id: customerUser.id, name: customerUser.name } } : {}),
        ...(errand && !report.errand
          ? {
              errand: {
                id: errand.id,
                serviceType: errand.serviceType,
                area: errand.area,
              },
            }
          : {}),
        ...(errand && providerUser && !report.provider
          ? {
              provider: {
                userId: providerUser.id,
                name: providerUser.name,
                rating: providerProfile?.rating ?? 0,
                expressEligible: providerProfile?.expressEligible ?? false,
              },
            }
          : {}),
        ...(reporterUser && !report.reporter
          ? {
              reporter: {
                id: reporterUser.id,
                name: reporterUser.name,
              },
            }
          : {}),
      };
    });
  },

  async reviewReport(id: string, outcome: 'uphold' | 'dismiss', severity?: ReportSeverity): Promise<Report> {
    const store = useAppStore.getState();
    const report = store.reports.find((r) => r.id === id);
    if (!report) throw createError('NOT_FOUND', 'Report not found.');
    const errand = store.errands.find((e) => e.id === report.errandId);
    if (outcome === 'uphold' && report.againstRole !== 'customer' && errand?.providerId) {
      applyTestReportSeverity(errand, report, severity ?? 'standard');
    }
    report.status = outcome === 'uphold' ? 'upheld' : 'dismissed';
    report.reviewedAt = clock.nowISO();
    report.severity = outcome === 'uphold' && report.againstRole !== 'customer' ? (severity ?? 'standard') : null;
    // Tell the person who filed it (same wording as the server).
    const aboutUser = errand
      ? store.users.find((u) => u.id === (report.againstRole === 'customer' ? errand.customerId : errand.providerId))
      : null;
    const about = aboutUser?.name.trim().split(/\s+/)[0] || (report.againstRole === 'customer' ? 'the customer' : 'your runner');
    testNotify(
      report.reporterId,
      'report_decided',
      outcome === 'uphold'
        ? `Your report about ${about} was reviewed and the team took action. Thank you for telling us.`
        : `Your report about ${about} was reviewed. The team didn't find enough to act on this time.`,
    );
    store.updateState((s) => ({ reports: [...s.reports] }));
    return report;
  },

  async listVerificationRequests(): Promise<{ provider: User; profile: ProviderProfile }[]> {
    const store = useAppStore.getState();
    const reqs = store.profiles.filter((p) => p.verificationRequested);
    return reqs.map((profile) => ({
      profile,
      provider: store.users.find((u) => u.id === profile.userId) || {
        id: profile.userId,
        name: 'Provider',
        email: '',
        phone: '',
        role: 'provider' as const,
        status: 'active' as const,
        createdAt: '',
      },
    }));
  },

  async reviewVerification(
    providerId: string,
    outcome: 'approve' | 'decline',
  ): Promise<ProviderProfile> {
    const store = useAppStore.getState();
    const profile = store.profiles.find((p) => p.userId === providerId);
    if (!profile) throw createError('NOT_FOUND', 'Provider not found.');
    profile.verificationRequested = false;
    if (outcome === 'approve') {
      profile.adminVerified = true;
      profile.expressEligible = !syncStrikePenalties(providerId).expressOffUntil;
    } else {
      profile.adminVerified = false;
    }
    store.updateState((s) => ({ profiles: [...s.profiles] }));
    return profile;
  },

  async getMyIdCheck(): Promise<MyIdCheck> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    if (!session) throw createError('UNAUTHENTICATED', 'Sign in required.');
    if (session.user.role !== 'provider') throw createError('FORBIDDEN', 'Only runners have an ID check.');
    const rec = store.idChecks?.[session.user.id];
    const mine: MyIdCheck = rec
      ? {
          status: rec.status,
          idType: rec.idType,
          reason: rec.status === 'reupload' || rec.status === 'rejected' ? rec.reason : null,
          submittedAt: rec.submittedAt,
          reviewedAt: rec.reviewedAt,
        }
      : { status: 'approved', idType: null, reason: null, submittedAt: null, reviewedAt: null };
    syncIdCheckToSession(session.user.id, mine.status);
    return mine;
  },

  async submitIdCheck(input: IdCheckSubmission): Promise<MyIdCheck> {
    const store = useAppStore.getState();
    const session = store.currentSession;
    if (!session) throw createError('UNAUTHENTICATED', 'Sign in required.');
    if (session.user.role !== 'provider') throw createError('FORBIDDEN', 'Only runners can send an ID.');
    const numErr = idNumberError(input.idType, input.idNumber);
    if (numErr) throw createError('VALIDATION_FAILED', 'Please check the highlighted fields.', { idNumber: numErr });
    if (!input.front || !input.selfie || (input.idType === 'national_id' && !input.back)) {
      throw createError('VALIDATION_FAILED', 'Please add every photo.');
    }
    const status = testIdCheckStatus(session.user.id);
    if (status === 'pending') throw createError('INVALID_TRANSITION', 'Your ID is already being checked.');
    if (status === 'approved') throw createError('INVALID_TRANSITION', 'Your ID is already approved.');
    if (status === 'rejected') {
      throw createError('INVALID_TRANSITION', 'Your ID was not accepted. Contact support if you think this is a mistake.');
    }
    const prev = store.idChecks?.[session.user.id];
    const now = clock.nowISO();
    const rec = {
      status: 'pending' as const,
      idType: input.idType,
      idNumber: normalizeIdNumber(input.idNumber),
      photos: {
        front: testBlobUrl(input.front),
        back: input.idType === 'passport' ? null : testBlobUrl(input.back),
        selfie: testBlobUrl(input.selfie),
      },
      // Kept so the admin can see why the last try was sent back.
      reason: prev?.reason ?? null,
      submittedAt: now,
      reviewedAt: null,
    };
    store.updateState((s) => ({ idChecks: { ...(s.idChecks || {}), [session.user.id]: rec } }));
    store.users
      .filter((u) => u.role === 'admin' && u.status === 'active')
      .forEach((a) =>
        testNotify(
          a.id,
          'id_check_submitted',
          prev?.status === 'reupload'
            ? `${session.user.name} sent their ID again for review.`
            : `${session.user.name} sent their ID for review.`,
        ),
      );
    syncIdCheckToSession(session.user.id, 'pending');
    return { status: 'pending', idType: rec.idType, reason: null, submittedAt: now, reviewedAt: null };
  },

  async listIdChecks(query: IdQueueQuery = {}): Promise<AdminIdCheckPage> {
    const store = useAppStore.getState();
    if (store.currentSession?.user.role !== 'admin') throw createError('FORBIDDEN', 'Only admins can review IDs.');
    const pageSize = Math.min(Math.max(query.pageSize ?? 20, 1), 50);
    const page = Math.max(query.page ?? 1, 1);
    const all = Object.entries(store.idChecks || {});
    const now = Date.now();
    const rows = all
      .filter(([, r]) => r.status === 'pending')
      .map(([userId, r]) => {
        const u = store.users.find((x) => x.id === userId);
        return {
          userId,
          name: u?.name || 'Runner',
          email: u?.email || '',
          phone: u?.phone || null,
          idType: r.idType || ('national_id' as const),
          idNumber: r.idNumber || '',
          idLast4: (r.idNumber || '').slice(-4),
          submittedAt: r.submittedAt || '',
          resubmitted: Boolean(r.reason),
          previousReason: r.reason,
          sameNumber: all.some(([id, o]) => id !== userId && o.idNumber && o.idNumber === r.idNumber && o.idType === r.idType),
          reviewingBy: null,
        };
      });
    const isOld = (r: { submittedAt: string }) => now - Date.parse(r.submittedAt) > 24 * 3600_000;
    const counts = {
      all: rows.length,
      old: rows.filter(isOld).length,
      again: rows.filter((r) => r.resubmitted).length,
      flag: rows.filter((r) => r.sameNumber).length,
    };
    const q = (query.q || '').trim().toLowerCase();
    const qDigits = /^[+\d\s()-]+$/.test(q) ? q.replace(/\D/g, '').replace(/^0/, '254') : '';
    const qId = normalizeIdNumber(q);
    const f = query.filter || 'all';
    const matched = rows
      .filter((r) => (f === 'old' ? isOld(r) : f === 'again' ? r.resubmitted : f === 'flag' ? r.sameNumber : true))
      .filter(
        (r) =>
          !q ||
          r.name.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q) ||
          (qId && r.idNumber.includes(qId)) ||
          (qDigits.length >= 4 && (r.phone || '').replace(/\D/g, '').replace(/^0/, '254').includes(qDigits)),
      )
      .sort((a, b) => (query.sort === 'new' ? -1 : 1) * (Date.parse(a.submittedAt) - Date.parse(b.submittedAt)));
    const today = new Date().toDateString();
    return {
      items: matched.slice((page - 1) * pageSize, page * pageSize).map(({ idNumber: _n, ...row }) => row),
      total: matched.length,
      page,
      pageSize,
      counts,
      reviewedToday: all.filter(([, r]) => r.status !== 'pending' && r.reviewedAt && new Date(r.reviewedAt).toDateString() === today)
        .length,
      oldestSubmittedAt: rows.map((r) => r.submittedAt).sort()[0] || null,
    };
  },

  async getIdCheck(userId: string): Promise<AdminIdCheck> {
    const store = useAppStore.getState();
    if (store.currentSession?.user.role !== 'admin') throw createError('FORBIDDEN', 'Only admins can review IDs.');
    const all = Object.entries(store.idChecks || {});
    const r = store.idChecks?.[userId];
    if (!r) throw createError('NOT_FOUND', 'ID check not found.');
    if (r.status !== 'pending') throw createError('INVALID_TRANSITION', 'This ID is no longer waiting for review.');
    const u = store.users.find((x) => x.id === userId);
    return {
      userId,
      name: u?.name || 'Runner',
      email: u?.email || '',
      phone: u?.phone || null,
      idType: r.idType || 'national_id',
      idNumber: r.idNumber || '',
      submittedAt: r.submittedAt || '',
      resubmitted: Boolean(r.reason),
      previousReason: r.reason,
      photos: r.photos,
      sameNumberOn: all
        .filter(([id, o]) => id !== userId && o.idNumber && o.idNumber === r.idNumber && o.idType === r.idType)
        .map(([id]) => ({ userId: id, name: store.users.find((x) => x.id === id)?.name || 'Runner' })),
      reviewingBy: null,
    };
  },

  async releaseIdCheck(_userId: string): Promise<void> {
    // Only one admin in the test store; nothing to release.
  },

  async reviewIdCheck(
    userId: string,
    decision: IdReviewDecision,
    reason?: string,
    _opts: { keepalive?: boolean } = {},
  ): Promise<MyIdCheck> {
    const store = useAppStore.getState();
    const admin = store.currentSession?.user;
    if (admin?.role !== 'admin') throw createError('FORBIDDEN', 'Only admins can review IDs.');
    const rec = store.idChecks?.[userId];
    if (!rec) throw createError('NOT_FOUND', 'ID check not found.');
    if (decision === 'reopen') {
      if (rec.status !== 'rejected') throw createError('INVALID_TRANSITION', 'Only a rejected ID can be reopened.');
    } else if (rec.status !== 'pending') {
      throw createError(
        'INVALID_TRANSITION',
        rec.status === 'approved'
          ? 'This ID was already approved.'
          : rec.status === 'rejected'
            ? 'This ID was already rejected.'
            : 'This runner was already asked to re-upload.',
      );
    }
    const why = (reason || '').trim();
    if (decision !== 'approve' && why.length < 5) {
      throw createError('VALIDATION_FAILED', 'Please check the highlighted fields.', {
        reason:
          decision === 'reject'
            ? 'Tell the runner why their ID was not accepted (at least 5 characters).'
            : 'Tell the runner what to fix (at least 5 characters).',
      });
    }
    const now = clock.nowISO();
    const status = decision === 'approve' ? ('approved' as const) : decision === 'reject' ? ('rejected' as const) : ('reupload' as const);
    const next = { ...rec, status, reason: decision === 'approve' ? rec.reason : why, reviewedAt: now, reviewedBy: admin.name };
    store.updateState((s) => ({
      idChecks: { ...(s.idChecks || {}), [userId]: next },
      users: s.users.map((u) => (u.id === userId ? { ...u, idCheck: next.status } : u)),
    }));
    testNotify(
      userId,
      status === 'approved' ? 'id_check_approved' : status === 'rejected' ? 'id_check_rejected' : 'id_check_reupload',
      status === 'approved'
        ? 'Your ID is approved. Set up your listing to start taking errands.'
        : status === 'rejected'
          ? `Your ID was not accepted: ${why}`
          : `Please send your ID again: ${why}`,
    );
    return {
      status: next.status,
      idType: next.idType,
      reason: next.status === 'approved' ? null : next.reason,
      submittedAt: next.submittedAt,
      reviewedAt: now,
    };
  },

  async listReviewedIdChecks(query: ReviewedIdQuery = {}): Promise<AdminReviewedIdPage> {
    const store = useAppStore.getState();
    if (store.currentSession?.user.role !== 'admin') throw createError('FORBIDDEN', 'Only admins can review IDs.');
    const pageSize = Math.min(Math.max(query.pageSize ?? 20, 1), 50);
    const page = Math.max(query.page ?? 1, 1);
    const rows = Object.entries(store.idChecks || {})
      .filter(([, r]) => r.status === 'approved' || r.status === 'reupload' || r.status === 'rejected')
      .map(([userId, r]) => {
        const u = store.users.find((x) => x.id === userId);
        return {
          userId,
          name: u?.name || 'Runner',
          email: u?.email || '',
          phone: u?.phone || null,
          status: r.status as 'approved' | 'reupload' | 'rejected',
          legacy: !r.submittedAt,
          idType: r.idType,
          idNumber: r.idNumber || '',
          idLast4: r.idNumber ? r.idNumber.slice(-4) : null,
          reason: r.status === 'approved' ? null : r.reason,
          submittedAt: r.submittedAt,
          reviewedAt: r.reviewedAt,
          reviewedBy: r.reviewedBy ?? null,
        };
      });
    const counts = {
      all: rows.length,
      approved: rows.filter((r) => r.status === 'approved').length,
      reupload: rows.filter((r) => r.status === 'reupload').length,
      rejected: rows.filter((r) => r.status === 'rejected').length,
    };
    const q = (query.q || '').trim().toLowerCase();
    const qDigits = /^[+\d\s()-]+$/.test(q) ? q.replace(/\D/g, '').replace(/^0/, '254') : '';
    const qId = normalizeIdNumber(q);
    const f = query.filter || 'all';
    const matched = rows
      .filter((r) => f === 'all' || r.status === f)
      .filter(
        (r) =>
          !q ||
          r.name.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q) ||
          (qId && r.idNumber.includes(qId)) ||
          (qDigits.length >= 4 && (r.phone || '').replace(/\D/g, '').replace(/^0/, '254').includes(qDigits)),
      )
      .sort((a, b) => (query.sort === 'old' ? 1 : -1) * (Date.parse(a.reviewedAt || '') - Date.parse(b.reviewedAt || '') || 0));
    return {
      items: matched.slice((page - 1) * pageSize, page * pageSize).map(({ idNumber: _n, ...row }) => row),
      total: matched.length,
      page,
      pageSize,
      counts,
    };
  },

  async getIdCheckRecord(userId: string): Promise<AdminIdCheckRecord> {
    const store = useAppStore.getState();
    if (store.currentSession?.user.role !== 'admin') throw createError('FORBIDDEN', 'Only admins can review IDs.');
    const r = store.idChecks?.[userId];
    if (!r) throw createError('NOT_FOUND', 'ID check not found.');
    if (r.status === 'pending') throw createError('INVALID_TRANSITION', 'This ID is waiting for review.');
    if (r.status === 'none') throw createError('NOT_FOUND', 'ID check not found.');
    const all = Object.entries(store.idChecks || {});
    const u = store.users.find((x) => x.id === userId);
    return {
      userId,
      name: u?.name || 'Runner',
      email: u?.email || '',
      phone: u?.phone || null,
      status: r.status,
      legacy: !r.submittedAt,
      idType: r.idType,
      idLast4: r.idNumber ? r.idNumber.slice(-4) : null,
      idNumber: r.idNumber,
      reason: r.status === 'approved' ? null : r.reason,
      submittedAt: r.submittedAt,
      reviewedAt: r.reviewedAt,
      reviewedBy: r.reviewedBy ?? null,
      photos: r.photos,
      sameNumberOn: all
        .filter(([id, o]) => id !== userId && r.idNumber && o.idNumber === r.idNumber && o.idType === r.idType)
        .map(([id]) => ({ userId: id, name: store.users.find((x) => x.id === id)?.name || 'Runner' })),
    };
  },

  async listCommissionPayments(): Promise<CommissionPayment[]> {
    return useAppStore.getState().commissionPayments;
  },

  async getAdminCommissionOverview(): Promise<{
    totalCollected: number;
    totalOwed: number;
    blockedCount: number;
    payments: CommissionPayment[];
    providersOwing: Array<{ provider: User; user: User; profile: ProviderProfile }>;
  }> {
    const store = useAppStore.getState();
    const payments = store.commissionPayments.map((p) => ({
      ...p,
      providerName: p.providerName || store.users.find((u) => u.id === p.providerId)?.name,
    }));
    const totalCollected = payments.reduce(
      (sum, p) => sum + (p.status === 'success' ? p.amount : 0),
      0,
    );
    const providersOwing = store.profiles
      .filter((p) => p.commissionOwed > 0)
      .map((profile) => {
        const user = store.users.find((u) => u.id === profile.userId) || {
          id: profile.userId,
          name: 'Provider',
          email: '',
          phone: '',
          role: 'provider' as const,
          status: 'active' as const,
          createdAt: '',
        };
        return { user, provider: user, profile };
      });
    const totalOwed = store.profiles.reduce((sum, p) => sum + p.commissionOwed, 0);
    const blockedCount = store.profiles.filter(
      (p) => p.commissionBlocked || p.commissionOwed >= 500,
    ).length;
    return { totalCollected, totalOwed, blockedCount, payments, providersOwing };
  },

  async getAdminStats(query: StatsQuery = {}): Promise<AdminStats> {
    const store = useAppStore.getState();
    const paidCommission = store.commissionPayments.reduce(
      (sum, p) => sum + (p.status === 'success' ? p.amount : 0),
      0,
    );
    const accruedCommission = store.transactions.length
      ? store.transactions.reduce((sum, t) => sum + t.commissionAmount, 0)
      : store.errands
          .filter((e) => e.status === 'confirmed')
          .reduce((sum, e) => sum + (e.commissionAmount ?? Math.floor((e.serviceFee + 5) / 10)), 0);
    const commissionCollected =
      store.commissionPayments.length > 0 ? paidCommission : accruedCommission;
    const commissionOwed = store.profiles.reduce((sum, p) => sum + p.commissionOwed, 0);
    return {
      totalErrands: store.errands.length,
      totalProviders: store.users.filter((u) => u.role === 'provider').length,
      totalCustomers: store.users.filter((u) => u.role === 'customer').length,
      commissionCollected,
      commissionOwed,
      ...buildAdminAnalytics(query.weeks),
    };
  },
};

const DAY_MS = 86_400_000;
const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' });

/** In-browser notification (same kinds and wording as the server). */
function testNotify(userId: string, kind: Notification['kind'], message: string, errandId: string | null = null) {
  const n: Notification = {
    id: `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    userId,
    errandId,
    kind,
    message,
    readAt: null,
    createdAt: clock.nowISO(),
  };
  useAppStore.getState().updateState((s) => ({ notifications: [n, ...s.notifications] }));
}

/** Runners whose Express was switched off by strikes (so it can come back on its own). */
const strikeExpressOff = new Set<string>();

/**
 * Applies the ladder to the provider profile (Express off at 2, back automatically) and
 * returns the summary. Same rules as backend strikeService.
 */
function syncStrikePenalties(providerId: string): StrikeSummary {
  const summary = summarizeStrikes(providerId);
  const store = useAppStore.getState();
  const prof = store.profiles.find((p) => p.userId === providerId);
  if (!prof) return summary;
  if (summary.expressOffUntil) {
    if (prof.expressEligible || prof.acceptsExpress || !strikeExpressOff.has(providerId)) {
      strikeExpressOff.add(providerId);
      if (prof.expressEligible || prof.acceptsExpress) {
        prof.expressEligible = false;
        prof.acceptsExpress = false;
        store.updateState((s) => ({ profiles: [...s.profiles] }));
      }
    }
  } else if (strikeExpressOff.has(providerId)) {
    strikeExpressOff.delete(providerId);
    const back = prof.adminVerified || (prof.ratingCount >= 5 && prof.rating >= 4);
    if (back !== prof.expressEligible) {
      prof.expressEligible = back;
      store.updateState((s) => ({ profiles: [...s.profiles] }));
    }
  }
  return summary;
}

/** Upheld report about a runner: Minor = warning, Standard = 1 strike, Severe = suspend. */
function applyTestReportSeverity(errand: Errand, report: Report, severity: ReportSeverity) {
  const store = useAppStore.getState();
  const providerId = errand.providerId;
  if (severity === 'minor') {
    testNotify(
      providerId,
      'conduct_warning',
      `A customer report was upheld as minor: "${report.reason}". This is a warning only, no strike.`,
      errand.id,
    );
    return;
  }
  if (severity === 'severe') {
    const user = store.users.find((u) => u.id === providerId);
    if (user) user.status = 'suspended';
    const now = clock.nowISO();
    for (const e of store.errands) {
      if (e.providerId !== providerId) continue;
      if (e.status === 'pending') Object.assign(e, { status: 'rejected', endedBy: 'admin', endedReason: 'suspended', updatedAt: now });
      else if (e.status === 'accepted') Object.assign(e, { status: 'cancelled', endedBy: 'admin', endedReason: 'suspended', updatedAt: now });
    }
    store.updateState((s) => ({ users: [...s.users], errands: [...s.errands] }));
    return;
  }
  const strike: Strike = {
    id: `stk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    providerId,
    reportId: report.id,
    errandId: errand.id,
    reason: report.reason,
    createdAt: clock.nowISO(),
    expiresAt: new Date(Date.now() + 90 * DAY_MS).toISOString(),
    removedAt: null,
    active: true,
  };
  store.updateState((s) => ({ strikes: [strike, ...(s.strikes ?? [])] }));
  if (summarizeStrikes(providerId).activeCount >= 3) {
    store.updateState((s) => ({ strikeReview: { ...(s.strikeReview ?? {}), [providerId]: true } }));
  }
  const sum = syncStrikePenalties(providerId);
  const until = (iso: string | null) => (iso ? shortDay(iso) : '');
  const msg =
    sum.level >= 3
      ? `${sum.activeCount === 3 ? 'Strike 3 of 3' : `You now have ${sum.activeCount} strikes`}: your listing is hidden for at least 7 days (until ${until(sum.pausedUntil)}) and stays hidden until the Nyeri team has reviewed your account. Errands you already accepted continue normally. Reason: ${report.reason}`
      : sum.level === 2
        ? `Strike 2 of 3: Express is off until ${until(sum.expressOffUntil)}. You're still listed for normal errands and Express comes back automatically. Reason: ${report.reason}`
        : `You have 1 strike (until ${until(strike.expiresAt)}). This is a warning only, nothing changes. Reason: ${report.reason}`;
  testNotify(providerId, 'strike_added', msg, errand.id);
  if (sum.level >= 3) {
    const name = store.users.find((u) => u.id === providerId)?.name || 'A runner';
    for (const a of store.users.filter((u) => u.role === 'admin')) {
      testNotify(a.id, 'conduct_review', `${name} has ${sum.activeCount} strikes and is hidden. Review the account: the listing stays hidden until you clear it (earliest ${until(sum.pausedUntil)}).`, errand.id);
    }
  }
}

/** In-browser equivalent of GET /api/provider/strikes (same ladder as the server). */
function summarizeStrikes(providerId: string): StrikeSummary {
  const now = Date.now();
  const strikes = (useAppStore.getState().strikes ?? [])
    .filter((s) => s.providerId === providerId)
    .map((s) => ({ ...s, active: !s.removedAt && Date.parse(s.expiresAt) > now }))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const active = strikes.filter((s) => s.active);
  const n = active.length;
  const newestAt = active[0] ? Date.parse(active[0].createdAt) : now;
  // Like the server: Express-off is set by the 2nd strike (30 days); a 3rd+ strike only extends it
  // if its 7-day pause would end later.
  const secondAt = n >= 2 ? Date.parse(active[n - 2]!.createdAt) : 0;
  const pauseEnd = n >= 3 ? newestAt + 7 * 86_400_000 : 0;
  const offEnd = n >= 2 ? Math.max(secondAt + 30 * 86_400_000, pauseEnd) : 0;
  const pausedUntil = pauseEnd > now ? new Date(pauseEnd).toISOString() : null;
  const reviewPending = Boolean(useAppStore.getState().strikeReview?.[providerId]);
  return {
    activeCount: n,
    level: Math.min(n, 3) as 0 | 1 | 2 | 3,
    expressOffUntil: offEnd > now ? new Date(offEnd).toISOString() : null,
    pausedUntil,
    reviewPending,
    hidden: Boolean(pausedUntil) || reviewPending,
    strikes,
  };
}

/** In-browser equivalent of GET /api/admin/stats breakdowns and trends, computed from the store. */
function buildAdminAnalytics(weeks = analytics.DEFAULT_STATS_WEEKS) {
  const store = useAppStore.getState();
  const weekStarts = analytics.lastNWeekStarts(clock.now(), weeks);
  const confirmed = store.errands.filter((e) => e.status === 'confirmed');
  const nameOf = (id: string) => store.users.find((u) => u.id === id)?.name || 'Provider';
  const providerRatings: ProviderRatingRow[] = store.profiles
    .filter((p) => p.ratingCount > 0)
    .map((p) => ({
      userId: p.userId,
      name: nameOf(p.userId),
      rating: p.rating,
      ratingCount: p.ratingCount,
      completedCount: p.completedCount,
      serviceType: p.serviceType,
      area: p.area,
    }));
  return {
    range: analytics.rangeOf(weekStarts),
    errandsByStatus: analytics.countByStatus(store.errands),
    errandsByService: analytics.errandsByService(store.errands),
    errandsByArea: analytics.errandsByArea(store.errands),
    providerRatingDistribution: analytics.ratingDistribution(store.ratings),
    providerRatings: analytics.rankProviders(providerRatings, Number.MAX_SAFE_INTEGER),
    weeklyCommission: analytics.weeklyCommission(weekStarts, {
      transactions: store.transactions,
      confirmedErrands: confirmed,
      payments: store.commissionPayments,
    }),
    weeklyErrands: analytics.weeklyVolume(weekStarts, store.errands),
    weeklyRatings: analytics.weeklyRatings(weekStarts, store.ratings),
    rolling7: {
      errands: analytics.rolling7(clock.now(), store.errands.map((e) => ({ at: e.createdAt, value: 1 }))),
      commission: analytics.rolling7(
        clock.now(),
        store.transactions.length
          ? store.transactions.map((t) => ({ at: t.createdAt, value: t.commissionAmount }))
          : confirmed.map((e) => ({
              at: e.completedAt || e.createdAt,
              value: e.commissionAmount ?? Math.floor((e.serviceFee + 5) / 10),
            })),
      ),
    },
  };
}

/** In-browser equivalent of the GET /api/provider/stats breakdowns and trends for one provider. */
function buildProviderAnalytics(providerId: string | undefined, weeks = analytics.DEFAULT_STATS_WEEKS) {
  const store = useAppStore.getState();
  const weekStarts = analytics.lastNWeekStarts(clock.now(), weeks);
  const mine = store.errands.filter((e) => e.providerId === providerId);
  const confirmed = mine.filter((e) => e.status === 'confirmed');
  const myErrandIds = new Set(mine.map((e) => e.id));
  const earnings = analytics.weeklyEarnings(weekStarts, confirmed);
  const taken = mine.filter((e) => ['accepted', 'in_progress', 'completed', 'confirmed'].includes(e.status));
  return {
    range: analytics.rangeOf(weekStarts),
    // Same weekly series the backend returns, so Overview and Performance always agree.
    weeklyErrands: analytics
      .weeklyVolume(weekStarts, taken)
      .map((w) => ({ weekLabel: w.weekLabel, weekStart: w.weekStart, count: w.count })),
    weeklyEarnings: earnings.map((w) => ({ weekLabel: w.weekLabel, weekStart: w.weekStart, earnings: w.net })),
    errandsByStatus: analytics.countByStatus(mine),
    errandsByArea: analytics.errandsByArea(mine),
    errandsByService: analytics.errandsByService(mine),
    weeklyEarningsBreakdown: earnings,
    weeklyCommission: analytics.weeklyCommission(weekStarts, {
      transactions: store.transactions.filter((t) => myErrandIds.has(t.errandId)),
      confirmedErrands: confirmed,
      payments: store.commissionPayments.filter((p) => p.providerId === providerId),
    }),
    weeklyRatings: analytics.weeklyRatings(
      weekStarts,
      store.ratings.filter((r) => r.providerId === providerId),
    ),
    // Same rows as the weekly series above, so the arrows match the charts.
    rolling7: {
      accepted: analytics.rolling7(clock.now(), taken.map((e) => ({ at: e.createdAt, value: 1 }))),
      kept: analytics.rolling7(
        clock.now(),
        confirmed.map((e) => ({
          at: e.completedAt || e.createdAt,
          value: e.serviceFee - (e.commissionAmount ?? Math.floor((e.serviceFee + 5) / 10)),
        })),
      ),
    },
  };
}

// ==========================================
// Production Live HTTP Client
// ==========================================
function formatWeekStartLabel(weekStart?: string, fallback = ''): string {
  if (!weekStart) return fallback;
  const d = new Date(`${weekStart}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return fallback || weekStart.slice(5);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(d);
}

type RawStatusCount = { name?: ErrandStatus; status?: ErrandStatus; count: number };
type RawGrouped<N extends string> = { name: N; count: number; open?: number; done?: number; closed?: number };
type RawWeeklyCommission = { weekStart: string; amount: number; settled?: number };
type RawWeeklyRating = { weekStart: string; average: number | null; count: number };

function statsQueryString(query: StatsQuery): string {
  return query.weeks ? `?weeks=${encodeURIComponent(String(query.weeks))}` : '';
}

function groupCounts(item: { count: number; open?: number; done?: number; closed?: number }) {
  return {
    count: item.count,
    ...(typeof item.open === 'number' ? { open: item.open } : {}),
    ...(typeof item.done === 'number' ? { done: item.done } : {}),
    ...(typeof item.closed === 'number' ? { closed: item.closed } : {}),
  };
}

function mapStatusCounts(rows: RawStatusCount[]): { status: ErrandStatus; count: number }[] {
  return rows.map((item) => ({
    status: (item.status || item.name || 'pending') as ErrandStatus,
    count: item.count,
  }));
}

function mapWeeklyCommission(rows: RawWeeklyCommission[]) {
  return rows.map((w, idx) => ({
    weekStart: w.weekStart,
    weekLabel: formatWeekStartLabel(w.weekStart, `W${idx + 1}`),
    amount: w.amount,
    ...(typeof w.settled === 'number' ? { settled: w.settled } : {}),
  }));
}

function mapWeeklyRatings(rows: RawWeeklyRating[]) {
  return rows.map((w, idx) => ({
    weekStart: w.weekStart,
    weekLabel: formatWeekStartLabel(w.weekStart, `W${idx + 1}`),
    average: w.average,
    count: w.count,
  }));
}

function syncProfileToStore(profile: ProviderProfile): void {
  const currentProfiles = useAppStore.getState().profiles;
  const idx = currentProfiles.findIndex((p) => p.userId === profile.userId);
  if (idx >= 0) {
    const updated = [...currentProfiles];
    updated[idx] = profile;
    useAppStore.getState().setProfiles(updated);
  } else {
    useAppStore.getState().setProfiles([...currentProfiles, profile]);
  }
  const currentSession = useAppStore.getState().currentSession;
  if (
    currentSession?.user.role === 'provider' &&
    currentSession.user.id === profile.userId &&
    !currentSession.user.hasListing
  ) {
    useAppStore.getState().setSession({
      ...currentSession,
      user: { ...currentSession.user, hasListing: true },
    });
  }
}

const liveApi = {
  async register(input: {
    name: string;
    email: string;
    phone?: string;
    password?: string;
    role: Role;
  }): Promise<AuthSession> {
    const res = await request<{
      user: User;
      session: { accessToken: string; refreshToken: string; expiresAt: string } | null;
      confirmationRequired?: boolean;
      message?: string;
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });

    const user: User = {
      ...res.user,
      phone: res.user.phone || '',
    };

    if (!res.session?.accessToken || res.confirmationRequired) {
      return {
        user,
        token: '',
        confirmationRequired: true,
        message:
          res.message ||
          `We sent an activation link to ${user.email}. Please check your email and click the link to activate your account.`,
      };
    }

    const session: AuthSession = {
      user,
      token: res.session.accessToken,
      confirmationRequired: false,
    };
    useAppStore.getState().setSession(session);
    return session;
  },

  async resendConfirmation(email: string): Promise<{ sent: boolean; message: string }> {
    return request<{ sent: boolean; message: string }>('/auth/resend-confirmation', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async forgotPassword(email: string): Promise<{ sent: boolean; message: string }> {
    return request<{ sent: boolean; message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async resetPassword(input: {
    password: string;
    accessToken?: string;
    tokenHash?: string;
  }): Promise<{ reset: boolean; message: string }> {
    return request<{ reset: boolean; message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async login(email: string, password?: string): Promise<AuthSession> {
    const res = await request<{
      user: User & { hasListing?: boolean };
      session: { accessToken: string; refreshToken: string; expiresAt: string };
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });

    if (res.user.role === 'provider' && res.user.hasListing) {
      try {
        const rawProfile = await request<ProviderProfile | { profile: ProviderProfile }>('/provider/profile', {
          headers: {
            Authorization: `Bearer ${res.session.accessToken}`,
          },
        });
        const profile =
          'profile' in rawProfile && rawProfile.profile ? rawProfile.profile : (rawProfile as ProviderProfile);
        if (profile) {
          syncProfileToStore(profile);
        }
      } catch {
        // ignore profile load error
      }
    }

    const session: AuthSession = {
      user: {
        ...res.user,
        phone: res.user.phone || '',
      },
      token: res.session.accessToken,
    };
    useAppStore.getState().setSession(session);

    return session;
  },

  async logout(): Promise<void> {
    try {
      await request<void>('/auth/logout', { method: 'POST' });
    } finally {
      useAppStore.getState().setSession(null);
    }
  },

  async uploadUserAvatar(photo: string | File): Promise<User> {
    const res = await request<{ user: User }>('/auth/avatar', {
      method: 'POST',
      body: buildAvatarFormData(photo),
    });
    syncUserToStore(res.user);
    return res.user;
  },

  async deleteUserAvatar(): Promise<User> {
    const res = await request<{ user: User }>('/auth/avatar', {
      method: 'DELETE',
    });
    syncUserToStore(res.user);
    return res.user;
  },

  async getSession(): Promise<AuthSession | null> {
    const current = useAppStore.getState().currentSession;
    if (!current?.token) return null;
    try {
      const res = await request<{ user: User }>('/auth/session');
      const updated: AuthSession = {
        user: { ...res.user, phone: res.user.phone || '' },
        token: current.token,
      };
      useAppStore.getState().setSession(updated);
      return updated;
    } catch {
      useAppStore.getState().setSession(null);
      return null;
    }
  },

  async listProviders(filters?: { serviceType?: ServiceType; area?: Area }): Promise<ProviderCardItem[]> {
    const params = new URLSearchParams();
    if (filters?.serviceType) params.set('serviceType', filters.serviceType);
    if (filters?.area) params.set('area', filters.area);
    const query = params.toString() ? `?${params.toString()}` : '';
    const raw = await request<Array<ProviderCardItem & { fee?: number }>>(`/providers${query}`);
    return (raw || []).map((p) => ({
      ...p,
      phone: p.phone || '',
      avatarUrl: p.avatarUrl ?? null,
      isAvailable: p.isAvailable ?? true,
      applicableFee: Number(p.applicableFee ?? p.fee ?? p.price ?? 0),
    }));
  },

  async getProvider(userId: string): Promise<{
    profile: ProviderProfile;
    user: User;
    reviews: Array<{ rating: number; comment: string | null; customerName: string; createdAt: string }>;
    recentReviews: Array<{ rating: number; comment: string | null; customerName: string; createdAt: string }>;
  }> {
    const data = await request<ProviderCardItem & {
      reviews?: Array<{ score: number; comment: string | null; customer_name?: string; customerName?: string; createdAt?: string; created_at?: string }>;
    }>(`/providers/${userId}`);

    const profile: ProviderProfile = {
      userId: data.userId,
      serviceType: data.serviceType,
      area: data.area,
      price: data.price,
      expressFee: data.expressFee,
      avatarUrl: data.avatarUrl ?? null,
      isAvailable: data.isAvailable,
      expressEligible: data.expressEligible,
      adminVerified: data.adminVerified,
      verificationRequested: false,
      verificationRequestedAt: null,
      acceptsExpress: data.acceptsExpress,
      commissionOwed: 0,
      commissionBlocked: false,
      rating: data.rating,
      ratingCount: data.ratingCount,
      completedCount: data.completedCount,
    };

    const user: User = {
      id: data.userId,
      name: data.name,
      email: '',
      phone: data.phone || '',
      role: 'provider',
      status: 'active',
      createdAt: '',
    };

    const mappedReviews = (data.reviews || []).map((r) => ({
      rating: r.score,
      comment: r.comment,
      customerName: r.customerName || r.customer_name || 'Customer',
      createdAt: r.createdAt || r.created_at || new Date().toISOString(),
    }));

    return { profile, user, reviews: mappedReviews, recentReviews: mappedReviews };
  },

  async getMyProfile(): Promise<ProviderProfile> {
    const res = await request<ProviderProfile | { profile: ProviderProfile }>('/provider/profile');
    const profile = 'profile' in res && res.profile ? res.profile : (res as ProviderProfile);
    syncProfileToStore(profile);
    return profile;
  },

  async saveListing(input: {
    serviceType: ServiceType;
    area: Area;
    price: number;
    expressFee?: number | null;
    isAvailable?: boolean;
  }): Promise<ProviderProfile> {
    const res = await request<ProviderProfile | { profile: ProviderProfile }>('/provider/listing', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    const profile = 'profile' in res && res.profile ? res.profile : (res as ProviderProfile);
    syncProfileToStore(profile);
    return profile;
  },

  async setAvailability(isAvailable: boolean): Promise<ProviderProfile> {
    const res = await request<ProviderProfile | { profile: ProviderProfile }>('/provider/availability', {
      method: 'PATCH',
      body: JSON.stringify({ isAvailable }),
    });
    const profile = 'profile' in res && res.profile ? res.profile : (res as ProviderProfile);
    syncProfileToStore(profile);
    return profile;
  },

  async setExpressToggle(acceptsExpress: boolean): Promise<ProviderProfile> {
    const res = await request<ProviderProfile | { profile: ProviderProfile }>('/provider/express', {
      method: 'PATCH',
      body: JSON.stringify({ acceptsExpress }),
    });
    const profile = 'profile' in res && res.profile ? res.profile : (res as ProviderProfile);
    syncProfileToStore(profile);
    return profile;
  },

  async requestVerification(): Promise<ProviderProfile> {
    const res = await request<ProviderProfile | { profile: ProviderProfile }>('/provider/verification-request', {
      method: 'POST',
    });
    const profile = 'profile' in res && res.profile ? res.profile : (res as ProviderProfile);
    syncProfileToStore(profile);
    return profile;
  },

  async uploadMyAvatar(photo: string | File): Promise<ProviderProfile> {
    const formData = buildAvatarFormData(photo);
    const res = await request<ProviderProfile | { profile: ProviderProfile }>('/provider/avatar', {
      method: 'POST',
      body: formData,
    });
    const profile = 'profile' in res && res.profile ? res.profile : (res as ProviderProfile);
    syncProfileToStore(profile);
    return profile;
  },

  async deleteMyAvatar(): Promise<ProviderProfile> {
    const res = await request<ProviderProfile | { profile: ProviderProfile }>('/provider/avatar', {
      method: 'DELETE',
    });
    const profile = 'profile' in res && res.profile ? res.profile : (res as ProviderProfile);
    syncProfileToStore(profile);
    return profile;
  },

  async listSavedProviders(): Promise<string[]> {
    const res = await request<{ providerIds: string[] }>('/saved-providers');
    return res.providerIds || [];
  },

  async saveProvider(providerId: string): Promise<string[]> {
    const res = await request<{ saved: boolean; providerIds: string[] }>(
      `/saved-providers/${providerId}`,
      { method: 'POST' },
    );
    return res.providerIds || [];
  },

  async unsaveProvider(providerId: string): Promise<string[]> {
    const res = await request<{ saved: boolean; providerIds: string[] }>(
      `/saved-providers/${providerId}`,
      { method: 'DELETE' },
    );
    return res.providerIds || [];
  },

  async matchProviders(
    requirements: MatchingRequirements,
    retryOfErrandId?: string,
  ): Promise<ProviderCardItem[]> {
    const raw = await request<Array<ProviderCardItem & { fee?: number }>>('/matches', {
      method: 'POST',
      body: JSON.stringify({
        serviceType: requirements.serviceType,
        area: requirements.area,
        urgency: requirements.urgency,
        scheduledFor: requirements.scheduledFor,
        retryOf: retryOfErrandId,
      }),
    });
    return (raw || []).map((m) => {
      const applicableFee = Number(
        m.applicableFee ??
          m.fee ??
          (requirements.urgency === 'express' && m.expressFee != null
            ? m.expressFee
            : m.price) ??
          0,
      );
      return {
        ...m,
        phone: m.phone || '',
        avatarUrl: m.avatarUrl ?? null,
        isAvailable: m.isAvailable ?? true,
        applicableFee,
      };
    });
  },

  async createErrand(input: {
    providerId: string;
    serviceType: ServiceType;
    area: Area;
    urgency: Urgency;
    scheduledFor?: string | null;
    description: string;
    retryOf?: string | null;
  }): Promise<Errand> {
    return request<Errand>('/errands', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async listMyErrands(): Promise<Errand[]> {
    const errands = await request<Errand[]>('/errands');
    useAppStore.getState().setErrands(errands);
    return errands;
  },

  async getErrand(id: string): Promise<{
    errand: Errand;
    customer: User;
    provider: User;
    providerProfile: ProviderProfile;
    rating?: Rating | null;
    report?: Report | null;
    chatOpen?: boolean;
    isUnresponsive?: boolean;
  }> {
    const res = await request<Errand & {
      customer?: { id: string; name: string; avatarUrl?: string | null; phone?: string };
      provider?: { id: string; name: string; avatarUrl?: string | null; phone?: string };
      providerProfile?: Partial<ProviderProfile> | null;
      rating?: { score: number; comment: string | null } | null;
      report?: Report | null;
      chatOpen?: boolean;
      isUnresponsive?: boolean;
    }>(`/errands/${id}`);

    const customer: User = {
      id: res.customer?.id || res.customerId,
      name: res.customer?.name || 'Customer',
      email: '',
      phone: res.customer?.phone || '',
      avatarUrl: res.customer?.avatarUrl ?? null,
      role: 'customer',
      status: 'active',
      createdAt: res.createdAt,
    };

    const pp = res.providerProfile;
    const providerAvatar = pp?.avatarUrl ?? res.provider?.avatarUrl ?? null;

    const provider: User = {
      id: res.provider?.id || res.providerId,
      name: res.provider?.name || 'Provider',
      email: '',
      phone: res.provider?.phone || '',
      avatarUrl: providerAvatar,
      role: 'provider',
      status: 'active',
      createdAt: res.createdAt,
    };

    const providerProfile: ProviderProfile = {
      userId: pp?.userId || res.providerId,
      serviceType: pp?.serviceType || res.serviceType,
      area: pp?.area || res.area,
      price: pp?.price ?? res.serviceFee,
      expressFee: pp?.expressFee ?? null,
      avatarUrl: providerAvatar,
      isAvailable: pp?.isAvailable ?? true,
      expressEligible: pp?.expressEligible ?? false,
      adminVerified: pp?.adminVerified ?? false,
      verificationRequested: false,
      verificationRequestedAt: null,
      acceptsExpress: pp?.acceptsExpress ?? false,
      commissionOwed: 0,
      commissionBlocked: false,
      rating: pp?.rating ?? 0,
      ratingCount: pp?.ratingCount ?? 0,
      completedCount: pp?.completedCount ?? 0,
    };

    const rating: Rating | null = res.rating
      ? {
          errandId: res.id,
          customerId: res.customerId,
          providerId: res.providerId,
          score: res.rating.score as 1 | 2 | 3 | 4 | 5,
          comment: res.rating.comment,
          createdAt: res.createdAt,
        }
      : null;

    return {
      errand: res,
      customer,
      provider,
      providerProfile,
      rating,
      report: res.report || null,
      chatOpen: res.chatOpen,
      isUnresponsive: res.isUnresponsive,
    };
  },

  async updateErrandStatus(
    id: string,
    action: ErrandLifecycleAction,
    details: StatusActionDetails = {},
  ): Promise<Errand> {
    return request<Errand>(`/errands/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ action, ...details }),
    });
  },

  async cancelErrand(id: string): Promise<Errand> {
    return this.updateErrandStatus(id, 'cancel');
  },

  async attachProof(errandId: string, proof: string | File): Promise<Errand> {
    const formData = new FormData();
    if (typeof proof === 'string') {
      if (proof.startsWith('data:')) {
        const parts = proof.split(',');
        const mime = parts[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
        const bin = atob(parts[1]);
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        const blob = new Blob([arr], { type: mime });
        formData.append('file', blob, 'proof.jpg');
      } else {
        const blob = new Blob(['sample-proof'], { type: 'image/jpeg' });
        formData.append('file', blob, 'proof.jpg');
      }
    } else {
      formData.append('file', proof);
    }

    return request<Errand>(`/errands/${errandId}/proof`, {
      method: 'POST',
      body: formData,
    });
  },

  async listMessages(errandId: string): Promise<Message[]> {
    return request<Message[]>(`/errands/${errandId}/messages`);
  },

  async sendMessage(errandId: string, text: string): Promise<Message> {
    return request<Message>(`/errands/${errandId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
  },

  async submitRating(errandId: string, score: number, comment?: string): Promise<Rating> {
    return request<Rating>(`/errands/${errandId}/rating`, {
      method: 'POST',
      body: JSON.stringify({ score, comment }),
    });
  },

  async reportErrand(errandId: string, reason: string, category?: string): Promise<Report> {
    return request<Report>(`/errands/${errandId}/report`, {
      method: 'POST',
      body: JSON.stringify(category ? { reason, category } : { reason }),
    });
  },

  async listMyReports(): Promise<Report[]> {
    return request<Report[]>('/reports/mine');
  },

  async listSupportTickets(status?: SupportTicketStatus): Promise<SupportTicket[]> {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    return request<SupportTicket[]>(`/support/tickets${query}`);
  },

  async getSupportTicket(id: string): Promise<SupportTicket> {
    return request<SupportTicket>(`/support/tickets/${id}`);
  },

  async createSupportTicket(input: {
    category: SupportTicketCategory;
    subject: string;
    description: string;
    errandId?: string | null;
  }): Promise<SupportTicket> {
    return request<SupportTicket>('/support/tickets', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async requestErrandHelp(errandId: string, note?: string): Promise<SupportTicket> {
    return request<SupportTicket>(`/errands/${errandId}/help`, {
      method: 'POST',
      body: JSON.stringify(note ? { note } : {}),
    });
  },

  async adminCancelErrand(errandId: string, note?: string): Promise<{ id: string; status: 'cancelled' }> {
    return request<{ id: string; status: 'cancelled' }>(`/admin/errands/${errandId}/cancel`, {
      method: 'POST',
      body: JSON.stringify(note ? { note } : {}),
    });
  },

  async replySupportTicket(id: string, message: string): Promise<SupportTicket> {
    return request<SupportTicket>(`/support/tickets/${id}/messages`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  },

  async updateSupportTicketStatus(
    id: string,
    status: SupportTicketStatus,
  ): Promise<SupportTicket> {
    return request<SupportTicket>(`/support/tickets/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  async getProviderStats(query: StatsQuery = {}): Promise<ProviderStats> {
    const raw = await request<{
      rating?: number;
      ratingCount?: number;
      completedCount?: number;
      commissionOwed?: number;
      commissionBlocked?: boolean;
      isAvailable?: boolean;
      expressEligible?: boolean;
      acceptsExpress?: boolean;
      adminVerified?: boolean;
      verificationRequested?: boolean;
      errandsPerWeek?: Array<{ weekStart: string; count: number }>;
      weeklyErrands?: Array<{ weekLabel: string; count: number }>;
      ratingDistribution?: Array<{ score: number; count: number }>;
      netEarningsPerWeek?: Array<{ weekStart: string; amount: number }>;
      weeklyEarnings?: Array<{ weekLabel: string; earnings: number }>;
      range?: { weeks: number; from: string; to: string };
      errandsByStatus?: RawStatusCount[];
      errandsByArea?: RawGrouped<Area>[];
      errandsByServiceType?: RawGrouped<ServiceType>[];
      earningsPerWeek?: Array<{ weekStart: string; gross: number; commission: number; net: number }>;
      commissionPerWeek?: RawWeeklyCommission[];
      ratingsPerWeek?: RawWeeklyRating[];
      responseRate?: { answered: number; received: number; rate: number | null };
      rolling7?: ProviderStats['rolling7'];
    }>(`/provider/stats${statsQueryString(query)}`);

    let profile = useAppStore.getState().profiles.find((p) => p.userId === useAppStore.getState().currentSession?.user.id);
    if (!profile) {
      try {
        const res = await request<ProviderProfile | { profile: ProviderProfile }>('/provider/profile');
        const fetched = 'profile' in res && res.profile ? res.profile : (res as ProviderProfile);
        if (fetched) {
          profile = fetched;
          syncProfileToStore(fetched);
        }
      } catch {
        // ignore
      }
    }

    const weeklyErrands = (raw.weeklyErrands || raw.errandsPerWeek || []).map((w, idx) => {
      const ws = (w as { weekStart?: string }).weekStart;
      return {
        weekStart: ws,
        weekLabel: (w as { weekLabel?: string }).weekLabel || formatWeekStartLabel(ws, `W${idx + 1}`),
        count: w.count,
      };
    });

    const weeklyEarnings = (raw.weeklyEarnings || raw.netEarningsPerWeek || []).map((w, idx) => {
      const ws = (w as { weekStart?: string }).weekStart;
      return {
        weekStart: ws,
        weekLabel: (w as { weekLabel?: string }).weekLabel || formatWeekStartLabel(ws, `W${idx + 1}`),
        earnings: (w as { earnings?: number }).earnings ?? (w as { amount?: number }).amount ?? 0,
      };
    });

    const ratingDistribution = raw.ratingDistribution || [1, 2, 3, 4, 5].map((score) => ({ score, count: 0 }));

    return {
      rating: profile?.rating ?? raw.rating ?? 0,
      ratingCount: profile?.ratingCount ?? raw.ratingCount ?? 0,
      completedCount: profile?.completedCount ?? raw.completedCount ?? 0,
      commissionOwed: profile?.commissionOwed ?? raw.commissionOwed ?? 0,
      commissionBlocked: profile?.commissionBlocked ?? raw.commissionBlocked ?? false,
      isAvailable: profile?.isAvailable ?? raw.isAvailable ?? true,
      expressEligible: profile?.expressEligible ?? raw.expressEligible ?? false,
      acceptsExpress: profile?.acceptsExpress ?? raw.acceptsExpress ?? false,
      adminVerified: profile?.adminVerified ?? raw.adminVerified ?? false,
      verificationRequested: profile?.verificationRequested ?? raw.verificationRequested ?? false,
      weeklyErrands,
      ratingDistribution,
      weeklyEarnings,
      range: raw.range,
      errandsByStatus: raw.errandsByStatus ? mapStatusCounts(raw.errandsByStatus) : undefined,
      errandsByArea: raw.errandsByArea?.map((g) => ({ area: g.name, ...groupCounts(g) })),
      errandsByService: raw.errandsByServiceType?.map((g) => ({ serviceType: g.name, ...groupCounts(g) })),
      weeklyEarningsBreakdown: raw.earningsPerWeek?.map((w, idx) => ({
        weekStart: w.weekStart,
        weekLabel: formatWeekStartLabel(w.weekStart, `W${idx + 1}`),
        gross: w.gross,
        commission: w.commission,
        net: w.net,
      })),
      weeklyCommission: raw.commissionPerWeek ? mapWeeklyCommission(raw.commissionPerWeek) : undefined,
      weeklyRatings: raw.ratingsPerWeek ? mapWeeklyRatings(raw.ratingsPerWeek) : undefined,
      responseRate: raw.responseRate,
      rolling7: raw.rolling7,
    };
  },

  async getCommission(): Promise<{
    commissionOwed: number;
    commissionBlocked: boolean;
    threshold: number;
    payments: CommissionPayment[];
    /** True when the on-screen M-Pesa prompt simulation is on (project demo). */
    simulation?: boolean;
  }> {
    const raw = await request<{
      commissionOwed: number;
      commissionBlocked: boolean;
      threshold?: number;
      blockThreshold?: number;
      payments: CommissionPayment[];
      simulation?: boolean;
    }>('/provider/commission');
    return {
      commissionOwed: raw.commissionOwed,
      commissionBlocked: raw.commissionBlocked,
      threshold: raw.threshold ?? raw.blockThreshold ?? 500,
      payments: raw.payments || [],
      simulation: Boolean(raw.simulation),
    };
  },

  /** Finishes a pending STK prompt from the on-screen M-Pesa simulation (project demo). */
  async simulateStkPayment(
    paymentId: string,
    outcome: 'success' | 'cancelled',
  ): Promise<CommissionPayment> {
    const res = await request<{ payment: CommissionPayment }>(
      `/provider/commission/payments/${encodeURIComponent(paymentId)}/simulate`,
      { method: 'POST', body: JSON.stringify({ outcome }) },
    );
    return res.payment;
  },

  async payCommission(amount?: number, phone?: string): Promise<CommissionPayment> {
    const bodyObj: { amount?: number; phone?: string } = {};
    if (amount !== undefined) bodyObj.amount = amount;
    if (phone) bodyObj.phone = phone;
    const res = await request<{ payment: CommissionPayment; daraja_response?: unknown }>(
      '/provider/commission/pay',
      {
        method: 'POST',
        body: JSON.stringify(bodyObj),
      },
    );
    return res.payment || (res as unknown as CommissionPayment);
  },

  async listNotifications(): Promise<Notification[]> {
    const notifications = await request<Notification[]>('/notifications');
    useAppStore.getState().setNotifications(notifications);
    return notifications;
  },

  async markNotificationRead(id: string): Promise<void> {
    await request<void>(`/notifications/${id}/read`, {
      method: 'POST',
    });
    const current = useAppStore.getState().notifications;
    useAppStore.getState().setNotifications(
      current.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)),
    );
  },

  async markAllNotificationsRead(): Promise<void> {
    const current = useAppStore.getState().notifications;
    await Promise.all(
      current.filter((n) => !n.readAt).map((n) => this.markNotificationRead(n.id).catch(() => {})),
    );
  },

  async listUsers(): Promise<User[]> {
    const raw = await request<
      Array<
        Omit<User, 'phone'> & {
          phone: string | null;
          providerProfile?: ProviderProfile | null;
        }
      >
    >('/admin/users');
    return (raw || []).map((u) => {
      if (u.providerProfile) {
        syncProfileToStore(u.providerProfile);
      }
      return {
        ...u,
        phone: u.phone || '',
      };
    });
  },

  async setUserStatus(id: string, status: UserStatus): Promise<User> {
    return request<User>(`/admin/users/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  async listAllErrands(): Promise<Errand[]> {
    return request<Errand[]>('/admin/errands');
  },

  async listReports(): Promise<Report[]> {
    return request<Report[]>('/admin/reports');
  },

  async reviewReport(id: string, outcome: 'uphold' | 'dismiss', severity?: ReportSeverity): Promise<Report> {
    return request<Report>(`/admin/reports/${id}/review`, {
      method: 'POST',
      body: JSON.stringify(severity ? { decision: outcome, severity } : { decision: outcome }),
    });
  },

  async getMyStrikes(): Promise<StrikeSummary> {
    return request<StrikeSummary>('/provider/strikes');
  },

  async getProviderStrikes(providerId: string): Promise<StrikeSummary> {
    return request<StrikeSummary>(`/admin/providers/${providerId}/strikes`);
  },

  async removeStrike(strikeId: string): Promise<StrikeSummary> {
    return request<StrikeSummary>(`/admin/strikes/${strikeId}/remove`, { method: 'POST' });
  },

  async clearStrikeReview(providerId: string): Promise<StrikeSummary> {
    return request<StrikeSummary>(`/admin/providers/${providerId}/strikes/clear`, { method: 'POST' });
  },

  async listVerificationRequests(): Promise<{ provider: User; profile: ProviderProfile }[]> {
    const raw = await request<
      Array<
        | { provider: User; profile: ProviderProfile }
        | {
            providerUserId: string;
            name: string;
            phone?: string | null;
            serviceType: ServiceType;
            area: Area;
            price?: number;
            expressFee?: number | null;
            rating: number;
            ratingCount: number;
            completedCount: number;
            requestedAt: string;
          }
      >
    >('/admin/verification-requests');

    return (raw || []).map((item) => {
      if ('provider' in item && 'profile' in item) {
        return { provider: item.provider, profile: item.profile };
      }
      const vr = item as {
        providerUserId: string;
        name: string;
        phone?: string | null;
        serviceType: ServiceType;
        area: Area;
        price?: number;
        expressFee?: number | null;
        rating: number;
        ratingCount: number;
        completedCount: number;
        requestedAt: string;
      };
      const provider: User = {
        id: vr.providerUserId,
        name: vr.name,
        email: '',
        phone: vr.phone || '',
        role: 'provider',
        status: 'active',
        createdAt: vr.requestedAt || '',
      };
      const profile: ProviderProfile = {
        userId: vr.providerUserId,
        serviceType: vr.serviceType,
        area: vr.area,
        price: vr.price ?? 0,
        expressFee: vr.expressFee ?? null,
        isAvailable: true,
        expressEligible: false,
        adminVerified: false,
        verificationRequested: true,
        verificationRequestedAt: vr.requestedAt,
        acceptsExpress: false,
        commissionOwed: 0,
        commissionBlocked: false,
        rating: vr.rating,
        ratingCount: vr.ratingCount,
        completedCount: vr.completedCount,
      };
      return { provider, profile };
    });
  },

  async reviewVerification(
    providerId: string,
    outcome: 'approve' | 'decline',
  ): Promise<ProviderProfile> {
    const res = await request<
      | { profile?: ProviderProfile }
      | ProviderProfile
      | {
          providerUserId: string;
          serviceType: ServiceType;
          area: Area;
          price?: number;
          expressFee?: number | null;
          rating: number;
          ratingCount: number;
          completedCount: number;
          adminVerified?: boolean;
          expressEligible?: boolean;
          verificationRequested?: boolean;
          requestedAt?: string | null;
        }
    >(`/admin/verification-requests/${providerId}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision: outcome }),
    });
    if ('profile' in res && res.profile) return res.profile;
    if ('providerUserId' in res) {
      const approved = outcome === 'approve';
      return {
        userId: res.providerUserId,
        serviceType: res.serviceType,
        area: res.area,
        price: res.price ?? 0,
        expressFee: res.expressFee ?? null,
        isAvailable: true,
        expressEligible: res.expressEligible ?? approved,
        adminVerified: res.adminVerified ?? approved,
        verificationRequested: res.verificationRequested ?? false,
        verificationRequestedAt: res.requestedAt ?? null,
        acceptsExpress: false,
        commissionOwed: 0,
        commissionBlocked: false,
        rating: res.rating,
        ratingCount: res.ratingCount,
        completedCount: res.completedCount,
      };
    }
    return res as ProviderProfile;
  },

  async getMyIdCheck(): Promise<MyIdCheck> {
    const res = await request<MyIdCheck>('/provider/id-check');
    const uid = useAppStore.getState().currentSession?.user.id;
    if (uid) syncIdCheckToSession(uid, res.status);
    return res;
  },

  async submitIdCheck(input: IdCheckSubmission): Promise<MyIdCheck> {
    const form = new FormData();
    form.append('idType', input.idType);
    form.append('idNumber', normalizeIdNumber(input.idNumber));
    form.append('front', input.front, 'front.jpg');
    if (input.idType === 'national_id' && input.back) form.append('back', input.back, 'back.jpg');
    form.append('selfie', input.selfie, 'selfie.jpg');
    const res = await request<MyIdCheck>('/provider/id-check', { method: 'POST', body: form });
    const uid = useAppStore.getState().currentSession?.user.id;
    if (uid) syncIdCheckToSession(uid, res.status);
    return res;
  },

  async listIdChecks(query: IdQueueQuery = {}): Promise<AdminIdCheckPage> {
    const qs = new URLSearchParams();
    if (query.page && query.page > 1) qs.set('page', String(query.page));
    if (query.pageSize) qs.set('pageSize', String(query.pageSize));
    if (query.q?.trim()) qs.set('q', query.q.trim());
    if (query.filter && query.filter !== 'all') qs.set('filter', query.filter);
    if (query.sort && query.sort !== 'old') qs.set('sort', query.sort);
    const tail = qs.toString();
    return request<AdminIdCheckPage>(`/admin/id-checks${tail ? `?${tail}` : ''}`);
  },

  async getIdCheck(userId: string): Promise<AdminIdCheck> {
    return request<AdminIdCheck>(`/admin/id-checks/${encodeURIComponent(userId)}`);
  },

  /** Let other admins take this runner (closing the panel). Fire-and-forget; also used on page unload. */
  async releaseIdCheck(userId: string): Promise<void> {
    await request<void>(`/admin/id-checks/${encodeURIComponent(userId)}/claim`, { method: 'DELETE', keepalive: true });
  },

  async reviewIdCheck(
    userId: string,
    decision: IdReviewDecision,
    reason?: string,
    opts: { keepalive?: boolean } = {},
  ): Promise<MyIdCheck> {
    return request<MyIdCheck>(`/admin/id-checks/${encodeURIComponent(userId)}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, reason: reason?.trim() || null }),
      keepalive: opts.keepalive,
    });
  },

  async listReviewedIdChecks(query: ReviewedIdQuery = {}): Promise<AdminReviewedIdPage> {
    const qs = new URLSearchParams();
    if (query.page && query.page > 1) qs.set('page', String(query.page));
    if (query.pageSize) qs.set('pageSize', String(query.pageSize));
    if (query.q?.trim()) qs.set('q', query.q.trim());
    if (query.filter && query.filter !== 'all') qs.set('filter', query.filter);
    if (query.sort && query.sort !== 'new') qs.set('sort', query.sort);
    const tail = qs.toString();
    return request<AdminReviewedIdPage>(`/admin/id-checks/reviewed${tail ? `?${tail}` : ''}`);
  },

  async getIdCheckRecord(userId: string): Promise<AdminIdCheckRecord> {
    return request<AdminIdCheckRecord>(`/admin/id-checks/${encodeURIComponent(userId)}/record`);
  },

  async listCommissionPayments(): Promise<CommissionPayment[]> {
    const overview = await this.getAdminCommissionOverview();
    return overview.payments;
  },

  async getAdminCommissionOverview(): Promise<{
    totalCollected: number;
    totalOwed: number;
    blockedCount: number;
    payments: CommissionPayment[];
    providersOwing: Array<{ provider: User; user: User; profile: ProviderProfile }>;
  }> {
    const res = await request<{
      payments?: Array<{
        id: string;
        provider?: { userId: string; name: string };
        providerId?: string;
        phone?: string | null;
        amount: number;
        status: PaymentStatus;
        mpesaReceipt: string | null;
        checkoutRequestId?: string | null;
        createdAt: string;
        completedAt: string | null;
      }>;
      owing?: Array<{
        userId: string;
        name: string;
        commissionOwed: number;
        commissionBlocked: boolean;
        phone?: string | null;
        serviceType?: ServiceType;
        area?: Area;
        isAvailable?: boolean;
        completedCount?: number;
      }> | number;
      collected?: number;
      blockedCount?: number;
      providersOwing?: Array<{ provider: User; profile: ProviderProfile }>;
    }>('/admin/commission-payments');

    const rawPayments = res.payments || [];
    const payments: CommissionPayment[] = rawPayments.map((p) => ({
      id: p.id,
      providerId: p.provider?.userId || p.providerId || '',
      providerName: p.provider?.name,
      amount: p.amount,
      phone: p.phone || '',
      checkoutRequestId: p.checkoutRequestId || '',
      status: p.status,
      mpesaReceipt: p.mpesaReceipt,
      createdAt: p.createdAt,
      completedAt: p.completedAt,
    }));

    const totalCollected =
      res.collected ?? payments.reduce((sum, p) => sum + (p.status === 'success' ? p.amount : 0), 0);

    const rawOwing = Array.isArray(res.owing) ? res.owing : [];
    const totalOwed = typeof res.owing === 'number'
      ? res.owing
      : rawOwing.reduce((sum, o) => sum + (Number(o.commissionOwed) || 0), 0);

    const blockedCount =
      res.blockedCount ??
      rawOwing.filter((o) => o.commissionBlocked || Number(o.commissionOwed) >= 500).length;

    const providersOwing = res.providersOwing
      ? res.providersOwing.map((item) => ({
          ...item,
          user: (item as unknown as { user?: User }).user || item.provider,
        }))
      : rawOwing.map((o) => {
          const user: User = {
            id: o.userId,
            name: o.name,
            email: '',
            phone: o.phone || '',
            role: 'provider',
            status: 'active',
            createdAt: '',
          };
          const profile: ProviderProfile = {
            userId: o.userId,
            serviceType: o.serviceType || 'Delivery',
            area: o.area || 'Nyeri CBD',
            price: 0,
            expressFee: null,
            isAvailable: o.isAvailable ?? true,
            expressEligible: false,
            adminVerified: false,
            verificationRequested: false,
            verificationRequestedAt: null,
            acceptsExpress: false,
            commissionOwed: Number(o.commissionOwed || 0),
            commissionBlocked: Boolean(o.commissionBlocked),
            rating: 0,
            ratingCount: 0,
            completedCount: o.completedCount || 0,
          };
          return { provider: user, user, profile };
        });

    return { totalCollected, totalOwed, blockedCount, payments, providersOwing };
  },

  async getAdminStats(query: StatsQuery = {}): Promise<AdminStats> {
    const raw = await request<{
      totals?: {
        errands: number;
        providers: number;
        customers?: number;
        commissionCollected: number;
        commissionOwed: number;
      };
      totalErrands?: number;
      totalProviders?: number;
      totalCustomers?: number;
      commissionCollected?: number;
      commissionOwed?: number;
      errandsByStatus?: Array<{ name?: ErrandStatus; status?: ErrandStatus; count: number }>;
      errandsByServiceType?: RawGrouped<ServiceType>[];
      errandsByService?: Array<{ serviceType: ServiceType; count: number }>;
      errandsByArea?: Array<Partial<RawGrouped<Area>> & { area?: Area; count: number }>;
      providerRatings?: ProviderRatingRow[];
      providerRatingDistribution?: Array<{ score: number; count: number }>;
      commissionPerWeek?: RawWeeklyCommission[];
      weeklyCommission?: Array<{ weekLabel: string; amount: number }>;
      range?: { weeks: number; from: string; to: string };
      errandsPerWeek?: Array<{ weekStart: string; count: number; open: number; done: number; closed: number }>;
      ratingsPerWeek?: RawWeeklyRating[];
      rolling7?: AdminStats['rolling7'];
    }>(`/admin/stats${statsQueryString(query)}`);

    const totalErrands = raw.totals?.errands ?? raw.totalErrands ?? 0;
    const totalProviders = raw.totals?.providers ?? raw.totalProviders ?? 0;
    const totalCustomers = raw.totals?.customers ?? raw.totalCustomers ?? 0;
    const commissionCollected = raw.totals?.commissionCollected ?? raw.commissionCollected ?? 0;
    const commissionOwed = raw.totals?.commissionOwed ?? raw.commissionOwed ?? 0;

    const errandsByStatus = mapStatusCounts(raw.errandsByStatus || []);

    const errandsByService = (raw.errandsByService || raw.errandsByServiceType || []).map((item) => ({
      serviceType: ((item as { serviceType?: ServiceType }).serviceType || (item as { name?: ServiceType }).name || 'Delivery') as ServiceType,
      ...groupCounts(item),
    }));

    const errandsByArea = (raw.errandsByArea || []).map((item) => ({
      area: ((item as { area?: Area }).area || (item as { name?: Area }).name || 'Nyeri CBD') as Area,
      ...groupCounts(item),
    }));

    let providerRatingDistribution = raw.providerRatingDistribution;
    if (!providerRatingDistribution) {
      const buckets: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      if (Array.isArray(raw.providerRatings)) {
        for (const pr of raw.providerRatings) {
          if (!pr.ratingCount || pr.ratingCount < 1) continue;
          const score = Math.min(5, Math.max(1, Math.round(Number(pr.rating) || 1)));
          buckets[score] = (buckets[score] || 0) + pr.ratingCount;
        }
      }
      providerRatingDistribution = [1, 2, 3, 4, 5].map((score) => ({
        score,
        count: buckets[score] ?? 0,
      }));
    }

    const weeklyCommission = raw.commissionPerWeek
      ? mapWeeklyCommission(raw.commissionPerWeek)
      : (raw.weeklyCommission || []).map((w) => ({ weekLabel: w.weekLabel, amount: w.amount }));

    return {
      totalErrands,
      totalProviders,
      totalCustomers,
      commissionCollected,
      commissionOwed,
      errandsByStatus,
      errandsByService,
      errandsByArea,
      providerRatingDistribution,
      weeklyCommission,
      range: raw.range,
      providerRatings: raw.providerRatings?.map((r) => ({ ...r, rating: Number(r.rating) || 0 })),
      weeklyErrands: raw.errandsPerWeek?.map((w, idx) => ({
        weekStart: w.weekStart,
        weekLabel: formatWeekStartLabel(w.weekStart, `W${idx + 1}`),
        count: w.count,
        open: w.open,
        done: w.done,
        closed: w.closed,
      })),
      weeklyRatings: raw.ratingsPerWeek ? mapWeeklyRatings(raw.ratingsPerWeek) : undefined,
      rolling7: raw.rolling7,
    };
  },
};

export const api = isTestEnv ? testApi : liveApi;
