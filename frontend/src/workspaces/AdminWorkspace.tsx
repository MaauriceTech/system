import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { BrandLogo } from '../components/common/BrandLogo';
import {
  LazyAdminAnalyticsDashboard,
  LazyCommissionTrendChart,
} from '../components/analytics/LazyDashboards';
import { WeeklyTrendChart } from '../components/analytics/WeeklyTrendChart';
import { lastNWeekStarts, weeklyVolume } from '../services/rules/analytics';
import { mockApi } from '../services/mockApi';
import { realtime } from '../services/realtime';
import { requestDueMs } from '../services/rules/lifecycle';
import { useAppStore } from '../store';
import {
  AdminStats,
  AppError,
  Area,
  CommissionPayment,
  Errand,
  Notification,
  ProviderProfile,
  Rating,
  Report,
  ServiceType,
  SupportTicket,
  SupportTicketStatus,
  User,
  Strike,
  StrikeSummary,
  ReportSeverity,
  AdminIdCheck,
} from '../types';
import {
  AvatarContent,
  COMMISSION_BLOCK_LIMIT_KES,
  COMMISSION_WARN_KES,
  ConfirmModalState,
  csvCell,
  downloadTextFile,
  fmt,
  formatMonthYear,
  getNairobiMondayUtc,
  I,
  Icon,
  maskPhone,
  MS_DAY,
  NotificationsDropdown,
  parseErrandDescription,
  SUPPORT_CATEGORY_LABEL,
  SUPPORT_CATEGORY_SHORT,
  SUPPORT_STATUS_META,
  ThemePickerDropdown,
  FontPickerDropdown,
  TextSizeDropdown,
  timeAgo,
  useChartTooltip,
  useMobileDrawer,
  useWorkspaceTheme,
  useWorkspaceToasts,
  WorkspaceConfirmDialog,
  ReasonDialog,
  ReasonDialogState,
  WorkspaceNoticeItem,
  WorkspaceToastRegion,
  EmptyNote,
  PageSkeleton,
} from './workspaceCore';
import {
  AdminBalancesList,
  AdminCustomersList,
  AdminErrandsList,
  AdminProvidersList,
  AdminSettlementsList,
} from './AdminCalmLists';
import './workspace.css';
import './idCheckLock.css';
import { AdminIdChecks, ID_REUPLOAD_REASONS } from './AdminIdChecks';
import { AdminStrikeCard } from './StrikePanels';
import { strikeDay } from './strikeDates';
import { CountUp } from '../components/common/CountUp';
import {
  SEVERITY_TEXT,
  categoryLabel,
  isReportLate,
  reportAboutName,
  reportDueMs,
  reportTitle,
  spanText,
} from './incidentReports';
import './incidentReports.css';

type AdminRoute =
  | 'overview'
  | 'errands'
  | 'errand'
  | 'providers'
  | 'provider'
  | 'insights'
  | 'verification'
  | 'finance'
  | 'support'
  | 'thread';

type AdminErrandFilter = 'open' | 'all' | 'dispute' | 'done';
type AdminProviderFilter = 'all' | 'online' | 'pending' | 'risk' | 'customers';

const STATUS_MAP: Record<string, [string, keyof typeof I, string]> = {
  pending: ['c-info', 'clock', 'New'],
  accepted: ['c-ok', 'check', 'Accepted'],
  in_progress: ['c-ok', 'arrow', 'Underway'],
  completed: ['c-warn', 'clock', 'Awaiting confirm'],
  confirmed: ['c-ok', 'check', 'Confirmed'],
  rejected: ['c-muted', 'x', 'Declined'],
  cancelled: ['c-muted', 'x', 'Cancelled'],
  expired: ['c-muted', 'clock', 'Expired'],
};

interface AdminProviderRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  userStatus: 'active' | 'suspended';
  joined: string;
  service: ServiceType;
  area: Area;
  price: number;
  expressFee: number | null;
  avatarUrl: string | null;
  rating: number;
  ratingCount: number;
  completed: number;
  online: boolean;
  verified: boolean;
  verificationPending: boolean;
  verificationSubmittedAt: string | null;
  expressEligible: boolean;
  owedKes: number;
  isBlocked: boolean;
  lastPaymentAt: string | null;
  lastPaymentKes: number;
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

const LevelChipEl: React.FC<{ isBlocked: boolean; owedKes: number }> = ({
  isBlocked,
  owedKes,
}) => {
  if (isBlocked || owedKes >= COMMISSION_BLOCK_LIMIT_KES) {
    return (
      <span className="chip c-danger">
        <Icon name="alert" />
        Blocked
      </span>
    );
  }
  if (owedKes >= COMMISSION_WARN_KES) {
    return (
      <span className="chip c-warn">
        <Icon name="alert" />
        Near limit
      </span>
    );
  }
  return (
    <span className="chip c-ok">
      <Icon name="check" />
      OK
    </span>
  );
};

