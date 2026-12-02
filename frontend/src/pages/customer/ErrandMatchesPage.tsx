import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Briefcase,
  MapPin,
  Clock,
  Zap,
  Star,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  Edit3,
  Calendar,
  HelpCircle,
  Users,
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { ProviderCardItem, ServiceType, Area, Urgency, AppError } from '../../types';
import { Avatar } from '../../components/common/Avatar';
import { Skeleton } from '../../components/common/Skeleton';
import { clock } from '../../services/clock';
import { useAppStore } from '../../store';
import { formatDisplayName } from '../../utils/formatters';

export const ErrandMatchesPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const service = (searchParams.get('service') as ServiceType) || 'Shopping';
  const area = (searchParams.get('area') as Area) || 'Nyeri CBD';
  const urgency = (searchParams.get('urgency') as Urgency) || 'standard';
  const scheduledFor = searchParams.get('scheduledFor');
  const description = searchParams.get('description') || '';
  const retryOf = searchParams.get('retryOf') || undefined;

  const [matches, setMatches] = useState<ProviderCardItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [selectingProviderId, setSelectingProviderId] = useState<string | null>(null);
  const [selectionError, setSelectionError] = useState<{ code?: string; message: string } | null>(null);

  // Subscribe to profiles changes so demo panel toggles update matches
  const profilesVersion = useAppStore((state) => state.profiles);

  const runMatching = useCallback(
    async (options?: { preserveSelectionError?: boolean; excludeProviderId?: string }) => {
      try {
        setIsLoading(true);
        setError(null);
        if (!options?.preserveSelectionError) {
          setSelectionError(null);
        }

        const results = await mockApi.matchProviders(
          {
            serviceType: service,
            area,
            urgency,
          },
          retryOf,
        );

        const filtered = options?.excludeProviderId
          ? results.filter((p) => p.userId !== options.excludeProviderId)
          : results;
        setMatches(filtered);
      } catch (err: unknown) {
        const appErr = err as AppError;
        setError(appErr.message || 'Failed to match providers.');
      } finally {
        setIsLoading(false);
      }
    },
    [service, area, urgency, retryOf],
  );

  useEffect(() => {
    runMatching();
  }, [runMatching, profilesVersion]);

  // Handle Provider Selection (T-3.6: Selection re-check & duplicate guard)
  const handleSelectProvider = async (providerId: string) => {
    try {
      setSelectingProviderId(providerId);
      setSelectionError(null);

      const errand = await mockApi.createErrand({
        providerId,
        serviceType: service,
        area,
        urgency,
        scheduledFor,
        description,
        retryOf: retryOf || null,
      });

      // Redirect to the newly created errand details page
      navigate(`/errands/${errand.id}`);
    } catch (err: unknown) {
      const appErr = err as AppError;
      if (appErr.code === 'PROVIDER_NO_LONGER_AVAILABLE') {
        setSelectionError({
          code: 'PROVIDER_NO_LONGER_AVAILABLE',
          message: 'This provider is no longer available.',
        });
        setMatches((prev) => prev.filter((p) => p.userId !== providerId));
        void runMatching({ preserveSelectionError: true, excludeProviderId: providerId });
      } else if (appErr.code === 'DUPLICATE_REQUEST') {
        setSelectionError({
          code: 'DUPLICATE_REQUEST',
          message:
            'You already have an identical pending request with this provider. Please check your existing errands.',
        });
      } else {
        setSelectionError({
          code: appErr.code,
          message: appErr.message || 'Failed to request provider. Please try again.',
        });
      }
    } finally {
      setSelectingProviderId(null);
    }
  };

  const handleEditDetails = () => {
    const params = new URLSearchParams(searchParams);
    navigate(`/errands/new?${params.toString()}`);
  };

  return (
    <div className="w-full max-w-6xl 2xl:max-w-7xl mx-auto py-2 sm:py-4">
      {/* Back button */}
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1F2937] hover:text-[#000000] transition-colors mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      {/* Errand Summary Header Card */}
      <div className="bg-white rounded-2xl border border-[#E6E7EB] p-5 sm:p-6 shadow-card mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-xs font-bold">
                <Briefcase className="w-3.5 h-3.5 text-[#047857]" />
                {service}
              </span>
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#F7F7F8] border border-[#E6E7EB] text-[#000000] text-xs font-semibold">
                <MapPin className="w-3.5 h-3.5 text-[#1F2937]" />
                {area}
              </span>
              {urgency === 'express' ? (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200 text-xs font-bold">
                  <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                  Express (30m)
                </span>
              ) : urgency === 'scheduled' ? (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-blue-50 text-blue-900 border border-blue-200 text-xs font-bold">
                  <Calendar className="w-3.5 h-3.5 text-blue-600" />
                  Scheduled ({scheduledFor ? clock.formatEAT(scheduledFor, 'd MMM, h:mm a') : 'Later'})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#F7F7F8] text-[#1F2937] text-xs font-semibold">
                  <Clock className="w-3.5 h-3.5 text-[#374151]" />
                  Standard
                </span>
              )}
            </div>
            <p className="text-sm text-[#000000] font-medium line-clamp-2 leading-relaxed">
              {description || 'No errand description provided.'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleEditDetails}
            className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#E6E7EB] hover:border-[#000000] hover:bg-[#F7F7F8] text-xs font-bold text-[#000000] rounded-xl transition-all self-start sm:self-auto shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit Errand Details
          </button>
        </div>
      </div>

      {/* Selection Error Alert (e.g. PROVIDER_NO_LONGER_AVAILABLE or DUPLICATE_REQUEST) */}
      {selectionError && (
        <div className="mb-6 p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
            <div className="text-sm font-medium">{selectionError.message}</div>
          </div>
          {selectionError.code === 'PROVIDER_NO_LONGER_AVAILABLE' && (
            <div className="flex flex-wrap items-center gap-2 shrink-0 pl-8 sm:pl-0">
              <button
                type="button"
                onClick={() => runMatching({ preserveSelectionError: false })}
                className="px-3.5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold transition-colors"
              >
                View Other Providers
              </button>
              <button
                type="button"
                onClick={handleEditDetails}
                className="px-3.5 py-2 rounded-lg bg-white border border-rose-300 hover:bg-rose-100 text-rose-900 text-xs font-bold transition-colors"
              >
                Edit Errand Details
              </button>
            </div>
          )}
        </div>
      )}

      {/* Page Title & Count */}
      <div className="mb-6">
        <h1 className="text-xl sm:text-2xl font-heading font-extrabold text-[#000000] tracking-tight">
          Matching Providers in {area}
        </h1>
        <p className="text-xs sm:text-sm text-[#1F2937] mt-1">
          Ranked by highest customer satisfaction ratings and completed errand track record.
        </p>
      </div>

      {/* Loading State */}
      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="bg-white rounded-2xl border border-[#ECEEF2] p-5 shadow-card space-y-3">
              <div className="flex items-center gap-4">
                <Skeleton className="w-12 h-12 rounded-full" />
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-5 w-1/3 rounded" />
                  <Skeleton className="h-3 w-1/4 rounded" />
                </div>
              </div>
              <Skeleton className="h-12 w-full rounded-xl" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="p-6 bg-rose-50 border border-rose-200 rounded-2xl text-center text-rose-800 space-y-3">
          <p className="text-sm font-semibold">{error}</p>
          <button
            onClick={() => handleEditDetails()}
            className="px-4 py-2 bg-rose-700 text-white text-xs font-bold rounded-lg"
          >
            Modify Errand
          </button>
        </div>
      ) : matches.length === 0 ? (
        /* Empty Results: Fallback Suggestions (SPEC Section 6 & 7) */
        <div className="bg-white rounded-2xl border border-[#E6E7EB] p-6 sm:p-8 shadow-card text-center space-y-6">
          <div className="w-14 h-14 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto">
            <HelpCircle className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-lg font-heading font-bold text-[#000000]">
              No matching providers available right now
            </h2>
            <p className="text-sm text-[#1F2937] max-w-md mx-auto mt-1.5 leading-relaxed">
              We couldn't find an active provider in <strong className="text-[#000000]">{area}</strong> for{' '}
              <strong className="text-[#000000]">{service}</strong> under {urgency} urgency.
            </p>
          </div>

          {/* 3 Fallback Suggestions */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-2xl mx-auto text-left pt-2">
            {/* Fallback 1: Try another area */}
            <div className="p-4 rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#000000] mb-1">
                  <MapPin className="w-4 h-4 text-[#047857]" />
                  1. Try Nearby Area
                </div>
                <p className="text-xs text-[#1F2937] leading-relaxed">
                  More providers operate in central hubs like Nyeri CBD.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const params = new URLSearchParams(searchParams);
                  params.set('area', 'Nyeri CBD');
                  navigate(`/errands/matches?${params.toString()}`);
                }}
                className="mt-3 text-xs font-bold text-[#047857] hover:underline flex items-center gap-1"
              >
                Match in Nyeri CBD <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {/* Fallback 2: Switch to Standard */}
            <div className="p-4 rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#000000] mb-1">
                  <Clock className="w-4 h-4 text-[#047857]" />
                  2. Use Standard Urgency
                </div>
                <p className="text-xs text-[#1F2937] leading-relaxed">
                  Express requires special eligibility. Standard has the widest provider coverage.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const params = new URLSearchParams(searchParams);
                  params.set('urgency', 'standard');
                  navigate(`/errands/matches?${params.toString()}`);
                }}
                className="mt-3 text-xs font-bold text-[#047857] hover:underline flex items-center gap-1"
              >
                Switch to Standard <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {/* Fallback 3: Browse all providers */}
            <div className="p-4 rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#000000] mb-1">
                  <Users className="w-4 h-4 text-[#047857]" />
                  3. Browse Directory
                </div>
                <p className="text-xs text-[#1F2937] leading-relaxed">
                  View full provider profiles across all areas and request one directly.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/providers')}
                className="mt-3 text-xs font-bold text-[#047857] hover:underline flex items-center gap-1"
              >
                Browse Providers <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Ranked Results List */
        <div className="space-y-4">
          {matches.map((provider, index) => {
            const isSelecting = selectingProviderId === provider.userId;
            const isExpressReady = provider.expressEligible && provider.acceptsExpress;

            return (
              <div
                key={provider.userId}
                className="bg-white rounded-2xl border border-[#E6E7EB] p-5 sm:p-6 shadow-card hover:shadow-card-hover transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-5"
              >
                <div className="flex items-start gap-4">
                  <Avatar name={formatDisplayName(provider.name)} size="md" />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46]">
                        #{index + 1} Best Match
                      </span>
                      <h3 className="text-base font-bold text-[#000000]">{formatDisplayName(provider.name)}</h3>
                      {provider.adminVerified && (
                        <span title="County Admin Verified" className="text-[#16A34A]">
                          <ShieldCheck className="w-4 h-4 text-[#16A34A] inline" />
                        </span>
                      )}
                      {isExpressReady && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 text-xs font-bold">
                          <Zap className="w-3 h-3 text-amber-500 fill-amber-500" />
                          Express Ready
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#1F2937] mt-1.5">
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#374151]" />
                        {provider.area}
                      </span>
                      <span>•</span>
                      <div className="flex items-center gap-1">
                        {provider.ratingCount > 0 ? (
                          <>
                            <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                            <span className="font-bold text-[#000000]">{(Number(provider.rating) || 0).toFixed(1)}</span>
                            <span>({provider.ratingCount})</span>
                          </>
                        ) : (
                          <span className="font-medium text-[#1F2937]">New Provider</span>
                        )}
                      </div>
                      <span>•</span>
                      <span>{provider.completedCount || 0} errands completed</span>
                    </div>
                  </div>
                </div>

                {/* Pricing & Selection Actions */}
                <div className="flex flex-col sm:items-end justify-between gap-3 shrink-0 pt-3 sm:pt-0 border-t sm:border-t-0 border-[#ECEEF2]">
                  <div>
                    <div className="text-xs text-[#1F2937] sm:text-right">Applicable Service Fee</div>
                    <div className="text-xl font-heading font-extrabold text-[#000000] sm:text-right">
                      KES {(Number(provider.applicableFee ?? (provider as unknown as { fee?: number }).fee ?? provider.price) || 0).toLocaleString()}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(`/providers/${provider.userId}`)}
                      className="px-3.5 py-2 border border-[#E6E7EB] hover:border-[#000000] hover:bg-[#F7F7F8] text-xs font-bold text-[#000000] rounded-xl transition-colors"
                    >
                      View Profile
                    </button>
                    <button
                      type="button"
                      disabled={isSelecting || selectingProviderId !== null}
                      onClick={() => handleSelectProvider(provider.userId)}
                      className="px-5 py-2 bg-[#000000] hover:bg-[#1F1F1F] text-white text-xs font-bold rounded-xl shadow-xs transition-all disabled:opacity-60 flex items-center gap-1.5"
                    >
                      {isSelecting ? (
                        <>
                          <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          Selecting...
                        </>
                      ) : (
                        <>
                          Select Provider <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
