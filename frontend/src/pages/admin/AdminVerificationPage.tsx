import React, { useEffect, useState, useCallback } from 'react';
import {
  ShieldCheck,
  UserCheck,
  Check,
  X,
  Star,
  MapPin,
  Clock,
  RefreshCw,
  Phone,
  CheckCircle2,
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { clock } from '../../services/clock';
import { User, ProviderProfile, AppError } from '../../types';
import { EmptyState } from '../../components/common/EmptyState';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { Skeleton } from '../../components/common/Skeleton';
import { ServiceCategoryIcon } from '../../components/common/ServiceCategoryIcon';

interface VerificationRequestItem {
  provider: User;
  profile: ProviderProfile;
}

export const AdminVerificationPage: React.FC = () => {
  const [requests, setRequests] = useState<VerificationRequestItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reviewingItem, setReviewingItem] = useState<{
    item: VerificationRequestItem;
    outcome: 'approve' | 'decline';
  } | null>(null);

  const loadRequests = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await mockApi.listVerificationRequests();
      setRequests(data);
      setError(null);
    } catch (err) {
      const appErr = err as AppError;
      setError(appErr.message || 'Failed to load verification requests.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleConfirmReview = async () => {
    if (!reviewingItem) return;
    try {
      await mockApi.reviewVerification(
        reviewingItem.item.provider.id,
        reviewingItem.outcome,
      );
      setReviewingItem(null);
      loadRequests();
    } catch (err) {
      const appErr = err as AppError;
      alert(appErr.message || 'Failed to process verification.');
    }
  };

  return (
    <div className="space-y-6 w-full max-w-7xl 2xl:max-w-[1536px] pb-10">
      {/* Header */}
      <div className="bg-white rounded-3xl border border-[#E6E7EB] p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center font-bold">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-heading font-extrabold text-[#000000]">
                Express Verification Queue
              </h1>
              <p className="text-xs text-[#1F2937] mt-0.5">
                Review provider credentials and grant Express errand authorization
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="font-semibold text-[#1F2937]">
            Pending Requests:{' '}
            <span className="font-bold text-[#000000]">{requests.length}</span>
          </span>
          <button
            type="button"
            onClick={loadRequests}
            className="p-2 rounded-xl bg-[#F7F7F8] hover:bg-[#ECFDF5] text-[#000000] hover:text-[#047857] border border-[#E6E7EB] transition-colors"
            title="Refresh Queue"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Policy Explanation Banner */}
      <div className="bg-blue-50/60 border border-blue-200 rounded-2xl p-4 text-xs text-blue-900 flex items-start gap-3 shadow-xs">
        <UserCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold text-blue-950">Express Errand Verification Standards</p>
          <p className="mt-0.5 leading-relaxed">
            Approving a request sets <code className="bg-blue-100/70 px-1 rounded font-mono">adminVerified = true</code> and grants Express eligibility immediately, allowing the provider to accept urgent 30-minute errands. If a provider is later subject to an upheld customer complaint, Express eligibility is permanently revoked.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs flex items-center justify-between gap-3 shadow-xs">
          <span>{error}</span>
          <button
            type="button"
            onClick={loadRequests}
            className="px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold transition-colors shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Requests Queue List */}
      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} variant="rectangular" className="h-32 rounded-2xl" />
          ))}
        </div>
      ) : requests.length === 0 ? (
        <EmptyState
          title="Verification Queue Clean"
          description="There are currently no pending Express verification requests from providers in Nyeri County."
        />
      ) : (
        <div className="space-y-4">
          {requests.map(({ provider, profile }) => (
            <div
              key={provider.id}
              className="bg-white rounded-2xl border border-[#E6E7EB] p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-5"
            >
              {/* Provider Info */}
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#000000] text-[#86EFAC] font-heading font-bold text-base flex items-center justify-center">
                    {provider.name.charAt(0)}
                  </div>
                  <div>
                    <h3 className="font-heading font-bold text-base text-[#000000]">
                      {provider.name}
                    </h3>
                    <div className="flex items-center gap-3 text-xs text-[#1F2937] mt-0.5 flex-wrap">
                      <span className="flex items-center gap-1 font-semibold text-[#000000]">
                        <ServiceCategoryIcon serviceType={profile.serviceType} className="w-3.5 h-3.5 text-[#047857]" />
                        {profile.serviceType}
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#374151]" />
                        {profile.area}
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1 font-mono">
                        <Phone className="w-3 h-3 text-[#374151]" />
                        {provider.phone}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Performance stats row */}
                <div className="flex items-center gap-4 text-xs text-[#1F2937] bg-[#F7F7F8] px-3 py-2 rounded-xl border border-[#ECEEF2] flex-wrap">
                  <div className="flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                    <span className="font-bold text-[#000000]">{profile.rating.toFixed(1)}</span>
                    <span className="text-[#374151]">({profile.ratingCount} reviews)</span>
                  </div>
                  <span>•</span>
                  <div className="flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
                    <span>{profile.completedCount} completed errands</span>
                  </div>
                  <span>•</span>
                  <span>Fee: KES {profile.price}</span>
                  {profile.expressFee && <span>(Express: KES {profile.expressFee})</span>}
                  {profile.verificationRequestedAt && (
                    <>
                      <span>•</span>
                      <span className="flex items-center gap-1 text-[#374151]">
                        <Clock className="w-3 h-3" />
                        Requested: {clock.formatEAT(profile.verificationRequestedAt, 'd MMM, h:mm a')}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2.5 self-end lg:self-center shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setReviewingItem({
                      item: { provider, profile },
                      outcome: 'approve',
                    })
                  }
                  className="px-4 py-2 rounded-xl bg-[#000000] hover:bg-[#1F1F1F] text-white font-bold text-xs shadow-xs transition-colors flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4 text-[#86EFAC]" />
                  <span>Approve Express</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setReviewingItem({
                      item: { provider, profile },
                      outcome: 'decline',
                    })
                  }
                  className="px-4 py-2 rounded-xl bg-[#F7F7F8] hover:bg-[#E6E7EB] border border-[#E6E7EB] text-[#000000] font-bold text-xs transition-colors flex items-center gap-1.5"
                >
                  <X className="w-4 h-4" />
                  <span>Decline</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Review Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(reviewingItem)}
        title={
          reviewingItem?.outcome === 'approve'
            ? 'Approve Express Verification'
            : 'Decline Express Verification'
        }
        message={
          reviewingItem?.outcome === 'approve'
            ? `Grant Express verification to ${reviewingItem?.item.provider.name}? This will immediately unlock Express eligibility for this provider.`
            : `Decline Express verification for ${reviewingItem?.item.provider.name}? The request will be cleared without penalizing the provider.`
        }
        confirmLabel={
          reviewingItem?.outcome === 'approve'
            ? 'Approve Provider'
            : 'Decline Request'
        }
        cancelLabel="Cancel"
        isDestructive={reviewingItem?.outcome === 'decline'}
        onConfirm={handleConfirmReview}
        onCancel={() => setReviewingItem(null)}
      />
    </div>
  );
};

