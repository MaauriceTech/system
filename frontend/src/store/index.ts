import { create } from 'zustand';
import {
  Strike,
  AuthSession,
  CommissionPayment,
  Errand,
  Message,
  Notification,
  ProviderProfile,
  Rating,
  Report,
  SupportTicket,
  Transaction,
  User,
  IdCheckStatus,
  IdDocType,
} from '../types';

// One-time cleanup of legacy mock localStorage cache (nec_state_v1).
// Can be removed after v1.1.0 when all active clients have migrated.
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem('nec_state_v1');
    window.localStorage.removeItem('nec_clock_offset');
  }
} catch {
  // Ignore localStorage access restrictions in SSR/test environments
}

const SESSION_STORAGE_KEY = 'nec_session_v1';

/** In-browser test mode copy of a runner's ID check (photos are local object URLs). */
export interface TestIdCheckRecord {
  status: IdCheckStatus;
  idType: IdDocType | null;
  idNumber: string | null;
  photos: { front: string | null; back: string | null; selfie: string | null };
  reason: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  /** Admin who made the last decision (name). */
  reviewedBy?: string | null;
}

export interface AppState {
  currentSession: AuthSession | null;
  users: User[];
  profiles: ProviderProfile[];
  errands: Errand[];
  messages: Message[];
  ratings: Rating[];
  transactions: Transaction[];
  reports: Report[];
  supportTickets: SupportTicket[];
  commissionPayments: CommissionPayment[];
  notifications: Notification[];
  /** In-browser test mode: provider strikes. */
  strikes?: Strike[];
  /** In-browser test mode: runners waiting for an admin strike review (providerId -> true). */
  strikeReview?: Record<string, boolean>;
  /** In-browser test mode: runner ID checks (userId -> check). No entry = approved (existed before ID checks). */
  idChecks?: Record<string, TestIdCheckRecord>;
  reseedNotice: string | null;

  // Actions
  setSession: (session: AuthSession | null) => void;
  setUsers: (users: User[]) => void;
  setProfiles: (profiles: ProviderProfile[]) => void;
  setErrands: (errands: Errand[]) => void;
  setMessages: (messages: Message[]) => void;
  setNotifications: (notifications: Notification[]) => void;
  setReseedNotice: (notice: string | null) => void;
  updateState: (updater: (state: AppState) => Partial<AppState>) => void;
  clearState: () => void;
}

function loadSavedSession(): AuthSession | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        return JSON.parse(raw);
      }
    }
  } catch {
    // Ignore parse errors and fall back to null
  }
  return null;
}

function saveSession(session: AuthSession | null): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (session) {
        window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
      } else {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    }
  } catch (err) {
    console.error('Failed to save session to localStorage:', err);
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  currentSession: loadSavedSession(),
  users: [],
  profiles: [],
  errands: [],
  messages: [],
  ratings: [],
  transactions: [],
  reports: [],
  supportTickets: [],
  commissionPayments: [],
  notifications: [],
  reseedNotice: null,

  setSession: (session) => {
    set({ currentSession: session });
    saveSession(session);
  },

  setUsers: (users) => set({ users }),
  setProfiles: (profiles) => set({ profiles }),
  setErrands: (errands) => set({ errands }),
  setMessages: (messages) => set({ messages }),
  setNotifications: (notifications) => set({ notifications }),
  setReseedNotice: (notice) => set({ reseedNotice: notice }),

  updateState: (updater) => {
    const changes = updater(get());
    set(changes);
  },

  clearState: () => {
    set({
      currentSession: null,
      users: [],
      profiles: [],
      errands: [],
      messages: [],
      ratings: [],
      transactions: [],
      reports: [],
      supportTickets: [],
      commissionPayments: [],
      notifications: [],
      idChecks: {},
      reseedNotice: null,
    });
    saveSession(null);
  },
}));

export const useStore = useAppStore;

if (typeof globalThis !== 'undefined') {
  (globalThis as unknown as { __necStore: typeof useAppStore }).__necStore = useAppStore;
}
