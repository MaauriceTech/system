import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { mockApi } from '../../services/mockApi';
import { clock } from '../../services/clock';
import { Errand, ProviderProfile, Rating, Report, User } from '../../types';
import { RatingStars } from '../../components/common/RatingStars';
import { Toast } from '../../components/common/Toast';
import { Skeleton } from '../../components/common/Skeleton';
import { formatDisplayName } from '../../utils/formatters';
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Flag,
  Send,
  Star,
  X,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
} from 'lucide-react';

export const RateErrandPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ id: string; type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const [errand, setErrand] = useState<Errand | null>(null);
  const [provider, setProvider] = useState<User | null>(null);
  const [providerProfile, setProviderProfile] = useState<ProviderProfile | null>(null);
  const [existingRating, setExistingRating] = useState<Rating | null>(null);
  const [existingReport, setExistingReport] = useState<Report | null>(null);

  // Rating Form State
  const [score, setScore] = useState<1 | 2 | 3 | 4 | 5 | 0>(0);
  const [comment, setComment] = useState('');
  const [isSubmittingRating, setIsSubmittingRating] = useState(false);

  // Reporting Form State
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportError, setReportError] = useState<string | null>(null);
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);

  // Proof Modal
  const [showProofPreview, setShowProofPreview] = useState(false);

  const loadData = useCallback(async () => {
    if (!id) return;
    try {
      setLoading(true);
      setError(null);
      const data = await mockApi.getErrand(id);
      setErrand(data.errand);
      setProvider(data.provider);
      setProviderProfile(data.providerProfile);
      setExistingRating(data.rating || null);
      setExistingReport(data.report || null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load errand details.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Handle Manual Confirmation if errand is completed but not yet confirmed
  const handleConfirmCompletion = async () => {
    if (!errand) return;
    try {
      setError(null);
      const updated = await mockApi.updateErrandStatus(errand.id, 'confirm');
      setErrand(updated);
      setToast({
        id: `t_${Date.now()}`,
        type: 'success',
        message: 'Errand confirmed! You can now submit your rating.',
      });
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to confirm errand.';
      setError(msg);
    }
  };

  // Handle Rating Submission
  const handleSubmitRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!errand) return;

    if (score === 0) {
      setError('Please select a star rating between 1 and 5.');
      return;
    }

    if (comment.trim().length > 300) {
      setError('Comments must not exceed 300 characters.');
      return;
    }

    try {
      setIsSubmittingRating(true);
      setError(null);
      const created = await mockApi.submitRating(errand.id, score, comment.trim());
      setExistingRating(created);
      setToast({
        id: `t_${Date.now()}`,
        type: 'success',
        message: 'Thank you! Your rating and review have been published.',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to submit rating.';
      setError(msg);
    } finally {
      setIsSubmittingRating(false);
    }
  };

  // Handle Report Submission
  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!errand) return;

    const trimmed = reportReason.trim();
    if (trimmed.length < 10 || trimmed.length > 500) {
      setReportError('Report reason must be between 10 and 500 characters.');
      return;
    }

    try {
      setIsSubmittingReport(true);
      setReportError(null);
      const rep = await mockApi.reportErrand(errand.id, trimmed);
      setExistingReport(rep);
      setReportReason('');
      setToast({
        id: `t_${Date.now()}`,
        type: 'success',
        message: 'Your report has been submitted to administrators for review.',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to submit report.';
      setReportError(msg);
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const getScoreDescription = (s: number) => {
    switch (s) {
      case 1:
        return '1 star - Poor';
      case 2:
        return '2 stars - Fair';
      case 3:
        return '3 stars - Good';
      case 4:
        return '4 stars - Very Good';
      case 5:
        return '5 stars - Excellent!';
      default:
        return 'Select a rating';
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <Skeleton className="h-8 w-48 mb-6" />
        <Skeleton className="h-44 w-full rounded-2xl mb-6" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (error && !errand) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center">
        <AlertCircle className="mx-auto h-12 w-12 text-rose-500" />
        <h2 className="mt-4 text-lg font-bold text-slate-900">Unable to load errand</h2>
        <p className="mt-2 text-sm text-slate-600">{error}</p>
        <button
          onClick={() => navigate('/errands')}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Return to My Errands</span>
        </button>
      </div>
    );
  }

  if (!errand || !provider || !providerProfile) {
    return null;
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50">
          <Toast toast={toast} onDismiss={() => setToast(null)} />
        </div>
      )}

      {/* Navigation header */}
      <div className="mb-6 flex items-center justify-between">
        <Link
          to={`/errands/${errand.id}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1F2937] hover:text-[#047857] transition"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Errand</span>
        </Link>
        <span className="text-xs font-semibold text-[#374151]">Errand #{errand.id.slice(-6)}</span>
      </div>

      {/* Main Title */}
      <div className="mb-6">
        <h1 className="text-2xl font-extrabold text-[#000000] sm:text-3xl font-heading">
          Rate & Review Errand
        </h1>
        <p className="mt-1 text-sm text-[#1F2937]">
          Share your feedback to help maintain quality and trust across Nyeri.
        </p>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div className="flex-1">
            <p className="font-semibold">Review Error</p>
            <p className="mt-0.5">{error}</p>
          </div>
          <button onClick={() => setError(null)} className="text-rose-600 hover:text-rose-800">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Errand Summary Header Card */}
      <div className="mb-8 rounded-2xl border border-[#E6E7EB] bg-white p-5 shadow-xs">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#000000] font-bold text-[#86EFAC] text-base">
              {provider.name.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <p className="font-bold text-[#000000]">{formatDisplayName(provider.name)}</p>
              <div className="flex items-center gap-2 text-xs text-[#1F2937] mt-0.5">
                <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
                  <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                  {providerProfile.rating.toFixed(1)}
                </span>
                <span>•</span>
                <span>{providerProfile.completedCount} completed</span>
              </div>
            </div>
          </div>

          <div className="text-right">
            <span className="inline-flex rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] px-2.5 py-1 text-xs font-semibold text-[#065F46]">
              {errand.serviceType}
            </span>
            <p className="mt-1 font-bold text-[#000000]">{clock.formatMoney(errand.serviceFee)}</p>
          </div>
        </div>

        <div className="mt-4 border-t border-[#ECEEF2] pt-3 text-xs text-[#1F2937] flex flex-wrap items-center justify-between gap-2">
          <span>Area: <strong className="text-[#000000]">{errand.area}</strong></span>
          {errand.completedAt && (
            <span>Completed: <strong className="text-[#000000]">{clock.formatEAT(errand.completedAt)}</strong></span>
          )}
        </div>

        {/* Completion Proof Attachment */}
        {errand.proofUrl && (
          <div className="mt-4 rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#000000]">Completion Proof Photo</span>
              <button
                type="button"
                onClick={() => setShowProofPreview(true)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857] hover:underline"
              >
                <span>View Photo</span>
                <ExternalLink className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Errand State Checks */}
      {errand.status === 'completed' && !existingRating && (
        <div className="mb-8 rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="flex-1">
              <h2 className="text-sm font-bold text-amber-900">Confirmation Required</h2>
              <p className="mt-1 text-xs text-amber-800 leading-relaxed">
                This errand has been marked completed by the provider. Please confirm that you are satisfied with the errand to release commission and publish your rating.
              </p>
              <button
                type="button"
                onClick={handleConfirmCompletion}
                className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#000000] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1F1F1F]"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Confirm Completion Now</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {errand.status !== 'completed' && errand.status !== 'confirmed' && (
        <div className="mb-8 rounded-2xl border border-[#E6E7EB] bg-[#F7F7F8] p-6 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-[#374151]" />
          <h2 className="mt-2 text-base font-bold text-[#000000]">Errand Not Ready for Rating</h2>
          <p className="mt-1 text-xs text-[#1F2937]">
            Ratings can only be submitted for completed and confirmed errands.
          </p>
          <button
            type="button"
            onClick={() => navigate(`/errands/${errand.id}`)}
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#000000] hover:bg-[#1F1F1F] px-4 py-2 text-xs font-semibold text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Go to Errand Details</span>
          </button>
        </div>
      )}

      {/* Case 1: Already Rated */}
      {existingRating && (
        <div className="mb-8 rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-6">
          <div className="flex items-center gap-2 text-[#065F46]">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[#16A34A]" />
            <h2 className="text-base font-bold">Review Submitted</h2>
          </div>
          <p className="mt-1 text-xs text-[#047857]">
            You reviewed this errand on {clock.formatEAT(existingRating.createdAt)}. Thank you for your feedback!
          </p>

          <div className="mt-4 rounded-xl border border-[#A7F3D0] bg-white p-4">
            <div className="flex items-center gap-2">
              <RatingStars score={existingRating.score} size="lg" />
              <span className="text-sm font-bold text-[#000000]">
                {existingRating.score} / 5 stars
              </span>
            </div>
            {existingRating.comment ? (
              <p className="mt-3 text-sm text-[#000000] italic border-l-2 border-[#16A34A] pl-3">
                &ldquo;{existingRating.comment}&rdquo;
              </p>
            ) : (
              <p className="mt-2 text-xs text-[#374151] italic">No written comment provided.</p>
            )}
          </div>

          <div className="mt-5">
            <Link
              to={`/errands/${errand.id}`}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#000000] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1F1F1F]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Return to Errand Details</span>
            </Link>
          </div>
        </div>
      )}

      {/* Case 2: Errand is Confirmed and Ready to Rate */}
      {errand.status === 'confirmed' && !existingRating && (
        <form onSubmit={handleSubmitRating} className="mb-8 rounded-2xl border border-[#E6E7EB] bg-white p-6 shadow-xs">
          <h2 className="text-lg font-bold text-[#000000]">Rate Provider Performance</h2>
          <p className="mt-0.5 text-xs text-[#1F2937]">
            Select a star rating from 1 to 5 for {formatDisplayName(provider.name)}.
          </p>

          {/* Interactive Star Picker */}
          <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border border-[#ECEEF2] bg-[#F7F7F8] p-6">
            <div className="flex items-center gap-2" role="radiogroup" aria-label="Errand Rating">
              {[1, 2, 3, 4, 5].map((starValue) => (
                <button
                  key={starValue}
                  type="button"
                  role="radio"
                  aria-checked={score === starValue}
                  aria-label={`${starValue} star${starValue > 1 ? 's' : ''}`}
                  onClick={() => setScore(starValue as 1 | 2 | 3 | 4 | 5)}
                  className="p-2 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-[#22C55E] transition hover:scale-115 active:scale-95"
                >
                  <Star
                    className={`h-9 w-9 transition ${
                      starValue <= score
                        ? 'fill-amber-400 text-amber-500'
                        : 'fill-[#E6E7EB] text-[#DCE0E6] hover:text-amber-300'
                    }`}
                  />
                </button>
              ))}
            </div>

            <span className="mt-3 text-sm font-bold text-[#000000]">
              {getScoreDescription(score)}
            </span>
          </div>

          {/* Optional Review Comment */}
          <div className="mt-6">
            <div className="flex items-center justify-between">
              <label htmlFor="rating-comment" className="text-xs font-bold uppercase tracking-wider text-[#000000]">
                Review Comment (Optional)
              </label>
              <span className={`text-xs ${comment.length > 300 ? 'text-rose-600 font-bold' : 'text-[#1F2937]'}`}>
                {comment.length} / 300
              </span>
            </div>
            <textarea
              id="rating-comment"
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={300}
              placeholder={`Share details about ${formatDisplayName(provider.name)}'s speed, communication, and errand quality...`}
              className="mt-2 w-full rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] p-3 text-sm text-[#000000] placeholder:text-[#374151] focus:border-[#047857] focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-[#16A34A]"
            />
          </div>

          {/* Submit Rating Action */}
          <div className="mt-6 flex items-center justify-end gap-3 border-t border-[#ECEEF2] pt-5">
            <button
              type="submit"
              disabled={score === 0 || isSubmittingRating}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#000000] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#1F1F1F] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmittingRating ? (
                <span>Submitting Review...</span>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>Submit Review</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Problem Reporting Section (T-5.3) */}
      <div className="rounded-2xl border border-[#E6E7EB] bg-white p-5 shadow-xs">
        <button
          type="button"
          onClick={() => setIsReportOpen(!isReportOpen)}
          className="flex w-full items-center justify-between text-left focus:outline-hidden"
        >
          <div className="flex items-center gap-2 text-[#000000]">
            <Flag className="h-4 w-4 text-rose-600" />
            <span className="text-sm font-bold">Have an issue? Report this errand</span>
          </div>
          {isReportOpen ? (
            <ChevronUp className="h-4 w-4 text-[#1F2937]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#1F2937]" />
          )}
        </button>

        {isReportOpen && (
          <div className="mt-4 border-t border-[#ECEEF2] pt-4">
            {existingReport ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-rose-700" />
                  <span className="text-xs font-bold uppercase tracking-wider text-rose-900">
                    Report Status: {existingReport.status.toUpperCase()}
                  </span>
                </div>
                <p className="mt-2 text-xs text-[#000000]">
                  <strong>Reason submitted:</strong> {existingReport.reason}
                </p>
                <p className="mt-1 text-[11px] text-[#1F2937]">
                  Submitted on {clock.formatEAT(existingReport.createdAt)}
                  {existingReport.reviewedAt && ` • Reviewed on ${clock.formatEAT(existingReport.reviewedAt)}`}
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmitReport}>
                <p className="text-xs text-[#1F2937] leading-relaxed mb-3">
                  If there was a serious problem (e.g. damaged goods, unresponsiveness, or misconduct), report it here. Administrators review all reports.
                </p>

                {reportError && (
                  <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 flex items-center justify-between">
                    <span>{reportError}</span>
                    <button type="button" onClick={() => setReportError(null)}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <div className="mb-3">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label htmlFor="report-reason" className="font-semibold text-[#000000]">
                      Reason for report (10 to 500 characters)
                    </label>
                    <span className={reportReason.trim().length < 10 || reportReason.trim().length > 500 ? 'text-amber-600' : 'text-[#1F2937]'}>
                      {reportReason.trim().length} / 500
                    </span>
                  </div>
                  <textarea
                    id="report-reason"
                    rows={3}
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    maxLength={500}
                    placeholder="Describe the issue in detail..."
                    className="w-full rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] p-2.5 text-xs text-[#000000] placeholder:text-[#374151] focus:border-rose-600 focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-rose-600"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isSubmittingReport || reportReason.trim().length < 10}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSubmittingReport ? 'Submitting Report...' : 'Submit Report to Admin'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Proof Photo Modal */}
      {showProofPreview && errand.proofUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#000000]/75 backdrop-blur-xs p-4">
          <div className="relative max-w-xl w-full rounded-2xl border border-[#E6E7EB] bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-[#000000]">Completion Proof Photo</h3>
              <button
                type="button"
                onClick={() => setShowProofPreview(false)}
                className="p-1 rounded-lg text-[#1F2937] hover:bg-[#F7F7F8]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src={errand.proofUrl}
              alt="Completion proof full"
              className="max-h-[70vh] w-full object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};

