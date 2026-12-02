import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Coins,
  CreditCard,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Smartphone,
  ShieldAlert,
  Receipt,
  Info,
  RefreshCw,
  X,
  ArrowRight,
} from 'lucide-react';
import { useAppStore } from '../../store';
import { mockApi } from '../../services/mockApi';
import { clock } from '../../services/clock';
import { realtime } from '../../services/realtime';
import { normalizeKenyanPhone } from '../../services/rules/validation';
import { COMMISSION_BLOCK_THRESHOLD } from '../../data/constants';
import { CommissionPayment, Errand } from '../../types';
import { EmptyState } from '../../components/common/EmptyState';
import { Skeleton } from '../../components/common/Skeleton';

export const ProviderCommissionPage: React.FC = () => {
  const navigate = useNavigate();
  const currentSession = useAppStore((state) => state.currentSession);
  const profiles = useAppStore((state) => state.profiles);

  // Check if provider has created a listing
  const profile = currentSession?.user
    ? profiles.find((p) => p.userId === currentSession.user.id)
    : undefined;

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [commissionOwed, setCommissionOwed] = useState<number>(profile?.commissionOwed || 0);
  const [isBlocked, setIsBlocked] = useState<boolean>(profile?.commissionBlocked || false);
  const [payments, setPayments] = useState<CommissionPayment[]>([]);
  const [confirmedErrands, setConfirmedErrands] = useState<Errand[]>([]);

  // Payment Modal State
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [paymentStep, setPaymentStep] = useState<'input' | 'processing' | 'result'>('input');
  const [mpesaPhone, setMpesaPhone] = useState<string>(currentSession?.user?.phone || '');
  const [waitTimedOut, setWaitTimedOut] = useState<boolean>(false);
  const [activePayment, setActivePayment] = useState<CommissionPayment | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Redirect to listing if no profile exists
  useEffect(() => {
    if (!isLoading && !profile) {
      navigate('/provider/listing');
    }
  }, [isLoading, profile, navigate]);

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);
      setLoadError(null);
      const [commData, errandsData] = await Promise.all([
        mockApi.getCommission(),
        mockApi.listMyErrands(),
        mockApi.getMyProfile().catch(() => null),
      ]);

      setCommissionOwed(commData.commissionOwed);
      setIsBlocked(commData.commissionBlocked);
      // Newest payments first
      const sortedPayments = [...commData.payments].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      setPayments(sortedPayments);

      // Filter to confirmed errands for the deductions ledger
      const confirmed = errandsData
        .filter((e) => e.status === 'confirmed')
        .sort((a, b) => new Date(b.completedAt || b.createdAt).getTime() - new Date(a.completedAt || a.createdAt).getTime());
      setConfirmedErrands(confirmed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load commission data.';
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Subscribe to realtime payment updates
  useEffect(() => {
    const unsub = realtime.subscribe('payment:updated', (payload) => {
      // Refresh list and profile balances
      loadData();

      // If active payment modal is waiting for this checkoutRequestId, advance to result
      if (activePayment && activePayment.checkoutRequestId === payload.checkoutRequestId) {
        setActivePayment((prev) =>
          prev
            ? {
              ...prev,
              status: payload.outcome,
              completedAt: clock.nowISO(),
            }
            : null,
        );
        setPaymentStep('result');
        setIsSubmitting(false);
      }
    });

    return () => {
      unsub();
    };
  }, [activePayment, loadData]);

  // Polling fallback during 'processing' step (polls server every 2.5s for callback completion)
  useEffect(() => {
    if (paymentStep !== 'processing' || !activePayment || waitTimedOut) return;

    let pollCount = 0;
    const maxPolls = 24; // 24 * 2.5s = 60 seconds

    const interval = setInterval(async () => {
      pollCount += 1;
      try {
        const commData = await mockApi.getCommission();
        const updated = commData.payments.find(
          (p) => p.id === activePayment.id || p.checkoutRequestId === activePayment.checkoutRequestId,
        );
        if (commData.commissionOwed === 0 || (updated && updated.status === 'success')) {
          clearInterval(interval);
          setActivePayment((prev) => (updated ? updated : prev ? { ...prev, status: 'success' } : null));
          setCommissionOwed(0);
          setIsBlocked(false);
          setPaymentStep('result');
          setIsSubmitting(false);
          loadData();
          return;
        }
        if (updated && (updated.status === 'failed' || updated.status === 'cancelled')) {
          clearInterval(interval);
          setActivePayment(updated);
          setPaymentStep('result');
          setIsSubmitting(false);
          loadData();
          return;
        }
      } catch {
        // ignore transient fetch error
      }

      if (pollCount >= maxPolls) {
        clearInterval(interval);
        setWaitTimedOut(true);
        loadData();
      }
    }, 2500);

    return () => {
      clearInterval(interval);
    };
  }, [paymentStep, activePayment, waitTimedOut, loadData]);

  // Handle open modal
  const handleOpenPayModal = () => {
    setPaymentStep('input');
    setMpesaPhone(currentSession?.user?.phone || '');
    setPaymentError(null);
    setIsSubmitting(false);
    setActivePayment(null);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setPaymentStep('input');
    setActivePayment(null);
    setPaymentError(null);
    loadData();
  };

  // Submit payment to Daraja STK Push
  const handleInitiatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentError(null);

    if (commissionOwed <= 0) {
      setPaymentError('No commission owed.');
      return;
    }

    let normalizedPhone: string | undefined;
    if (mpesaPhone.trim()) {
      const valid = normalizeKenyanPhone(mpesaPhone.trim());
      if (!valid) {
        setPaymentError('Please enter a valid Kenyan M-Pesa number (e.g. 0712345678 or +254712345678).');
        return;
      }
      normalizedPhone = valid;
    }

    try {
      setIsSubmitting(true);
      const pendingPayment = await mockApi.payCommission(undefined, normalizedPhone);
      setActivePayment(pendingPayment);
      setWaitTimedOut(false);
      setPaymentStep('processing');
    } catch (err: unknown) {
      setIsSubmitting(false);
      const message =
        err instanceof Error ? err.message : (err as { message?: string })?.message || 'Payment initiation failed.';
      setPaymentError(message);
    }
  };

  // Threshold math
  const thresholdPercentage = Math.min(
    100,
    Math.round((commissionOwed / COMMISSION_BLOCK_THRESHOLD) * 100),
  );
  const isApproachingThreshold = commissionOwed >= 400 && !isBlocked;

  return (
    <div className="w-full max-w-7xl 2xl:max-w-[1536px] py-2 sm:py-4 font-sans">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-extrabold text-[#0F1115]">
            Commission & Payments
          </h1>
          <p className="text-sm text-[#595E68] mt-1">
            Manage your 10% platform fee balance and settle securely via Safaricom M-Pesa.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="p-2.5 rounded-xl border border-[#E6E7EB] bg-white hover:bg-[#F7F7F8] text-[#595E68] transition-colors flex items-center justify-center min-h-[44px] min-w-[44px]"
            title="Refresh balance and payments"
            aria-label="Refresh balance and payments"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-[#047857]' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleOpenPayModal}
            disabled={commissionOwed <= 0 || isLoading}
            className={`px-5 py-2.5 rounded-full font-bold text-sm flex items-center gap-2 shadow-sm transition-all min-h-[44px] ${commissionOwed > 0
              ? 'bg-[#07080A] hover:bg-[#1F242D] text-white focus:ring-2 focus:ring-[#22C55E]/30'
              : 'bg-[#ECEEF2] text-[#7D838D] cursor-not-allowed border border-[#E6E7EB]'
              }`}
          >
            <CreditCard className="w-4 h-4" />
            <span>Pay Commission</span>
          </button>
        </div>
      </div>

      {/* Critical Status Alert Banners */}
      {loadError && (
        <div className="mb-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            <p className="text-xs font-semibold">{loadError}</p>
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

      {isBlocked && (
        <div className="mb-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-3.5 shadow-xs">
          <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-rose-800">
              Account Blocked from Receiving New Errands
            </h2>
            <p className="text-xs sm:text-sm text-rose-700 leading-relaxed">
              Your unpaid commission balance has reached or exceeded the KES {COMMISSION_BLOCK_THRESHOLD} threshold.
              You will not appear in customer searches or errand matching until you settle your outstanding balance below KES {COMMISSION_BLOCK_THRESHOLD}.
            </p>
            <button
              type="button"
              onClick={handleOpenPayModal}
              className="mt-2 text-xs font-bold text-rose-900 underline hover:no-underline inline-flex items-center gap-1"
            >
              <span>Pay now via M-Pesa STK Push</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {isApproachingThreshold && (
        <div className="mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-3.5 shadow-xs">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-amber-800">
              Approaching Commission Limit
            </h2>
            <p className="text-xs sm:text-sm text-amber-700 leading-relaxed">
              You owe KES {commissionOwed}. If your balance reaches KES {COMMISSION_BLOCK_THRESHOLD},
              your profile will be temporarily paused from receiving customer requests.
            </p>
          </div>
        </div>
      )}

      {/* Top Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        {/* Outstanding Balance Card */}
        <div className="bg-white rounded-2xl p-5 border border-[#E6E7EB] shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between text-[#595E68] mb-2 font-medium">
            <span className="text-xs font-bold uppercase tracking-wider text-[#595E68]">Outstanding Commission</span>
            <div className={`p-2 rounded-xl ${isBlocked ? 'bg-rose-100 text-rose-600' : 'bg-[#ECFDF5] text-[#065F46]'}`}>
              <Coins className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className={`text-3xl font-heading font-black ${isBlocked ? 'text-rose-600' : 'text-[#0F1115]'}`}>
              KES {commissionOwed}
            </span>
          </div>
          <p className="text-xs text-[#595E68] mt-1 font-medium">
            {commissionOwed === 0
              ? 'No outstanding balance owed.'
              : '10% fee deducted on confirmed errands.'}
          </p>

          {/* Quick Pay CTA inside card if balance > 0 */}
          {commissionOwed > 0 && (
            <button
              type="button"
              onClick={handleOpenPayModal}
              className="mt-4 w-full py-2.5 px-3 rounded-full bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#065F46] text-xs font-bold border border-[#A7F3D0] flex items-center justify-center gap-1.5 transition-colors min-h-[40px]"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Settle via M-Pesa STK Push</span>
            </button>
          )}
        </div>

        {/* Threshold Progress Card */}
        <div className="bg-white rounded-2xl p-5 border border-[#E6E7EB] shadow-xs">
          <div className="flex items-center justify-between text-[#595E68] mb-2 font-medium">
            <span className="text-xs font-bold uppercase tracking-wider text-[#595E68]">Blocking Threshold</span>
            <span className="text-xs font-bold text-[#0F1115]">
              Limit: KES {COMMISSION_BLOCK_THRESHOLD}
            </span>
          </div>

          <div className="flex items-baseline justify-between mb-2">
            <span className="text-sm font-bold text-[#0F1115]">
              {thresholdPercentage}% of limit
            </span>
            <span className="text-xs font-semibold text-[#595E68]">
              {Math.max(0, COMMISSION_BLOCK_THRESHOLD - commissionOwed)} KES remaining
            </span>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-3 bg-[#F7F7F8] rounded-full overflow-hidden p-0.5 border border-[#E6E7EB]">
            <div
              className={`h-full rounded-full transition-all duration-500 ${isBlocked
                ? 'bg-rose-500'
                : isApproachingThreshold
                  ? 'bg-[#F59E0B]'
                  : 'bg-[#16A34A]'
                }`}
              style={{ width: `${thresholdPercentage}%` }}
              role="progressbar"
              aria-valuenow={thresholdPercentage}
              aria-valuemin={0}
              aria-valuemax={100}
            />
          </div>

          <p className="text-[11px] text-[#595E68] mt-2.5 leading-relaxed font-medium">
            Providers with KES {COMMISSION_BLOCK_THRESHOLD}+ unpaid fees cannot receive customer requests. Availability resumes immediately once paid.
          </p>
        </div>

        {/* How It Works Card */}
        <div className="bg-white rounded-2xl p-5 border border-[#E6E7EB] shadow-xs">
          <div className="flex items-center gap-2 text-[#0F1115] mb-2 font-bold text-xs uppercase tracking-wider">
            <Info className="w-4 h-4 text-[#047857]" />
            <span>Direct Settlement Rule</span>
          </div>
          <p className="text-xs text-[#595E68] leading-relaxed mb-3 font-normal">
            Customers pay you directly in cash or M-Pesa outside this platform. The platform collects only a 10% facilitation commission after the customer confirms errand completion.
          </p>
          <div className="p-2.5 rounded-xl bg-[#F7F7F8] border border-[#E6E7EB] text-[11px] text-[#595E68] space-y-1 font-medium">
            <div className="flex justify-between">
              <span>Example Errand Fee:</span>
              <span className="font-bold text-[#0F1115]">KES 350</span>
            </div>
            <div className="flex justify-between text-[#047857] font-bold">
              <span>Platform 10% Commission:</span>
              <span className="font-bold">KES 35</span>
            </div>
            <div className="flex justify-between text-[#0F1115] font-semibold border-t border-[#E6E7EB] pt-1">
              <span>Your Net Earnings:</span>
              <span>KES 315</span>
            </div>
          </div>
        </div>
      </div>

      {/* Payment History Section */}
      <div className="bg-white rounded-2xl border border-[#E6E7EB] shadow-xs overflow-hidden mb-8">
        <div className="p-5 border-b border-[#ECEEF2] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-[#047857]" />
            <h2 className="text-base font-heading font-bold text-[#0F1115]">
              M-Pesa Payment Receipts
            </h2>
          </div>
          <span className="text-xs font-semibold text-[#595E68]">
            {payments.length} {payments.length === 1 ? 'payment' : 'payments'} recorded
          </span>
        </div>

        {isLoading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} variant="rectangular" className="h-10 w-full rounded-xl" />
            ))}
          </div>
        ) : payments.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No Payment History Yet"
              description="When you settle platform commissions via Safaricom M-Pesa, your official transaction receipts will be logged here."
              actionText={commissionOwed > 0 ? 'Pay Outstanding Balance' : undefined}
              onAction={commissionOwed > 0 ? handleOpenPayModal : undefined}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F7F8] text-[#595E68] font-bold uppercase tracking-wider border-b border-[#E6E7EB]">
                <tr>
                  <th className="py-3 px-4">Date & Time (EAT)</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">M-Pesa Receipt</th>
                  <th className="py-3 px-4">Phone Number</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEF2] text-[#0F1115]">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F7F7F8] transition-colors">
                    <td className="py-3.5 px-4 font-mono">
                      {clock.formatEAT(p.completedAt || p.createdAt, 'd MMM yyyy, h:mm a')}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-[#0F1115]">
                      KES {p.amount}
                    </td>
                    <td className="py-3.5 px-4">
                      {p.mpesaReceipt ? (
                        <span className="font-mono bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] px-2 py-0.5 rounded-md font-bold">
                          {p.mpesaReceipt}
                        </span>
                      ) : (
                        <span className="text-[#7D838D]">-</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[#595E68]">
                      {p.phone}
                    </td>
                    <td className="py-3.5 px-4">
                      {p.status === 'success' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46]">
                          <CheckCircle2 className="w-3 h-3" />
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
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#ECEEF2] text-[#595E68]">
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

      {/* Confirmed Errands Breakdown Ledger */}
      <div className="bg-white rounded-2xl border border-[#E6E7EB] shadow-xs overflow-hidden">
        <div className="p-5 border-b border-[#ECEEF2] flex items-center justify-between">
          <div>
            <h2 className="text-base font-heading font-bold text-[#0F1115]">
              Errand Fee & Commission Breakdown
            </h2>
            <p className="text-xs text-[#595E68] mt-0.5">
              Past errands where customer confirmation created a 10% platform commission deduction.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#595E68]">
            {confirmedErrands.length} confirmed
          </span>
        </div>

        {isLoading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} variant="rectangular" className="h-10 w-full rounded-xl" />
            ))}
          </div>
        ) : confirmedErrands.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No Confirmed Errands Yet"
              description="When customers confirm completion of your errands, the 10% platform commission deductions will be listed here."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F7F8] text-[#595E68] font-bold uppercase tracking-wider border-b border-[#E6E7EB]">
                <tr>
                  <th className="py-3 px-4">Errand</th>
                  <th className="py-3 px-4">Service & Area</th>
                  <th className="py-3 px-4">Confirmed Date</th>
                  <th className="py-3 px-4">Total Fee</th>
                  <th className="py-3 px-4">10% Commission</th>
                  <th className="py-3 px-4">Your Net Earnings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEF2] text-[#0F1115]">
                {confirmedErrands.map((e) => {
                  const comm = e.commissionAmount || Math.round(e.serviceFee * 0.10);
                  const net = e.serviceFee - comm;
                  return (
                    <tr key={e.id} className="hover:bg-[#F7F7F8] transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-[#0F1115]">
                        #{e.id.substring(0, 8)}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="font-semibold text-[#0F1115]">{e.serviceType}</span>
                        <span className="text-[#595E68] block text-[11px]">{e.area}</span>
                      </td>
                      <td className="py-3.5 px-4 font-mono">
                        {clock.formatEAT(e.completedAt || e.createdAt, 'd MMM yyyy, h:mm a')}
                      </td>
                      <td className="py-3.5 px-4 font-semibold">
                        KES {e.serviceFee}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-rose-600">
                        - KES {comm}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-[#047857]">
                        KES {net}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pay Commission Modal (Safaricom Daraja Simulation) */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#07080A]/75 backdrop-blur-xs animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pay-commission-modal-title"
        >
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-[#E6E7EB] relative">
            <button
              type="button"
              onClick={handleCloseModal}
              disabled={paymentStep === 'processing'}
              className="absolute top-5 right-5 p-2 rounded-full text-[#7D838D] hover:text-[#0F1115] hover:bg-[#F7F7F8] transition-colors disabled:opacity-50"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Step 1: Confirm Payment */}
            {paymentStep === 'input' && (
              <div>
                <div className="w-12 h-12 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] flex items-center justify-center mb-4">
                  <CreditCard className="w-6 h-6" />
                </div>

                <h3 id="pay-commission-modal-title" className="text-xl font-heading font-extrabold text-[#0F1115]">
                  Pay Platform Commission
                </h3>
                <p className="text-xs text-[#595E68] mt-1">
                  Settle your full outstanding balance via Safaricom M-Pesa STK Push. An instant PIN prompt will appear on your registered phone.
                </p>

                <div className="mt-5 space-y-4">
                  <div className="p-4 rounded-2xl bg-[#07080A] text-white border border-white/15 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#A0A6B1]">Amount Due:</span>
                      <span className="text-lg font-bold text-[#86EFAC]">
                        KES {commissionOwed}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#A0A6B1]">Status:</span>
                      <span className={`font-bold ${isBlocked ? 'text-rose-400' : 'text-[#86EFAC]'}`}>
                        {isBlocked ? 'Suspended (Over Threshold)' : 'Active'}
                      </span>
                    </div>
                    <div className="border-t border-white/15 pt-2.5 flex items-center gap-2 text-[11px] text-[#A0A6B1]">
                      <Smartphone className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                      <span>STK prompt will be sent directly to your M-Pesa phone.</span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="mpesa-phone-input"
                      className="block text-xs font-bold text-[#000000]"
                    >
                      M-Pesa Phone Number
                    </label>
                    <input
                      id="mpesa-phone-input"
                      type="tel"
                      value={mpesaPhone}
                      onChange={(e) => setMpesaPhone(e.target.value)}
                      placeholder="0712345678 or +254712345678"
                      disabled={isSubmitting}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D7DD] text-sm text-[#000000] bg-white focus:ring-2 focus:ring-[#000000]/15 focus:border-[#000000]"
                    />
                  </div>

                  {paymentError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold space-y-1.5">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>{paymentError}</span>
                      </div>
                      {paymentError.toLowerCase().includes('already pending') && (
                        <p className="text-[11px] text-rose-600 font-normal">
                          If your handset prompt timed out or was not received, it will automatically clear after 2 minutes.{' '}
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentError(null);
                              loadData();
                            }}
                            className="underline font-bold hover:text-rose-900"
                          >
                            Refresh now
                          </button>
                        </p>
                      )}
                    </div>
                  )}

                  <div className="flex gap-3 pt-2">
                    <button
                      type="button"
                      onClick={handleCloseModal}
                      className="flex-1 py-3 px-4 rounded-full border border-[#E6E7EB] font-bold text-xs text-[#595E68] hover:bg-[#F7F7F8] transition-colors min-h-[44px]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleInitiatePayment}
                      disabled={isSubmitting || commissionOwed <= 0}
                      className="flex-1 py-3 px-4 rounded-full bg-[#07080A] hover:bg-[#1F242D] text-white font-bold text-xs shadow-md transition-colors flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50"
                    >
                      {isSubmitting ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <span>Pay KES {commissionOwed}</span>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: Processing STK Push */}
            {paymentStep === 'processing' && (
              <div className="py-6 text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] flex items-center justify-center mx-auto animate-pulse">
                  <Smartphone className="w-8 h-8" />
                </div>

                <div className="space-y-1">
                  <h3 className="text-lg font-heading font-extrabold text-[#0F1115]">
                    Check Your Phone
                  </h3>
                  <p className="text-xs text-[#595E68] max-w-xs mx-auto">
                    A Safaricom STK Push request for <span className="font-bold text-[#0F1115]">KES {activePayment?.amount || commissionOwed}</span> was accepted.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-[#F7F7F8] border border-[#E6E7EB] max-w-xs mx-auto space-y-2">
                  {waitTimedOut ? (
                    <>
                      <div className="flex items-center justify-center gap-2 text-xs font-bold text-amber-700">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>No confirmation from Safaricom yet</span>
                      </div>
                      <p className="text-[11px] text-[#595E68]">
                        Your balance has not changed. If you completed the PIN prompt, it will update as soon as Safaricom confirms. You can close this window and refresh later.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setWaitTimedOut(false);
                          loadData();
                        }}
                        className="text-[11px] font-bold text-[#047857] underline"
                      >
                        Keep waiting
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-center gap-2 text-xs font-bold text-[#047857]">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Waiting for Safaricom confirmation...</span>
                      </div>
                      <p className="text-[11px] text-[#595E68]">
                        Enter your M-Pesa PIN if prompted. This window updates automatically once Safaricom confirms.
                      </p>
                    </>
                  )}
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    className="px-5 py-2.5 rounded-full border border-[#E6E7EB] text-xs font-semibold text-[#595E68] hover:bg-[#F7F7F8] transition-colors min-h-[44px]"
                  >
                    Dismiss / Check Later
                  </button>
                </div>
              </div>
            )}

            {/* Step 3: Result (Success, Failed, or Cancelled) */}
            {paymentStep === 'result' && activePayment && (
              <div className="py-4 text-center space-y-4">
                {activePayment.status === 'success' && (
                  <>
                    <div className="w-16 h-16 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#16A34A] flex items-center justify-center mx-auto">
                      <CheckCircle2 className="w-8 h-8" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-lg font-heading font-extrabold text-[#0F1115]">
                        Payment Successful!
                      </h3>
                      <p className="text-xs text-[#595E68]">
                        Platform commission of <span className="font-bold text-[#0F1115]">KES {activePayment.amount}</span> has been credited.
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-[#F7F7F8] border border-[#E6E7EB] text-left text-xs space-y-2">
                      <div className="flex justify-between">
                        <span className="text-[#595E68]">M-Pesa Receipt:</span>
                        <span className="font-mono font-bold text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 rounded-md">
                          {activePayment.mpesaReceipt || 'QHDCONFIRMED'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#595E68]">Updated Balance:</span>
                        <span className="font-bold text-[#0F1115]">
                          KES {Math.max(0, commissionOwed - activePayment.amount)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#595E68]">Account Status:</span>
                        <span className="font-bold text-[#047857]">
                          {Math.max(0, commissionOwed - activePayment.amount) < COMMISSION_BLOCK_THRESHOLD
                            ? 'Active (Unblocked)'
                            : 'Blocked'}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleCloseModal}
                      className="w-full py-3 px-4 rounded-full bg-[#07080A] hover:bg-[#1F242D] text-white font-bold text-xs shadow-md transition-colors min-h-[44px]"
                    >
                      Done
                    </button>
                  </>
                )}

                {activePayment.status === 'failed' && (
                  <>
                    <div className="w-16 h-16 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
                      <XCircle className="w-8 h-8" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-lg font-heading font-extrabold text-rose-900">
                        Payment Failed
                      </h3>
                      <p className="text-xs text-rose-700">
                        The M-Pesa STK transaction could not be completed. Your commission balance remains unchanged.
                      </p>
                    </div>

                    <div className="flex gap-3 pt-2">
                      <button
                        type="button"
                        onClick={handleCloseModal}
                        className="flex-1 py-3 px-4 rounded-full border border-[#E6E7EB] font-bold text-xs text-[#595E68] hover:bg-[#F7F7F8] transition-colors min-h-[44px]"
                      >
                        Close
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentStep('input');
                          setPaymentError(null);
                        }}
                        className="flex-1 py-3 px-4 rounded-full bg-[#07080A] hover:bg-[#1F242D] text-white font-bold text-xs shadow-md transition-colors min-h-[44px]"
                      >
                        Try Again
                      </button>
                    </div>
                  </>
                )}

                {activePayment.status === 'cancelled' && (
                  <>
                    <div className="w-16 h-16 rounded-full bg-[#ECEEF2] text-[#595E68] flex items-center justify-center mx-auto">
                      <X className="w-8 h-8" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-lg font-heading font-extrabold text-[#0F1115]">
                        Payment Request Cancelled
                      </h3>
                      <p className="text-xs text-[#595E68]">
                        The STK Push prompt was cancelled or timed out on your phone.
                      </p>
                    </div>

                    <div className="flex gap-3 pt-2">
                      <button
                        type="button"
                        onClick={handleCloseModal}
                        className="flex-1 py-3 px-4 rounded-full border border-[#E6E7EB] font-bold text-xs text-[#595E68] hover:bg-[#F7F7F8] transition-colors min-h-[44px]"
                      >
                        Close
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentStep('input');
                          setPaymentError(null);
                        }}
                        className="flex-1 py-3 px-4 rounded-full bg-[#07080A] hover:bg-[#1F242D] text-white font-bold text-xs shadow-md transition-colors min-h-[44px]"
                      >
                        Retry Payment
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

