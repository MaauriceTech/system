import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Briefcase,
  MapPin,
  Coins,
  Zap,
  CheckCircle2,
  AlertCircle,
  Clock,
  ArrowRight,
  Edit3,
  ShieldCheck,
  Star,
  ArrowLeft,
} from 'lucide-react';
import { useAppStore } from '../../store';
import { mockApi } from '../../services/mockApi';
import { SERVICE_TYPES, AREAS, MIN_PRICE, MAX_PRICE, MAX_EXPRESS_FEE } from '../../data/constants';
import { ServiceType, Area, AppError, ProviderProfile } from '../../types';
import { ServiceCategoryIcon } from '../../components/common/ServiceCategoryIcon';

const SERVICE_TYPE_DESCRIPTIONS: Record<ServiceType, string> = {
  Shopping: 'Groceries, market runs, farm produce',
  Delivery: 'Parcel & package transport, food delivery',
  'Document collection': 'County certificates, parcels, paperwork',
  Queueing: 'County offices, banking, ticketing queues',
};

type EditFocusTarget = 'service' | 'area' | 'price' | 'availability' | null;

interface ListingShowcaseCardProps {
  providerName: string;
  profile: ProviderProfile;
  onEdit: (target?: EditFocusTarget) => void;
}

/**
 * Read-only showcase summary displaying the provider's current listing configuration
 * with edit icon triggers to enter edit mode on demand.
 */
