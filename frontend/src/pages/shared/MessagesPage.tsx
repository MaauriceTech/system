import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Send,
  MessageSquare,
  Phone,
  ExternalLink,
  Lock,
  AlertCircle,
  X,
  ChevronLeft,
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { realtime } from '../../services/realtime';
import { clock } from '../../services/clock';
import { useStore } from '../../store';
import { Errand, Message, User } from '../../types';
import { StatusChip } from '../../components/common/StatusChip';
import { Skeleton } from '../../components/common/Skeleton';
import { Toast } from '../../components/common/Toast';
import { formatDisplayName } from '../../utils/formatters';

export const MessagesPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const errandIdParam = searchParams.get('errandId');

  const currentSession = useStore((s) => s.currentSession);
  const users = useStore((s) => s.users);
  const messagesStore = useStore((s) => s.messages);

  const [loading, setLoading] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [errands, setErrands] = useState<Errand[]>([]);
  const [selectedErrandId, setSelectedErrandId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [lastMessageByErrand, setLastMessageByErrand] = useState<Record<string, Message>>({});
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    id: string;
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  // Mobile conversation selector toggle
  const [showMobileList, setShowMobileList] = useState(true);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const selectedErrandIdRef = useRef<string | null>(null);
  selectedErrandIdRef.current = selectedErrandId;
  const messagesCacheRef = useRef<Map<string, Message[]>>(new Map());

  // Build quick user map
  const userMap = useMemo(() => {
    const map = new Map<string, User>();
    users.forEach((u) => map.set(u.id, u));
    return map;
  }, [users]);

  const currentUserId = currentSession?.user?.id;

  // Load user's conversations once per authenticated user (never show skeletons on conversation click)
  const loadConversations = useCallback(async () => {
    if (!currentUserId) return;
    try {
      setLoading(true);
      setError(null);
      const myErrands = await mockApi.listMyErrands();

      // Per Section 6: Chat opens when provider accepts. Exclude pending errands.
      const chatEligible = myErrands.filter((e) => e.status !== 'pending');

      // Sort newest errand first
      chatEligible.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );

      setErrands(chatEligible);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load conversations.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Sync URL query param / initial selection without re-fetching conversations
  useEffect(() => {
    if (errands.length === 0) return;
    if (errandIdParam && errands.some((e) => e.id === errandIdParam)) {
      if (selectedErrandIdRef.current !== errandIdParam) {
        selectedErrandIdRef.current = errandIdParam;
        setSelectedErrandId(errandIdParam);
        const cached = messagesCacheRef.current.get(errandIdParam);
        setMessages(cached || []);
        setLoadingMessages(!cached);
      }
      setShowMobileList(false);
    } else if (!selectedErrandIdRef.current) {
      const firstId = errands[0].id;
      selectedErrandIdRef.current = firstId;
      setSelectedErrandId(firstId);
      const cached = messagesCacheRef.current.get(firstId);
      setMessages(cached || []);
      setLoadingMessages(!cached);
    }
  }, [errandIdParam, errands]);

  // Selected Errand Object
  const selectedErrand = useMemo(
    () => errands.find((e) => e.id === selectedErrandId) || null,
    [errands, selectedErrandId],
  );

  // Other participant in the chat
  const otherParticipant = useMemo(() => {
    if (!selectedErrand || !currentSession) return null;
    const isCustomer = currentSession.user.id === selectedErrand.customerId;
    const otherId = isCustomer ? selectedErrand.providerId : selectedErrand.customerId;
    const fromMap = userMap.get(otherId);
    if (fromMap) return fromMap;

    const errandWithUsers = selectedErrand as unknown as {
      customer?: { id: string; name: string; phone?: string };
      provider?: { id: string; name: string; phone?: string };
    };
    const details = isCustomer ? errandWithUsers.provider : errandWithUsers.customer;
    return {
      id: otherId,
      name: details?.name || (isCustomer ? 'Provider' : 'Customer'),
      email: '',
      phone: details?.phone || '',
      role: isCustomer ? ('provider' as const) : ('customer' as const),
      status: 'active' as const,
      createdAt: selectedErrand.createdAt,
    };
  }, [selectedErrand, currentSession, userMap]);

  // Load messages for currently selected errand with cache & stale-request guard
  const loadMessages = useCallback(async (errandId: string, silent = false) => {
    if (!silent && !messagesCacheRef.current.has(errandId)) {
      setLoadingMessages(true);
    }
    try {
      const list = await mockApi.listMessages(errandId);
      messagesCacheRef.current.set(errandId, list);
      if (list.length > 0) {
        const last = list[list.length - 1]!;
        setLastMessageByErrand((prev) =>
          prev[errandId]?.id === last.id ? prev : { ...prev, [errandId]: last },
        );
      }
      if (selectedErrandIdRef.current !== errandId) {
        return;
      }
      setMessages((prev) => {
        if (
          prev.length === list.length &&
          prev.every((m, idx) => m.id === list[idx]?.id)
        ) {
          return prev;
        }
        return list;
      });
    } catch {
      // If error (e.g. party check failure), fallback to empty on initial load
      if (!silent && selectedErrandIdRef.current === errandId) {
        setMessages([]);
      }
    } finally {
      if (selectedErrandIdRef.current === errandId) {
        setLoadingMessages(false);
      }
    }
  }, []);

  useEffect(() => {
    if (selectedErrandId) {
      loadMessages(selectedErrandId);
    } else {
      setMessages([]);
      setLoadingMessages(false);
    }
  }, [selectedErrandId, loadMessages]);

  // Background cross-session sync (polling + window focus/visibility refresh)
  const selectedErrandStatus = selectedErrand?.status;
  useEffect(() => {
    if (!currentSession) return;
    const isActiveChat =
      Boolean(selectedErrandId) &&
      selectedErrandStatus !== 'confirmed' &&
      selectedErrandStatus !== 'rejected' &&
      selectedErrandStatus !== 'cancelled';

    const syncActive = async () => {
      if (selectedErrandId && isActiveChat) {
        await loadMessages(selectedErrandId, true);
      }
      try {
        const latest = await mockApi.listMyErrands();
        const chatEligible = latest
          .filter((e) => e.status !== 'pending')
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setErrands((prev) => {
          if (
            prev.length === chatEligible.length &&
            prev.every((e, i) => e.id === chatEligible[i]?.id && e.status === chatEligible[i]?.status)
          ) {
            return prev;
          }
          return chatEligible;
        });
      } catch {
        // ignore transient background refresh failure
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncActive();
      }
    };
    window.addEventListener('focus', syncActive);
    document.addEventListener('visibilitychange', onVisibility);
    const interval = setInterval(() => {
      void syncActive();
    }, 2500);

    return () => {
      window.removeEventListener('focus', syncActive);
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(interval);
    };
  }, [currentSession, selectedErrandId, selectedErrandStatus, loadMessages]);

  // Auto-scroll on messages update
  useEffect(() => {
    if (typeof messagesEndRef.current?.scrollIntoView === 'function') {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  // Realtime subscription
  useEffect(() => {
    const unsubMessage = realtime.subscribe('message:created', (data) => {
      const existingCached = messagesCacheRef.current.get(data.errandId) || [];
      if (!existingCached.some((m) => m.id === data.message.id)) {
        messagesCacheRef.current.set(data.errandId, [...existingCached, data.message]);
      }
      setLastMessageByErrand((prev) => ({ ...prev, [data.errandId]: data.message }));

      // Update active chat if matching
      if (data.errandId === selectedErrandId) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === data.message.id)) {
            return prev;
          }
          return [...prev, data.message];
        });
      }
    });

    const unsubErrand = realtime.subscribe('errand:updated', (data) => {
      setErrands((prev) =>
        prev.map((e) => (e.id === data.errandId ? { ...e, status: data.status } : e)),
      );
    });

    return () => {
      unsubMessage();
      unsubErrand();
    };
  }, [selectedErrandId]);

  // Handle selecting a conversation
  const handleSelectConversation = (errandId: string) => {
    selectedErrandIdRef.current = errandId;
    const cached = messagesCacheRef.current.get(errandId);
    setMessages(cached || []);
    setLoadingMessages(!cached);
    setSelectedErrandId(errandId);
    setSearchParams({ errandId });
    setShowMobileList(false);
    setError(null);
  };

  // Handle sending message
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedErrandId || !inputText.trim() || isSending) return;

    const trimmed = inputText.trim();
    if (trimmed.length > 1000) {
      setError('Message cannot exceed 1,000 characters.');
      return;
    }

    try {
      setIsSending(true);
      setError(null);
      const sentMsg = await mockApi.sendMessage(selectedErrandId, trimmed);
      setMessages((prev) => {
        const next = [...prev, sentMsg];
        messagesCacheRef.current.set(selectedErrandId, next);
        return next;
      });
      setLastMessageByErrand((prev) => ({ ...prev, [selectedErrandId]: sentMsg }));
      setInputText('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not send message.';
      setError(msg);
    } finally {
      setIsSending(false);
      inputRef.current?.focus();
    }
  };

  // Handle Enter to send (Shift+Enter for newline)
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  if (!currentSession || (currentSession.user.role !== 'customer' && currentSession.user.role !== 'provider')) {
    return null;
  }

  const isChatClosed =
    selectedErrand?.status === 'confirmed' ||
    selectedErrand?.status === 'rejected' ||
    selectedErrand?.status === 'cancelled';

  return (
    <div className="flex flex-1 min-h-0 flex-col h-full w-full font-sans overflow-hidden">
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-16 right-4 sm:bottom-6 sm:right-6 z-50">
          <Toast toast={toast} onDismiss={() => setToast(null)} />
        </div>
      )}

      {/* Main Two-Column Card Container: fills 100% of available height with zero window scroll */}
      <div className="flex flex-1 min-h-0 w-full overflow-hidden sm:rounded-2xl border-0 sm:border sm:border-[#E6E7EB] bg-white sm:shadow-xs">
        {/* Left Column: Conversations List */}
        <div
          className={`flex w-full flex-col border-r border-[#E6E7EB] bg-white md:bg-[#F7F7F8] md:w-80 lg:w-96 min-h-0 shrink-0 ${!showMobileList ? 'hidden md:flex' : 'flex'
            }`}
        >
          {/* List Header */}
          <div className="border-b border-white/15 p-3 sm:p-4 bg-black text-white flex items-center justify-between shrink-0">
            <div>
              <h1 className="text-sm sm:text-base font-bold text-white tracking-tight">
                Messages & Errand Chat
              </h1>
              <h2 className="text-[11px] font-bold text-gray-200 uppercase tracking-wider mt-0.5">
                Active Conversations ({errands.length})
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#141414] text-white border border-white/25">
              <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E] animate-pulse"></span>
              Live
            </span>
          </div>

          {/* Conversations Scroll Area */}
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#ECEEF2]">
            {loading ? (
              <div className="p-4 space-y-3">
                <Skeleton className="h-16 w-full rounded-2xl" />
                <Skeleton className="h-16 w-full rounded-2xl" />
                <Skeleton className="h-16 w-full rounded-2xl" />
              </div>
            ) : errands.length === 0 ? (
              <div className="p-8 text-center my-auto">
                <div className="w-14 h-14 mx-auto rounded-full bg-[#F7F7F8] flex items-center justify-center text-[#374151] mb-3">
                  <MessageSquare className="h-6 w-6" />
                </div>
                <p className="text-sm font-bold text-[#000000]">No active conversations</p>
                <p className="mt-1 text-xs text-[#1F2937] leading-relaxed max-w-xs mx-auto">
                  When a provider accepts your errand or you accept a request, chat opens here instantly.
                </p>
              </div>
            ) : (
              errands.map((errand) => {
                const isSelected = errand.id === selectedErrandId;
                const isCustomer = currentSession.user.id === errand.customerId;
                const otherId = isCustomer ? errand.providerId : errand.customerId;
                const errandWithUsers = errand as unknown as {
                  customer?: { id: string; name: string; phone?: string };
                  provider?: { id: string; name: string; phone?: string };
                };
                const details = isCustomer ? errandWithUsers.provider : errandWithUsers.customer;
                const otherName = userMap.get(otherId)?.name || details?.name || (isCustomer ? 'Provider' : 'Customer');

                const errandMsgs = messagesStore.filter((m) => m.errandId === errand.id);
                const lastMsg =
                  lastMessageByErrand[errand.id] ||
                  (errandMsgs.length > 0 ? errandMsgs[errandMsgs.length - 1] : null);

                return (
                  <button
                    key={errand.id}
                    type="button"
                    onClick={() => handleSelectConversation(errand.id)}
                    className={`w-full text-left px-3.5 py-3 transition-colors hover:bg-[#F7F7F8] active:bg-[#ECEEF2] focus:outline-none min-h-[64px] flex items-center gap-3 ${isSelected ? 'bg-[#ECFDF5] border-l-4 border-[#000000]' : 'bg-white'
                      }`}
                  >
                    <div className="relative shrink-0">
                      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#000000] text-xs font-bold text-[#86EFAC] shadow-xs">
                        {otherName.slice(0, 2).toUpperCase()}
                      </div>
                      <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#22C55E] border-2 border-white"></span>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <p className="truncate text-sm font-bold text-[#000000]">
                          {formatDisplayName(otherName)}
                        </p>
                        <span className="shrink-0 text-[10px] text-[#374151] font-medium">
                          {lastMsg
                            ? clock.formatEAT(lastMsg.sentAt, 'h:mm a')
                            : clock.formatEAT(errand.createdAt, 'dd MMM')}
                        </span>
                      </div>

                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#1F2937]">
                        <span className="font-semibold text-[#047857]">
                          {errand.serviceType}
                        </span>
                        <span>•</span>
                        <span className="text-[#374151] truncate">
                          #{errand.id.slice(-6)}
                        </span>
                        <span className="ml-auto shrink-0 scale-90 origin-right">
                          <StatusChip status={errand.status} />
                        </span>
                      </div>

                      <p className="mt-0.5 truncate text-xs text-[#1F2937] font-medium">
                        {lastMsg ? lastMsg.text : 'Tap to open chat'}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: WhatsApp-Style Chat Window */}
        <div
          className={`bg-[#F6F6F8] md:bg-white overflow-hidden ${showMobileList
            ? 'hidden md:flex md:flex-1 md:min-h-0 md:flex-col'
            : 'fixed inset-0 z-50 flex flex-col md:relative md:inset-auto md:z-auto md:flex-1 md:min-h-0'
            }`}
        >
          {selectedErrand && otherParticipant ? (
            <>
              {/* WhatsApp-Style Minimalist Chat Header */}
              <div className="flex items-center justify-between border-b border-[#E6E7EB] px-2 sm:px-6 py-2 sm:py-3 bg-white z-10 shrink-0 h-14 shadow-2xs">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  {/* WhatsApp Back Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileList(true);
                      setSearchParams({});
                    }}
                    className="flex items-center justify-center h-10 w-10 -ml-1 rounded-full text-[#000000] hover:bg-[#F7F7F8] active:bg-[#ECEEF2] transition-colors md:hidden shrink-0"
                    aria-label="Back to conversations"
                  >
                    <ChevronLeft className="h-6 w-6" />
                  </button>

                  <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full bg-[#000000] text-xs font-bold text-[#86EFAC] shadow-xs">
                    {otherParticipant.name.slice(0, 2).toUpperCase()}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <h2 className="text-sm font-bold text-[#000000] truncate max-w-[130px] xs:max-w-[180px] sm:max-w-none">
                        {formatDisplayName(otherParticipant.name)}
                      </h2>
                      <span className="hidden xs:inline-flex">
                        <StatusChip status={selectedErrand.status} />
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-[#1F2937] truncate">
                      <span className="font-semibold text-[#047857]">
                        {selectedErrand.serviceType}
                      </span>
                      <span>•</span>
                      <span className="truncate">{selectedErrand.area}</span>
                      <span className="xs:hidden">
                        • <StatusChip status={selectedErrand.status} />
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right side of header: Phone call & Errand Details */}
                <div className="flex items-center gap-1 shrink-0 ml-1">
                  {otherParticipant.phone && (
                    <a
                      href={`tel:${otherParticipant.phone}`}
                      className="h-9 w-9 rounded-full flex items-center justify-center text-[#000000] hover:text-[#047857] hover:bg-[#F7F7F8] active:bg-[#ECEEF2] transition-colors"
                      title={`Call ${otherParticipant.phone}`}
                      aria-label="Call phone number"
                    >
                      <Phone className="h-4 w-4 text-[#047857]" />
                    </a>
                  )}

                  <Link
                    to={`/errands/${selectedErrand.id}`}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] px-2 sm:px-3 py-1.5 text-xs font-semibold text-[#000000] hover:bg-[#ECEEF2] transition-colors"
                    title="View full errand details"
                  >
                    <span className="hidden sm:inline">Errand Details</span>
                    <span className="sm:hidden text-[11px]">Details</span>
                    <ExternalLink className="h-3 w-3 text-[#374151]" />
                  </Link>
                </div>
              </div>

              {/* Chat Closed Notice if confirmed, cancelled, or rejected */}
              {isChatClosed && (
                <div
                  className={`flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold border-b shrink-0 ${selectedErrand.status === 'confirmed'
                    ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                    : 'bg-rose-50 text-rose-800 border-rose-200'
                    }`}
                >
                  <Lock
                    className={`h-3.5 w-3.5 shrink-0 ${selectedErrand.status === 'confirmed' ? 'text-[#16A34A]' : 'text-rose-600'
                      }`}
                  />
                  <span className="text-center text-[11px] sm:text-xs">
                    {selectedErrand.status === 'confirmed'
                      ? 'This errand is completed & confirmed. Chat is archived.'
                      : `Chat is closed because this errand was ${selectedErrand.status}.`}
                  </span>
                  {selectedErrand.status === 'confirmed' && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#065F46] text-white shrink-0">
                      Read-Only
                    </span>
                  )}
                </div>
              )}

              {/* Error Alert */}
              {error && (
                <div className="flex items-center justify-between bg-rose-50 px-4 py-2 text-xs font-medium text-rose-800 border-b border-rose-200 shrink-0">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                    <span>{error}</span>
                  </div>
                  <button onClick={() => setError(null)} className="text-rose-600 hover:text-rose-800">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* Messages Scroll Area: Soft Stone Wallpaper (ONLY THIS SCROLLS) */}
              <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 space-y-2 bg-[#F6F6F8]">
                {/* Date separator pill */}
                <div className="text-center my-1">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-white shadow-2xs text-[#1F2937] border border-[#E6E7EB]">
                    {clock.formatEAT(selectedErrand.createdAt, 'EEEE, dd MMMM')}
                  </span>
                </div>

                {loadingMessages && messages.length === 0 ? (
                  <div className="space-y-3 py-4">
                    <Skeleton className="h-12 w-2/3 rounded-2xl" />
                    <Skeleton className="h-12 w-1/2 rounded-2xl ml-auto" />
                    <Skeleton className="h-12 w-3/5 rounded-2xl" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="my-auto py-12 text-center">
                    <div className="w-12 h-12 rounded-full bg-white border border-[#E6E7EB] shadow-2xs mx-auto flex items-center justify-center text-[#374151] mb-2">
                      <MessageSquare className="h-5 w-5" />
                    </div>
                    <p className="text-xs font-bold text-[#000000]">No messages yet</p>
                    <p className="mt-1 text-[11px] text-[#1F2937] max-w-xs mx-auto px-4">
                      {isChatClosed
                        ? 'No messages were sent during this errand.'
                        : 'Coordinate errand details, drop-off spots, or special requirements below.'}
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isOwn = msg.senderId === currentSession.user.id;

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[85%] sm:max-w-md px-3.5 py-2 text-[13px] sm:text-sm leading-relaxed shadow-2xs ${isOwn
                            ? 'bg-[#000000] text-white rounded-2xl rounded-tr-xs'
                            : 'bg-white text-[#000000] border border-[#E6E7EB] rounded-2xl rounded-tl-xs'
                            }`}
                        >
                          <p className="whitespace-pre-line break-words">{msg.text}</p>
                          <div
                            className={`flex items-center justify-end gap-1 mt-0.5 text-[10px] ${isOwn ? 'text-[#86EFAC]' : 'text-[#374151]'
                              }`}
                          >
                            <span>{clock.formatEAT(msg.sentAt, 'h:mm a')}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Input Bar (ALWAYS STATIC AT THE BOTTOM) */}
              <div className="border-t border-[#E6E7EB] p-2 sm:p-3 bg-white shrink-0 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
                {isChatClosed ? (
                  <div className="rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] py-2.5 px-3 text-center text-[11px] sm:text-xs text-[#1F2937] font-medium">
                    {selectedErrand.status === 'confirmed'
                      ? 'Messaging is disabled. Errand is completed and confirmed.'
                      : 'Messaging is disabled for this closed errand.'}
                  </div>
                ) : (
                  <form onSubmit={handleSendMessage} className="relative">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 bg-[#F7F7F8] rounded-full px-4 py-2 border border-[#E6E7EB] focus-within:border-[#047857] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#16A34A]/15 transition-all flex items-center">
                        <textarea
                          ref={inputRef}
                          value={inputText}
                          onChange={(e) => setInputText(e.target.value)}
                          onKeyDown={handleKeyDown}
                          placeholder="Type your message..."
                          rows={1}
                          maxLength={1000}
                          disabled={isSending}
                          className="w-full resize-none bg-transparent text-[13px] sm:text-sm text-[#000000] placeholder-[#374151] focus:outline-none disabled:opacity-50 max-h-20 leading-snug"
                        />
                        {inputText.length > 800 && (
                          <span className="ml-2 text-[10px] text-[#374151] font-mono shrink-0">
                            {inputText.length}/1000
                          </span>
                        )}
                      </div>

                      {/* Circular Send Button */}
                      <button
                        type="submit"
                        disabled={!inputText.trim() || isSending}
                        aria-label="Send message"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#000000] text-[#86EFAC] shadow-xs hover:bg-[#1F1F1F] active:scale-95 focus:outline-none disabled:opacity-40 transition-transform"
                      >
                        <Send className="h-4 w-4" />
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </>
          ) : (
            /* No conversation selected */
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center bg-[#F6F6F8]">
              <div className="w-14 h-14 rounded-full bg-white border border-[#E6E7EB] shadow-2xs flex items-center justify-center text-[#374151] mb-3">
                <MessageSquare className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold text-[#000000]">
                No conversation selected
              </h3>
              <p className="mt-1 text-xs text-[#1F2937] max-w-sm">
                Pick an ongoing errand from the list on the left to start messaging.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
