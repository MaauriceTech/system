import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  MapPin,
  Zap,
  ShieldCheck,
  Clock,
  MessageSquare,
  Phone,
  ArrowRight,
  Star,
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { ProviderProfile, User } from '../../types';
import { Avatar } from '../../components/common/Avatar';
import { RatingStars } from '../../components/common/RatingStars';
import { Skeleton } from '../../components/common/Skeleton';
import { EmptyState } from '../../components/common/EmptyState';
import { clock } from '../../services/clock';
import { ServiceCategoryIcon } from '../../components/common/ServiceCategoryIcon';
import { useAppStore } from '../../store';
import { formatDisplayName } from '../../utils/formatters';

interface ReviewItem {
  rating: number;
  comment: string | null;
  customerName: string;
  createdAt: string;
}

export const ProviderProfilePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [providerUser, setProviderUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Re-fetch if store profiles change
  const storeProfiles = useAppStore((state) => state.profiles);

  useEffect(() => {
    if (!id) return;
    let isMounted = true;

    const loadProfile = async () => {
      try {
        setIsLoading(true);
        setError(null);
        const data = await mockApi.getProvider(id);
        if (isMounted) {
          setProviderUser(data.user);
          setProfile(data.profile);
          setReviews(data.reviews);
        }
      } catch (err: unknown) {
        if (isMounted) {
          const message = err instanceof Error ? err.message : 'Provider profile could not be loaded.';
          setError(message);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadProfile();
    return () => {
      isMounted = false;
    };
  }, [id, storeProfiles]);

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <Skeleton className="h-6 w-32 rounded" />
        <div className="bg-white rounded-2xl p-6 border border-slate-100 space-y-4">
          <div className="flex items-center gap-4">
            <Skeleton className="w-16 h-16 rounded-full" />
            <div className="space-y-2 flex-1">
              <Skeleton className="h-6 w-1/3 rounded" />
              <Skeleton className="h-4 w-1/4 rounded" />
            </div>
          </div>
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !providerUser || !profile) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <button
          onClick={() => navigate('/providers')}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#047857] hover:underline mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to all providers
        </button>
        <EmptyState
          title="Provider Not Found"
          description={error || 'The requested service provider could not be found or has been removed.'}
          actionText="Browse Available Providers"
          onAction={() => navigate('/providers')}
        />
      </div>
    );
  }

  const isExpressActive = profile.expressEligible && profile.acceptsExpress;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
      {/* Back to Browse Navigation */}
      <button
        type="button"
        onClick={() => navigate('/providers')}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1F2937] hover:text-[#000000] transition-colors mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to all providers
      </button>

      {/* Main Profile Header Card */}
      <div className="bg-white rounded-2xl border border-[#E6E7EB] p-6 sm:p-8 shadow-card mb-8">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
          <div className="flex items-start gap-4">
            <Avatar name={formatDisplayName(providerUser.name)} size="lg" />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-heading font-extrabold text-[#000000]">
                  {formatDisplayName(providerUser.name)}
                </h1>
                {profile.adminVerified && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0] text-xs font-bold">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" />
                    Verified Provider
                  </span>
                )}
                {isExpressActive && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 text-xs font-bold">
                    <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                    Express Active
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-[#1F2937] mt-2">
                <span className="flex items-center gap-1.5">
                  <ServiceCategoryIcon serviceType={profile.serviceType} className="w-4 h-4 text-[#047857]" />
                  {profile.serviceType}
                </span>
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#374151]" />
                  {profile.area}
                </span>
                <span className="flex items-center gap-1.5 text-[#1F2937]">
                  <Phone className="w-3.5 h-3.5" />
                  {providerUser.phone || 'Phone verified'}
                </span>
              </div>
            </div>
          </div>

          {/* Primary CTA */}
          <button
            type="button"
            onClick={() => navigate(`/errands/new?providerId=${providerUser.id}`)}
            className="w-full sm:w-auto px-6 py-3 bg-[#000000] hover:bg-[#1F1F1F] text-white text-sm font-bold rounded-xl shadow-sm hover:shadow transition-all flex items-center justify-center gap-2 shrink-0"
          >
            Request This Provider
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mt-6 pt-6 border-t border-[#ECEEF2]">
          <div className="p-3.5 bg-[#F7F7F8] rounded-xl border border-[#ECEEF2]">
            <div className="text-xs text-[#1F2937]">Overall Rating</div>
            <div className="flex items-center gap-1.5 mt-1">
              <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
              <span className="text-base font-bold text-[#000000]">
                {profile.ratingCount > 0 ? profile.rating.toFixed(1) : 'New'}
              </span>
              {profile.ratingCount > 0 && (
                <span className="text-xs text-[#1F2937]">({profile.ratingCount})</span>
              )}
            </div>
          </div>

          <div className="p-3.5 bg-[#F7F7F8] rounded-xl border border-[#ECEEF2]">
            <div className="text-xs text-[#1F2937]">Completed Errands</div>
            <div className="text-base font-bold text-[#000000] mt-1">
              {profile.completedCount} errand{profile.completedCount === 1 ? '' : 's'}
            </div>
          </div>

          <div className="p-3.5 bg-[#F7F7F8] rounded-xl border border-[#ECEEF2]">
            <div className="text-xs text-[#1F2937]">Standard Fee</div>
            <div className="text-base font-bold text-[#000000] mt-1">
              KES {profile.price.toLocaleString()}
            </div>
          </div>

          <div className="p-3.5 bg-[#F7F7F8] rounded-xl border border-[#ECEEF2]">
            <div className="text-xs text-[#1F2937]">Express Fee</div>
            <div className="text-base font-bold text-[#000000] mt-1">
              {profile.expressFee
                ? `KES ${profile.expressFee.toLocaleString()}`
                : isExpressActive
                  ? `KES ${profile.price.toLocaleString()}`
                  : 'Not enabled'}
            </div>
          </div>
        </div>

        {/* Express Status Banner */}
        {isExpressActive ? (
          <div className="mt-6 p-4 rounded-xl bg-amber-50/70 border border-amber-200/80 flex items-start gap-3">
            <Zap className="w-5 h-5 text-amber-500 fill-amber-500 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-950 leading-relaxed">
              <strong className="font-bold">Express Errand Ready:</strong> This provider is eligible and
              actively accepting urgent errands with an express response guarantee (under 30 minutes).
            </div>
          </div>
        ) : (
          <div className="mt-6 p-4 rounded-xl bg-[#F7F7F8] border border-[#E6E7EB] flex items-start gap-3">
            <Clock className="w-5 h-5 text-[#374151] shrink-0 mt-0.5" />
            <div className="text-xs text-[#1F2937] leading-relaxed">
              <strong className="font-semibold text-[#000000]">Standard & Scheduled Errands:</strong> Available
              for planned deliveries, shopping, and regular appointments with a standard 12-hour response window.
            </div>
          </div>
        )}

        {/* Payment and Direct Settlement Explanation */}
        <div className="mt-4 p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] leading-relaxed space-y-1">
          <p className="font-bold text-[#065F46]">Direct Settlement Policy:</p>
          <p>
            • The service fee is paid directly to {formatDisplayName(providerUser.name)} via cash or M-Pesa once the errand is confirmed.
          </p>
          <p>
            • Any purchase costs (groceries, pharmaceuticals, store items) are paid directly at the shop or reimbursed with valid receipts.
          </p>
        </div>
      </div>

      {/* Customer Reviews & Feedback Section */}
      <div className="bg-white rounded-2xl border border-[#E6E7EB] p-6 sm:p-8 shadow-card">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-[#047857]" />
            <h2 className="text-lg font-heading font-bold text-[#000000]">
              Customer Reviews ({reviews.length})
            </h2>
          </div>
          {profile.ratingCount > 0 && (
            <div className="flex items-center gap-1.5 text-sm font-bold text-[#000000]">
              <RatingStars score={Math.round(profile.rating)} size="sm" />
              <span>{profile.rating.toFixed(1)} out of 5</span>
            </div>
          )}
        </div>

        {reviews.length === 0 ? (
          <div className="text-center py-10 px-4 rounded-xl bg-[#F7F7F8] border border-dashed border-[#DCE0E6]">
            <p className="text-sm font-medium text-[#000000]">No reviews yet</p>
            <p className="text-xs text-[#1F2937] mt-1">
              Be the first to review this provider after completing an errand.
            </p>
          </div>
        ) : (
          <div className="space-y-4 divide-y divide-[#ECEEF2]">
            {reviews.map((rev, index) => (
              <div key={index} className={index > 0 ? 'pt-4' : ''}>
                <div className="flex items-center justify-between gap-3 mb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-[#000000]">{formatDisplayName(rev.customerName)}</span>
                    <span className="text-xs text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 rounded-full font-medium">
                      Verified Errand
                    </span>
                  </div>
                  <span className="text-xs text-[#1F2937]">
                    {clock.formatEAT(rev.createdAt, 'd MMM yyyy, h:mm a')}
                  </span>
                </div>
                <div className="mb-2">
                  <RatingStars score={rev.rating} size="sm" />
                </div>
                {rev.comment ? (
                  <p className="text-sm text-[#000000] leading-relaxed">{rev.comment}</p>
                ) : (
                  <p className="text-xs italic text-[#1F2937]">No written feedback provided.</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
