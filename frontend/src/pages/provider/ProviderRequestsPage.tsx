import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Inbox,
  Clock,
  Calendar,
  Zap,
  Phone,
  MessageSquare,
  Check,
  X,
  Play,
  CheckCircle2,
  AlertCircle,
  FileText,
  ExternalLink,
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { clock } from '../../services/clock';
import { useStore } from '../../store';
import { Errand, User } from '../../types';
import { strings } from '../../data/strings';
import { StatusChip } from '../../components/common/StatusChip';
import { EmptyState } from '../../components/common/EmptyState';
import { Skeleton } from '../../components/common/Skeleton';
import { Toast } from '../../components/common/Toast';
import { ProofUpload } from '../../components/errands/ProofUpload';
import { ServiceCategoryIcon } from '../../components/common/ServiceCategoryIcon';
import { formatDisplayName } from '../../utils/formatters';

type TabKey = 'pending' | 'active' | 'history';

export const ProviderRequestsPage: React.FC = () => {
  const navigate = useNavigate();
  const currentSession = useStore((s) => s.currentSession);
  const users = useStore((s) => s.users);

  const [errands, setErrands] = useState<Errand[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('pending');
  const [toast, setToast] = useState<{
    id: string;
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  // Complete modal state
  const [completingErrand, setCompletingErrand] = useState<Errand | null>(null);
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [isSubmittingCompletion, setIsSubmittingCompletion] = useState(false);

  // Reject confirmation state
  const [rejectingErrand, setRejectingErrand] = useState<Errand | null>(null);
  const [isSubmittingReject, setIsSubmittingReject] = useState(false);

  // Action in progress tracker
  const [actionInProgressId, setActionInProgressId] = useState<string | null>(null);

  const loadErrands = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await mockApi.listMyErrands();
      setErrands(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load errand requests.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadErrands();
  }, [loadErrands]);

  const customerMap = useMemo(() => {
    const map = new Map<string, User>();
    users.forEach((u) => map.set(u.id, u));
    return map;
  }, [users]);

  // Tab categorization
  const pendingErrands = useMemo(
    () => errands.filter((e) => e.status === 'pending'),
    [errands],
  );

  const activeErrands = useMemo(
    () => errands.filter((e) => e.status === 'accepted' || e.status === 'in_progress'),
    [errands],
  );

  const historyErrands = useMemo(
    () =>
      errands.filter(
        (e) =>
          e.status === 'completed' ||
          e.status === 'confirmed' ||
          e.status === 'rejected' ||
          e.status === 'cancelled',
      ),
    [errands],
  );

  const displayedErrands = useMemo(() => {
    switch (activeTab) {
      case 'pending':
        return pendingErrands;
      case 'active':
        return activeErrands;
      case 'history':
        return historyErrands;
    }
  }, [activeTab, pendingErrands, activeErrands, historyErrands]);

  // Handle Accept
  const handleAccept = async (errandId: string) => {
    try {
      setActionInProgressId(errandId);
      setError(null);
      await mockApi.updateErrandStatus(errandId, 'accept');
      setToast({
        id: `t_${Date.now()}`,
        type: 'success',
        message: 'Errand accepted! You can now chat and coordinate with the customer.',
      });
      await loadErrands();
      setActiveTab('active');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not accept request.';
      setError(msg);
    } finally {
      setActionInProgressId(null);
    }
  };

  // Handle Reject
  const handleConfirmReject = async () => {
    if (!rejectingErrand) return;
    try {
      setIsSubmittingReject(true);
      setError(null);
      await mockApi.updateErrandStatus(rejectingErrand.id, 'reject');
      setToast({
        id: `t_${Date.now()}`,
        type: 'info',
        message: 'Errand request declined. Customer has been notified.',
      });
      setRejectingErrand(null);
      await loadErrands();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not decline request.';
      setError(msg);
    } finally {
      setIsSubmittingReject(false);
    }
  };

  // Handle Start
  const handleStart = async (errandId: string) => {
    try {
      setActionInProgressId(errandId);
      setError(null);
      await mockApi.updateErrandStatus(errandId, 'start');
      setToast({
        id: `t_${Date.now()}`,
        type: 'success',
        message: 'Errand marked in progress.',
      });
      await loadErrands();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not start errand.';
      setError(msg);
    } finally {
      setActionInProgressId(null);
    }
  };

  // Handle Complete Submission
  const handleConfirmComplete = async () => {
    if (!completingErrand) return;
    try {
      setIsSubmittingCompletion(true);
      setError(null);

      // Attach proof if uploaded
      if (proofUrl) {
        await mockApi.attachProof(completingErrand.id, proofUrl);
      }

      await mockApi.updateErrandStatus(completingErrand.id, 'complete');
      setToast({
        id: `t_${Date.now()}`,
        type: 'success',
        message: 'Errand marked completed! Awaiting customer confirmation.',
      });
      setCompletingErrand(null);
      setProofUrl(null);
      await loadErrands();
      setActiveTab('history');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not mark errand completed.';
      setError(msg);
    } finally {
      setIsSubmittingCompletion(false);
    }
  };

  if (!currentSession || currentSession.user.role !== 'provider') {
    return null;
  }

  return (
    <div className="w-full max-w-7xl 2xl:max-w-[1536px] py-2 sm:py-4">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50">
          <Toast toast={toast} onDismiss={() => setToast(null)} />
        </div>
      )}

      {/* Page Header */}
      <div className="mb-6 flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <h1 className="font-heading text-2xl font-extrabold tracking-tight text-[#0F1115] sm:text-3xl">
            {strings.provider.requests.title}
          </h1>
          <p className="mt-1 text-sm text-[#595E68]">
            Review incoming requests from Nyeri customers and manage your ongoing errands.
          </p>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div className="flex-1">
            <p className="font-semibold">Action Failed</p>
            <p className="mt-0.5">{error}</p>
          </div>
          <button
            onClick={() => setError(null)}
            className="text-rose-600 hover:text-rose-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Segmented Tabs */}
      <div className="mb-6 flex overflow-x-auto rounded-2xl bg-[#E6E7EB]/70 border border-[#DCE0E6] p-1.5 gap-1">
        <button
          onClick={() => setActiveTab('pending')}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all ${activeTab === 'pending'
            ? 'bg-[#07080A] text-white shadow-sm'
            : 'text-[#595E68] hover:text-[#0F1115]'
            }`}
        >
          <Inbox className="h-4 w-4" />
          <span>New Requests</span>
          <span
            className={`ml-1.5 rounded-full px-2 py-0.5 text-xs font-bold ${activeTab === 'pending'
              ? 'bg-emerald-500/25 text-[#86EFAC]'
              : pendingErrands.length > 0
                ? 'bg-amber-100 text-amber-900'
                : 'bg-[#DCE0E6] text-[#595E68]'
              }`}
          >
            {pendingErrands.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('active')}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all ${activeTab === 'active'
            ? 'bg-[#07080A] text-white shadow-sm'
            : 'text-[#595E68] hover:text-[#0F1115]'
            }`}
        >
          <Clock className="h-4 w-4" />
          <span>Active Errands</span>
          <span
            className={`ml-1.5 rounded-full px-2 py-0.5 text-xs font-bold ${activeTab === 'active'
              ? 'bg-emerald-500/25 text-[#86EFAC]'
              : activeErrands.length > 0
                ? 'bg-[#ECFDF5] text-[#065F46]'
                : 'bg-[#DCE0E6] text-[#595E68]'
              }`}
          >
            {activeErrands.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('history')}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all ${activeTab === 'history'
            ? 'bg-[#07080A] text-white shadow-sm'
            : 'text-[#595E68] hover:text-[#0F1115]'
            }`}
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>Completed & History</span>
          <span
            className={`ml-1.5 rounded-full px-2 py-0.5 text-xs font-bold ${activeTab === 'history'
              ? 'bg-emerald-500/25 text-[#86EFAC]'
              : 'bg-[#DCE0E6] text-[#595E68]'
              }`}
          >
            {historyErrands.length}
          </span>
        </button>
      </div>

      {/* Content Area */}
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
        </div>
      ) : displayedErrands.length === 0 ? (
        <EmptyState
          icon={
            activeTab === 'pending' ? (
              <Inbox className="h-7 w-7" />
            ) : activeTab === 'active' ? (
              <Clock className="h-7 w-7" />
            ) : (
              <FileText className="h-7 w-7" />
            )
          }
          title={
            activeTab === 'pending'
              ? 'No new requests'
              : activeTab === 'active'
                ? 'No active errands'
                : 'No errand history'
          }
          description={
            activeTab === 'pending'
              ? 'You have no pending errand requests right now. Ensure your listing is marked available to appear in search results.'
              : activeTab === 'active'
                ? 'You do not have any errands in progress at the moment.'
                : 'Past, completed, or cancelled errands will appear here.'
          }
          actionText={
            activeTab === 'pending'
              ? 'Go to Dashboard'
              : activeTab === 'active'
                ? 'View Errand History'
                : 'View Active Errands'
          }
          onAction={
            activeTab === 'pending'
              ? () => navigate('/provider/dashboard')
              : activeTab === 'active'
                ? () => setActiveTab('history')
                : () => setActiveTab('active')
          }
        />
      ) : (
        <div className="space-y-4">
          {displayedErrands.map((errand) => {
            const customer = customerMap.get(errand.customerId);
            const isPending = errand.status === 'pending';
            const isAccepted = errand.status === 'accepted';
            const isInProgress = errand.status === 'in_progress';
            const isProcessingAction = actionInProgressId === errand.id;

            return (
              <div
                key={errand.id}
                className="overflow-hidden rounded-2xl border border-[#E6E7EB] bg-white p-5 shadow-xs transition hover:shadow-md sm:p-6"
              >
                {/* Header row: ID, Urgency, Service, Area, Status */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEEF2] pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-medium text-[#7D838D]">
                      #{errand.id.slice(-6)}
                    </span>

                    <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] px-2.5 py-1 text-xs font-semibold text-[#065F46]">
                      <ServiceCategoryIcon serviceType={errand.serviceType} className="w-3.5 h-3.5" />
                      {errand.serviceType}
                    </span>

                    <span className="inline-flex items-center rounded-full bg-[#F7F7F8] border border-[#E6E7EB] px-2.5 py-1 text-xs font-semibold text-[#0F1115]">
                      {errand.area}
                    </span>

                    {errand.urgency === 'express' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-900">
                        <Zap className="h-3.5 w-3.5 fill-amber-500 text-amber-600" />
                        Express (within 30m)
                      </span>
                    )}

                    {errand.urgency === 'scheduled' && errand.scheduledFor && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800">
                        <Calendar className="h-3.5 w-3.5 text-blue-600" />
                        Scheduled: {clock.formatEAT(errand.scheduledFor, 'dd MMM, h:mm a')}
                      </span>
                    )}
                  </div>

                  <StatusChip status={errand.status} />
                </div>

                {/* Body: Customer info & Errand details */}
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                  {/* Left 2 cols: Description & instructions */}
                  <div className="md:col-span-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7D838D]">
                      Errand Instructions
                    </h3>
                    <p className="mt-1 whitespace-pre-line text-sm text-[#0F1115]">
                      {errand.description}
                    </p>

                    {/* Customer contact info */}
                    <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-[#595E68]">
                      <div className="flex items-center gap-1.5 font-medium text-[#0F1115]">
                        <span>Client:</span>
                        <span className="font-semibold">{formatDisplayName(customer?.name) || 'Customer'}</span>
                      </div>

                      {customer?.phone && (
                        <a
                          href={`tel:${customer.phone}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#F7F7F8] border border-[#E6E7EB] px-2 py-1 text-[#0F1115] hover:bg-[#ECEEF2]"
                        >
                          <Phone className="h-3 w-3" />
                          <span>{customer.phone}</span>
                        </a>
                      )}

                      <span className="text-[#595E68]">
                        Requested: {clock.formatEAT(errand.createdAt, 'dd MMM, h:mm a')}
                      </span>
                    </div>

                    {/* Completion proof preview if attached */}
                    {errand.proofUrl && (
                      <div className="mt-3 flex items-center gap-3 rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] p-2.5">
                        <img
                          src={errand.proofUrl}
                          alt="Errand proof"
                          className="h-12 w-12 rounded-lg object-cover"
                        />
                        <div className="text-xs">
                          <p className="font-semibold text-[#0F1115]">
                            {strings.provider.requests.proofUploaded}
                          </p>
                          <p className="text-[#595E68]">Saved on record</p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right col: Fee and payout */}
                  <div className="flex flex-col justify-between rounded-xl bg-[#F7F7F8] p-4 border border-[#E6E7EB]">
                    <div>
                      <span className="text-xs font-medium text-[#595E68]">Errand Service Fee</span>
                      <div className="mt-1 text-2xl font-bold text-[#0F1115]">
                        KES {errand.serviceFee}
                      </div>
                      <p className="mt-1 text-xs text-[#595E68] leading-relaxed">
                        Collected directly from client upon completion. Labor fee only.
                      </p>
                    </div>

                    {/* Link to view details or chat if accepted */}
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => navigate(`/errands/${errand.id}`)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857] hover:text-[#065F46] hover:underline"
                      >
                        <span>View Details</span>
                        <ExternalLink className="h-3 w-3" />
                      </button>

                      {errand.status !== 'pending' &&
                        errand.status !== 'rejected' &&
                        errand.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => navigate(`/messages?errandId=${errand.id}`)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857] hover:text-[#065F46] hover:underline ml-auto"
                          >
                            <MessageSquare className="h-3 w-3" />
                            <span>{errand.status === 'confirmed' ? 'Read-Only Chat' : 'Chat'}</span>
                          </button>
                        )}
                    </div>
                  </div>
                </div>

                {/* Footer action bar */}
                {(isPending || isAccepted || isInProgress) && (
                  <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-[#ECEEF2] pt-4">
                    {/* Pending actions: Accept / Reject */}
                    {isPending && (
                      <>
                        <button
                          type="button"
                          onClick={() => setRejectingErrand(errand)}
                          disabled={isProcessingAction}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 focus:outline-none focus:ring-2 focus:ring-rose-500/20 disabled:opacity-50"
                        >
                          <X className="h-4 w-4" />
                          <span>{strings.provider.requests.rejectBtn}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleAccept(errand.id)}
                          disabled={isProcessingAction}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#07080A] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1F242D] focus:outline-none focus:ring-2 focus:ring-[#22C55E]/30 disabled:opacity-50"
                        >
                          <Check className="h-4 w-4" />
                          <span>
                            {isProcessingAction
                              ? 'Accepting...'
                              : strings.provider.requests.acceptBtn}
                          </span>
                        </button>
                      </>
                    )}

                    {/* Accepted actions: Start Errand */}
                    {isAccepted && (
                      <button
                        type="button"
                        onClick={() => handleStart(errand.id)}
                        disabled={isProcessingAction}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#07080A] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1F242D] focus:outline-none focus:ring-2 focus:ring-[#22C55E]/30 disabled:opacity-50"
                      >
                        <Play className="h-4 w-4" />
                        <span>
                          {isProcessingAction
                            ? 'Starting...'
                            : strings.provider.requests.startBtn}
                        </span>
                      </button>
                    )}

                    {/* In Progress actions: Mark Completed */}
                    {isInProgress && (
                      <button
                        type="button"
                        onClick={() => {
                          setCompletingErrand(errand);
                          setProofUrl(errand.proofUrl || null);
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#07080A] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1F242D] focus:outline-none focus:ring-2 focus:ring-[#22C55E]/30"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>{strings.provider.requests.completeBtn}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Reject Confirmation Modal */}
      {rejectingErrand && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07080A]/65 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#E6E7EB] p-6 shadow-xl">
            <h3 className="font-heading text-lg font-bold text-[#0F1115]">
              Decline Errand Request?
            </h3>
            <p className="mt-2 text-sm text-[#595E68]">
              Are you sure you want to decline this request for{' '}
              <span className="font-semibold text-[#0F1115]">
                {rejectingErrand.serviceType} in {rejectingErrand.area}
              </span>
              ? The customer will receive an instant notification and will be offered alternative
              providers.
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setRejectingErrand(null)}
                disabled={isSubmittingReject}
                className="min-h-[44px] rounded-full border border-[#E6E7EB] px-4 py-2 text-sm font-semibold text-[#595E68] hover:bg-[#F7F7F8]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                disabled={isSubmittingReject}
                className="min-h-[44px] rounded-full bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {isSubmittingReject ? 'Declining...' : 'Yes, Decline Request'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mark Completed Modal with Optional Proof Photo */}
      {completingErrand && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07080A]/65 backdrop-blur-xs p-4 overflow-y-auto"
        >
          <div className="my-8 w-full max-w-lg rounded-2xl bg-white border border-[#E6E7EB] p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#ECEEF2] pb-3">
              <h3 className="font-heading text-lg font-bold text-[#0F1115]">
                Mark Errand Completed
              </h3>
              <button
                type="button"
                onClick={() => {
                  setCompletingErrand(null);
                  setProofUrl(null);
                }}
                className="text-[#7D838D] hover:text-[#0F1115]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-3 text-sm text-[#595E68]">
              Confirm that you have finished the errand for{' '}
              <span className="font-semibold text-[#0F1115]">
                {completingErrand.serviceType}
              </span>
              . You can optionally attach a proof photo (such as a purchase receipt, queue number,
              or delivery handover).
            </p>

            {/* Proof Upload Component */}
            <div className="mt-4">
              <ProofUpload
                value={proofUrl}
                onChange={setProofUrl}
                label="Completion Proof / Receipt (Optional)"
                helperText="Upload receipt photo or delivery handover (JPG/PNG <= 2MB)"
              />
            </div>

            <div className="mt-6 flex justify-end gap-3 border-t border-[#ECEEF2] pt-4">
              <button
                type="button"
                onClick={() => {
                  setCompletingErrand(null);
                  setProofUrl(null);
                }}
                disabled={isSubmittingCompletion}
                className="min-h-[44px] rounded-full border border-[#E6E7EB] px-4 py-2 text-sm font-semibold text-[#595E68] hover:bg-[#F7F7F8]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmComplete}
                disabled={isSubmittingCompletion}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#07080A] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1F242D] disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {isSubmittingCompletion ? 'Completing...' : 'Confirm Completed'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
