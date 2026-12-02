import React, { useState, useEffect, useCallback } from 'react';
import {
  Coins,
  CreditCard,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldAlert,
  Search,
  RefreshCw,
  Receipt,
  Users,
  X,
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { clock } from '../../services/clock';
import { realtime } from '../../services/realtime';
import { COMMISSION_BLOCK_THRESHOLD } from '../../data/constants';
import { CommissionPayment, User, ProviderProfile, AppError } from '../../types';
import { EmptyState } from '../../components/common/EmptyState';
import { Skeleton } from '../../components/common/Skeleton';

interface ProviderOwingItem {
  user: User;
  profile: ProviderProfile;
}

export const AdminCommissionsPage: React.FC = () => {
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'payments' | 'providers'>('payments');

  // Overview metrics
  const [totalCollected, setTotalCollected] = useState<number>(0);
  const [totalOwed, setTotalOwed] = useState<number>(0);
  const [blockedCount, setBlockedCount] = useState<number>(0);
  const [payments, setPayments] = useState<CommissionPayment[]>([]);
  const [providersOwing, setProvidersOwing] = useState<ProviderOwingItem[]>([]);

  // Search & Filters
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'all' | 'success' | 'pending' | 'failed' | 'cancelled'>('all');
  const [paymentSearch, setPaymentSearch] = useState<string>('');
  const [providerFilter, setProviderFilter] = useState<'all' | 'blocked' | 'warning'>('all');

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const data = await mockApi.getAdminCommissionOverview();
      setTotalCollected(data.totalCollected);
      setTotalOwed(data.totalOwed);
      setBlockedCount(data.blockedCount);
      setPayments(data.payments);
      setProvidersOwing(data.providersOwing);
    } catch (err) {
      const appErr = err as AppError;
      setError(appErr.message || 'Failed to load admin commission overview.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Realtime listener for payments
  useEffect(() => {
    const unsub = realtime.subscribe('payment:updated', () => {
      loadData();
    });

    return () => {
      unsub();
    };
  }, [loadData]);

  // Filtered Payments
  const filteredPayments = payments.filter((p) => {
    if (paymentStatusFilter !== 'all' && p.status !== paymentStatusFilter) {
      return false;
    }
    if (paymentSearch.trim()) {
      const q = paymentSearch.toLowerCase();
      const matchPhone = p.phone.toLowerCase().includes(q);
      const matchProvider = p.providerName ? p.providerName.toLowerCase().includes(q) : false;
      const matchReceipt = p.mpesaReceipt ? p.mpesaReceipt.toLowerCase().includes(q) : false;
      const matchId = p.checkoutRequestId.toLowerCase().includes(q);
      if (!matchPhone && !matchProvider && !matchReceipt && !matchId) {
        return false;
      }
    }
    return true;
  });

  // Filtered Providers Owing
  const filteredProviders = providersOwing.filter((item) => {
    if (providerFilter === 'blocked') {
      return item.profile.commissionBlocked || item.profile.commissionOwed >= COMMISSION_BLOCK_THRESHOLD;
    }
    if (providerFilter === 'warning') {
      return (
        item.profile.commissionOwed >= 400 &&
        item.profile.commissionOwed < COMMISSION_BLOCK_THRESHOLD &&
        !item.profile.commissionBlocked
      );
    }
    return true;
  });

  return (
    <div className="w-full max-w-7xl 2xl:max-w-[1536px] py-2 sm:py-4 font-sans">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-extrabold text-[#000000]">
            Platform Commissions & Revenue
          </h1>
          <p className="text-sm text-[#1F2937] mt-1">
            Track Safaricom M-Pesa STK receipts, platform commission collections, and blocked provider accounts.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={isLoading}
          className="self-start sm:self-auto px-4 py-2.5 rounded-xl border border-[#E6E7EB] bg-white hover:bg-[#F7F7F8] text-[#000000] text-xs font-bold transition-colors flex items-center gap-2 shadow-2xs min-h-[44px]"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-[#047857]' : ''}`} />
          <span>Refresh Data</span>
        </button>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="mb-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
            <p className="text-xs font-semibold">{error}</p>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold transition-colors shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Metric Cards */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} variant="rectangular" className="h-32 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {/* Total Collected */}
          <div className="bg-white rounded-2xl p-5 border border-[#E6E7EB] shadow-xs">
            <div className="flex items-center justify-between text-[#1F2937] mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Total Commission Collected</span>
              <div className="p-2 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857]">
                <Coins className="w-4 h-4" />
              </div>
            </div>
            <span className="text-2xl sm:text-3xl font-heading font-black text-[#000000]">
              KES {totalCollected.toLocaleString()}
            </span>
            <p className="text-xs text-[#374151] mt-1">
              10% fee on all confirmed errands.
            </p>
          </div>

          {/* Total Owed */}
          <div className="bg-white rounded-2xl p-5 border border-[#E6E7EB] shadow-xs">
            <div className="flex items-center justify-between text-[#1F2937] mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Outstanding Commission</span>
              <div className="p-2 rounded-xl bg-amber-100 text-amber-700">
                <Clock className="w-4 h-4" />
              </div>
            </div>
            <span className="text-2xl sm:text-3xl font-heading font-black text-amber-700">
              KES {totalOwed.toLocaleString()}
            </span>
            <p className="text-xs text-[#374151] mt-1">
              Across {providersOwing.length} {providersOwing.length === 1 ? 'provider' : 'providers'}.
            </p>
          </div>

          {/* Blocked Accounts */}
          <div className="bg-white rounded-2xl p-5 border border-[#E6E7EB] shadow-xs">
            <div className="flex items-center justify-between text-[#1F2937] mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">Blocked Providers</span>
              <div className={`p-2 rounded-xl ${blockedCount > 0 ? 'bg-rose-100 text-rose-600' : 'bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857]'}`}>
                <ShieldAlert className="w-4 h-4" />
              </div>
            </div>
            <span className={`text-2xl sm:text-3xl font-heading font-black ${blockedCount > 0 ? 'text-rose-600' : 'text-[#047857]'}`}>
              {blockedCount}
            </span>
            <p className="text-xs text-[#374151] mt-1">
              Balance ≥ KES {COMMISSION_BLOCK_THRESHOLD} threshold.
            </p>
          </div>

          {/* Payments Recorded */}
          <div className="bg-white rounded-2xl p-5 border border-[#E6E7EB] shadow-xs">
            <div className="flex items-center justify-between text-[#1F2937] mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">M-Pesa STK Receipts</span>
              <div className="p-2 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857]">
                <Receipt className="w-4 h-4" />
              </div>
            </div>
            <span className="text-2xl sm:text-3xl font-heading font-black text-[#000000]">
              {payments.length}
            </span>
            <p className="text-xs text-[#374151] mt-1">
              Total transactions processed.
            </p>
          </div>
        </div>
      )}

      {/* Main Tabs Navigation */}
      <div className="flex border-b border-[#E6E7EB] mb-6 gap-6">
        <button
          type="button"
          onClick={() => setActiveTab('payments')}
          className={`pb-3 font-heading font-bold text-sm sm:text-base transition-colors relative flex items-center gap-2 ${
            activeTab === 'payments'
              ? 'text-[#000000]'
              : 'text-[#1F2937] hover:text-[#000000]'
          }`}
        >
          <CreditCard className={`w-4 h-4 ${activeTab === 'payments' ? 'text-[#047857]' : ''}`} />
          <span>M-Pesa Payments Log ({payments.length})</span>
          {activeTab === 'payments' && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#000000] rounded-full" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('providers')}
          className={`pb-3 font-heading font-bold text-sm sm:text-base transition-colors relative flex items-center gap-2 ${
            activeTab === 'providers'
              ? 'text-[#000000]'
              : 'text-[#1F2937] hover:text-[#000000]'
          }`}
        >
          <Users className={`w-4 h-4 ${activeTab === 'providers' ? 'text-[#047857]' : ''}`} />
          <span>Providers Owing & Blocked ({providersOwing.length})</span>
          {blockedCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700">
              {blockedCount} blocked
            </span>
          )}
          {activeTab === 'providers' && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#000000] rounded-full" />
          )}
        </button>
      </div>

      {/* Tab 1: M-Pesa Payments Log */}
      {activeTab === 'payments' && (
        <div className="bg-white rounded-2xl border border-[#E6E7EB] shadow-xs overflow-hidden">
          {/* Controls Bar */}
          <div className="p-4 sm:p-5 border-b border-[#ECEEF2] flex flex-col md:flex-row md:items-center md:justify-between gap-3 bg-[#F7F7F8]">
            {/* Search Input */}
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#374151] absolute left-3 top-3" />
              <input
                type="text"
                value={paymentSearch}
                onChange={(e) => setPaymentSearch(e.target.value)}
                placeholder="Search by phone, receipt, or request ID..."
                className="w-full pl-9 pr-4 py-2 rounded-xl border border-[#E6E7EB] text-xs bg-white text-[#000000] focus:outline-hidden focus:ring-2 focus:ring-[#16A34A]/20 focus:border-[#047857] min-h-[38px]"
              />
              {paymentSearch && (
                <button
                  type="button"
                  onClick={() => setPaymentSearch('')}
                  className="absolute right-3 top-2.5 text-[#374151] hover:text-[#000000]"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Status Filter Buttons */}
            <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0 text-xs">
              {(['all', 'success', 'pending', 'failed', 'cancelled'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setPaymentStatusFilter(status)}
                  className={`px-3 py-1.5 rounded-lg font-bold capitalize transition-colors whitespace-nowrap min-h-[34px] ${
                    paymentStatusFilter === status
                      ? 'bg-[#000000] text-white'
                      : 'bg-white text-[#1F2937] border border-[#E6E7EB] hover:bg-[#F7F7F8]'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} variant="rectangular" className="h-10 w-full rounded-xl" />
              ))}
            </div>
          ) : filteredPayments.length === 0 ? (
            <div className="p-8">
              <EmptyState
                title="No Payments Match Filter"
                description="Try clearing your search query or switching the status filter to view all recorded transactions."
                actionText="Reset Filters"
                onAction={() => {
                  setPaymentStatusFilter('all');
                  setPaymentSearch('');
                }}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7F7F8] text-[#1F2937] font-bold uppercase tracking-wider border-b border-[#ECEEF2]">
                  <tr>
                    <th className="py-3 px-4">Date & Time (EAT)</th>
                    <th className="py-3 px-4">Provider</th>
                    <th className="py-3 px-4">Phone Number</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">M-Pesa Receipt</th>
                    <th className="py-3 px-4">Checkout Request ID</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEEF2] text-[#000000]">
                  {filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F7F7F8] transition-colors">
                      <td className="py-3.5 px-4 font-mono text-[#1F2937]">
                        {clock.formatEAT(p.completedAt || p.createdAt, 'd MMM yyyy, h:mm a')}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-[#000000]">
                        {p.providerName || '-'}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-medium text-[#000000]">
                        {p.phone || '-'}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-[#000000]">
                        KES {p.amount.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4">
                        {p.mpesaReceipt ? (
                          <span className="font-mono bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] px-2 py-0.5 rounded-md font-bold text-[11px]">
                            {p.mpesaReceipt}
                          </span>
                        ) : (
                          <span className="text-[#374151]">-</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[#1F2937] text-[11px]">
                        {p.checkoutRequestId || '-'}
                      </td>
                      <td className="py-3.5 px-4">
                        {p.status === 'success' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46]">
                            <CheckCircle2 className="w-3 h-3 text-[#16A34A]" />
                            Success
                          </span>
                        )}
                        {p.status === 'pending' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 animate-pulse">
                            <Clock className="w-3 h-3" />
                            Pending STK
                          </span>
                        )}
                        {p.status === 'failed' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800">
                            <XCircle className="w-3 h-3" />
                            Failed
                          </span>
                        )}
                        {p.status === 'cancelled' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#F7F7F8] border border-[#DCE0E6] text-[#1F2937]">
                            <X className="w-3 h-3" />
                            Cancelled
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Providers Owing Commission & Blocked Accounts */}
      {activeTab === 'providers' && (
        <div className="bg-white rounded-2xl border border-[#E6E7EB] shadow-xs overflow-hidden">
          {/* Controls Bar */}
          <div className="p-4 sm:p-5 border-b border-[#ECEEF2] flex items-center justify-between bg-[#F7F7F8]">
            <span className="text-xs font-bold text-[#1F2937] uppercase tracking-wider">
              Provider Commission Accounts
            </span>

            {/* Threshold Filter */}
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setProviderFilter('all')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors min-h-[34px] ${
                  providerFilter === 'all'
                    ? 'bg-[#000000] text-white'
                    : 'bg-white text-[#1F2937] border border-[#E6E7EB] hover:bg-[#F7F7F8]'
                }`}
              >
                All Owing ({providersOwing.length})
              </button>
              <button
                type="button"
                onClick={() => setProviderFilter('blocked')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors min-h-[34px] ${
                  providerFilter === 'blocked'
                    ? 'bg-rose-600 text-white'
                    : 'bg-white text-rose-700 border border-rose-200 hover:bg-rose-50'
                }`}
              >
                Blocked ({blockedCount})
              </button>
              <button
                type="button"
                onClick={() => setProviderFilter('warning')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors min-h-[34px] ${
                  providerFilter === 'warning'
                    ? 'bg-amber-600 text-white'
                    : 'bg-white text-amber-700 border border-amber-200 hover:bg-amber-50'
                }`}
              >
                Warning (KES 400-499)
              </button>
            </div>
          </div>

          {isLoading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} variant="rectangular" className="h-10 w-full rounded-xl" />
              ))}
            </div>
          ) : filteredProviders.length === 0 ? (
            <div className="p-8">
              <EmptyState
                title="No Providers in this Category"
                description={
                  providerFilter === 'blocked'
                    ? 'Great news! There are currently no providers blocked for exceeding the KES 500 threshold.'
                    : 'No providers match the selected commission filter.'
                }
                actionText="View All Providers Owing"
                onAction={() => setProviderFilter('all')}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7F7F8] text-[#1F2937] font-bold uppercase tracking-wider border-b border-[#ECEEF2]">
                  <tr>
                    <th className="py-3 px-4">Provider</th>
                    <th className="py-3 px-4">Service & Area</th>
                    <th className="py-3 px-4">Commission Owed</th>
                    <th className="py-3 px-4">Threshold Status</th>
                    <th className="py-3 px-4">Manual Availability</th>
                    <th className="py-3 px-4">Completed Errands</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEEF2] text-[#000000]">
                  {filteredProviders.map(({ user, profile }) => {
                    const isBlockedAccount =
                      profile.commissionBlocked || profile.commissionOwed >= COMMISSION_BLOCK_THRESHOLD;
                    const isWarning =
                      profile.commissionOwed >= 400 && profile.commissionOwed < COMMISSION_BLOCK_THRESHOLD;

                    return (
                      <tr key={user.id} className="hover:bg-[#F7F7F8] transition-colors">
                        <td className="py-3.5 px-4">
                          <span className="font-bold text-[#000000] block">{user.name}</span>
                          <span className="font-mono text-[#1F2937] text-[11px]">{user.phone}</span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="font-semibold text-[#000000]">{profile.serviceType}</span>
                          <span className="text-[#374151] block text-[11px]">{profile.area}</span>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-base text-[#000000]">
                          KES {profile.commissionOwed.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4">
                          {isBlockedAccount ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800">
                              <ShieldAlert className="w-3 h-3 text-rose-600" />
                              Blocked (≥ KES 500)
                            </span>
                          ) : isWarning ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                              <AlertTriangle className="w-3 h-3 text-amber-600" />
                              Approaching Limit
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46]">
                              <CheckCircle2 className="w-3 h-3 text-[#16A34A]" />
                              Normal Standing
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md font-semibold text-[11px] ${
                              profile.isAvailable
                                ? 'bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46]'
                                : 'bg-[#F7F7F8] text-[#1F2937]'
                            }`}
                          >
                            {profile.isAvailable ? 'Toggle: ON' : 'Toggle: OFF'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-[#000000]">
                          {profile.completedCount} completed
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

