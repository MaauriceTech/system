import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BrandLogo } from '../components/common/BrandLogo';
import { mockApi } from '../services/mockApi';
import { realtime } from '../services/realtime';
import { useAppStore } from '../store';
import {
  AppError,
  Area,
  Errand,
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
import {
  areaChartHtml,
  AvatarContent,
  CHAT_MESSAGE_LIMIT,
  ConfirmModalState,
  cropProfilePhotoToDataUrl,
  fmt,
  formatMonthYear,
  getNairobiMondayUtc,
  I,
  Icon,
  maskPhone,
  MS_DAY,
  MS_MIN,
  NotificationsDropdown,
  parseErrandDescription,
  PROFILE_PHOTO_MAX_BYTES,
  PROFILE_PHOTO_TYPES,
  ProfilePhotoEditor,
  StarsView,
  SYSTEM_AREAS,
  SYSTEM_SERVICES,
  ThemePickerDropdown,
  timeAgo,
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

type CustomerRoute =
  | 'overview'
  | 'errands'
  | 'errand'
  | 'new'
  | 'matches'
  | 'chat'
  | 'providers'
  | 'provider'
  | 'support'
  | 'support_thread';

type ErrandFilter = 'active' | 'confirm' | 'done' | 'cancelled' | 'all';
type ProviderCatFilter = 'all' | 'saved' | ServiceType;
type MatchSortMode = 'ranked' | 'fee_asc' | 'completed' | 'new_first';
type MatchFilterMode = 'all' | 'rated' | 'new' | 'express' | 'saved';

const STATUS_MAP: Record<string, [string, keyof typeof I, string]> = {
  pending: ['c-info', 'clock', 'Awaiting provider'],
  accepted: ['c-ok', 'check', 'Accepted'],
  in_progress: ['c-ok', 'arrow', 'Underway'],
  completed: ['c-warn', 'clock', 'Confirm handover'],
  confirmed: ['c-ok', 'check', 'Completed'],
  rejected: ['c-muted', 'x', 'Declined'],
  cancelled: ['c-muted', 'x', 'Cancelled'],
};

const OPEN_STATUSES = ['pending', 'accepted', 'in_progress'];

function isChatOpenStatus(status: string): boolean {
  return ['accepted', 'in_progress', 'completed'].includes(status);
}

function isChatThreadStatus(status: string): boolean {
  return ['accepted', 'in_progress', 'completed', 'confirmed'].includes(status);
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

interface PrefillDraft {
  title?: string;
  desc?: string;
  serviceType?: ServiceType;
  providerId?: string;
  area?: Area;
  budgetKes?: number | null;
  itemsText?: string;
  retryOf?: string | null;
}

export const CustomerWorkspace: React.FC = () => {
  const location = useLocation();
  const params = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const currentSession = useAppStore((s) => s.currentSession);
  const user = currentSession?.user;

  const { themeId, setThemeId } = useWorkspaceTheme();
  useChartTooltip();
  const { toasts, toast } = useWorkspaceToasts();
  const { drawerOpen, closeDrawer, toggleDrawer } = useMobileDrawer(location.pathname);

  const routeInfo = useMemo((): { route: CustomerRoute; key: string; autoRate: boolean } => {
    const p = location.pathname;
    if (p.startsWith('/errands/matches')) {
      return { route: 'matches', key: '', autoRate: false };
    }
    if (p.startsWith('/errands/new')) {
      return { route: 'new', key: '', autoRate: false };
    }
    if (p.endsWith('/rate') && params.id) {
      return { route: 'errand', key: params.id, autoRate: true };
    }
    if (p.startsWith('/errands/') && params.id) {
      return { route: 'errand', key: params.id, autoRate: false };
    }
    if (p === '/errands') {
      return { route: 'errands', key: '', autoRate: false };
    }
    if (p.startsWith('/messages')) {
      const chatId = params.id || searchParams.get('errandId') || '';
      return { route: 'chat', key: chatId, autoRate: false };
    }
    if (p.startsWith('/providers/') && params.id) {
      return { route: 'provider', key: params.id, autoRate: false };
    }
    if (p === '/providers') {
      return { route: 'providers', key: '', autoRate: false };
    }
    if (p.startsWith('/support/') && params.id) {
      return { route: 'support_thread', key: params.id, autoRate: false };
    }
    if (p.startsWith('/support')) {
      return { route: 'support', key: '', autoRate: false };
    }
    return { route: 'overview', key: '', autoRate: false };
  }, [location.pathname, params.id, searchParams]);

  const [errands, setErrands] = useState<Errand[]>([]);
  const [providers, setProviders] = useState<ProviderCardItem[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [myReports, setMyReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<ErrandFilter>('active');
  const [pFilter, setPFilter] = useState<ProviderCatFilter>('all');
  const [prefill, setPrefill] = useState<PrefillDraft | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Saved provider IDs per customer
  const savedStorageKey = `nec_saved_providers:${user?.id || 'guest'}`;
  const [savedIds, setSavedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(savedStorageKey);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(savedStorageKey);
      setSavedIds(raw ? JSON.parse(raw) : []);
    } catch {
      setSavedIds([]);
    }
  }, [savedStorageKey]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [routeInfo.route, routeInfo.key]);

  // Errand detail state
  const [detailData, setDetailData] = useState<{
    errand: Errand;
    customer: User;
    provider: User;
    providerProfile: ProviderProfile;
    rating?: Rating | null;
    report?: Report | null;
    chatOpen?: boolean;
    isUnresponsive?: boolean;
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Provider detail state
  const [providerDetail, setProviderDetail] = useState<{
    profile: ProviderProfile;
    user: User;
    reviews: Array<{ rating: number; comment: string | null; customerName: string; createdAt: string }>;
  } | null>(null);
  const [providerDetailLoading, setProviderDetailLoading] = useState(false);

  // Chat state
  const [messagesByErrand, setMessagesByErrand] = useState<Record<string, Message[]>>({});
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatLogRef = useRef<HTMLDivElement>(null);

  // Rating modal state
  const [ratingTargetId, setRatingTargetId] = useState<string | null>(null);
  const [ratingStars, setRatingStars] = useState<number>(0);
  const [ratingComment, setRatingComment] = useState('');
  const [ratingError, setRatingError] = useState<string | null>(null);
  const [submittingRating, setSubmittingRating] = useState(false);
  const rateDlgRef = useRef<HTMLDialogElement>(null);

  // Report modal state
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportError, setReportError] = useState<string | null>(null);
  const [submittingReport, setSubmittingReport] = useState(false);
  const reportDlgRef = useRef<HTMLDialogElement>(null);

  // Customer profile photo state
  const photoStorageKey = `nyeri-customer-photo:${user?.id || 'default'}`;
  const [customerPhoto, setCustomerPhoto] = useState<string>(() => {
    if (user?.avatarUrl) return user.avatarUrl;
    try {
      const saved = localStorage.getItem(photoStorageKey) || '';
      return /^data:image\/(jpeg|png|webp);base64,|^https?:\/\//i.test(saved) ? saved : '';
    } catch {
      return '';
    }
  });
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoStatus, setPhotoStatus] = useState<{ text: string; err?: boolean }>({ text: '' });
  const photoDlgRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (user?.avatarUrl) {
      setCustomerPhoto(user.avatarUrl);
      return;
    }
    if (user?.avatarUrl === null) {
      setCustomerPhoto('');
      return;
    }
    try {
      const saved = localStorage.getItem(photoStorageKey) || '';
      setCustomerPhoto(
        /^data:image\/(jpeg|png|webp);base64,|^https?:\/\//i.test(saved) ? saved : '',
      );
    } catch {
      setCustomerPhoto('');
    }
  }, [photoStorageKey, user?.avatarUrl]);

  // New errand form state
  const [neService, setNeService] = useState<ServiceType>('Shopping');
  const [neArea, setNeArea] = useState<Area>('Nyeri CBD');
  const [neProvider, setNeProvider] = useState<string>('');
  const [neTitle, setNeTitle] = useState('');
  const [neDesc, setNeDesc] = useState('');
  const [neItems, setNeItems] = useState('');
  const [neBudget, setNeBudget] = useState('');
  const [neScheduled, setNeScheduled] = useState('');
  const [neExpress, setNeExpress] = useState(false);
  const [neSubmitting, setNeSubmitting] = useState(false);

  // Ranked matches page (/errands/matches) state
  const [rawMatches, setRawMatches] = useState<ProviderCardItem[]>([]);
  const [matchesLoading, setMatchesLoading] = useState(false);
  const [matchesError, setMatchesError] = useState<string | null>(null);
  const [matchNotice, setMatchNotice] = useState<string | null>(null);
  const [selectingProviderId, setSelectingProviderId] = useState<string | null>(null);
  const [matchFilter, setMatchFilter] = useState<MatchFilterMode>('all');
  const [matchSort, setMatchSort] = useState<MatchSortMode>('ranked');
  const [matchMaxFee, setMatchMaxFee] = useState('');

  const loadWorkspace = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [errandList, providerList, notifList, remoteSavedIds, ticketList, reportList] =
        await Promise.all([
          mockApi.listMyErrands(),
          mockApi.listProviders().catch(() => [] as ProviderCardItem[]),
          mockApi.listNotifications().catch(() => [] as Notification[]),
          mockApi.listSavedProviders().catch(() => null),
          mockApi.listSupportTickets().catch(() => [] as SupportTicket[]),
          mockApi.listMyReports().catch(() => [] as Report[]),
        ]);
      setErrands(errandList);
      setProviders(providerList);
      setNotifications(notifList);
      setSupportTickets(ticketList);
      setMyReports(reportList);
      if (remoteSavedIds) {
        setSavedIds(remoteSavedIds);
        try {
          localStorage.setItem(savedStorageKey, JSON.stringify(remoteSavedIds));
        } catch {
          // ignore
        }
      }
      setError(null);
    } catch (err) {
      const appErr = err as AppError;
      if (!silent) {
        setError(appErr?.message || 'Could not load your customer workspace.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [savedStorageKey]);

  useEffect(() => {
    loadWorkspace();
    const u1 = realtime.subscribe('errand:updated', () => loadWorkspace(true));
    const u2 = realtime.subscribe('message:created', () => loadWorkspace(true));
    const u3 = realtime.subscribe('notification:created', () => loadWorkspace(true));
    return () => {
      u1();
      u2();
      u3();
    };
  }, [loadWorkspace]);

  // Apply prefill or query params when opening /errands/new
  useEffect(() => {
    if (routeInfo.route !== 'new') return;
    const qProvider = searchParams.get('providerId');
    const qService = (searchParams.get('serviceType') || searchParams.get('service')) as ServiceType | null;
    const qArea = searchParams.get('area') as Area | null;
    const qUrgency = searchParams.get('urgency') as Urgency | null;
    const qScheduled = searchParams.get('scheduledFor');
    const qDesc = searchParams.get('description');
    const qRetry = searchParams.get('retryOf');

    if (prefill) {
      if (prefill.serviceType) setNeService(prefill.serviceType);
      if (prefill.area) setNeArea(prefill.area);
      setNeProvider(prefill.providerId || '');
      setNeTitle(prefill.title || '');
      setNeDesc(prefill.desc || '');
      setNeItems(prefill.itemsText || '');
      setNeBudget(prefill.budgetKes ? String(prefill.budgetKes) : '');
    } else if (qService || qArea || qProvider || qDesc || qRetry) {
      if (qService && SYSTEM_SERVICES.includes(qService)) setNeService(qService);
      if (qArea && SYSTEM_AREAS.includes(qArea)) setNeArea(qArea);
      if (qProvider) setNeProvider(qProvider);
      if (qUrgency === 'express') {
        setNeExpress(true);
        setNeScheduled('');
      } else if (qUrgency === 'scheduled' && qScheduled) {
        setNeExpress(false);
        setNeScheduled(qScheduled.slice(0, 16));
      } else if (qUrgency === 'standard') {
        setNeExpress(false);
        setNeScheduled('');
      }
      if (qDesc) {
        const parsed = parseErrandDescription({
          description: qDesc,
          serviceType: qService && SYSTEM_SERVICES.includes(qService) ? qService : 'Shopping',
          area: qArea && SYSTEM_AREAS.includes(qArea) ? qArea : 'Nyeri CBD',
        });
        setNeTitle(parsed.title || '');
        setNeDesc(parsed.summary || '');
        setNeItems(
          parsed.hasStructuredItems
            ? parsed.items.map(([n, q]) => `${n} · ${q}`).join('\n')
            : '',
        );
        setNeBudget(parsed.budgetKes ? String(parsed.budgetKes) : '');
      }
    }
  }, [routeInfo.route, prefill, searchParams]);

  const matchCriteria = useMemo(() => {
    const rawSvc = searchParams.get('service') as ServiceType | null;
    const rawArea = searchParams.get('area') as Area | null;
    const rawUrgency = searchParams.get('urgency') as Urgency | null;
    const serviceType: ServiceType =
      rawSvc && SYSTEM_SERVICES.includes(rawSvc) ? rawSvc : 'Shopping';
    const area: Area = rawArea && SYSTEM_AREAS.includes(rawArea) ? rawArea : 'Nyeri CBD';
    const urgency: Urgency =
      rawUrgency === 'express' || rawUrgency === 'scheduled' || rawUrgency === 'standard'
        ? rawUrgency
        : 'standard';
    return {
      serviceType,
      area,
      urgency,
      scheduledFor: searchParams.get('scheduledFor') || null,
      description: searchParams.get('description') || '',
      retryOf: searchParams.get('retryOf') || null,
    };
  }, [searchParams]);

  const runMatchLookup = useCallback(
    async (excludeId?: string) => {
      try {
        setMatchesLoading(true);
        setMatchesError(null);
        const list = await mockApi.matchProviders(
          {
            serviceType: matchCriteria.serviceType,
            area: matchCriteria.area,
            urgency: matchCriteria.urgency,
            scheduledFor: matchCriteria.scheduledFor,
          },
          matchCriteria.retryOf || undefined,
        );
        setRawMatches(excludeId ? list.filter((p) => p.userId !== excludeId) : list);
      } catch (err) {
        setMatchesError((err as AppError)?.message || 'Could not load matching providers.');
      } finally {
        setMatchesLoading(false);
      }
    },
    [matchCriteria],
  );

  useEffect(() => {
    if (routeInfo.route !== 'matches') return;
    setMatchFilter('all');
    setMatchSort('ranked');
    setMatchMaxFee('');
    setMatchNotice(null);
    void runMatchLookup();
  }, [routeInfo.route, runMatchLookup]);

  // Load single errand detail when route === 'errand'
  useEffect(() => {
    if (routeInfo.route !== 'errand' || !routeInfo.key) {
      setDetailData(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    mockApi
      .getErrand(routeInfo.key)
      .then((res) => {
        if (!cancelled) {
          setDetailData(res);
          if (routeInfo.autoRate && res.errand.status === 'confirmed' && !res.rating) {
            setRatingTargetId(res.errand.id);
            setRatingStars(0);
            setRatingComment('');
          }
        }
      })
      .catch(() => {
        if (!cancelled) setDetailData(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [routeInfo.route, routeInfo.key, routeInfo.autoRate]);

  // Load provider profile when route === 'provider'
  useEffect(() => {
    if (routeInfo.route !== 'provider' || !routeInfo.key) {
      setProviderDetail(null);
      return;
    }
    let cancelled = false;
    setProviderDetailLoading(true);
    mockApi
      .getProvider(routeInfo.key)
      .then((res) => {
        if (!cancelled) setProviderDetail(res);
      })
      .catch(() => {
        if (!cancelled) setProviderDetail(null);
      })
      .finally(() => {
        if (!cancelled) setProviderDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [routeInfo.route, routeInfo.key]);

  // Chat threads & message loading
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

  // Sync dialogs open/close
  useEffect(() => {
    const dlg = rateDlgRef.current;
    if (!dlg) return;
    if (ratingTargetId) {
      if (typeof dlg.showModal === 'function' && !dlg.open) dlg.showModal();
      else dlg.setAttribute('open', '');
    } else if (dlg.open) {
      dlg.close?.();
    }
  }, [ratingTargetId]);

  useEffect(() => {
    const dlg = reportDlgRef.current;
    if (!dlg) return;
    if (reportTargetId) {
      if (typeof dlg.showModal === 'function' && !dlg.open) dlg.showModal();
      else dlg.setAttribute('open', '');
    } else if (dlg.open) {
      dlg.close?.();
    }
  }, [reportTargetId]);

  useEffect(() => {
    const dlg = photoDlgRef.current;
    if (!dlg) return;
    if (photoModalOpen) {
      if (typeof dlg.showModal === 'function' && !dlg.open) dlg.showModal();
      else dlg.setAttribute('open', '');
    } else if (dlg.open) {
      dlg.close?.();
    }
  }, [photoModalOpen]);

  const handleChooseCustomerPhoto = async (file: File) => {
    if (!PROFILE_PHOTO_TYPES.includes(file.type) || file.size > PROFILE_PHOTO_MAX_BYTES) {
      setPhotoStatus({ text: 'Choose a JPG, PNG, or WebP image up to 5 MB.', err: true });
      return;
    }
    setPhotoBusy(true);
    setPhotoStatus({ text: 'Uploading photo…' });
    try {
      const dataUrl = await cropProfilePhotoToDataUrl(file);
      const updatedUser = await mockApi.uploadUserAvatar(dataUrl);
      const finalUrl = updatedUser.avatarUrl || dataUrl;
      setCustomerPhoto(finalUrl);
      try {
        localStorage.setItem(photoStorageKey, finalUrl);
      } catch {
        // ignore storage quota
      }
      setPhotoStatus({ text: 'Profile photo saved.' });
      toast('Profile photo updated.');
    } catch (err) {
      setPhotoStatus({
        text: (err as AppError)?.message || 'Could not upload that image. Try another photo.',
        err: true,
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemoveCustomerPhoto = async () => {
    setPhotoBusy(true);
    try {
      await mockApi.deleteUserAvatar();
      setCustomerPhoto('');
      try {
        localStorage.removeItem(photoStorageKey);
      } catch {
        // ignore
      }
      setPhotoStatus({ text: 'Photo removed. Showing initials.' });
      toast('Profile photo removed.');
    } catch (err) {
      setPhotoStatus({
        text: (err as AppError)?.message || 'Could not remove photo.',
        err: true,
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  const getProviderName = useCallback(
    (e: Errand): string => {
      if (e.provider?.name) return e.provider.name;
      const p = providers.find((x) => x.userId === e.providerId);
      return p?.name || 'Assigned Runner';
    },
    [providers],
  );

  const getProviderAvatar = useCallback(
    (e: Errand): string | null =>
      e.providerProfile?.avatarUrl ||
      e.provider?.avatarUrl ||
      providers.find((x) => x.userId === e.providerId)?.avatarUrl ||
      null,
    [providers],
  );

  const hasRated = useCallback((e: Errand): number => {
    if (e.rating?.score) return e.rating.score;
    const storeRating = useAppStore.getState().ratings.find((r) => r.errandId === e.id);
    return storeRating?.score || 0;
  }, []);

  const replyLeftMs = (e: Errand): number =>
    Date.parse(e.createdAt) + (e.urgency === 'express' ? 30 : 720) * MS_MIN - Date.now();

  const statusNote = (e: Errand): string => {
    const pName = getProviderName(e);
    if (e.status === 'pending') {
      const left = replyLeftMs(e);
      return left > 0 ? `${fmt.dur(left)} left for ${pName} to reply` : 'Reply window closed · re-match ready';
    }
    if (e.status === 'accepted') {
      return e.scheduledFor ? `Scheduled ${fmt.when(e.scheduledFor)}` : `${pName} is preparing`;
    }
    if (e.status === 'in_progress') return `Underway · ${e.area}`;
    if (e.status === 'completed') {
      return `Handover sent ${timeAgo(e.completedAt || e.createdAt)} · confirm to finish`;
    }
    if (e.status === 'confirmed') {
      const r = hasRated(e);
      return `Completed ${timeAgo(e.completedAt || e.createdAt)}${r ? ` · rated ${r}★` : ''}`;
    }
    if (e.status === 'cancelled' || e.status === 'rejected') {
      return `${e.status === 'rejected' ? 'Declined' : 'Cancelled'} ${timeAgo(e.createdAt)}`;
    }
    return '';
  };

  // Actions
  const handleConfirmHandover = (e: Errand) => {
    const pName = getProviderName(e);
    setConfirmModal({
      title: 'Confirm this handover?',
      body: `Confirming completes this errand (${fmt.kes(e.serviceFee)} direct fee). You can rate ${pName} right afterwards.`,
      okLabel: 'Confirm handover',
      danger: false,
      onConfirm: async () => {
        try {
          setBusyId(e.id);
          await mockApi.updateErrandStatus(e.id, 'confirm');
          toast('Handover confirmed. You can rate your provider now.');
          await loadWorkspace(true);
          if (routeInfo.route === 'errand' && routeInfo.key === e.id) {
            const refreshed = await mockApi.getErrand(e.id);
            setDetailData(refreshed);
          }
        } catch (err) {
          toast((err as AppError)?.message || 'Could not confirm handover.', true);
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleCancelErrand = (e: Errand) => {
    const pName = getProviderName(e);
    setConfirmModal({
      title: 'Cancel this request?',
      body: `${pName} will be notified that the errand is no longer needed.`,
      okLabel: 'Cancel request',
      danger: true,
      onConfirm: async () => {
        try {
          setBusyId(e.id);
          await mockApi.cancelErrand(e.id);
          toast('Request cancelled.');
          await loadWorkspace(true);
          if (routeInfo.route === 'errand' && routeInfo.key === e.id) {
            const refreshed = await mockApi.getErrand(e.id);
            setDetailData(refreshed);
          }
        } catch (err) {
          toast((err as AppError)?.message || 'Could not cancel request.', true);
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleOpenRating = (e: Errand) => {
    setRatingTargetId(e.id);
    setRatingStars(0);
    setRatingComment('');
    setRatingError(null);
  };

  const handleSubmitRating = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!ratingTargetId || !ratingStars) return;
    setRatingError(null);
    const targetErrand = errands.find((x) => x.id === ratingTargetId) || detailData?.errand;
    try {
      setSubmittingRating(true);
      await mockApi.submitRating(
        ratingTargetId,
        ratingStars,
        ratingComment.trim() || undefined,
      );
      const pName = targetErrand ? getProviderName(targetErrand) : 'Provider';
      setRatingTargetId(null);
      toast(`Thank you. ${pName} received ${ratingStars} star${ratingStars === 1 ? '' : 's'}.`);
      await loadWorkspace(true);
      if (routeInfo.route === 'errand' && routeInfo.key) {
        const refreshed = await mockApi.getErrand(routeInfo.key);
        setDetailData(refreshed);
      }
    } catch (err) {
      const msg = (err as AppError)?.message || 'Could not submit rating.';
      setRatingError(msg);
      toast(msg, true);
    } finally {
      setSubmittingRating(false);
    }
  };

  const handleSubmitReport = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setReportError(null);
    if (!reportTargetId || reportReason.trim().length < 10) {
      setReportError('Please describe the issue in at least 10 characters.');
      return;
    }
    try {
      setSubmittingReport(true);
      await mockApi.reportErrand(reportTargetId, reportReason.trim());
      setReportTargetId(null);
      setReportReason('');
      setReportError(null);
      toast('Report submitted to Nyeri operations for review.');
      await loadWorkspace(true);
      if (routeInfo.route === 'errand' && routeInfo.key) {
        const refreshed = await mockApi.getErrand(routeInfo.key);
        setDetailData(refreshed);
      }
    } catch (err) {
      const msg = (err as AppError)?.message || 'Could not submit report.';
      setReportError(msg);
      toast(msg, true);
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleRebook = (e: Errand, asRetry = false) => {
    const parsed = parseErrandDescription(e);
    setPrefill({
      title: parsed.title,
      desc: parsed.summary,
      serviceType: e.serviceType,
      area: e.area,
      providerId: asRetry ? '' : e.providerId,
      budgetKes: parsed.budgetKes,
      itemsText: parsed.hasStructuredItems
        ? parsed.items.map(([n, q]) => `${n} · ${q}`).join('\n')
        : '',
      retryOf: asRetry ? e.id : null,
    });
    navigate('/errands/new');
  };

  const handleRequestProvider = (p: ProviderCardItem) => {
    setPrefill({
      serviceType: p.serviceType,
      area: p.area,
      providerId: p.userId,
    });
    navigate('/errands/new');
  };

  const handleToggleSaveProvider = async (providerId: string, name: string) => {
    const exists = savedIds.includes(providerId);
    const optimistic = exists
      ? savedIds.filter((id) => id !== providerId)
      : [providerId, ...savedIds];
    setSavedIds(optimistic);
    try {
      localStorage.setItem(savedStorageKey, JSON.stringify(optimistic));
    } catch {
      // ignore storage errors
    }
    try {
      const synced = exists
        ? await mockApi.unsaveProvider(providerId)
        : await mockApi.saveProvider(providerId);
      setSavedIds(synced);
      try {
        localStorage.setItem(savedStorageKey, JSON.stringify(synced));
      } catch {
        // ignore
      }
      toast(exists ? `${name} removed from saved providers.` : `${name} saved.`);
    } catch (err) {
      setSavedIds(savedIds);
      toast((err as AppError)?.message || 'Could not update saved providers.', true);
    }
  };

  const handleLogout = () => {
    setConfirmModal({
      title: 'Sign out of Nyeri Errands?',
      body: `You can sign back in as ${user?.name || 'customer'} at any time.`,
      okLabel: 'Sign out',
      cancelLabel: 'Stay signed in',
      danger: true,
      onConfirm: async () => {
        await mockApi.logout();
        navigate('/');
      },
    });
  };

  // Matching candidates for the currently selected New Errand options
  const matchingProvidersForForm = useMemo(
    () =>
      providers.filter(
        (p) =>
          p.serviceType === neService &&
          p.area === neArea &&
          p.isAvailable &&
          (!neExpress || (p.expressEligible && p.acceptsExpress)),
      ),
    [providers, neService, neArea, neExpress],
  );

  useEffect(() => {
    if (
      neProvider &&
      providers.length > 0 &&
      !matchingProvidersForForm.some((p) => p.userId === neProvider)
    ) {
      setNeProvider('');
    }
  }, [neProvider, providers.length, matchingProvidersForForm]);

  const formFeeSummary = useMemo(() => {
    const feeOf = (p: ProviderCardItem) => (neExpress ? (p.expressFee ?? p.price) : p.price);
    if (neProvider) {
      const chosen = providers.find((p) => p.userId === neProvider);
      const val = chosen ? feeOf(chosen) : neExpress ? 450 : 300;
      return {
        primary: fmt.kes(val),
        note: neExpress ? 'Direct Express 30-min rate' : 'Direct fixed rate · KES 0 platform fee',
      };
    }
    if (!matchingProvidersForForm.length) {
      return {
        primary: 'Varies by runner',
        note: 'Compare available runners or adjust area/timing on the next step',
      };
    }
    const fees = matchingProvidersForForm.map(feeOf);
    const minFee = Math.min(...fees);
    const maxFee = Math.max(...fees);
    return {
      primary: minFee === maxFee ? fmt.kes(minFee) : `${fmt.kes(minFee)} – ${fmt.kes(maxFee)}`,
      note: 'Compare runner ratings and exact fees on the next step',
    };
  }, [neProvider, providers, matchingProvidersForForm, neExpress]);

  const clearNewErrandDraft = () => {
    setPrefill(null);
    setNeTitle('');
    setNeDesc('');
    setNeItems('');
    setNeBudget('');
    setNeScheduled('');
    setNeExpress(false);
    setNeProvider('');
  };

  const handleCreateErrand = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const title = neTitle.trim();
    const desc = neDesc.trim();
    if (!title || !desc) {
      toast('Add a short title and describe what should be done.', true);
      return;
    }

    const urgency: Urgency = neExpress
      ? 'express'
      : neScheduled
        ? 'scheduled'
        : 'standard';

    let scheduledIso: string | null = null;
    if (neScheduled) {
      const parsedDate = new Date(neScheduled);
      if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() < Date.now() + 55 * MS_MIN) {
        toast('Scheduled errands must be at least 1 hour in the future.', true);
        return;
      }
      scheduledIso = parsedDate.toISOString();
    }

    const itemLines = neItems
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => `- ${s}`);
    const budgetPart = neBudget && Number(neBudget) > 0 ? `Budget: KES ${Number(neBudget)}` : '';
    const fullDescription = [
      `${title} - ${desc}`,
      ...itemLines,
      budgetPart,
    ]
      .filter(Boolean)
      .join('\n');

    if (fullDescription.length > 500) {
      toast('Keep your combined title, description, items, and budget within 500 characters.', true);
      return;
    }

    if (fullDescription.length < 10) {
      toast('Please provide at least 10 characters describing the errand.', true);
      return;
    }

    const retryOfChainId =
      prefill?.retryOf || (routeInfo.route === 'new' ? searchParams.get('retryOf') : null) || null;

    // Two-step customer choice flow when no specific provider is pre-selected
    if (!neProvider) {
      const nextParams = new URLSearchParams();
      nextParams.set('service', neService);
      nextParams.set('area', neArea);
      nextParams.set('urgency', urgency);
      if (scheduledIso) nextParams.set('scheduledFor', scheduledIso);
      nextParams.set('description', fullDescription);
      if (retryOfChainId) nextParams.set('retryOf', retryOfChainId);
      navigate(`/errands/matches?${nextParams.toString()}`);
      return;
    }

    // Direct Request when a specific provider was explicitly picked
    try {
      setNeSubmitting(true);
      const created = await mockApi.createErrand({
        providerId: neProvider,
        serviceType: neService,
        area: neArea,
        urgency,
        scheduledFor: scheduledIso,
        description: fullDescription,
        retryOf: retryOfChainId,
      });

      const chosenName =
        providers.find((p) => p.userId === neProvider)?.name || 'your selected provider';
      clearNewErrandDraft();
      toast(
        `Request sent to ${chosenName}. They have ${urgency === 'express' ? '30 minutes' : '12 hours'} to reply.`,
      );
      await loadWorkspace(true);
      navigate(`/errands/${created.id}`);
    } catch (err) {
      const appErr = err as AppError;
      if (appErr?.code === 'PROVIDER_NO_LONGER_AVAILABLE') {
        toast('That provider just became unavailable. Pick another from matching providers.', true);
        const nextParams = new URLSearchParams();
        nextParams.set('service', neService);
        nextParams.set('area', neArea);
        nextParams.set('urgency', urgency);
        if (scheduledIso) nextParams.set('scheduledFor', scheduledIso);
        nextParams.set('description', fullDescription);
        if (retryOfChainId) nextParams.set('retryOf', retryOfChainId);
        navigate(`/errands/matches?${nextParams.toString()}`);
        return;
      }
      toast(appErr?.message || 'Could not create errand.', true);
    } finally {
      setNeSubmitting(false);
    }
  };

  const handleSelectMatchProvider = async (chosen: ProviderCardItem) => {
    const cleanDesc = matchCriteria.description.trim();
    if (cleanDesc.length < 10) {
      toast('Please review your errand brief first.', true);
      navigate('/errands/new');
      return;
    }
    try {
      setSelectingProviderId(chosen.userId);
      setMatchNotice(null);
      const created = await mockApi.createErrand({
        providerId: chosen.userId,
        serviceType: matchCriteria.serviceType,
        area: matchCriteria.area,
        urgency: matchCriteria.urgency,
        scheduledFor: matchCriteria.scheduledFor,
        description: cleanDesc,
        retryOf: matchCriteria.retryOf || null,
      });
      clearNewErrandDraft();
      toast(
        `Request sent to ${chosen.name}. They have ${matchCriteria.urgency === 'express' ? '30 minutes' : '12 hours'} to reply.`,
      );
      await loadWorkspace(true);
      navigate(`/errands/${created.id}`);
    } catch (err) {
      const appErr = err as AppError;
      if (appErr?.code === 'PROVIDER_NO_LONGER_AVAILABLE') {
        setMatchNotice(`${chosen.name} is no longer available. Choose another provider below.`);
        setRawMatches((prev) => prev.filter((p) => p.userId !== chosen.userId));
        void runMatchLookup(chosen.userId);
      } else if (appErr?.code === 'DUPLICATE_REQUEST') {
        setMatchNotice(
          `You already have an identical pending request with ${chosen.name}. Choose another runner or check your errands.`,
        );
      } else {
        setMatchNotice(appErr?.message || 'Could not send request to this provider.');
      }
    } finally {
      setSelectingProviderId(null);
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

  // Derived metrics & slices
  const activeErrands = useMemo(
    () => errands.filter((e) => OPEN_STATUSES.includes(e.status)),
    [errands],
  );
  const pendingErrands = useMemo(
    () => errands.filter((e) => e.status === 'pending'),
    [errands],
  );
  const confirmErrands = useMemo(
    () => errands.filter((e) => e.status === 'completed'),
    [errands],
  );
  const monthCommitted = useMemo(() => {
    const now = new Date();
    return errands
      .filter((e) => {
        if (e.status === 'cancelled' || e.status === 'rejected') return false;
        const d = new Date(e.createdAt);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      })
      .reduce((sum, e) => sum + e.serviceFee, 0);
  }, [errands]);

  const weeklySpendSeries = useMemo(() => {
    const monday = getNairobiMondayUtc();
    return Array.from({ length: 8 }, (_, idx) => {
      const start = monday.getTime() - (7 - idx) * 7 * MS_DAY;
      const end = start + 7 * MS_DAY;
      const value = errands
        .filter((e) => {
          if (e.status === 'cancelled' || e.status === 'rejected') return false;
          const t = Date.parse(e.createdAt);
          return t >= start && t < end;
        })
        .reduce((s, e) => s + e.serviceFee, 0);
      return { label: fmt.dm.format(new Date(start)), value };
    });
  }, [errands]);

  const noticeItems = useMemo((): WorkspaceNoticeItem[] => {
    const list: WorkspaceNoticeItem[] = [];
    confirmErrands.forEach((e) => {
      list.push({
        id: `conf-${e.id}`,
        icon: 'clock',
        title: `Confirm handover · ${parseErrandDescription(e).title}`,
        detail: `${getProviderName(e)} marked this errand complete.`,
        onSelect: () => navigate(`/errands/${e.id}`),
      });
    });
    errands
      .filter((e) => e.status === 'confirmed' && !hasRated(e) && e.canRate !== false)
      .slice(0, 3)
      .forEach((e) => {
        list.push({
          id: `rate-${e.id}`,
          icon: 'star',
          title: `Rate ${getProviderName(e)}`,
          detail: `${parseErrandDescription(e).title} is confirmed.`,
          onSelect: () => handleOpenRating(e),
        });
      });
    errands
      .filter((e) => e.scheduledFor && e.status === 'accepted')
      .forEach((e) => {
        list.push({
          id: `sched-${e.id}`,
          icon: 'cal',
          title: `Appointment · ${parseErrandDescription(e).title}`,
          detail: `${fmt.when(e.scheduledFor)} · ${getProviderName(e)}`,
          onSelect: () => navigate(`/errands/${e.id}`),
        });
      });
    return list.slice(0, 6);
  }, [confirmErrands, errands, getProviderName, hasRated, navigate]);

  const openSupportCount = useMemo(
    () =>
      supportTickets.filter((t) => t.status !== 'resolved').length +
      myReports.filter((r) => r.status === 'open').length,
    [supportTickets, myReports],
  );

  const parentNav =
    routeInfo.route === 'errand' || routeInfo.route === 'new' || routeInfo.route === 'matches'
      ? 'errands'
      : routeInfo.route === 'provider'
        ? 'providers'
        : routeInfo.route === 'support_thread'
          ? 'support'
          : routeInfo.route;

  const navItems: Array<{
    id: CustomerRoute;
    path: string;
    label: string;
    short: string;
    icon: keyof typeof I;
    count?: number;
  }> = [
      { id: 'overview', path: '/home', label: 'Overview', short: 'Home', icon: 'home' },
      {
        id: 'errands',
        path: '/errands',
        label: 'My errands',
        short: 'Errands',
        icon: 'jobs',
        count: activeErrands.length,
      },
      { id: 'chat', path: '/messages', label: 'Chat', short: 'Chat', icon: 'chat' },
      { id: 'providers', path: '/providers', label: 'Providers', short: 'Providers', icon: 'shield' },
      {
        id: 'support',
        path: '/support',
        label: 'Support',
        short: 'Support',
        icon: 'support',
        count: openSupportCount || undefined,
      },
    ];

  const crumbLabels: Record<CustomerRoute, string> = {
    overview: 'Overview',
    errands: 'My errands',
    errand: 'Errand details',
    new: 'New errand',
    matches: 'Choose provider',
    chat: 'Chat',
    providers: 'Providers',
    provider: 'Provider profile',
    support: 'Support',
    support_thread: 'Support ticket',
  };

  const renderErrandRow = (e: Errand) => {
    const parsed = parseErrandDescription(e);
    const pName = getProviderName(e);
    const rated = hasRated(e);
    const unresponsive = e.status === 'pending' && replyLeftMs(e) <= 0;

    return (
      <li key={e.id} className="desk-row">
        <div className="desk-person">
          <span className="request-avatar" aria-hidden="true">
            <AvatarContent name={pName} avatarUrl={getProviderAvatar(e)} />
          </span>
          <div>
            <strong>{parsed.title}</strong>
            <p>
              {pName} · {parsed.summary}
            </p>
          </div>
        </div>
        <div className="desk-state">
          <StatusChipEl status={e.status} />
          <small>{statusNote(e)}</small>
        </div>
        <span className="desk-fee num">{fmt.kes(e.serviceFee)}</span>
        <div className="desk-actions">
          <button
            type="button"
            className="btn"
            onClick={() => navigate(`/errands/${e.id}`)}
          >
            <Icon name="eye" />
            Details
          </button>
          {isChatThreadStatus(e.status) && (
            <button
              type="button"
              className="btn"
              onClick={() => navigate(`/messages/${e.id}`)}
            >
              <Icon name="chat" />
              Chat
            </button>
          )}
          {e.status === 'completed' && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busyId === e.id}
              onClick={() => handleConfirmHandover(e)}
            >
              Confirm handover
            </button>
          )}
          {e.status === 'confirmed' && !rated && e.canRate !== false && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleOpenRating(e)}
            >
              Rate provider
            </button>
          )}
          {unresponsive && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleRebook(e, true)}
            >
              Re-match
            </button>
          )}
          {((e.status === 'confirmed' && Boolean(rated)) ||
            e.status === 'cancelled' ||
            e.status === 'rejected') && (
              <button
                type="button"
                className="btn"
                onClick={() => handleRebook(e, false)}
              >
                Book again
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
              <p className="masthead-sub">Loading your workspace…</p>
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

    if (error && routeInfo.route !== 'new') {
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
          role="customer"
          tickets={supportTickets}
          reports={myReports}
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
      const savedOnlineCount = savedIds
        .map((id) => providers.find((p) => p.userId === id))
        .filter((p) => p?.isAvailable).length;

      const attention: Array<{
        key: string;
        tone: string;
        icon: keyof typeof I;
        title: string;
        body: string;
        label: string;
        onClick: () => void;
      }> = [];

      // 1. Handover confirmation - errand is stalled, provider is waiting
      confirmErrands.forEach((e) => {
        attention.push({
          key: `att-conf-${e.id}`,
          tone: 'warn',
          icon: 'clock',
          title: `Confirm the handover for ${parseErrandDescription(e).title}`,
          body: `${getProviderName(e)} marked it complete ${timeAgo(e.completedAt || e.createdAt)}. Confirming finishes the errand and releases the settlement.`,
          label: 'Review handover',
          onClick: () => navigate(`/errands/${e.id}`),
        });
      });

      // 2. Upcoming scheduled errand within 24 hours - customer needs to be ready
      const todayYmd = fmt.ymd.format(new Date());
      errands
        .filter((e) => {
          if (!e.scheduledFor || e.status !== 'accepted') return false;
          const msUntil = Date.parse(e.scheduledFor) - Date.now();
          return msUntil > 0 && msUntil <= MS_DAY;
        })
        .sort((a, b) => Date.parse(a.scheduledFor!) - Date.parse(b.scheduledFor!))
        .forEach((e) => {
          const isToday = fmt.ymd.format(new Date(e.scheduledFor!)) === todayYmd;
          attention.push({
            key: `att-sched-${e.id}`,
            tone: 'warn',
            icon: 'cal',
            title: `${parseErrandDescription(e).title} is scheduled for ${isToday ? 'today' : 'tomorrow'}`,
            body: `${getProviderName(e)} arrives ${fmt.when(e.scheduledFor)}. Make sure you are available or cancel in time.`,
            label: 'View errand',
            onClick: () => navigate(`/errands/${e.id}`),
          });
        });

      // 3. No provider found yet - pending errand with reply window still open
      pendingErrands
        .filter((e) => replyLeftMs(e) > 0)
        .forEach((e) => {
          attention.push({
            key: `att-pend-${e.id}`,
            tone: '',
            icon: 'clock',
            title: `Looking for a provider for ${parseErrandDescription(e).title}`,
            body: `${getProviderName(e) !== 'Unknown' ? getProviderName(e) : 'A provider'} has ${fmt.dur(replyLeftMs(e))} to accept. You can re-match if no one responds in time.`,
            label: 'View errand',
            onClick: () => navigate(`/errands/${e.id}`),
          });
        });

      const scheduledRows = errands
        .filter((e) => e.scheduledFor && e.status === 'accepted')
        .sort((a, b) => Date.parse(a.scheduledFor!) - Date.parse(b.scheduledFor!));

      const recentFinished = errands
        .filter((e) => ['completed', 'confirmed', 'cancelled', 'rejected'].includes(e.status))
        .sort(
          (a, b) =>
            Date.parse(b.completedAt || b.createdAt) - Date.parse(a.completedAt || a.createdAt),
        )
        .slice(0, 5);

      const eightWeekTotal = weeklySpendSeries.reduce((s, r) => s + r.value, 0);
      const nonCancelledCount = errands.filter(
        (e) => e.status !== 'cancelled' && e.status !== 'rejected',
      ).length;

      return (
        <div className="cust-desk">
          <header className="desk-header">
            <div>
              <div className="desk-context">Nyeri County · Customer · Overview</div>
              <h1 tabIndex={-1} id="page-h">
                Karibu tena, {(user?.name || 'Customer').split(' ')[0]}
              </h1>
              <p className="desk-sub">Here is where your errands stand today.</p>
            </div>
            <div className="desk-header-actions">
              <span className="desk-date">{fmt.long.format(new Date())}</span>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setPhotoStatus({ text: '' });
                  setPhotoModalOpen(true);
                }}
              >
                {customerPhoto ? 'Profile photo' : 'Add photo'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate('/errands/new')}
              >
                New errand <Icon name="arrow" />
              </button>
            </div>
          </header>

          <div className="kpi-strip" role="group" aria-label="Key figures">
            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Active errands</span>
                  <span className="kpi-icon">
                    <Icon name="jobs" />
                  </span>
                </div>
                <div className="kpi-value">{activeErrands.length}</div>
                <div className="kpi-foot">
                  <div className="kpi-foot-left">
                    <span className="kpi-note">{pendingErrands.length} awaiting a provider</span>
                  </div>
                </div>
              </section>
            </div>

            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Confirm handover</span>
                  <span className="kpi-icon">
                    <Icon name="clock" />
                  </span>
                </div>
                <div className="kpi-value">{confirmErrands.length}</div>
                <div className="kpi-foot">
                  <div className="kpi-foot-left">
                    <span className="kpi-note">
                      {confirmErrands.length ? 'Finish to release the fee' : 'Nothing waiting'}
                    </span>
                  </div>
                </div>
              </section>
            </div>

            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Committed this month</span>
                  <span className="kpi-icon">
                    <Icon name="money" />
                  </span>
                </div>
                <div className="kpi-value">
                  <span className="cur">KES</span>
                  {fmt.n.format(monthCommitted)}
                </div>
                <div className="kpi-foot">
                  <div className="kpi-foot-left">
                    <span className="kpi-note">{nonCancelledCount} errands</span>
                  </div>
                </div>
              </section>
            </div>

            <div data-w="">
              <section className="card kpi-card">
                <div className="kpi-head">
                  <span className="kpi-label">Saved providers</span>
                  <span className="kpi-icon">
                    <Icon name="shield" />
                  </span>
                </div>
                <div className="kpi-value">{savedIds.length}</div>
                <div className="kpi-foot">
                  <div className="kpi-foot-left">
                    <span className="kpi-note">
                      {savedIds.length ? `${savedOnlineCount} online now` : `${providers.length} available nearby`}
                    </span>
                  </div>
                </div>
              </section>
            </div>
          </div>

          <div className="one-col">
            <section className="card" aria-labelledby="h-attn">
              <div className="card-head">
                <div>
                  <h2 id="h-attn">Needs your attention</h2>
                  <p className="sub">Small decisions that keep errands moving</p>
                </div>
                <span className="count">{attention.slice(0, 4).length}</span>
              </div>
              {attention.length > 0 ? (
                <div className="attn-stack">
                  {attention.slice(0, 4).map((item) => (
                    <div key={item.key} className={`notice ${item.tone}`}>
                      <span className="notice-icon">
                        <Icon name={item.icon} />
                      </span>
                      <div className="notice-body">
                        <strong>{item.title}</strong>
                        <p>{item.body}</p>
                        <button type="button" className="btn btn-sm" onClick={item.onClick}>
                          {item.label}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="state">
                  <span className="state-icon">
                    <Icon name="check" />
                  </span>
                  <div>
                    <strong>You are all caught up</strong>
                    <p>No handovers, upcoming appointments, or pending requests need action.</p>
                  </div>
                </div>
              )}
            </section>

            <section className="card" aria-labelledby="h-active">
              <div className="card-head">
                <div>
                  <h2 id="h-active">Active errands</h2>
                  <p className="sub">Requests, appointments and work in hand</p>
                </div>
                <button type="button" className="link" onClick={() => navigate('/errands')}>
                  All errands <Icon name="arrow" />
                </button>
              </div>
              {activeErrands.length > 0 ? (
                <ul className="desk-list">{activeErrands.map(renderErrandRow)}</ul>
              ) : (
                <div className="state">
                  <span className="state-icon">
                    <Icon name="sparkle" />
                  </span>
                  <div>
                    <strong>No active errands</strong>
                    <p>Start a new errand and an available Nyeri provider will reply.</p>
                  </div>
                </div>
              )}
            </section>

            <section className="card" aria-labelledby="h-schedule">
              <div className="card-head">
                <div>
                  <h2 id="h-schedule">Schedule</h2>
                  <p className="sub">Appointments in Nairobi time</p>
                </div>
                <span className="count">{scheduledRows.length}</span>
              </div>
              {scheduledRows.length > 0 ? (
                <ul className="schedule-list">
                  {scheduledRows.map((e, i) => {
                    const d = new Date(e.scheduledFor!);
                    const day = new Intl.DateTimeFormat('en-GB', {
                      timeZone: TIME_ZONE,
                      day: 'numeric',
                    }).format(d);
                    const mon = new Intl.DateTimeFormat('en-GB', {
                      timeZone: TIME_ZONE,
                      month: 'short',
                    }).format(d);
                    return (
                      <li key={e.id} className={`schedule-row${i === 0 ? ' is-next' : ''}`}>
                        <span className="sched-date" aria-hidden="true">
                          <b>{day}</b>
                          <span>{mon}</span>
                        </span>
                        <div className="sched-copy">
                          <a
                            className="job-link"
                            href={`/errands/${e.id}`}
                            onClick={(ev) => {
                              ev.preventDefault();
                              navigate(`/errands/${e.id}`);
                            }}
                          >
                            <strong>{parseErrandDescription(e).title}</strong>
                            <span className="job-link-label">
                              View details <Icon name="arrow" />
                            </span>
                          </a>
                          <p>
                            {getProviderName(e)} · {fmt.when(e.scheduledFor)}
                          </p>
                        </div>
                        {i === 0 ? (
                          <span className="schedule-next">Next appointment</span>
                        ) : (
                          <StatusChipEl status={e.status} />
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="desk-empty">No upcoming appointments.</p>
              )}
            </section>

            <section className="card" aria-labelledby="h-spend">
              <div className="card-head">
                <div>
                  <h2 id="h-spend">Spending</h2>
                  <p className="sub">Errand fees, last 8 weeks</p>
                </div>
                <span className="count">KES</span>
              </div>
              <div className="trend-grid">
                <div
                  className="trend-chart"
                  dangerouslySetInnerHTML={{
                    __html: areaChartHtml('Weekly spend', weeklySpendSeries, 'KES', (v) => fmt.kes(v), {
                      h: 200,
                    }),
                  }}
                />
                <div className="trend-stats">
                  <div>
                    <span>Committed this month</span>
                    <b className="num">{fmt.kes(monthCommitted)}</b>
                    <small>Including active errands</small>
                  </div>
                  <div>
                    <span>8-week total</span>
                    <b className="num">{fmt.kes(eightWeekTotal)}</b>
                    <small>KES 0 platform booking fee</small>
                  </div>
                  <div>
                    <span>Average per errand</span>
                    <b className="num">
                      {fmt.kes(Math.round(eightWeekTotal / Math.max(1, nonCancelledCount)))}
                    </b>
                    <small>Direct runner settlement</small>
                  </div>
                </div>
              </div>
            </section>

            <section className="card" aria-labelledby="h-activity">
              <div className="card-head">
                <div>
                  <h2 id="h-activity">Recent activity</h2>
                  <p className="sub">Finished and cancelled errands</p>
                </div>
                <button type="button" className="link" onClick={() => navigate('/errands')}>
                  All errands <Icon name="arrow" />
                </button>
              </div>
              {recentFinished.length > 0 ? (
                <ul className="desk-list">
                  {recentFinished.map((e) => {
                    const parsed = parseErrandDescription(e);
                    const pName = getProviderName(e);
                    const rated = hasRated(e);
                    return (
                      <li key={e.id} className="activity-row">
                        <span className="request-avatar" aria-hidden="true">
                          <AvatarContent name={pName} avatarUrl={getProviderAvatar(e)} />
                        </span>
                        <div className="activity-copy">
                          <div>
                            <strong>{parsed.title}</strong>
                            <StatusChipEl status={e.status} />
                          </div>
                          <p>
                            {pName} · <span className="num">{fmt.kes(e.serviceFee)}</span> ·{' '}
                            {timeAgo(e.completedAt || e.createdAt)}
                          </p>
                        </div>
                        <div className="desk-actions">
                          <button
                            type="button"
                            className="btn"
                            onClick={() => navigate(`/errands/${e.id}`)}
                          >
                            <Icon name="eye" />
                            Details
                          </button>
                          {e.status === 'confirmed' && !rated && e.canRate !== false ? (
                            <button
                              type="button"
                              className="btn btn-primary"
                              onClick={() => handleOpenRating(e)}
                            >
                              Rate provider
                            </button>
                          ) : e.status === 'confirmed' || e.status === 'cancelled' ? (
                            <button
                              type="button"
                              className="btn"
                              onClick={() => handleRebook(e, false)}
                            >
                              Book again
                            </button>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="desk-empty">No finished errands yet.</p>
              )}
            </section>
          </div>
        </div>
      );
    }

    /* ==================== 2. MY ERRANDS ==================== */
    if (routeInfo.route === 'errands') {
      const filters: Record<ErrandFilter, [string, (e: Errand) => boolean]> = {
        active: ['Active', (e) => OPEN_STATUSES.includes(e.status)],
        confirm: ['To confirm', (e) => e.status === 'completed'],
        done: ['Completed', (e) => e.status === 'confirmed'],
        cancelled: ['Cancelled', (e) => e.status === 'cancelled' || e.status === 'rejected'],
        all: ['All', () => true],
      };
      const filtered = errands
        .filter(filters[filter][1])
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Errand book</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                My errands
              </h1>
              <p className="masthead-sub">
                Every request, appointment and handover in one place.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate('/errands/new')}
            >
              New errand <Icon name="arrow" />
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 16,
            }}
          >
            <div className="seg" role="group" aria-label="Filter errands">
              {(Object.keys(filters) as ErrandFilter[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={k === filter}
                  onClick={() => setFilter(k)}
                >
                  {filters[k][0]}
                  <span className="seg-count">{errands.filter(filters[k][1]).length}</span>
                </button>
              ))}
            </div>
            <span className="note">
              {filtered.length} {filtered.length === 1 ? 'errand' : 'errands'} in this view
            </span>
          </div>

          <section className="card" aria-labelledby="h-book">
            <div className="card-head">
              <div>
                <h2 id="h-book">{filters[filter][0]}</h2>
                <p className="sub">Newest first</p>
              </div>
              <span className="count">{filtered.length}</span>
            </div>
            {filtered.length > 0 ? (
              <ul className="desk-list">{filtered.map(renderErrandRow)}</ul>
            ) : (
              <div className="page-empty">
                <div className="state">
                  <span className="state-icon">
                    <Icon name="inbox" />
                  </span>
                  <div>
                    <strong>Nothing in this view</strong>
                    <p>
                      {filter === 'active'
                        ? 'Every errand here is finished or cancelled. Try another view.'
                        : 'Errands will collect here as they progress.'}
                    </p>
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
      if (detailLoading && !detailData) {
        return (
          <section className="card" style={{ marginTop: 24 }}>
            <div className="skel" style={{ height: 220 }} />
          </section>
        );
      }
      const e = detailData?.errand || errands.find((x) => x.id === routeInfo.key);
      if (!e) {
        return (
          <div className="page-head">
            <div>
              <div className="eyebrow">Errand details</div>
              <h1 className="page-title">Errand not found</h1>
              <p className="masthead-sub">This errand could not be found in your account.</p>
            </div>
            <button type="button" className="btn" onClick={() => navigate('/errands')}>
              Back to errands
            </button>
          </div>
        );
      }

      const parsed = parseErrandDescription(e);
      const pUser = detailData?.provider;
      const pProf = detailData?.providerProfile;
      const pCard = providers.find((x) => x.userId === e.providerId);
      const pName = pUser?.name || pCard?.name || getProviderName(e);
      const pPhone = pUser?.phone || pCard?.phone || '';
      const pRating = pProf?.rating ?? pCard?.rating ?? 0;
      const pRatingCount = pProf?.ratingCount ?? pCard?.ratingCount ?? 0;
      const pCompleted = pProf?.completedCount ?? pCard?.completedCount ?? 0;
      const pVerified = pProf?.adminVerified ?? pCard?.adminVerified ?? false;
      const pExpressEligible = pProf?.expressEligible ?? pCard?.expressEligible ?? false;
      const canSeeContact = ['accepted', 'in_progress', 'completed', 'confirmed'].includes(
        e.status,
      );
      const rated = detailData?.rating?.score || hasRated(e);
      const unresponsive = detailData?.isUnresponsive || (e.status === 'pending' && replyLeftMs(e) <= 0);

      const timelineRows: Array<[string, string | null | undefined]> = [
        ['Request sent', e.createdAt],
        [
          'Handover sent',
          ['completed', 'confirmed'].includes(e.status) ? e.completedAt || e.createdAt : null,
        ],
        ['Confirmed', e.status === 'confirmed' ? e.completedAt || e.createdAt : null],
        [
          e.status === 'rejected' ? 'Declined' : 'Cancelled',
          ['cancelled', 'rejected'].includes(e.status) ? e.createdAt : null,
        ],
      ];

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Errand details</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                {parsed.title}
              </h1>
              <p className="masthead-sub">
                {e.serviceType} · {e.area} · {e.id.slice(0, 8).toUpperCase()}
              </p>
            </div>
            <button type="button" className="btn" onClick={() => navigate('/errands')}>
              Back to errands
            </button>
          </div>

          <div className="stack job-detail-stack">
            <section className="card" aria-labelledby="job-summary">
              <div className="card-head">
                <div>
                  <h2 id="job-summary">Errand brief</h2>
                  <p className="sub">{parsed.summary}</p>
                </div>
                <div className="detail-badges">
                  <StatusChipEl status={e.status} />
                  {e.urgency === 'express' && <ExpressChipEl />}
                </div>
              </div>

              {e.status === 'pending' && (
                <p className="note">
                  {replyLeftMs(e) > 0
                    ? `${pName} has ${fmt.dur(replyLeftMs(e))} to reply.`
                    : 'The reply window has closed - you can re-match to another provider.'}
                </p>
              )}

              <dl className="job-detail-info">
                <div>
                  <dt>Provider</dt>
                  <dd>
                    {e.providerId ? (
                      <a
                        className="link"
                        href={`/providers/${e.providerId}`}
                        onClick={(ev) => {
                          ev.preventDefault();
                          navigate(`/providers/${e.providerId}`);
                        }}
                      >
                        {pName} <Icon name="arrow" />
                      </a>
                    ) : (
                      <span className="note">{pName}</span>
                    )}
                  </dd>
                </div>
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
                      : e.status === 'pending'
                        ? 'Starts once provider accepts'
                        : 'Immediate dispatch'}
                  </dd>
                </div>
                <div>
                  <dt>Urgency</dt>
                  <dd style={{ textTransform: 'capitalize' }}>{e.urgency}</dd>
                </div>
                <div>
                  <dt>Requested</dt>
                  <dd>
                    <time dateTime={e.createdAt}>{fmt.when(e.createdAt)}</time>
                  </dd>
                </div>
              </dl>

              <section className="detail-section" aria-labelledby="job-items">
                <h3 id="job-items">What you asked for</h3>
                <ul className="detail-items">
                  {parsed.items.map(([name, qty, note], idx) => (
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

              <section className="detail-section" aria-labelledby="job-notes">
                <h3 id="job-notes">Instructions &amp; coordination</h3>
                {(e.serviceType === 'Shopping' || parsed.budgetKes != null) && (
                  <ul className="detail-notes">
                    <li>Confirm any substitutions in Chat before purchase.</li>
                    <li>Settle goods directly against store receipts at handover.</li>
                  </ul>
                )}
                <div className="detail-access" id="handover-directions">
                  <b>Handover coordination</b>
                  <p className="note">
                    {isChatOpenStatus(e.status)
                      ? 'Share exact gate, stall, or reception directions privately in Chat.'
                      : e.status === 'confirmed'
                        ? 'Errand finished. Chat history remains available in read-only mode.'
                        : 'Private chat opens automatically once your provider accepts.'}
                  </p>
                </div>
              </section>

              <section className="detail-section" aria-labelledby="job-fees">
                <h3 id="job-fees">
                  {e.serviceType === 'Shopping' || parsed.budgetKes != null
                    ? 'Fee & purchase budget'
                    : 'Errand fee'}
                </h3>
                <dl className="detail-fees">
                  <div>
                    <dt>Errand fee</dt>
                    <dd className="num">{fmt.kes(e.serviceFee)}</dd>
                  </div>
                  {(e.serviceType === 'Shopping' || parsed.budgetKes != null) && (
                    <div>
                      <dt>Purchase budget</dt>
                      <dd className="num">{parsed.budgetKes ? fmt.kes(parsed.budgetKes) : 'None'}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Payment</dt>
                    <dd>Cash / M-Pesa on handover</dd>
                  </div>
                </dl>
                <p className="note">
                  {e.serviceType === 'Shopping' || parsed.budgetKes != null
                    ? 'Customers pay KES 0 platform fee. Purchases are settled directly against receipts.'
                    : 'Customers pay KES 0 platform fee. Settle directly with your runner at handover.'}
                </p>
              </section>

              <div className="detail-actions">
                {['pending', 'accepted'].includes(e.status) && (
                  <button
                    type="button"
                    className="btn btn-ghost-danger"
                    disabled={busyId === e.id}
                    onClick={() => handleCancelErrand(e)}
                  >
                    Cancel request
                  </button>
                )}
                {['in_progress', 'completed', 'confirmed'].includes(e.status) &&
                  !detailData?.report && (
                    <button
                      type="button"
                      className="btn btn-ghost-danger"
                      onClick={() => {
                        setReportTargetId(e.id);
                        setReportReason('');
                      }}
                    >
                      Report issue
                    </button>
                  )}
                {detailData?.report && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => navigate('/support')}
                  >
                    <Icon name="support" />
                    Report {detailData.report.status}
                  </button>
                )}
                <button
                  type="button"
                  className="btn"
                  onClick={() => navigate(`/support?errandId=${e.id}`)}
                >
                  <Icon name="support" />
                  Support ticket
                </button>
                {isChatThreadStatus(e.status) && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => navigate(`/messages/${e.id}`)}
                  >
                    <Icon name="chat" />
                    {e.status === 'confirmed'
                      ? 'View read-only chat'
                      : `Chat with ${pName.split(' ')[0]}`}
                  </button>
                )}
                {unresponsive && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => handleRebook(e, true)}
                  >
                    Find another provider
                  </button>
                )}
                {e.status === 'completed' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busyId === e.id}
                    onClick={() => handleConfirmHandover(e)}
                  >
                    Confirm handover
                  </button>
                )}
                {e.status === 'confirmed' && !rated && e.canRate !== false && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => handleOpenRating(e)}
                  >
                    Rate provider
                  </button>
                )}
                {((e.status === 'confirmed' && Boolean(rated)) ||
                  e.status === 'cancelled' ||
                  e.status === 'rejected') && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => handleRebook(e, false)}
                    >
                      Book again
                    </button>
                  )}
              </div>
            </section>

            <section className="card" aria-labelledby="job-provider">
              <div className="card-head">
                <div>
                  <h2 id="job-provider">Your provider</h2>
                  <p className="sub">Assigned to this errand</p>
                </div>
                <div className="detail-badges">
                  {pExpressEligible ? (
                    <span className="chip c-express">
                      <Icon name="bolt" />
                      Express eligible
                    </span>
                  ) : (
                    <span className="chip c-muted">
                      <Icon name="clock" />
                      Standard tier
                    </span>
                  )}
                  {pVerified && (
                    <span className="chip c-ok">
                      <Icon name="shield" />
                      Admin approved
                    </span>
                  )}
                </div>
              </div>
              <div className="provider-head">
                <span className="avatar" aria-hidden="true" style={{ overflow: 'hidden' }}>
                  <AvatarContent
                    name={pName}
                    avatarUrl={
                      pProf?.avatarUrl || pUser?.avatarUrl || pCard?.avatarUrl || getProviderAvatar(e)
                    }
                  />
                </span>
                <div className="provider-head-copy">
                  <h2>{pName}</h2>
                  <p>
                    {e.serviceType} · {e.area}
                  </p>
                  <div className="job-tags">
                    <StarsView rating={pRating} />
                    <span className="note">
                      {pRating ? pRating.toFixed(1) : 'New'} · {pRatingCount} ratings · {pCompleted}{' '}
                      errands
                    </span>
                    {rated > 0 && (
                      <span className="chip c-ok">
                        <Icon name="star" />
                        You rated {rated}/5
                      </span>
                    )}
                  </div>
                </div>
                {e.providerId && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => navigate(`/providers/${e.providerId}`)}
                  >
                    View profile
                  </button>
                )}
              </div>
              <dl className="detail-contact" style={{ marginTop: 14 }}>
                <div>
                  <dt>Phone</dt>
                  <dd className="num">
                    {canSeeContact ? pPhone || 'Shared in Chat' : maskPhone(pPhone)}
                  </dd>
                </div>
                <div>
                  <dt>Reply window</dt>
                  <dd>{e.urgency === 'express' ? '30 min' : '12 hours'}</dd>
                </div>
                <div>
                  <dt>Auto-confirm</dt>
                  <dd>48h protection</dd>
                </div>
              </dl>
              {!canSeeContact && (
                <p className="note" style={{ marginTop: 7 }}>
                  The full phone number and private chat unlock when the errand is accepted.
                </p>
              )}
            </section>

            {['completed', 'confirmed'].includes(e.status) && (
              <section className="card" aria-labelledby="job-proof">
                <div className="card-head">
                  <h2 id="job-proof">Handover proof</h2>
                </div>
                {e.proofUrl ? (
                  <div>
                    <img
                      className="job-proof"
                      src={e.proofUrl}
                      alt="Handover proof uploaded by provider"
                    />
                  </div>
                ) : (
                  <div className="proof-ph">
                    <Icon name="receipt" />
                    <span>No optional proof photo was attached to this handover.</span>
                  </div>
                )}
              </section>
            )}

            <section className="card" aria-labelledby="job-timeline">
              <div className="card-head">
                <h2 id="job-timeline">Timeline</h2>
              </div>
              <ol className="job-timeline">
                {timelineRows
                  .filter(([, at]) => Boolean(at))
                  .map(([label, at]) => (
                    <li key={label}>
                      <b>{label}</b>
                      <time dateTime={at!}>{fmt.when(at)}</time>
                    </li>
                  ))}
              </ol>
            </section>
          </div>
        </>
      );
    }

    /* ==================== 4. NEW ERRAND ==================== */
    if (routeInfo.route === 'new') {
      const selectedProvObj =
        neProvider ? providers.find((p) => p.userId === neProvider) : null;
      const providerHint = !neProvider
        ? `Next, compare all ${matchingProvidersForForm.length} available ${neService} runner${matchingProvidersForForm.length === 1 ? '' : 's'} in ${neArea} by rating and fee before selecting.`
        : selectedProvObj
          ? `Direct request to ${selectedProvObj.name} · ${selectedProvObj.rating ? `${selectedProvObj.rating.toFixed(1)}★` : 'New provider'} · ${selectedProvObj.area}`
          : '';

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">New errand</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                Post an errand
              </h1>
              <p className="masthead-sub">
                Describe what you need, then compare matching runners or send directly to a favourite.
              </p>
            </div>
            <button type="button" className="btn" onClick={() => navigate('/errands')}>
              Back to errands
            </button>
          </div>

          {(prefill?.retryOf || searchParams.get('retryOf')) && (
            <div className="notice warn" style={{ marginBottom: 16 }}>
              <span className="notice-icon">
                <Icon name="alert" />
              </span>
              <div className="notice-body">
                <strong>Re-matching errand</strong>
                <p>
                  Previously declined or unresponsive runner(s) from this request chain are automatically excluded from matching results.
                </p>
              </div>
            </div>
          )}

          <form className="card form-card" id="new-errand-form" onSubmit={handleCreateErrand} noValidate>
            <div className="form-section">
              <div className="form-section-head">
                <h2>What do you need?</h2>
                <span>Brief</span>
              </div>
              <div className="form form-2">
                <div className="field">
                  <label htmlFor="ne-service">Service</label>
                  <select
                    className="input"
                    id="ne-service"
                    value={neService}
                    onChange={(ev) => {
                      setNeService(ev.target.value as ServiceType);
                      setNeProvider('');
                    }}
                  >
                    {SYSTEM_SERVICES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="ne-area">Area</label>
                  <select
                    className="input"
                    id="ne-area"
                    value={neArea}
                    onChange={(ev) => {
                      setNeArea(ev.target.value as Area);
                      setNeProvider('');
                    }}
                  >
                    {SYSTEM_AREAS.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field" style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="ne-provider">Provider selection</label>
                  <select
                    className="input"
                    id="ne-provider"
                    value={neProvider}
                    onChange={(ev) => setNeProvider(ev.target.value)}
                  >
                    <option value="">
                      Compare matching providers in {neArea} ({matchingProvidersForForm.length} online)
                    </option>
                    {matchingProvidersForForm.map((p) => {
                      const effFee = neExpress ? (p.expressFee ?? p.price) : p.price;
                      return (
                        <option key={p.userId} value={p.userId}>
                          {p.name} · {p.rating ? `${p.rating.toFixed(1)}★ (${p.ratingCount})` : 'New'} · {fmt.kes(effFee)}
                        </option>
                      );
                    })}
                  </select>
                  <span className="hint">{providerHint}</span>
                </div>

                <div className="field" style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="ne-title">Short title</label>
                  <input
                    className="input"
                    id="ne-title"
                    maxLength={60}
                    placeholder="e.g. Mudavadi market produce or CBD pharmacy run"
                    value={neTitle}
                    onChange={(ev) => setNeTitle(ev.target.value)}
                    required
                  />
                </div>

                <div className="field" style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="ne-desc">What should be done?</label>
                  <textarea
                    className="input"
                    id="ne-desc"
                    rows={3}
                    maxLength={280}
                    placeholder="Describe pickup, drop-off, and key instructions in one or two sentences."
                    value={neDesc}
                    onChange={(ev) => setNeDesc(ev.target.value)}
                    required
                  />
                  <span className="hint">This is the first thing your matched runner reads.</span>
                </div>

                <div className="field" style={{ gridColumn: '1 / -1' }}>
                  <label htmlFor="ne-items">Items or stops · optional</label>
                  <textarea
                    className="input"
                    id="ne-items"
                    rows={3}
                    placeholder="One per line, e.g. Wholegrain bread · 1 loaf"
                    value={neItems}
                    onChange={(ev) => setNeItems(ev.target.value)}
                  />
                  <span className="hint">Quantities and substitutions can still be agreed in Chat.</span>
                </div>

                <div className="field">
                  <label htmlFor="ne-budget">Purchase budget · KES</label>
                  <input
                    className="input num"
                    id="ne-budget"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={10}
                    placeholder="No purchases"
                    value={neBudget}
                    onChange={(ev) => setNeBudget(ev.target.value)}
                  />
                  <span className="hint">Reimbursed directly against store receipts.</span>
                </div>

                <div className="field">
                  <label htmlFor="ne-when">Appointment · optional</label>
                  <input
                    className="input"
                    id="ne-when"
                    type="datetime-local"
                    value={neScheduled}
                    disabled={neExpress}
                    onChange={(ev) => setNeScheduled(ev.target.value)}
                  />
                  <span className="hint">
                    Book at least 1 hour ahead, or leave blank for immediate dispatch.
                  </span>
                </div>

                <div className="field" style={{ gridColumn: '1 / -1' }}>
                  <label>{neProvider ? 'Direct request fee' : 'Fee range across online runners'}</label>
                  <div
                    className="input fee-estimate"
                    style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}
                  >
                    <b>{formFeeSummary.primary}</b>
                    <span>{formFeeSummary.note}</span>
                  </div>
                </div>
              </div>

              <label className="check-row" style={{ marginTop: 14 }}>
                <input
                  type="checkbox"
                  checked={neExpress}
                  onChange={(ev) => {
                    setNeExpress(ev.target.checked);
                    if (ev.target.checked) setNeScheduled('');
                  }}
                />
                <span>
                  <b>Express request</b> - Express-eligible runners reply within 30 minutes for urgent tasks.
                </span>
              </label>
            </div>

            <div className="form-actions">
              <p className="note">
                {neProvider
                  ? 'You can cancel until work starts.'
                  : 'Next: compare matching runners by rating, experience, or fee before sending.'}
              </p>
              <button type="submit" className="btn btn-primary" disabled={neSubmitting}>
                {neProvider ? 'Send request' : 'Find matching providers'} <Icon name="arrow" />
              </button>
            </div>
          </form>

          <section className="card" aria-labelledby="h-how" style={{ marginTop: 16 }}>
            <div className="card-head">
              <h2 id="h-how">How a request works</h2>
            </div>
            <div className="grid g3">
              <div className="info-card">
                <h3>
                  <Icon name="clock" />
                  Reply window
                </h3>
                <p>Standard requests hold a 12-hour reply window. Express requests hold 30 minutes.</p>
              </div>
              <div className="info-card">
                <h3>
                  <Icon name="shield" />
                  Purchases
                </h3>
                <p>
                  Set a budget only if the runner buys items. Keep the store receipt and settle directly.
                </p>
              </div>
              <div className="info-card">
                <h3>
                  <Icon name="check" />
                  Handover
                </h3>
                <p>
                  Confirm handover once received (48h auto-confirm protection) and leave a 1–5★ rating.
                </p>
              </div>
            </div>
          </section>
        </>
      );
    }

    /* ==================== 4B. RANKED MATCHES (/errands/matches) ==================== */
    if (routeInfo.route === 'matches') {
      const feeOfMatch = (p: ProviderCardItem): number =>
        Number(
          p.applicableFee ??
            (p as { fee?: number }).fee ??
            (matchCriteria.urgency === 'express' && p.expressFee != null
              ? p.expressFee
              : p.price),
        );

      const rankMap = new Map<string, number>();
      rawMatches.forEach((p, idx) => rankMap.set(p.userId, idx + 1));

      const maxFeeLimit =
        matchMaxFee.trim() !== '' && Number(matchMaxFee) > 0 ? Number(matchMaxFee) : null;

      const filterCounts: Record<MatchFilterMode, number> = {
        all: rawMatches.length,
        rated: rawMatches.filter((p) => p.ratingCount > 0 && p.rating >= 4).length,
        new: rawMatches.filter((p) => p.ratingCount === 0).length,
        express: rawMatches.filter((p) => p.expressEligible && p.acceptsExpress).length,
        saved: rawMatches.filter((p) => savedIds.includes(p.userId)).length,
      };

      const filterLabels: Array<[MatchFilterMode, string]> = [
        ['all', 'All'],
        ['rated', 'Rated 4.0★+'],
        ['new', 'New runners'],
        ['express', 'Express ready'],
        ['saved', 'Saved'],
      ];

      const visibleMatches = rawMatches
        .filter((p) => {
          if (matchFilter === 'rated' && !(p.ratingCount > 0 && p.rating >= 4)) return false;
          if (matchFilter === 'new' && p.ratingCount > 0) return false;
          if (matchFilter === 'express' && !(p.expressEligible && p.acceptsExpress)) return false;
          if (matchFilter === 'saved' && !savedIds.includes(p.userId)) return false;
          if (maxFeeLimit !== null && feeOfMatch(p) > maxFeeLimit) return false;
          return true;
        })
        .slice()
        .sort((a, b) => {
          if (matchSort === 'fee_asc') {
            const diff = feeOfMatch(a) - feeOfMatch(b);
            if (diff !== 0) return diff;
            return (rankMap.get(a.userId) ?? 0) - (rankMap.get(b.userId) ?? 0);
          }
          if (matchSort === 'completed') {
            if (b.completedCount !== a.completedCount) {
              return b.completedCount - a.completedCount;
            }
            return b.rating - a.rating;
          }
          if (matchSort === 'new_first') {
            const aIsNew = a.ratingCount === 0 ? 0 : 1;
            const bIsNew = b.ratingCount === 0 ? 0 : 1;
            if (aIsNew !== bIsNew) return aIsNew - bIsNew;
            const diff = feeOfMatch(a) - feeOfMatch(b);
            if (diff !== 0) return diff;
          }
          return (rankMap.get(a.userId) ?? 0) - (rankMap.get(b.userId) ?? 0);
        });

      const hasActiveMatchFilters =
        matchFilter !== 'all' || matchSort !== 'ranked' || maxFeeLimit !== null;

      const parsedDraft = parseErrandDescription({
        description: matchCriteria.description,
        serviceType: matchCriteria.serviceType,
        area: matchCriteria.area,
      });

      const editDetails = () => {
        setPrefill(null);
        const editParams = new URLSearchParams();
        editParams.set('service', matchCriteria.serviceType);
        editParams.set('area', matchCriteria.area);
        editParams.set('urgency', matchCriteria.urgency);
        if (matchCriteria.scheduledFor) editParams.set('scheduledFor', matchCriteria.scheduledFor);
        if (matchCriteria.description) editParams.set('description', matchCriteria.description);
        if (matchCriteria.retryOf) editParams.set('retryOf', matchCriteria.retryOf);
        navigate(`/errands/new?${editParams.toString()}`);
      };

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Matching providers</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                Choose your provider
              </h1>
              <p className="masthead-sub">
                Compare available {matchCriteria.serviceType.toLowerCase()} runners in{' '}
                {matchCriteria.area} by rating, experience, or fee before sending your request.
              </p>
            </div>
            <button type="button" className="btn" onClick={editDetails}>
              Edit errand details
            </button>
          </div>

          <section className="card" aria-labelledby="h-match-brief" style={{ marginBottom: 16 }}>
            <div className="card-head">
              <div>
                <h2 id="h-match-brief">
                  {parsedDraft.title || `${matchCriteria.serviceType} in ${matchCriteria.area}`}
                </h2>
                <p className="sub">
                  {matchCriteria.serviceType} · {matchCriteria.area} ·{' '}
                  {matchCriteria.urgency === 'express'
                    ? 'Express (30m reply)'
                    : matchCriteria.urgency === 'scheduled' && matchCriteria.scheduledFor
                      ? `Scheduled ${fmt.when(matchCriteria.scheduledFor)}`
                      : 'Standard (12h reply)'}
                  {parsedDraft.budgetKes != null
                    ? ` · Budget ${fmt.kes(parsedDraft.budgetKes)}`
                    : ''}
                </p>
              </div>
              {matchCriteria.retryOf && (
                <span className="chip c-warn">
                  <Icon name="alert" />
                  Re-matching · prior runner excluded
                </span>
              )}
            </div>
            {parsedDraft.summary && (
              <p className="note" style={{ margin: 0 }}>
                {parsedDraft.summary}
              </p>
            )}
          </section>

          {matchNotice && (
            <div className="notice warn" role="alert" style={{ marginBottom: 16 }}>
              <span className="notice-icon">
                <Icon name="alert" />
              </span>
              <div className="notice-body">
                <strong>Choose another runner</strong>
                <p>{matchNotice}</p>
              </div>
            </div>
          )}

          {rawMatches.length > 0 && (
            <div className="ops-toolbar">
              <div className="seg" role="group" aria-label="Filter matching providers">
                {filterLabels.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={matchFilter === key}
                    onClick={() => setMatchFilter(key)}
                  >
                    {label}
                    <span className="seg-count">{filterCounts[key]}</span>
                  </button>
                ))}
              </div>
              <div className="ops-tools">
                <div className="select-wrap" style={{ minWidth: 168 }}>
                  <select
                    id="match-sort"
                    className="input"
                    aria-label="Sort matching providers"
                    style={{ minHeight: 36, fontSize: 12.5 }}
                    value={matchSort}
                    onChange={(ev) => setMatchSort(ev.target.value as MatchSortMode)}
                  >
                    <option value="ranked">Best ranked</option>
                    <option value="fee_asc">Lowest fee</option>
                    <option value="completed">Most experienced</option>
                    <option value="new_first">New runners first</option>
                  </select>
                  <Icon name="chevron" />
                </div>
                <input
                  id="match-max-fee"
                  className="input num"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={50}
                  placeholder="Max fee (KES)"
                  aria-label="Maximum fee in KES"
                  style={{ width: 145, minHeight: 36, fontSize: 12.5 }}
                  value={matchMaxFee}
                  onChange={(ev) => setMatchMaxFee(ev.target.value)}
                />
                {hasActiveMatchFilters && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setMatchFilter('all');
                      setMatchSort('ranked');
                      setMatchMaxFee('');
                    }}
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          )}

          <section className="card" aria-labelledby="h-match-list">
            <div className="card-head">
              <div>
                <h2 id="h-match-list">Available providers</h2>
                <p className="sub">
                  {rawMatches.length > 0
                    ? `Showing ${visibleMatches.length} of ${rawMatches.length} matching runner${rawMatches.length === 1 ? '' : 's'}`
                    : 'Matching is saved only when you choose a provider'}
                </p>
              </div>
              <span className="count">{visibleMatches.length}</span>
            </div>

            {matchesLoading ? (
              <div className="stack">
                <div className="skel" style={{ height: 74 }} />
                <div className="skel" style={{ height: 74 }} />
              </div>
            ) : matchesError ? (
              <div className="state state-inline" role="alert">
                <span className="state-icon">
                  <Icon name="alert" />
                </span>
                <div className="state-body">
                  <strong>Could not load matching providers</strong>
                  <p>{matchesError}</p>
                </div>
                <button type="button" className="btn btn-sm" onClick={() => void runMatchLookup()}>
                  Retry
                </button>
              </div>
            ) : rawMatches.length === 0 ? (
              <div>
                <div className="state" style={{ paddingBottom: 14 }}>
                  <span className="state-icon">
                    <Icon name="inbox" />
                  </span>
                  <div>
                    <strong>No matching providers available right now</strong>
                    <p>
                      No active runner matched {matchCriteria.serviceType} in {matchCriteria.area}{' '}
                      ({matchCriteria.urgency} timing). Try one of these options:
                    </p>
                  </div>
                </div>
                <div className="grid g3">
                  {matchCriteria.area !== 'Nyeri CBD' && (
                    <div className="info-card">
                      <h3>
                        <Icon name="arrow" />
                        Try Nyeri CBD
                      </h3>
                      <p>Central CBD typically has the highest number of online runners.</p>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ marginTop: 10 }}
                        onClick={() => {
                          const p = new URLSearchParams(searchParams);
                          p.set('area', 'Nyeri CBD');
                          navigate(`/errands/matches?${p.toString()}`);
                        }}
                      >
                        Search Nyeri CBD
                      </button>
                    </div>
                  )}
                  {matchCriteria.urgency === 'express' && (
                    <div className="info-card">
                      <h3>
                        <Icon name="clock" />
                        Switch to Standard
                      </h3>
                      <p>All active runners in the area appear under standard 12-hour timing.</p>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ marginTop: 10 }}
                        onClick={() => {
                          const p = new URLSearchParams(searchParams);
                          p.set('urgency', 'standard');
                          navigate(`/errands/matches?${p.toString()}`);
                        }}
                      >
                        Try Standard timing
                      </button>
                    </div>
                  )}
                  <div className="info-card">
                    <h3>
                      <Icon name="shield" />
                      Browse directory
                    </h3>
                    <p>Inspect all active Nyeri runners across categories and zones.</p>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ marginTop: 10 }}
                      onClick={() => navigate('/providers')}
                    >
                      Open Providers
                    </button>
                  </div>
                </div>
              </div>
            ) : visibleMatches.length === 0 ? (
              <div className="state">
                <span className="state-icon">
                  <Icon name="inbox" />
                </span>
                <div>
                  <strong>No providers match your filters</strong>
                  <p>
                    Clear your filter pill or raise the maximum fee to see all {rawMatches.length}{' '}
                    available runners.
                  </p>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ marginTop: 10 }}
                    onClick={() => {
                      setMatchFilter('all');
                      setMatchSort('ranked');
                      setMatchMaxFee('');
                    }}
                  >
                    Reset filters
                  </button>
                </div>
              </div>
            ) : (
              <ul className="desk-list">
                {visibleMatches.map((p) => {
                  const rank = rankMap.get(p.userId) ?? 0;
                  const fee = feeOfMatch(p);
                  const isSaved = savedIds.includes(p.userId);
                  const isSelecting = selectingProviderId === p.userId;
                  return (
                    <li key={p.userId} className="desk-row">
                      <div className="desk-person">
                        <span className="request-avatar" aria-hidden="true">
                          <AvatarContent name={p.name} avatarUrl={p.avatarUrl} />
                        </span>
                        <div>
                          <strong>
                            {p.name}{' '}
                            {p.ratingCount === 0 ? (
                              <span className="chip c-info" style={{ marginLeft: 4 }}>
                                New runner
                              </span>
                            ) : rank === 1 ? (
                              <span className="chip c-ok" style={{ marginLeft: 4 }}>
                                #1 Ranked
                              </span>
                            ) : null}
                            {p.expressEligible && p.acceptsExpress && (
                              <span className="chip c-express" style={{ marginLeft: 4 }}>
                                <Icon name="bolt" />
                                Express
                              </span>
                            )}
                            {p.adminVerified && (
                              <span className="chip c-ok" style={{ marginLeft: 4 }}>
                                <Icon name="shield" />
                                Admin approved
                              </span>
                            )}
                          </strong>
                          <p>
                            {p.ratingCount > 0
                              ? `${p.rating.toFixed(1)}★ (${p.ratingCount})`
                              : '0 ratings · New'}{' '}
                            · {p.completedCount} done · {p.area}
                          </p>
                        </div>
                      </div>
                      <div className="desk-state">
                        {p.ratingCount > 0 ? <StarsView rating={p.rating} /> : null}
                        <small>
                          {matchCriteria.urgency === 'express' ? 'Express rate' : 'Standard rate'}
                        </small>
                      </div>
                      <span className="desk-fee num">{fmt.kes(fee)}</span>
                      <div className="desk-actions">
                        <button
                          type="button"
                          className="btn"
                          aria-pressed={isSaved}
                          onClick={() => handleToggleSaveProvider(p.userId, p.name)}
                        >
                          <Icon name="bookmark" />
                          {isSaved ? 'Saved' : 'Save'}
                        </button>
                        <button
                          type="button"
                          className="btn"
                          onClick={() => navigate(`/providers/${p.userId}`)}
                        >
                          <Icon name="eye" />
                          Profile
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={selectingProviderId !== null}
                          aria-busy={isSelecting || undefined}
                          onClick={() => void handleSelectMatchProvider(p)}
                        >
                          {isSelecting ? 'Sending…' : 'Select & request'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      );
    }

    /* ==================== 5. CHAT ==================== */
    if (routeInfo.route === 'chat') {
      if (!chatThreads.length || !selectedChatErrand) {
        return (
          <>
            <div className="page-head">
              <div>
                <div className="eyebrow">Messages</div>
                <h1 className="page-title" tabIndex={-1} id="page-h">
                  Chat
                </h1>
                <p className="masthead-sub">
                  Private conversations with your matched Nyeri providers. Finished errands stay readable.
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
                  <p>A private chat opens automatically once a provider accepts one of your errands.</p>
                </div>
              </div>
              <button
                type="button"
                className="btn"
                style={{ marginTop: 10 }}
                onClick={() => navigate('/errands/new')}
              >
                Post an errand <Icon name="arrow" />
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
                  const pName = getProviderName(t);
                  const pAvatar = getProviderAvatar(t);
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
                          <AvatarContent name={pName} avatarUrl={pAvatar} />
                        </span>
                        <div>
                          <span className="chat-link-title">
                            <strong>{pName}</strong>
                          </span>
                          <p>{preview}</p>
                        </div>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <section className="chat-pane" aria-labelledby="chat-provider">
              {(() => {
                const pName = getProviderName(selectedChatErrand);
                const parsed = parseErrandDescription(selectedChatErrand);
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
                        <AvatarContent name={pName} avatarUrl={getProviderAvatar(selectedChatErrand)} />
                      </span>
                      <div className="chat-head-copy">
                        <h2 id="chat-provider">{pName}</h2>
                        <p>
                          {parsed.title} · {selectedChatErrand.area}
                        </p>
                      </div>
                      <div className="chat-tools">
                        <StatusChipEl status={selectedChatErrand.status} />
                        <button
                          type="button"
                          className="link"
                          onClick={() => navigate(`/errands/${selectedChatErrand.id}`)}
                        >
                          View errand <Icon name="arrow" />
                        </button>
                      </div>
                    </div>

                    <div
                      className="chat-log"
                      id="chat-log"
                      ref={chatLogRef}
                      role="log"
                      aria-label={`Messages with ${pName}`}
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
                                ? 'Send a note about pickup or gate details to start.'
                                : 'No chat messages were sent before this errand finished.'}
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
                                  <b>{outgoing ? 'You' : pName}</b>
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
                          Message to {pName}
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
                          Private between you and {pName}. Preserved as read-only once confirmed.
                        </p>
                      </form>
                    ) : (
                      <div className="chat-readonly-bar">
                        <span>
                          <Icon name="lock" />{' '}
                          {selectedChatErrand.status === 'confirmed'
                            ? 'Read-only archive · This errand is finished, so messages remain visible for your records.'
                            : `Chat closed · This errand was ${selectedChatErrand.status === 'rejected' ? 'declined' : 'cancelled'}, so messaging is disabled.`}
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => navigate(`/errands/${selectedChatErrand.id}`)}
                        >
                          Errand summary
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

    /* ==================== 6. PROVIDERS DIRECTORY ==================== */
    if (routeInfo.route === 'providers') {
      const cats: Array<[ProviderCatFilter, string]> = [
        ['all', 'All'],
        ['saved', 'Saved'],
        ['Shopping', 'Shopping'],
        ['Delivery', 'Delivery'],
        ['Document collection', 'Documents'],
        ['Queueing', 'Queueing'],
      ];
      const rows = providers
        .filter((p) => {
          if (pFilter === 'all') return true;
          if (pFilter === 'saved') return savedIds.includes(p.userId);
          return p.serviceType === pFilter;
        })
        .sort(
          (a, b) =>
            Number(b.isAvailable) - Number(a.isAvailable) ||
            (b.rating || 0) - (a.rating || 0),
        );

      return (
        <>
          <div className="page-head">
            <div>
              <div className="eyebrow">Marketplace</div>
              <h1 className="page-title" tabIndex={-1} id="page-h">
                Providers
              </h1>
              <p className="masthead-sub">Saved runners and active service providers across Nyeri.</p>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate('/errands/new')}
            >
              Post an errand <Icon name="arrow" />
            </button>
          </div>

          <div className="seg" role="group" aria-label="Filter providers" style={{ marginBottom: 18 }}>
            {cats.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={key === pFilter}
                onClick={() => setPFilter(key)}
              >
                {label}
                <span className="seg-count">
                  {key === 'all'
                    ? providers.length
                    : key === 'saved'
                      ? providers.filter((p) => savedIds.includes(p.userId)).length
                      : providers.filter((p) => p.serviceType === key).length}
                </span>
              </button>
            ))}
          </div>

          <section aria-labelledby="h-providers">
            <div className="pv-head">
              <h2 id="h-providers">
                {pFilter === 'all' ? 'All' : pFilter === 'saved' ? 'Saved' : pFilter} providers
              </h2>
              <span className="count">{rows.length}</span>
            </div>

            {rows.length > 0 ? (
              <ul className="pv-grid">
                {rows.map((p) => {
                  const isSaved = savedIds.includes(p.userId);
                  const serviceLabel =
                    p.serviceType === 'Document collection' ? 'Documents' : p.serviceType;

                  return (
                    <li
                      key={p.userId}
                      className={`pv-card${p.isAvailable ? '' : ' is-off'}`}
                    >
                      <button
                        type="button"
                        className="pv-save"
                        aria-pressed={isSaved}
                        aria-label={isSaved ? `Unsave ${p.name}` : `Save ${p.name}`}
                        onClick={() => void handleToggleSaveProvider(p.userId, p.name)}
                      >
                        <Icon name="bookmark" />
                      </button>

                      <span className="pv-ava" aria-hidden="true">
                        <AvatarContent name={p.name} avatarUrl={p.avatarUrl} />
                        {p.isAvailable && <span className="pv-on" />}
                      </span>

                      <div className="pv-name">
                        {p.name}
                        {p.expressEligible && p.acceptsExpress && (
                          <span className="pv-express">
                            <Icon name="bolt" />
                            Express
                          </span>
                        )}
                      </div>

                      <div className="pv-sub">
                        {serviceLabel} · {p.area}
                      </div>

                      <div className="pv-meta">
                        {p.rating ? (
                          <>
                            <span className="pv-star" aria-hidden="true">
                              ★
                            </span>{' '}
                            {p.rating.toFixed(1)}
                          </>
                        ) : (
                          'New'
                        )}
                        {p.isAvailable ? '' : ' · Offline'} · from{' '}
                        <b className="num">{fmt.kes(p.price)}</b>
                      </div>

                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => handleRequestProvider(p)}
                      >
                        Request
                      </button>

                      <button
                        type="button"
                        className="pv-profile-link"
                        onClick={() => navigate(`/providers/${p.userId}`)}
                      >
                        View profile
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="state">
                <span className="state-icon">
                  <Icon name="inbox" />
                </span>
                <div>
                  <strong>No providers in this view</strong>
                  <p>Try another service filter, or post an errand to match automatically.</p>
                </div>
              </div>
            )}
          </section>
        </>
      );
    }

    /* ==================== 8. SINGLE PROVIDER PROFILE ==================== */
    if (providerDetailLoading && !providerDetail) {
      return (
        <section className="card" style={{ marginTop: 24 }}>
          <div className="skel" style={{ height: 220 }} />
        </section>
      );
    }

    const fallbackCard = providers.find((x) => x.userId === routeInfo.key);
    const pProfile = providerDetail?.profile;
    const pUser = providerDetail?.user;
    if (!pProfile && !fallbackCard) {
      return (
        <div className="page-head">
          <div>
            <div className="eyebrow">Provider</div>
            <h1 className="page-title">Provider not found</h1>
            <p className="masthead-sub">This provider is not currently listed in the directory.</p>
          </div>
          <button type="button" className="btn" onClick={() => navigate('/providers')}>
            Back to providers
          </button>
        </div>
      );
    }

    const pId = pProfile?.userId || fallbackCard!.userId;
    const pName = pUser?.name || fallbackCard?.name || 'Provider';
    const pService = pProfile?.serviceType || fallbackCard!.serviceType;
    const pArea = pProfile?.area || fallbackCard!.area;
    const pPrice = pProfile?.price ?? fallbackCard!.price;
    const pExpressFee = pProfile?.expressFee ?? fallbackCard?.expressFee ?? null;
    const pVerified = pProfile?.adminVerified ?? fallbackCard?.adminVerified ?? false;
    const pOnline = Boolean(
      (pProfile
        ? pProfile.isAvailable && !pProfile.commissionBlocked
        : fallbackCard?.isAvailable) ?? false,
    );
    const pRating = pProfile?.rating ?? fallbackCard?.rating ?? 0;
    const pRatingCount = pProfile?.ratingCount ?? fallbackCard?.ratingCount ?? 0;
    const pCompleted = pProfile?.completedCount ?? fallbackCard?.completedCount ?? 0;
    const isSaved = savedIds.includes(pId);
    const reviews = providerDetail?.reviews || [];

    return (
      <>
        <div className="page-head">
          <div>
            <div className="eyebrow">Provider profile</div>
            <h1 className="page-title" tabIndex={-1} id="page-h">
              {pName}
            </h1>
            <p className="masthead-sub">
              {pService} · {pArea}
            </p>
          </div>
          <button type="button" className="btn" onClick={() => navigate('/providers')}>
            Back to providers
          </button>
        </div>

        <div className="stack">
          <section className="card" aria-labelledby="h-provider">
            <div className="provider-head">
              <span className="avatar" aria-hidden="true" style={{ overflow: 'hidden' }}>
                <AvatarContent
                  name={pName}
                  avatarUrl={pProfile?.avatarUrl || pUser?.avatarUrl || fallbackCard?.avatarUrl}
                />
              </span>
              <div className="provider-head-copy">
                <h2>{pName}</h2>
                <p>
                  {pService} · {pArea}
                </p>
                <div className="job-tags">
                  {(pProfile?.expressEligible ?? fallbackCard?.expressEligible) && (
                    <span className="chip c-express">
                      <Icon name="bolt" />
                      Express eligible
                    </span>
                  )}
                  {pVerified && (
                    <span className="chip c-ok">
                      <Icon name="shield" />
                      Admin approved
                    </span>
                  )}
                  {pOnline ? (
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
                  <span className="chip c-muted">{fmt.kes(pPrice)} standard</span>
                  {pExpressFee != null && (
                    <span className="chip c-express">
                      <Icon name="bolt" />
                      {fmt.kes(pExpressFee)} Express
                    </span>
                  )}
                </div>
              </div>
              <div className="detail-actions" style={{ margin: 0, border: 0, padding: 0 }}>
                <button
                  type="button"
                  className="btn"
                  aria-pressed={isSaved}
                  onClick={() => handleToggleSaveProvider(pId, pName)}
                >
                  <Icon name="bookmark" />
                  {isSaved ? 'Saved' : 'Save provider'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() =>
                    handleRequestProvider(
                      fallbackCard || {
                        userId: pId,
                        name: pName,
                        phone: pUser?.phone || '',
                        serviceType: pService,
                        area: pArea,
                        price: pPrice,
                        expressFee: pExpressFee,
                        applicableFee: pPrice,
                        isAvailable: pOnline,
                        expressEligible: pProfile?.expressEligible ?? false,
                        acceptsExpress: pProfile?.acceptsExpress ?? false,
                        rating: pRating,
                        ratingCount: pRatingCount,
                        completedCount: pCompleted,
                        adminVerified: pVerified,
                      },
                    )
                  }
                >
                  Request errand <Icon name="arrow" />
                </button>
              </div>
            </div>

            <dl className="stat-grid">
              <div>
                <dt>Rating</dt>
                <dd>{pRating ? `${pRating.toFixed(1)} / 5` : 'New'}</dd>
              </div>
              <div>
                <dt>Ratings</dt>
                <dd>{pRatingCount}</dd>
              </div>
              <div>
                <dt>Errands done</dt>
                <dd>{pCompleted}</dd>
              </div>
              <div>
                <dt>Express tier</dt>
                <dd>{pProfile?.expressEligible ? 'Eligible' : 'Standard'}</dd>
              </div>
            </dl>

            <p className="note" style={{ marginTop: 14 }}>
              {pName} handles {pService.toLowerCase()} requests across {pArea}, confirming item details in private Chat and settling directly on handover.
            </p>

            <dl className="detail-contact" style={{ marginTop: 14 }}>
              <div>
                <dt>Standard fee</dt>
                <dd className="num">{fmt.kes(pPrice)}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{pOnline ? 'Online now' : 'Offline'}</dd>
              </div>
            </dl>
          </section>

          <section className="card" aria-labelledby="h-reviews">
            <div className="card-head">
              <div>
                <h2 id="h-reviews">Recent reviews</h2>
                <p className="sub">From confirmed customer handovers</p>
              </div>
              <span className="count">{reviews.length}</span>
            </div>
            {reviews.length > 0 ? (
              <ul className="review-list">
                {reviews.map((r, idx) => (
                  <li key={idx} className="review">
                    <div className="review-head">
                      <b>{r.customerName}</b>
                      <span className="review-head">
                        <StarsView rating={r.rating} />
                        <time dateTime={r.createdAt}>{fmt.dm.format(new Date(r.createdAt))}</time>
                      </span>
                    </div>
                    {r.comment && <p>{r.comment}</p>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="desk-empty">No written reviews yet.</p>
            )}
          </section>

          <div className="info-card">
            <h3>
              <Icon name="shield" />
              Express &amp; ratings
            </h3>
            <p>
              Ratings come strictly from confirmed handovers. Express 30-minute eligibility requires a 4.0★+ average across 5+ rated errands or county admin Express approval.
            </p>
          </div>
        </div>
      </>
    );
  };

  const ratingErrand = ratingTargetId ? errands.find((x) => x.id === ratingTargetId) : null;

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
              href="/home"
              className="brand"
              aria-label="Nyeri Errands Connect, overview"
              onClick={(ev) => {
                ev.preventDefault();
                closeDrawer();
                navigate('/home');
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
          <p className="rail-label">Your workspace</p>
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
                  <span className="nav-count" aria-label={`${n.count} active`}>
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
              Need help with a late runner, a missing item or a general issue? Message County Operations anytime.
            </p>
            <button
              type="button"
              onClick={() => {
                closeDrawer();
                navigate('/support');
              }}
            >
              Talk to us <Icon name="arrow" />
            </button>
          </div>
          <div className="rail-who">
            <button
              type="button"
              className="rail-who-btn"
              onClick={() => {
                closeDrawer();
                setPhotoStatus({ text: '' });
                setPhotoModalOpen(true);
              }}
              aria-label="Change profile photo"
              title="Manage profile photo"
            >
              <div className="avatar" id="rail-avatar" aria-hidden="true">
                <AvatarContent name={user?.name || 'Customer'} avatarUrl={customerPhoto} />
              </div>
              <div style={{ minWidth: 0 }}>
                <b id="rail-name">{user?.name || 'Customer'}</b>
                <span id="rail-sub">
                  Customer · since {formatMonthYear(user?.createdAt)}
                </span>
                <small>{customerPhoto ? 'Edit profile photo' : 'Add profile photo'}</small>
              </div>
            </button>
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
                  href="/home"
                  className="mobile-brand"
                  aria-label="Nyeri Errands Connect, overview"
                  onClick={(ev) => {
                    ev.preventDefault();
                    navigate('/home');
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
                  <button
                    type="button"
                    className="btn btn-primary btn-sm new-top"
                    onClick={() => navigate('/errands/new')}
                  >
                    <Icon name="plus" />
                    <span>New errand</span>
                  </button>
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
                        navigate('/support');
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
                  <button
                    type="button"
                    className="avatar top-avatar avatar-btn"
                    id="who-avatar"
                    aria-label="Manage profile photo"
                    title="Manage profile photo"
                    onClick={() => {
                      setPhotoStatus({ text: '' });
                      setPhotoModalOpen(true);
                    }}
                  >
                    <AvatarContent name={user?.name || 'Customer'} avatarUrl={customerPhoto} />
                  </button>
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

      {/* Rating Dialog */}
      {ratingTargetId && (
        <dialog
          ref={rateDlgRef}
          id="dlg-rate"
          aria-labelledby="dr-title"
          onCancel={(ev) => {
            ev.preventDefault();
            setRatingTargetId(null);
          }}
        >
          <form className="dlg" id="rate-form" onSubmit={handleSubmitRating}>
            <span className="kicker">Your provider</span>
            <h2 id="dr-title">
              Rate {ratingErrand ? getProviderName(ratingErrand) : 'this errand'}
            </h2>
            <p id="dr-body">
              {ratingErrand
                ? `${parseErrandDescription(ratingErrand).title} · ${fmt.kes(ratingErrand.serviceFee)}. How did the handover go?`
                : 'How did it go?'}
            </p>
            <div className="rating-picker" id="rate-stars" role="group" aria-label="Star rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={n <= ratingStars ? 'on' : ''}
                  aria-label={`${n} star${n === 1 ? '' : 's'}`}
                  aria-pressed={n <= ratingStars}
                  onClick={() => setRatingStars(n)}
                >
                  <Icon name="star" />
                </button>
              ))}
            </div>
            <p className="rate-hint" role="status">
              {ratingStars ? `${ratingStars} out of 5 selected.` : 'Choose a rating to submit.'}
            </p>
            <div className="field">
              <label htmlFor="rate-comment">Review note · optional</label>
              <textarea
                id="rate-comment"
                className="input"
                rows={2}
                maxLength={300}
                placeholder="Share quick feedback about timing or care…"
                value={ratingComment}
                onChange={(ev) => setRatingComment(ev.target.value)}
              />
            </div>
            {ratingError && (
              <p className="err-global" role="alert">
                {ratingError}
              </p>
            )}
            <div className="dlg-actions">
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => {
                  setRatingError(null);
                  setRatingTargetId(null);
                }}
              >
                Not now
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!ratingStars || submittingRating}
              >
                Submit rating
              </button>
            </div>
          </form>
        </dialog>
      )}

      {/* Report Issue Dialog */}
      {reportTargetId && (
        <dialog
          ref={reportDlgRef}
          id="dlg-report"
          aria-labelledby="drep-title"
          onCancel={(ev) => {
            ev.preventDefault();
            setReportTargetId(null);
          }}
        >
          <form className="dlg" onSubmit={handleSubmitReport}>
            <span className="kicker">Trust &amp; safety</span>
            <h2 id="drep-title">Report an issue with this errand</h2>
            <p>
              County operations review every report using your statement and any proof photos. Upheld reports remove Express access.
            </p>
            <div className="field">
              <label htmlFor="rep-reason">What went wrong?</label>
              <textarea
                id="rep-reason"
                className="input"
                rows={3}
                minLength={10}
                maxLength={500}
                placeholder="Describe what happened (10–500 characters)…"
                value={reportReason}
                onChange={(ev) => {
                  setReportReason(ev.target.value);
                  if (reportError) setReportError(null);
                }}
                required
              />
            </div>
            {reportError && (
              <p className="err-global" role="alert">
                {reportError}
              </p>
            )}
            <div className="dlg-actions">
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => {
                  setReportError(null);
                  setReportTargetId(null);
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-danger"
                disabled={submittingReport || reportReason.trim().length < 10}
              >
                Submit report
              </button>
            </div>
          </form>
        </dialog>
      )}

      {/* Customer Profile Photo Dialog */}
      {photoModalOpen && (
        <dialog
          ref={photoDlgRef}
          id="dlg-customer-photo"
          aria-labelledby="dcp-title"
          onCancel={(ev) => {
            ev.preventDefault();
            setPhotoModalOpen(false);
          }}
        >
          <div className="dlg">
            <span className="kicker">Your profile</span>
            <h2 id="dcp-title">Profile photo</h2>
            <p>
              Upload a square profile picture so runners recognize you during errands and chats.
            </p>
            <ProfilePhotoEditor
              name={user?.name || 'Customer'}
              avatarUrl={customerPhoto || null}
              hint="JPG, PNG, or WebP up to 5 MB."
              status={photoStatus}
              inputId="customer-photo-file"
              avatarId="customer-photo-preview"
              busy={photoBusy}
              onSelectFile={handleChooseCustomerPhoto}
              onRemove={handleRemoveCustomerPhoto}
            />
            <div className="dlg-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setPhotoModalOpen(false)}
              >
                Done
              </button>
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
};
