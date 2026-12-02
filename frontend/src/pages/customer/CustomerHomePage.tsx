import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  PlusCircle,
  MapPin,
  Zap,
  ArrowRight,
  PackageOpen,
  Calendar,
  History,
  Star,
} from 'lucide-react';
import { useAppStore } from '../../store';
import { mockApi } from '../../services/mockApi';
import { StatusChip } from '../../components/common/StatusChip';
import { Avatar } from '../../components/common/Avatar';
import { FallbackBanner } from '../../components/errands/FallbackBanner';
import { clock } from '../../services/clock';
import { ServiceCategoryIcon } from '../../components/common/ServiceCategoryIcon';
import { formatDisplayName } from '../../utils/formatters';

export const CustomerHomePage: React.FC = () => {
  const navigate = useNavigate();
  const currentSession = useAppStore((state) => state.currentSession);
  const errands = useAppStore((state) => state.errands);
  const users = useAppStore((state) => state.users);
  const ratings = useAppStore((state) => state.ratings);

  const customerId = currentSession?.user?.id;
  const customerName = currentSession?.user?.name || 'Customer';

  useEffect(() => {
    mockApi.listMyErrands().catch(() => {});
  }, []);

  // Active errands for this customer (pending, accepted, in_progress, completed)
  const myActiveErrands = errands.filter(
    (e) =>
      e.customerId === customerId &&
      ['pending', 'accepted', 'in_progress', 'completed'].includes(e.status),
  );

  // Past / history errands for this customer (confirmed, cancelled, rejected)
  const myHistoryErrands = errands
    .filter(
      (e) =>
        e.customerId === customerId &&
        ['confirmed', 'cancelled', 'rejected'].includes(e.status),
    )
    .sort(
      (a, b) =>
        new Date(b.completedAt || b.createdAt).getTime() -
        new Date(a.completedAt || a.createdAt).getTime(),
    );

  return (
    <div className="w-full max-w-7xl 2xl:max-w-[1536px] mx-auto py-2 sm:py-4">
      {/* Top Greeting */}
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-heading font-extrabold text-black tracking-tight">
          Habari, {customerName}!
        </h1>
        <p className="text-sm sm:text-base text-[#1F2937] font-medium mt-1">
          What would you like to get done in Nyeri County today?
        </p>
      </div>

      {/* Two Big Action Cards (SPEC Section 7) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-10">
        {/* Browse Providers Card */}
        <button
          type="button"
          onClick={() => navigate('/providers')}
          className="p-6 sm:p-7 rounded-2xl bg-black text-white text-left border border-white/20 hover:border-white/50 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.75)] transition-all group relative overflow-hidden flex flex-col justify-between"
        >
          <div className="relative z-10">
            <div className="w-12 h-12 rounded-xl bg-[#141414] border border-white/25 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
              <Users className="w-6 h-6 text-[#86EFAC]" />
            </div>
            <h2 className="text-xl font-heading font-extrabold text-white tracking-tight">
              Browse Providers
            </h2>
            <p className="text-xs sm:text-sm text-gray-100 mt-1.5 leading-relaxed font-medium">
              Find verified runners and service workers filtered by service type and area across Nyeri.
            </p>
          </div>
          <div className="relative z-10 mt-6 pt-4 border-t border-white/20 flex items-center justify-between text-xs font-bold text-white">
            <span>Explore directory</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </div>
        </button>

        {/* Post an Errand Card */}
        <button
          type="button"
          onClick={() => navigate('/errands/new')}
          className="p-6 sm:p-7 rounded-2xl bg-white border-2 border-[#D4D7DD] hover:border-black text-left shadow-xs hover:shadow-md transition-all group relative overflow-hidden flex flex-col justify-between"
        >
          <div>
            <div className="w-12 h-12 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
              <PlusCircle className="w-6 h-6 text-[#047857]" />
            </div>
            <h2 className="text-xl font-heading font-extrabold text-black tracking-tight">
              Post an Errand
            </h2>
            <p className="text-xs sm:text-sm text-[#1F2937] mt-1.5 leading-relaxed font-medium">
              Describe what you need done and match instantly with top-rated available runners in your locality.
            </p>
          </div>
          <div className="mt-6 pt-4 border-t border-[#E5E7EB] flex items-center justify-between text-xs font-bold text-[#047857] group-hover:text-black">
            <span>Start an errand request</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </div>
        </button>
      </div>

      {/* Active Errands Section */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-heading font-bold text-[#000000]">
            Active Errands ({myActiveErrands.length})
          </h2>
          {myActiveErrands.length > 0 && (
            <button
              onClick={() => navigate('/errands')}
              className="text-xs font-semibold text-[#047857] hover:text-[#065F46] hover:underline"
            >
              View all errands
            </button>
          )}
        </div>

        {myActiveErrands.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-[#DCE0E6] p-8 sm:p-12 text-center space-y-3">
            <div className="w-12 h-12 bg-[#F7F7F8] text-[#374151] rounded-full flex items-center justify-center mx-auto">
              <PackageOpen className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-[#000000]">No active errands right now</h3>
            <p className="text-xs sm:text-sm text-[#1F2937] max-w-sm mx-auto">
              You do not have any pending or in-progress errands. Post an errand or browse providers to get started.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => navigate('/errands/new')}
                className="px-5 py-2.5 bg-[#000000] hover:bg-[#1F1F1F] text-white text-xs font-bold rounded-xl transition-all inline-flex items-center gap-2"
              >
                <PlusCircle className="w-4 h-4" />
                Post Your First Errand
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {myActiveErrands.map((errand) => {
              const providerUser = users.find((u) => u.id === errand.providerId);
              const providerName =
                providerUser?.name ||
                (errand as unknown as { provider?: { name: string } }).provider?.name ||
                'Assigned Provider';

              return (
                <div
                  key={errand.id}
                  className="bg-white rounded-2xl border border-[#E6E7EB] p-5 shadow-card hover:shadow-card-hover transition-all space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={formatDisplayName(providerName)} size="sm" />
                      <div>
                        <div className="text-sm font-bold text-[#000000] flex items-center gap-2">
                          <ServiceCategoryIcon serviceType={errand.serviceType} className="w-4 h-4 text-[#047857]" />
                          <span>{errand.serviceType}</span>
                          <span className="text-xs text-[#1F2937] font-medium">
                            with {formatDisplayName(providerName)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-[#1F2937] mt-0.5">
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            {errand.area}
                          </span>
                          <span>•</span>
                          <span>Fee: KES {errand.serviceFee.toLocaleString()}</span>
                          {errand.scheduledFor && (
                            <>
                              <span>•</span>
                              <span className="flex items-center gap-1 text-blue-700">
                                <Calendar className="w-3 h-3" />
                                {clock.formatEAT(errand.scheduledFor, 'd MMM, h:mm a')}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 self-start sm:self-auto">
                      {errand.urgency === 'express' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 text-xs font-bold">
                          <Zap className="w-3 h-3 text-amber-500 fill-amber-500" />
                          Express
                        </span>
                      )}
                      <StatusChip status={errand.status} />
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-[#000000] leading-relaxed line-clamp-2 bg-[#F7F7F8] p-3 rounded-xl border border-[#ECEEF2]">
                    {errand.description}
                  </p>

                  {/* Fallback Banner if unresponsive or rejected (T-3.7) */}
                  <FallbackBanner errand={errand} />

                  <div className="flex items-center justify-between pt-1 text-xs">
                    <span className="text-[#1F2937]">
                      Created: {clock.formatEAT(errand.createdAt, 'd MMM, h:mm a')}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate(`/errands/${errand.id}`)}
                      className="font-bold text-[#047857] hover:text-[#065F46] hover:underline flex items-center gap-1"
                    >
                      View Details <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Errand History Section */}
      <div className="mt-10">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-[#047857]" />
            <h2 className="text-lg font-heading font-bold text-[#000000]">
              Errand History ({myHistoryErrands.length})
            </h2>
          </div>
          {myHistoryErrands.length > 0 && (
            <button
              onClick={() => navigate('/errands')}
              className="text-xs font-semibold text-[#047857] hover:text-[#065F46] hover:underline flex items-center gap-1"
            >
              <span>View full history</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {myHistoryErrands.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-[#DCE0E6] p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-[#000000]">No errand history yet</p>
            <p className="text-xs text-[#1F2937] max-w-sm mx-auto">
              Completed, confirmed, and cancelled errands will appear here for quick review.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {myHistoryErrands.slice(0, 5).map((errand) => {
              const providerUser = users.find((u) => u.id === errand.providerId);
              const providerName =
                providerUser?.name ||
                (errand as unknown as { provider?: { name: string } }).provider?.name ||
                'Assigned Provider';
              const isRated = Boolean(errand.rating) || ratings.some((r) => r.errandId === errand.id);

              return (
                <div
                  key={errand.id}
                  className="bg-white rounded-2xl border border-[#E6E7EB] p-4 sm:p-5 shadow-xs hover:shadow-sm transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <Avatar name={formatDisplayName(providerName)} size="sm" />
                    <div>
                      <div className="text-sm font-bold text-[#000000] flex items-center gap-2 flex-wrap">
                        <ServiceCategoryIcon serviceType={errand.serviceType} className="w-4 h-4 text-[#047857]" />
                        <span>{errand.serviceType}</span>
                        <span className="text-xs text-[#1F2937] font-medium">
                          with {formatDisplayName(providerName)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-[#1F2937] mt-1 flex-wrap">
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {errand.area}
                        </span>
                        <span>•</span>
                        <span>Fee: KES {errand.serviceFee.toLocaleString()}</span>
                        <span>•</span>
                        <span>
                          {errand.status === 'confirmed' && errand.completedAt
                            ? `Completed ${clock.formatEAT(errand.completedAt, 'd MMM, yyyy')}`
                            : `Requested ${clock.formatEAT(errand.createdAt, 'd MMM, yyyy')}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-center shrink-0">
                    <StatusChip status={errand.status} size="sm" />

                    {errand.status === 'confirmed' && !isRated && (
                      <button
                        type="button"
                        onClick={() => navigate(`/errands/${errand.id}/rate`)}
                        className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold rounded-xl transition-colors inline-flex items-center gap-1 shadow-xs"
                      >
                        <Star className="w-3.5 h-3.5 fill-white" />
                        <span>Rate Provider</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => navigate(`/errands/${errand.id}`)}
                      className="px-3.5 py-1.5 border border-[#E6E7EB] hover:border-[#000000] hover:bg-[#F7F7F8] text-xs font-bold text-[#000000] rounded-xl transition-colors"
                    >
                      Details
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
