import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Zap,
  ShieldCheck,
  MapPin,
  Briefcase,
  SlidersHorizontal,
  PlusCircle,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { ProviderCardItem, ServiceType, Area } from '../../types';
import { SERVICE_TYPES, AREAS } from '../../data/constants';
import { Avatar } from '../../components/common/Avatar';
import { RatingStars } from '../../components/common/RatingStars';
import { EmptyState } from '../../components/common/EmptyState';
import { Skeleton } from '../../components/common/Skeleton';
import { ServiceCategoryIcon } from '../../components/common/ServiceCategoryIcon';
import { useAppStore } from '../../store';
import { formatDisplayName } from '../../utils/formatters';

export const BrowseProvidersPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Read filter params from URL if present
  const initialService = (searchParams.get('service') as ServiceType) || '';
  const initialArea = (searchParams.get('area') as Area) || '';

  const [selectedService, setSelectedService] = useState<ServiceType | ''>(initialService);
  const [selectedArea, setSelectedArea] = useState<Area | ''>(initialArea);

  const [providers, setProviders] = useState<ProviderCardItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Subscribe to store changes so changes in DemoControls (availability toggle, reseed) reflect immediately
  const storeVersion = useAppStore((state) => state.profiles);

  useEffect(() => {
    let isMounted = true;
    const fetchProviders = async () => {
      try {
        setIsLoading(true);
        setError(null);
        const data = await mockApi.listProviders({
          serviceType: selectedService || undefined,
          area: selectedArea || undefined,
        });
        if (isMounted) {
          setProviders(data);
        }
      } catch (err: unknown) {
        if (isMounted) {
          const message = err instanceof Error ? err.message : 'Failed to load providers.';
          setError(message);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    fetchProviders();
    return () => {
      isMounted = false;
    };
  }, [selectedService, selectedArea, storeVersion]);

  // Update URL parameters when filters change
  const handleServiceChange = (service: string) => {
    const val = service as ServiceType | '';
    setSelectedService(val);
    const newParams = new URLSearchParams(searchParams);
    if (val) newParams.set('service', val);
    else newParams.delete('service');
    setSearchParams(newParams);
  };

  const handleAreaChange = (area: string) => {
    const val = area as Area | '';
    setSelectedArea(val);
    const newParams = new URLSearchParams(searchParams);
    if (val) newParams.set('area', val);
    else newParams.delete('area');
    setSearchParams(newParams);
  };

  const handleResetFilters = () => {
    setSelectedService('');
    setSelectedArea('');
    setSearchParams(new URLSearchParams());
  };

  const hasActiveFilters = Boolean(selectedService || selectedArea);

  return (
    <div className="w-full max-w-7xl 2xl:max-w-[1536px] mx-auto py-2 sm:py-4 space-y-6">
      {/* Header section with CTA */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-extrabold text-[#000000] tracking-tight">
            Browse Service Providers
          </h1>
          <p className="text-sm sm:text-base text-[#1F2937] mt-1">
            Find and hire verified local runners and errand providers across Nyeri County.
          </p>
        </div>
        <button
          onClick={() => navigate('/errands/new')}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#000000] hover:bg-[#1F1F1F] text-white text-sm font-bold rounded-xl shadow-sm transition-all shrink-0 self-start md:self-auto"
        >
          <PlusCircle className="w-4 h-4" />
          Post an Errand Instead
        </button>
      </div>

      {/* Two Dropdown Filters Only (Per SPEC Section 6 & 7: no free-text search) */}
      <div className="bg-white rounded-2xl border border-[#E6E7EB] p-4 sm:p-5 shadow-xs mb-8">
        <div className="flex items-center gap-2 mb-3 text-xs font-bold uppercase tracking-wider text-[#1F2937]">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#047857]" />
          Filter Providers
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Service Type Filter */}
          <div>
            <label htmlFor="filter-service" className="block text-xs font-semibold text-[#000000] mb-1.5 flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-[#047857]" />
              Service Category
            </label>
            <select
              id="filter-service"
              aria-label="Filter by Service Category"
              value={selectedService}
              onChange={(e) => handleServiceChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] text-[#000000] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20 focus:border-[#047857] transition-all"
            >
              <option value="">All Services</option>
              {SERVICE_TYPES.map((service) => (
                <option key={service} value={service}>
                  {service}
                </option>
              ))}
            </select>
          </div>

          {/* Area Filter */}
          <div>
            <label htmlFor="filter-area" className="block text-xs font-semibold text-[#000000] mb-1.5 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#047857]" />
              Operating Area
            </label>
            <select
              id="filter-area"
              aria-label="Filter by Operating Area"
              value={selectedArea}
              onChange={(e) => handleAreaChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] text-[#000000] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20 focus:border-[#047857] transition-all"
            >
              <option value="">All Areas in Nyeri</option>
              {AREAS.map((area) => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Filter Summary & Reset Action */}
        <div className="flex items-center justify-between mt-4 pt-3 border-t border-[#ECEEF2] text-xs text-[#1F2937]">
          <span>
            {isLoading
              ? 'Loading providers...'
              : `Showing ${providers.length} available provider${providers.length === 1 ? '' : 's'}`}
          </span>
          {hasActiveFilters && (
            <button
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 text-[#047857] font-semibold hover:underline"
            >
              <RefreshCw className="w-3 h-3" />
              Reset filters
            </button>
          )}
        </div>
      </div>

      {/* Content Rendering: Loading / Error / Empty / Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5 2xl:gap-6">
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <div key={idx} className="bg-white rounded-2xl border border-slate-100 p-5 shadow-card space-y-4">
              <div className="flex items-center gap-3">
                <Skeleton className="w-12 h-12 rounded-full" />
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-4 w-3/4 rounded" />
                  <Skeleton className="h-3 w-1/2 rounded" />
                </div>
              </div>
              <Skeleton className="h-10 w-full rounded-xl" />
              <div className="flex gap-2 pt-2">
                <Skeleton className="h-9 flex-1 rounded-xl" />
                <Skeleton className="h-9 flex-1 rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="p-6 bg-rose-50 border border-rose-200 rounded-2xl text-center text-rose-800 space-y-3">
          <p className="text-sm font-semibold">{error}</p>
          <button
            onClick={() => handleResetFilters()}
            className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold rounded-lg transition-colors"
          >
            Retry
          </button>
        </div>
      ) : providers.length === 0 ? (
        <EmptyState
          title="No providers found"
          description={
            hasActiveFilters
              ? `There are currently no active providers matching your selected criteria (${[
                  selectedService,
                  selectedArea,
                ]
                  .filter(Boolean)
                  .join(', ')}). Try clearing filters or posting an errand.`
              : 'There are no active providers currently available. Check back soon or post an errand.'
          }
          actionText={hasActiveFilters ? 'Clear Filters' : 'Post an Errand'}
          onAction={hasActiveFilters ? handleResetFilters : () => navigate('/errands/new')}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5 2xl:gap-6">
          {providers.map((p) => {
            const isExpressReady = p.expressEligible && p.acceptsExpress;

            return (
              <div
                key={p.userId}
                className="bg-white rounded-2xl border border-[#E6E7EB] p-5 shadow-card hover:shadow-card-hover transition-all flex flex-col justify-between"
              >
                <div>
                  {/* Provider Header: Avatar, Name, Badges */}
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={formatDisplayName(p.name)} size="md" />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h3 className="text-base font-bold text-[#000000] leading-snug">{formatDisplayName(p.name)}</h3>
                          {p.adminVerified && (
                            <span
                              title="County Admin Verified Provider"
                              className="inline-flex text-[#16A34A]"
                            >
                              <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-[#1F2937] mt-0.5">
                          <MapPin className="w-3 h-3 text-[#374151] shrink-0" />
                          <span>{p.area}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Service & Express Tags */}
                  <div className="flex flex-wrap items-center gap-1.5 mb-4">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-xs font-semibold">
                      <ServiceCategoryIcon serviceType={p.serviceType} className="w-3.5 h-3.5 text-[#047857]" />
                      {p.serviceType}
                    </span>

                    {isExpressReady && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200/60 text-xs font-bold">
                        <Zap className="w-3 h-3 text-amber-500 fill-amber-500" />
                        Express (30m)
                      </span>
                    )}
                  </div>

                  {/* Rating & Performance Stats */}
                  <div className="flex items-center justify-between text-xs py-2.5 px-3 bg-[#F7F7F8] rounded-xl mb-4 border border-[#ECEEF2]">
                    <div className="flex items-center gap-1.5">
                      {p.ratingCount > 0 ? (
                        <>
                          <RatingStars score={Math.round(p.rating)} size="sm" />
                          <span className="font-bold text-[#000000]">{p.rating.toFixed(1)}</span>
                          <span className="text-[#1F2937]">({p.ratingCount})</span>
                        </>
                      ) : (
                        <span className="font-medium text-[#1F2937]">New Provider</span>
                      )}
                    </div>
                    <span className="text-[#1F2937] font-medium">
                      {p.completedCount} errand{p.completedCount === 1 ? '' : 's'} done
                    </span>
                  </div>

                  {/* Pricing info */}
                  <div className="mb-4">
                    <div className="text-xs text-[#1F2937]">Standard Errand Fee</div>
                    <div className="text-lg font-heading font-extrabold text-[#000000] mt-0.5">
                      KES {p.price.toLocaleString()}
                      {isExpressReady && p.expressFee && (
                        <span className="text-xs font-medium text-[#1F2937] ml-2">
                          (Express: KES {p.expressFee.toLocaleString()})
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#374151] mt-0.5">
                      Service fee • Goods paid at shop
                    </div>
                  </div>
                </div>

                {/* Card Action Buttons */}
                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-[#ECEEF2]">
                  <button
                    type="button"
                    onClick={() => navigate(`/providers/${p.userId}`)}
                    className="px-3 py-2 border border-[#E6E7EB] hover:border-[#000000] hover:bg-[#F7F7F8] text-[#000000] text-xs font-bold rounded-xl transition-all text-center"
                  >
                    View Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/errands/new?providerId=${p.userId}`)}
                    className="px-3 py-2 bg-[#000000] hover:bg-[#1F1F1F] text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center justify-center gap-1"
                  >
                    Request
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
