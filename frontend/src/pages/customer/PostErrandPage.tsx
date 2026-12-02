import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Briefcase,
  MapPin,
  Clock,
  Zap,
  Calendar,
  AlertCircle,
  ArrowRight,
  Info,
  UserCheck,
} from 'lucide-react';
import { SERVICE_TYPES, AREAS, DESCRIPTION_MIN_LENGTH, DESCRIPTION_MAX_LENGTH } from '../../data/constants';
import { ServiceType, Area, Urgency, AppError } from '../../types';
import { mockApi } from '../../services/mockApi';
import { useAppStore } from '../../store';
import { clock } from '../../services/clock';
import { ServiceCategoryIcon } from '../../components/common/ServiceCategoryIcon';
import { formatDisplayName } from '../../utils/formatters';

export const PostErrandPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const providerIdParam = searchParams.get('providerId');
  const retryOfParam = searchParams.get('retryOf');
  const serviceParamRaw = searchParams.get('service');
  const serviceParam =
    serviceParamRaw && SERVICE_TYPES.includes(serviceParamRaw as ServiceType)
      ? (serviceParamRaw as ServiceType)
      : null;
  const areaParamRaw = searchParams.get('area');
  const areaParam =
    areaParamRaw && AREAS.includes(areaParamRaw as Area) ? (areaParamRaw as Area) : null;
  const urgencyParamRaw = searchParams.get('urgency');
  const urgencyParam: Urgency | null =
    urgencyParamRaw === 'standard' || urgencyParamRaw === 'scheduled' || urgencyParamRaw === 'express'
      ? urgencyParamRaw
      : null;
  const scheduledForParam = searchParams.get('scheduledFor');
  const descriptionParam = searchParams.get('description') ?? searchParams.get('desc');

  const users = useAppStore((state) => state.users);
  const profiles = useAppStore((state) => state.profiles);
  const errands = useAppStore((state) => state.errands);

  const directProviderUser = providerIdParam ? users.find((u) => u.id === providerIdParam) : null;
  const directProviderProfile = providerIdParam ? profiles.find((p) => p.userId === providerIdParam) : null;
  const previousErrand = retryOfParam ? errands.find((e) => e.id === retryOfParam) : null;

  // Form states (prefer explicit URL params from Edit Errand Details / Re-match over store cache)
  const [serviceType, setServiceType] = useState<ServiceType>(
    serviceParam || previousErrand?.serviceType || directProviderProfile?.serviceType || 'Shopping',
  );
  const [area, setArea] = useState<Area>(
    areaParam || previousErrand?.area || directProviderProfile?.area || 'Nyeri CBD',
  );
  const [urgency, setUrgency] = useState<Urgency>(
    urgencyParam || previousErrand?.urgency || 'standard',
  );

  // Scheduled date and time default: 2 hours in the future
  const defaultFutureDate = new Date(clock.now().getTime() + 2 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16);
  const resolvedScheduledFor = scheduledForParam || previousErrand?.scheduledFor || '';
  const [scheduledFor, setScheduledFor] = useState<string>(
    resolvedScheduledFor ? resolvedScheduledFor.slice(0, 16) : defaultFutureDate,
  );

  const [description, setDescription] = useState<string>(
    descriptionParam !== null ? descriptionParam : previousErrand?.description || '',
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Sync state if providerId or retryOf changes
  useEffect(() => {
    if (directProviderProfile) {
      setServiceType(directProviderProfile.serviceType);
      setArea(directProviderProfile.area);
    }
  }, [directProviderProfile]);

  useEffect(() => {
    if (!retryOfParam || previousErrand) return;
    if (serviceParam && areaParam && urgencyParam && descriptionParam !== null) return;
    let active = true;
    mockApi
      .getErrand(retryOfParam)
      .then(({ errand }) => {
        if (!active) return;
        if (!serviceParam) setServiceType(errand.serviceType);
        if (!areaParam) setArea(errand.area);
        if (!urgencyParam) setUrgency(errand.urgency);
        if (!scheduledForParam && errand.scheduledFor) {
          setScheduledFor(errand.scheduledFor.slice(0, 16));
        }
        if (descriptionParam === null) setDescription(errand.description);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [retryOfParam, previousErrand, serviceParam, areaParam, urgencyParam, scheduledForParam, descriptionParam]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setGeneralError(null);

    // Client-side quick checks
    const valErrors: Record<string, string> = {};
    const trimmedDesc = description.trim();
    if (trimmedDesc.length < DESCRIPTION_MIN_LENGTH || trimmedDesc.length > DESCRIPTION_MAX_LENGTH) {
      valErrors.description = `Description must be between ${DESCRIPTION_MIN_LENGTH} and ${DESCRIPTION_MAX_LENGTH} characters (currently ${trimmedDesc.length}).`;
    }

    if (urgency === 'scheduled') {
      if (!scheduledFor) {
        valErrors.scheduledFor = 'Please specify the scheduled date and time.';
      } else {
        const scheduledTime = new Date(scheduledFor).getTime();
        const minTime = clock.now().getTime() + 60 * 60 * 1000;
        if (isNaN(scheduledTime) || scheduledTime < minTime) {
          valErrors.scheduledFor = 'Scheduled time must be at least 1 hour in the future.';
        }
      }
    }

    if (Object.keys(valErrors).length > 0) {
      setErrors(valErrors);
      return;
    }

    // Direct Request Mode
    if (providerIdParam) {
      try {
        setIsSubmitting(true);
        const newErrand = await mockApi.createErrand({
          providerId: providerIdParam,
          serviceType,
          area,
          urgency,
          scheduledFor: urgency === 'scheduled' ? new Date(scheduledFor).toISOString() : null,
          description: trimmedDesc,
          retryOf: retryOfParam || null,
        });

        navigate(`/errands/${newErrand.id}`);
      } catch (err: unknown) {
        const appErr = err as AppError;
        if (appErr.code === 'PROVIDER_NO_LONGER_AVAILABLE') {
          setGeneralError(
            'This provider is no longer available. You can proceed to find other matching providers in Nyeri.',
          );
        } else if (appErr.code === 'DUPLICATE_REQUEST') {
          setGeneralError(
            'You already have an identical pending errand request with this provider.',
          );
        } else if (appErr.fieldErrors) {
          setErrors(appErr.fieldErrors);
        } else {
          setGeneralError(appErr.message || 'Failed to submit errand request.');
        }
      } finally {
        setIsSubmitting(false);
      }
    } else {
      // General Matching Mode: Navigate to /errands/matches with query params
      const params = new URLSearchParams();
      params.set('service', serviceType);
      params.set('area', area);
      params.set('urgency', urgency);
      if (urgency === 'scheduled' && scheduledFor) {
        params.set('scheduledFor', new Date(scheduledFor).toISOString());
      }
      params.set('description', trimmedDesc);
      if (retryOfParam) {
        params.set('retryOf', retryOfParam);
      }

      navigate(`/errands/matches?${params.toString()}`);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
      {/* Re-match Banner */}
      {retryOfParam && (
        <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3 shadow-xs">
          <Info className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-950 leading-relaxed">
            <strong className="font-bold">Re-matching Errand:</strong> You are finding a replacement
            provider for errand <code className="bg-amber-100 px-1 py-0.5 rounded font-mono font-bold">{retryOfParam}</code>.
            Previous provider(s) who declined or did not respond in this errand chain will be automatically excluded from results.
          </div>
        </div>
      )}

      {/* Direct Request Banner */}
      {directProviderUser && directProviderProfile && (
        <div className="mb-6 p-5 bg-[#ECFDF5] border border-[#A7F3D0] rounded-2xl flex items-start justify-between gap-4 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-[#000000] text-[#86EFAC] rounded-xl shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#000000]">
                Direct Request to {formatDisplayName(directProviderUser.name)}
              </h2>
              <p className="text-xs text-[#065F46] mt-0.5">
                {directProviderProfile.serviceType} in {directProviderProfile.area} • Standard Fee: KES {directProviderProfile.price.toLocaleString()}
                {directProviderProfile.expressFee && ` (Express: KES ${directProviderProfile.expressFee.toLocaleString()})`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/errands/new')}
            className="text-xs font-semibold text-[#047857] hover:underline shrink-0"
          >
            Match Any Provider
          </button>
        </div>
      )}

      {/* Page Title */}
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-heading font-extrabold text-[#000000] tracking-tight">
          {directProviderUser ? `Request ${formatDisplayName(directProviderUser.name)}` : 'Post an Errand'}
        </h1>
        <p className="text-sm sm:text-base text-[#1F2937] mt-1.5">
          {directProviderUser
            ? 'Submit your errand details directly to this service provider.'
            : 'Fill in your errand details to match with available and verified providers in Nyeri.'}
        </p>
      </div>

      {/* General Error Banner */}
      {generalError && (
        <div className="mb-6 p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-start gap-3 shadow-sm">
          <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
          <div className="space-y-2">
            <span className="text-sm font-medium">{generalError}</span>
            {providerIdParam && (
              <div>
                <button
                  type="button"
                  onClick={() => navigate('/errands/new')}
                  className="px-3.5 py-1.5 bg-[#000000] text-white text-xs font-bold rounded-lg hover:bg-[#1F1F1F] transition-colors inline-flex items-center gap-1.5"
                >
                  Find Matching Providers <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Errand Form */}
      <form noValidate onSubmit={handleSubmit} className="bg-white rounded-2xl border border-[#E6E7EB] p-6 sm:p-8 shadow-card space-y-6">
        {/* Service Type Selection */}
        <div>
          <label className="block text-sm font-semibold text-[#000000] mb-1.5 flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-[#047857]" />
            Service Category
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {SERVICE_TYPES.map((type) => (
              <button
                type="button"
                key={type}
                onClick={() => setServiceType(type)}
                className={`p-3.5 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-2 text-xs font-semibold ${
                  serviceType === type
                    ? 'border-brand-primary bg-[#ECFDF5]/70 text-[#065F46] shadow-xs'
                    : 'border-[#E6E7EB] text-[#000000] hover:border-[#000000]/30 bg-white'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
                    serviceType === type
                      ? 'bg-[#000000] text-[#86EFAC] shadow-xs'
                      : 'bg-[#F7F7F8] text-[#1F2937]'
                  }`}
                >
                  <ServiceCategoryIcon serviceType={type} className="w-5 h-5" />
                </div>
                <span>{type}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Operating Area Selection */}
        <div>
          <label htmlFor="errand-area" className="block text-sm font-semibold text-[#000000] mb-1.5 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#047857]" />
            Errand Area in Nyeri
          </label>
          <select
            id="errand-area"
            value={area}
            onChange={(e) => setArea(e.target.value as Area)}
            className="w-full px-4 py-2.5 rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] text-[#000000] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20 focus:border-[#047857] transition-all"
          >
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>

        {/* Urgency Selection */}
        <div>
          <label className="block text-sm font-semibold text-[#000000] mb-1.5 flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#047857]" />
            Urgency & Timing
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Standard */}
            <button
              type="button"
              onClick={() => setUrgency('standard')}
              className={`p-3.5 rounded-xl border text-left transition-all ${
                urgency === 'standard'
                  ? 'border-[#047857] bg-[#ECFDF5]/60 shadow-xs'
                  : 'border-[#E6E7EB] hover:border-[#000000]/30 bg-white'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-[#000000]">Standard</span>
                <Clock className="w-4 h-4 text-[#047857]" />
              </div>
              <p className="text-xs text-[#1F2937] mt-1 leading-relaxed">
                Everyday errand with standard 12-hour response window.
              </p>
            </button>

            {/* Scheduled */}
            <button
              type="button"
              onClick={() => setUrgency('scheduled')}
              className={`p-3.5 rounded-xl border text-left transition-all ${
                urgency === 'scheduled'
                  ? 'border-[#047857] bg-[#ECFDF5]/60 shadow-xs'
                  : 'border-[#E6E7EB] hover:border-[#000000]/30 bg-white'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-[#000000]">Scheduled</span>
                <Calendar className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-xs text-[#1F2937] mt-1 leading-relaxed">
                Planned ahead for a specific future date and time.
              </p>
            </button>

            {/* Express */}
            <button
              type="button"
              onClick={() => setUrgency('express')}
              className={`p-3.5 rounded-xl border text-left transition-all ${
                urgency === 'express'
                  ? 'border-amber-400 bg-amber-50/50 shadow-xs'
                  : 'border-[#E6E7EB] hover:border-[#000000]/30 bg-white'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-amber-900 flex items-center gap-1">
                  <Zap className="w-4 h-4 text-amber-500 fill-amber-500" />
                  Express
                </span>
                <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-amber-200/80 text-amber-900">
                  30m
                </span>
              </div>
              <p className="text-xs text-amber-950 mt-1 leading-relaxed">
                Urgent errand. Top-rated, verified providers only.
              </p>
            </button>
          </div>
        </div>

        {/* Scheduled Datetime Picker (shown only when urgency is scheduled) */}
        {urgency === 'scheduled' && (
          <div className="p-4 bg-blue-50/60 border border-blue-100 rounded-xl space-y-2 animate-fade-in">
            <label htmlFor="scheduled-datetime" className="block text-xs font-bold text-blue-950 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-blue-600" />
              Select Date and Time (must be at least 1 hour in the future)
            </label>
            <input
              id="scheduled-datetime"
              type="datetime-local"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-blue-200 bg-white text-[#000000] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-300 transition-all"
            />
            {errors.scheduledFor && (
              <p className="text-xs text-rose-500 font-medium">{errors.scheduledFor}</p>
            )}
          </div>
        )}

        {/* Description Field */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="errand-description" className="block text-sm font-semibold text-[#000000]">
              Errand Instructions & Details *
            </label>
            <span
              className={`text-xs font-mono font-medium ${
                description.trim().length < DESCRIPTION_MIN_LENGTH ||
                description.trim().length > DESCRIPTION_MAX_LENGTH
                  ? 'text-[#374151]'
                  : 'text-[#047857]'
              }`}
            >
              {description.trim().length} / {DESCRIPTION_MAX_LENGTH}
            </span>
          </div>
          <p className="text-xs text-[#1F2937] mb-2">
            Clearly explain what needs to be bought, collected, delivered, or queued for. Include shop names, addresses, or contact persons in Nyeri.
          </p>
          <textarea
            id="errand-description"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Please pick up fresh vegetables (kale, tomatoes, onions) from Nyeri Open Air Market and deliver to Kamakwa near Total Station. Call on arrival."
            className={`w-full px-4 py-3 rounded-xl border ${
              errors.description ? 'border-rose-400 focus:ring-rose-200' : 'border-[#E6E7EB] focus:border-[#047857]'
            } bg-[#F7F7F8] text-[#000000] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#16A34A]/20 transition-all leading-relaxed`}
          />
          {errors.description && (
            <p className="text-xs text-rose-500 font-medium mt-1">{errors.description}</p>
          )}
        </div>

        {/* Transparent Pricing & Shop Payment Notice */}
        <div className="p-4 rounded-xl bg-[#F7F7F8] border border-[#ECEEF2] text-xs text-[#1F2937] leading-relaxed space-y-1">
          <p className="font-bold text-[#000000]">Goods & Service Fee Terms:</p>
          <p>
            • The provider charges a service fee for their errand run. You will review the exact fee before confirming.
          </p>
          <p>
            • Cost of goods (shopping items, market purchases, pharmacy medicines) is paid directly at the shop or reimbursed upon inspection of merchant receipts.
          </p>
        </div>

        {/* Submit Button */}
        <div className="pt-3 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="px-5 py-2.5 text-sm font-semibold text-[#1F2937] hover:text-[#000000] transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-6 py-2.5 bg-[#000000] hover:bg-[#1F1F1F] text-white text-sm font-bold rounded-xl shadow-sm hover:shadow transition-all disabled:opacity-60 flex items-center gap-2"
          >
            {isSubmitting ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Sending Request...
              </>
            ) : directProviderUser ? (
              <>
                Confirm & Send Request <ArrowRight className="w-4 h-4" />
              </>
            ) : (
              <>
                Find Matching Providers <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};
