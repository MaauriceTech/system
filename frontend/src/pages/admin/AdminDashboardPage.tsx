import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  TrendingUp,
  Users,
  Briefcase,
  Coins,
  ArrowRight,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  ShoppingBag,
  CreditCard,
} from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import { realtime } from '../../services/realtime';
import { AdminStats, AppError } from '../../types';
import { StatCard } from '../../components/common/StatCard';
import { BarChartCard } from '../../components/charts/BarChartCard';
import { LineChartCard } from '../../components/charts/LineChartCard';
import { Skeleton } from '../../components/common/Skeleton';

export const AdminDashboardPage: React.FC = () => {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await mockApi.getAdminStats();
      setStats(data);
      setError(null);
    } catch (err) {
      const appErr = err as AppError;
      setError(appErr.message || 'Failed to load admin analytics.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();

    // Subscribe to realtime updates across errands, payments, and notifications
    const unsubErrandUpdated = realtime.subscribe('errand:updated', () => loadStats());
    const unsubPaymentUpdated = realtime.subscribe('payment:updated', () => loadStats());
    const unsubNotification = realtime.subscribe('notification:created', () => loadStats());

    return () => {
      unsubErrandUpdated();
      unsubPaymentUpdated();
      unsubNotification();
    };
  }, [loadStats]);

  if (isLoading && !stats) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-10">
        <Skeleton variant="rectangular" className="h-28 rounded-3xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} variant="rectangular" className="h-32 rounded-2xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Skeleton variant="rectangular" className="h-72 rounded-2xl" />
          <Skeleton variant="rectangular" className="h-72 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center">
        <div className="bg-white rounded-3xl p-8 border border-[#E6E7EB] shadow-xs space-y-4">
          <AlertTriangle className="w-12 h-12 text-rose-500 mx-auto" />
          <h2 className="text-xl font-heading font-bold text-[#000000]">
            Failed to Load Admin Dashboard
          </h2>
          <p className="text-xs text-[#1F2937]">{error || 'Unknown error occurred.'}</p>
          <button
            type="button"
            onClick={loadStats}
            className="px-5 py-2.5 rounded-full bg-[#000000] text-white text-xs font-bold hover:bg-[#1F1F1F] transition-colors inline-flex items-center gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>
        </div>
      </div>
    );
  }

  // Prettify errand status labels for chart
  const formattedStatusData = (stats.errandsByStatus || []).map((item) => {
    let label: string = item.status || (item as unknown as { name?: string }).name || '';
    switch (label) {
      case 'pending':
        label = 'Pending';
        break;
      case 'accepted':
        label = 'Accepted';
        break;
      case 'in_progress':
        label = 'In Progress';
        break;
      case 'completed':
        label = 'Completed';
        break;
      case 'confirmed':
        label = 'Confirmed';
        break;
      case 'rejected':
        label = 'Rejected';
        break;
      case 'cancelled':
        label = 'Cancelled';
        break;
      default:
        label = String(label || '');
    }
    return {
      ...item,
      statusLabel: label,
    };
  });

  return (
    <div className="space-y-6 w-full max-w-7xl 2xl:max-w-[1536px] pb-10">
      {/* Top Banner & Quick Management Links: Pure Black Hero */}
      <div className="relative overflow-hidden bg-black text-white rounded-3xl border border-white/20 p-6 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.75)] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#141414] border border-white/25 text-white flex items-center justify-center font-bold">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-heading font-extrabold text-white">
                Admin Analytics & Operations
              </h1>
              <p className="text-xs text-gray-200 font-medium mt-0.5">
                Real-time activity and revenue metrics across Nyeri County
              </p>
            </div>
          </div>
        </div>

        {/* Quick Nav Badges */}
        <div className="relative z-10 flex items-center gap-2 flex-wrap text-xs">
          <Link
            to="/admin/users"
            className="px-3.5 py-2 rounded-xl bg-[#141414] hover:bg-white/15 text-white font-bold border border-white/25 flex items-center gap-1.5 transition-colors"
          >
            <Users className="w-3.5 h-3.5 text-[#86EFAC]" />
            <span>Users & Reports</span>
          </Link>
          <Link
            to="/admin/errands"
            className="px-3.5 py-2 rounded-xl bg-[#141414] hover:bg-white/15 text-white font-bold border border-white/25 flex items-center gap-1.5 transition-colors"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-[#86EFAC]" />
            <span>All Errands</span>
          </Link>
          <Link
            to="/admin/verification"
            className="px-3.5 py-2 rounded-xl bg-[#141414] hover:bg-white/15 text-white font-bold border border-white/25 flex items-center gap-1.5 transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span>Verification Queue</span>
          </Link>
          <Link
            to="/admin/commissions"
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#F3F4F6] text-black font-bold shadow-xs flex items-center gap-1.5 transition-colors"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Commissions & Ledger</span>
          </Link>
        </div>
      </div>

      {/* KPI Cards Row (Totals: Errands, Providers, Customers, Collected, Owed) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Total Errands */}
        <StatCard
          title="Total Errands"
          value={stats.totalErrands}
          subtitle="All statuses combined"
          icon={<ShoppingBag className="w-5 h-5" />}
        />

        {/* Total Providers */}
        <StatCard
          title="Registered Providers"
          value={stats.totalProviders}
          subtitle="Listed service providers"
          icon={<Briefcase className="w-5 h-5" />}
        />

        {/* Total Customers */}
        <StatCard
          title="Registered Customers"
          value={stats.totalCustomers}
          subtitle="Customer accounts"
          icon={<Users className="w-5 h-5" />}
        />

        {/* Commission Collected */}
        <StatCard
          title="Commission Collected"
          value={`KES ${stats.commissionCollected}`}
          subtitle="10% on confirmed errands"
          icon={<Coins className="w-5 h-5 text-[#047857]" />}
        />

        {/* Commission Owed */}
        <StatCard
          title="Commission Owed"
          value={`KES ${stats.commissionOwed}`}
          subtitle="Pending settlement"
          icon={<CreditCard className="w-5 h-5 text-amber-600" />}
        />
      </div>

      {/* Primary Analytics Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Errands by Status */}
        <BarChartCard
          title="Errands by Lifecycle Status"
          subtitle="Distribution of errands across all lifecycle stages"
          data={formattedStatusData}
          xKey="statusLabel"
          dataKey="count"
          barColor="#16A34A"
          valueFormatter={(val) => `${val} errands`}
          height={240}
        />

        {/* Chart 2: Weekly Commission Trend (Last 8 Weeks) */}
        <LineChartCard
          title="Platform Commission Trend"
          subtitle="Weekly 10% commission on confirmed errands (Last 8 weeks)"
          data={stats.weeklyCommission || []}
          xKey="weekLabel"
          dataKey="amount"
          lineColor="#16A34A"
          valueFormatter={(val) => `KES ${val}`}
          height={240}
        />
      </div>

      {/* Secondary Analytics Charts Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Chart 3: Errands by Service Type */}
        <BarChartCard
          title="Errands by Service"
          subtitle="Shopping, Delivery, Docs, Queueing"
          data={stats.errandsByService || []}
          xKey="serviceType"
          dataKey="count"
          barColor="#000000"
          valueFormatter={(val) => `${val} errands`}
          height={220}
        />

        {/* Chart 4: Errands by Operating Area */}
        <BarChartCard
          title="Errands by County Area"
          subtitle="Errand volume across Nyeri County regions"
          data={stats.errandsByArea || []}
          xKey="area"
          dataKey="count"
          barColor="#16A34A"
          valueFormatter={(val) => `${val} errands`}
          height={220}
        />

        {/* Chart 5: Provider Rating Distribution */}
        <BarChartCard
          title="Provider Ratings"
          subtitle="Distribution of customer reviews (1 to 5 stars)"
          data={(stats.providerRatingDistribution || []).map((d) => ({
            ...d,
            starLabel: `${d.score} Star${d.score === 1 ? '' : 's'}`,
          }))}
          xKey="starLabel"
          dataKey="count"
          barColor="#F59E0B"
          valueFormatter={(val) => `${val} ratings`}
          height={220}
        />
      </div>

      {/* Action Center Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Verification Queue Prompt */}
        <div className="bg-white rounded-2xl border border-[#E6E7EB] p-5 shadow-xs flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-heading font-extrabold text-sm text-[#000000]">
                Express Verification Queue
              </h3>
              <p className="text-xs text-[#1F2937] font-medium">
                Review provider requests for Express errand eligibility
              </p>
            </div>
          </div>
          <Link
            to="/admin/verification"
            className="px-4 py-2 rounded-xl bg-[#F7F7F8] hover:bg-[#000000] text-[#000000] hover:text-white text-xs font-bold border border-[#E6E7EB] flex items-center gap-1 transition-colors"
          >
            <span>Open Queue</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* Commission Oversight Prompt */}
        <div className="bg-white rounded-2xl border border-[#E6E7EB] p-5 shadow-xs flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-heading font-extrabold text-sm text-[#000000]">
                Commission Oversight & Blocked Accounts
              </h3>
              <p className="text-xs text-[#1F2937] font-medium">
                Track KES 500 threshold balances and M-Pesa receipts
              </p>
            </div>
          </div>
          <Link
            to="/admin/commissions"
            className="px-4 py-2 rounded-xl bg-[#F7F7F8] hover:bg-[#000000] text-[#000000] hover:text-white text-xs font-bold border border-[#E6E7EB] flex items-center gap-1 transition-colors"
          >
            <span>View Ledger</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
};

