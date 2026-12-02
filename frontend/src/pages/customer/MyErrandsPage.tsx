import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Package,
  Calendar,
  Zap,
  ArrowRight,
  Plus,
  RefreshCw,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Eye,
  X,
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { clock } from '../../services/clock';
import { useStore } from '../../store';
import { Errand, User } from '../../types';
import { StatusChip } from '../../components/common/StatusChip';
import { EmptyState } from '../../components/common/EmptyState';
import { Skeleton } from '../../components/common/Skeleton';
import { Toast } from '../../components/common/Toast';
import { ServiceCategoryIcon } from '../../components/common/ServiceCategoryIcon';
import { isErrandUnresponsive } from '../../services/rules/lifecycle';
import { formatDisplayName } from '../../utils/formatters';

type FilterTab = 'all' | 'active' | 'completed' | 'closed';

export const MyErrandsPage: React.FC = () => {
  const navigate = useNavigate();
  const currentSession = useStore((s) => s.currentSession);
  const users = useStore((s) => s.users);

  const [errands, setErrands] = useState<Errand[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [toast, setToast] = useState<{
    id: string;
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  // Cancellation modal state
  const [cancellingErrand, setCancellingErrand] = useState<Errand | null>(null);
  const [isSubmittingCancel, setIsSubmittingCancel] = useState(false);

  const loadErrands = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await mockApi.listMyErrands();
      // Sort newest first
      data.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      setErrands(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load your errands.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadErrands();
  }, [loadErrands]);

  const providerMap = useMemo(() => {
    const map = new Map<string, User>();
    users.forEach((u) => {
      if (u.role === 'provider') {
        map.set(u.id, u);
      }
    });
    return map;
  }, [users]);

  // Tab filtering
  const filteredErrands = useMemo(() => {
    switch (filterTab) {
      case 'active':
        return errands.filter(
          (e) => e.status === 'pending' || e.status === 'accepted' || e.status === 'in_progress',
        );
      case 'completed':
        return errands.filter((e) => e.status === 'completed' || e.status === 'confirmed');
      case 'closed':
        return errands.filter((e) => e.status === 'cancelled' || e.status === 'rejected');
      case 'all':
      default:
        return errands;
    }
  }, [errands, filterTab]);

  // Tab counts
  const counts = useMemo(
    () => ({
      all: errands.length,
      active: errands.filter(
        (e) => e.status === 'pending' || e.status === 'accepted' || e.status === 'in_progress',
      ).length,
      completed: errands.filter(
        (e) => e.status === 'completed' || e.status === 'confirmed',
      ).length,
      closed: errands.filter(
        (e) => e.status === 'cancelled' || e.status === 'rejected',
      ).length,
    }),
    [errands],
  );

  const handleConfirmCancel = async () => {
    if (!cancellingErrand) return;
    try {
      setIsSubmittingCancel(true);
      setError(null);
      await mockApi.cancelErrand(cancellingErrand.id);
      setToast({
        id: `t_${Date.now()}`,
        type: 'info',
        message: 'Errand request cancelled.',
      });
      setCancellingErrand(null);
      await loadErrands();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not cancel errand.';
      setError(msg);
    } finally {
      setIsSubmittingCancel(false);
    }
  };

  if (!currentSession || currentSession.user.role !== 'customer') {
    return null;
  }

  return (
    <div className="w-full max-w-7xl 2xl:max-w-[1536px] mx-auto py-2 sm:py-4">
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50">
          <Toast toast={toast} onDismiss={() => setToast(null)} />
        </div>
      )}

      {/* Header */}
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-[#000000] sm:text-3xl">
            My Errands
          </h1>
          <p className="mt-1 text-sm text-[#1F2937]">
            Track and manage all your errand requests in Nyeri County.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadErrands}
            disabled={loading}
            aria-label="Refresh errands"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E6E7EB] bg-white px-3.5 py-2 text-xs font-semibold text-[#000000] shadow-xs hover:bg-[#F7F7F8] focus:outline-none focus:ring-2 focus:ring-[#22C55E]/20 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <Link
            to="/errands/new"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#000000] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1F1F1F] focus:outline-none focus:ring-2 focus:ring-[#22C55E]/20"
          >
            <Plus className="h-4 w-4" />
            <span>Post an Errand</span>
          </Link>
        </div>
      </div>

      {/* Error alert */}
      {error && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div className="flex-1">
            <p className="font-semibold">Unable to load errands</p>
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

      {/* Filter Tabs */}
      <div className="mb-6 flex overflow-x-auto rounded-2xl bg-[#E6E7EB]/70 border border-[#DCE0E6] p-1.5">
        <button
          onClick={() => setFilterTab('all')}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition-all sm:text-sm ${filterTab === 'all'
            ? 'bg-[#000000] text-white shadow-sm'
            : 'text-[#1F2937] hover:text-[#000000]'
            }`}
        >
          <span>All Errands</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-bold ${filterTab === 'all'
              ? 'bg-white/20 text-white font-bold'
              : 'bg-[#DCE0E6] text-[#000000]'
              }`}
          >
            {counts.all}
          </span>
        </button>

        <button
          onClick={() => setFilterTab('active')}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition-all sm:text-sm ${filterTab === 'active'
            ? 'bg-[#000000] text-white shadow-sm'
            : 'text-[#1F2937] hover:text-[#000000]'
            }`}
        >
          <Clock className="h-3.5 w-3.5" />
          <span>Active</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-bold ${filterTab === 'active'
              ? 'bg-white/20 text-white font-bold'
              : counts.active > 0
                ? 'bg-amber-100 text-amber-900'
                : 'bg-[#DCE0E6] text-[#000000]'
              }`}
          >
            {counts.active}
          </span>
        </button>

        <button
          onClick={() => setFilterTab('completed')}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition-all sm:text-sm ${filterTab === 'completed'
            ? 'bg-[#000000] text-white shadow-sm'
            : 'text-[#1F2937] hover:text-[#000000]'
            }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>Completed</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-bold ${filterTab === 'completed'
              ? 'bg-white/20 text-white font-bold'
              : 'bg-[#DCE0E6] text-[#000000]'
              }`}
          >
            {counts.completed}
          </span>
        </button>

        <button
          onClick={() => setFilterTab('closed')}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition-all sm:text-sm ${filterTab === 'closed'
            ? 'bg-[#000000] text-white shadow-sm'
            : 'text-[#1F2937] hover:text-[#000000]'
            }`}
        >
          <XCircle className="h-3.5 w-3.5" />
          <span>Cancelled / Declined</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-bold ${filterTab === 'closed'
              ? 'bg-white/20 text-white font-bold'
              : 'bg-[#DCE0E6] text-[#000000]'
              }`}
          >
            {counts.closed}
          </span>
        </button>
      </div>

      {/* Errands list / table */}
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      ) : filteredErrands.length === 0 ? (
        <EmptyState
          icon={<Package className="h-8 w-8" />}
          title={
            filterTab === 'all'
              ? 'No errands found'
              : filterTab === 'active'
                ? 'No active errands'
                : filterTab === 'completed'
                  ? 'No completed errands yet'
                  : 'No cancelled errands'
          }
          description={
            filterTab === 'all'
              ? "You haven't posted any errands yet. Find a trusted local provider or post an errand to get started."
              : 'There are no errands matching the selected status filter.'
          }
          actionText={filterTab === 'all' ? 'Post an Errand' : 'View All Errands'}
          onAction={filterTab === 'all' ? () => navigate('/errands/new') : () => setFilterTab('all')}
        />
      ) : (
        <div className="space-y-4">
          {filteredErrands.map((errand) => {
            const provider = providerMap.get(errand.providerId);
            const isPending = errand.status === 'pending';
            const isAccepted = errand.status === 'accepted';
            const isCompleted = errand.status === 'completed';
            const isRejected = errand.status === 'rejected';
            const unresponsive = isErrandUnresponsive(errand, clock.now());

            return (
              <div
                key={errand.id}
                className="overflow-hidden rounded-2xl border border-[#E6E7EB] bg-white p-5 shadow-xs transition hover:shadow-md sm:p-6"
              >
                {/* Top header row */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEEF2] pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-medium text-[#374151]">
                      #{errand.id.slice(-6)}
                    </span>

                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] px-2.5 py-1 text-xs font-semibold text-[#065F46]">
                      <ServiceCategoryIcon serviceType={errand.serviceType} className="w-3.5 h-3.5" />
                      {errand.serviceType}
                    </span>

                    <span className="inline-flex items-center rounded-lg bg-[#F7F7F8] border border-[#E6E7EB] px-2.5 py-1 text-xs font-semibold text-[#000000]">
                      {errand.area}
                    </span>

                    {errand.urgency === 'express' && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-900">
                        <Zap className="h-3.5 w-3.5 fill-amber-500 text-amber-600" />
                        Express
                      </span>
                    )}

                    {errand.urgency === 'scheduled' && errand.scheduledFor && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-800">
                        <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                        {clock.formatEAT(errand.scheduledFor, 'dd MMM, h:mm a')}
                      </span>
                    )}
                  </div>

                  <StatusChip status={errand.status} />
                </div>

                {/* Content grid */}
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-4">
                  <div className="md:col-span-3">
                    <p className="line-clamp-2 text-sm text-[#000000]">
                      {errand.description}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-[#1F2937]">
                      <div>
                        <span>Provider:{' '}</span>
                        <Link
                          to={`/providers/${errand.providerId}`}
                          className="font-semibold text-[#000000] hover:text-[#047857] hover:underline"
                        >
                          {formatDisplayName(
                            provider?.name ||
                            (errand as unknown as { provider?: { name: string } }).provider?.name,
                          ) || 'Assigned Provider'}
                        </Link>
                      </div>

                      <span>
                        Posted: {clock.formatEAT(errand.createdAt, 'dd MMM yyyy, h:mm a')}
                      </span>
                    </div>

                    {/* Unresponsive / Rejected notice */}
                    {(isRejected || unresponsive) && (
                      <div className="mt-3 flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 border border-amber-200">
                        <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                        <span>
                          {isRejected
                            ? 'Provider was unable to take this request.'
                            : 'Provider has not responded within the standard turnaround limit.'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Fee & primary action */}
                  <div className="flex flex-col justify-between rounded-xl bg-[#F7F7F8] p-4 border border-[#ECEEF2] text-right md:items-end">
                    <div>
                      <span className="text-xs text-[#1F2937]">Service Fee</span>
                      <div className="text-xl font-bold text-[#000000]">
                        KES {errand.serviceFee}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => navigate(`/errands/${errand.id}`)}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#E6E7EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#000000] shadow-xs hover:border-[#000000] hover:bg-[#F7F7F8]"
                      >
                        <Eye className="h-3.5 w-3.5 text-[#1F2937]" />
                        <span>View</span>
                      </button>

                      {/* If completed, prompt confirm & rate */}
                      {isCompleted && (
                        <button
                          type="button"
                          onClick={() => navigate(`/errands/${errand.id}/rate`)}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#000000] px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-[#1F1F1F]"
                        >
                          <span>Confirm & Rate</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}

                      {/* If rejected or unresponsive, show Re-match */}
                      {(isRejected || unresponsive) && (
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              `/errands/matches?service=${encodeURIComponent(
                                errand.serviceType,
                              )}&area=${encodeURIComponent(
                                errand.area,
                              )}&urgency=${errand.urgency}${errand.scheduledFor
                                ? `&scheduledFor=${encodeURIComponent(errand.scheduledFor)}`
                                : ''
                              }&description=${encodeURIComponent(
                                errand.description,
                              )}&retryOf=${errand.id}`,
                            )
                          }
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-amber-700"
                        >
                          <span>Re-match</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}

                      {/* Cancel allowed if pending or accepted */}
                      {(isPending || isAccepted) && (
                        <button
                          type="button"
                          onClick={() => setCancellingErrand(errand)}
                          className="inline-flex min-h-[40px] items-center rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Cancel Errand Confirmation Dialog */}
      {cancellingErrand && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#000000]/65 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E6E7EB] bg-white p-6 shadow-xl">
            <h3 className="font-heading text-lg font-bold text-[#000000]">
              Cancel Errand Request?
            </h3>
            <p className="mt-2 text-sm text-[#1F2937]">
              Are you sure you want to cancel this request for{' '}
              <span className="font-semibold text-[#000000]">
                {cancellingErrand.serviceType}
              </span>
              ? Your provider will be notified.
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setCancellingErrand(null)}
                disabled={isSubmittingCancel}
                className="min-h-[44px] rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] px-4 py-2 text-sm font-semibold text-[#000000] hover:bg-[#E6E7EB]"
              >
                No, Keep Errand
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                disabled={isSubmittingCancel}
                className="min-h-[44px] rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {isSubmittingCancel ? 'Cancelling...' : 'Yes, Cancel Errand'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

