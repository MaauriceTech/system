import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BrandLogo } from '../components/common/BrandLogo';
import { mockApi } from '../services/mockApi';
import { realtime } from '../services/realtime';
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
} from '../types';
import {
  areaChartHtml,
  AUTO_CONFIRM_HOURS,
  AvatarContent,
  barChartHtml,
  byLocalDate,
  CHART_WEEKS,
  CHAT_MESSAGE_LIMIT,
  COMMISSION_BLOCK_LIMIT_KES,
  COMMISSION_RATE,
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
  miniSparkHtml,
  MS_DAY,
  MS_HOUR,
  MS_MIN,
  NotificationsDropdown,
  parseErrandDescription,
  PROFILE_PHOTO_MAX_BYTES,
  PROFILE_PHOTO_TYPES,
  ProfilePhotoEditor,
  ratingBarsHtml,
  REPLY_WINDOW_MIN,
  StarsView,
  SYSTEM_AREAS,
  SYSTEM_SERVICES,
  ThemePickerDropdown,
  TIME_ZONE,
  useChartTooltip,
  useMobileDrawer,
  useWorkspaceTheme,
  useWorkspaceToasts,
  WorkspaceConfirmDialog,
  WorkspaceNoticeItem,
  WorkspaceSupportDesk,
  WorkspaceToastRegion,
} from './workspaceCore';
import './workspace.css';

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
  return (
    Date.parse(e.createdAt) +
    (e.urgency === 'express' ? REPLY_WINDOW_MIN.express : REPLY_WINDOW_MIN.standard) * MS_MIN
  );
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
        const [errandRows, commRes, statsRes] = await Promise.all([
          mockApi.listMyErrands().catch(() => [] as Errand[]),
          mockApi
            .getCommission()
            .catch(() => ({ commissionOwed: prof?.commissionOwed || 0, commissionBlocked: prof?.commissionBlocked || false, threshold: 500, payments: [] })),
          mockApi.getProviderStats().catch(() => null),
        ]);
        setErrands(errandRows);
        setCommission(commRes);
        setStats(statsRes);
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

  const isActiveOverviewErrand = (e: Errand): boolean =>
    e.status === 'in_progress' || (e.status === 'accepted' && !isUpcomingAppointment(e));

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

  const ratingDistRecord = useMemo(() => {
    const base: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    (stats?.ratingDistribution || []).forEach((r) => {
      base[r.score] = r.count;
    });
    return base;
  }, [stats?.ratingDistribution]);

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
      body: 'County operations will review your listing and track record so you can accept urgent 30-minute Express errands before reaching 5 rated errands.',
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

  const handleJobAction = async (
    e: Errand,
    action: 'accept' | 'reject' | 'start',
  ) => {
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
    if (commLevel !== 'ok') {
      items.push({
        id: 'comm-warn',
        icon: 'alert',
        title: isBlocked ? 'Listing is paused' : 'Commission is close to the pause limit',
        detail: `${fmt.kes(owedKes)} outstanding. Settle via M-Pesa.`,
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
  }, [commLevel, isBlocked, owedKes, pendingRequests, errands, navigate]);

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
        label: 'Commission',
        short: 'Pay',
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
    commission: 'Commission',
    performance: 'Performance',
    listing: 'My listing',
    support: 'Support',
    support_thread: 'Support ticket',
  };

  const renderDeskRow = (e: Errand) => {
    const pending = isRequestOpen(e);
    const st = effectiveStatus(e);
    const cName = customerNameOf(e);
    return (
      <li key={e.id} className="desk-row">
        <div className="desk-person">
          <span className="request-avatar" aria-hidden="true">
            <AvatarContent name={cName} avatarUrl={customerAvatarOf(e)} />
          </span>
          <div>
            <strong>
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
            </strong>
            <p>{e.description}</p>
          </div>
        </div>
        <div className="desk-state">
          {pending && e.urgency === 'express' ? <ExpressChipEl /> : <StatusChipEl status={st} />}
          {pending ? (
            <small>{replyDeadlineBadge(e)}</small>
          ) : e.status === 'completed' ? (
            <small>{autoConfirmNote(e)}</small>
          ) : e.scheduledFor && e.status === 'accepted' ? (
            <small>Scheduled {fmt.when(e.scheduledFor)}</small>
          ) : null}
        </div>
        <span className="desk-fee num">{fmt.kes(e.serviceFee)}</span>
        <div className="desk-actions">
          <button
            type="button"
            className="btn"
            onClick={() => navigate(`/errands/${e.id}`)}
          >
            <Icon name="eye" />
            Brief
          </button>
          {pending ? (
            <button
              type="button"
              className="btn btn-ghost-danger"
              disabled={busyKey === `reject-${e.id}`}
              onClick={() => handleJobAction(e, 'reject')}
            >
              Decline
            </button>
          ) : isChatThreadStatus(e.status) ? (
            <button
              type="button"
              className="btn"
              onClick={() => navigate(`/messages/${e.id}`)}
            >
              <Icon name="chat" />
              Chat
            </button>
          ) : null}
          {pending && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busyKey === `accept-${e.id}`}
              onClick={() => handleJobAction(e, 'accept')}
            >
              Accept
            </button>
          )}
          {st === 'accepted' && !isUpcomingAppointment(e) && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busyKey === `start-${e.id}`}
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
              Mark complete
            </button>
          )}
        </div>
      </li>
    );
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
          <div className="stack">
            <section className="card">
              <div className="skel" style={{ height: 96 }} />
            </section>
            <section className="card">
              <div className="skel" />
              <div className="skel" />
            </section>
          </div>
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
      const activeList = errands
        .filter(isActiveOverviewErrand)
        .sort((a, b) => Number(b.status === 'in_progress') - Number(a.status === 'in_progress'));
      const upcomingList = errands
        .filter(isUpcomingAppointment)
        .sort((a, b) => Date.parse(a.scheduledFor!) - Date.parse(b.scheduledFor!));
      const todayStr = byLocalDate(new Date());
      const todaySched = upcomingList.filter((e) => byLocalDate(e.scheduledFor!) === todayStr);
      const futureSched = upcomingList.filter((e) => byLocalDate(e.scheduledFor!) !== todayStr);

      const recentFinished = errands
        .filter((e) => ['completed', 'confirmed', 'rejected', 'cancelled'].includes(e.status))
        .sort(
          (a, b) =>
            Date.parse(b.completedAt || b.createdAt) - Date.parse(a.completedAt || a.createdAt),
        )
        .slice(0, 4);

      const curWeekNet = weeklyNetSeries[weeklyNetSeries.length - 1]?.value || 0;
      const prevWeekNet = weeklyNetSeries[weeklyNetSeries.length - 2]?.value || 0;
      const netPct = prevWeekNet
        ? Math.round(((curWeekNet - prevWeekNet) / prevWeekNet) * 100)
        : null;

      const commPct = Math.min(100, Math.round((owedKes / COMMISSION_BLOCK_LIMIT_KES) * 100));
      const commStatusLabel = isBlocked
        ? 'Listing paused'
        : owedKes === 0
          ? 'Nothing due'
          : commLevel === 'warn'
            ? 'Near limit'
            : 'Below limit';

      const totalNet8w = weeklyNetSeries.reduce((s, r) => s + r.value, 0);
      const bestWeek = weeklyNetSeries.reduce(
        (best, r) => (r.value > best.value ? r : best),
        weeklyNetSeries[0] || { label: 'Now', value: 0 },
      );
      const totalErr8w = weeklyErrandsSeries.reduce((s, r) => s + r.value, 0);
      const avgNet = totalErr8w ? Math.round(totalNet8w / totalErr8w) : 0;

      return (
        <div className="provider-desk">
          <header className="desk-header">
            <div>
              <div className="desk-context">
                {profile?.serviceType || 'Provider'} · {profile?.area || 'Nyeri CBD'} · Overview
              </div>
              <h1 tabIndex={-1} id="page-h">
                Karibu tena, {(user?.name || 'Runner').split(' ')[0]}
              </h1>
              <p className="desk-sub">Here is how your desk is doing today.</p>
            </div>
            <div className="desk-header-actions">
              <span className="desk-date">{fmt.long.format(new Date())}</span>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate('/provider/requests')}
              >
                View jobs <Icon name="arrow" />
              </button>
            </div>
          </header>

          <div className="kpi-strip" role="group" aria-label="Key figures">
            <div data-w="queueCount">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Active errands</span>
                  <span className="kpi-icon">
                    <Icon name="jobs" />
                  </span>
                </div>
                <div className="kpi-value num">{activeList.length}</div>
                <div className="kpi-foot">
                  <div className="kpi-foot-left">
                    <span className={`chip ${pendingRequests.length ? 'c-info' : 'c-muted'}`}>
                      {pendingRequests.length} new request{pendingRequests.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="link"
                    onClick={() => navigate('/provider/requests')}
                  >
                    View <Icon name="arrow" />
                  </button>
                </div>
              </section>
            </div>

            <div data-w="money">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Commission due</span>
                  <span className="kpi-icon">
                    <Icon name="money" />
                  </span>
                </div>
                <div className="kpi-value num">
                  <span className="cur">KES</span>
                  {fmt.n.format(owedKes)}
                </div>
                <div className="kpi-foot">
                  <div className="kpi-foot-left">
                    <span className="kpi-note">{commStatusLabel}</span>
                    <span
                      className={`kpi-meter ${commLevel === 'ok' ? '' : commLevel}`}
                      role="img"
                      aria-label={`${fmt.kes(owedKes)} of ${fmt.kes(COMMISSION_BLOCK_LIMIT_KES)} limit`}
                    >
                      <span style={{ width: `${commPct}%` }} />
                    </span>
                  </div>
                  <button
                    type="button"
                    className="link"
                    onClick={() => navigate('/provider/commission')}
                  >
                    Details <Icon name="arrow" />
                  </button>
                </div>
              </section>
            </div>

            <div data-w="snapshot">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Net this week</span>
                  <span className="kpi-icon">
                    <Icon name="trend" />
                  </span>
                </div>
                <div className="kpi-value num">
                  <span className="cur">KES</span>
                  {fmt.n.format(curWeekNet)}
                </div>
                <div className="kpi-foot">
                  <div className="kpi-foot-left">
                    {netPct === null ? (
                      <span className="kpi-note">No prior week</span>
                    ) : netPct === 0 ? (
                      <span className="kpi-note">No change vs last week</span>
                    ) : (
                      <>
                        <span className={`delta${netPct < 0 ? ' down' : ''}`}>
                          <Icon name={netPct < 0 ? 'down' : 'up'} />
                          {Math.abs(netPct)}%
                        </span>
                        <span className="kpi-note">vs last week</span>
                      </>
                    )}
                  </div>
                  {miniSparkHtml(weeklyNetSeries) ? (
                    <span
                      style={{ display: 'contents' }}
                      dangerouslySetInnerHTML={{ __html: miniSparkHtml(weeklyNetSeries) }}
                    />
                  ) : null}
                </div>
              </section>
            </div>

            <div data-w="rating">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Customer rating</span>
                  <span className="kpi-icon">
                    <Icon name="star" />
                  </span>
                </div>
                <div className="kpi-value num">
                  {profile?.ratingCount ? profile.rating.toFixed(1) : '–'}
                  <span className="kpi-den">/ 5</span>
                </div>
                <div className="kpi-foot">
                  <StarsView rating={profile?.rating || 0} />
                  <span className="kpi-note">
                    {profile?.ratingCount || 0} review{profile?.ratingCount === 1 ? '' : 's'} ·{' '}
                    {profile?.completedCount || 0} done
                  </span>
                </div>
              </section>
            </div>
          </div>

          <div className="one-col">
            {/* Requests to review */}
            <section className="card">
              <div className="card-head">
                <div>
                  <h2>Requests to review</h2>
                  <p className="sub">New errands waiting for your reply</p>
                </div>
                <span className="count">{pendingRequests.length}</span>
              </div>
              {isBlocked ? (
                <div className="notice danger" role="alert">
                  <span className="notice-icon">
                    <Icon name="alert" />
                  </span>
                  <div className="notice-body">
                    <strong>You are hidden from customers until you pay {fmt.kes(owedKes)}.</strong>
                    <p>
                      Your availability setting has not changed. Customers can find you again as soon as the balance is settled.
                    </p>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => {
                        setPayStatusMsg('');
                        setPayOpen(true);
                      }}
                    >
                      Pay {fmt.kes(owedKes)} with M-Pesa
                    </button>
                  </div>
                </div>
              ) : commLevel === 'warn' ? (
                <div className="notice warn" role="alert">
                  <span className="notice-icon">
                    <Icon name="alert" />
                  </span>
                  <div className="notice-body">
                    <strong>You owe {fmt.kes(owedKes)} in commission.</strong>
                    <p>
                      At {fmt.kes(COMMISSION_BLOCK_LIMIT_KES)} you will be hidden from customers. Settling now keeps your listing visible.
                    </p>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setPayStatusMsg('');
                        setPayOpen(true);
                      }}
                    >
                      Pay now <Icon name="arrow" />
                    </button>
                  </div>
                </div>
              ) : null}
              {pendingRequests.length > 0 ? (
                <ul className="desk-list">{pendingRequests.map(renderDeskRow)}</ul>
              ) : (
                <p className="desk-empty">No requests waiting for a reply.</p>
              )}
            </section>

            {/* Active errands */}
            <section className="card">
              <div className="card-head">
                <div>
                  <h2>Active errands</h2>
                  <p className="sub">In progress or ready to start</p>
                </div>
                <span className="count">{activeList.length}</span>
              </div>
              {activeList.length > 0 ? (
                <ul className="desk-list">{activeList.map(renderDeskRow)}</ul>
              ) : (
                <p className="desk-empty">No errands in progress or ready to start.</p>
              )}
            </section>

            {/* Schedule */}
            <section className="card">
              <div className="card-head">
                <div>
                  <h2>Schedule</h2>
                  <p className="sub">Today and upcoming · Nairobi time</p>
                </div>
                <span className="count">{upcomingList.length}</span>
              </div>
              {upcomingList.length > 0 ? (
                <>
                  {[
                    ['Today', todaySched],
                    ['Upcoming', futureSched],
                  ]
                    .filter(([, rows]) => (rows as Errand[]).length > 0)
                    .map(([groupTitle, rows]) => (
                      <section key={groupTitle as string} className="schedule-group">
                        <h3>{groupTitle as string}</h3>
                        <ul className="schedule-list">
                          {(rows as Errand[]).map((e) => {
                            const d = new Date(e.scheduledFor!);
                            const day = new Intl.DateTimeFormat('en-GB', {
                              timeZone: TIME_ZONE,
                              day: 'numeric',
                            }).format(d);
                            const mon = new Intl.DateTimeFormat('en-GB', {
                              timeZone: TIME_ZONE,
                              month: 'short',
                            }).format(d);
                            const isNext = e.id === upcomingList[0].id;
                            return (
                              <li
                                key={e.id}
                                className={`schedule-row${isNext ? ' is-next' : ''}`}
                              >
                                <span className="sched-date" aria-hidden="true">
                                  <b>{day}</b>
                                  <span>{mon}</span>
                                </span>
                                <div className="sched-copy">
                                  <strong>
                                    <a
                                      className="job-link"
                                      href={`/errands/${e.id}`}
                                      onClick={(ev) => {
                                        ev.preventDefault();
                                        navigate(`/errands/${e.id}`);
                                      }}
                                    >
                                      <span>{customerNameOf(e)}</span>
                                      <span className="job-link-label">
                                        View details <Icon name="arrow" />
                                      </span>
                                    </a>
                                  </strong>
                                  <p>
                                    {e.description} · {fmt.when(e.scheduledFor)}
                                  </p>
                                </div>
                                {isNext ? (
                                  <span className="schedule-next">Next appointment</span>
                                ) : (
                                  <StatusChipEl status={e.status} />
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    ))}
                </>
              ) : (
                <p className="desk-empty">No upcoming appointments.</p>
              )}
            </section>

            {/* Commission card */}
            <section className="card">
              <div className="card-head">
                <div>
                  <h2>Commission</h2>
                  <p className="sub">Settle your running balance</p>
                </div>
                {isBlocked ? (
                  <span className="chip c-danger">Listing paused</span>
                ) : owedKes > 0 ? (
                  <span className="chip c-warn">Payment due</span>
                ) : (
                  <span className="chip c-ok">
                    <Icon name="check" />
                    Clear
                  </span>
                )}
              </div>
              <div className="status-list">
                <div className="status-item">
                  <div className="status-copy">
                    <b>{owedKes ? `${fmt.kes(owedKes)} outstanding` : 'Nothing outstanding'}</b>
                    <span>
                      {isBlocked
                        ? 'Listing paused until settled'
                        : owedKes
                          ? `${fmt.kes(Math.max(0, COMMISSION_BLOCK_LIMIT_KES - owedKes))} before your listing is paused`
                          : 'You keep 90% of every fee'}
                    </span>
                  </div>
                  {owedKes > 0 && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        setPayStatusMsg('');
                        setPayOpen(true);
                      }}
                    >
                      Pay with M-Pesa <Icon name="arrow" />
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Recent activity */}
            <section className="card">
              <div className="card-head">
                <div>
                  <h2>Recent activity</h2>
                  <p className="sub">Handovers and finished errands</p>
                </div>
                <button
                  type="button"
                  className="link"
                  onClick={() => navigate('/provider/requests')}
                >
                  All jobs <Icon name="arrow" />
                </button>
              </div>
              {recentFinished.length > 0 ? (
                <ul className="desk-list">
                  {recentFinished.map((e) => (
                    <li key={e.id} className="activity-row">
                      <span className="request-avatar" aria-hidden="true">
                        <AvatarContent
                          name={customerNameOf(e)}
                          avatarUrl={customerAvatarOf(e)}
                        />
                      </span>
                      <div className="activity-copy">
                        <div>
                          <strong>
                            <a
                              className="job-link"
                              href={`/errands/${e.id}`}
                              onClick={(ev) => {
                                ev.preventDefault();
                                navigate(`/errands/${e.id}`);
                              }}
                            >
                              <span>{customerNameOf(e)}</span>
                            </a>
                          </strong>
                          <StatusChipEl status={effectiveStatus(e)} />
                        </div>
                        <p>
                          {e.description} · <span className="num">{fmt.kes(e.serviceFee)}</span>
                        </p>
                        {e.status === 'completed' && (
                          <span className="auto-note">{autoConfirmNote(e)}</span>
                        )}
                      </div>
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
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="desk-empty">No finished errands yet.</p>
              )}
            </section>

            {/* Earnings trend */}
            <section className="card">
              <div className="card-head">
                <div>
                  <h2>Earnings</h2>
                  <p className="sub">
                    Net after {COMMISSION_RATE * 100}% commission · last {CHART_WEEKS} weeks
                  </p>
                </div>
                <span className="chip c-muted">Weekly</span>
              </div>
              <div className="trend-grid">
                <div
                  className="trend-chart"
                  dangerouslySetInnerHTML={{
                    __html: areaChartHtml('', weeklyNetSeries, 'KES', (v) => fmt.kes(v), {
                      w: 880,
                      h: 230,
                      title: false,
                    }),
                  }}
                />
                <div className="trend-stats">
                  <div>
                    <span>Total kept</span>
                    <b className="num">{fmt.kes(totalNet8w)}</b>
                  </div>
                  <div>
                    <span>Best week</span>
                    <b className="num">{fmt.kes(bestWeek.value)}</b>
                    <small>{bestWeek.label}</small>
                  </div>
                  <div>
                    <span>Average errand</span>
                    <b className="num">{fmt.kes(avgNet)}</b>
                    <small>{totalErr8w} completed</small>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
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
                    <b>30 minutes</b>
                  </div>
                  <div className="promise-row">
                    <span>Standard window</span>
                    <b>12 hours</b>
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
      const cName = jobDetailData?.customer?.name || customerNameOf(e);
      const cPhone = jobDetailData?.customer?.phone || '';
      const canSeeContact = ['accepted', 'in_progress', 'completed', 'confirmed'].includes(st);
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
                      {canSeeContact ? cPhone || 'Coordinate in Chat' : maskPhone(cPhone)}
                    </dd>
                  </div>
                  <div>
                    <dt>Settlement</dt>
                    <dd>Direct Cash / M-Pesa</dd>
                  </div>
                </dl>
                {!canSeeContact && (
                  <p className="note detail-contact-note">
                    The full phone number and private Chat open when you accept this request.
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
      const pct = Math.min(100, Math.round((owedKes / COMMISSION_BLOCK_LIMIT_KES) * 100));
      const C = 326.73;
      const offset = C - (C * pct) / 100;
      const statusText = isBlocked
        ? 'Your listing is paused until this is settled.'
        : commLevel === 'warn'
          ? 'You are close to the visibility limit.'
          : owedKes === 0
            ? 'Your balance is clear. You are fully visible.'
            : `${fmt.kes(COMMISSION_BLOCK_LIMIT_KES - owedKes)} before your listing is paused.`;

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">The ledger</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                Commission
              </h1>
              <p className="masthead-sub">
                Review your running 10% platform balance and settle via M-Pesa STK Push.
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
                    <h2 id="h-balance">Amount outstanding</h2>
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
                      {fmt.kes(owedKes)}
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
                        strokeDashoffset={offset}
                      />
                    </svg>
                    <div className="gauge-center">
                      <b className="num">{pct}%</b>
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
                    <span style={{ width: `${pct}%` }} />
                  </div>
                  <div className="meter-legend num">
                    <span>KES 0</span>
                    <span>Hidden from customers at {fmt.kes(COMMISSION_BLOCK_LIMIT_KES)}</span>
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

              <section className="card" aria-labelledby="h-hist" style={{ padding: 24 }}>
                <div className="card-head">
                  <div>
                    <h2 id="h-hist">Payment history</h2>
                    <p className="sub">M-Pesa STK Push settlements and receipts</p>
                  </div>
                  <span className="state-icon" style={{ width: 38, height: 38, borderRadius: 12 }}>
                    <Icon name="receipt" />
                  </span>
                </div>
                {commission.payments.length > 0 ? (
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
                        {commission.payments.map((r) => {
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
      const totalErrands8w = weeklyErrandsSeries.reduce((s, r) => s + r.value, 0);
      const totalNet8w = weeklyNetSeries.reduce((s, r) => s + r.value, 0);
      const avgPer = totalErrands8w ? Math.round(totalNet8w / totalErrands8w) : 0;
      const bestWeek = weeklyNetSeries.reduce(
        (b, r) => (r.value > b.value ? r : b),
        weeklyNetSeries[0] || { label: 'Now', value: 0 },
      );

      const stmtTotals = filteredStatementRows.reduce(
        (acc, r) => ({
          gross: acc.gross + r.gross,
          commission: acc.commission + r.commission,
          net: acc.net + r.net,
        }),
        { gross: 0, commission: 0, net: 0 },
      );

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Eight weeks</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                Performance
              </h1>
              <p className="masthead-sub">
                An honest read of your craft, week by week. No vanity metrics.
              </p>
            </div>
          </div>

          <div className="grid g3" style={{ marginBottom: 18 }}>
            <section className="card kpi">
              <div className="kpi-label">Current rating</div>
              <div className="kpi-value">
                {profile?.ratingCount ? profile.rating.toFixed(1) : '–'}
              </div>
              <div className="kpi-sub">
                {profile?.ratingCount ? (
                  <>
                    <StarsView rating={profile.rating} /> {profile.ratingCount} ratings
                  </>
                ) : (
                  'No ratings yet'
                )}
              </div>
            </section>
            <section className="card kpi">
              <div className="kpi-label">Errands in 8 weeks</div>
              <div className="kpi-value">{totalErrands8w}</div>
              <div className="kpi-sub">Across your book</div>
            </section>
            <section className="card kpi">
              <div className="kpi-label">You kept</div>
              <div className="kpi-value">
                <span className="cur">KES</span>
                {fmt.n.format(totalNet8w)}
              </div>
              <div className="kpi-sub">
                Average <b>{fmt.kes(avgPer)}</b> per errand
              </div>
            </section>
          </div>

          <div className="section-rule">
            <h2>Eight weeks, quietly measured.</h2>
            <span>Weeks start Monday · Africa/Nairobi</span>
          </div>

          <div className="perf-layout">
            <section className="card" style={{ padding: 24 }}>
              <div
                dangerouslySetInnerHTML={{
                  __html: areaChartHtml('What you kept per week', weeklyNetSeries, 'KES', (v) =>
                    fmt.kes(v),
                  ),
                }}
              />
              <div className="chart-legend">
                <span>
                  <i />
                  You keep after {COMMISSION_RATE * 100}% commission
                </span>
                <span>
                  <i className="dashed" />
                  Best week: {bestWeek.label} · {fmt.kes(bestWeek.value)}
                </span>
              </div>
            </section>
            <div className="col">
              <section className="card" style={{ padding: 24 }}>
                <div
                  dangerouslySetInnerHTML={{
                    __html: barChartHtml(
                      'Errands per week',
                      weeklyErrandsSeries,
                      'Count',
                      (v) => `${v} errand${v === 1 ? '' : 's'}`,
                      { w: 360, h: 230, l: 26, r: 6, showLatestLabel: true },
                    ),
                  }}
                />
              </section>
              <section className="card" style={{ padding: 24 }}>
                <div
                  dangerouslySetInnerHTML={{ __html: ratingBarsHtml(ratingDistRecord) }}
                />
              </section>
            </div>
          </div>

          <section className="card statement" aria-labelledby="statement-heading">
            <div className="card-head">
              <div>
                <h2 id="statement-heading">Earnings statement</h2>
                <p className="sub">
                  Filter weekly earnings by date. Commission due now is your live running balance.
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
                        <dd className="num">{fmt.kes(stmtTotals.gross)}</dd>
                      </div>
                      <div>
                        <dt>Commission accrued</dt>
                        <dd className="num">{fmt.kes(stmtTotals.commission)}</dd>
                      </div>
                      <div>
                        <dt>Net earnings</dt>
                        <dd className="num">{fmt.kes(stmtTotals.net)}</dd>
                      </div>
                      <div>
                        <dt>Commission due now</dt>
                        <dd className="num">{fmt.kes(owedKes)}</dd>
                      </div>
                    </dl>
                    <div className="table-wrap">
                      <table className="table num">
                        <thead>
                          <tr>
                            <th scope="col">Week starting</th>
                            <th scope="col">Gross fees</th>
                            <th scope="col">Commission</th>
                            <th scope="col">Net earnings</th>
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
          </section>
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
                    {profile.adminVerified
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
                        {profile.expressEligible ? (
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
