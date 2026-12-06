import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import {
  LazyProviderAnalyticsDashboard,
  LazyProviderEarningsOverviewChart,
} from '../components/analytics/LazyDashboards';
import { BrandLogo } from '../components/common/BrandLogo';
import { CountUp } from '../components/common/CountUp';
import { motionAllowed } from '../components/common/motion';
import { mockApi } from '../services/mockApi';
import { realtime } from '../services/realtime';
import { requestDueMs } from '../services/rules/lifecycle';
import {
  CUSTOMER_REPORT_CATEGORIES,
  HANDBACK_REASONS,
  handbackIsFree,
  startState,
} from '../services/rules/conduct';
import { normalizeKenyanPhone } from '../services/rules/validation';
import { useAppStore } from '../store';
import {
  AppError,
  Area,
  CommissionPayment,
  Errand,
  Message,
  Notification,
  ProviderProfile,
  ProviderStats,
  ServiceType,
  SupportTicket,
  User,
  StrikeSummary,
} from '../types';
import {
  AUTO_CONFIRM_HOURS,
  AvatarContent,
  CHART_WEEKS,
  CHAT_MESSAGE_LIMIT,
  COMMISSION_BLOCK_LIMIT_KES,
  COMMISSION_RATE,
  COMMISSION_REMIND_KES,
  COMMISSION_WARN_KES,
  ConfirmModalState,
  cropProfilePhotoToDataUrl,
  downloadTextFile,
  EXPRESS_FEE_MAX_KES,
  FEE_MAX_KES,
  FEE_MIN_KES,
  fmt,
  getNairobiMondayUtc,
  I,
  Icon,
  maskPhone,
  MS_DAY,
  MS_HOUR,
  MS_MIN,
  NotificationsDropdown,
  parseErrandDescription,
  PROFILE_PHOTO_MAX_BYTES,
  PROFILE_PHOTO_TYPES,
  ProfilePhotoEditor,
  SYSTEM_AREAS,
  SYSTEM_SERVICES,
  ThemePickerDropdown,
  FontPickerDropdown,
  useChartTooltip,
  useMobileDrawer,
  useWorkspaceTheme,
  useWorkspaceToasts,
  WorkspaceConfirmDialog,
  ReasonDialog,
  type ReasonDialogState,
  WorkspaceNoticeItem,
  WorkspaceSupportDesk,
  WorkspaceToastRegion,
  PageSkeleton,
} from './workspaceCore';
import './workspace.css';
import { ProviderOverview } from './ProviderOverview';
import { StrikeNotice, StrikeRecord } from './StrikePanels';
import { strikeDay } from './strikeDates';

type ProviderRoute =
  | 'overview'
  | 'jobs'
  | 'job'
  | 'chat'
  | 'commission'
  | 'performance'
  | 'listing'
  | 'support'
  | 'support_thread';

type JobFilter = 'open' | 'pending' | 'done';

const STATUS_MAP: Record<string, [string, keyof typeof I, string]> = {
  pending: ['c-info', 'clock', 'New request'],
  accepted: ['c-ok', 'check', 'Accepted'],
  in_progress: ['c-ok', 'arrow', 'In progress'],
  completed: ['c-warn', 'clock', 'Awaiting confirmation'],
  confirmed: ['c-ok', 'check', 'Confirmed'],
  rejected: ['c-muted', 'x', 'Declined'],
  cancelled: ['c-muted', 'x', 'Cancelled'],
  expired: ['c-muted', 'clock', 'Expired'],
};

const PAY_MAP: Record<string, [string, keyof typeof I, string]> = {
  success: ['c-ok', 'check', 'Paid'],
  pending: ['c-warn', 'clock', 'Pending STK'],
  failed: ['c-danger', 'x', 'Failed'],
  cancelled: ['c-muted', 'x', 'Cancelled'],
};

function isChatOpenStatus(status: string): boolean {
  return ['accepted', 'in_progress', 'completed'].includes(status);
}

function isChatThreadStatus(status: string): boolean {
  return ['accepted', 'in_progress', 'completed', 'confirmed'].includes(status);
}

function requestExpiresMs(e: Errand): number {
  return requestDueMs(e);
}

function isRequestOpen(e: Errand): boolean {
  return e.status === 'pending' && Date.now() < requestExpiresMs(e);
}

const StatusChipEl: React.FC<{ status: string }> = ({ status }) => {
  const row = STATUS_MAP[status] || ['c-muted', 'info', status];
  return (
    <span className={`chip ${row[0]}`}>
      <Icon name={row[1]} />
      {row[2]}
    </span>
  );
};

const ExpressChipEl: React.FC = () => (
  <span className="chip c-express">
    <Icon name="bolt" />
    Express
  </span>
);

