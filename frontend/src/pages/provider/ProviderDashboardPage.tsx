import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  MapPin,
  Coins,
  Zap,
  Star,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  Inbox,
  Clock,
  ShieldCheck,
  Ban,
  Check,
  X,
  CreditCard,
  UserCheck,
} from 'lucide-react';
import { useAppStore } from '../../store';
import { mockApi } from '../../services/mockApi';
import { realtime } from '../../services/realtime';
import { clock } from '../../services/clock';
import { COMMISSION_BLOCK_THRESHOLD } from '../../data/constants';
import { Errand, ProviderStats, ProviderProfile, AppError } from '../../types';
import { UpcomingCommitments } from '../../components/provider/UpcomingCommitments';
import { BarChartCard } from '../../components/charts/BarChartCard';
import { LineChartCard } from '../../components/charts/LineChartCard';
import { Skeleton } from '../../components/common/Skeleton';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';

export const ProviderDashboardPage: React.FC = () => {
  const currentSession = useAppStore((state) => state.currentSession);
  const profiles = useAppStore((state) => state.profiles);
  const [stats, setStats] = useState<ProviderStats | null>(null);
  const [errands, setErrands] = useState<Errand[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isUpdatingAvailability, setIsUpdatingAvailability] = useState<boolean>(false);
  const [isUpdatingExpress, setIsUpdatingExpress] = useState<boolean>(false);
  const [isRequestingVerification, setIsRequestingVerification] = useState<boolean>(false);
  const [rejectingErrandId, setRejectingErrandId] = useState<string | null>(null);

  const profile: ProviderProfile | undefined = currentSession?.user
    ? profiles.find((p) => p.userId === currentSession.user.id)
    : undefined;

  const loadDashboardData = useCallback(async () => {
    if (!currentSession?.user) return;
    try {
      const [statsData, errandsData] = await Promise.all([
        mockApi.getProviderStats().catch((err: AppError) => {
          if (err.code === 'NOT_FOUND') return null;
          throw err;
        }),
        mockApi.listMyErrands().catch(() => []),
        mockApi.getMyProfile().catch(() => null),
      ]);
      setStats(statsData);
      setErrands(errandsData);
      setError(null);
    } catch (err) {
      const appErr = err as AppError;
      setError(appErr.message || 'Failed to load dashboard metrics.');
    } finally {
      setIsLoading(false);
    }
  }, [currentSession?.user]);

  useEffect(() => {
    loadDashboardData();

    // Subscribe to realtime updates
    const unsubErrandUpdated = realtime.subscribe('errand:updated', () => loadDashboardData());
    const unsubPaymentUpdated = realtime.subscribe('payment:updated', () => loadDashboardData());
    const unsubNotification = realtime.subscribe('notification:created', () => loadDashboardData());

    return () => {
      unsubErrandUpdated();
      unsubPaymentUpdated();
      unsubNotification();
    };
  }, [loadDashboardData]);

  const handleToggleAvailability = async () => {
    if (!stats || isUpdatingAvailability) return;
    setIsUpdatingAvailability(true);
    try {
      const updated = await mockApi.setAvailability(!stats.isAvailable);
      setStats((prev) =>
        prev
          ? {
            ...prev,
            isAvailable: updated.isAvailable,
            acceptsExpress: updated.acceptsExpress,
          }
          : prev,
      );
    } catch (err) {
      const appErr = err as AppError;
      alert(appErr.message || 'Failed to update availability.');
    } finally {
      setIsUpdatingAvailability(false);
    }
  };

  const handleToggleExpress = async () => {
    if (!stats || isUpdatingExpress || !stats.expressEligible || !stats.isAvailable) return;
    setIsUpdatingExpress(true);
    try {
      const updated = await mockApi.setExpressToggle(!stats.acceptsExpress);
      setStats((prev) => (prev ? { ...prev, acceptsExpress: updated.acceptsExpress } : prev));
    } catch (err) {
      const appErr = err as AppError;
      alert(appErr.message || 'Failed to update Express setting.');
    } finally {
      setIsUpdatingExpress(false);
    }
  };

  const handleRequestVerification = async () => {
    if (!stats || isRequestingVerification) return;
    setIsRequestingVerification(true);
    try {
      await mockApi.requestVerification();
      setStats((prev) => (prev ? { ...prev, verificationRequested: true } : prev));
    } catch (err) {
      const appErr = err as AppError;
      alert(appErr.message || 'Verification request failed.');
    } finally {
      setIsRequestingVerification(false);
    }
  };

  const handleAcceptErrand = async (id: string) => {
    try {
      await mockApi.updateErrandStatus(id, 'accept');
      loadDashboardData();
    } catch (err) {
      const appErr = err as AppError;
      alert(appErr.message || 'Failed to accept errand.');
    }
  };

  const handleRejectErrand = async () => {
    if (!rejectingErrandId) return;
    try {
      await mockApi.updateErrandStatus(rejectingErrandId, 'reject');
      setRejectingErrandId(null);
      loadDashboardData();
    } catch (err) {
      const appErr = err as AppError;
      alert(appErr.message || 'Failed to decline errand.');
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6 max-w-6xl mx-auto">
        <Skeleton variant="rectangular" className="h-32 rounded-3xl" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Skeleton variant="rectangular" className="h-44 rounded-2xl" />
          <Skeleton variant="rectangular" className="h-44 rounded-2xl" />
          <Skeleton variant="rectangular" className="h-44 rounded-2xl" />
        </div>
        <Skeleton variant="rectangular" className="h-64 rounded-2xl" />
      </div>
    );
  }

  // If provider has not created their listing yet
  if (!profile || !stats) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center">
        <div className="bg-white rounded-3xl p-8 border border-[#E6E7EB] shadow-sm space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-[#07080A] text-[#86EFAC] flex items-center justify-center mx-auto">
            <Briefcase className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-heading font-extrabold text-[#0F1115]">
            Set Up Your Provider Profile
          </h2>
          <p className="text-sm text-[#595E68] max-w-md mx-auto">
            Welcome to Nyeri Errands Connect! You must create your public listing before receiving errands from customers in Nyeri.
          </p>
          <div className="pt-2">
            <Link
              to="/provider/listing"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#07080A] hover:bg-[#1F242D] text-white text-sm font-bold shadow-md transition-all min-h-[44px]"
            >
              <span>Create Listing Now</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const pendingRequests = errands.filter((e) => e.status === 'pending');
  const isApproachingCommissionLimit =
    stats.commissionOwed >= 400 && !stats.commissionBlocked;

  return (
    <div className="space-y-6 w-full max-w-7xl 2xl:max-w-[1536px] pb-10">
      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs">
          {error}
        </div>
      )}

      {/* Commission Blocked Alert Banner */}
      {stats.commissionBlocked && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-5 text-rose-900 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-rose-100 rounded-xl text-rose-700 shrink-0 mt-0.5">
              <Ban className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-heading font-bold text-base text-rose-900">
                Account Blocked - Commission Balance Exceeded
              </h3>
              <p className="text-xs text-rose-800 mt-0.5 leading-relaxed">
                Your unpaid commission has reached <span className="font-bold">KES {stats.commissionOwed}</span> (limit is KES {COMMISSION_BLOCK_THRESHOLD}). You are hidden from customer directory searches and matching until you settle your outstanding balance.
              </p>
            </div>
          </div>
          <Link
            to="/provider/commission"
            className="px-5 py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shrink-0 shadow-sm transition-colors flex items-center gap-1.5"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Pay Commission Now</span>
          </Link>
        </div>
      )}

      {/* Approaching Commission Limit Warning */}
      {isApproachingCommissionLimit && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-amber-900 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <p className="text-xs font-medium">
              <span className="font-bold">Approaching Commission Limit:</span> You currently owe KES {stats.commissionOwed} of your KES {COMMISSION_BLOCK_THRESHOLD} threshold.
            </p>
          </div>
          <Link
            to="/provider/commission"
            className="text-xs font-bold text-amber-800 hover:underline shrink-0 flex items-center gap-1"
          >
            <span>Pay Now</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* Top Banner: Pure Black Hero */}
      <div className="relative overflow-hidden bg-black text-white rounded-3xl border border-white/20 p-6 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.75)]">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          {/* Provider & Service Info */}
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[#141414] border border-white/25 text-white flex items-center justify-center font-heading font-extrabold text-lg">
                {currentSession?.user.name.charAt(0) || 'P'}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl sm:text-2xl font-heading font-extrabold text-white">
                    {currentSession?.user.name}
                  </h1>
                  {stats.adminVerified && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#141414] border border-emerald-400/60 text-[#86EFAC]">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Verified
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 text-xs text-gray-200 font-medium mt-0.5 flex-wrap">
                  <span className="flex items-center gap-1 font-bold text-white">
                    <Briefcase className="w-3.5 h-3.5 text-[#22C55E]" />
                    {profile.serviceType}
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1 font-semibold text-gray-100">
                    <MapPin className="w-3.5 h-3.5 text-gray-200" />
                    {profile.area}
                  </span>
                  <span>•</span>
                  <span className="font-bold text-white">
                    KES {profile.price} standard
                  </span>
                  {profile.expressFee && (
                    <>
                      <span>•</span>
                      <span className="text-[#FCD34D] font-bold flex items-center gap-0.5">
                        <Zap className="w-3 h-3 text-[#F59E0B] fill-[#F59E0B]" />
                        KES {profile.expressFee} Express
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Quick Metrics Bar */}
            <div className="flex items-center gap-4 text-xs pt-1 flex-wrap">
              <div className="flex items-center gap-1.5">
                <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                <span className="font-heading font-bold text-white">
                  {stats.rating.toFixed(1)}
                </span>
                <span className="text-gray-200 font-medium">({stats.ratingCount} reviews)</span>
              </div>
              <span className="text-white/25">|</span>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
                <span className="font-bold text-white">
                  {stats.completedCount} completed errands
                </span>
              </div>
              <span className="text-white/25">|</span>
              <Link
                to="/provider/listing"
                className="text-white font-bold hover:text-[#86EFAC] underline underline-offset-2 flex items-center gap-0.5"
              >
                <span>Edit Listing</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          </div>

          {/* Right Controls: Availability & Express */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 bg-[#111111] p-4 rounded-2xl border border-white/20">
            {/* Availability Switch */}
            <div className="flex items-center justify-between sm:justify-start gap-3 pr-0 sm:pr-4 sm:border-r border-white/20">
              <div>
                <p className="text-xs font-bold text-white">Directory Status</p>
                <p className="text-[11px] text-gray-200 font-medium">
                  {stats.isAvailable ? 'Visible to customers' : 'Hidden from searches'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleToggleAvailability}
                disabled={isUpdatingAvailability}
                aria-label="Toggle availability"
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${stats.isAvailable ? 'bg-[#22C55E]' : 'bg-white/25'
                  } ${isUpdatingAvailability ? 'opacity-50' : ''}`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${stats.isAvailable ? 'translate-x-5' : 'translate-x-0'
                    }`}
                />
              </button>
            </div>

            {/* Express Toggle */}
            <div className="flex items-center justify-between sm:justify-start gap-3 pl-0 sm:pl-2">
              <div>
                <div className="flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <p className="text-xs font-bold text-white">Express Errands</p>
                </div>
                <p className="text-[11px] text-gray-200 font-medium">
                  {!stats.expressEligible
                    ? 'Not eligible'
                    : !stats.isAvailable
                      ? 'Paused (Offline)'
                      : stats.acceptsExpress
                        ? 'Active (30-min urgent)'
                        : 'Paused'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleToggleExpress}
                disabled={!stats.expressEligible || !stats.isAvailable || isUpdatingExpress}
                aria-label="Toggle express errands"
                title={
                  !stats.isAvailable
                    ? 'Turn directory availability on before enabling Express requests'
                    : undefined
                }
                className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${!stats.expressEligible || !stats.isAvailable
                  ? 'bg-white/15 cursor-not-allowed'
                  : stats.acceptsExpress
                    ? 'bg-[#F59E0B] cursor-pointer'
                    : 'bg-white/25 cursor-pointer'
                  } ${isUpdatingExpress ? 'opacity-50' : ''}`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${stats.expressEligible && stats.isAvailable && stats.acceptsExpress
                    ? 'translate-x-5'
                    : 'translate-x-0'
                    }`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Express Explanation / Verification CTA if not eligible */}
        {!stats.expressEligible && (
          <div className="relative z-10 mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs bg-[#111111] p-3.5 rounded-xl border border-white/20">
            <div className="flex items-start gap-2 text-[#FDE68A] font-medium">
              <Zap className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
              <span>
                <strong className="font-bold text-white">Why is Express locked?</strong> Express is available once you have a 4.0 rating from 5 errands, or an admin verifies you.
              </span>
            </div>
            {stats.verificationRequested ? (
              <span className="inline-flex items-center gap-1 font-bold text-white bg-[#1A1A1A] px-3 py-1 rounded-full border border-emerald-400/50 shrink-0">
                <Clock className="w-3.5 h-3.5 text-[#4ADE80]" />
                <span>Verification Pending</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={handleRequestVerification}
                disabled={isRequestingVerification}
                className="px-4 py-1.5 rounded-full bg-white hover:bg-[#F3F4F6] text-black font-bold text-xs shrink-0 shadow-xs transition-colors flex items-center gap-1 min-h-[36px]"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Request Express Verification</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Commission Owed */}
        <div className="bg-white rounded-2xl border border-[#E6E7EB] p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-[#595E68] text-xs">
              <span className="font-semibold">Commission Owed</span>
              <Coins className="w-4 h-4 text-[#047857]" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-heading font-extrabold text-[#0F1115]">
                KES {stats.commissionOwed}
              </span>
              <span className="text-xs text-[#7D838D]">/ KES {COMMISSION_BLOCK_THRESHOLD}</span>
            </div>
            {/* Progress bar towards KES 500 block */}
            <div className="w-full bg-[#ECEEF2] h-1.5 rounded-full mt-3 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${stats.commissionBlocked
                  ? 'bg-rose-500'
                  : stats.commissionOwed >= 400
                    ? 'bg-[#F59E0B]'
                    : 'bg-[#16A34A]'
                  }`}
                style={{
                  width: `${Math.min(100, (stats.commissionOwed / COMMISSION_BLOCK_THRESHOLD) * 100)}%`,
                }}
              />
            </div>
          </div>
          <div className="pt-4 flex items-center justify-between text-xs">
            <span className="text-[#595E68] text-[11px]">10% of confirmed fees</span>
            <Link
              to="/provider/commission"
              className="text-[#047857] font-bold hover:text-[#065F46] hover:underline flex items-center gap-1"
            >
              <span>Pay Now</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Incoming Requests */}
        <div className="bg-white rounded-2xl border border-[#E6E7EB] p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-[#595E68] text-xs">
              <span className="font-semibold">Pending Requests</span>
              <Inbox className="w-4 h-4 text-[#047857]" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-heading font-extrabold text-[#0F1115]">
                {pendingRequests.length}
              </span>
              <span className="text-xs text-[#595E68]">awaiting response</span>
            </div>
            <p className="text-xs text-[#595E68] mt-2">
              Respond promptly within 30 min (Express) or 12 hrs (Standard).
            </p>
          </div>
          <div className="pt-3 text-xs">
            <Link
              to="/provider/requests"
              className="text-[#047857] font-bold hover:text-[#065F46] hover:underline flex items-center gap-1"
            >
              <span>View All Requests</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Completed Errands */}
        <div className="bg-white rounded-2xl border border-[#E6E7EB] p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-[#595E68] text-xs">
              <span className="font-semibold">Completed Errands</span>
              <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
            </div>
            <div className="mt-2">
              <span className="text-2xl font-heading font-extrabold text-[#0F1115]">
                {stats.completedCount}
              </span>
            </div>
            <p className="text-xs text-[#595E68] mt-2">
              Confirmed completions by customers in Nyeri County.
            </p>
          </div>
          <div className="pt-3 text-xs text-[#7D838D] font-medium">
            Direct customer cash/M-Pesa payment
          </div>
        </div>

        {/* Community Rating */}
        <div className="bg-white rounded-2xl border border-[#E6E7EB] p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-[#595E68] text-xs">
              <span className="font-semibold">Average Rating</span>
              <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-heading font-extrabold text-[#0F1115]">
                {stats.rating.toFixed(1)}
              </span>
              <span className="text-xs text-[#595E68]">/ 5.0</span>
            </div>
            <p className="text-xs text-[#595E68] mt-2">
              Based on {stats.ratingCount} customer reviews.
            </p>
          </div>
          <div className="pt-3 text-xs text-[#7D838D]">
            {stats.rating >= 4.0 ? 'Qualifies for high-trust errands' : 'Threshold 4.0 for Express'}
          </div>
        </div>
      </div>

      {/* Upcoming Commitments Widget */}
      <UpcomingCommitments errands={errands} />

      {/* Incoming Requests Preview Section */}
      <div className="bg-white rounded-2xl border border-[#E6E7EB] p-5 shadow-xs">
        <div className="flex items-center justify-between pb-4 border-b border-[#ECEEF2]">
          <div className="flex items-center gap-2">
            <Inbox className="w-5 h-5 text-[#047857]" />
            <div>
              <h3 className="text-base font-heading font-bold text-[#0F1115]">
                Incoming Requests
              </h3>
              <p className="text-xs text-[#595E68]">
                Customers requesting your services
              </p>
            </div>
          </div>
          <Link
            to="/provider/requests"
            className="text-xs font-bold text-[#047857] hover:text-[#065F46] hover:underline flex items-center gap-1"
          >
            <span>Open Requests Center</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {pendingRequests.length === 0 ? (
          <div className="py-8 text-center text-[#595E68]">
            <Inbox className="w-10 h-10 mx-auto text-[#7D838D]/60 mb-2" />
            <p className="text-sm font-semibold text-[#0F1115]">No pending requests</p>
            <p className="text-xs text-[#595E68] mt-1 max-w-sm mx-auto">
              You are all caught up! New errand requests from customers will appear here in real time.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#ECEEF2] mt-2">
            {pendingRequests.map((errand) => (
              <div
                key={errand.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F7F7F8] rounded-xl px-2 transition-colors"
              >
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-[#0F1115]">
                      {errand.serviceType}
                    </span>
                    <span className="flex items-center gap-1 text-xs text-[#595E68]">
                      <MapPin className="w-3 h-3 text-[#7D838D]" />
                      {errand.area}
                    </span>
                    {errand.urgency === 'express' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 flex items-center gap-0.5">
                        <Zap className="w-2.5 h-2.5 fill-amber-700" />
                        Express (30m limit)
                      </span>
                    )}
                    {errand.urgency === 'scheduled' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 flex items-center gap-0.5">
                        <Clock className="w-2.5 h-2.5" />
                        Scheduled
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#595E68] line-clamp-1 mt-1">
                    {errand.description}
                  </p>
                  <div className="flex items-center gap-3 text-xs text-[#595E68] mt-1">
                    <span className="font-semibold text-[#0F1115]">
                      Fee: KES {errand.serviceFee}
                    </span>
                    <span>•</span>
                    <span>
                      Requested: {clock.formatEAT(errand.createdAt, 'h:mm a')}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => handleAcceptErrand(errand.id)}
                    className="px-3.5 py-1.5 rounded-full bg-[#07080A] hover:bg-[#1F242D] text-white text-xs font-bold shadow-xs transition-colors flex items-center gap-1 min-h-[36px]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Accept</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRejectingErrandId(errand.id)}
                    className="px-3.5 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold border border-rose-200 transition-colors flex items-center gap-1 min-h-[36px]"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Decline</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Analytics Charts Section (Errands per week, Ratings, Weekly Earnings) */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-5 h-5 text-[#047857]" />
          <h2 className="text-lg font-heading font-bold text-[#0F1115]">
            Performance Analytics (Last 8 Weeks)
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Chart 1: Errands per week */}
          <BarChartCard
            title="Errands Completed"
            subtitle="Weekly completed errands"
            data={stats.weeklyErrands}
            xKey="weekLabel"
            dataKey="count"
            barColor="#16A34A"
            valueFormatter={(val) => `${val} errands`}
            emptyMessage="No errands completed yet."
          />

          {/* Chart 2: Rating Distribution */}
          <BarChartCard
            title="Rating Distribution"
            subtitle="1 to 5 star ratings from customers"
            data={stats.ratingDistribution.map((d) => ({
              ...d,
              starLabel: `${d.score} Star${d.score === 1 ? '' : 's'}`,
            }))}
            xKey="starLabel"
            dataKey="count"
            barColor="#F59E0B"
            valueFormatter={(val) => `${val} reviews`}
            emptyMessage="No customer ratings yet."
          />

          {/* Chart 3: Net Earnings per week */}
          <LineChartCard
            title="Estimated Net Earnings"
            subtitle="Confirmed fee minus 10% commission"
            data={stats.weeklyEarnings}
            xKey="weekLabel"
            dataKey="earnings"
            lineColor="#16A34A"
            valueFormatter={(val) => `KES ${val}`}
            emptyMessage="No earnings recorded yet."
          />
        </div>
      </div>

      {/* Reject Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(rejectingErrandId)}
        title="Decline Errand Request"
        message="Are you sure you want to decline this errand request? The customer will be notified and given options to select another provider."
        confirmLabel="Decline Errand"
        cancelLabel="Go Back"
        isDestructive={true}
        onConfirm={handleRejectErrand}
        onCancel={() => setRejectingErrandId(null)}
      />
    </div>
  );
};