const ListingShowcaseCard: React.FC<ListingShowcaseCardProps> = ({
  providerName,
  profile,
  onEdit,
}) => {
  const standardCommission = Math.floor((profile.price + 5) / 10);
  const netStandardEarnings = profile.price - standardCommission;

  return (
    <div className="bg-white rounded-3xl border border-[#D4D7DD] shadow-xs overflow-hidden">
      {/* Pure Black Showcase Header */}
      <div className="relative overflow-hidden bg-black text-white p-6 sm:p-7 border-b border-white/15">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-start justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[#141414] border border-white/25 text-white flex items-center justify-center shrink-0">
              <ServiceCategoryIcon serviceType={profile.serviceType} className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-200">
                  {providerName}
                </span>
                {profile.adminVerified && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#141414] border border-emerald-400/60 text-[#86EFAC]">
                    <ShieldCheck className="w-3 h-3" />
                    Admin Verified
                  </span>
                )}
                {!profile.adminVerified && profile.verificationRequested && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#141414] border border-amber-400/50 text-[#FCD34D]">
                    <Clock className="w-3 h-3" />
                    Verification Pending
                  </span>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-heading font-extrabold text-white mt-1">
                {profile.serviceType}
              </h2>
              <p className="text-xs sm:text-sm text-gray-100 font-medium mt-1">
                {SERVICE_TYPE_DESCRIPTIONS[profile.serviceType]}
              </p>

              <div className="flex items-center gap-3 text-xs text-gray-200 font-medium mt-3 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-white font-bold">
                  <MapPin className="w-3.5 h-3.5 text-[#22C55E]" />
                  {profile.area}
                </span>
                <span className="text-white/30">•</span>
                <span className="inline-flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                  <span className="text-white font-bold">{profile.rating.toFixed(1)}</span>
                  <span>({profile.ratingCount} reviews)</span>
                </span>
                <span className="text-white/30">•</span>
                <span className="font-semibold text-white">{profile.completedCount} completed</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onEdit('service')}
            aria-label="Edit listing"
            title="Edit listing"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-white text-[#0F1115] hover:bg-[#ECFDF5] hover:text-[#065F46] text-xs font-bold shadow-sm transition-all min-h-[44px] shrink-0 focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
          >
            <Edit3 className="w-4 h-4" />
            <span>Edit Listing</span>
          </button>
        </div>
      </div>

      {/* Configured Choices Grid */}
      <div className="p-6 sm:p-7 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Service Category Choice */}
          <div className="p-4 rounded-2xl bg-[#F7F7F8] border border-[#E6E7EB] flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#07080A] text-[#86EFAC] flex items-center justify-center shrink-0 mt-0.5">
                <Briefcase className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#595E68]">
                  Service Category
                </div>
                <div className="text-sm font-bold text-[#0F1115] mt-0.5">
                  {profile.serviceType}
                </div>
                <p className="text-xs text-[#595E68] mt-0.5">
                  {SERVICE_TYPE_DESCRIPTIONS[profile.serviceType]}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onEdit('service')}
              aria-label="Edit service category"
              title="Edit service category"
              className="p-2 rounded-xl text-[#595E68] hover:text-[#065F46] hover:bg-[#ECFDF5] transition-colors shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          </div>

          {/* Operating Area Choice */}
          <div className="p-4 rounded-2xl bg-[#F7F7F8] border border-[#E6E7EB] flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] flex items-center justify-center shrink-0 mt-0.5">
                <MapPin className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#595E68]">
                  Operating Area
                </div>
                <div className="text-sm font-bold text-[#0F1115] mt-0.5">{profile.area}</div>
                <p className="text-xs text-[#595E68] mt-0.5">
                  Primary locality for customer matching in Nyeri
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onEdit('area')}
              aria-label="Edit operating area"
              title="Edit operating area"
              className="p-2 rounded-xl text-[#595E68] hover:text-[#065F46] hover:bg-[#ECFDF5] transition-colors shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          </div>

          {/* Pricing Choice */}
          <div className="p-4 rounded-2xl bg-[#F7F7F8] border border-[#E6E7EB] flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] flex items-center justify-center shrink-0 mt-0.5">
                <Coins className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#595E68]">
                  Rates & Express Pricing
                </div>
                <div className="text-sm font-bold text-[#0F1115]">
                  KES {profile.price.toLocaleString()}{' '}
                  <span className="text-xs font-medium text-[#595E68]">standard</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs">
                  <Zap className="w-3.5 h-3.5 text-[#F59E0B]" />
                  {profile.expressFee !== null ? (
                    <span className="font-semibold text-[#0F1115]">
                      KES {profile.expressFee.toLocaleString()}{' '}
                      <span className="font-normal text-[#595E68]">express</span>
                    </span>
                  ) : (
                    <span className="text-[#595E68]">Express fee not set (uses standard)</span>
                  )}
                </div>
                <p className="text-[11px] text-[#047857] font-medium">
                  Net after 10% fee: KES {netStandardEarnings.toLocaleString()} per standard errand
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onEdit('price')}
              aria-label="Edit pricing"
              title="Edit pricing"
              className="p-2 rounded-xl text-[#595E68] hover:text-[#065F46] hover:bg-[#ECFDF5] transition-colors shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          </div>

          {/* Directory Availability Choice */}
          <div className="p-4 rounded-2xl bg-[#F7F7F8] border border-[#E6E7EB] flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 border ${profile.isAvailable
                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#16A34A]'
                  : 'bg-white border-[#E6E7EB] text-[#7D838D]'
                  }`}
              >
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#595E68]">
                  Directory Availability
                </div>
                <div className="mt-1">
                  {profile.isAvailable ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]">
                      <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
                      Available to Accept Errands
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-white text-[#595E68] border border-[#E6E7EB]">
                      <span className="w-2 h-2 rounded-full bg-[#9CA3AF]" />
                      Offline / Paused
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#595E68] mt-1.5">
                  {profile.isAvailable
                    ? 'Your listing is visible in customer search results and matching.'
                    : 'Your listing is temporarily hidden from customer matching.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onEdit('availability')}
              aria-label="Edit availability"
              title="Edit availability"
              className="p-2 rounded-xl text-[#595E68] hover:text-[#065F46] hover:bg-[#ECFDF5] transition-colors shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Direct Settlement Terms Notice */}
        <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] leading-relaxed space-y-1">
          <p className="font-semibold text-[#065F46]">Direct Customer Payments & Commission Terms:</p>
          <p>
            • Customers pay you the errand fee directly in cash or M-Pesa upon completion. Any purchases or goods are paid directly to merchants.
          </p>
          <p>
            • Platform service commission is 10% on confirmed errands. You retain 90% of your earnings. Commission settlement via M-Pesa is due when your accrued balance reaches KES 500.
          </p>
        </div>

        {/* Footer Navigation */}
        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[#ECEEF2]">
          <Link
            to="/provider/dashboard"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#595E68] hover:text-[#0F1115] transition-colors min-h-[44px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Dashboard</span>
          </Link>
          <button
            type="button"
            onClick={() => onEdit('service')}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#07080A] hover:bg-[#1F242D] text-white text-sm font-bold rounded-full shadow-sm transition-all min-h-[44px]"
          >
            <Edit3 className="w-4 h-4" />
            <span>Edit Listing Details</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const ProviderListingPage: React.FC = () => {
  const navigate = useNavigate();
  const currentSession = useAppStore((state) => state.currentSession);
  const profiles = useAppStore((state) => state.profiles);

  const existingProfile = currentSession?.user
    ? profiles.find((p) => p.userId === currentSession.user.id)
    : undefined;

  const [savedProfile, setSavedProfile] = useState<ProviderProfile | null>(
    existingProfile ?? null,
  );
  const activeProfile = savedProfile ?? existingProfile ?? null;
  const isFirstSetup = !activeProfile;

  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [focusTarget, setFocusTarget] = useState<EditFocusTarget>(null);
  const hasDraftEditsRef = useRef<boolean>(false);

  const [serviceType, setServiceType] = useState<ServiceType>(
    activeProfile?.serviceType || 'Delivery',
  );
  const [area, setArea] = useState<Area>(activeProfile?.area || 'Nyeri CBD');
  const [price, setPrice] = useState<string>(
    activeProfile ? String(activeProfile.price) : '300',
  );
  const [expressFee, setExpressFee] = useState<string>(
    activeProfile?.expressFee !== null && activeProfile?.expressFee !== undefined
      ? String(activeProfile.expressFee)
      : '',
  );
  const [isAvailable, setIsAvailable] = useState<boolean>(
    activeProfile ? activeProfile.isAvailable : true,
  );

  const firstCategoryButtonRef = useRef<HTMLButtonElement | null>(null);
  const areaSelectRef = useRef<HTMLSelectElement | null>(null);
  const priceInputRef = useRef<HTMLInputElement | null>(null);
  const availabilityToggleRef = useRef<HTMLInputElement | null>(null);

  const syncFormFields = (p: ProviderProfile) => {
    setServiceType(p.serviceType);
    setArea(p.area);
    setPrice(String(p.price));
    setExpressFee(p.expressFee !== null && p.expressFee !== undefined ? String(p.expressFee) : '');
    setIsAvailable(p.isAvailable);
  };

  useEffect(() => {
    let isMounted = true;
    mockApi
      .getMyProfile()
      .then((p) => {
        if (!isMounted || !p) return;
        setSavedProfile(p);
        if (!hasDraftEditsRef.current) {
          syncFormFields(p);
        }
      })
      .catch(() => {
        // First-time setup or no profile yet
      });
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isEditing || !focusTarget) return;
    if (focusTarget === 'area') {
      areaSelectRef.current?.focus();
    } else if (focusTarget === 'price') {
      priceInputRef.current?.focus();
    } else if (focusTarget === 'availability') {
      availabilityToggleRef.current?.focus();
    } else {
      firstCategoryButtonRef.current?.focus();
    }
    setFocusTarget(null);
  }, [isEditing, focusTarget]);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleEnterEdit = (target: EditFocusTarget = 'service') => {
    if (activeProfile) {
      syncFormFields(activeProfile);
    }
    hasDraftEditsRef.current = false;
    setErrors({});
    setGeneralError(null);
    setSuccessMessage(null);
    setFocusTarget(target);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    if (isFirstSetup) {
      navigate('/provider/dashboard');
      return;
    }
    if (activeProfile) {
      syncFormFields(activeProfile);
    }
    hasDraftEditsRef.current = false;
    setErrors({});
    setGeneralError(null);
    setIsEditing(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setGeneralError(null);
    setSuccessMessage(null);

    const parsedPrice = parseInt(price, 10);
    const parsedExpress = expressFee.trim() === '' ? null : parseInt(expressFee, 10);

    const validationErrors: Record<string, string> = {};
    if (isNaN(parsedPrice) || parsedPrice < MIN_PRICE || parsedPrice > MAX_PRICE) {
      validationErrors.price = `Price must be between KES ${MIN_PRICE} and KES ${MAX_PRICE}.`;
    }
    if (parsedExpress !== null) {
      if (isNaN(parsedExpress)) {
        validationErrors.expressFee = 'Express fee must be a valid number.';
      } else if (parsedExpress < parsedPrice) {
        validationErrors.expressFee = 'Express fee cannot be lower than standard price.';
      } else if (parsedExpress > MAX_EXPRESS_FEE) {
        validationErrors.expressFee = `Express fee cannot exceed KES ${MAX_EXPRESS_FEE}.`;
      }
    }

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const wasFirstSetup = isFirstSetup;

    try {
      setIsSubmitting(true);
      const saved = await mockApi.saveListing({
        serviceType,
        area,
        price: parsedPrice,
        expressFee: parsedExpress,
        isAvailable,
      });

      setSavedProfile(saved);
      syncFormFields(saved);
      hasDraftEditsRef.current = false;
      setSuccessMessage('Your listing details have been saved successfully.');
      setIsEditing(false);

      if (wasFirstSetup) {
        setTimeout(() => {
          navigate('/provider/dashboard');
        }, 1000);
      }
    } catch (err) {
      const appErr = err as AppError;
      if (appErr.fieldErrors) {
        setErrors(appErr.fieldErrors);
      } else {
        setGeneralError(appErr.message || 'Failed to save listing. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const showForm = isFirstSetup || isEditing;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
      {/* Welcome Banner for First-Time Setup */}
      {isFirstSetup && (
        <div className="mb-6 p-5 bg-[#ECFDF5] border border-[#A7F3D0] rounded-2xl flex items-start gap-4 shadow-xs">
          <div className="p-2.5 bg-[#07080A] text-[#86EFAC] rounded-xl shrink-0 mt-0.5">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#0F1115]">Welcome to Nyeri Errands Connect!</h2>
            <p className="text-sm text-[#065F46] mt-1 leading-relaxed">
              Before receiving requests, configure your service category, operating area, and pricing.
              Once saved, customers in Nyeri will be able to find and request your services.
            </p>
          </div>
        </div>
      )}

      {/* Page Header */}
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-extrabold text-[#0F1115] tracking-tight">
            {isFirstSetup
              ? 'Create Your Errand Listing'
              : showForm
                ? 'Edit Errand Listing'
                : 'My Errand Listing'}
          </h1>
          <p className="text-sm sm:text-base text-[#595E68] mt-1.5">
            {showForm
              ? 'Configure your service offering, rates, and availability for customers across Nyeri County.'
              : 'Review your active service choices visible to customers across Nyeri County.'}
          </p>
        </div>
      </div>

      {/* Success Notification */}
      {successMessage && (
        <div className="mb-6 p-4 bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] rounded-xl flex items-center justify-between shadow-xs animate-fade-in">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0" />
            <span className="text-sm font-medium">{successMessage}</span>
          </div>
          <Link
            to="/provider/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#065F46] hover:underline ml-4 shrink-0"
          >
            Go to Dashboard <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* General Error Notification */}
      {generalError && (
        <div className="mb-6 p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-3 shadow-xs">
          <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
          <span className="text-sm font-medium">{generalError}</span>
        </div>
      )}

      {/* Listing Showcase View (when saved listing exists and not editing) */}
      {!showForm && activeProfile ? (
        <ListingShowcaseCard
          providerName={currentSession?.user.name || 'Service Provider'}
          profile={activeProfile}
          onEdit={handleEnterEdit}
        />
      ) : (
        /* Edit / First-Time Creation Form */
        <form
          noValidate
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-[#E6E7EB] p-6 sm:p-8 shadow-xs space-y-6"
        >
          {/* Service Type Selection */}
          <div>
            <label className="block text-sm font-semibold text-[#0F1115] mb-1.5 flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[#047857]" />
              Service Category
            </label>
            <p className="text-xs text-[#595E68] mb-3">
              Choose the primary type of errand work you specialize in.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SERVICE_TYPES.map((type, idx) => (
                <button
                  ref={idx === 0 ? firstCategoryButtonRef : undefined}
                  type="button"
                  key={type}
                  onClick={() => {
                    hasDraftEditsRef.current = true;
                    setServiceType(type);
                  }}
                  className={`p-3.5 rounded-xl border text-left transition-all flex items-center justify-between ${serviceType === type
                    ? 'border-[#07080A] bg-[#ECFDF5]/70 shadow-xs'
                    : 'border-[#E6E7EB] hover:border-[#C5CBD4] bg-white'
                    }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 transition-colors ${serviceType === type
                        ? 'bg-[#07080A] text-[#86EFAC] shadow-xs'
                        : 'bg-[#F7F7F8] text-[#595E68]'
                        }`}
                    >
                      <ServiceCategoryIcon serviceType={type} className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-semibold text-sm text-[#0F1115]">{type}</div>
                      <div className="text-xs text-[#595E68] mt-0.5">
                        {SERVICE_TYPE_DESCRIPTIONS[type]}
                      </div>
                    </div>
                  </div>
                  {serviceType === type && (
                    <div className="w-2.5 h-2.5 rounded-full bg-[#22C55E] shrink-0 ml-2" />
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Operating Area Selection */}
          <div>
            <label
              htmlFor="area-select"
              className="block text-sm font-semibold text-[#0F1115] mb-1.5 flex items-center gap-2"
            >
              <MapPin className="w-4 h-4 text-[#047857]" />
              Operating Area in Nyeri
            </label>
            <p className="text-xs text-[#595E68] mb-2">
              Select the town or locality where you are physically active and can quickly attend to errands.
            </p>
            <select
              ref={areaSelectRef}
              id="area-select"
              value={area}
              onChange={(e) => {
                hasDraftEditsRef.current = true;
                setArea(e.target.value as Area);
              }}
              className="w-full px-4 py-2.5 rounded-xl border border-[#E6E7EB] bg-[#F7F7F8] text-[#0F1115] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#22C55E]/25 focus:border-[#07080A] transition-all"
            >
              {AREAS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          {/* Pricing Fields Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-[#ECEEF2]">
            {/* Standard Price */}
            <div>
              <label
                htmlFor="price-input"
                className="block text-sm font-semibold text-[#0F1115] mb-1.5 flex items-center gap-2"
              >
                <Coins className="w-4 h-4 text-[#047857]" />
                Standard Service Fee (KES) *
              </label>
              <p className="text-xs text-[#595E68] mb-2">
                Base fee for regular errands (between KES {MIN_PRICE} and KES{' '}
                {MAX_PRICE.toLocaleString()}).
              </p>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-[#7D838D]">
                  KES
                </span>
                <input
                  ref={priceInputRef}
                  id="price-input"
                  type="number"
                  min={MIN_PRICE}
                  max={MAX_PRICE}
                  step={10}
                  value={price}
                  onChange={(e) => {
                    hasDraftEditsRef.current = true;
                    setPrice(e.target.value);
                  }}
                  placeholder="300"
                  className={`w-full pl-14 pr-4 py-2.5 rounded-xl border ${errors.price
                    ? 'border-rose-400 focus:ring-rose-200'
                    : 'border-[#E6E7EB] focus:border-[#07080A]'
                    } bg-[#F7F7F8] text-[#0F1115] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#22C55E]/25 transition-all`}
                />
              </div>
              {errors.price && (
                <p className="text-xs text-rose-500 font-medium mt-1.5">{errors.price}</p>
              )}
            </div>

            {/* Optional Express Fee */}
            <div>
              <label
                htmlFor="express-fee-input"
                className="block text-sm font-semibold text-[#0F1115] mb-1.5 flex items-center gap-2"
              >
                <Zap className="w-4 h-4 text-[#F59E0B]" />
                Express Errand Fee (KES)
                <span className="text-xs font-normal text-[#7D838D]">(Optional)</span>
              </label>
              <p className="text-xs text-[#595E68] mb-2">
                For urgent 30-min response errands. Must be &ge; standard fee (max KES{' '}
                {MAX_EXPRESS_FEE.toLocaleString()}).
              </p>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-[#7D838D]">
                  KES
                </span>
                <input
                  id="express-fee-input"
                  type="number"
                  min={MIN_PRICE}
                  max={MAX_EXPRESS_FEE}
                  step={10}
                  value={expressFee}
                  onChange={(e) => {
                    hasDraftEditsRef.current = true;
                    setExpressFee(e.target.value);
                  }}
                  placeholder="Leave blank to use standard fee"
                  className={`w-full pl-14 pr-4 py-2.5 rounded-xl border ${errors.expressFee
                    ? 'border-rose-400 focus:ring-rose-200'
                    : 'border-[#E6E7EB] focus:border-amber-400'
                    } bg-[#F7F7F8] text-[#0F1115] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-200/50 transition-all`}
                />
              </div>
              {errors.expressFee && (
                <p className="text-xs text-rose-500 font-medium mt-1.5">{errors.expressFee}</p>
              )}
            </div>
          </div>

          {/* Availability Toggle */}
          <div className="pt-4 border-t border-[#ECEEF2]">
            <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-[#F7F7F8] border border-[#E6E7EB]">
              <div className="space-y-1">
                <label
                  htmlFor="availability-toggle"
                  className="text-sm font-semibold text-[#0F1115] flex items-center gap-2 cursor-pointer"
                >
                  <Clock className="w-4 h-4 text-[#047857]" />
                  Available to Accept Errands
                </label>
                <p className="text-xs text-[#595E68] leading-relaxed">
                  When active, your profile appears in search results and matching queues. Turn off whenever you are resting or offline.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                <input
                  ref={availabilityToggleRef}
                  id="availability-toggle"
                  type="checkbox"
                  checked={isAvailable}
                  onChange={(e) => {
                    hasDraftEditsRef.current = true;
                    setIsAvailable(e.target.checked);
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-[#D1D5DB] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-[#D1D5DB] after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#16A34A]"></div>
              </label>
            </div>
          </div>

          {/* Informative Platform Notice */}
          <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] leading-relaxed space-y-1">
            <p className="font-semibold text-[#065F46]">
              Direct Customer Payments & Commission Terms:
            </p>
            <p>
              • Customers pay you the errand fee directly in cash or M-Pesa upon completion. Any purchases or goods are paid directly to merchants.
            </p>
            <p>
              • Platform service commission is 10% on confirmed errands. You retain 90% of your earnings. Commission settlement via M-Pesa is due when your accrued balance reaches KES 500.
            </p>
          </div>

          {/* Submit Actions */}
          <div className="pt-4 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={handleCancelEdit}
              className="px-5 py-2.5 text-sm font-semibold text-[#595E68] hover:text-[#0F1115] transition-colors min-h-[44px]"
            >
              {isFirstSetup ? 'Skip to Dashboard' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 bg-[#07080A] hover:bg-[#1F242D] text-white text-sm font-bold rounded-full shadow-sm hover:shadow transition-all disabled:opacity-60 flex items-center gap-2 min-h-[44px]"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Saving...
                </>
              ) : isFirstSetup ? (
                <>
                  Complete & Go to Dashboard <ArrowRight className="w-4 h-4" />
                </>
              ) : (
                'Save Listing'
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
