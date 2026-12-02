import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Zap,
  Phone,
  MessageSquare,
  Lock,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Play,
  ExternalLink,
  Shield,
  Star,
  Check,
  X,
  Clock,
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { clock } from '../../services/clock';
import { useStore } from '../../store';
import { Errand, User, ProviderProfile } from '../../types';
import { ErrandStatusBar } from '../../components/common/ErrandStatusBar';
import { FallbackBanner } from '../../components/errands/FallbackBanner';
import { StatusChip } from '../../components/common/StatusChip';
import { Skeleton } from '../../components/common/Skeleton';
import { Toast } from '../../components/common/Toast';
import { ProofUpload } from '../../components/errands/ProofUpload';
import { ServiceCategoryIcon } from '../../components/common/ServiceCategoryIcon';
import { NotFoundPage } from '../NotFoundPage';
import { formatDisplayName } from '../../utils/formatters';

export const ErrandDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const currentSession = useStore((s) => s.currentSession);

  const [data, setData] = useState<{
    errand: Errand;
    customer: User;
    provider: User;
    providerProfile: ProviderProfile;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    id: string;
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  // Cancellation modal
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [isSubmittingCancel, setIsSubmittingCancel] = useState(false);

  // Provider complete modal
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [isSubmittingComplete, setIsSubmittingComplete] = useState(false);

  // Image full preview modal
  const [fullImagePreview, setFullImagePreview] = useState<string | null>(null);

  const loadData = useCallback(
    async (silent = false) => {
      if (!id) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      try {
        if (!silent) {
          setLoading(true);
          setError(null);
        }
        const res = await mockApi.getErrand(id);
        setData(res);
        setProofUrl(res.errand.proofUrl || null);
      } catch {
        // 404 or forbidden: do not reveal that errand exists to unauthorized users
        if (!silent) {
          setNotFound(true);
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [id],
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Keep active errands synced across sessions without forcing manual refresh
  const activeStatus = data?.errand.status;
  useEffect(() => {
    if (
      !activeStatus ||
      (activeStatus !== 'pending' &&
        activeStatus !== 'accepted' &&
        activeStatus !== 'in_progress' &&
        activeStatus !== 'completed')
    ) {
      return;
    }
    const syncSilent = () => {
      void loadData(true);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncSilent();
    };
    window.addEventListener('focus', syncSilent);
    document.addEventListener('visibilitychange', onVisibility);
    const interval = setInterval(syncSilent, 4000);

    return () => {
      window.removeEventListener('focus', syncSilent);
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(interval);
    };
  }, [activeStatus, loadData]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        <Skeleton className="h-10 w-48 rounded-xl" />
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (notFound || !data || !currentSession) {
    return <NotFoundPage />;
  }

  const { errand, customer, provider, providerProfile } = data;
  const isCustomer = currentSession.user.id === errand.customerId;
  const isProvider = currentSession.user.id === errand.providerId;
  const isAdmin = currentSession.user.role === 'admin';

  const backLink = isCustomer
    ? '/errands'
    : isProvider
      ? '/provider/requests'
      : '/admin/errands';

  // Handle Cancel Errand
  const handleConfirmCancel = async () => {
    try {
      setIsSubmittingCancel(true);
      setError(null);
      await mockApi.cancelErrand(errand.id);
      setToast({
        id: `t_${Date.now()}`,
        type: 'info',
        message: 'Errand request cancelled successfully.',
      });
      setShowCancelModal(false);
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to cancel errand.';
      setError(msg);
    } finally {
      setIsSubmittingCancel(false);
    }
  };

  // Provider: Start Errand
  const handleStartErrand = async () => {
    try {
      setError(null);
      await mockApi.updateErrandStatus(errand.id, 'start');
      setToast({
        id: `t_${Date.now()}`,
        type: 'success',
        message: 'Errand started! Mark it complete when finished.',
      });
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not start errand.';
      setError(msg);
    }
  };

  // Provider: Confirm Completed
  const handleConfirmComplete = async () => {
    try {
      setIsSubmittingComplete(true);
      setError(null);

      if (proofUrl && proofUrl !== errand.proofUrl) {
        await mockApi.attachProof(errand.id, proofUrl);
      }

      await mockApi.updateErrandStatus(errand.id, 'complete');
      setToast({
        id: `t_${Date.now()}`,
        type: 'success',
        message: 'Errand marked complete! Waiting for customer confirmation.',
      });
      setShowCompleteModal(false);
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to mark errand complete.';
      setError(msg);
    } finally {
      setIsSubmittingComplete(false);
    }
  };

  // Customer: Confirm Errand
  const handleConfirmErrand = async () => {
    try {
      setError(null);
      await mockApi.updateErrandStatus(errand.id, 'confirm');
      setToast({
        id: `t_${Date.now()}`,
        type: 'success',
        message: 'Errand confirmed! Please leave a review for your provider.',
      });
      await loadData();
      navigate(`/errands/${errand.id}/rate`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to confirm errand.';
      setError(msg);
    }
  };

  const isChatOpenStatus =
    errand.status === 'accepted' ||
    errand.status === 'in_progress' ||
    errand.status === 'completed' ||
    errand.status === 'confirmed';
  const isChatAvailable = !isAdmin && isChatOpenStatus;

  return (
    <div className="w-full max-w-5xl 2xl:max-w-6xl mx-auto py-2 sm:py-4">
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50">
          <Toast toast={toast} onDismiss={() => setToast(null)} />
        </div>
      )}

      {/* Back link */}
      <div className="mb-6 flex items-center justify-between">
        <Link
          to={backLink}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1F2937] hover:text-[#047857] transition"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to {isCustomer ? 'My Errands' : isProvider ? 'Requests' : 'All Errands'}</span>
        </Link>

        <div className="flex items-center gap-2">
          {isAdmin && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#000000] px-2.5 py-1 text-xs font-semibold text-[#FCD34D]">
              <Shield className="h-3.5 w-3.5 text-[#F59E0B]" />
              Admin View
            </span>
          )}
          <StatusChip status={errand.status} />
        </div>
      </div>

      {/* Error alert */}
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

      {/* Lifecycle Status Stepper */}
      <div className="mb-6">
        <ErrandStatusBar
          status={errand.status}
          autoConfirmed={errand.autoConfirmed}
        />
      </div>

      {/* Fallback Banner for customer if rejected or unresponsive */}
      {isCustomer && (
        <div className="mb-6">
          <FallbackBanner errand={errand} />
        </div>
      )}

      {/* Main Errand Card */}
      <div className="rounded-2xl border border-[#E6E7EB] bg-white p-6 shadow-xs">
        {/* Title & Metadata */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEEF2] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-semibold text-[#374151]">
                #{errand.id}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] px-2.5 py-1 text-xs font-bold text-[#065F46]">
                <ServiceCategoryIcon serviceType={errand.serviceType} className="w-3.5 h-3.5" />
                {errand.serviceType}
              </span>
              <span className="inline-flex items-center rounded-lg bg-[#F7F7F8] border border-[#E6E7EB] px-2.5 py-1 text-xs font-semibold text-[#000000]">
                {errand.area}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#1F2937]">
              Requested on {clock.formatEAT(errand.createdAt, 'EEEE, dd MMMM yyyy at h:mm a')}
            </p>
          </div>

          {/* Urgency Badge */}
          <div>
            {errand.urgency === 'express' && (
              <span className="inline-flex items-center gap-1 rounded-xl bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-900 border border-amber-300">
                <Zap className="h-4 w-4 fill-amber-500 text-amber-600" />
                Express (within 30m turnaround)
              </span>
            )}
            {errand.urgency === 'scheduled' && errand.scheduledFor && (
              <span className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 border border-indigo-200">
                <Calendar className="h-4 w-4 text-indigo-600" />
                Scheduled for {clock.formatEAT(errand.scheduledFor, 'dd MMM yyyy, h:mm a')}
              </span>
            )}
            {errand.urgency === 'standard' && (
              <span className="inline-flex items-center gap-1 rounded-xl bg-[#F7F7F8] border border-[#E6E7EB] px-3 py-1.5 text-xs font-semibold text-[#1F2937]">
                <Clock className="h-4 w-4 text-[#374151]" />
                Standard Turnaround
              </span>
            )}
          </div>
        </div>

        {/* Errand Description */}
        <div className="mt-5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#1F2937]">
            Errand Instructions & Task Details
          </h2>
          <div className="mt-2 rounded-xl bg-[#F7F7F8] p-4 border border-[#ECEEF2]">
            <p className="whitespace-pre-line text-sm text-[#000000] leading-relaxed">
              {errand.description}
            </p>
          </div>
        </div>

        {/* Financial Notice */}
        <div className="mt-6 rounded-2xl bg-[#ECFDF5] p-4 border border-[#A7F3D0] sm:p-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <span className="text-xs font-semibold text-[#065F46] uppercase tracking-wider">
                Errand Service Fee
              </span>
              <div className="text-2xl font-extrabold text-[#000000] sm:text-3xl">
                KES {errand.serviceFee}
              </div>
            </div>

            <div className="max-w-md text-xs text-[#065F46] leading-relaxed sm:text-right">
              <p className="font-semibold text-[#000000]">
                Labor & Delivery Fee Only
              </p>
              <p className="mt-0.5">
                Items bought or expenses incurred are settled directly with the provider
                using clear physical receipts.
              </p>
            </div>
          </div>

          {/* Admin breakdown */}
          {isAdmin && (
            <div className="mt-4 pt-4 border-t border-[#A7F3D0] grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-[#065F46]">Platform Commission (10%):</span>
                <span className="ml-1 font-bold text-[#000000]">
                  {errand.commissionAmount !== null && errand.commissionAmount !== undefined
                    ? `KES ${errand.commissionAmount}`
                    : 'Pending confirm'}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[#065F46]">Provider Net Earnings:</span>
                <span className="ml-1 font-bold text-[#000000]">
                  {errand.commissionAmount !== null && errand.commissionAmount !== undefined
                    ? `KES ${errand.serviceFee - errand.commissionAmount}`
                    : 'Pending confirm'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Completion Proof if attached */}
        {errand.proofUrl && (
          <div className="mt-6">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#1F2937] mb-2">
              Completion Proof / Receipt
            </h2>
            <div className="inline-block overflow-hidden rounded-2xl border border-[#E6E7EB] bg-[#F7F7F8] shadow-xs">
              <img
                src={errand.proofUrl}
                alt="Errand completion proof"
                className="max-h-64 object-cover cursor-pointer hover:opacity-95 transition"
                onClick={() => setFullImagePreview(errand.proofUrl)}
              />
              <div className="p-3 bg-white border-t border-[#ECEEF2] text-xs flex items-center justify-between">
                <span className="font-medium text-[#000000]">Verified photo uploaded by provider</span>
                <button
                  type="button"
                  onClick={() => setFullImagePreview(errand.proofUrl)}
                  className="font-semibold text-[#047857] hover:underline flex items-center gap-1"
                >
                  <span>View Full Photo</span>
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* People Involved Grid */}
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Customer Card */}
          <div className="rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] p-4">
            <span className="text-xs font-semibold text-[#374151] uppercase tracking-wider">
              Customer
            </span>
            <div className="mt-2 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#000000] font-bold text-[#86EFAC] text-sm">
                {customer.name.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <p className="font-semibold text-[#000000]">
                  {isAdmin ? customer.name : formatDisplayName(customer.name)}
                </p>
                <div className="flex items-center gap-1.5 text-xs text-[#1F2937] mt-0.5">
                  <Phone className="h-3 w-3 text-[#374151]" />
                  <a
                    href={`tel:${customer.phone}`}
                    className="hover:text-[#047857] hover:underline"
                  >
                    {customer.phone || 'No phone on file'}
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Provider Card */}
          <div className="rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] p-4">
            <span className="text-xs font-semibold text-[#374151] uppercase tracking-wider">
              Assigned Provider
            </span>
            <div className="mt-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0D0D0D] font-bold text-white text-sm">
                  {(provider?.name || 'PR').slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <Link
                    to={`/providers/${provider?.id || errand.providerId}`}
                    className="font-semibold text-[#000000] hover:text-[#047857] hover:underline"
                  >
                    {isAdmin
                      ? (provider?.name || 'Assigned Provider')
                      : (formatDisplayName(provider?.name) || 'Assigned Provider')}
                  </Link>
                  <div className="flex items-center gap-2 text-xs text-[#1F2937] mt-0.5">
                    <div className="flex items-center gap-1 text-amber-600 font-semibold">
                      <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                      <span>{(Number(providerProfile?.rating) || 0).toFixed(1)}</span>
                    </div>
                    <span>•</span>
                    <span>{providerProfile?.completedCount || 0} completed</span>
                  </div>
                </div>
              </div>

              {provider.phone && errand.status !== 'pending' && (
                <a
                  href={`tel:${provider.phone}`}
                  aria-label="Call provider"
                  className="rounded-xl border border-[#E6E7EB] bg-white p-2.5 text-[#000000] shadow-xs hover:bg-[#F7F7F8] hover:text-[#047857]"
                >
                  <Phone className="h-4 w-4" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Action Controls Bar */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#ECEEF2] pt-6">
          {/* Left: Chat Trigger if accepted */}
          <div>
            {isAdmin ? (
              <span className="text-xs text-[#1F2937] italic">
                Chat is private between the customer and provider.
              </span>
            ) : isChatAvailable ? (
              <div className="flex flex-col items-start gap-1">
                <button
                  type="button"
                  onClick={() => navigate(`/messages?errandId=${errand.id}`)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#000000] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#1F1F1F]"
                >
                  {errand.status === 'confirmed' ? (
                    <Lock className="h-4 w-4 text-[#86EFAC]" />
                  ) : (
                    <MessageSquare className="h-4 w-4 text-[#86EFAC]" />
                  )}
                  <span>
                    {errand.status === 'confirmed' ? 'View Read-Only Chat' : 'Open Errand Chat'}
                  </span>
                </button>
                {errand.status === 'confirmed' && (
                  <span className="text-[11px] font-medium text-[#1F2937]">
                    Messages remain saved as read-only after completion.
                  </span>
                )}
              </div>
            ) : errand.status === 'pending' ? (
              <span className="text-xs text-[#1F2937] italic">
                Chat opens once the provider accepts this request.
              </span>
            ) : (
              <span className="text-xs text-[#1F2937] italic">
                Chat is closed for this errand.
              </span>
            )}
          </div>

          {/* Right: State Action Buttons */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Customer: Cancel (pending or accepted) */}
            {isCustomer && (errand.status === 'pending' || errand.status === 'accepted') && (
              <button
                type="button"
                onClick={() => setShowCancelModal(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50"
              >
                <XCircle className="h-4 w-4" />
                <span>Cancel Errand</span>
              </button>
            )}

            {/* Customer: Confirm completion (if completed) */}
            {isCustomer && errand.status === 'completed' && (
              <div className="flex flex-col items-end gap-1">
                <button
                  type="button"
                  onClick={handleConfirmErrand}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#000000] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1F1F1F]"
                >
                  <CheckCircle2 className="h-4 w-4 text-[#86EFAC]" />
                  <span>Confirm Completion & Rate</span>
                </button>
                <span className="text-[11px] text-[#1F2937]">
                  Will auto-confirm 48h after completion if no action taken
                </span>
              </div>
            )}

            {/* Customer: Rate (if confirmed) */}
            {isCustomer && errand.status === 'confirmed' && (
              <Link
                to={`/errands/${errand.id}/rate`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#000000] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1F1F1F]"
              >
                <Star className="h-4 w-4 text-[#86EFAC]" />
                <span>Rate or Review Errand</span>
              </Link>
            )}

            {/* Provider: Start (if accepted) */}
            {isProvider && errand.status === 'accepted' && (
              <button
                type="button"
                onClick={handleStartErrand}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#000000] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1F1F1F]"
              >
                <Play className="h-4 w-4 text-[#86EFAC]" />
                <span>Start Errand</span>
              </button>
            )}

            {/* Provider: Mark Completed (if in_progress) */}
            {isProvider && errand.status === 'in_progress' && (
              <button
                type="button"
                onClick={() => setShowCompleteModal(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#000000] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1F1F1F]"
              >
                <CheckCircle2 className="h-4 w-4 text-[#86EFAC]" />
                <span>Mark Completed</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Cancel Modal Dialog */}
      {showCancelModal && (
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
              Are you sure you want to cancel this errand? The provider will be notified.
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                disabled={isSubmittingCancel}
                className="min-h-[44px] rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] px-4 py-2 text-sm font-semibold text-[#000000] hover:bg-[#E6E7EB]"
              >
                No, Keep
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

      {/* Provider: Mark Complete Modal */}
      {showCompleteModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#000000]/65 backdrop-blur-xs p-4 overflow-y-auto"
        >
          <div className="my-8 w-full max-w-lg rounded-2xl border border-[#E6E7EB] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#ECEEF2] pb-3">
              <h3 className="font-heading text-lg font-bold text-[#000000]">
                Mark Errand Completed
              </h3>
              <button
                type="button"
                onClick={() => setShowCompleteModal(false)}
                className="text-[#374151] hover:text-[#000000]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-3 text-sm text-[#1F2937]">
              Confirm that you have completed this errand task. You can optionally attach a
              photo of the receipt, package handover, or queue ticket.
            </p>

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
                onClick={() => setShowCompleteModal(false)}
                disabled={isSubmittingComplete}
                className="min-h-[44px] rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] px-4 py-2 text-sm font-semibold text-[#000000] hover:bg-[#E6E7EB]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmComplete}
                disabled={isSubmittingComplete}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#000000] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1F1F1F] disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                <span>
                  {isSubmittingComplete ? 'Completing...' : 'Confirm Completed'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Image Preview Modal */}
      {fullImagePreview && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setFullImagePreview(null)}
        >
          <div className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl bg-white p-2">
            <button
              type="button"
              onClick={() => setFullImagePreview(null)}
              className="absolute right-4 top-4 rounded-full bg-black/60 p-2 text-white hover:bg-black/80"
              aria-label="Close image preview"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={fullImagePreview}
              alt="Proof full view"
              className="max-h-[85vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
