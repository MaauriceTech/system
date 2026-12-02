import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  ShoppingBag,
  Search,
  ArrowRight,
  Clock,
  MapPin,
  Zap,
  RefreshCw,
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { clock } from '../../services/clock';
import { SERVICE_TYPES, AREAS } from '../../data/constants';
import { Errand, ErrandStatus, ServiceType, Area, AppError } from '../../types';
import { StatusChip } from '../../components/common/StatusChip';
import { EmptyState } from '../../components/common/EmptyState';
import { Skeleton } from '../../components/common/Skeleton';
import { ServiceCategoryIcon } from '../../components/common/ServiceCategoryIcon';

export const AdminErrandsPage: React.FC = () => {
  const [errands, setErrands] = useState<Errand[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | ErrandStatus>('all');
  const [serviceFilter, setServiceFilter] = useState<'all' | ServiceType>('all');
  const [areaFilter, setAreaFilter] = useState<'all' | Area>('all');

  const loadErrands = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await mockApi.listAllErrands();
      setErrands(data);
      setError(null);
    } catch (err) {
      const appErr = err as AppError;
      setError(appErr.message || 'Failed to load county errands.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadErrands();
  }, [loadErrands]);

  const filteredErrands = errands.filter((e) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      e.description.toLowerCase().includes(q) ||
      e.id.toLowerCase().includes(q) ||
      e.customerId.toLowerCase().includes(q) ||
      e.providerId.toLowerCase().includes(q) ||
      (e.customer?.name ? e.customer.name.toLowerCase().includes(q) : false) ||
      (e.provider?.name ? e.provider.name.toLowerCase().includes(q) : false);
    const matchesStatus = statusFilter === 'all' || e.status === statusFilter;
    const matchesService = serviceFilter === 'all' || e.serviceType === serviceFilter;
    const matchesArea = areaFilter === 'all' || e.area === areaFilter;
    return matchesSearch && matchesStatus && matchesService && matchesArea;
  });

  return (
    <div className="space-y-6 w-full max-w-7xl 2xl:max-w-[1536px] pb-10">
      {/* Header */}
      <div className="bg-white rounded-3xl border border-[#E6E7EB] p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-2xl bg-[#000000] text-[#86EFAC] flex items-center justify-center font-bold">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-heading font-extrabold text-[#000000]">
                County Errands Monitor
              </h1>
              <p className="text-xs text-[#1F2937] mt-0.5">
                Complete log of all errands, lifecycle stages, and commission fees
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="font-semibold text-[#1F2937]">
            Total Errands: <span className="font-bold text-[#000000]">{errands.length}</span>
          </span>
          <button
            type="button"
            onClick={loadErrands}
            className="p-2 rounded-xl bg-[#F7F7F8] hover:bg-[#ECFDF5] text-[#000000] hover:text-[#047857] border border-[#E6E7EB] transition-colors"
            title="Refresh Errands"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs flex items-center justify-between gap-3 shadow-xs">
          <span>{error}</span>
          <button
            type="button"
            onClick={loadErrands}
            className="px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold transition-colors shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl border border-[#E6E7EB] p-4 shadow-xs flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#374151] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by ID, description, or participant..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] text-[#000000] focus:outline-none focus:border-[#047857] focus:bg-white"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap text-xs">
          {/* Status Dropdown */}
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ErrandStatus)}
            className="px-3 py-2 rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] font-medium text-[#000000] focus:outline-none focus:border-[#047857]"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="accepted">Accepted</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="confirmed">Confirmed</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </select>

          {/* Service Dropdown */}
          <select
            aria-label="Filter by service"
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value as 'all' | ServiceType)}
            className="px-3 py-2 rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] font-medium text-[#000000] focus:outline-none focus:border-[#047857]"
          >
            <option value="all">All Services</option>
            {SERVICE_TYPES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          {/* Area Dropdown */}
          <select
            aria-label="Filter by area"
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value as 'all' | Area)}
            className="px-3 py-2 rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] font-medium text-[#000000] focus:outline-none focus:border-[#047857]"
          >
            <option value="all">All Areas</option>
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Errands Table */}
      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} variant="rectangular" className="h-16 rounded-xl" />
          ))}
        </div>
      ) : filteredErrands.length === 0 ? (
        <EmptyState
          title="No Errands Found"
          description="No errands match the selected search or filter criteria."
          actionText={
            searchQuery || statusFilter !== 'all' || serviceFilter !== 'all' || areaFilter !== 'all'
              ? 'Reset Filters'
              : undefined
          }
          onAction={
            searchQuery || statusFilter !== 'all' || serviceFilter !== 'all' || areaFilter !== 'all'
              ? () => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setServiceFilter('all');
                  setAreaFilter('all');
                }
              : undefined
          }
        />
      ) : (
        <div className="bg-white rounded-2xl border border-[#E6E7EB] overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F7F8] border-b border-[#ECEEF2] text-[#1F2937] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-4">Errand</th>
                  <th className="py-3 px-4">Service & Area</th>
                  <th className="py-3 px-4">Urgency</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Service Fee</th>
                  <th className="py-3 px-4">Commission</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">View</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEF2]">
                {filteredErrands.map((errand) => (
                  <tr key={errand.id} className="hover:bg-[#F7F7F8] transition-colors">
                    <td className="py-3.5 px-4 max-w-xs">
                      <div>
                        <span className="font-mono text-[11px] font-bold text-[#000000]">
                          {errand.id}
                        </span>
                        {(errand.customer?.name || errand.provider?.name) && (
                          <p className="text-[11px] text-[#1F2937] truncate mt-0.5">
                            {errand.customer?.name || 'Customer'} → {errand.provider?.name || 'Provider'}
                          </p>
                        )}
                        <p className="text-xs text-[#000000] font-medium truncate mt-0.5">
                          {errand.description}
                        </p>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div>
                        <span className="font-bold text-[#000000] flex items-center gap-1.5">
                          <ServiceCategoryIcon serviceType={errand.serviceType} className="w-3.5 h-3.5 text-[#047857]" />
                          {errand.serviceType}
                        </span>
                        <p className="text-[11px] text-[#1F2937] flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3 h-3" />
                          {errand.area}
                        </p>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      {errand.urgency === 'express' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                          <Zap className="w-3 h-3 fill-amber-700" />
                          Express
                        </span>
                      ) : errand.urgency === 'scheduled' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                          <Clock className="w-3 h-3" />
                          Scheduled
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#F7F7F8] border border-[#E6E7EB] text-[#1F2937]">
                          Standard
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <StatusChip status={errand.status} />
                    </td>

                    <td className="py-3.5 px-4">
                      <span className="font-bold text-[#000000]">
                        KES {errand.serviceFee}
                      </span>
                    </td>

                    <td className="py-3.5 px-4">
                      <div>
                        {errand.commissionAmount !== null && errand.commissionAmount !== undefined ? (
                          <>
                            <span className="font-semibold text-[#047857]">
                              KES {errand.commissionAmount}
                            </span>
                            <p className="text-[10px] text-[#374151]">10% platform</p>
                          </>
                        ) : (
                          <>
                            <span className="font-medium text-[#1F2937]">-</span>
                            <p className="text-[10px] text-[#374151]">Pending confirm</p>
                          </>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-[#1F2937] whitespace-nowrap">
                      {clock.formatEAT(errand.createdAt, 'd MMM yyyy')}
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <Link
                        to={`/errands/${errand.id}`}
                        className="px-3 py-1 rounded-xl bg-[#F7F7F8] hover:bg-[#000000] text-[#000000] hover:text-white font-bold text-xs border border-[#E6E7EB] transition-colors inline-flex items-center gap-1"
                      >
                        <span>Details</span>
                        <ArrowRight className="w-3 h-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