async function normalizeProofImageToJpeg(file: File): Promise<File> {
  const lowerType = file.type.toLowerCase();
  if ((lowerType === 'image/jpeg' || lowerType === 'image/jpg' || lowerType === 'image/png') && file.size <= 2 * 1024 * 1024) {
    return file;
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const maxW = 1000;
    const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return file;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85),
    );
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', {
      type: 'image/jpeg',
    });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const ProviderWorkspace: React.FC = () => {
  const location = useLocation();
  const params = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const currentSession = useAppStore((s) => s.currentSession);
  const setSession = useAppStore((s) => s.setSession);
  const user = currentSession?.user;

  const { themeId, setThemeId } = useWorkspaceTheme();
  useChartTooltip();
  const { toasts, toast } = useWorkspaceToasts();
  const { drawerOpen, closeDrawer, toggleDrawer } = useMobileDrawer(location.pathname);

  const routeInfo = useMemo((): { route: ProviderRoute; key: string } => {
    const p = location.pathname;
    if (p.startsWith('/provider/listing')) return { route: 'listing', key: '' };
    if (p.startsWith('/provider/commission') || p.startsWith('/provider/earnings')) {
      return { route: 'commission', key: '' };
    }
    if (p.startsWith('/provider/performance')) return { route: 'performance', key: '' };
    if ((p.startsWith('/provider/jobs/') || p.startsWith('/errands/')) && params.id) {
      return { route: 'job', key: params.id };
    }
    if (p.startsWith('/provider/requests') || p.startsWith('/provider/jobs')) {
      return { route: 'jobs', key: '' };
    }
    if (p.startsWith('/messages')) {
      return { route: 'chat', key: params.id || searchParams.get('errandId') || '' };
    }
    if (p.startsWith('/provider/support/') && params.id) {
      return { route: 'support_thread', key: params.id };
    }
    if (p.startsWith('/provider/support')) {
      return { route: 'support', key: '' };
    }
    return { route: 'overview', key: '' };
  }, [location.pathname, params.id, searchParams]);

  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [hasSavedListing, setHasSavedListing] = useState<boolean>(() => Boolean(user?.hasListing));
  const [isEditingListing, setIsEditingListing] = useState<boolean>(false);
  const [errands, setErrands] = useState<Errand[]>([]);
  const [stats, setStats] = useState<ProviderStats | null>(null);
  const [strikes, setStrikes] = useState<StrikeSummary | null>(null);
  const strikeExpressOffUntil =
    strikes?.expressOffUntil && Date.parse(strikes.expressOffUntil) > Date.now() ? strikes.expressOffUntil : null;
  const [commission, setCommission] = useState<{
    commissionOwed: number;
    commissionBlocked: boolean;
    threshold: number;
    payments: CommissionPayment[];
  }>({ commissionOwed: 0, commissionBlocked: false, threshold: 500, payments: [] });
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [jobFilter, setJobFilter] = useState<JobFilter>('open');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);
  const [reasonModal, setReasonModal] = useState<ReasonDialogState | null>(null);

  // Job detail state
  const [jobDetailData, setJobDetailData] = useState<{
    errand: Errand;
    customer: User;
  } | null>(null);
  const [jobDetailLoading, setJobDetailLoading] = useState(false);

  // Chat state
  const [messagesByErrand, setMessagesByErrand] = useState<Record<string, Message[]>>({});
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatLogRef = useRef<HTMLDivElement>(null);

  // Complete modal state
  const [completeErrandId, setCompleteErrandId] = useState<string | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);
  const [completingJob, setCompletingJob] = useState(false);
  const completeDlgRef = useRef<HTMLDialogElement>(null);

  // Pay commission modal state
  const [payOpen, setPayOpen] = useState(false);
  const [payPhone, setPayPhone] = useState(user?.phone || '');
  const [payStatusMsg, setPayStatusMsg] = useState('');
  const [payingCommission, setPayingCommission] = useState(false);
  const [activePendingPayment, setActivePendingPayment] = useState<CommissionPayment | null>(null);
  const payDlgRef = useRef<HTMLDialogElement>(null);

  // Listing form state
  const [liService, setLiService] = useState<ServiceType>('Shopping');
  const [liArea, setLiArea] = useState<Area>('Nyeri CBD');
  const [liPrice, setLiPrice] = useState('300');
  const [liExpressFee, setLiExpressFee] = useState('');
  const [liError, setLiError] = useState('');
  const [savingListing, setSavingListing] = useState(false);

  // Provider profile photo (synced with Supabase Storage + local cache)
  const photoStorageKey = `nyeri-provider-photo:${user?.id || 'default'}`;
  const [profilePhoto, setProfilePhoto] = useState<string>(() => {
    try {
      return localStorage.getItem(photoStorageKey) || '';
    } catch {
      return '';
    }
  });
  const [pendingAvatarDataUrl, setPendingAvatarDataUrl] = useState<string | null>(null);
  const [photoStatus, setPhotoStatus] = useState<{ text: string; err?: boolean }>({ text: '' });

  useEffect(() => {
    if (profile?.avatarUrl) {
      setProfilePhoto(profile.avatarUrl);
      return;
    }
    if (profile?.avatarUrl === null && !pendingAvatarDataUrl) {
      setProfilePhoto('');
      try {
        localStorage.removeItem(photoStorageKey);
      } catch {
        // ignore
      }
      return;
    }
    try {
      const saved = localStorage.getItem(photoStorageKey) || '';
      setProfilePhoto(
        /^data:image\/(jpeg|png|webp);base64,|^https?:\/\//i.test(saved) ? saved : '',
      );
    } catch {
      setProfilePhoto('');
    }
  }, [photoStorageKey, profile?.avatarUrl, pendingAvatarDataUrl]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [routeInfo.route, routeInfo.key]);

  const closeCompleteDialog = useCallback(() => {
    if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    setCompleteErrandId(null);
    setProofFile(null);
    setProofPreviewUrl(null);
    setProofError(null);
  }, [proofPreviewUrl]);

  const openPayDialog = useCallback(() => {
    setPayPhone(user?.phone || '');
    setPayStatusMsg('');
    setActivePendingPayment(null);
    setPayOpen(true);
  }, [user?.phone]);

  // Statement date filter
  const [stmtFrom, setStmtFrom] = useState('');
  const [moneyTab, setMoneyTab] = useState<'statement' | 'payments'>('statement');
  const [paymentsShown, setPaymentsShown] = useState(10);
  // Earnings page: ring and bar start empty and fill in when the page opens (like the stat count-ups)
  const [moneyFilled, setMoneyFilled] = useState(false);
  const onMoneyPage = routeInfo.route === 'commission';
  useEffect(() => {
    if (!onMoneyPage) {
      setMoneyFilled(false);
      return;
    }
    if (!motionAllowed()) {
      setMoneyFilled(true);
      return;
    }
    let f2 = 0;
    const f1 = window.requestAnimationFrame(() => {
      f2 = window.requestAnimationFrame(() => setMoneyFilled(true));
    });
    return () => {
      window.cancelAnimationFrame(f1);
      window.cancelAnimationFrame(f2);
    };
  }, [onMoneyPage]);
  const [stmtTo, setStmtTo] = useState('');
  const [stmtError, setStmtError] = useState('');

  // Live clock tick for countdowns
  const [, setClockTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setClockTick((t) => t + 1), 30_000);
    return () => clearInterval(timer);
  }, []);

  const loadWorkspace = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      let prof: ProviderProfile | null = null;
      let savedExists = true;
      try {
        prof = await mockApi.getMyProfile();
      } catch (err) {
        const appErr = err as AppError;
        if (appErr?.code === 'NOT_FOUND') {
          savedExists = false;
          prof = {
            userId: user?.id || '',
            serviceType: 'Shopping',
            area: 'Nyeri CBD',
            price: 300,
            expressFee: null,
            isAvailable: true,
            expressEligible: false,
            adminVerified: false,
            verificationRequested: false,
            verificationRequestedAt: null,
            acceptsExpress: false,
            commissionOwed: 0,
            commissionBlocked: false,
            rating: 0,
            ratingCount: 0,
            completedCount: 0,
          };
        } else {
          throw err;
        }
      }

      setHasSavedListing(savedExists);
      setProfile(prof);
      if (!silent && prof) {
        setLiService(prof.serviceType);
        setLiArea(prof.area);
        setLiPrice(String(prof.price || 300));
        setLiExpressFee(prof.expressFee != null ? String(prof.expressFee) : '');
      }

      const [notifRows, ticketRows] = await Promise.all([
        mockApi.listNotifications().catch(() => [] as Notification[]),
        mockApi.listSupportTickets().catch(() => [] as SupportTicket[]),
      ]);
      setNotifications(notifRows);
      setSupportTickets(ticketRows);

      if (savedExists) {
        const [errandRows, commRes, statsRes, strikeRes] = await Promise.all([
          mockApi.listMyErrands().catch(() => [] as Errand[]),
          mockApi
            .getCommission()
            .catch(() => ({ commissionOwed: prof?.commissionOwed || 0, commissionBlocked: prof?.commissionBlocked || false, threshold: 500, payments: [] })),
          mockApi.getProviderStats().catch(() => null),
          mockApi.getMyStrikes().catch(() => null),
        ]);
        setErrands(errandRows);
        setCommission(commRes);
        setStats(statsRes);
        setStrikes(strikeRes);
      }
      setError(null);
    } catch (err) {
      if (!silent) {
        setError((err as AppError)?.message || 'Could not load your provider workspace.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [user?.id]);

  // Poll commission endpoint while a Daraja STK Push is pending
  useEffect(() => {
    if (!payOpen || !activePendingPayment) return;
    let polls = 0;
    const maxPolls = 24; // 60 seconds
    const interval = setInterval(async () => {
      polls += 1;
      try {
        const commData = await mockApi.getCommission();
        setCommission(commData);
        const matched = commData.payments.find(
          (p) =>
            p.id === activePendingPayment.id ||
            (Boolean(activePendingPayment.checkoutRequestId) &&
              p.checkoutRequestId === activePendingPayment.checkoutRequestId),
        );
        if (commData.commissionOwed === 0 || matched?.status === 'success') {
          clearInterval(interval);
          setActivePendingPayment(null);
          const amt = matched?.amount ?? activePendingPayment.amount;
          setPayStatusMsg(
            `Payment of ${fmt.kes(amt)} confirmed (${matched?.mpesaReceipt || 'M-Pesa'}).`,
          );
          toast(`Commission settled (${fmt.kes(amt)}).`);
          setPayOpen(false);
          await loadWorkspace(true);
          return;
        }
        if (matched && (matched.status === 'failed' || matched.status === 'cancelled')) {
          clearInterval(interval);
          setActivePendingPayment(null);
          setPayStatusMsg(
            matched.status === 'cancelled'
              ? 'M-Pesa STK prompt was cancelled on your phone. You can try again.'
              : 'M-Pesa STK prompt timed out or failed. Please try again.',
          );
          await loadWorkspace(true);
          return;
        }
        if (polls >= maxPolls) {
          clearInterval(interval);
          setActivePendingPayment(null);
          setPayStatusMsg(
            'Still awaiting Safaricom confirmation. Close and check Payment History in a moment.',
          );
          await loadWorkspace(true);
        }
      } catch {
        // ignore transient polling error
      }
    }, 2500);
    return () => clearInterval(interval);
  }, [payOpen, activePendingPayment, toast, loadWorkspace]);

  useEffect(() => {
    loadWorkspace();
    const u1 = realtime.subscribe('errand:updated', () => loadWorkspace(true));
    const u2 = realtime.subscribe('message:created', () => loadWorkspace(true));
    const u3 = realtime.subscribe('payment:updated', () => loadWorkspace(true));
    const u4 = realtime.subscribe('notification:created', () => loadWorkspace(true));
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [loadWorkspace]);

  // Load job detail
  useEffect(() => {
    if (routeInfo.route !== 'job' || !routeInfo.key) {
      setJobDetailData(null);
      setJobDetailLoading(false);
      return;
    }
    let cancelled = false;
    setJobDetailLoading(true);
    mockApi
      .getErrand(routeInfo.key)
      .then((res) => {
        if (!cancelled) setJobDetailData({ errand: res.errand, customer: res.customer });
      })
      .catch(() => {
        if (!cancelled) setJobDetailData(null);
      })
      .finally(() => {
        if (!cancelled) setJobDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [routeInfo.route, routeInfo.key]);

  // Chat threads & messages
  const chatThreads = useMemo(
    () =>
      errands
        .filter((e) => isChatThreadStatus(e.status))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [errands],
  );

  const selectedChatErrand = useMemo(() => {
    if (!chatThreads.length) return null;
    if (routeInfo.key) {
      const exact = chatThreads.find((e) => e.id === routeInfo.key);
      if (exact) return exact;
    }
    return chatThreads[0];
  }, [chatThreads, routeInfo.key]);

  useEffect(() => {
    if (routeInfo.route !== 'chat' && !chatThreads.length) return;
    const baseSlice = routeInfo.route === 'chat' ? chatThreads.slice(0, 12) : chatThreads.slice(0, 4);
    const targets =
      selectedChatErrand && !baseSlice.some((e) => e.id === selectedChatErrand.id)
        ? [selectedChatErrand, ...baseSlice]
        : baseSlice;
    targets.forEach((e) => {
      mockApi
        .listMessages(e.id)
        .then((msgs) => {
          setMessagesByErrand((prev) => ({ ...prev, [e.id]: msgs }));
        })
        .catch(() => { });
    });
  }, [routeInfo.route, chatThreads, selectedChatErrand]);

  useEffect(() => {
    if (
      routeInfo.route !== 'chat' ||
      !selectedChatErrand ||
      !isChatOpenStatus(selectedChatErrand.status)
    ) {
      return;
    }
    const targetId = selectedChatErrand.id;
    const timer = setInterval(() => {
      mockApi
        .listMessages(targetId)
        .then((msgs) => {
          setMessagesByErrand((prev) => ({ ...prev, [targetId]: msgs }));
        })
        .catch(() => { });
    }, 4000);
    return () => clearInterval(timer);
  }, [routeInfo.route, selectedChatErrand]);

  useEffect(() => {
    if (routeInfo.route === 'chat' && chatLogRef.current) {
      chatLogRef.current.scrollTop = chatLogRef.current.scrollHeight;
    }
  }, [routeInfo.route, selectedChatErrand?.id, messagesByErrand]);

  // Sync dialogs
  useEffect(() => {
    const dlg = completeDlgRef.current;
    if (!dlg) return;
    if (completeErrandId) {
      if (typeof dlg.showModal === 'function' && !dlg.open) dlg.showModal();
      else dlg.setAttribute('open', '');
    } else if (dlg.open) {
      dlg.close?.();
    }
  }, [completeErrandId]);

  useEffect(() => {
    const dlg = payDlgRef.current;
    if (!dlg) return;
    if (payOpen) {
      if (typeof dlg.showModal === 'function' && !dlg.open) dlg.showModal();
      else dlg.setAttribute('open', '');
    } else if (dlg.open) {
      dlg.close?.();
    }
  }, [payOpen]);

  const customerNameOf = (e: Errand): string => e.customer?.name || 'Customer';
  const customerAvatarOf = (e: Errand): string | null => e.customer?.avatarUrl ?? null;

  const effectiveStatus = (e: Errand): string =>
    e.status === 'pending' && !isRequestOpen(e) ? 'expired' : e.status;

  const isUpcomingAppointment = (e: Errand): boolean =>
    e.status === 'accepted' && Boolean(e.scheduledFor) && Date.parse(e.scheduledFor!) > Date.now();

  const workIsOpen = (e: Errand): boolean =>
    ['pending', 'accepted', 'in_progress', 'completed'].includes(effectiveStatus(e));

  const workIsFinished = (e: Errand): boolean =>
    ['confirmed', 'expired', 'rejected', 'cancelled'].includes(effectiveStatus(e));

  const replyDeadlineBadge = (e: Errand) => {
    const left = requestExpiresMs(e) - Date.now();
    if (left <= 0) {
      return (
        <span className="countdown late">
          <Icon name="alert" />
          Expired
        </span>
      );
    }
    const soon = left <= 10 * MS_MIN;
    return (
      <span className={`countdown${soon ? ' soon' : ''}`}>
        <Icon name="clock" />
        {fmt.dur(left)} to accept
      </span>
    );
  };

  const autoConfirmNote = (e: Errand): string => {
    if (!e.completedAt) return 'Awaiting customer confirmation';
    const left = Date.parse(e.completedAt) + AUTO_CONFIRM_HOURS * MS_HOUR - Date.now();
    return left > 0
      ? `Confirmation window: ${fmt.dur(left)} remaining.`
      : '48h confirmation window reached.';
  };

  const owedKes = commission.commissionOwed ?? profile?.commissionOwed ?? 0;
  const isBlocked =
    commission.commissionBlocked || profile?.commissionBlocked || owedKes >= COMMISSION_BLOCK_LIMIT_KES;
  const commLevel: 'over' | 'warn' | 'ok' = isBlocked
    ? 'over'
    : owedKes >= COMMISSION_WARN_KES
      ? 'warn'
      : 'ok';
  // Gentle "halfway" reminder between KES 250 and 400.
  const commRemind = !isBlocked && owedKes >= COMMISSION_REMIND_KES && owedKes < COMMISSION_WARN_KES;
  const commToGoKes = Math.max(0, COMMISSION_BLOCK_LIMIT_KES - owedKes);

  // Weekly chart series (8 weeks)
  const weeklyNetSeries = useMemo(() => {
    if (stats?.weeklyEarnings?.length) {
      return stats.weeklyEarnings.map((w) => ({
        label: w.weekLabel,
        value: w.earnings,
        weekStart: w.weekStart,
      }));
    }
    const monday = getNairobiMondayUtc();
    return Array.from({ length: CHART_WEEKS }, (_, idx) => {
      const start = monday.getTime() - (CHART_WEEKS - 1 - idx) * 7 * MS_DAY;
      const end = start + 7 * MS_DAY;
      const val = errands
        .filter(
          (e) =>
            e.status === 'confirmed' &&
            Date.parse(e.completedAt || e.createdAt) >= start &&
            Date.parse(e.completedAt || e.createdAt) < end,
        )
        .reduce(
          (s, e) => s + (e.serviceFee - (e.commissionAmount ?? Math.floor((e.serviceFee + 5) / 10))),
          0,
        );
      return {
        label: fmt.dm.format(new Date(start)),
        value: val,
        weekStart: new Date(start).toISOString().slice(0, 10),
      };
    });
  }, [stats?.weeklyEarnings, errands]);

  const weeklyErrandsSeries = useMemo(() => {
    if (stats?.weeklyErrands?.length) {
      return stats.weeklyErrands.map((w) => ({ label: w.weekLabel, value: w.count }));
    }
    const monday = getNairobiMondayUtc();
    return Array.from({ length: CHART_WEEKS }, (_, idx) => {
      const start = monday.getTime() - (CHART_WEEKS - 1 - idx) * 7 * MS_DAY;
      const end = start + 7 * MS_DAY;
      const count = errands.filter((e) => {
        if (!['accepted', 'in_progress', 'completed', 'confirmed'].includes(e.status)) return false;
        const t = Date.parse(e.createdAt);
        return t >= start && t < end;
      }).length;
      return { label: fmt.dm.format(new Date(start)), value: count };
    });
  }, [stats?.weeklyErrands, errands]);

  // Statement rows
  const statementRows = useMemo(() => {
    const monday = getNairobiMondayUtc();
    return weeklyNetSeries
      .map((item, idx) => {
        const d = item.weekStart
          ? new Date(`${item.weekStart}T00:00:00Z`)
          : new Date(monday.getTime() - (weeklyNetSeries.length - 1 - idx) * 7 * MS_DAY);
        const date = item.weekStart || d.toISOString().slice(0, 10);
        const startMs = d.getTime();
        const endMs = startMs + 7 * MS_DAY;
        const weekConfirmed = errands.filter((e) => {
          if (e.status !== 'confirmed') return false;
          const t = Date.parse(e.completedAt || e.createdAt);
          return t >= startMs && t < endMs;
        });
        const net = item.value;
        const exactGross = weekConfirmed.reduce((s, e) => s + e.serviceFee, 0);
        const exactComm = weekConfirmed.reduce(
          (s, e) => s + (e.commissionAmount ?? Math.floor((e.serviceFee + 5) / 10)),
          0,
        );
        const exactMatch = exactGross > 0 && exactGross - exactComm === net;
        const gross = exactMatch
          ? exactGross
          : Math.round(net / (1 - COMMISSION_RATE));
        const commissionAmt = exactMatch ? exactComm : gross - net;
        return {
          date,
          label: item.label,
          gross,
          commission: commissionAmt,
          net,
          isEstimated: !exactMatch,
        };
      })
      .filter((r) => r.gross > 0)
      .reverse();
  }, [weeklyNetSeries, errands]);

  const filteredStatementRows = useMemo(
    () =>
      statementRows.filter(
        (r) => (!stmtFrom || r.date >= stmtFrom) && (!stmtTo || r.date <= stmtTo),
      ),
    [statementRows, stmtFrom, stmtTo],
  );

  // Actions
  const handleToggleAvailability = async () => {
    if (!profile || isBlocked) return;
    const next = !profile.isAvailable;
    try {
      setBusyKey('avail');
      const updated = await mockApi.setAvailability(next);
      setProfile(updated);
      toast(
        next
          ? 'You are available. Customers can reach you.'
          : 'You are offline. Customers cannot send requests.',
      );
    } catch (err) {
      toast((err as AppError)?.message || 'Could not update availability.', true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleExpress = async () => {
    if (!profile) return;
    const next = !profile.acceptsExpress;
    try {
      setBusyKey('express');
      const updated = await mockApi.setExpressToggle(next);
      setProfile(updated);
      toast(next ? 'Express requests are on.' : 'Express requests are off.');
    } catch (err) {
      toast((err as AppError)?.message || 'Could not update Express setting.', true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleRequestVerification = () => {
    setConfirmModal({
      title: 'Request Express approval?',
      body: 'County operations will review your listing and track record so you can accept urgent Express errands (15-minute reply) before reaching 5 rated errands.',
      okLabel: 'Request Express',
      danger: false,
      onConfirm: async () => {
        try {
          setBusyKey('verify');
          const updated = await mockApi.requestVerification();
          setProfile(updated);
          toast('Express approval requested. County administration will review it.');
        } catch (err) {
          toast((err as AppError)?.message || 'Could not request Express approval.', true);
        } finally {
          setBusyKey(null);
        }
      },
    });
  };

  const refreshJob = async (e: Errand) => {
    await loadWorkspace(true);
    if (routeInfo.route === 'job') {
      const refreshed = await mockApi.getErrand(e.id);
      setJobDetailData({ errand: refreshed.errand, customer: refreshed.customer });
    }
  };

  /** C: give an accepted errand back. Free for 10 min (or until 2 h before a Scheduled start). */
  const handleHandBack = (e: Errand, name?: string) => {
    const first = (name || customerNameOf(e)).split(' ')[0];
    const free = handbackIsFree(e);
    setReasonModal({
      kicker: 'Hand back errand',
      title: `Can't do ${first}'s errand?`,
      body: free
        ? `Handing back now is free. ${first} is told straight away and can pick another runner.`
        : `You accepted this a while ago, so ${first} may be counting on you. You can still hand it back. It's noted on your record and ${first} can pick another runner. You can't hand back after you tap Start.`,
      reasons: HANDBACK_REASONS,
      okLabel: 'Hand back',
      withNote: true,
      notePlaceholder: 'Optional details for the Nyeri team',
      onSubmit: async (reason, note) => {
        try {
          setBusyKey(`handback-${e.id}`);
          await mockApi.updateErrandStatus(e.id, 'handback', { reason, ...(note ? { note } : {}) });
          toast(`Errand handed back. ${first} has been told.`);
          await refreshJob(e);
        } catch (err) {
          toast((err as AppError)?.message || 'Could not hand back the errand.', true);
        } finally {
          setBusyKey(null);
        }
      },
    });
  };

  /** H: runner reports the customer (from Accept until 7 days after confirmation). */
  const handleReportCustomer = (e: Errand, name?: string) => {
    const first = (name || customerNameOf(e)).split(' ')[0];
    setReasonModal({
      kicker: 'Report customer',
      title: `Report a problem with ${first}`,
      body: 'The Nyeri team reviews every report within 48 hours. The customer is not told who reported them.',
      reasons: CUSTOMER_REPORT_CATEGORIES,
      okLabel: 'Send report',
      withNote: true,
      noteRequired: true,
      notePlaceholder: 'Describe what happened (10–500 characters)',
      onSubmit: async (category, note) => {
        try {
          await mockApi.reportErrand(e.id, note, category);
          toast('Report sent. The team will review it within 48 hours.');
        } catch (err) {
          toast((err as AppError)?.message || 'Could not send the report.', true);
          throw err;
        }
      },
    });
  };

  const handleJobAction = async (
    e: Errand,
    action: 'accept' | 'reject' | 'start',
    skipCrossCheck = false,
  ): Promise<void> => {
    if (action === 'accept' && isBlocked) {
      setConfirmModal({
        title: 'Settle your commission first',
        body: `You owe ${fmt.kes(owedKes)} in commission. At ${fmt.kes(COMMISSION_BLOCK_LIMIT_KES)} or more your listing is paused and you can't accept new errands. Pay before this request times out and you can still accept it. Errands you already accepted can still be started and finished.`,
        okLabel: `Pay ${fmt.kes(owedKes)} with M-Pesa`,
        cancelLabel: 'Not now',
        danger: false,
        onConfirm: async () => {
          openPayDialog();
        },
      });
      return;
    }
    if (action === 'accept' && strikes?.hidden) {
      setConfirmModal({
        title: 'Your listing is paused',
        body: strikes.pausedUntil
          ? `You have ${strikes.activeCount} strikes, so you can't accept new errands until at least ${strikeDay(strikes.pausedUntil)}${strikes.reviewPending ? ', and then until the Nyeri team has reviewed your account' : ''}. Errands you already accepted can still be finished.`
          : `You can't accept new errands until the Nyeri team finishes reviewing your account. Errands you already accepted can still be finished.`,
        okLabel: 'See my record',
        cancelLabel: 'Close',
        danger: false,
        onConfirm: async () => {
          navigate('/provider/performance#strikes');
        },
      });
      return;
    }
    if (action === 'accept' && e.urgency === 'express' && profile && !profile.expressEligible) {
      setConfirmModal({
        title: 'Express is no longer available to you',
        body: strikes?.expressOffUntil
          ? `You have ${strikes.activeCount} strikes, so Express is off until ${strikeDay(strikes.expressOffUntil)}. ${customerNameOf(e)} can choose another runner. Standard requests are not affected and Express comes back automatically.`
          : `You no longer have Express, so you can't accept Express requests. ${customerNameOf(e)} can choose another runner. Standard requests are not affected.`,
        infoOnly: true,
      });
      return;
    }
    if (action === 'accept' && !skipCrossCheck) {
      // Commission is added when the customer confirms, so count errands already on the go.
      const commOf = (x: Errand) => x.commissionAmount ?? Math.floor((x.serviceFee + 5) / 10);
      const onTheGoKes = errands
        .filter((x) => ['accepted', 'in_progress', 'completed'].includes(x.status))
        .reduce((s, x) => s + commOf(x), 0);
      if (owedKes + onTheGoKes + commOf(e) >= COMMISSION_BLOCK_LIMIT_KES) {
        setConfirmModal({
          title: 'Nice one!',
          body: `This errand takes you past ${fmt.kes(COMMISSION_BLOCK_LIMIT_KES)}. Clear it first to stay listed.`,
          okLabel: `Pay ${fmt.kes(owedKes)} with M-Pesa`,
          cancelLabel: 'Accept anyway',
          danger: false,
          onConfirm: async () => {
            openPayDialog();
          },
          onCancel: async () => {
            await handleJobAction(e, 'accept', true);
          },
        });
        return;
      }
    }
    if (action === 'reject') {
      setConfirmModal({
        title: 'Decline this request?',
        body: `${customerNameOf(e)} will be notified so they can choose another provider.`,
        okLabel: 'Decline request',
        danger: true,
        onConfirm: async () => {
          try {
            setBusyKey(`${action}-${e.id}`);
            await mockApi.updateErrandStatus(e.id, 'reject');
            toast('Request declined.');
            await loadWorkspace(true);
            if (routeInfo.route === 'job') {
              const refreshed = await mockApi.getErrand(e.id);
              setJobDetailData({ errand: refreshed.errand, customer: refreshed.customer });
            }
          } catch (err) {
            toast((err as AppError)?.message || 'Could not decline request.', true);
          } finally {
            setBusyKey(null);
          }
        },
      });
      return;
    }

    try {
      setBusyKey(`${action}-${e.id}`);
      await mockApi.updateErrandStatus(e.id, action);
      toast(
        action === 'accept'
          ? `Accepted. Chat with ${customerNameOf(e)} is open.`
          : 'Errand started.',
      );
      await loadWorkspace(true);
      if (routeInfo.route === 'job') {
        const refreshed = await mockApi.getErrand(e.id);
        setJobDetailData({ errand: refreshed.errand, customer: refreshed.customer });
      }
    } catch (err) {
      toast((err as AppError)?.message || 'Could not update errand status.', true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleCompleteSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!completeErrandId) return;
    try {
      setCompletingJob(true);
      setProofError(null);
      const targetId = completeErrandId;
      const hadProof = Boolean(proofFile);
      if (proofFile) {
        const normalizedFile = await normalizeProofImageToJpeg(proofFile);
        if (normalizedFile.size > 2 * 1024 * 1024) {
          setProofError('Proof photo exceeds the 2 MB size limit.');
          setCompletingJob(false);
          return;
        }
        await mockApi.attachProof(targetId, normalizedFile);
      }
      await mockApi.updateErrandStatus(targetId, 'complete');
      closeCompleteDialog();
      toast(
        hadProof
          ? 'Marked completed with handover photo attached.'
          : 'Marked completed. Awaiting customer confirmation.',
      );
      await loadWorkspace(true);
      if (routeInfo.route === 'job' && routeInfo.key === targetId) {
        const refreshed = await mockApi.getErrand(targetId);
        setJobDetailData({ errand: refreshed.errand, customer: refreshed.customer });
      }
    } catch (err) {
      const msg = (err as AppError)?.message || 'Could not complete errand.';
      setProofError(msg);
      toast(msg, true);
    } finally {
      setCompletingJob(false);
    }
  };

  const handlePayCommissionSubmit = async () => {
    if (owedKes <= 0) {
      toast('Nothing to settle. Your balance is clear.');
      setPayOpen(false);
      return;
    }
    const candidatePhone = payPhone.trim() || user?.phone || '';
    const validPhone = candidatePhone ? normalizeKenyanPhone(candidatePhone) : null;
    if (!validPhone) {
      setPayStatusMsg('Please enter a valid Kenyan M-Pesa number (e.g. 0712345678).');
      return;
    }
    try {
      setPayingCommission(true);
      setPayStatusMsg('Sending M-Pesa STK Push prompt…');
      const payment = await mockApi.payCommission(owedKes, validPhone);
      if (payment.status === 'success') {
        setActivePendingPayment(null);
        setPayStatusMsg(
          `Payment of ${fmt.kes(payment.amount)} confirmed (${payment.mpesaReceipt || 'M-Pesa'}).`,
        );
        toast(`Commission settled (${fmt.kes(payment.amount)}).`);
        setPayOpen(false);
        await loadWorkspace(true);
      } else if (payment.status === 'pending') {
        setActivePendingPayment(payment);
        setPayStatusMsg(
          'STK Push sent to your phone. Enter your M-Pesa PIN to complete settlement…',
        );
        toast('STK Push initiated - check your phone.');
      } else {
        setActivePendingPayment(null);
        setPayStatusMsg('Payment attempt did not complete. Please try again.');
        toast('Payment did not complete.', true);
        await loadWorkspace(true);
      }
    } catch (err) {
      const msg = (err as AppError)?.message || 'Could not initiate M-Pesa payment.';
      setPayStatusMsg(msg);
      toast(msg, true);
    } finally {
      setPayingCommission(false);
    }
  };

  const handleSendChat = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!selectedChatErrand || !isChatOpenStatus(selectedChatErrand.status)) return;
    const text = chatInput.trim();
    if (!text) return;
    try {
      setSendingChat(true);
      const sent = await mockApi.sendMessage(selectedChatErrand.id, text);
      setMessagesByErrand((prev) => ({
        ...prev,
        [selectedChatErrand.id]: [...(prev[selectedChatErrand.id] || []), sent],
      }));
      setChatInput('');
    } catch (err) {
      toast((err as AppError)?.message || 'Could not send message.', true);
    } finally {
      setSendingChat(false);
    }
  };

  const handleSaveListing = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const price = Number(liPrice);
    const rawExp = liExpressFee.trim();
    const exp = rawExp === '' ? null : Number(rawExp);

    if (!Number.isInteger(price) || price < FEE_MIN_KES || price > FEE_MAX_KES) {
      setLiError(
        `Standard fee must be a whole amount between ${fmt.kes(FEE_MIN_KES)} and ${fmt.kes(FEE_MAX_KES)}.`,
      );
      return;
    }
    if (
      exp !== null &&
      (!Number.isInteger(exp) || exp < price || exp > EXPRESS_FEE_MAX_KES)
    ) {
      setLiError(
        `Express fee must be at least ${fmt.kes(price)} and no more than ${fmt.kes(EXPRESS_FEE_MAX_KES)}.`,
      );
      return;
    }

    setLiError('');
    try {
      setSavingListing(true);
      let updated = await mockApi.saveListing({
        serviceType: liService,
        area: liArea,
        price,
        expressFee: exp,
        isAvailable: profile?.isAvailable ?? true,
      });
      if (pendingAvatarDataUrl) {
        try {
          updated = await mockApi.uploadMyAvatar(pendingAvatarDataUrl);
          const finalUrl = updated.avatarUrl || pendingAvatarDataUrl;
          setProfilePhoto(finalUrl);
          try {
            localStorage.setItem(photoStorageKey, finalUrl);
          } catch {
            // ignore quota errors
          }
          setPendingAvatarDataUrl(null);
          setPhotoStatus({ text: 'Photo published to your public listing.' });
        } catch (uploadErr) {
          const uploadMsg =
            (uploadErr as AppError)?.message ||
            'Listing saved, but profile photo could not be uploaded. Try uploading it again.';
          setPhotoStatus({ text: uploadMsg, err: true });
          toast(uploadMsg, true);
        }
      }
      setProfile(updated);
      setHasSavedListing(true);
      setIsEditingListing(false);
      if (currentSession && !currentSession.user.hasListing) {
        setSession({
          ...currentSession,
          user: { ...currentSession.user, hasListing: true },
        });
      }
      toast('Listing saved. Customers will see the new details.');
      await loadWorkspace(true);
    } catch (err) {
      const msg = (err as AppError)?.message || 'Could not save listing.';
      setLiError(msg);
      toast(msg, true);
    } finally {
      setSavingListing(false);
    }
  };

  const handleChooseProfilePhoto = async (file: File) => {
    if (!PROFILE_PHOTO_TYPES.includes(file.type) || file.size > PROFILE_PHOTO_MAX_BYTES) {
      setPhotoStatus({ text: 'Choose a JPG, PNG, or WebP image up to 5 MB.', err: true });
      return;
    }
    setPhotoStatus({ text: 'Uploading photo…' });
    try {
      const dataUrl = await cropProfilePhotoToDataUrl(file);
      if (hasSavedListing) {
        const updated = await mockApi.uploadMyAvatar(dataUrl);
        setProfile(updated);
        const finalUrl = updated.avatarUrl || dataUrl;
        setProfilePhoto(finalUrl);
        try {
          localStorage.setItem(photoStorageKey, finalUrl);
        } catch {
          // ignore quota errors
        }
        setPendingAvatarDataUrl(null);
        setPhotoStatus({ text: 'Photo published to your public listing.' });
      } else {
        setProfilePhoto(dataUrl);
        setPendingAvatarDataUrl(dataUrl);
        setPhotoStatus({ text: 'Photo ready - save your listing below to publish it.' });
      }
    } catch (err) {
      setPhotoStatus({
        text: (err as AppError)?.message || 'Could not upload that image. Try a different photo.',
        err: true,
      });
    }
  };

  const handleRemoveProfilePhoto = async () => {
    setProfilePhoto('');
    setPendingAvatarDataUrl(null);
    try {
      localStorage.removeItem(photoStorageKey);
    } catch {
      // ignore
    }
    if (hasSavedListing && profile?.avatarUrl) {
      try {
        const updated = await mockApi.deleteMyAvatar();
        setProfile(updated);
      } catch {
        // ignore
      }
    }
    setPhotoStatus({ text: 'Photo removed. Showing initials.' });
  };

  const handleLogout = () => {
    setConfirmModal({
      title: 'Sign out of Nyeri Errands?',
      body: `You can sign back in as ${user?.name || 'provider'} at any time.`,
      okLabel: 'Sign out',
      cancelLabel: 'Stay signed in',
      danger: true,
      onConfirm: async () => {
        await mockApi.logout();
        navigate('/');
      },
    });
  };

  const pendingRequests = useMemo(
    () => errands.filter(isRequestOpen).sort((a, b) => requestExpiresMs(a) - requestExpiresMs(b)),
    [errands],
  );

  const noticeItems = useMemo((): WorkspaceNoticeItem[] => {
    const items: WorkspaceNoticeItem[] = [];
    if (commLevel !== 'ok' || commRemind) {
      items.push({
        id: 'comm-warn',
        icon: 'alert',
        title: isBlocked
          ? 'Listing paused · no new errands'
          : commRemind
            ? `Halfway there: ${fmt.kes(owedKes)} owed.`
            : `${fmt.kes(commToGoKes)} to go before your listing pauses.`,
        detail: isBlocked
          ? `${fmt.kes(owedKes)} owed. Settle via M-Pesa to be listed and accept requests again.`
          : commRemind
            ? 'Clear it anytime.'
            : 'Clear it now.',
        onSelect: () => navigate('/provider/commission'),
      });
    }
    pendingRequests
      .filter((e) => e.urgency === 'express')
      .forEach((e) => {
        items.push({
          id: `exp-${e.id}`,
          icon: 'bolt',
          title: `Express request · ${customerNameOf(e)}`,
          detail: `Reply by ${fmt.when(new Date(requestExpiresMs(e)))}.`,
          onSelect: () => navigate(`/errands/${e.id}`),
        });
      });
    errands
      .filter(
        (e) =>
          isUpcomingAppointment(e) &&
          Date.parse(e.scheduledFor!) - Date.now() <= MS_HOUR,
      )
      .forEach((e) => {
        items.push({
          id: `soon-${e.id}`,
          icon: 'cal',
          title: `Upcoming appointment · ${customerNameOf(e)}`,
          detail: `Starts ${fmt.when(e.scheduledFor)}.`,
          onSelect: () => navigate(`/errands/${e.id}`),
        });
      });
    return items.slice(0, 6);
  }, [commLevel, commRemind, commToGoKes, isBlocked, owedKes, pendingRequests, errands, navigate]);

  const avatarContent = (
    <AvatarContent name={user?.name || 'Provider'} avatarUrl={profilePhoto} />
  );

  const openSupportCount = useMemo(
    () => supportTickets.filter((t) => t.status !== 'resolved').length,
    [supportTickets],
  );

  const parentNav =
    routeInfo.route === 'job'
      ? 'jobs'
      : routeInfo.route === 'support_thread'
        ? 'support'
        : routeInfo.route;

  const navItems: Array<{
    id: ProviderRoute;
    path: string;
    label: string;
    short: string;
    icon: keyof typeof I;
    count?: number;
  }> = [
      { id: 'overview', path: '/provider/dashboard', label: 'Overview', short: 'Home', icon: 'home' },
      {
        id: 'jobs',
        path: '/provider/requests',
        label: 'Jobs',
        short: 'Jobs',
        icon: 'jobs',
        count: pendingRequests.length,
      },
      { id: 'chat', path: '/messages', label: 'Chat', short: 'Chat', icon: 'chat' },
      {
        id: 'commission',
        path: '/provider/commission',
        label: 'Earnings',
        short: 'Money',
        icon: 'money',
      },
      {
        id: 'performance',
        path: '/provider/performance',
        label: 'Performance',
        short: 'Trends',
        icon: 'trend',
      },
      { id: 'listing', path: '/provider/listing', label: 'My listing', short: 'Listing', icon: 'listing' },
      {
        id: 'support',
        path: '/provider/support',
        label: 'Support',
        short: 'Support',
        icon: 'support',
        count: openSupportCount || undefined,
      },
    ];

  const crumbLabels: Record<ProviderRoute, string> = {
    overview: 'Overview',
    jobs: 'Jobs',
    job: 'Job details',
    chat: 'Chat',
    commission: 'Earnings',
    performance: 'Performance',
    listing: 'My listing',
    support: 'Support',
    support_thread: 'Support ticket',
  };

  const renderMain = () => {
    if (loading) {
      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Workspace</div>
              <h1 className="page-title">{crumbLabels[routeInfo.route]}</h1>
              <p className="masthead-sub">Loading your provider desk…</p>
            </div>
          </div>
          <PageSkeleton />
        </>
      );
    }

    if (error) {
      return (
        <section className="card" style={{ marginTop: 24 }}>
          <div className="state state-inline" role="alert">
            <span className="state-icon">
              <Icon name="alert" />
            </span>
            <div className="state-body">
              <strong>This section is unavailable</strong>
              <p>{error}</p>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => loadWorkspace()}>
              Retry
            </button>
          </div>
        </section>
      );
    }

    /* ==================== 0. SUPPORT DESK ==================== */
    if (routeInfo.route === 'support' || routeInfo.route === 'support_thread') {
      return (
        <WorkspaceSupportDesk
          role="provider"
          tickets={supportTickets}
          errands={errands}
          selectedTicketId={routeInfo.route === 'support_thread' ? routeInfo.key : ''}
          prefillErrandId={
            routeInfo.route === 'support' ? searchParams.get('errandId') || '' : ''
          }
          onNavigate={navigate}
          onRefresh={async () => {
            await loadWorkspace(true);
          }}
          onToast={toast}
        />
      );
    }

    /* ==================== 1. OVERVIEW ==================== */
    if (routeInfo.route === 'overview') {
      return (
        <ProviderOverview
          userName={user?.name || 'Runner'}
          serviceType={profile?.serviceType}
          area={profile?.area}
          rating={profile?.rating || 0}
          ratingCount={profile?.ratingCount || 0}
          completedCount={profile?.completedCount || 0}
          errands={errands}
          requests={pendingRequests}
          requestLeftMs={(e) => requestExpiresMs(e) - Date.now()}
          isUpcoming={isUpcomingAppointment}
          owedKes={owedKes}
          commLevel={commLevel}
          commRemind={commRemind}
          strikeNotice={<StrikeNotice summary={strikes} onOpen={() => navigate('/provider/performance#strikes')} />}
          blockLimitKes={COMMISSION_BLOCK_LIMIT_KES}
          busyKey={busyKey}
          customerName={customerNameOf}
          customerAvatar={customerAvatarOf}
          earnings={
            <LazyProviderEarningsOverviewChart
              data={weeklyNetSeries.map((w, i) => ({
                weekLabel: w.label,
                weekStart: w.weekStart,
                net: w.value,
                errands: weeklyErrandsSeries[i]?.value ?? 0,
              }))}
              actions={
                <button type="button" className="btn btn-sm" onClick={() => navigate('/provider/performance')}>
                  View performance <Icon name="arrow" />
                </button>
              }
            />
          }
          onNavigate={navigate}
          onAccept={(e) => handleJobAction(e, 'accept')}
          onDecline={(e) => handleJobAction(e, 'reject')}
          onStart={(e) => handleJobAction(e, 'start')}
          onComplete={(e) => {
            setCompleteErrandId(e.id);
            setProofFile(null);
            setProofPreviewUrl(null);
          }}
          onPay={() => {
            setPayStatusMsg('');
            setPayOpen(true);
          }}
          isAvailable={!!profile?.isAvailable}
          availabilityBusy={busyKey === 'avail'}
          onGoOnline={() => void handleToggleAvailability()}
          expressEligible={!!profile?.expressEligible}
          acceptsExpress={!!profile?.acceptsExpress}
          verificationRequested={!!profile?.verificationRequested}
          expressOffUntil={strikeExpressOffUntil}
          expressBusy={busyKey === 'express' || busyKey === 'verify'}
          onRequestExpress={handleRequestVerification}
          onToggleExpress={() => void handleToggleExpress()}
        />
      );
    }

    /* ==================== 2. JOBS ==================== */
    if (routeInfo.route === 'jobs') {
      const openList = errands.filter(workIsOpen);
      const pendingList = errands.filter(isRequestOpen);
      const doneList = errands.filter(workIsFinished);
      const rows =
        jobFilter === 'pending'
          ? pendingList
          : jobFilter === 'done'
            ? doneList
            : openList;
      const newReqs =
        jobFilter !== 'done'
          ? rows.filter(isRequestOpen).sort((a, b) => requestExpiresMs(a) - requestExpiresMs(b))
          : [];
      const restRows = rows.filter((x) => !isRequestOpen(x));

      const stageDotsFor = (status: string): [number[], string] | null => {
        if (status === 'accepted') return [[1, 0, 0], 'Head to pickup'];
        if (status === 'in_progress') return [[1, 1, 0], 'Errand underway'];
        if (status === 'completed') return [[1, 1, 1], 'Handover sent'];
        return null;
      };

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Errand book</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                Jobs
              </h1>
              <p className="masthead-sub">
                Every request, handover and finished errand in one quiet place.
              </p>
            </div>
          </div>

          {isBlocked && (
            <div className="limit-banner" role="status">
              <Icon name="alert" />
              <div>
                <strong>Your listing is paused and you can&rsquo;t accept new errands</strong>
                <p>
                  You owe {fmt.kes(owedKes)} in commission (limit {fmt.kes(COMMISSION_BLOCK_LIMIT_KES)}). Customers
                  can&rsquo;t find or request you until it is paid. Errands you already accepted can still be
                  started and finished.
                </p>
              </div>
              <button type="button" className="btn btn-primary" onClick={openPayDialog}>
                Pay {fmt.kes(owedKes)}
              </button>
            </div>
          )}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 18,
            }}
          >
            <div className="seg" role="group" aria-label="Filter jobs">
              {(
                [
                  ['open', 'To do', openList.length],
                  ['pending', 'Requests', pendingList.length],
                  ['done', 'Finished', doneList.length],
                ] as const
              ).map(([k, label, cnt]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={k === jobFilter}
                  onClick={() => setJobFilter(k)}
                >
                  {label}
                  <span className="seg-count">{cnt}</span>
                </button>
              ))}
            </div>
            <span className="note">
              {openList.length} to do · {pendingList.length} new · {doneList.length} finished
            </span>
          </div>

          <div className="stack">
            <section className="card" aria-labelledby="h-book" style={{ padding: 22 }}>
              <div className="card-head">
                <div>
                  <h2 id="h-book">The book</h2>
                  <p className="sub">New business first, then everything in hand</p>
                </div>
              </div>

              {newReqs.length === 0 && restRows.length === 0 ? (
                <div className="page-empty">
                  <div className="state">
                    <span className="state-icon">
                      <Icon name="inbox" />
                    </span>
                    <div>
                      <strong>
                        {jobFilter === 'done' ? 'Nothing finished yet' : 'No jobs in this view'}
                      </strong>
                      <p>
                        {jobFilter === 'done'
                          ? 'Errands confirmed by customers will collect here.'
                          : 'Try another view, or enjoy the clear desk.'}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {newReqs.length > 0 && (
                    <>
                      <p className="kicker" style={{ margin: '2px 0 10px' }}>
                        {jobFilter === 'pending' ? 'Awaiting your reply' : 'New requests'}
                      </p>
                      <div className="request-list">
                        {newReqs.map((e) => {
                          const cName = customerNameOf(e);
                          return (
                            <article
                              key={e.id}
                              className={`request${e.urgency === 'express' ? ' express' : ''}`}
                            >
                              <div className="request-top">
                                <div className="request-avatar" aria-hidden="true">
                                  <AvatarContent name={cName} avatarUrl={customerAvatarOf(e)} />
                                </div>
                                <div className="request-copy">
                                  <div className="request-title-line">
                                    <h3>
                                      <a
                                        className="job-link"
                                        href={`/errands/${e.id}`}
                                        onClick={(ev) => {
                                          ev.preventDefault();
                                          navigate(`/errands/${e.id}`);
                                        }}
                                      >
                                        <span>{cName}</span>
                                      </a>
                                    </h3>
                                    <span className="request-status">New request</span>
                                    {e.urgency === 'express' && <ExpressChipEl />}
                                  </div>
                                  <p>{e.description}</p>
                                  <div className="request-meta">{replyDeadlineBadge(e)}</div>
                                </div>
                                <div className="request-fee">
                                  <span>Your fee</span>
                                  <b className="num">{fmt.kes(e.serviceFee)}</b>
                                </div>
                              </div>
                              <div className="request-actions">
                                <button
                                  type="button"
                                  className="btn"
                                  onClick={() => navigate(`/errands/${e.id}`)}
                                >
                                  <Icon name="eye" />
                                  Full brief
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost-danger"
                                  disabled={busyKey === `reject-${e.id}`}
                                  aria-busy={busyKey === `reject-${e.id}` || undefined}
                                  onClick={() => handleJobAction(e, 'reject')}
                                >
                                  Decline
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  disabled={busyKey === `accept-${e.id}`}
                                  aria-busy={busyKey === `accept-${e.id}` || undefined}
                                  onClick={() => handleJobAction(e, 'accept')}
                                >
                                  Accept request <Icon name="arrow" />
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </>
                  )}

                  {restRows.length > 0 && (
                    <>
                      {newReqs.length > 0 && (
                        <div className="divider" style={{ margin: '22px 0 16px' }} />
                      )}
                      <p className="kicker" style={{ margin: '0 0 8px' }}>
                        {jobFilter === 'done' ? 'Completed book' : 'In hand'}
                      </p>
                      <ul className="job-list">
                        {restRows.map((e) => {
                          const cName = customerNameOf(e);
                          const stage = isUpcomingAppointment(e)
                            ? null
                            : stageDotsFor(e.status);
                          return (
                            <li key={e.id} className="job-item">
                              <div className="request-avatar" aria-hidden="true">
                                <AvatarContent name={cName} avatarUrl={customerAvatarOf(e)} />
                              </div>
                              <div className="job-main">
                                <h3>
                                  <a
                                    className="job-link"
                                    href={`/errands/${e.id}`}
                                    onClick={(ev) => {
                                      ev.preventDefault();
                                      navigate(`/errands/${e.id}`);
                                    }}
                                  >
                                    <span>{cName}</span>
                                  </a>
                                </h3>
                                <p>{e.description}</p>
                                <div className="job-tags">
                                  <StatusChipEl status={effectiveStatus(e)} />
                                  {e.urgency === 'express' && <ExpressChipEl />}
                                </div>
                                {stage && (
                                  <div className="job-stage">
                                    <span className="stage-dots">
                                      {stage[0].map((v, i) => (
                                        <i key={i} className={v ? 'on' : ''} />
                                      ))}
                                    </span>
                                    {stage[1]}
                                  </div>
                                )}
                                {e.scheduledFor && (
                                  <span className="job-sched">
                                    <Icon name="cal" />
                                    Scheduled {fmt.when(e.scheduledFor)}
                                  </span>
                                )}
                                {e.status === 'completed' && (
                                  <span className="auto-note">{autoConfirmNote(e)}</span>
                                )}
                              </div>
                              <div className="job-side">
                                <span className="fee-label">Your fee</span>
                                <b className="num">{fmt.kes(e.serviceFee)}</b>
                              </div>
                              <div className="job-actions">
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() => navigate(`/errands/${e.id}`)}
                                >
                                  <Icon name="eye" />
                                  Details
                                </button>
                                {isChatThreadStatus(e.status) && (
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() => navigate(`/messages/${e.id}`)}
                                  >
                                    <Icon name="chat" />
                                    Chat
                                  </button>
                                )}
                                {e.status === 'accepted' && !isUpcomingAppointment(e) && (
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    disabled={busyKey === `start-${e.id}`}
                                    aria-busy={busyKey === `start-${e.id}` || undefined}
                                    onClick={() => handleJobAction(e, 'start')}
                                  >
                                    Start errand
                                  </button>
                                )}
                                {e.status === 'in_progress' && (
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={() => {
                                      setCompleteErrandId(e.id);
                                      setProofFile(null);
                                      setProofPreviewUrl(null);
                                    }}
                                  >
                                    Mark completed
                                  </button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  )}
                </>
              )}
            </section>

            <div className="grid g2">
              <section className="card" aria-labelledby="h-rhythm" style={{ padding: 22 }}>
                <div className="card-head">
                  <div>
                    <h2 id="h-rhythm" style={{ fontSize: 20 }}>
                      Response rhythm
                    </h2>
                    <p className="sub">What customers are promised</p>
                  </div>
                  <span className="state-icon" style={{ width: 38, height: 38, borderRadius: 12 }}>
                    <Icon name="clock" />
                  </span>
                </div>
                <div className="promise-list">
                  <div className="promise-row">
                    <span>Express window</span>
                    <b>15 minutes</b>
                  </div>
                  <div className="promise-row">
                    <span>Standard window</span>
                    <b>1 h 30 min</b>
                  </div>
                  <div className="promise-row">
                    <span>Auto-confirm</span>
                    <b>48 hours</b>
                  </div>
                </div>
                <p className="note" style={{ marginTop: 14 }}>
                  The clock starts when the request lands. Accept promptly to keep your standing strong.
                </p>
              </section>

              <section className="card" aria-labelledby="h-care" style={{ padding: 22 }}>
                <div
                  className="info-card"
                  style={{
                    border: 0,
                    background: 'linear-gradient(130deg, var(--lime-soft), transparent)',
                    padding: 18,
                  }}
                >
                  <h3>
                    <Icon name="sparkle" />A good errand
                  </h3>
                  <p>
                    Confirm items before you pay, keep the receipt, and send one clear message if anything changes. Calm work earns five stars.
                  </p>
                </div>
              </section>
            </div>
          </div>
        </>
      );
    }

    /* ==================== 3. JOB DETAIL ==================== */
    if (routeInfo.route === 'job') {
      const e = jobDetailData?.errand || errands.find((x) => x.id === routeInfo.key);
      if (!e && jobDetailLoading) {
        return (
          <div className="stack">
            <section className="card">
              <div className="skel" style={{ height: 96 }} />
              <div className="skel" />
            </section>
          </div>
        );
      }
      if (!e) {
        return (
          <div className="page-head">
            <div>
              <div className="eyebrow">Jobs</div>
              <h1 className="page-title">Job details</h1>
              <p className="masthead-sub">This errand could not be found in your book.</p>
            </div>
            <button type="button" className="btn" onClick={() => navigate('/provider/requests')}>
              Back to Jobs
            </button>
          </div>
        );
      }

      const st = effectiveStatus(e);
      const pending = st === 'pending';
      const jobStart = startState({ ...e, status: st as Errand['status'] });
      // H: runners can report the customer from Accept until 7 days after confirmation.
      const reportableUntil =
        st === 'confirmed' || (st === 'cancelled' && e.endedBy === 'provider')
          ? new Date(e.completedAt ?? e.createdAt).getTime() + 7 * 86_400_000
          : null;
      const canReportCustomer =
        ['accepted', 'in_progress', 'completed'].includes(st) ||
        (reportableUntil !== null && Date.now() <= reportableUntil);
      const cName = jobDetailData?.customer?.name || customerNameOf(e);
      const cPhone = jobDetailData?.customer?.phone || '';
      const canSeeContact = ['accepted', 'in_progress', 'completed'].includes(st);
      const commAmt = e.commissionAmount ?? Math.floor((e.serviceFee + 5) / 10);
      const parsedBrief = parseErrandDescription(e);

      const milestones: Array<[string, string | null | undefined]> = [
        ['Request received', e.createdAt],
        ['Reply window closed', st === 'expired' ? new Date(requestExpiresMs(e)).toISOString() : null],
        ['Handover completed', ['completed', 'confirmed'].includes(st) ? e.completedAt : null],
        ['Confirmed', st === 'confirmed' ? e.completedAt || e.createdAt : null],
      ];

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Errand details</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                {cName}
              </h1>
              <p className="masthead-sub">
                {e.serviceType} · {e.area} · {e.id.slice(0, 8).toUpperCase()}
              </p>
            </div>
            <button type="button" className="btn" onClick={() => navigate('/provider/requests')}>
              Back to Jobs
            </button>
          </div>

          <div className="stack job-detail-stack">
            <section className="card" aria-labelledby="job-summary">
              <div className="card-head">
                <div>
                  <h2 id="job-summary">{parsedBrief.title || 'Errand brief'}</h2>
                  <p className="sub">{parsedBrief.summary}</p>
                </div>
                <div className="detail-badges">
                  <StatusChipEl status={st} />
                  {e.urgency === 'express' && <ExpressChipEl />}
                </div>
              </div>

              {pending && (
                <div className="detail-reply">
                  {replyDeadlineBadge(e)}
                  <span className="note">
                    Reply by {fmt.when(new Date(requestExpiresMs(e)))} · Nairobi time
                  </span>
                </div>
              )}
              {st === 'expired' && (
                <div className="detail-reply">
                  {replyDeadlineBadge(e)}
                  <span className="note">
                    The reply window closed. This request can no longer be accepted.
                  </span>
                </div>
              )}

              <dl className="job-detail-info">
                <div>
                  <dt>Service</dt>
                  <dd>{e.serviceType}</dd>
                </div>
                <div>
                  <dt>Area</dt>
                  <dd>{e.area}</dd>
                </div>
                <div>
                  <dt>Start or appointment</dt>
                  <dd>
                    {e.scheduledFor
                      ? `${fmt.when(e.scheduledFor)} · Nairobi time`
                      : pending
                        ? 'No appointment · start once accepted'
                        : 'Immediate · start when ready'}
                  </dd>
                </div>
                <div>
                  <dt>Request received</dt>
                  <dd>
                    <time dateTime={e.createdAt}>{fmt.when(e.createdAt)}</time>
                  </dd>
                </div>
              </dl>

              {parsedBrief.hasStructuredItems && (
                <section className="detail-section" aria-labelledby="job-items-heading">
                  <h3 id="job-items-heading">Items &amp; stops</h3>
                  <ul className="detail-items">
                    {parsedBrief.items.map(([name, qty, note], idx) => (
                      <li key={idx}>
                        <div>
                          <b>{name}</b>
                          <p className="note">{note}</p>
                        </div>
                        <span className="detail-qty">{qty}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="detail-section" aria-labelledby="job-contact-heading">
                <h3 id="job-contact-heading">Customer &amp; contact</h3>
                <dl className="detail-contact">
                  <div>
                    <dt>Customer</dt>
                    <dd>{cName}</dd>
                  </div>
                  <div>
                    <dt>Phone</dt>
                    <dd className="num">
                      {canSeeContact
                        ? cPhone || 'Coordinate in Chat'
                        : st === 'pending'
                          ? maskPhone(cPhone)
                          : 'Hidden'}
                    </dd>
                  </div>
                  <div>
                    <dt>Settlement</dt>
                    <dd>Direct Cash / M-Pesa</dd>
                  </div>
                </dl>
                {!canSeeContact && (
                  <p className="note detail-contact-note">
                    {st === 'pending'
                      ? 'The full phone number and private Chat open when you accept this request.'
                      : 'Phone numbers are hidden once an errand is finished, to protect both sides.'}
                  </p>
                )}
              </section>

              <section className="detail-section" aria-labelledby="job-cost-heading">
                <h3 id="job-cost-heading">Fee &amp; earnings</h3>
                <dl className="detail-fees">
                  <div>
                    <dt>Errand fee</dt>
                    <dd className="num">{fmt.kes(e.serviceFee)}</dd>
                  </div>
                  <div>
                    <dt>Commission (10%)</dt>
                    <dd className="num">−{fmt.kes(commAmt)}</dd>
                  </div>
                  <div>
                    <dt>You keep</dt>
                    <dd className="num">
                      <strong>{fmt.kes(e.serviceFee - commAmt)}</strong>
                    </dd>
                  </div>
                  {parsedBrief.budgetKes != null && (
                    <div>
                      <dt>Purchase budget</dt>
                      <dd className="num">{fmt.kes(parsedBrief.budgetKes)}</dd>
                    </div>
                  )}
                </dl>
                <p className="note detail-budget">
                  {e.serviceType === 'Shopping' || parsedBrief.budgetKes != null
                    ? 'Shopping goods are reimbursed separately by the customer against store receipts.'
                    : 'The customer settles the agreed errand fee directly at handover.'}
                </p>
              </section>

              {st === 'accepted' && jobStart.due && (
                <div className={`start-banner${jobStart.overdue ? ' is-late' : ''}`} role="status">
                  <div>
                    <b>
                      {jobStart.overdue
                        ? `You're late to start. ${cName.split(' ')[0]} has been told`
                        : `Start by ${fmt.when(jobStart.due)}`}
                    </b>
                    <span className="note">
                      {jobStart.overdue
                        ? 'Tap Start errand as soon as you set off, or hand it back so they can pick someone else.'
                        : handbackIsFree(e)
                          ? "Tap Start errand when you set off. If you can't make it, hand it back now. It's free."
                          : 'Tap Start errand when you set off.'}
                    </span>
                  </div>
                </div>
              )}

              <div className="detail-actions">
                {pending && (
                  <>
                    <button
                      type="button"
                      className="btn btn-ghost-danger"
                      disabled={busyKey === `reject-${e.id}`}
                      aria-busy={busyKey === `reject-${e.id}` || undefined}
                      onClick={() => handleJobAction(e, 'reject')}
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busyKey === `accept-${e.id}`}
                      aria-busy={busyKey === `accept-${e.id}` || undefined}
                      onClick={() => handleJobAction(e, 'accept')}
                    >
                      Accept request
                    </button>
                  </>
                )}
                {isChatThreadStatus(e.status) && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => navigate(`/messages/${e.id}`)}
                  >
                    <Icon name="chat" />
                    {e.status === 'confirmed' ? 'View read-only chat' : 'Chat'}
                  </button>
                )}
                {st === 'accepted' && !isUpcomingAppointment(e) && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busyKey === `start-${e.id}`}
                    aria-busy={busyKey === `start-${e.id}` || undefined}
                    onClick={() => handleJobAction(e, 'start')}
                  >
                    Start errand
                  </button>
                )}
                {st === 'in_progress' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setCompleteErrandId(e.id);
                      setProofFile(null);
                      setProofPreviewUrl(null);
                    }}
                  >
                    Mark completed
                  </button>
                )}
                {st === 'accepted' && (
                  <button
                    type="button"
                    className="btn btn-ghost-danger"
                    disabled={busyKey === `handback-${e.id}`}
                    onClick={() => handleHandBack(e, cName)}
                  >
                    Hand back
                  </button>
                )}
                {canReportCustomer && (
                  <button type="button" className="btn btn-ghost-danger" onClick={() => handleReportCustomer(e, cName)}>
                    Report customer
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost-danger"
                  onClick={() => navigate(`/provider/support?errandId=${e.id}`)}
                >
                  <Icon name="support" />
                  Report issue
                </button>
              </div>
            </section>

            <section className="card" aria-labelledby="job-timeline-heading">
              <div className="card-head">
                <h2 id="job-timeline-heading">Timeline</h2>
              </div>
              <ol className="job-timeline">
                {milestones
                  .filter(([, at]) => Boolean(at))
                  .map(([label, at]) => (
                    <li key={label}>
                      <b>{label}</b>
                      <time dateTime={at!}>{fmt.when(at)}</time>
                    </li>
                  ))}
              </ol>
            </section>

            {['in_progress', 'completed', 'confirmed'].includes(st) && (
              <section className="card" aria-labelledby="job-proof-heading">
                <div className="card-head">
                  <h2 id="job-proof-heading">Handover proof</h2>
                </div>
                {e.proofUrl ? (
                  <img
                    className="job-proof"
                    src={e.proofUrl}
                    alt="Photo attached as handover proof"
                  />
                ) : (
                  <p className="note">
                    No proof attached. An optional photo can be uploaded when marking this errand complete.
                  </p>
                )}
              </section>
            )}
          </div>
        </>
      );
    }

    /* ==================== 4. CHAT ==================== */
    if (routeInfo.route === 'chat') {
      if (!chatThreads.length || !selectedChatErrand) {
        return (
          <>
            <div className="page-head">
              <div>
                <div className="eyebrow">Workspace</div>
                <h1 className="page-title" tabIndex={-1} id="page-h">
                  Chat
                </h1>
                <p className="masthead-sub">
                  Errand conversations with your customers. Finished errands stay readable.
                </p>
              </div>
            </div>
            <section className="card">
              <div className="state">
                <span className="state-icon">
                  <Icon name="chat" />
                </span>
                <div>
                  <strong>No conversations yet</strong>
                  <p>Accept a request to open a private chat with that customer.</p>
                </div>
              </div>
              <button
                type="button"
                className="btn"
                onClick={() => navigate('/provider/requests')}
              >
                View jobs <Icon name="arrow" />
              </button>
            </section>
          </>
        );
      }

      return (
        <>
          <h1 className="sr-only" tabIndex={-1} id="page-h">
            Chat
          </h1>
          <div className={`card chat-inbox${routeInfo.key ? ' chat-open' : ''}`}>
            <nav className="chat-list" aria-labelledby="chat-list-heading">
              <div className="chat-list-head">
                <h2 id="chat-list-heading">Conversations</h2>
                <span className="count">{chatThreads.length}</span>
              </div>
              <ul className="chat-link-list" id="chat-thread-list">
                {chatThreads.map((t) => {
                  const cName = customerNameOf(t);
                  const msgs = messagesByErrand[t.id] || [];
                  const latest = msgs[msgs.length - 1];
                  const preview = latest
                    ? `${latest.senderId === user?.id ? 'You: ' : ''}${latest.text}`
                    : t.status === 'confirmed'
                      ? 'Finished errand · read-only'
                      : 'Open conversation';
                  return (
                    <li key={t.id}>
                      <a
                        className={`chat-link${t.id === selectedChatErrand.id ? ' is-selected' : ''}`}
                        href={`/messages/${t.id}`}
                        onClick={(ev) => {
                          ev.preventDefault();
                          navigate(`/messages/${t.id}`);
                        }}
                      >
                        <span className="request-avatar" aria-hidden="true">
                          <AvatarContent name={cName} avatarUrl={customerAvatarOf(t)} />
                        </span>
                        <div>
                          <span className="chat-link-title">
                            <strong>{cName}</strong>
                          </span>
                          <p>{preview}</p>
                        </div>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <section className="chat-pane" aria-labelledby="chat-customer">
              {(() => {
                const cName = customerNameOf(selectedChatErrand);
                const msgs = messagesByErrand[selectedChatErrand.id] || [];
                const writable = isChatOpenStatus(selectedChatErrand.status);
                return (
                  <>
                    <div className="chat-head">
                      <button
                        type="button"
                        className="chat-back icon-btn"
                        aria-label="All conversations"
                        onClick={() => navigate('/messages')}
                      >
                        <Icon name="arrow" />
                      </button>
                      <span className="request-avatar" aria-hidden="true">
                        <AvatarContent
                          name={cName}
                          avatarUrl={customerAvatarOf(selectedChatErrand)}
                        />
                      </span>
                      <div className="chat-head-copy">
                        <h2 id="chat-customer">{cName}</h2>
                        <p>
                          {parseErrandDescription(selectedChatErrand).title} ·{' '}
                          {selectedChatErrand.area}
                        </p>
                      </div>
                      <div className="chat-tools">
                        <StatusChipEl status={effectiveStatus(selectedChatErrand)} />
                        <button
                          type="button"
                          className="link"
                          onClick={() => navigate(`/errands/${selectedChatErrand.id}`)}
                        >
                          View details <Icon name="arrow" />
                        </button>
                      </div>
                    </div>

                    <div
                      className="chat-log"
                      id="chat-log"
                      ref={chatLogRef}
                      role="log"
                      aria-label={`Messages with ${cName}`}
                      tabIndex={0}
                    >
                      {msgs.length === 0 ? (
                        <div className="state">
                          <span className="state-icon">
                            <Icon name="chat" />
                          </span>
                          <div>
                            <strong>No messages yet</strong>
                            <p>
                              {writable
                                ? 'Send a note about pickup or arrival timing to start.'
                                : 'No messages were exchanged before confirmation.'}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <ol className="chat-messages" id="chat-messages">
                          {msgs.map((m) => {
                            const outgoing = m.senderId === user?.id;
                            return (
                              <li
                                key={m.id}
                                className={`chat-message${outgoing ? ' outgoing' : ''}`}
                              >
                                <div className="chat-message-meta">
                                  <b>{outgoing ? 'You' : cName}</b>
                                  <time dateTime={m.sentAt}>{fmt.when(m.sentAt)}</time>
                                </div>
                                <p className="chat-bubble">{m.text}</p>
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </div>

                    {writable ? (
                      <form className="chat-composer" onSubmit={handleSendChat}>
                        <label className="sr-only" htmlFor="chat-message">
                          Message to {cName}
                        </label>
                        <textarea
                          className="input"
                          id="chat-message"
                          rows={1}
                          maxLength={CHAT_MESSAGE_LIMIT}
                          placeholder="Write a message…"
                          value={chatInput}
                          onChange={(ev) => setChatInput(ev.target.value)}
                          onKeyDown={(ev) => {
                            if (ev.key === 'Enter' && !ev.shiftKey) {
                              ev.preventDefault();
                              if (chatInput.trim() && !sendingChat) {
                                ev.currentTarget.form?.requestSubmit();
                              }
                            }
                          }}
                          required
                        />
                        <button type="submit" className="btn btn-primary" disabled={sendingChat}>
                          Send <Icon name="arrow" />
                        </button>
                        <p className="hint">
                          Private party-only chat. Archived as read-only once confirmed.
                        </p>
                      </form>
                    ) : (
                      <div className="chat-readonly-bar">
                        <span>
                          <Icon name="lock" />{' '}
                          {selectedChatErrand.status === 'confirmed'
                            ? 'Read-only archive · Finished errand messages stay visible for both parties.'
                            : `Chat closed · This errand was ${selectedChatErrand.status === 'rejected' ? 'declined' : 'cancelled'}, so messaging is disabled.`}
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => navigate(`/errands/${selectedChatErrand.id}`)}
                        >
                          Job brief
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
            </section>
          </div>
        </>
      );
    }

    /* ==================== 5. COMMISSION ==================== */
    if (routeInfo.route === 'commission') {
      const stmtTotals = filteredStatementRows.reduce(
        (acc, r) => ({
          gross: acc.gross + r.gross,
          commission: acc.commission + r.commission,
          net: acc.net + r.net,
        }),
        { gross: 0, commission: 0, net: 0 },
      );
      const pct = Math.min(100, Math.round((owedKes / COMMISSION_BLOCK_LIMIT_KES) * 100));
      const C = 326.73;
      const offset = C - (C * pct) / 100;
      const statusText = isBlocked
        ? "Your listing is paused and you can't accept new errands until this is settled. Errands already accepted can be finished."
        : commLevel === 'warn'
          ? 'You are close to the visibility limit.'
          : owedKes === 0
            ? 'Your balance is clear. You are fully visible.'
            : `${fmt.kes(COMMISSION_BLOCK_LIMIT_KES - owedKes)} before your listing is paused.`;

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Your money</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                Earnings
              </h1>
              <p className="masthead-sub">
                What you earned, what you owe in 10% commission, and every M-Pesa payment, in one place.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (owedKes <= 0) {
                  toast('Nothing to settle. Your balance is clear.');
                  return;
                }
                openPayDialog();
              }}
            >
              <Icon name="money" />
              Settle balance
            </button>
          </div>

          <div className="stack">
              <section className="card page-enter" aria-labelledby="h-balance">
                <div className="card-head">
                  <div>
                    <h2 id="h-balance">Commission owed</h2>
                    <p className="sub">Updated when a customer confirms an errand</p>
                  </div>
                  <span
                    className={`chip ${isBlocked ? 'c-danger' : commLevel === 'warn' ? 'c-warn' : 'c-ok'}`}
                  >
                    {isBlocked
                      ? 'Listing paused'
                      : commLevel === 'warn'
                        ? 'Near limit'
                        : 'In good standing'}
                  </span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 24,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div className="kicker">Balance due</div>
                    <div
                      className="display"
                      style={{
                        fontSize: 'clamp(2rem, 3.6vw, 2.6rem)',
                        marginTop: 8,
                        fontVariantNumeric: 'tabular-nums',
                        letterSpacing: '-.03em',
                      }}
                    >
                      <CountUp text={fmt.kes(owedKes)} />
                    </div>
                    <div className="money-status">
                      <i className={commLevel === 'ok' ? '' : commLevel} />
                      {statusText}
                    </div>
                  </div>
                  <div className="gauge gauge-lg" aria-hidden="true">
                    <svg viewBox="0 0 120 120">
                      <circle className="track" cx="60" cy="60" r="52" />
                      <circle
                        className={`fill ${commLevel === 'ok' ? 'ok' : commLevel}`}
                        cx="60"
                        cy="60"
                        r="52"
                        strokeDasharray={C}
                        strokeDashoffset={moneyFilled ? offset : C}
                      />
                    </svg>
                    <div className="gauge-center">
                      <b className="num">
                        <CountUp text={`${pct}%`} />
                      </b>
                      <span>of {fmt.kes(COMMISSION_BLOCK_LIMIT_KES)}</span>
                    </div>
                  </div>
                </div>

                <div className="money-bar" style={{ marginTop: 28 }}>
                  <div
                    className={`meter ${commLevel === 'ok' ? '' : commLevel}`}
                    role="img"
                    aria-label={`${fmt.kes(owedKes)} of the ${fmt.kes(COMMISSION_BLOCK_LIMIT_KES)} limit`}
                  >
                    <span style={{ width: `${moneyFilled ? pct : 0}%` }} />
                  </div>
                  <div className="meter-legend num">
                    <span>KES 0</span>
                    <span>Listing paused at {fmt.kes(COMMISSION_BLOCK_LIMIT_KES)}</span>
                  </div>
                </div>

                <div className="money-actions" style={{ marginTop: 24 }}>
                  {owedKes > 0 ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={openPayDialog}
                    >
                      Pay {fmt.kes(owedKes)} with M-Pesa <Icon name="arrow" />
                    </button>
                  ) : (
                    <span className="chip c-ok">
                      <Icon name="check" />
                      Nothing to settle
                    </span>
                  )}
                  <span className="note" style={{ fontSize: '10.5px' }}>
                    You keep {100 - COMMISSION_RATE * 100}% of every fee.
                  </span>
                </div>
              </section>

              <section className="card money-tabs" aria-label="Statement and payments" style={{ padding: 24 }}>
                <div className="seg money-seg" role="tablist" aria-label="Choose view">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={moneyTab === 'statement'}
                    aria-pressed={moneyTab === 'statement'}
                    onClick={() => setMoneyTab('statement')}
                  >
                    Statement
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={moneyTab === 'payments'}
                    aria-pressed={moneyTab === 'payments'}
                    onClick={() => setMoneyTab('payments')}
                  >
                    M-Pesa payments
                    <span className="seg-count">{commission.payments.length}</span>
                  </button>
                </div>

                {moneyTab === 'statement' ? (
                  <div className="statement" role="tabpanel">
                <div className="card-head">
                  <div>
                    <h2 id="statement-heading">Weekly statement</h2>
                    <p className="sub">
                      Fees from confirmed errands, week by week. Filter by date or download for your records.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn"
                    disabled={!filteredStatementRows.length}
                    onClick={() => {
                      const csv = [
                        'Week starting,Gross fees (KES),Commission accrued (KES),Net earnings (KES)',
                        ...filteredStatementRows.map((r) =>
                          [r.date, r.gross, r.commission, r.net].join(','),
                        ),
                      ].join('\r\n');
                      downloadTextFile('nyeri-earnings-statement.csv', csv + '\r\n', 'text/csv;charset=utf-8');
                    }}
                  >
                    <Icon name="receipt" /> Download CSV
                  </button>
                </div>

                <form
                  className="statement-form"
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    if (stmtFrom && stmtTo && stmtFrom > stmtTo) {
                      setStmtError('The end date must be on or after the start date.');
                      return;
                    }
                    setStmtError('');
                  }}
                >
                  <label>
                    From{' '}
                    <input
                      className="input"
                      type="date"
                      value={stmtFrom}
                      onChange={(ev) => {
                        const next = ev.target.value;
                        setStmtFrom(next);
                        if (next && stmtTo && next > stmtTo) {
                          setStmtError('The end date must be on or after the start date.');
                        } else {
                          setStmtError('');
                        }
                      }}
                    />
                  </label>
                  <label>
                    To{' '}
                    <input
                      className="input"
                      type="date"
                      value={stmtTo}
                      onChange={(ev) => {
                        const next = ev.target.value;
                        setStmtTo(next);
                        if (stmtFrom && next && stmtFrom > next) {
                          setStmtError('The end date must be on or after the start date.');
                        } else {
                          setStmtError('');
                        }
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setStmtFrom('');
                      setStmtTo('');
                      setStmtError('');
                    }}
                  >
                    Reset dates
                  </button>
                </form>
                {stmtError && (
                  <p className="statement-error" role="alert">
                    {stmtError}
                  </p>
                )}

                <div aria-live="polite">
                  {filteredStatementRows.length === 0 ? (
                    <p className="note statement-range">
                      No earnings posted in this date range. Current commission due:{' '}
                      <b>{fmt.kes(owedKes)}</b>.
                    </p>
                  ) : (() => {
                    const hasEstimatedStmt = filteredStatementRows.some((r) => r.isEstimated);
                    return (
                      <>
                        <p className="note statement-range">
                          {filteredStatementRows.length} weekly{' '}
                          {filteredStatementRows.length === 1 ? 'entry' : 'entries'} · week starting Monday.
                          {hasEstimatedStmt
                            ? ' Rows marked est. reconstruct gross & commission from net earnings where older errands sit outside the loaded list.'
                            : ''}
                        </p>
                        <dl className="statement-totals">
                          <div>
                            <dt>Gross fees</dt>
                            <dd className="num">
                              <CountUp text={fmt.kes(stmtTotals.gross)} />
                            </dd>
                          </div>
                          <div>
                            <dt>Commission accrued</dt>
                            <dd className="num">
                              <CountUp text={fmt.kes(stmtTotals.commission)} />
                            </dd>
                          </div>
                          <div>
                            <dt>You kept</dt>
                            <dd className="num">
                              <CountUp text={fmt.kes(stmtTotals.net)} />
                            </dd>
                          </div>
                        </dl>
                        <div className="table-wrap">
                          <table className="table num">
                            <thead>
                              <tr>
                                <th scope="col">Week starting</th>
                                <th scope="col">Gross fees</th>
                                <th scope="col">Commission</th>
                                <th scope="col">You kept</th>
                              </tr>
                            </thead>
                            <tbody>
                              {filteredStatementRows.map((r) => (
                                <tr key={r.date}>
                                  <td>
                                    <time dateTime={r.date}>{r.label}</time>
                                  </td>
                                  <td>
                                    {fmt.kes(r.gross)}
                                    {r.isEstimated ? ' (est.)' : ''}
                                  </td>
                                  <td>
                                    {fmt.kes(r.commission)}
                                    {r.isEstimated ? ' (est.)' : ''}
                                  </td>
                                  <td>{fmt.kes(r.net)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    );
                  })()}
                </div>
                  </div>
                ) : (
                  <div role="tabpanel">
                    <div className="card-head">
                      <div>
                        <h2 id="h-hist">M-Pesa payments</h2>
                        <p className="sub">Commission settlements by STK Push, newest first. Tap a receipt to download it.</p>
                      </div>
                    </div>
                {commission.payments.length > 0 ? (
                  <>
                  <div className="table-wrap">
                    <table className="table num">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Amount</th>
                          <th>M-Pesa receipt</th>
                          <th>Result</th>
                        </tr>
                      </thead>
                      <tbody>
                        {commission.payments
                          .slice()
                          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
                          .slice(0, paymentsShown)
                          .map((r) => {
                          const chipRow = PAY_MAP[r.status] || ['c-muted', 'info', r.status];
                          return (
                            <tr key={r.id}>
                              <td>{fmt.when(r.createdAt)}</td>
                              <td className="amount">{fmt.kes(r.amount)}</td>
                              <td className="receipt">
                                {r.status === 'success' && r.mpesaReceipt ? (
                                  <button
                                    type="button"
                                    className="link"
                                    onClick={() =>
                                      downloadTextFile(
                                        `commission-receipt-${r.mpesaReceipt}.txt`,
                                        `NYERI ERRANDS CONNECT - COMMISSION RECEIPT\nM-Pesa Reference: ${r.mpesaReceipt}\nDate: ${fmt.when(r.completedAt || r.createdAt)} (Nairobi)\nAmount Settled: ${fmt.kes(r.amount)}\nStatus: Confirmed\n`,
                                      )
                                    }
                                  >
                                    {r.mpesaReceipt} <Icon name="arrow" />
                                  </button>
                                ) : (
                                  '–'
                                )}
                              </td>
                              <td>
                                <span className={`chip ${chipRow[0]}`}>
                                  <Icon name={chipRow[1]} />
                                  {chipRow[2]}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="money-foot">
                    <span>
                      Showing {Math.min(paymentsShown, commission.payments.length)} of{' '}
                      {commission.payments.length} payments
                    </span>
                    {commission.payments.length > paymentsShown && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setPaymentsShown((n) => n + 10)}
                      >
                        Show more
                      </button>
                    )}
                  </div>
                  </>
                ) : (
                  <div className="page-empty">
                    <div className="state">
                      <span className="state-icon">
                        <Icon name="receipt" />
                      </span>
                      <div>
                        <strong>No payments yet</strong>
                        <p>Commission settlements and M-Pesa receipts will appear here.</p>
                      </div>
                    </div>
                  </div>
                )}
                  </div>
                )}
              </section>

            <div className="grid g2">
              <section className="card" aria-labelledby="h-how" style={{ padding: 24 }}>
                <div className="card-head">
                  <div>
                    <h2 id="h-how" style={{ fontSize: 21 }}>
                      How it works
                    </h2>
                    <p className="sub">Simple, and on your terms</p>
                  </div>
                </div>
                <ol className="info-list">
                  <li>
                    <span>
                      <b>Customers pay you directly</b> - in cash or by M-Pesa. The fee is yours from the start.
                    </span>
                  </li>
                  <li>
                    <span>
                      <b>Commission accrues on confirmation</b> - {COMMISSION_RATE * 100}% of each confirmed fee is added to your balance.
                    </span>
                  </li>
                  <li>
                    <span>
                      <b>Keep your listing visible</b> - at {fmt.kes(COMMISSION_BLOCK_LIMIT_KES)} unpaid, you are hidden until you settle.
                    </span>
                  </li>
                </ol>
                <div className="info-card" style={{ marginTop: 18 }}>
                  <h3>
                    <Icon name="shield" />
                    No surprises
                  </h3>
                  <p>
                    Settling clears your running balance immediately and restores directory visibility without altering your manual availability switch.
                  </p>
                </div>
              </section>
              <section className="card" aria-labelledby="h-mpesa" style={{ padding: 22 }}>
                <div className="card-head">
                  <div>
                    <h2 id="h-mpesa" style={{ fontSize: 19 }}>
                      Paying by M-Pesa
                    </h2>
                  </div>
                  <span className="chip c-ok">
                    <Icon name="check" />
                    STK Push
                  </span>
                </div>
                <p className="note">
                  One tap triggers an M-Pesa STK Push to your registered Kenyan phone number and logs the receipt automatically.
                </p>
              </section>
            </div>
          </div>
        </>
      );
    }

    /* ==================== 6. PERFORMANCE ==================== */
    if (routeInfo.route === 'performance') {

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Analytics</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                Performance
              </h1>
              <p className="masthead-sub">
                Your errands, ratings, earnings and commission, week by week.
              </p>
            </div>
          </div>

          {(() => {
            // F: requests answered before they timed out, last 30 days (same rule as the server).
            const since = Date.now() - 30 * 86_400_000;
            let answered = 0;
            let received = 0;
            for (const x of errands) {
              if (new Date(x.createdAt).getTime() < since) continue;
              const ok =
                Boolean(x.acceptedAt) ||
                ['accepted', 'in_progress', 'completed', 'confirmed'].includes(x.status) ||
                (x.status === 'rejected' && (x.endedBy ?? 'provider') === 'provider');
              const missed =
                (x.status === 'pending' && Date.now() >= requestDueMs(x)) ||
                (x.status === 'cancelled' && x.endedReason === 'timed_out');
              if (ok) answered += 1;
              if (ok || missed) received += 1;
            }
            const rate = received ? Math.round((answered / received) * 100) : null;
            return (
              <>
              <StrikeRecord summary={strikes} />
              <section className="card response-rate-card" aria-labelledby="rr-h">
                <div className="card-head">
                  <div>
                    <h2 id="rr-h">Response rate</h2>
                    <p className="sub">Requests you accepted or declined before they timed out, last 30 days.</p>
                  </div>
                  <strong className="num" style={{ fontSize: 28 }}>
                    {rate === null ? '-' : `${rate}%`}
                  </strong>
                </div>
                <p className="note">
                  {received
                    ? `${answered} of ${received} requests answered in time. Missing 3 in a row (or 2 Express) sets you offline until you switch back on.`
                    : 'No requests in the last 30 days yet.'}
                </p>
              </section>
              </>
            );
          })()}

          <LazyProviderAnalyticsDashboard
            rating={profile?.rating}
            ratingCount={profile?.ratingCount}
            commissionOwed={owedKes}
          />

          <button
            type="button"
            className="card moved-note"
            onClick={() => {
              setMoneyTab('statement');
              navigate('/provider/commission');
            }}
          >
            <Icon name="receipt" />
            <span>
              <strong>Looking for your earnings statement?</strong>
              <small>It now lives on the Earnings page, next to your commission and M-Pesa payments.</small>
            </span>
            <span className="moved-go">
              Open Earnings <Icon name="arrow" />
            </span>
          </button>
        </>
      );
    }

    /* ==================== 7. MY LISTING ==================== */
    return (
      <>
        <div className="page-head">
          <div>
            <div className="eyebrow">The shopfront</div>
            <h1 className="page-title" tabIndex={-1} id="page-h">
              My listing
            </h1>
            <p className="masthead-sub">
              {hasSavedListing
                ? 'The first impression, before a customer ever says hello.'
                : 'Save your service, Nyeri zone, and standard rate to unlock your provider desk.'}
            </p>
          </div>
          {hasSavedListing && !isEditingListing && (
            <button
              type="button"
              className="btn btn-primary"
              aria-label="Edit listing"
              onClick={() => {
                if (profile) {
                  setLiService(profile.serviceType);
                  setLiArea(profile.area);
                  setLiPrice(String(profile.price));
                  setLiExpressFee(profile.expressFee != null ? String(profile.expressFee) : '');
                }
                setLiError('');
                setIsEditingListing(true);
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
              Edit listing
            </button>
          )}
        </div>

        <div className="form-wrap">
          {hasSavedListing && !isEditingListing && profile ? (
            <section className="card form-card" aria-labelledby="saved-listing-heading">
              <div className="card-head">
                <div>
                  <h2 id="saved-listing-heading">Your active choices</h2>
                  <p className="sub">What customers in {profile.area} see right now</p>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Edit saved listing details"
                  title="Edit listing"
                  onClick={() => {
                    setLiService(profile.serviceType);
                    setLiArea(profile.area);
                    setLiPrice(String(profile.price));
                    setLiExpressFee(profile.expressFee != null ? String(profile.expressFee) : '');
                    setLiError('');
                    setIsEditingListing(true);
                  }}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                </button>
              </div>

              <div className="photo-editor" style={{ marginBottom: 18 }}>
                <div className="avatar" aria-hidden="true">
                  {avatarContent}
                </div>
                <div className="photo-editor-copy">
                  <strong style={{ display: 'block', fontSize: 15 }}>{user?.name || 'Provider'}</strong>
                  <p className="photo-editor-hint" style={{ marginTop: 2 }}>
                    {strikeExpressOffUntil
                      ? `Express off until ${strikeDay(strikeExpressOffUntil)} (${strikes?.activeCount ?? 2} strikes) · comes back automatically`
                      : profile.adminVerified
                      ? 'Admin approved · Express eligible'
                      : profile.expressEligible
                        ? 'Merit-eligible for Express errands'
                        : 'Standard tier · Earn 4.0★+ across 5+ rated errands or request Express review'}
                  </p>
                </div>
              </div>

              <dl className="job-detail-info">
                <div>
                  <dt>Service category</dt>
                  <dd>{profile.serviceType}</dd>
                </div>
                <div>
                  <dt>Operating area</dt>
                  <dd>{profile.area}</dd>
                </div>
                <div>
                  <dt>Standard fee</dt>
                  <dd className="num">{fmt.kes(profile.price)}</dd>
                </div>
                <div>
                  <dt>Express fee</dt>
                  <dd className="num">
                    {profile.expressFee != null ? fmt.kes(profile.expressFee) : 'Not offered'}
                  </dd>
                </div>
                <div>
                  <dt>Directory status</dt>
                  <dd>
                    {isBlocked
                      ? 'Paused (commission due)'
                      : strikes?.hidden
                        ? strikes.pausedUntil
                          ? `Hidden until at least ${strikeDay(strikes.pausedUntil)} (strikes)`
                          : 'Hidden until the Nyeri team finishes the review (strikes)'
                      : profile.isAvailable
                        ? 'Available in search'
                        : 'Offline'}
                  </dd>
                </div>
                <div>
                  <dt>Completed errands</dt>
                  <dd className="num">{profile.completedCount}</dd>
                </div>
              </dl>

              <div className="form-actions" style={{ marginTop: 18 }}>
                <span className="note">Click the edit icon anytime to adjust your zone, service or rates.</span>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setLiService(profile.serviceType);
                    setLiArea(profile.area);
                    setLiPrice(String(profile.price));
                    setLiExpressFee(profile.expressFee != null ? String(profile.expressFee) : '');
                    setLiError('');
                    setIsEditingListing(true);
                  }}
                >
                  Edit choices
                </button>
              </div>
            </section>
          ) : (
            <form className="card form-card" id="listing-form" onSubmit={handleSaveListing} noValidate>
              <section className="form-section" aria-labelledby="photo-editor-heading">
                <div className="form-section-head">
                  <h2 id="photo-editor-heading">Profile photo</h2>
                  <span>Optional</span>
                </div>
                <ProfilePhotoEditor
                  name={user?.name || 'Provider'}
                  avatarUrl={profilePhoto || null}
                  hint="JPG, PNG, or WebP up to 5 MB. Shown on your customer-facing listing."
                  status={photoStatus}
                  onSelectFile={handleChooseProfilePhoto}
                  onRemove={handleRemoveProfilePhoto}
                />
              </section>

              <div className="form-section">
                <div className="form-section-head">
                  <h2>What you offer</h2>
                  <span>01</span>
                </div>
                <div className="form form-2">
                  <div className="field">
                    <label htmlFor="li-svc">Service</label>
                    <div className="select-wrap">
                      <select
                        id="li-svc"
                        className="input"
                        value={liService}
                        onChange={(ev) => setLiService(ev.target.value as ServiceType)}
                      >
                        {SYSTEM_SERVICES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                      <Icon name="chevron" />
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="li-area">Area</label>
                    <div className="select-wrap">
                      <select
                        id="li-area"
                        className="input"
                        value={liArea}
                        onChange={(ev) => setLiArea(ev.target.value as Area)}
                      >
                        {SYSTEM_AREAS.map((a) => (
                          <option key={a} value={a}>
                            {a}
                          </option>
                        ))}
                      </select>
                      <Icon name="chevron" />
                    </div>
                  </div>
                </div>
              </div>

              <div className="form-section">
                <div className="form-section-head">
                  <h2>Your fees</h2>
                  <span>02</span>
                </div>
                <div className="form form-2">
                  <div className="field">
                    <label htmlFor="li-price">Standard fee · KES</label>
                    <input
                      id="li-price"
                      className="input num"
                      type="number"
                      inputMode="numeric"
                      min={FEE_MIN_KES}
                      max={FEE_MAX_KES}
                      step={1}
                      value={liPrice}
                      onChange={(ev) => setLiPrice(ev.target.value)}
                      required
                    />
                    <span className="hint">
                      Between {fmt.kes(FEE_MIN_KES)} and {fmt.kes(FEE_MAX_KES)}.
                    </span>
                  </div>
                  <div className="field">
                    <label htmlFor="li-exp">
                      Express fee · KES{' '}
                      <span style={{ fontWeight: 400, color: 'var(--muted)' }}>optional</span>
                    </label>
                    <input
                      id="li-exp"
                      className="input num"
                      type="number"
                      inputMode="numeric"
                      step={1}
                      value={liExpressFee}
                      placeholder="Not offered"
                      onChange={(ev) => setLiExpressFee(ev.target.value)}
                    />
                    <span className="hint">
                      At least your standard fee, up to {fmt.kes(EXPRESS_FEE_MAX_KES)}.
                    </span>
                  </div>
                </div>
                <p className="note" style={{ marginTop: 14 }}>
                  You keep {100 - COMMISSION_RATE * 100}% of every errand fee. Customers pay you directly; for Shopping errands, item costs are handled outside the platform.
                </p>
              </div>

              {liError && (
                <p className="err-global" role="alert">
                  {liError}
                </p>
              )}

              <div className="form-actions">
                <span className="note">Changes appear immediately in customer search.</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  {hasSavedListing && (
                    <button
                      type="button"
                      className="btn btn-quiet"
                      onClick={() => {
                        if (profile) {
                          setLiService(profile.serviceType);
                          setLiArea(profile.area);
                          setLiPrice(String(profile.price));
                          setLiExpressFee(profile.expressFee != null ? String(profile.expressFee) : '');
                        }
                        setLiError('');
                        setIsEditingListing(false);
                      }}
                    >
                      Cancel
                    </button>
                  )}
                  <button type="submit" className="btn btn-primary" disabled={savingListing}>
                    Save listing <Icon name="arrow" />
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </>
    );
  };

  const presenceStateClass = isBlocked
    ? 'paused'
    : profile?.isAvailable !== false
      ? 'on'
      : 'off';
  const presenceLabel = isBlocked
    ? 'Paused'
    : profile?.isAvailable !== false
      ? 'Available'
      : 'Offline';
  const presenceDotClass = isBlocked
    ? 'paused'
    : profile?.isAvailable !== false
      ? ''
      : 'off';

  return (
    <div
      className={`nec-workspace${routeInfo.route === 'chat' && chatThreads.length > 0 ? ' is-chat-route' : ''}`}
    >
      <a className="skip" href="#main">
        Skip to content
      </a>

      <div className="shell">
        <div
          className={`side-backdrop${drawerOpen ? ' is-open' : ''}`}
          aria-hidden="true"
          onClick={closeDrawer}
        />
        <nav
          className={`side${drawerOpen ? ' is-open' : ''}`}
          id="workspace-side-nav"
          aria-label="Main"
        >
          <div className="side-head">
            <a
              href="/provider/dashboard"
              className="brand"
              aria-label="Nyeri Errands Connect, overview"
              onClick={(ev) => {
                ev.preventDefault();
                closeDrawer();
                navigate(hasSavedListing ? '/provider/dashboard' : '/provider/listing');
              }}
            >
              <span className="brand-mark" aria-hidden="true">
                <BrandLogo bare className="w-[22px] h-[22px]" />
              </span>
              <span className="brand-word">
                <b>Nyeri</b>
                <span>Errands Connect</span>
              </span>
            </a>
            <button
              type="button"
              className="icon-btn side-close-btn"
              aria-label="Close navigation menu"
              onClick={closeDrawer}
            >
              <Icon name="x" />
            </button>
          </div>
          <p className="rail-label">Workspace</p>
          <div id="side-links">
            {navItems.map((n) => (
              <button
                key={n.id}
                type="button"
                className="nav-btn"
                aria-current={n.id === parentNav ? 'page' : undefined}
                disabled={!hasSavedListing && n.id !== 'listing' && n.id !== 'support'}
                onClick={() => {
                  closeDrawer();
                  navigate(n.path);
                }}
              >
                <Icon name={n.icon} />
                <span>{n.label}</span>
                {Boolean(n.count) && (
                  <span className="nav-count" aria-label={`${n.count} new requests`}>
                    {n.count}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="rail-spacer" />
          <div className="rail-card">
            <p className="kicker">Concierge desk</p>
            <p>
              A real person from the Nyeri team can help with commissions, customers or a difficult errand.
            </p>
            <button
              type="button"
              onClick={() => {
                closeDrawer();
                navigate('/provider/support');
              }}
            >
              Talk to us <Icon name="arrow" />
            </button>
          </div>
          <div className="rail-who">
            <div className="avatar" id="rail-avatar" aria-hidden="true">
              {avatarContent}
            </div>
            <div style={{ minWidth: 0 }}>
              <b id="rail-name">{user?.name || 'Provider'}</b>
              <span id="rail-sub">
                {profile?.serviceType || liService} · {profile?.area || liArea}
              </span>
            </div>
            <button
              type="button"
              className="rail-signout"
              onClick={() => {
                closeDrawer();
                handleLogout();
              }}
              title="Sign out"
            >
              Sign out
            </button>
          </div>
        </nav>

        <div className="stage">
          <header className="topbar">
            <div className="content" style={{ paddingBottom: 0 }}>
              <div className="topbar-in">
                <button
                  type="button"
                  className="icon-btn mobile-menu-btn"
                  aria-label={drawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
                  aria-expanded={drawerOpen}
                  aria-controls="workspace-side-nav"
                  onClick={toggleDrawer}
                >
                  <Icon name={drawerOpen ? 'x' : 'menu'} />
                </button>
                <a
                  href="/provider/dashboard"
                  className="mobile-brand"
                  aria-label="Nyeri Errands Connect, overview"
                  onClick={(ev) => {
                    ev.preventDefault();
                    navigate(hasSavedListing ? '/provider/dashboard' : '/provider/listing');
                  }}
                >
                  <span className="brand-mark" aria-hidden="true">
                    <BrandLogo bare className="w-5 h-5" />
                  </span>
                  <b>Nyeri</b>
                </a>
                <div className="crumbs" aria-hidden="true">
                  <span>Workspace</span>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  >
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                  <b id="crumb">{crumbLabels[routeInfo.route]}</b>
                </div>
                <div className="top-actions">
                  {hasSavedListing && profile && (
                    <div
                      className={`presence ${presenceStateClass}`}
                      id="presence"
                      aria-live="polite"
                    >
                      <div className="presence-seg">
                        <span className={`presence-dot ${presenceDotClass}`} aria-hidden="true" />
                        <span className="presence-label">{presenceLabel}</span>
                        <button
                          type="button"
                          className="switch"
                          role="switch"
                          aria-label="Available for errands"
                          aria-checked={profile.isAvailable}
                          disabled={isBlocked || busyKey === 'avail'}
                          onClick={handleToggleAvailability}
                        />
                      </div>
                      <span className="presence-div" aria-hidden="true" />
                      <div className="presence-seg">
                        <span className="presence-ico" aria-hidden="true">
                          <Icon name="bolt" />
                        </span>
                        <span className="presence-label">Express</span>
                        {strikeExpressOffUntil ? (
                          <button
                            type="button"
                            className="presence-note presence-strike"
                            title="Express is off because of your strikes. It comes back by itself."
                            onClick={() => navigate('/provider/performance#strikes')}
                          >
                            Off until {strikeDay(strikeExpressOffUntil)}
                          </button>
                        ) : profile.expressEligible ? (
                          <button
                            type="button"
                            className="switch express"
                            role="switch"
                            aria-label="Express requests"
                            aria-checked={profile.acceptsExpress}
                            disabled={isBlocked || !profile.isAvailable || busyKey === 'express'}
                            onClick={handleToggleExpress}
                          />
                        ) : profile.verificationRequested ? (
                          <span className="presence-note">In review</span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={busyKey === 'verify'}
                            onClick={handleRequestVerification}
                          >
                            Request Express
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <NotificationsDropdown
                    items={noticeItems}
                    serverNotifications={notifications}
                    onMarkServerRead={(id) => {
                      mockApi.markNotificationRead(id).catch(() => { });
                      setNotifications((prev) =>
                        prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)),
                      );
                    }}
                    onSelectServerNotification={(n) => {
                      if (
                        n.kind === 'support_ticket_reply' ||
                        n.kind === 'support_ticket_created'
                      ) {
                        navigate('/provider/support');
                      } else if (n.kind === 'payment_settled') {
                        navigate('/provider/commission');
                      } else if (n.errandId) {
                        navigate(`/errands/${n.errandId}`);
                      }
                    }}
                  />
                  <ThemePickerDropdown themeId={themeId} onSelect={setThemeId} />
                  <FontPickerDropdown />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Log out"
                    title="Sign out"
                    onClick={handleLogout}
                  >
                    <Icon name="logout" />
                  </button>
                  <div
                    className="avatar top-avatar"
                    id="who-avatar"
                    aria-hidden="true"
                    title={user?.name || 'Provider'}
                  >
                    {avatarContent}
                  </div>
                </div>
              </div>
            </div>
          </header>

          <div className="content">
            <main id="main" tabIndex={-1}>
              {renderMain()}
            </main>
          </div>
        </div>
      </div>

      <WorkspaceToastRegion toasts={toasts} />
      <WorkspaceConfirmDialog modal={confirmModal} onClose={() => setConfirmModal(null)} />
      <ReasonDialog modal={reasonModal} onClose={() => setReasonModal(null)} />

      {/* Complete Errand Dialog */}
      {completeErrandId && (
        <dialog
          ref={completeDlgRef}
          id="dlg-complete"
          aria-labelledby="dk-title"
          onCancel={(ev) => {
            ev.preventDefault();
            closeCompleteDialog();
          }}
        >
          <form className="dlg" onSubmit={handleCompleteSubmit}>
            <span className="kicker">Handover</span>
            <h2 id="dk-title">Mark this errand complete</h2>
            <p>
              The customer is asked to confirm (auto-confirmed after 48 hours). An optional photo of the handover or receipt helps if there is ever a question later.
            </p>
            <div className="field">
              <label htmlFor="proof-input">Proof photo (optional · JPG, PNG or WebP · max 2 MB)</label>
              <input
                id="proof-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="input"
                onChange={(ev) => {
                  if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
                  setProofError(null);
                  const f = ev.target.files?.[0] || null;
                  if (!f) {
                    setProofFile(null);
                    setProofPreviewUrl(null);
                    return;
                  }
                  if (!f.type.startsWith('image/') || f.size > 2 * 1024 * 1024) {
                    ev.target.value = '';
                    setProofError('Please choose a JPG, PNG, or WebP image under 2 MB.');
                    setProofFile(null);
                    setProofPreviewUrl(null);
                    return;
                  }
                  setProofFile(f);
                  setProofPreviewUrl(URL.createObjectURL(f));
                }}
              />
            </div>
            {proofError && (
              <p className="err-global" role="alert">
                {proofError}
              </p>
            )}
            {proofPreviewUrl && (
              <img className="proof" src={proofPreviewUrl} alt="Chosen proof photo" />
            )}
            <div className="dlg-actions">
              <button
                type="button"
                className="btn btn-quiet"
                onClick={closeCompleteDialog}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={completingJob}>
                Mark completed
              </button>
            </div>
          </form>
        </dialog>
      )}

      {/* Pay Commission Dialog */}
      {payOpen && (
        <dialog
          ref={payDlgRef}
          id="dlg-pay"
          aria-labelledby="dp-title"
          onCancel={(ev) => {
            ev.preventDefault();
            setActivePendingPayment(null);
            setPayOpen(false);
            loadWorkspace(true);
          }}
        >
          <div className="dlg" id="pay-form">
            <span className="kicker">Settle balance</span>
            <h2 id="dp-title">Pay commission</h2>
            <div className="dlg-amount">
              <span>Amount due</span>
              <b className="num">{fmt.kes(owedKes)}</b>
              <small>10% commission on confirmed errands</small>
            </div>
            <div className="field">
              <label htmlFor="dp-phone">M-Pesa phone number</label>
              <input
                id="dp-phone"
                className="input num"
                type="tel"
                placeholder="0712345678"
                value={payPhone}
                disabled={payingCommission || Boolean(activePendingPayment)}
                onChange={(ev) => setPayPhone(ev.target.value)}
              />
            </div>
            {payStatusMsg && (
              <p className="pay-status" role="status" aria-live="polite">
                {payStatusMsg}
              </p>
            )}
            <div className="dlg-actions">
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => {
                  setActivePendingPayment(null);
                  setPayOpen(false);
                  loadWorkspace(true);
                }}
              >
                Close
              </button>
              {owedKes > 0 && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={payingCommission || Boolean(activePendingPayment)}
                  onClick={handlePayCommissionSubmit}
                >
                  {activePendingPayment ? 'Waiting for PIN…' : 'Pay with M-Pesa'}
                </button>
              )}
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
};