export const AdminWorkspace: React.FC = () => {
  const location = useLocation();
  const params = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const currentSession = useAppStore((s) => s.currentSession);
  const adminUser = currentSession?.user;

  const { themeId, setThemeId } = useWorkspaceTheme();
  useChartTooltip();
  const { toasts, toast } = useWorkspaceToasts();
  const { drawerOpen, closeDrawer, toggleDrawer } = useMobileDrawer(location.pathname);

  const routeInfo = useMemo((): {
    route: AdminRoute;
    key: string;
    threadKind?: 'report' | 'ticket';
  } => {
    const p = location.pathname;
    if ((p.startsWith('/admin/errands/') || p.startsWith('/errands/')) && params.id) {
      return { route: 'errand', key: params.id };
    }
    if (p.startsWith('/admin/errands')) return { route: 'errands', key: '' };
    if (p.startsWith('/admin/providers/') && params.id) {
      return { route: 'provider', key: params.id };
    }
    if (p.startsWith('/admin/users') || p.startsWith('/admin/providers')) {
      return { route: 'providers', key: '' };
    }
    if (p.startsWith('/admin/insights')) return { route: 'insights', key: '' };
    if (p.startsWith('/admin/verification')) return { route: 'verification', key: '' };
    if (p.startsWith('/admin/commissions') || p.startsWith('/admin/finance')) {
      return { route: 'finance', key: '' };
    }
    if (p.startsWith('/admin/support/tickets/') && params.id) {
      return { route: 'thread', key: params.id, threadKind: 'ticket' };
    }
    if ((p.startsWith('/admin/support/') || p.startsWith('/admin/reports/')) && params.id) {
      return { route: 'thread', key: params.id, threadKind: 'report' };
    }
    if (p.startsWith('/admin/support') || p.startsWith('/admin/reports')) {
      return { route: 'support', key: '' };
    }
    return { route: 'overview', key: '' };
  }, [location.pathname, params.id]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [routeInfo.route, routeInfo.key]);

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [errands, setErrands] = useState<Errand[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [providerRows, setProviderRows] = useState<AdminProviderRow[]>([]);
  const [payments, setPayments] = useState<CommissionPayment[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [supportQuery, setSupportQuery] = useState('');
  const [supportStatus, setSupportStatus] = useState<'all' | SupportTicketStatus>('all');
  const [supportFrom, setSupportFrom] = useState<'all' | 'customer' | 'provider'>('all');
  const [supportShown, setSupportShown] = useState(8);
  const [reportView, setReportView] = useState<'review' | 'upheld' | 'dismissed' | 'runners' | 'customers'>('review');
  const [reportsShown, setReportsShown] = useState(8);
  /** Strike record of the runner in the open report (detail page). */
  const [reportRecord, setReportRecord] = useState<{ providerId: string; activeCount: number } | null>(null);
  const [activeTicketDetail, setActiveTicketDetail] = useState<SupportTicket | null>(null);
  const [ticketDetailLoading, setTicketDetailLoading] = useState(false);
  const [adminReplyBody, setAdminReplyBody] = useState('');
  const [adminReplyBusy, setAdminReplyBusy] = useState(false);

  const [eFilter, setEFilter] = useState<AdminErrandFilter>('open');
  const [pFilter, setPFilter] = useState<AdminProviderFilter>('all');
  const [errandQuery, setErrandQuery] = useState('');
  const [providerQuery, setProviderQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);
  const [reasonModal, setReasonModal] = useState<ReasonDialogState | null>(null);
  /** New runners waiting for an ID review (shown above the Express queue on Verification). */
  const [idChecks, setIdChecks] = useState<AdminIdCheck[]>([]);
  const [strikeSummary, setStrikeSummary] = useState<StrikeSummary | null>(null);
  const [strikeBusy, setStrikeBusy] = useState<string | null>(null);

  const [adminErrandDetail, setAdminErrandDetail] = useState<{
    errand: Errand;
    customer: User;
    provider: User;
    providerProfile: ProviderProfile;
    rating?: Rating | null;
    report?: Report | null;
    isUnresponsive?: boolean;
  } | null>(null);
  const [adminErrandLoading, setAdminErrandLoading] = useState(false);

  const [adminProviderDetail, setAdminProviderDetail] = useState<{
    profile: ProviderProfile;
    user: User;
  } | null>(null);
  const [adminProviderLoading, setAdminProviderLoading] = useState(false);

  const loadAdminWorkspace = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [
        statsRes,
        allErrands,
        allUsers,
        verifReqs,
        commOverview,
        reportList,
        ticketList,
        notifList,
        idCheckList,
      ] = await Promise.all([
        mockApi.getAdminStats(),
        mockApi.listAllErrands().catch(() => [] as Errand[]),
        mockApi.listUsers().catch(() => [] as User[]),
        mockApi
          .listVerificationRequests()
          .catch(() => [] as Array<{ provider: User; profile: ProviderProfile }>),
        mockApi.getAdminCommissionOverview().catch(() => ({
          totalCollected: 0,
          totalOwed: 0,
          blockedCount: 0,
          payments: [] as CommissionPayment[],
          providersOwing: [] as Array<{
            provider: User;
            user: User;
            profile: ProviderProfile;
          }>,
        })),
        mockApi.listReports().catch(() => [] as Report[]),
        mockApi.listSupportTickets().catch(() => [] as SupportTicket[]),
        mockApi.listNotifications().catch(() => [] as Notification[]),
        mockApi.listIdChecks().catch(() => null),
      ]);

      if (idCheckList) setIdChecks(idCheckList);
      const provUsers = allUsers.filter((u) => u.role === 'provider');
      const verifMap = new Map(verifReqs.map((v) => [v.profile.userId, v]));
      const owingMap = new Map(
        commOverview.providersOwing.map((o) => [o.profile.userId, o]),
      );
      const storeProfiles = useAppStore.getState().profiles;

      const builtProviders: AdminProviderRow[] = provUsers
        .filter((u) => {
          const inStore = storeProfiles.find((sp) => sp.userId === u.id);
          return Boolean(
            u.providerProfile ||
            u.hasListing ||
            inStore ||
            owingMap.has(u.id) ||
            verifMap.has(u.id),
          );
        })
        .map((u) => {
          const verifEntry = verifMap.get(u.id);
          const verif = verifEntry?.profile;
          const owingEntry = owingMap.get(u.id);
          const owing = owingEntry?.profile;
          const inStore = storeProfiles.find((sp) => sp.userId === u.id);
          const prof = u.providerProfile || inStore;

          const owedKes =
            owing?.commissionOwed ??
            prof?.commissionOwed ??
            verif?.commissionOwed ??
            0;
          const isBlocked =
            Boolean(owing?.commissionBlocked) ||
            Boolean(prof?.commissionBlocked) ||
            owedKes >= COMMISSION_BLOCK_LIMIT_KES;

          const provPayments = commOverview.payments
            .filter((pm) => pm.providerId === u.id && pm.status === 'success')
            .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

          const available =
            prof?.isAvailable ??
            owing?.isAvailable ??
            verif?.isAvailable ??
            false;

          return {
            id: u.id,
            name: u.name,
            email: u.email,
            phone: u.phone || verifEntry?.provider.phone || owingEntry?.user.phone || '',
            userStatus: u.status,
            joined: formatMonthYear(u.createdAt),
            service:
              prof?.serviceType ||
              owing?.serviceType ||
              verif?.serviceType ||
              'Shopping',
            area:
              prof?.area ||
              owing?.area ||
              verif?.area ||
              'Nyeri CBD',
            price: prof?.price ?? verif?.price ?? 300,
            expressFee: prof?.expressFee ?? verif?.expressFee ?? null,
            avatarUrl: prof?.avatarUrl ?? verif?.avatarUrl ?? null,
            rating: prof?.rating ?? verif?.rating ?? 0,
            ratingCount: prof?.ratingCount ?? verif?.ratingCount ?? 0,
            completed:
              prof?.completedCount ??
              owing?.completedCount ??
              verif?.completedCount ??
              0,
            online: u.status === 'active' && !isBlocked && Boolean(available),
            verified: Boolean(prof?.adminVerified ?? verif?.adminVerified),
            verificationPending: Boolean(verif || prof?.verificationRequested),
            verificationSubmittedAt:
              verif?.verificationRequestedAt || prof?.verificationRequestedAt || null,
            expressEligible:
              u.status === 'active' &&
              Boolean(prof?.expressEligible ?? verif?.expressEligible),
            owedKes,
            isBlocked,
            lastPaymentAt: provPayments[0]?.createdAt || null,
            lastPaymentKes: provPayments[0]?.amount || 0,
          };
        });

      // Also include any pending verification requests not yet in allUsers
      verifReqs.forEach((vr) => {
        if (!builtProviders.some((bp) => bp.id === vr.profile.userId)) {
          builtProviders.push({
            id: vr.profile.userId,
            name: vr.provider.name,
            email: vr.provider.email,
            phone: vr.provider.phone || '',
            userStatus: vr.provider.status,
            joined: formatMonthYear(vr.provider.createdAt),
            service: vr.profile.serviceType,
            area: vr.profile.area,
            price: vr.profile.price,
            expressFee: vr.profile.expressFee,
            avatarUrl: vr.profile.avatarUrl ?? null,
            rating: vr.profile.rating,
            ratingCount: vr.profile.ratingCount,
            completed: vr.profile.completedCount,
            online:
              vr.provider.status === 'active' &&
              !vr.profile.commissionBlocked &&
              Boolean(vr.profile.isAvailable),
            verified: vr.profile.adminVerified,
            verificationPending: true,
            verificationSubmittedAt: vr.profile.verificationRequestedAt,
            expressEligible:
              vr.provider.status === 'active' && Boolean(vr.profile.expressEligible),
            owedKes: vr.profile.commissionOwed,
            isBlocked: vr.profile.commissionBlocked,
            lastPaymentAt: null,
            lastPaymentKes: 0,
          });
        }
      });

      setStats(statsRes);
      setErrands(allErrands);
      setUsers(allUsers);
      setProviderRows(builtProviders);
      setPayments(commOverview.payments);
      setReports(reportList);
      setSupportTickets(ticketList);
      setNotifications(notifList);
      setError(null);
    } catch (err) {
      if (!silent) {
        setError((err as AppError)?.message || 'The operations workspace could not load.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminWorkspace();
    const u1 = realtime.subscribe('errand:updated', () => loadAdminWorkspace(true));
    const u2 = realtime.subscribe('payment:updated', () => loadAdminWorkspace(true));
    const u3 = realtime.subscribe('notification:created', () => loadAdminWorkspace(true));
    return () => {
      u1();
      u2();
      u3();
    };
  }, [loadAdminWorkspace]);

  // Report detail: show the runner's active strikes next to the decision.
  const reportRunnerId =
    routeInfo.route === 'thread' && routeInfo.threadKind === 'report'
      ? (() => {
          const r = reports.find((x) => x.id === routeInfo.key);
          return r && r.againstRole !== 'customer' ? r.provider?.userId || '' : '';
        })()
      : '';
  useEffect(() => {
    if (!reportRunnerId) {
      setReportRecord(null);
      return;
    }
    let cancelled = false;
    mockApi
      .getProviderStrikes(reportRunnerId)
      .then((sum) => {
        if (!cancelled) setReportRecord({ providerId: reportRunnerId, activeCount: sum.activeCount });
      })
      .catch(() => {
        if (!cancelled) setReportRecord(null);
      });
    return () => {
      cancelled = true;
    };
  }, [reportRunnerId, reports]);

  useEffect(() => {
    if (
      routeInfo.route !== 'thread' ||
      routeInfo.threadKind !== 'ticket' ||
      !routeInfo.key
    ) {
      setActiveTicketDetail(null);
      setTicketDetailLoading(false);
      setAdminReplyBody('');
      return;
    }
    let cancelled = false;
    setTicketDetailLoading(true);
    mockApi
      .getSupportTicket(routeInfo.key)
      .then((res) => {
        if (!cancelled) setActiveTicketDetail(res);
      })
      .catch(() => {
        if (!cancelled) setActiveTicketDetail(null);
      })
      .finally(() => {
        if (!cancelled) setTicketDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [routeInfo.route, routeInfo.threadKind, routeInfo.key]);

  useEffect(() => {
    if (routeInfo.route !== 'errand' || !routeInfo.key) {
      setAdminErrandDetail(null);
      setAdminErrandLoading(false);
      return;
    }
    let cancelled = false;
    setAdminErrandLoading(true);
    mockApi
      .getErrand(routeInfo.key)
      .then((res) => {
        if (!cancelled) setAdminErrandDetail(res);
      })
      .catch(() => {
        if (!cancelled) setAdminErrandDetail(null);
      })
      .finally(() => {
        if (!cancelled) setAdminErrandLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [routeInfo.route, routeInfo.key]);

  useEffect(() => {
    if (routeInfo.route !== 'provider' || !routeInfo.key) {
      setAdminProviderDetail(null);
      setAdminProviderLoading(false);
      return;
    }
    if (providerRows.some((x) => x.id === routeInfo.key)) {
      setAdminProviderDetail(null);
      setAdminProviderLoading(false);
      return;
    }
    let cancelled = false;
    setAdminProviderLoading(true);
    mockApi
      .getProvider(routeInfo.key)
      .then((res) => {
        if (!cancelled) setAdminProviderDetail({ profile: res.profile, user: res.user });
      })
      .catch(() => {
        if (!cancelled) setAdminProviderDetail(null);
      })
      .finally(() => {
        if (!cancelled) setAdminProviderLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [routeInfo.route, routeInfo.key, providerRows]);

  useEffect(() => {
    setStrikeSummary(null);
    if (routeInfo.route !== 'provider' || !routeInfo.key) return;
    let cancelled = false;
    mockApi
      .getProviderStrikes(routeInfo.key)
      .then((res) => {
        if (!cancelled) setStrikeSummary(res);
      })
      .catch(() => {
        if (!cancelled)
          setStrikeSummary({ activeCount: 0, level: 0, expressOffUntil: null, pausedUntil: null, reviewPending: false, hidden: false, strikes: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [routeInfo.route, routeInfo.key]);

  const handleClearStrikeReview = (providerId: string) => {
    const until = strikeSummary?.pausedUntil;
    setConfirmModal({
      title: 'Clear this runner after review?',
      body: until
        ? `They stay hidden until the 7-day pause ends on ${strikeDay(until)}, then come back automatically. Their strikes stay on record. They get a notification.`
        : 'Their listing comes back straight away. Their strikes stay on record. They get a notification.',
      okLabel: 'Clear runner',
      onConfirm: async () => {
        try {
          setStrikeBusy('review');
          setStrikeSummary(await mockApi.clearStrikeReview(providerId));
          toast(until ? `Cleared. Back on ${strikeDay(until)}.` : 'Cleared. The runner is visible again.');
          await loadAdminWorkspace(true);
        } catch (err) {
          toast((err as AppError)?.message || 'Could not clear the review.', true);
        } finally {
          setStrikeBusy(null);
        }
      },
    });
  };

  const handleRemoveStrike = (s: Strike) => {
    setConfirmModal({
      title: 'Remove this strike?',
      body: `"${s.reason}" will stop counting. If the runner drops below 2 strikes Express comes back, and below 3 the listing pause lifts. They get a notification.`,
      okLabel: 'Remove strike',
      onConfirm: async () => {
        try {
          setStrikeBusy(s.id);
          setStrikeSummary(await mockApi.removeStrike(s.id));
          toast('Strike removed.');
          await loadAdminWorkspace(true);
        } catch (err) {
          toast((err as AppError)?.message || 'Could not remove strike.', true);
        } finally {
          setStrikeBusy(null);
        }
      },
    });
  };

  const getCustomerName = useCallback(
    (e: Errand): string =>
      e.customer?.name || users.find((u) => u.id === e.customerId)?.name || 'Customer',
    [users],
  );

  const getCustomerPhone = useCallback(
    (e: Errand): string => {
      const u = users.find((x) => x.id === e.customerId);
      return maskPhone(e.customer?.phone || u?.phone);
    },
    [users],
  );

  const getProviderName = useCallback(
    (e: Errand): string =>
      e.provider?.name ||
      providerRows.find((p) => p.id === e.providerId)?.name ||
      users.find((u) => u.id === e.providerId)?.name ||
      'Unassigned',
    [providerRows, users],
  );

  const isErrandOpen = (e: Errand): boolean =>
    ['pending', 'accepted', 'in_progress', 'completed'].includes(e.status);

  const isErrandFinished = (e: Errand): boolean =>
    ['confirmed', 'cancelled', 'rejected'].includes(e.status);

  const isErrandUnresponsive = (e: Errand): boolean => {
    if (e.isUnresponsive) return true;
    if (e.status !== 'pending') return false;
    return Date.now() >= requestDueMs(e);
  };

  const errandFlagOf = useCallback(
    (e: Errand): string | null => {
      const openReport = reports.find((r) => r.errandId === e.id && r.status === 'open');
      if (openReport) return 'Open incident report';
      if (isErrandUnresponsive(e)) return 'Reply window expired';
      const prov = providerRows.find((p) => p.id === e.providerId);
      if (prov?.isBlocked && isErrandOpen(e)) return 'Provider commission blocked';
      return null;
    },
    [reports, providerRows],
  );

  const ageOf = (e: Errand): string => {
    const endMs =
      isErrandFinished(e) && e.completedAt ? Date.parse(e.completedAt) : Date.now();
    return fmt.dur(Math.max(0, endMs - Date.parse(e.createdAt)));
  };

  const pendingVerifications = useMemo(
    () => providerRows.filter((p) => p.verificationPending),
    [providerRows],
  );
  const openReports = useMemo(
    () => reports.filter((r) => r.status === 'open'),
    [reports],
  );
  const openSupportTickets = useMemo(
    () => supportTickets.filter((t) => t.status !== 'resolved'),
    [supportTickets],
  );
  const openSupportTotal = openReports.length + openSupportTickets.length;
  const totalCommissionOwed = useMemo(
    () => stats?.commissionOwed ?? providerRows.reduce((s, p) => s + p.owedKes, 0),
    [stats?.commissionOwed, providerRows],
  );
  const totalCommissionCollected = useMemo(
    () =>
      stats?.commissionCollected ??
      payments
        .filter((p) => p.status === 'success')
        .reduce((s, p) => s + p.amount, 0),
    [stats?.commissionCollected, payments],
  );

  // Actions
  const refreshIdChecks = useCallback(async () => {
    try {
      setIdChecks(await mockApi.listIdChecks());
    } catch {
      // keep the current list
    }
  }, []);

  const handleApproveIdCheck = (c: AdminIdCheck) => {
    setConfirmModal({
      title: `Approve ${c.name}?`,
      body: `${c.name} can then set up their listing and start taking errands. They get a notification.`,
      okLabel: 'Approve runner',
      onConfirm: async () => {
        try {
          setBusyKey(`idc-${c.userId}`);
          await mockApi.reviewIdCheck(c.userId, 'approve');
          toast(`${c.name} approved.`);
        } catch (err) {
          toast((err as AppError)?.message || 'Could not approve this ID.', true);
        } finally {
          setBusyKey(null);
          await refreshIdChecks();
        }
      },
    });
  };

  const handleReuploadIdCheck = (c: AdminIdCheck) => {
    setReasonModal({
      kicker: 'ID check',
      title: `Ask ${c.name} to send their ID again`,
      body: 'They see this reason and send all the photos again.',
      reasons: ID_REUPLOAD_REASONS,
      okLabel: 'Ask to re-upload',
      withNote: true,
      noteRequiredFor: ['other'],
      cancelLabel: 'Cancel',
      notePlaceholder: 'e.g. Retake the back photo in good light.',
      onSubmit: async (reasonId, note) => {
        const picked = ID_REUPLOAD_REASONS.find((r) => r.id === reasonId);
        const text =
          reasonId === 'other' ? note || '' : [picked?.label || '', note].filter(Boolean).join(' ');
        try {
          setBusyKey(`idc-${c.userId}`);
          await mockApi.reviewIdCheck(c.userId, 'reupload', text.slice(0, 300));
          toast(`${c.name} was asked to send their ID again.`);
        } catch (err) {
          toast((err as AppError)?.message || 'Could not send the request.', true);
        } finally {
          setBusyKey(null);
          await refreshIdChecks();
        }
      },
    });
  };

  const handleReviewVerification = (p: AdminProviderRow, outcome: 'approve' | 'decline') => {
    setConfirmModal({
      title: outcome === 'approve' ? 'Approve Express access?' : 'Decline Express request?',
      body:
        outcome === 'approve'
          ? `${p.name} will be marked admin-approved and unlocked for Express errands.`
          : `${p.name} will remain standard-tier until they meet merit or re-apply.`,
      okLabel: outcome === 'approve' ? 'Approve Express' : 'Decline request',
      danger: outcome === 'decline',
      onConfirm: async () => {
        try {
          setBusyKey(`ver-${p.id}`);
          await mockApi.reviewVerification(p.id, outcome);
          toast(
            outcome === 'approve'
              ? `${p.name} approved for Express.`
              : `Express request declined for ${p.name}.`,
          );
          await loadAdminWorkspace(true);
        } catch (err) {
          toast((err as AppError)?.message || 'Could not update Express request.', true);
        } finally {
          setBusyKey(null);
        }
      },
    });
  };

  const handleToggleUserStatus = (
    targetId: string,
    name: string,
    currentStatus: 'active' | 'suspended',
  ) => {
    const nextStatus = currentStatus === 'active' ? 'suspended' : 'active';
    setConfirmModal({
      title: nextStatus === 'suspended' ? `Suspend ${name}?` : `Reactivate ${name}?`,
      body:
        nextStatus === 'suspended'
          ? `${name} will be prevented from signing in or receiving new errands until reactivated.`
          : `${name}'s account access will be restored immediately.`,
      okLabel: nextStatus === 'suspended' ? 'Suspend account' : 'Reactivate account',
      danger: nextStatus === 'suspended',
      onConfirm: async () => {
        try {
          setBusyKey(`usr-${targetId}`);
          await mockApi.setUserStatus(targetId, nextStatus);
          toast(
            nextStatus === 'suspended'
              ? `${name} suspended.`
              : `${name} reactivated.`,
          );
          await loadAdminWorkspace(true);
        } catch (err) {
          toast((err as AppError)?.message || 'Could not update user status.', true);
        } finally {
          setBusyKey(null);
        }
      },
    });
  };

  const handleReviewReport = (r: Report, outcome: 'uphold' | 'dismiss') => {
    const submit = async (severity?: ReportSeverity) => {
      try {
        setBusyKey(`rep-${r.id}`);
        await mockApi.reviewReport(r.id, outcome, severity);
        toast(
          outcome === 'dismiss'
            ? 'Report dismissed.'
            : severity === 'minor'
              ? 'Report upheld. The runner got a warning, no strike.'
              : severity === 'severe'
                ? 'Report upheld. The runner is suspended.'
                : severity === 'standard'
                  ? 'Report upheld. 1 strike added.'
                  : 'Report upheld.',
        );
        await loadAdminWorkspace(true);
      } catch (err) {
        toast((err as AppError)?.message || 'Could not review report.', true);
      } finally {
        setBusyKey(null);
      }
    };
    if (outcome === 'uphold' && r.againstRole !== 'customer') {
      setReasonModal({
        kicker: 'Uphold report',
        title: 'How serious was it?',
        body: 'Strikes count for 90 days. 1 = warning only, 2 = Express off for 30 days, 3 = hidden for 7 days and you review the account. Jobs already accepted continue.',
        reasons: [
          { id: 'minor', label: 'Minor: warning message only, no strike', hint: 'e.g. a little late, forgot to update the status, short reply' },
          { id: 'standard', label: 'Standard: 1 strike', hint: 'e.g. wrong item and refused to fix it, rude to the customer, no-show after accepting' },
          { id: 'severe', label: 'Severe: suspend immediately', hint: 'e.g. kept the money, threats or harassment, faked delivery' },
        ],
        okLabel: 'Uphold report',
        danger: true,
        onSubmit: (sev) => submit(sev as ReportSeverity),
      });
      return;
    }
    setConfirmModal({
      title: outcome === 'uphold' ? 'Uphold this incident report?' : 'Dismiss this report?',
      body:
        r.againstRole === 'customer'
          ? outcome === 'uphold'
            ? `Upholding counts against ${r.customer?.name || 'the customer'}: 2 in 30 days sends a warning, 3 pauses their Express requests for 14 days, 5 sends the account for review. Refused to pay, Abusive and Unsafe location also go straight to account review.`
            : 'Dismissing closes this report with no effect on the customer.'
          : outcome === 'uphold'
            ? 'Upholding counts against the provider.'
            : 'Dismissing closes this report with no penalty to the provider.',
      okLabel: outcome === 'uphold' ? 'Uphold report' : 'Dismiss report',
      danger: outcome === 'uphold',
      onConfirm: () => submit(),
    });
  };

  const handleLogout = () => {
    setConfirmModal({
      title: 'Sign out of Operations?',
      body: `You can sign back in as ${adminUser?.name || 'Admin'} at any time.`,
      okLabel: 'Sign out',
      cancelLabel: 'Stay on duty',
      danger: true,
      onConfirm: async () => {
        await mockApi.logout();
        navigate('/');
      },
    });
  };

  // Filtered lists
  const filteredErrands = useMemo(() => {
    const q = errandQuery.trim().toLowerCase();
    return errands
      .filter((e) => {
        if (eFilter === 'open' && !isErrandOpen(e)) return false;
        if (eFilter === 'dispute' && !errandFlagOf(e)) return false;
        if (eFilter === 'done' && !isErrandFinished(e)) return false;
        if (!q) return true;
        return [
          e.description,
          e.serviceType,
          e.area,
          getCustomerName(e),
          getProviderName(e),
          e.id,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [errands, eFilter, errandQuery, errandFlagOf, getCustomerName, getProviderName]);

  const filteredProviders = useMemo(() => {
    const q = providerQuery.trim().toLowerCase();
    return providerRows.filter((p) => {
      if (pFilter === 'online' && !p.online) return false;
      if (pFilter === 'pending' && !p.verificationPending) return false;
      if (pFilter === 'risk' && !(p.owedKes >= COMMISSION_WARN_KES || p.isBlocked)) return false;
      if (!q) return true;
      return [p.name, p.service, p.area, p.phone, p.email]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [providerRows, pFilter, providerQuery]);

  const customerUsers = useMemo(() => {
    const q = providerQuery.trim().toLowerCase();
    return users
      .filter((u) => u.role === 'customer')
      .filter(
        (u) =>
          !q ||
          [u.name, u.email, u.phone].join(' ').toLowerCase().includes(q),
      );
  }, [users, providerQuery]);

  // Chart data for Insights & Finance
  const analyticsData = useMemo(() => {
    const statusMapFromStats = stats?.errandsByStatus?.length
      ? new Map(stats.errandsByStatus.map((s) => [s.status, s.count]))
      : null;
    const countBy = (...st: string[]) =>
      statusMapFromStats
        ? st.reduce((sum, k) => sum + (statusMapFromStats.get(k as Errand['status']) || 0), 0)
        : errands.filter((e) => st.includes(e.status)).length;
    const statusItems = [
      { label: 'New requests', value: countBy('pending'), tone: 's1' },
      { label: 'Accepted', value: countBy('accepted'), tone: 's2' },
      { label: 'In progress', value: countBy('in_progress'), tone: 's3' },
      { label: 'Awaiting confirm', value: countBy('completed'), tone: 's4' },
      { label: 'Confirmed', value: countBy('confirmed'), tone: 's5' },
      {
        label: 'Cancelled / declined',
        value: countBy('cancelled', 'rejected'),
        tone: 'neutral',
      },
    ];

    const serviceItems = stats?.errandsByService?.length
      ? stats.errandsByService.map((s) => ({
          label: s.serviceType,
          value: s.count,
        }))
      : Array.from(
        errands.reduce((m, e) => m.set(e.serviceType, (m.get(e.serviceType) || 0) + 1), new Map<string, number>()),
      ).map(([label, value]) => ({ label, value }));

    const areaItems = stats?.errandsByArea?.length
      ? stats.errandsByArea.map((a) => ({ label: a.area, value: a.count }))
      : Array.from(
        errands.reduce((m, e) => m.set(e.area, (m.get(e.area) || 0) + 1), new Map<string, number>()),
      ).map(([label, value]) => ({ label, value }));

    const distMap: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    if (stats?.providerRatingDistribution?.length) {
      stats.providerRatingDistribution.forEach((d) => {
        distMap[d.score] = d.count;
      });
    } else {
      providerRows.forEach((p) => {
        if (p.ratingCount > 0) {
          const bucket = Math.min(5, Math.max(1, Math.round(p.rating)));
          distMap[bucket] = (distMap[bucket] || 0) + p.ratingCount;
        }
      });
    }

    const ratings = [5, 4, 3, 2, 1].map((n) => ({
      label: `${n}★`,
      value: distMap[n] || 0,
    }));
    const ratingTotal = ratings.reduce((s, r) => s + r.value, 0);
    const ratingAverage = ratingTotal
      ? (
        ratings.reduce((s, r) => s + Number(r.label[0]) * r.value, 0) / ratingTotal
      ).toFixed(1)
      : '';

    const commissionRows = stats?.weeklyCommission?.length
      ? stats.weeklyCommission.map((w) => ({
          label: w.weekLabel,
          value: w.amount,
        }))
      : (() => {
          const monday = getNairobiMondayUtc();
          return Array.from({ length: 8 }, (_, idx) => {
            const start = monday.getTime() - (7 - idx) * 7 * MS_DAY;
            const end = start + 7 * MS_DAY;
            const val = errands
              .filter(
                (e) =>
                  e.status === 'confirmed' &&
                  Date.parse(e.completedAt || e.createdAt) >= start &&
                  Date.parse(e.completedAt || e.createdAt) < end,
              )
              .reduce(
                (s, e) => s + (e.commissionAmount ?? Math.floor((e.serviceFee + 5) / 10)),
                0,
              );
            return { label: fmt.dm.format(new Date(start)), value: val };
          });
        })();

    return {
      statusItems,
      serviceItems,
      areaItems,
      ratings,
      ratingTotal,
      ratingAverage,
      commissionRows,
    };
  }, [errands, stats, providerRows]);

  const noticeItems = useMemo((): WorkspaceNoticeItem[] => {
    const items: WorkspaceNoticeItem[] = [];
    idChecks.forEach((c) => {
      items.push({
        id: `idc-${c.userId}`,
        icon: 'shield',
        title: `ID check · ${c.name}`,
        detail: c.resubmitted ? 'Sent again for review' : 'New runner waiting for approval',
        onSelect: () => navigate('/admin/verification'),
      });
    });
    pendingVerifications.forEach((p) => {
      items.push({
        id: `ver-${p.id}`,
        icon: 'shield',
        title: `Verification · ${p.name}`,
        detail: `${p.service} · ${p.area}`,
        onSelect: () => navigate('/admin/verification'),
      });
    });
    providerRows
      .filter((p) => p.isBlocked)
      .forEach((p) => {
        items.push({
          id: `blk-${p.id}`,
          icon: 'alert',
          title: `Commission block · ${p.name}`,
          detail: `${fmt.kes(p.owedKes)} outstanding · listing paused`,
          onSelect: () => navigate(`/admin/providers/${p.id}`),
        });
      });
    openReports.forEach((r) => {
      items.push({
        id: `rep-${r.id}`,
        icon: 'support',
        title: `Incident report · ${r.provider?.name || 'Provider'}`,
        detail: r.reason.slice(0, 72),
        onSelect: () => navigate(`/admin/support/${r.id}`),
      });
    });
    openSupportTickets.forEach((t) => {
      items.push({
        id: `sup-${t.id}`,
        icon: 'support',
        title: `Support ticket · ${t.requesterName}`,
        detail: t.subject.slice(0, 72),
        onSelect: () => navigate(`/admin/support/tickets/${t.id}`),
      });
    });
    return items.slice(0, 8);
  }, [idChecks, pendingVerifications, providerRows, openReports, openSupportTickets, navigate]);

  const parentNav =
    routeInfo.route === 'errand'
      ? 'errands'
      : routeInfo.route === 'provider'
        ? 'providers'
        : routeInfo.route === 'thread'
          ? 'support'
          : routeInfo.route;

  const navItems: Array<{
    id: AdminRoute;
    path: string;
    label: string;
    short: string;
    icon: keyof typeof I;
    count?: number;
  }> = [
    {
      id: 'overview',
      path: '/admin',
      label: 'Overview',
      short: 'Home',
      icon: 'home',
    },
    {
      id: 'insights',
      path: '/admin/insights',
      label: 'Insights',
      short: 'Insights',
      icon: 'trend',
    },
    {
      id: 'errands',
      path: '/admin/errands',
      label: 'Errands',
      short: 'Errands',
      icon: 'jobs',
      count: errands.filter(isErrandOpen).length,
    },
    {
      id: 'providers',
      path: '/admin/users',
      label: 'Providers',
      short: 'Providers',
      icon: 'shield',
    },
    {
      id: 'verification',
      path: '/admin/verification',
      label: 'Verification',
      short: 'Verify',
      icon: 'check',
      count: idChecks.length + pendingVerifications.length,
    },
    {
      id: 'finance',
      path: '/admin/commissions',
      label: 'Finance',
      short: 'Finance',
      icon: 'money',
    },
    {
      id: 'support',
      path: '/admin/support',
      label: 'Support',
      short: 'Support',
      icon: 'support',
      count: openSupportTotal,
    },
  ];

  const crumbLabels: Record<AdminRoute, string> = {
    overview: 'Overview',
    insights: 'Insights',
    errands: 'Errands',
    errand: 'Errand detail',
    providers: 'Providers',
    provider: 'Provider profile',
    verification: 'Verification',
    finance: 'Finance',
    support: 'Support',
    thread: 'Support thread',
  };

  const renderMain = () => {
    if (loading) {
      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Operations</div>
              <h1 className="page-title">{crumbLabels[routeInfo.route]}</h1>
              <p className="masthead-sub">Loading marketplace operations…</p>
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
              <strong>This page could not load</strong>
              <p>{error}</p>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => loadAdminWorkspace()}>
              Retry
            </button>
          </div>
        </section>
      );
    }

    /* ==================== 1a. INSIGHTS (analytics dashboard) ==================== */
    if (routeInfo.route === 'insights') {
      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Analytics</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                Insights
              </h1>
              <p className="masthead-sub">
                Volume, ratings and commission across the marketplace over time.
              </p>
            </div>
            <button type="button" className="btn" onClick={() => navigate('/admin')}>
              <Icon name="pulse" />
              Live overview
            </button>
          </div>
          <LazyAdminAnalyticsDashboard fallbackErrands={errands} />
        </>
      );
    }

    /* ==================== 1b. OVERVIEW (live operations) ==================== */
    if (routeInfo.route === 'overview') {
      const openList = errands.filter(isErrandOpen);
      const onlineCount = providerRows.filter((p) => p.online && !p.isBlocked).length;
      const blockedCount = providerRows.filter((p) => p.isBlocked).length;
      const warnCount = providerRows.filter(
        (p) => p.owedKes >= COMMISSION_WARN_KES && !p.isBlocked,
      ).length;
      const cutoff24h = Date.now() - MS_DAY;
      const errands24h = errands.filter(
        (e) =>
          Date.parse(e.createdAt) >= cutoff24h &&
          ['accepted', 'in_progress', 'completed', 'confirmed'].includes(e.status),
      );
      const fees24h = errands24h.reduce((s, e) => s + e.serviceFee, 0);

      // Build Triage list
      const triage: Array<{
        id: string;
        tone: 'danger' | 'warn' | 'info';
        icon: keyof typeof I;
        priority: string;
        title: string;
        detail: string;
        age: string;
        action: string;
        onClick: () => void;
      }> = [];

      if (idChecks.length) {
        triage.push({
          id: 'tri-idc',
          tone: 'warn',
          icon: 'shield',
          priority: 'Attention',
          title: `${idChecks.length} new runner ID${idChecks.length === 1 ? '' : 's'} to check`,
          detail: idChecks.map((c) => c.name).join(' · '),
          age: timeAgo(idChecks[0].submittedAt),
          action: 'Open queue',
          onClick: () => navigate('/admin/verification'),
        });
      }

      if (pendingVerifications.length) {
        const oldestVerifIso =
          pendingVerifications
            .map((p) => p.verificationSubmittedAt)
            .filter((x): x is string => Boolean(x))
            .sort((a, b) => Date.parse(a) - Date.parse(b))[0] || null;
        triage.push({
          id: 'tri-ver',
          tone: 'warn',
          icon: 'shield',
          priority: 'Attention',
          title: `${pendingVerifications.length} verification application${pendingVerifications.length === 1 ? '' : 's'} waiting`,
          detail: pendingVerifications.map((p) => p.name).join(' · '),
          age: oldestVerifIso ? timeAgo(oldestVerifIso) : 'waiting',
          action: 'Open queue',
          onClick: () => navigate('/admin/verification'),
        });
      }

      providerRows
        .filter((p) => p.isBlocked)
        .forEach((p) => {
          triage.push({
            id: `tri-blk-${p.id}`,
            tone: 'danger',
            icon: 'alert',
            priority: 'Critical',
            title: `Commission block · ${p.name}`,
            detail: `${fmt.kes(p.owedKes)} outstanding · listing paused`,
            age: 'paused',
            action: 'Open provider',
            onClick: () => navigate(`/admin/providers/${p.id}`),
          });
        });

      openReports.forEach((r) => {
        triage.push({
          id: `tri-rep-${r.id}`,
          tone: 'danger',
          icon: 'support',
          priority: 'Critical',
          title: `Incident report · ${r.provider?.name || 'Runner'}`,
          detail: r.reason,
          age: timeAgo(r.createdAt),
          action: 'Review report',
          onClick: () => navigate(`/admin/support/${r.id}`),
        });
      });

      openSupportTickets.forEach((t) => {
        triage.push({
          id: `tri-sup-${t.id}`,
          tone: 'warn',
          icon: 'support',
          priority: t.category === 'safety_conduct' ? 'Critical' : 'Attention',
          title: `Support ticket (${t.requesterRole}) · ${t.requesterName}`,
          detail: t.subject,
          age: timeAgo(t.lastMessageAt || t.createdAt),
          action: 'Open ticket',
          onClick: () => navigate(`/admin/support/tickets/${t.id}`),
        });
      });

      errands
        .filter(isErrandUnresponsive)
        .slice(0, 3)
        .forEach((e) => {
          triage.push({
            id: `tri-unr-${e.id}`,
            tone: 'warn',
            icon: 'clock',
            priority: 'Attention',
            title: `Reply window expired · ${e.serviceType}`,
            detail: `${getCustomerName(e)} · ${getProviderName(e)}`,
            age: timeAgo(e.createdAt),
            action: 'Review',
            onClick: () => navigate(`/admin/errands/${e.id}`),
          });
        });

      const toneOrder: Record<'danger' | 'warn' | 'info', number> = {
        danger: 0,
        warn: 1,
        info: 2,
      };
      triage.sort((a, b) => toneOrder[a.tone] - toneOrder[b.tone]);

      const liveErrandSlice = openList
        .slice()
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, 7);

      const healthSlice = providerRows
        .slice()
        .sort((a, b) => Number(b.isBlocked) - Number(a.isBlocked) || b.owedKes - a.owedKes)
        .slice(0, 8);

      const recentAudit = [
        ...payments.map((pm) => ({
          at: pm.createdAt,
          text: `${pm.providerName || providerRows.find((p) => p.id === pm.providerId)?.name || 'Provider'} commission payment ${fmt.kes(pm.amount)} (${pm.status}).`,
        })),
        ...errands.map((e) => ({
          at: e.completedAt || e.createdAt,
          text: `${getProviderName(e)} · ${e.serviceType} in ${e.area} (${e.status}).`,
        })),
      ]
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
        .slice(0, 6);

      // Trends card: 8-week line chart + 7-day stats, linking to the Insights page (no chart library here).
      const trendWeeks = weeklyVolume(lastNWeekStarts(new Date(), 8), errands);
      const trendCounts = trendWeeks.map((w) => w.count);
      // Rolling 7-day window so a partly-elapsed calendar week never reads as a slump.
      const nowMs = Date.now();
      const inWindow = (e: Errand, fromDays: number, toDays: number) => {
        const age = nowMs - Date.parse(e.createdAt);
        return age >= fromDays * MS_DAY && age < toDays * MS_DAY;
      };
      const last7 = errands.filter((e) => inWindow(e, 0, 7));
      const prev7Count = errands.filter((e) => inWindow(e, 7, 14)).length;
      const thisWeek = last7.length;
      const trendChange = prev7Count ? ((thisWeek - prev7Count) / prev7Count) * 100 : null;
      const confirmedThisWeek = last7.filter((e) => e.status === 'confirmed').length;

      return (
        <div className="ops-desk">
          <header className="desk-header">
            <div>
              <div className="desk-context">Nyeri County · Operations</div>
              <h1 tabIndex={-1} id="page-h">
                Overview
              </h1>
              <p className="desk-sub">
                Priority items, live errands and the health of the provider book.
              </p>
            </div>
            <div className="desk-header-actions">
              <span className="desk-date">{fmt.long.format(new Date())}</span>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate('/admin/verification')}
              >
                Verification queue <Icon name="arrow" />
              </button>
            </div>
          </header>

          <div className="kpi-strip" role="group" aria-label="Key figures">
            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Open errands</span>
                  <span className="kpi-icon">
                    <Icon name="jobs" />
                  </span>
                </div>
                <div className="kpi-value"><CountUp text={String(openList.length)} /></div>
                <div className="kpi-foot">
                  <span className="kpi-note">
                    {errands.filter((e) => e.status === 'pending').length} new ·{' '}
                    {openList.length - errands.filter((e) => e.status === 'pending').length} in hand
                  </span>
                </div>
              </section>
            </div>
            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Providers online</span>
                  <span className="kpi-icon">
                    <Icon name="shield" />
                  </span>
                </div>
                <div className="kpi-value"><CountUp text={`${onlineCount} / ${providerRows.length}`} /></div>
                <div className="kpi-foot">
                  <span className="kpi-note">
                    {pendingVerifications.length} Express review · {blockedCount} blocked
                  </span>
                </div>
              </section>
            </div>
            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Errand fees · 24 h</span>
                  <span className="kpi-icon">
                    <Icon name="money" />
                  </span>
                </div>
                <div className="kpi-value"><span className="cur">KES</span>
<CountUp text={fmt.n.format(fees24h)} /></div>
                <div className="kpi-foot">
                  <span className="kpi-note">{errands24h.length} accepted+ in 24 h</span>
                </div>
              </section>
            </div>
            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Commission outstanding</span>
                  <span className="kpi-icon">
                    <Icon name="receipt" />
                  </span>
                </div>
                <div className="kpi-value"><span className="cur">KES</span>
<CountUp text={fmt.n.format(totalCommissionOwed)} /></div>
                <div className="kpi-foot">
                  <span className="kpi-note">
                    {warnCount} near limit · {blockedCount} blocked
                  </span>
                </div>
              </section>
            </div>
          </div>

          <section className="card an-trends" aria-labelledby="h-trends">
            <div className="an-trends-head">
              <div className="an-trends-title">
                <span className="an-teaser-icon" aria-hidden="true">
                  <Icon name="trend" />
                </span>
                <div>
                  <h2 id="h-trends">Trends</h2>
                  <p className="sub">Errands per week, last 8 weeks</p>
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => navigate('/admin/insights')}>
                View insights <Icon name="arrow" />
              </button>
            </div>
            <div className="an-trends-body">
              <div className="an-trends-stats">
                <div className="an-trends-stat">
                  <div className="an-trends-stat-label">Errands · last 7 days</div>
                  <div className="an-trends-stat-value">
                    <b>{fmt.n.format(thisWeek)}</b>
                    {trendChange === null ? null : (
                      <span
                        className={`an-delta ${
                          trendChange > 0 ? 'an-delta-up' : trendChange < 0 ? 'an-delta-down' : 'an-delta-flat'
                        }`}
                      >
                        {trendChange >= 0 ? '▲' : '▼'} {Math.abs(Math.round(trendChange))}% vs previous week
                      </span>
                    )}
                  </div>
                </div>
                <div className="an-trends-stat">
                  <div className="an-trends-stat-label">Confirmed · last 7 days</div>
                  <div className="an-trends-stat-value">
                    <b>{fmt.n.format(confirmedThisWeek)}</b>
                  </div>
                </div>
              </div>
              <WeeklyTrendChart
                values={trendCounts}
                label={`Errands per week, last 8 weeks: ${trendCounts.join(', ')}`}
              />
            </div>
          </section>

          <div className="one-col">
            {/* Triage */}
            <section className="card" aria-labelledby="h-triage">
              <div className="card-head">
                <div>
                  <h2 id="h-triage">Needs attention</h2>
                  <p className="sub">Blocking issues across the marketplace</p>
                </div>
                <span className="count">{triage.length}</span>
              </div>
              {triage.length > 0 ? (
                <ul className="triage-list">
                  {triage.map((item) => (
                    <li key={item.id} className="triage-row">
                      <span className={`triage-icon ${item.tone}`}>
                        <Icon name={item.icon} />
                      </span>
                      <div className="triage-copy">
                        <div>
                          <span
                            className={`chip ${item.tone === 'danger' ? 'c-danger' : item.tone === 'warn' ? 'c-warn' : 'c-info'}`}
                          >
                            {item.priority}
                          </span>
                          <strong>{item.title}</strong>
                        </div>
                        <p>{item.detail}</p>
                      </div>
                      <span className="triage-age">{item.age}</span>
                      <button type="button" className="btn btn-sm" onClick={item.onClick}>
                        {item.action}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="state">
                  <span className="state-icon">
                    <Icon name="check" />
                  </span>
                  <div>
                    <strong>The queue is clear</strong>
                    <p>No blocked providers, open incident reports or pending verifications.</p>
                  </div>
                </div>
              )}
            </section>

            {/* Live errands */}
            <section className="card" aria-labelledby="h-live">
              <div className="card-head">
                <div>
                  <h2 id="h-live">Live errands</h2>
                  <p className="sub">Open work across the marketplace</p>
                </div>
                <button type="button" className="link" onClick={() => navigate('/admin/errands')}>
                  All errands <Icon name="arrow" />
                </button>
              </div>
              {liveErrandSlice.length > 0 ? (
                <div className="table-wrap">
                  <table className="table ops-table">
                    <thead>
                      <tr>
                        <th scope="col">Errand</th>
                        <th scope="col">Customer</th>
                        <th scope="col">Provider</th>
                        <th scope="col">Status</th>
                        <th scope="col">Age</th>
                        <th scope="col">Fee</th>
                        <th scope="col" />
                      </tr>
                    </thead>
                    <tbody>
                      {liveErrandSlice.map((e) => {
                        const flag = errandFlagOf(e);
                        return (
                          <tr key={e.id}>
                            <td>
                              <b>{e.description.slice(0, 46)}</b>
                              <div className="sub">
                                {e.id.slice(0, 8).toUpperCase()} · {e.serviceType} · {e.area}
                                {e.urgency === 'express' ? ' · Express' : ''}
                              </div>
                            </td>
                            <td>
                              {getCustomerName(e)}
                              <div className="sub">{getCustomerPhone(e)}</div>
                            </td>
                            <td>{getProviderName(e)}</td>
                            <td>
                              <StatusChipEl status={e.status} />
                              {flag && (
                                <div className="sub" style={{ marginTop: 4 }}>
                                  {flag}
                                </div>
                              )}
                            </td>
                            <td>{ageOf(e)}</td>
                            <td className="num amount">{fmt.kes(e.serviceFee)}</td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => navigate(`/admin/errands/${e.id}`)}
                              >
                                View
                              </button>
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
                      <Icon name="inbox" />
                    </span>
                    <div>
                      <strong>No live errands</strong>
                      <p>The marketplace is quiet. New requests will appear here.</p>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Provider health */}
            <section className="card" aria-labelledby="h-health">
              <div className="card-head">
                <div>
                  <h2 id="h-health">Provider health</h2>
                  <p className="sub">Availability, verification and commission</p>
                </div>
                <button type="button" className="link" onClick={() => navigate('/admin/users')}>
                  All providers <Icon name="arrow" />
                </button>
              </div>
              {healthSlice.length > 0 ? (
                <div className="table-wrap">
                  <table className="table ops-table provider-mini-table">
                    <thead>
                      <tr>
                        <th scope="col">Provider</th>
                        <th scope="col">Status</th>
                        <th scope="col">Rating</th>
                        <th scope="col">Commission</th>
                        <th scope="col" />
                      </tr>
                    </thead>
                    <tbody>
                      {healthSlice.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <b>{p.name}</b>
                            <div className="sub">
                              {p.service} · {p.area}
                            </div>
                          </td>
                          <td>
                            <div
                              style={{
                                display: 'grid',
                                gridTemplateColumns: '136px auto',
                                gap: 4,
                                alignItems: 'center',
                                justifyItems: 'start',
                              }}
                            >
                              {p.verified ? (
                                <span className="chip c-ok">
                                  <Icon name="shield" />
                                  Admin approved
                                </span>
                              ) : p.verificationPending ? (
                                <span className="chip c-warn">
                                  <Icon name="clock" />
                                  Review pending
                                </span>
                              ) : p.expressEligible ? (
                                <span className="chip c-express">
                                  <Icon name="bolt" />
                                  Express merit
                                </span>
                              ) : (
                                <span className="chip c-muted">
                                  <Icon name="shield" />
                                  Standard
                                </span>
                              )}
                              {p.userStatus === 'suspended' ? (
                                <span className="chip c-danger">
                                  <Icon name="x" />
                                  Suspended
                                </span>
                              ) : p.isBlocked ? (
                                <span className="chip c-danger">
                                  <Icon name="clock" />
                                  Paused
                                </span>
                              ) : p.online ? (
                                <span className="chip c-ok">
                                  <Icon name="check" />
                                  Online
                                </span>
                              ) : (
                                <span className="chip c-muted">
                                  <Icon name="clock" />
                                  Offline
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            {p.ratingCount ? (
                              <>
                                {p.rating.toFixed(1)}★{' '}
                                <span className="note">({p.ratingCount})</span>
                              </>
                            ) : (
                              <span className="note">-</span>
                            )}
                            {(() => {
                              const rr = stats?.providerRatings?.find((x) => x.userId === p.id)?.responseRate;
                              return rr == null ? null : (
                                <div className="sub" title="Requests answered before they timed out, last 30 days">
                                  Replies {rr}%
                                </div>
                              );
                            })()}
                          </td>
                          <td>
                            <span className="num amount">{fmt.kes(p.owedKes)}</span>
                            <div className="sub">
                              <LevelChipEl isBlocked={p.isBlocked} owedKes={p.owedKes} />
                            </div>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => navigate(`/admin/providers/${p.id}`)}
                            >
                              View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyNote>No providers registered yet.</EmptyNote>
              )}
            </section>

            {/* Recent operations */}
            <section className="card" aria-labelledby="h-audit">
              <div className="card-head">
                <div>
                  <h2 id="h-audit">Recent operations</h2>
                  <p className="sub">Live marketplace audit trail</p>
                </div>
                <span className="count">{recentAudit.length}</span>
              </div>
              {recentAudit.length > 0 ? (
                <ul className="ops-log">
                  {recentAudit.map((a, idx) => (
                    <li key={idx}>
                      <time dateTime={a.at}>{fmt.when(a.at)}</time>
                      <span>{a.text}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyNote>No operations recorded yet.</EmptyNote>
              )}
            </section>
          </div>
        </div>
      );
    }

    /* ==================== 2. ERRANDS ==================== */
    if (routeInfo.route === 'errands') {
      const counts = {
        open: errands.filter(isErrandOpen).length,
        all: errands.length,
        dispute: errands.filter((e) => Boolean(errandFlagOf(e))).length,
        done: errands.filter(isErrandFinished).length,
      };
      const labels: Record<AdminErrandFilter, string> = {
        open: 'Open',
        all: 'All',
        dispute: 'Flagged',
        done: 'Finished',
      };

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Marketplace</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                Errands
              </h1>
              <p className="masthead-sub">
                Every live request, appointment and handover across Nyeri County.
              </p>
            </div>
          </div>

          <div className="ops-toolbar">
            <div className="seg" role="group" aria-label="Filter errands">
              {(Object.keys(labels) as AdminErrandFilter[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={k === eFilter}
                  onClick={() => setEFilter(k)}
                >
                  {labels[k]}
                  <span className="seg-count">{counts[k]}</span>
                </button>
              ))}
            </div>
            <div className="ops-tools">
              <input
                className="input search-input"
                type="search"
                placeholder="Search errands, customers, providers…"
                value={errandQuery}
                onChange={(ev) => setErrandQuery(ev.target.value)}
                aria-label="Search errands"
              />
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const csv = [
                    'ID,Service,Area,Customer,Provider,Status,Fee KES,Flag,Created',
                    ...filteredErrands.map((e) =>
                      [
                        e.id,
                        e.serviceType,
                        e.area,
                        getCustomerName(e),
                        getProviderName(e),
                        e.status,
                        e.serviceFee,
                        errandFlagOf(e) || '',
                        e.createdAt,
                      ]
                        .map(csvCell)
                        .join(','),
                    ),
                  ].join('\n');
                  downloadTextFile('nyeri-errands.csv', csv, 'text/csv;charset=utf-8');
                }}
              >
                <Icon name="receipt" />
                Export CSV
              </button>
            </div>
          </div>

          <section className="card" aria-labelledby="h-errands">
            <div className="card-head">
              <div>
                <h2 id="h-errands">{labels[eFilter]} errands</h2>
                <p className="sub">
                  {filteredErrands.length} of {errands.length} errands
                </p>
              </div>
              <span className="count">{filteredErrands.length}</span>
            </div>

            {filteredErrands.length > 0 ? (
              <AdminErrandsList
                errands={filteredErrands}
                customerName={getCustomerName}
                providerName={getProviderName}
                flagOf={errandFlagOf}
                ageMs={(e) =>
                  (isErrandFinished(e) && e.completedAt ? Date.parse(e.completedAt) : Date.now()) -
                  Date.parse(e.createdAt)
                }
                onOpen={(id) => navigate(`/admin/errands/${id}`)}
                onOpenProvider={(id) => navigate(`/admin/providers/${id}`)}
              />
            ) : (
              <div className="page-empty">
                <div className="state">
                  <span className="state-icon">
                    <Icon name="inbox" />
                  </span>
                  <div>
                    <strong>No errands in this view</strong>
                    <p>Clear the search or try another status filter.</p>
                  </div>
                </div>
              </div>
            )}
          </section>
        </>
      );
    }

    /* ==================== 3. ERRAND DETAIL ==================== */
    if (routeInfo.route === 'errand') {
      const cachedErrand = errands.find((x) => x.id === routeInfo.key);
      if (adminErrandLoading && !cachedErrand && !adminErrandDetail) {
        return (
          <section className="card" style={{ marginTop: 24 }}>
            <div className="skel" style={{ height: 220 }} />
          </section>
        );
      }
      const e = adminErrandDetail?.errand || cachedErrand;
      if (!e) {
        return (
          <div className="page-head">
            <div>
              <div className="eyebrow">Errand</div>
              <h1 className="page-title">Errand not found</h1>
              <p className="masthead-sub">This errand is not in the marketplace.</p>
            </div>
            <button type="button" className="btn" onClick={() => navigate('/admin/errands')}>
              Back to errands
            </button>
          </div>
        );
      }

      const comm = e.commissionAmount ?? Math.floor((e.serviceFee + 5) / 10);
      const flag = errandFlagOf(e);
      const linkedReport = adminErrandDetail?.report || reports.find((r) => r.errandId === e.id);
      const ratingInfo = adminErrandDetail?.rating || e.rating || null;
      const customerDisplay = adminErrandDetail?.customer?.name || getCustomerName(e);
      const customerPhoneDisplay =
        adminErrandDetail?.customer?.phone || getCustomerPhone(e);
      const providerDisplay = adminErrandDetail?.provider?.name || getProviderName(e);
      const parsedBrief = parseErrandDescription(e);

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Errand detail</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                {e.serviceType} · {e.area}
              </h1>
              <p className="masthead-sub">
                {customerDisplay} · {providerDisplay} · {e.id.slice(0, 8).toUpperCase()}
              </p>
            </div>
            <button type="button" className="btn" onClick={() => navigate('/admin/errands')}>
              Back to errands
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
                  <StatusChipEl status={e.status} />
                  {e.urgency === 'express' && (
                    <span className="chip c-express">
                      <Icon name="bolt" />
                      Express
                    </span>
                  )}
                </div>
              </div>

              {flag && (
                <div className="notice warn">
                  <span className="notice-icon">
                    <Icon name="alert" />
                  </span>
                  <div className="notice-body">
                    <strong>{flag}</strong>
                    <p>Review provider compliance or linked incident reports below.</p>
                  </div>
                </div>
              )}

              <dl className="job-detail-info">
                <div>
                  <dt>Customer</dt>
                  <dd>
                    {customerDisplay} · <span className="num">{customerPhoneDisplay}</span>
                  </dd>
                </div>
                <div>
                  <dt>Provider</dt>
                  <dd>
                    {e.providerId ? (
                      <a
                        className="link"
                        href={`/admin/providers/${e.providerId}`}
                        onClick={(ev) => {
                          ev.preventDefault();
                          navigate(`/admin/providers/${e.providerId}`);
                        }}
                      >
                        {providerDisplay} <Icon name="arrow" />
                      </a>
                    ) : (
                      <span className="note">Unassigned</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Service &amp; zone</dt>
                  <dd>
                    {e.serviceType} · {e.area}
                  </dd>
                </div>
                <div>
                  <dt>Appointment</dt>
                  <dd>{e.scheduledFor ? fmt.when(e.scheduledFor) : 'Immediate'}</dd>
                </div>
                <div>
                  <dt>Auto-confirmed</dt>
                  <dd>{e.autoConfirmed ? 'Yes (48h rule)' : 'No'}</dd>
                </div>
                <div>
                  <dt>Request received</dt>
                  <dd>
                    <time dateTime={e.createdAt}>{fmt.when(e.createdAt)}</time>
                  </dd>
                </div>
              </dl>

              {parsedBrief.hasStructuredItems && (
                <section className="detail-section" aria-labelledby="job-items">
                  <h3 id="job-items">Items &amp; stops</h3>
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

              <section className="detail-section" aria-labelledby="job-fees">
                <h3 id="job-fees">Fee split</h3>
                <dl className="detail-fees">
                  <div>
                    <dt>Errand fee</dt>
                    <dd className="num">{fmt.kes(e.serviceFee)}</dd>
                  </div>
                  <div>
                    <dt>Commission (10%)</dt>
                    <dd className="num">{fmt.kes(comm)}</dd>
                  </div>
                  <div>
                    <dt>Provider receives</dt>
                    <dd className="num">
                      <strong>{fmt.kes(e.serviceFee - comm)}</strong>
                    </dd>
                  </div>
                  {parsedBrief.budgetKes != null && (
                    <div>
                      <dt>Purchase budget</dt>
                      <dd className="num">{fmt.kes(parsedBrief.budgetKes)}</dd>
                    </div>
                  )}
                </dl>
              </section>

              {linkedReport && (
                <div className="detail-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => navigate(`/admin/support/${linkedReport.id}`)}
                  >
                    <Icon name="support" />
                    Open incident report
                  </button>
                </div>
              )}
            </section>

            {ratingInfo && (
              <section className="card" aria-labelledby="job-rating">
                <div className="card-head">
                  <div>
                    <h2 id="job-rating">Customer rating</h2>
                    <p className="sub">Submitted after handover confirmation</p>
                  </div>
                  <span className="chip c-ok">
                    <Icon name="star" />
                    {ratingInfo.score}★ / 5
                  </span>
                </div>
                {ratingInfo.comment ? (
                  <p style={{ margin: 0 }}>{ratingInfo.comment}</p>
                ) : (
                  <p className="note" style={{ margin: 0 }}>
                    No written review comment attached.
                  </p>
                )}
              </section>
            )}

            {e.proofUrl && (
              <section className="card" aria-labelledby="job-proof">
                <div className="card-head">
                  <h2 id="job-proof">Handover proof</h2>
                </div>
                <img className="job-proof" src={e.proofUrl} alt="Handover proof" />
              </section>
            )}

            <section className="card" aria-labelledby="job-timeline">
              <div className="card-head">
                <h2 id="job-timeline">Timeline</h2>
              </div>
              <ol className="job-timeline">
                <li>
                  <b>Request created</b>
                  <time dateTime={e.createdAt}>{fmt.when(e.createdAt)}</time>
                </li>
                {e.completedAt && (
                  <li>
                    <b>Handover completed</b>
                    <time dateTime={e.completedAt}>{fmt.when(e.completedAt)}</time>
                  </li>
                )}
              </ol>
            </section>
          </div>
        </>
      );
    }

    /* ==================== 4. PROVIDERS & USERS ==================== */
    if (routeInfo.route === 'providers') {
      const counts = {
        all: providerRows.length,
        online: providerRows.filter((p) => p.online && !p.isBlocked).length,
        pending: pendingVerifications.length,
        risk: providerRows.filter((p) => p.owedKes >= COMMISSION_WARN_KES || p.isBlocked).length,
        customers: users.filter((u) => u.role === 'customer').length,
      };
      const labels: Record<AdminProviderFilter, string> = {
        all: 'All',
        online: 'Online',
        pending: 'Verifying',
        risk: 'At risk',
        customers: 'Customers',
      };

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Marketplace</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                {pFilter === 'customers' ? 'Customers' : 'Providers'}
              </h1>
              <p className="masthead-sub">
                Availability, verification, account standing and commission across the book.
              </p>
            </div>
          </div>

          <div className="ops-toolbar">
            <div className="seg" role="group" aria-label="Filter users">
              {(Object.keys(labels) as AdminProviderFilter[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={k === pFilter}
                  onClick={() => setPFilter(k)}
                >
                  {labels[k]}
                  <span className="seg-count">{counts[k]}</span>
                </button>
              ))}
            </div>
            <div className="ops-tools">
              <input
                className="input search-input"
                type="search"
                placeholder="Search names, services, areas, emails…"
                value={providerQuery}
                onChange={(ev) => setProviderQuery(ev.target.value)}
                aria-label="Search directory"
              />
              <button
                type="button"
                className="btn"
                onClick={() => {
                  if (pFilter === 'customers') {
                    const csv = [
                      'Name,Email,Phone,Status,Joined',
                      ...customerUsers.map((u) =>
                        [u.name, u.email, u.phone || '', u.status, u.createdAt]
                          .map(csvCell)
                          .join(','),
                      ),
                    ].join('\n');
                    downloadTextFile('nyeri-customers.csv', csv, 'text/csv;charset=utf-8');
                    return;
                  }
                  const csv = [
                    'Name,Service,Area,Verified,Status,Rating,Owed KES,Completed',
                    ...filteredProviders.map((p) =>
                      [
                        p.name,
                        p.service,
                        p.area,
                        p.verified,
                        p.userStatus,
                        p.rating,
                        p.owedKes,
                        p.completed,
                      ]
                        .map(csvCell)
                        .join(','),
                    ),
                  ].join('\n');
                  downloadTextFile('nyeri-providers.csv', csv, 'text/csv;charset=utf-8');
                }}
              >
                <Icon name="receipt" />
                Export CSV
              </button>
            </div>
          </div>

          {pFilter === 'customers' ? (
            <section className="card" aria-labelledby="h-customers">
              <div className="card-head">
                <div>
                  <h2 id="h-customers">Customer accounts</h2>
                  <p className="sub">{customerUsers.length} registered customers</p>
                </div>
                <span className="count">{customerUsers.length}</span>
              </div>
              {customerUsers.length > 0 ? (
                <AdminCustomersList
                  users={customerUsers}
                  busyKey={busyKey}
                  joinedLabel={formatMonthYear}
                  onToggleStatus={(u) => handleToggleUserStatus(u.id, u.name, u.status)}
                />
              ) : (
                <EmptyNote>No customer accounts match your search.</EmptyNote>
              )}
            </section>
          ) : (
            <section className="card" aria-labelledby="h-providers">
              <div className="card-head">
                <div>
                  <h2 id="h-providers">
                    {pFilter === 'all'
                      ? 'All providers'
                      : pFilter === 'online'
                        ? 'Online providers'
                        : pFilter === 'pending'
                          ? 'Verification applicants'
                          : 'Providers at risk'}
                  </h2>
                  <p className="sub">
                    {filteredProviders.length} of {providerRows.length} providers
                  </p>
                </div>
                <span className="count">{filteredProviders.length}</span>
              </div>

              {filteredProviders.length > 0 ? (
                <AdminProvidersList
                  rows={filteredProviders}
                  warnKes={COMMISSION_WARN_KES}
                  blockKes={COMMISSION_BLOCK_LIMIT_KES}
                  onOpen={(id) => navigate(`/admin/providers/${id}`)}
                />
              ) : (
                <div className="page-empty">
                  <div className="state">
                    <span className="state-icon">
                      <Icon name="shield" />
                    </span>
                    <div>
                      <strong>No providers in this view</strong>
                      <p>Clear the search or try another filter.</p>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      );
    }

    /* ==================== 5. PROVIDER DETAIL ==================== */
    if (routeInfo.route === 'provider') {
      const cachedProvider = providerRows.find((x) => x.id === routeInfo.key);
      if (adminProviderLoading && !cachedProvider && !adminProviderDetail) {
        return (
          <section className="card" style={{ marginTop: 24 }}>
            <div className="skel" style={{ height: 220 }} />
          </section>
        );
      }
      const p: AdminProviderRow | undefined =
        cachedProvider ||
        (adminProviderDetail
          ? (() => {
            const { user: pu, profile: pf } = adminProviderDetail;
            const isBlocked =
              Boolean(pf.commissionBlocked) || pf.commissionOwed >= COMMISSION_BLOCK_LIMIT_KES;
            const provPays = payments
              .filter((pm) => pm.providerId === pu.id && pm.status === 'success')
              .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
            return {
              id: pu.id,
              name: pu.name,
              email: pu.email,
              phone: pu.phone || '',
              userStatus: pu.status,
              joined: formatMonthYear(pu.createdAt),
              service: pf.serviceType,
              area: pf.area,
              price: pf.price,
              expressFee: pf.expressFee,
              avatarUrl: pf.avatarUrl ?? null,
              rating: pf.rating,
              ratingCount: pf.ratingCount,
              completed: pf.completedCount,
              online: pu.status === 'active' && !isBlocked && Boolean(pf.isAvailable),
              verified: Boolean(pf.adminVerified),
              verificationPending: Boolean(pf.verificationRequested),
              verificationSubmittedAt: pf.verificationRequestedAt,
              expressEligible: pu.status === 'active' && Boolean(pf.expressEligible),
              owedKes: pf.commissionOwed,
              isBlocked,
              lastPaymentAt: provPays[0]?.createdAt || null,
              lastPaymentKes: provPays[0]?.amount || 0,
            };
          })()
          : undefined);
      if (!p) {
        return (
          <div className="page-head">
            <div>
              <div className="eyebrow">Provider</div>
              <h1 className="page-title">Provider not found</h1>
              <p className="masthead-sub">This provider could not be found.</p>
            </div>
            <button type="button" className="btn" onClick={() => navigate('/admin/users')}>
              Back to providers
            </button>
          </div>
        );
      }

      const provErrands = errands
        .filter((e) => e.providerId === p.id)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, 6);
      const provPayments = payments.filter((pm) => pm.providerId === p.id);

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Provider profile</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                {p.name}
              </h1>
              <p className="masthead-sub">
                {p.service} · {p.area} · joined {p.joined}
              </p>
            </div>
            <button type="button" className="btn" onClick={() => navigate('/admin/users')}>
              Back to providers
            </button>
          </div>

          <div className="stack">
            <section className="card" aria-labelledby="h-profile">
              <div className="provider-head">
                <span className="avatar" aria-hidden="true" style={{ overflow: 'hidden' }}>
                  <AvatarContent name={p.name} avatarUrl={p.avatarUrl} />
                </span>
                <div className="provider-head-copy">
                  <h2>{p.name}</h2>
                  <p>
                    {p.service} · {p.area} · {p.email}
                  </p>
                  <div className="job-tags">
                    {p.verified ? (
                      <span className="chip c-ok">
                        <Icon name="shield" />
                        Admin approved
                      </span>
                    ) : p.verificationPending ? (
                      <span className="chip c-warn">
                        <Icon name="clock" />
                        Review pending
                      </span>
                    ) : p.expressEligible ? (
                      <span className="chip c-express">
                        <Icon name="bolt" />
                        Express merit
                      </span>
                    ) : (
                      <span className="chip c-muted">
                        <Icon name="shield" />
                        Standard tier
                      </span>
                    )}
                    {p.userStatus === 'suspended' ? (
                      <span className="chip c-danger">
                        <Icon name="x" />
                        Account suspended
                      </span>
                    ) : p.online ? (
                      <span className="chip c-ok">
                        <Icon name="check" />
                        Online
                      </span>
                    ) : (
                      <span className="chip c-muted">
                        <Icon name="clock" />
                        Offline
                      </span>
                    )}
                    <LevelChipEl isBlocked={p.isBlocked} owedKes={p.owedKes} />
                  </div>
                </div>
                <div className="detail-actions" style={{ margin: 0, border: 0, padding: 0 }}>
                  <button
                    type="button"
                    className={`btn ${p.userStatus === 'active' ? 'btn-ghost-danger' : 'btn-primary'}`}
                    disabled={busyKey === `usr-${p.id}`}
                    onClick={() => handleToggleUserStatus(p.id, p.name, p.userStatus)}
                  >
                    {p.userStatus === 'active' ? 'Suspend account' : 'Reactivate account'}
                  </button>
                </div>
              </div>

              <dl className="stat-grid">
                <div>
                  <dt>Rating</dt>
                  <dd>{p.ratingCount ? `${p.rating.toFixed(1)} / 5` : 'No ratings'}</dd>
                </div>
                <div>
                  <dt>Errands done</dt>
                  <dd>{p.completed}</dd>
                </div>
                <div>
                  <dt>Standard fee</dt>
                  <dd>{fmt.kes(p.price)}</dd>
                </div>
                <div>
                  <dt>Express eligible</dt>
                  <dd>{p.expressEligible ? 'Yes' : 'No'}</dd>
                </div>
              </dl>
            </section>

            <section className="card" aria-labelledby="h-compliance">
              <div className="card-head">
                <div>
                  <h2 id="h-compliance">Verification &amp; compliance</h2>
                  <p className="sub">Express dispatch approval and compliance</p>
                </div>
                {p.verified ? (
                  <span className="chip c-ok">
                    <Icon name="shield" />
                    Admin approved
                  </span>
                ) : p.verificationPending ? (
                  <span className="chip c-warn">
                    <Icon name="clock" />
                    Awaiting review
                  </span>
                ) : (
                  <span className="chip c-muted">
                    <Icon name="alert" />
                    Not requested
                  </span>
                )}
              </div>
              <dl className="detail-contact">
                <div>
                  <dt>Email</dt>
                  <dd>{p.email || '-'}</dd>
                </div>
                <div>
                  <dt>Express approval</dt>
                  <dd>
                    {p.verified
                      ? 'Approved by admin'
                      : p.verificationPending
                        ? 'Awaiting review'
                        : 'Not requested'}
                  </dd>
                </div>
                <div>
                  <dt>Submitted</dt>
                  <dd>
                    {p.verificationSubmittedAt ? timeAgo(p.verificationSubmittedAt) : '-'}
                  </dd>
                </div>
              </dl>
              {p.verificationPending && (
                <div className="detail-actions">
                  <button
                    type="button"
                    className="btn btn-ghost-danger"
                    disabled={busyKey === `ver-${p.id}`}
                    onClick={() => handleReviewVerification(p, 'decline')}
                  >
                    Decline request
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busyKey === `ver-${p.id}`}
                    onClick={() => handleReviewVerification(p, 'approve')}
                  >
                    Approve Express
                  </button>
                </div>
              )}
            </section>

            <section className="card" aria-labelledby="h-money">
              <div className="card-head">
                <div>
                  <h2 id="h-money">Commission</h2>
                  <p className="sub">Balance, last settlement and block threshold</p>
                </div>
                <LevelChipEl isBlocked={p.isBlocked} owedKes={p.owedKes} />
              </div>
              <dl className="detail-fees">
                <div>
                  <dt>Outstanding</dt>
                  <dd className="num">{fmt.kes(p.owedKes)}</dd>
                </div>
                <div>
                  <dt>Last payment</dt>
                  <dd className="num">{p.lastPaymentAt ? fmt.kes(p.lastPaymentKes) : 'None'}</dd>
                </div>
                <div>
                  <dt>Last settled</dt>
                  <dd>{p.lastPaymentAt ? fmt.when(p.lastPaymentAt) : '-'}</dd>
                </div>
              </dl>
              {provPayments.length > 0 ? (
                <ul className="ops-log" style={{ marginTop: 12 }}>
                  {provPayments.map((s) => (
                    <li key={s.id}>
                      <time>{fmt.when(s.createdAt)}</time>
                      <span>
                        {fmt.kes(s.amount)} · {s.mpesaReceipt || s.checkoutRequestId || 'STK'} ·{' '}
                        {s.status}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="note" style={{ marginTop: 10 }}>
                  No commission settlement attempts recorded yet.
                </p>
              )}
            </section>

            <AdminStrikeCard
              summary={strikeSummary}
              busyId={strikeBusy}
              onRemove={handleRemoveStrike}
              onClearReview={() => routeInfo.key && handleClearStrikeReview(routeInfo.key)}
            />

            <section className="card" aria-labelledby="h-provider-errands">
              <div className="card-head">
                <div>
                  <h2 id="h-provider-errands">Recent errands</h2>
                  <p className="sub">Latest work for this provider</p>
                </div>
                <button
                  type="button"
                  className="link"
                  onClick={() => navigate('/admin/errands')}
                >
                  All errands <Icon name="arrow" />
                </button>
              </div>
              {provErrands.length > 0 ? (
                <div className="table-wrap">
                  <table className="table ops-table">
                    <thead>
                      <tr>
                        <th scope="col">Errand</th>
                        <th scope="col">Customer</th>
                        <th scope="col">Status</th>
                        <th scope="col">Fee</th>
                        <th scope="col" />
                      </tr>
                    </thead>
                    <tbody>
                      {provErrands.map((e) => (
                        <tr key={e.id}>
                          <td>
                            <b>{e.description.slice(0, 48)}</b>
                            <div className="sub">{ageOf(e)}</div>
                          </td>
                          <td>{getCustomerName(e)}</td>
                          <td>
                            <StatusChipEl status={e.status} />
                          </td>
                          <td className="num amount">{fmt.kes(e.serviceFee)}</td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => navigate(`/admin/errands/${e.id}`)}
                            >
                              View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyNote>No errands assigned to this provider yet.</EmptyNote>
              )}
            </section>
          </div>
        </>
      );
    }

    /* ==================== 6. VERIFICATION QUEUE ==================== */
    if (routeInfo.route === 'verification') {
      const verifiedTotal = providerRows.filter((p) => p.verified).length;
      const oldestVerifIso =
        pendingVerifications
          .map((p) => p.verificationSubmittedAt)
          .filter((x): x is string => Boolean(x))
          .sort((a, b) => Date.parse(a) - Date.parse(b))[0] || null;
      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Trust &amp; safety</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                Verification
              </h1>
              <p className="masthead-sub">
                Check new runners' IDs, then review Express requests.
              </p>
            </div>
            <button
              type="button"
              className="btn"
              onClick={() =>
                setConfirmModal({
                  title: 'Express approval checklist',
                  body: 'Approve only when the provider listing, Kenyan phone number, and track record are reliable for urgent Express dispatch (15-minute reply). Runners with 2 or more active strikes stay without Express until the date shown, even if approved.',
                  infoOnly: true,
                })
              }
            >
              <Icon name="shield" />
              Review policy
            </button>
          </div>

          <div
            className="kpi-strip"
            style={{ marginBottom: 16 }}
            role="group"
            aria-label="Verification summary"
          >
            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Awaiting review</span>
                  <span className="kpi-icon">
                    <Icon name="clock" />
                  </span>
                </div>
                <div className="kpi-value"><CountUp text={String(pendingVerifications.length)} /></div>
                <div className="kpi-foot">
                  <span className="kpi-note">
                    {pendingVerifications.length
                      ? oldestVerifIso
                        ? `Oldest ${timeAgo(oldestVerifIso)}`
                        : 'Awaiting admin check'
                      : 'Queue clear'}
                  </span>
                </div>
              </section>
            </div>
            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Admin approved</span>
                  <span className="kpi-icon">
                    <Icon name="shield" />
                  </span>
                </div>
                <div className="kpi-value"><CountUp text={String(verifiedTotal)} /></div>
                <div className="kpi-foot">
                  <span className="kpi-note">of {providerRows.length} in the book</span>
                </div>
              </section>
            </div>
            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Express eligible</span>
                  <span className="kpi-icon">
                    <Icon name="bolt" />
                  </span>
                </div>
                <div className="kpi-value"><CountUp text={String(providerRows.filter((p) => p.expressEligible).length)} /></div>
                <div className="kpi-foot">
                  <span className="kpi-note">4.0★+ merit or admin approved</span>
                </div>
              </section>
            </div>
            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Open reports</span>
                  <span className="kpi-icon">
                    <Icon name="alert" />
                  </span>
                </div>
                <div className="kpi-value"><CountUp text={String(openReports.length)} /></div>
                <div className="kpi-foot">
                  <span className="kpi-note">2+ strikes turn Express off</span>
                </div>
              </section>
            </div>
          </div>

          <AdminIdChecks
            checks={idChecks}
            busyKey={busyKey}
            onApprove={handleApproveIdCheck}
            onReupload={handleReuploadIdCheck}
            onPhotosExpired={refreshIdChecks}
          />

          <section className="card" aria-labelledby="h-queue">
            <div className="card-head">
              <div>
                <h2 id="h-queue">Verification queue</h2>
                <p className="sub">Approve or decline pending Express requests</p>
              </div>
              <span className="count">{pendingVerifications.length}</span>
            </div>

            {pendingVerifications.length > 0 ? (
              pendingVerifications.map((p) => (
                <div key={p.id} className="verify-row">
                  <div className="desk-person">
                    <span className="request-avatar" aria-hidden="true">
                      <AvatarContent name={p.name} avatarUrl={p.avatarUrl} />
                    </span>
                    <div>
                      <strong>{p.name}</strong>
                      <p>
                        {p.service} · {p.area}
                      </p>
                      <p className="num">{p.phone || p.email}</p>
                    </div>
                  </div>
                  <div className="verify-meta">
                    <p>
                      Submitted {timeAgo(p.verificationSubmittedAt)} · {p.completed} completed errands ·{' '}
                      {p.ratingCount ? `${p.rating.toFixed(1)}★` : 'Unrated'}
                    </p>
                  </div>
                  <div className="desk-actions">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => navigate(`/admin/providers/${p.id}`)}
                    >
                      Profile
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost-danger"
                      disabled={busyKey === `ver-${p.id}`}
                      onClick={() => handleReviewVerification(p, 'decline')}
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busyKey === `ver-${p.id}`}
                      onClick={() => handleReviewVerification(p, 'approve')}
                    >
                      Approve
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <div className="page-empty">
                <div className="state">
                  <span className="state-icon">
                    <Icon name="check" />
                  </span>
                  <div>
                    <strong>The queue is clear</strong>
                    <p>Every applicant has been reviewed. New requests will appear here.</p>
                  </div>
                </div>
              </div>
            )}
          </section>

          <div className="info-card" style={{ marginTop: 16 }}>
            <h3>
              <Icon name="info" />
              Review standard
            </h3>
            <p>
              Approve to grant Express dispatch manually. Providers also earn Express automatically once they reach a 4.0★+ average across 5+ rated errands, as long as they have fewer than 2 active strikes.
            </p>
          </div>
        </>
      );
    }

    /* ==================== 7. FINANCE ==================== */
    if (routeInfo.route === 'finance') {
      const sortedBalances = providerRows
        .slice()
        .sort((a, b) => Number(b.isBlocked) - Number(a.isBlocked) || b.owedKes - a.owedKes);
      const owingList = sortedBalances.filter((p) => p.owedKes > 0);
      const blockedCount = providerRows.filter((p) => p.isBlocked).length;
      const warnCount = providerRows.filter(
        (p) => p.owedKes >= COMMISSION_WARN_KES && !p.isBlocked,
      ).length;
      const weekSettlements = payments.filter(
        (s) => Date.now() - Date.parse(s.createdAt) < 7 * MS_DAY,
      ).length;

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Money</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                Finance
              </h1>
              <p className="masthead-sub">
                Commission owed by providers, weekly revenue ledger and M-Pesa STK Push settlements.
              </p>
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const csv = [
                  'Provider,Service,Area,Owed KES,Blocked,Last Payment KES',
                  ...sortedBalances.map((p) =>
                    [
                      p.name,
                      p.service,
                      p.area,
                      p.owedKes,
                      p.isBlocked,
                      p.lastPaymentKes,
                    ]
                      .map(csvCell)
                      .join(','),
                  ),
                ].join('\n');
                downloadTextFile('nyeri-commission.csv', csv, 'text/csv;charset=utf-8');
              }}
            >
              <Icon name="receipt" />
              Export CSV
            </button>
          </div>

          <div className="kpi-strip" role="group" aria-label="Finance summary">
            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Outstanding commission</span>
                  <span className="kpi-icon">
                    <Icon name="money" />
                  </span>
                </div>
                <div className="kpi-value"><span className="cur">KES</span>
<CountUp text={fmt.n.format(totalCommissionOwed)} /></div>
                <div className="kpi-foot">
                  <span className="kpi-note">{owingList.length} providers owing</span>
                </div>
              </section>
            </div>
            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Collected total</span>
                  <span className="kpi-icon">
                    <Icon name="receipt" />
                  </span>
                </div>
                <div className="kpi-value"><span className="cur">KES</span>
<CountUp text={fmt.n.format(totalCommissionCollected)} /></div>
                <div className="kpi-foot">
                  <span className="kpi-note">Confirmed M-Pesa settlements</span>
                </div>
              </section>
            </div>
            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Blocked listings</span>
                  <span className="kpi-icon">
                    <Icon name="alert" />
                  </span>
                </div>
                <div className="kpi-value"><CountUp text={String(blockedCount)} /></div>
                <div className="kpi-foot">
                  <span className="kpi-note">{warnCount} near the KES 500 limit</span>
                </div>
              </section>
            </div>
            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Settlements this week</span>
                  <span className="kpi-icon">
                    <Icon name="check" />
                  </span>
                </div>
                <div className="kpi-value"><CountUp text={String(weekSettlements)} /></div>
                <div className="kpi-foot">
                  <span className="kpi-note">STK Push attempts</span>
                </div>
              </section>
            </div>
          </div>

          <section className="card" aria-labelledby="h-balances" style={{ marginTop: 16 }}>
            <div className="card-head">
              <div>
                <h2 id="h-balances">Provider balances</h2>
                <p className="sub">10% commission accrued on confirmed errands</p>
              </div>
              <span className="count">{providerRows.length}</span>
            </div>
            {providerRows.length > 0 ? (
              <AdminBalancesList
                rows={sortedBalances}
                warnKes={COMMISSION_WARN_KES}
                blockKes={COMMISSION_BLOCK_LIMIT_KES}
                onOpen={(id) => navigate(`/admin/providers/${id}`)}
              />
            ) : (
              <EmptyNote>No providers registered yet.</EmptyNote>
            )}
          </section>

          <div style={{ marginTop: 16 }}>
            <LazyCommissionTrendChart
              title="Weekly ledger"
              subtitle="10% commission accrued on confirmed errands vs. M-Pesa settlements · last 8 weeks"
              data={
                stats?.weeklyCommission?.length
                  ? stats.weeklyCommission
                  : analyticsData.commissionRows.map((r) => ({
                      weekLabel: r.label,
                      amount: r.value,
                    }))
              }
            />
          </div>

          <section className="card" aria-labelledby="h-settlements" style={{ marginTop: 16 }}>
            <div className="card-head">
              <div>
                <h2 id="h-settlements">Settlement attempts</h2>
                <p className="sub">M-Pesa STK Push payment log</p>
              </div>
              <span className="count">{payments.length}</span>
            </div>
            {payments.length > 0 ? (
              <AdminSettlementsList
                payments={payments}
                providerName={(s) =>
                  s.providerName ||
                  providerRows.find((p) => p.id === s.providerId)?.name ||
                  'Provider'
                }
                onOpenProvider={(id) => navigate(`/admin/providers/${id}`)}
              />
            ) : (
              <EmptyNote>No settlement attempts recorded yet.</EmptyNote>
            )}
          </section>
        </>
      );
    }

    /* ==================== 8. SUPPORT / INCIDENT REPORTS ==================== */
    if (routeInfo.route === 'support') {
      const openCount = supportTickets.filter((t) => t.status === 'open').length;
      const reviewCount = supportTickets.filter((t) => t.status === 'in_progress').length;
      const resolvedCount = supportTickets.filter((t) => t.status === 'resolved').length;
      const fromCustomers = supportTickets.filter((t) => t.requesterRole !== 'provider').length;
      const fromProviders = supportTickets.length - fromCustomers;
      const ticketTime = (t: SupportTicket) => Date.parse(t.lastMessageAt || t.updatedAt);
      const q = supportQuery.trim().toLowerCase();
      const visibleTickets = supportTickets
        .filter((t) => supportStatus === 'all' || t.status === supportStatus)
        .filter(
          (t) =>
            supportFrom === 'all' ||
            (supportFrom === 'provider' ? t.requesterRole === 'provider' : t.requesterRole !== 'provider'),
        )
        .filter(
          (t) =>
            !q ||
            [t.subject, t.requesterName, t.id, SUPPORT_CATEGORY_LABEL[t.category], t.errand?.serviceType, t.errand?.area]
              .filter(Boolean)
              .some((x) => String(x).toLowerCase().includes(q)),
        )
        .sort(
          (a, b) =>
            Number(a.status === 'resolved') - Number(b.status === 'resolved') ||
            ticketTime(b) - ticketTime(a),
        );
      const shownTickets = visibleTickets.slice(0, supportShown);
      const waiting = supportTickets
        .filter((t) => t.status !== 'resolved')
        .sort((a, b) => ticketTime(a) - ticketTime(b))
        .slice(0, 4);
      // Open reports first, nearest 48-hour deadline first; decided ones newest decision first.
      const sortedReports = reports
        .slice()
        .sort(
          (a, b) =>
            Number(a.status !== 'open') - Number(b.status !== 'open') ||
            (a.status === 'open'
              ? reportDueMs(a) - reportDueMs(b)
              : Date.parse(b.reviewedAt || b.createdAt) - Date.parse(a.reviewedAt || a.createdAt)),
        );
      const reportViews = {
        review: sortedReports.filter((r) => r.status === 'open'),
        upheld: sortedReports.filter((r) => r.status === 'upheld'),
        dismissed: sortedReports.filter((r) => r.status === 'dismissed'),
        runners: sortedReports.filter((r) => r.againstRole !== 'customer'),
        customers: sortedReports.filter((r) => r.againstRole === 'customer'),
      };
      const viewReports = reportViews[reportView];
      const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
      const ticketState: Record<string, [string, string]> = {
        open: ['warn', 'Open'],
        in_progress: ['soft', 'In review'],
        resolved: ['off', 'Resolved'],
      };
      const stats: Array<{ label: string; value: number; note: string; icon: keyof typeof I; tone: string }> = [
        { label: 'Open tickets', value: openCount, note: 'need a reply', icon: 'support', tone: openCount ? 'warn' : 'muted' },
        { label: 'In review', value: reviewCount, note: 'being handled', icon: 'pulse', tone: 'muted' },
        { label: 'Resolved', value: resolvedCount, note: 'closed', icon: 'check', tone: 'muted' },
        {
          label: 'Incident reports',
          value: openReports.length,
          note: openReports.length ? 'open to review' : `${reports.length} filed in total`,
          icon: 'alert',
          tone: openReports.length ? 'warn' : 'muted',
        },
      ];

      return (
        <div className="sd-page sd-admin">
          <div className="page-head">
            <div>
              <div className="eyebrow">Customers &amp; providers</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                Support
              </h1>
              <p className="masthead-sub">
                Reply to customer and provider tickets and review formal incident reports across Nyeri County.
              </p>
            </div>
            <button type="button" className="btn" onClick={() => navigate('/admin/errands')}>
              Open errands <Icon name="arrow" />
            </button>
          </div>

          <section className="card sd-stats" role="group" aria-label="Support summary">
            {stats.map((st) => (
              <div key={st.label} className="sd-stat">
                <span className={`sd-stat-icon t-${st.tone}`} aria-hidden="true">
                  <Icon name={st.icon} />
                </span>
                <div className="sd-stat-copy">
                  <span className="sd-stat-label">{st.label}</span>
                  <span className="sd-stat-value">
                    <b>
                      <CountUp text={String(st.value)} />
                    </b>
                    <small>{st.note}</small>
                  </span>
                </div>
              </div>
            ))}
          </section>

          <div className="sd-grid">
            <div className="sd-main">
              <section className="card sd-tickets" aria-labelledby="h-support-tickets">
                <div className="sd-tickets-head">
                  <h2 id="h-support-tickets">Support tickets</h2>
                  <label className="sd-search">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="11" cy="11" r="7" />
                      <path d="m20 20-3.5-3.5" />
                    </svg>
                    <span className="sr-only">Search tickets</span>
                    <input
                      type="search"
                      className="input"
                      placeholder="Search name, subject or #ID"
                      value={supportQuery}
                      onChange={(ev) => {
                        setSupportQuery(ev.target.value);
                        setSupportShown(8);
                      }}
                    />
                  </label>
                </div>

                <div className="sd-filters">
                  <div className="seg sd-seg" role="group" aria-label="Filter support tickets by status">
                    {(
                      [
                        ['all', 'All', supportTickets.length],
                        ['open', 'Open', openCount],
                        ['in_progress', 'In review', reviewCount],
                        ['resolved', 'Resolved', resolvedCount],
                      ] as const
                    ).map(([val, label, n]) => (
                      <button
                        key={val}
                        type="button"
                        aria-pressed={supportStatus === val}
                        onClick={() => {
                          setSupportStatus(val);
                          setSupportShown(8);
                        }}
                      >
                        {label}
                        <span className="seg-count">{n}</span>
                      </button>
                    ))}
                  </div>
                  <div className="seg sd-seg" role="group" aria-label="Filter support tickets by requester">
                    {(
                      [
                        ['all', 'Everyone'],
                        ['customer', 'Customers'],
                        ['provider', 'Providers'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        aria-pressed={supportFrom === val}
                        onClick={() => {
                          setSupportFrom(val);
                          setSupportShown(8);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {shownTickets.length > 0 ? (
                  <ul className="sd-list">
                    {shownTickets.map((t) => {
                      const [tone, label] =
                        t.urgent && t.status !== 'resolved'
                          ? ['bad', 'Urgent']
                          : ticketState[t.status] || ['off', t.status];
                      return (
                        <li key={t.id}>
                          <button
                            type="button"
                            className="sd-row"
                            onClick={() => navigate(`/admin/support/tickets/${t.id}`)}
                          >
                            <span className="sd-row-copy">
                              <strong>{t.subject}</strong>
                              <small>
                                #{t.id.slice(0, 8).toUpperCase()} · {t.requesterName} (
                                {t.requesterRole === 'provider' ? 'Provider' : 'Customer'}) ·{' '}
                                {SUPPORT_CATEGORY_SHORT[t.category]}
                                {t.errand ? ` · ${t.errand.serviceType}, ${t.errand.area}` : ''}
                              </small>
                            </span>
                            <span className="sd-row-status">
                              <span className={`ac-state is-${tone}`}>
                                <i aria-hidden="true" />
                                {label}
                              </span>
                            </span>
                            <span className="sd-row-date" title={`Updated ${timeAgo(t.lastMessageAt || t.updatedAt)}`}>
                              {dayFmt.format(new Date(t.lastMessageAt || t.updatedAt))}
                            </span>
                            <span
                              className={`sd-row-msgs${t.messageCount ? '' : ' none'}`}
                              aria-label={`${t.messageCount} ${t.messageCount === 1 ? 'message' : 'messages'}`}
                            >
                              <Icon name="chat" />
                              {t.messageCount}
                            </span>
                            <span className="sd-row-chev" aria-hidden="true">
                              <Icon name="chevron" />
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="sd-empty">
                    <span className="sd-stat-icon t-muted" aria-hidden="true">
                      <Icon name="support" />
                    </span>
                    <div>
                      <strong>{supportTickets.length ? 'No tickets match' : 'No support tickets yet'}</strong>
                      <p>
                        {supportTickets.length
                          ? 'Try another search or filter.'
                          : 'Issues submitted by customers or providers from their Support desk will appear here.'}
                      </p>
                    </div>
                  </div>
                )}

                {visibleTickets.length > 0 && (
                  <div className="sd-foot">
                    <span>
                      Showing {shownTickets.length} of {visibleTickets.length}{' '}
                      {visibleTickets.length === 1 ? 'ticket' : 'tickets'}
                    </span>
                    {visibleTickets.length > supportShown && (
                      <button type="button" className="btn btn-sm" onClick={() => setSupportShown((n) => n + 8)}>
                        Show more
                      </button>
                    )}
                  </div>
                )}
              </section>

              <section className="card sd-tickets ir-panel" aria-labelledby="h-support-reports">
                <div className="sd-tickets-head">
                  <div>
                    <h2 id="h-support-reports">Incident reports</h2>
                    <p className="sd-sub">Nearest deadline first. Red means the 48-hour review time has passed.</p>
                  </div>
                  <span className="count" aria-label={`${openReports.length} to review`}>{openReports.length}</span>
                </div>
                {reports.length > 0 && (
                  <div className="seg sd-seg ir-seg" role="group" aria-label="Filter incident reports">
                    {(
                      [
                        ['review', 'To review'],
                        ['upheld', 'Upheld'],
                        ['dismissed', 'Dismissed'],
                        ['runners', 'About runners'],
                        ['customers', 'About customers'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        aria-pressed={reportView === val}
                        onClick={() => {
                          setReportView(val);
                          setReportsShown(8);
                        }}
                      >
                        {label}
                        <span className="seg-count">{reportViews[val].length}</span>
                      </button>
                    ))}
                  </div>
                )}
                {viewReports.length > 0 ? (
                  <ul className="sd-list ir-list">
                    {viewReports.slice(0, reportsShown).map((r) => {
                      const aboutCustomer = r.againstRole === 'customer';
                      const late = isReportLate(r);
                      const due = reportDueMs(r);
                      const sev = !aboutCustomer && r.status === 'upheld' && r.severity ? r.severity : null;
                      const [tone, label] =
                        r.status === 'open'
                          ? late
                            ? ['bad', `Late by ${spanText(Date.now() - due)}`]
                            : ['warn', `Review by ${fmt.when(new Date(due).toISOString())}`]
                          : r.status === 'upheld'
                            ? ['done', sev === 'minor' ? 'Upheld · warning' : sev === 'severe' ? 'Upheld · suspended' : sev === 'standard' ? 'Upheld · 1 strike' : 'Upheld']
                            : ['off', 'Dismissed'];
                      const cat = categoryLabel(r.category);
                      return (
                        <li key={r.id}>
                          <button
                            type="button"
                            className="ir-row is-admin"
                            onClick={() => navigate(`/admin/support/${r.id}`)}
                          >
                            <span className="ir-copy">
                              <strong className="ir-title">
                                <span>{reportTitle(r)}</span>
                                <span className="ir-tag">{aboutCustomer ? 'about customer' : 'about runner'}</span>
                              </strong>
                              <small>
                                {reportAboutName(r)} · reported by {r.reporter?.name || (aboutCustomer ? 'Runner' : 'Customer')}
                                {r.errand ? ` · ${r.errand.serviceType} · ${r.errand.area}` : ''}
                                {cat ? ` · ${cat}` : ''}
                              </small>
                            </span>
                            <span className={`ir-state is-${tone}`}>
                              <i aria-hidden="true" />
                              {label}
                            </span>
                            <span className="ir-date">filed {dayFmt.format(new Date(r.createdAt))}</span>
                            <span className="ir-chev" aria-hidden="true">
                              <svg viewBox="0 0 24 24">
                                <path d="m9 6 6 6-6 6" />
                              </svg>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="note sd-note">
                    {reports.length === 0
                      ? 'No incident reports. Customers can report a runner, and runners can report a customer, from Accept until 7 days after confirmation.'
                      : reportView === 'review'
                        ? 'Nothing to review. Every report has a decision.'
                        : 'No reports here.'}
                  </p>
                )}
                {viewReports.length > reportsShown && (
                  <div className="sd-foot">
                    <span>
                      Showing {reportsShown} of {viewReports.length}
                    </span>
                    <button type="button" className="btn btn-sm" onClick={() => setReportsShown((n) => n + 8)}>
                      Show more
                    </button>
                  </div>
                )}
              </section>
            </div>

            <aside className="sd-side">
              <section className="card sd-compose" aria-labelledby="h-support-waiting">
                <h2 id="h-support-waiting">Waiting longest</h2>
                <p className="sd-sub">Unresolved tickets, oldest activity first</p>
                {waiting.length > 0 ? (
                  <ul className="sd-wait">
                    {waiting.map((t) => {
                      const late = Date.now() - ticketTime(t) > MS_DAY;
                      return (
                        <li key={t.id}>
                          <button type="button" onClick={() => navigate(`/admin/support/tickets/${t.id}`)}>
                            <span>
                              <strong>{t.subject}</strong>
                              <small>
                                {t.requesterName} · {t.requesterRole === 'provider' ? 'Provider' : 'Customer'}
                              </small>
                            </span>
                            <em className={late ? 'is-late' : undefined}>{timeAgo(t.lastMessageAt || t.updatedAt)}</em>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="note sd-note">Nothing waiting. Every ticket is resolved.</p>
                )}

                <dl className="sd-split">
                  <div>
                    <dt>From customers</dt>
                    <dd>{fromCustomers}</dd>
                  </div>
                  <div>
                    <dt>From providers</dt>
                    <dd>{fromProviders}</dd>
                  </div>
                </dl>

                <div className="sd-rules">
                  <h3>Desk rules</h3>
                  <p>
                    <Icon name="clock" /> Reply within a day so trustworthy runners keep clear standing.
                  </p>
                  <p>
                    <Icon name="receipt" /> Check the errand timeline, M-Pesa codes and handover proof first.
                  </p>
                  <p>
                    <Icon name="check" /> Upholding a report about a runner: Minor warns, Standard adds a strike, Severe suspends.
                  </p>
                </div>
              </section>
            </aside>
          </div>
        </div>
      );
    }

    /* ==================== 9. SUPPORT THREAD / REPORT DETAIL ==================== */
    if (routeInfo.threadKind === 'ticket') {
      const ticket =
        (activeTicketDetail?.id === routeInfo.key ? activeTicketDetail : null) ||
        supportTickets.find((x) => x.id === routeInfo.key);

      if (ticketDetailLoading && !ticket) {
        return (
          <>
            <div className="page-head">
              <div>
                <div className="eyebrow">Support ticket</div>
                <h1 className="page-title" tabIndex={-1} id="page-h">
                  Loading ticket
                </h1>
              </div>
              <button type="button" className="btn" onClick={() => navigate('/admin/support')}>
                Back to support
              </button>
            </div>
            <div className="card">
              <div className="skel h1" />
              <div className="skel line" style={{ marginTop: 12 }} />
            </div>
          </>
        );
      }

      if (!ticket) {
        return (
          <div className="page-head">
            <div>
              <div className="eyebrow">Support</div>
              <h1 className="page-title">Ticket not found</h1>
              <p className="masthead-sub">This support ticket could not be found.</p>
            </div>
            <button type="button" className="btn" onClick={() => navigate('/admin/support')}>
              Back to support
            </button>
          </div>
        );
      }

      const stRow = SUPPORT_STATUS_META[ticket.status] || ['c-muted', 'info', ticket.status];
      const ticketMsgs = ticket.messages || [];
      const linkedTicketErrand = ticket.errandId
        ? errands.find((e) => e.id === ticket.errandId)
        : undefined;
      // B (small): urgent "Get help" tickets let the admin cancel the errand with no commission.
      const helpErrandStatus = linkedTicketErrand?.status ?? ticket.errand?.status;
      const canCancelHelpErrand =
        Boolean(ticket.urgent && ticket.errandId) &&
        (helpErrandStatus === 'in_progress' || helpErrandStatus === 'accepted');
      const handleAdminCancelErrand = () => {
        const runner = linkedTicketErrand?.provider?.name || 'the runner';
        setConfirmModal({
          title: 'Cancel this errand?',
          body: `Only do this after calling ${ticket.requesterName} and ${runner}. The errand ends now, no commission is charged, both sides are told, and the customer can choose another runner. This ticket is marked resolved.`,
          okLabel: 'Cancel errand',
          danger: true,
          onConfirm: async () => {
            try {
              setBusyKey(`sup-${ticket.id}`);
              await mockApi.adminCancelErrand(ticket.errandId!);
              toast('Errand cancelled. No commission charged.');
              await loadAdminWorkspace(true);
              setActiveTicketDetail(await mockApi.getSupportTicket(ticket.id));
            } catch (err) {
              toast((err as AppError)?.message || 'Could not cancel the errand.', true);
            } finally {
              setBusyKey(null);
            }
          },
        });
      };

      const handleAdminTicketStatus = async (nextStatus: SupportTicketStatus) => {
        try {
          setBusyKey(`sup-${ticket.id}`);
          const updated = await mockApi.updateSupportTicketStatus(ticket.id, nextStatus);
          setActiveTicketDetail(updated);
          toast(
            nextStatus === 'resolved'
              ? 'Ticket marked resolved'
              : nextStatus === 'in_progress'
                ? 'Ticket marked in review'
                : 'Ticket reopened',
          );
          await loadAdminWorkspace(true);
        } catch (err) {
          toast((err as AppError)?.message || 'Could not update ticket status.', true);
        } finally {
          setBusyKey(null);
        }
      };

      const handleAdminTicketReply = async (ev: React.FormEvent) => {
        ev.preventDefault();
        const clean = adminReplyBody.trim();
        if (!clean) return;
        try {
          setAdminReplyBusy(true);
          const updated = await mockApi.replySupportTicket(ticket.id, clean);
          setActiveTicketDetail(updated);
          setAdminReplyBody('');
          toast('Reply sent to requester');
          await loadAdminWorkspace(true);
        } catch (err) {
          toast((err as AppError)?.message || 'Could not send reply.', true);
        } finally {
          setAdminReplyBusy(false);
        }
      };

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">
                Support ticket · {ticket.requesterRole === 'provider' ? 'Provider' : 'Customer'}
              </div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                {ticket.subject}
              </h1>
              <p className="masthead-sub">
                {ticket.requesterName} · {ticket.requesterPhone || ticket.requesterEmail || ticket.requesterRole} ·{' '}
                {SUPPORT_CATEGORY_LABEL[ticket.category]} · {ticket.id.slice(0, 8).toUpperCase()}
              </p>
            </div>
            <button type="button" className="btn" onClick={() => navigate('/admin/support')}>
              Back to support
            </button>
          </div>

          <div className="stack">
            <section className="card" aria-labelledby="h-thread">
              <div className="card-head">
                <div>
                  <h2 id="h-thread">Ticket summary</h2>
                  <p className="sub">Submitted {fmt.when(ticket.createdAt)}</p>
                </div>
                <div className="detail-badges">
                  {ticket.urgent && ticket.status !== 'resolved' && (
                    <span className="chip c-danger">
                      <Icon name="alert" />
                      Urgent
                    </span>
                  )}
                  <span className={`chip ${stRow[0]}`}>
                    <Icon name={stRow[1]} />
                    {stRow[2]}
                  </span>
                </div>
              </div>

              <div className="support-note" style={{ marginTop: 0 }}>
                <b>Requester details:</b> {ticket.description}
              </div>

              {ticket.urgent && (
                <div className="support-note">
                  <b>Errand taking too long.</b> Call both sides:{' '}
                  {ticket.requesterName} {ticket.requesterPhone || ''}
                  {linkedTicketErrand?.provider?.name
                    ? ` · runner ${linkedTicketErrand.provider.name} ${linkedTicketErrand.provider.phone || ''}`
                    : ''}
                  . If it can be finished, let it continue and resolve this ticket. If not, cancel the errand (no commission).
                </div>
              )}

              <div className="detail-actions">
                {canCancelHelpErrand && (
                  <button
                    type="button"
                    className="btn btn-ghost-danger"
                    disabled={busyKey === `sup-${ticket.id}`}
                    onClick={handleAdminCancelErrand}
                  >
                    Cancel errand (no commission)
                  </button>
                )}
                {ticket.status === 'open' && (
                  <button
                    type="button"
                    className="btn"
                    disabled={busyKey === `sup-${ticket.id}`}
                    onClick={() => handleAdminTicketStatus('in_progress')}
                  >
                    <Icon name="pulse" />
                    Mark in review
                  </button>
                )}
                {ticket.status !== 'resolved' ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busyKey === `sup-${ticket.id}`}
                    onClick={() => handleAdminTicketStatus('resolved')}
                  >
                    <Icon name="check" />
                    Resolve ticket
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn"
                    disabled={busyKey === `sup-${ticket.id}`}
                    onClick={() => handleAdminTicketStatus('open')}
                  >
                    Reopen ticket
                  </button>
                )}
                {ticket.requesterRole === 'provider' && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => navigate(`/admin/providers/${ticket.requesterId}`)}
                  >
                    Open provider profile
                  </button>
                )}
                {ticket.errandId && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => navigate(`/admin/errands/${ticket.errandId}`)}
                  >
                    Open linked errand
                  </button>
                )}
              </div>
            </section>

            <section className="card" aria-labelledby="h-ticket-messages">
              <div className="card-head">
                <div>
                  <h2 id="h-ticket-messages">Conversation log</h2>
                  <p className="sub">
                    {ticketMsgs.length} {ticketMsgs.length === 1 ? 'message' : 'messages'}
                  </p>
                </div>
              </div>

              {ticketMsgs.length > 0 ? (
                <ul className="chat-messages">
                  {ticketMsgs.map((m) => {
                    const isAdmin = m.senderRole === 'admin';
                    return (
                      <li
                        key={m.id}
                        className={`chat-message${isAdmin ? ' outgoing' : ''}`}
                      >
                        <div className="chat-message-meta">
                          <b>{isAdmin ? 'Operations desk (you)' : m.senderName}</b>
                          <time dateTime={m.createdAt}>{fmt.when(m.createdAt)}</time>
                        </div>
                        <div className="chat-bubble">{m.message}</div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="note">No messages recorded yet.</p>
              )}

              <div className="divider" />

              <form onSubmit={handleAdminTicketReply}>
                <div className="field">
                  <label htmlFor="admin-ticket-reply">Reply to {ticket.requesterName}</label>
                  <textarea
                    id="admin-ticket-reply"
                    className="input"
                    rows={3}
                    maxLength={2000}
                    placeholder="Write an operations response (notifies requester automatically)…"
                    value={adminReplyBody}
                    onChange={(ev) => setAdminReplyBody(ev.target.value)}
                    required
                  />
                </div>
                <div className="detail-actions">
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={adminReplyBusy || !adminReplyBody.trim()}
                    aria-busy={adminReplyBusy || undefined}
                  >
                    Send reply <Icon name="arrow" />
                  </button>
                </div>
              </form>
            </section>

            {(linkedTicketErrand || ticket.errand) && (
              <section className="card" aria-labelledby="h-linked-ticket">
                <div className="card-head">
                  <div>
                    <h2 id="h-linked-ticket">Linked errand</h2>
                    <p className="sub">
                      {linkedTicketErrand?.description ||
                        `${ticket.errand?.serviceType} in ${ticket.errand?.area}`}
                    </p>
                  </div>
                  {linkedTicketErrand && <StatusChipEl status={linkedTicketErrand.status} />}
                </div>
                <div className="detail-actions">
                  <button
                    type="button"
                    className="btn"
                    onClick={() => navigate(`/admin/errands/${ticket.errandId}`)}
                  >
                    Open errand detail
                  </button>
                </div>
              </section>
            )}
          </div>
        </>
      );
    }

    const report = reports.find((x) => x.id === routeInfo.key);
    if (!report) {
      return (
        <div className="page-head">
          <div>
            <div className="eyebrow">Support</div>
            <h1 className="page-title">Report not found</h1>
            <p className="masthead-sub">This report could not be found.</p>
          </div>
          <button type="button" className="btn" onClick={() => navigate('/admin/support')}>
            Back to support
          </button>
        </div>
      );
    }

    const linkedErrand = errands.find((e) => e.id === report.errandId);
    const aboutCustomer = report.againstRole === 'customer';
    const aboutName = reportAboutName(report);
    const reporterName = report.reporter?.name || (aboutCustomer ? 'Runner' : 'Customer');
    const repDue = reportDueMs(report);
    const repLate = isReportLate(report);
    const repCat = categoryLabel(report.category);
    const record = !aboutCustomer && reportRecord && reportRecord.providerId === report.provider?.userId ? reportRecord : null;

    return (
      <>
        <div className="page-head">
          <div>
            <div className="eyebrow">Incident report · {aboutCustomer ? 'about a customer' : 'about a runner'}</div>
            <h1 className="page-title" tabIndex={-1} id="page-h">
              {reportTitle(report)}
            </h1>
            <p className="masthead-sub">
              About {aboutName} ({aboutCustomer ? 'customer' : 'runner'}) · reported by {reporterName} ·{' '}
              #{report.id.slice(0, 8).toUpperCase()}
            </p>
          </div>
          <button type="button" className="btn" onClick={() => navigate('/admin/support')}>
            Back to support
          </button>
        </div>

        <div className="stack">
          <section className="card" aria-labelledby="h-thread">
            <div className="card-head">
              <div>
                <h2 id="h-thread">What was reported</h2>
                <p className="sub">
                  Filed {fmt.when(report.createdAt)}
                  {report.errand ? ` · ${report.errand.serviceType} · ${report.errand.area}` : ''}
                  {repCat ? ` · ${repCat}` : ''}
                </p>
              </div>
            </div>

            <p className="ir-due">
              {report.status === 'open' ? (
                <span className={`ir-state ${repLate ? 'is-bad' : 'is-warn'}`}>
                  <i aria-hidden="true" />
                  {repLate
                    ? `Late by ${spanText(Date.now() - repDue)}. The 48-hour review time has passed`
                    : `Review by ${fmt.when(new Date(repDue).toISOString())}`}
                </span>
              ) : (
                <span className={`ir-state ${report.status === 'dismissed' ? 'is-off' : ''}`}>
                  <i aria-hidden="true" />
                  {report.status === 'upheld'
                    ? `Upheld${!aboutCustomer && report.severity ? ` as ${SEVERITY_TEXT[report.severity]}` : ''}`
                    : 'Dismissed'}
                  {report.reviewedAt ? ` · ${fmt.when(report.reviewedAt)}` : ''}
                </span>
              )}
            </p>

            <blockquote className="ir-quote">“{report.reason}”</blockquote>

            {!aboutCustomer && (
              <p className="ir-record">
                {aboutName.split(' ')[0]}'s record:{' '}
                {record ? `${record.activeCount} ${record.activeCount === 1 ? 'strike' : 'strikes'} in the last 90 days` : 'strikes loading…'}
                {report.provider ? ` · rating ${report.provider.rating ? report.provider.rating.toFixed(1) : 'new'}` : ''}
              </p>
            )}

            {report.status === 'open' && (
              <p className="ir-next" style={{ marginTop: 12 }}>
                {aboutCustomer ? (
                  <>
                    <b>Upholding</b> counts against {aboutName.split(' ')[0]}: 2 in 30 days sends a warning, 3 pauses their
                    Express requests for 14 days, 5 sends the account for review. Refused to pay, Abusive and Unsafe
                    location go straight to account review.
                  </>
                ) : (
                  <>
                    <b>Upholding</b> asks how serious it was: <b>Minor</b> (warning, no strike), <b>Standard</b> (1 strike) or{' '}
                    <b>Severe</b> (suspended now).
                  </>
                )}{' '}
                {reporterName.split(' ')[0]} is told the outcome, not the penalty.
              </p>
            )}

            {report.status === 'open' ? (
              <div className="detail-actions">
                <button
                  type="button"
                  className="btn"
                  disabled={busyKey === `rep-${report.id}`}
                  onClick={() => handleReviewReport(report, 'dismiss')}
                >
                  <Icon name="check" />
                  Dismiss report
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={busyKey === `rep-${report.id}`}
                  onClick={() => handleReviewReport(report, 'uphold')}
                >
                  <Icon name="alert" />
                  Uphold report
                </button>
              </div>
            ) : null}
          </section>

          {(linkedErrand || report.errand || report.errandId) && (
            <section className="card" aria-labelledby="h-linked">
              <div className="card-head">
                <div>
                  <h2 id="h-linked">Linked errand</h2>
                  <p className="sub">
                    {linkedErrand?.description ||
                      (report.errand
                        ? `${report.errand.serviceType} in ${report.errand.area}`
                        : `Errand ${report.errandId.slice(0, 8).toUpperCase()}`)}
                  </p>
                </div>
                {linkedErrand && <StatusChipEl status={linkedErrand.status} />}
              </div>
              <dl className="detail-contact">
                <div>
                  <dt>Provider</dt>
                  <dd>
                    {linkedErrand
                      ? getProviderName(linkedErrand)
                      : report.provider?.name || 'Provider'}
                  </dd>
                </div>
                <div>
                  <dt>Fee</dt>
                  <dd className="num">
                    {linkedErrand ? fmt.kes(linkedErrand.serviceFee) : '-'}
                  </dd>
                </div>
                <div>
                  <dt>Area</dt>
                  <dd>{linkedErrand?.area || report.errand?.area || 'Nyeri County'}</dd>
                </div>
              </dl>
              <div className="detail-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => navigate(`/admin/errands/${linkedErrand?.id || report.errandId}`)}
                >
                  Open errand detail
                </button>
                {(linkedErrand?.providerId || report.provider?.userId) && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      navigate(
                        `/admin/providers/${linkedErrand?.providerId || report.provider?.userId}`,
                      )
                    }
                  >
                    Open provider
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
      </>
    );
  };

  return (
    <div className="nec-workspace">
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
              href="/admin"
              className="brand"
              aria-label="Nyeri Errands Connect, overview"
              onClick={(ev) => {
                ev.preventDefault();
                closeDrawer();
                navigate('/admin');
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
          <p className="rail-label">Operations</p>
          <div id="side-links">
            {navItems.map((n) => (
              <button
                key={n.id}
                type="button"
                className="nav-btn"
                aria-current={n.id === parentNav ? 'page' : undefined}
                onClick={() => {
                  closeDrawer();
                  navigate(n.path);
                }}
              >
                <Icon name={n.icon} />
                <span>{n.label}</span>
                {Boolean(n.count) && (
                  <span className="nav-count" aria-label={`${n.count} items`}>
                    {n.count}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="rail-spacer" />
          <div className="rail-card">
            <p className="kicker">Policy reminder</p>
            <p>
              Admin approval grants Express access before 5 rated errands. Commission blocks lift automatically upon M-Pesa settlement.
            </p>
            <button
              type="button"
              onClick={() => {
                closeDrawer();
                setConfirmModal({
                  title: 'Operations governance checklist',
                  body: '1. Review provider phone & track record before granting Express access.\n2. Commission cap pauses listings at KES 500.\n3. Uphold reports as Minor (warning), Standard (strike) or Severe (suspend).',
                  infoOnly: true,
                });
              }}
            >
              Read the checklist <Icon name="arrow" />
            </button>
          </div>
          <div className="rail-who">
            <div className="avatar" id="rail-avatar" aria-hidden="true">
              <AvatarContent name={adminUser?.name || 'Admin'} avatarUrl={adminUser?.avatarUrl} />
            </div>
            <div style={{ minWidth: 0 }}>
              <b id="rail-name">{adminUser?.name || 'Operations Admin'}</b>
              <span id="rail-sub">Operations admin · Nyeri desk</span>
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
                  href="/admin"
                  className="mobile-brand"
                  aria-label="Nyeri Errands Connect, overview"
                  onClick={(ev) => {
                    ev.preventDefault();
                    navigate('/admin');
                  }}
                >
                  <span className="brand-mark" aria-hidden="true">
                    <BrandLogo bare className="w-5 h-5" />
                  </span>
                  <b>Nyeri</b>
                </a>
                <div className="crumbs" aria-hidden="true">
                  <span>Operations</span>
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
                  <span className="sample-pill">
                    <i /> Ops workspace
                  </span>
                  <NotificationsDropdown
                    items={noticeItems}
                    serverNotifications={notifications.filter(
                      (n) =>
                        n.kind !== 'verification_requested' &&
                        n.kind !== 'errand_reported' &&
                        n.kind !== 'id_check_submitted',
                    )}
                    onMarkServerRead={(id) => {
                      mockApi.markNotificationRead(id).catch(() => { });
                      setNotifications((prev) =>
                        prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)),
                      );
                    }}
                    onSelectServerNotification={(n) => {
                      if (
                        n.kind === 'support_ticket_created' ||
                        n.kind === 'support_ticket_reply'
                      ) {
                        navigate('/admin/support');
                      } else if (n.errandId) {
                        navigate(`/admin/errands/${n.errandId}`);
                      }
                    }}
                  />
                  <ThemePickerDropdown themeId={themeId} onSelect={setThemeId} />
                  <FontPickerDropdown />
                  <TextSizeDropdown />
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
                    title={adminUser?.name || 'Admin'}
                  >
                    <AvatarContent name={adminUser?.name || 'Admin'} avatarUrl={adminUser?.avatarUrl} />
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
    </div>
  );
};
