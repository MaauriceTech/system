import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Clock, ArrowRight, Edit3, Users } from 'lucide-react';
import { Errand } from '../../types';
import { isErrandUnresponsive } from '../../services/rules/lifecycle';
import { clock } from '../../services/clock';

interface FallbackBannerProps {
  errand: Errand;
  onViewOtherProviders?: () => void;
  onEditDetails?: () => void;
  className?: string;
}

export const FallbackBanner: React.FC<FallbackBannerProps> = ({
  errand,
  onViewOtherProviders,
  onEditDetails,
  className = '',
}) => {
  const navigate = useNavigate();

  const isRejected = errand.status === 'rejected';
  const isUnresponsive = isErrandUnresponsive(errand, clock.now());

  // Per Section 6: Show banner only for rejected or unresponsive errands
  if (!isRejected && !isUnresponsive) {
    return null;
  }

  const handleDefaultViewOther = () => {
    if (onViewOtherProviders) {
      onViewOtherProviders();
      return;
    }
    const params = new URLSearchParams();
    params.set('service', errand.serviceType);
    params.set('area', errand.area);
    params.set('urgency', errand.urgency);
    if (errand.scheduledFor) {
      params.set('scheduledFor', errand.scheduledFor);
    }
    params.set('description', errand.description);
    params.set('retryOf', errand.id);

    navigate(`/errands/matches?${params.toString()}`);
  };

  const handleDefaultEditDetails = () => {
    if (onEditDetails) {
      onEditDetails();
      return;
    }
    const params = new URLSearchParams();
    params.set('service', errand.serviceType);
    params.set('area', errand.area);
    params.set('urgency', errand.urgency);
    if (errand.scheduledFor) {
      params.set('scheduledFor', errand.scheduledFor);
    }
    params.set('description', errand.description);
    params.set('retryOf', errand.id);

    navigate(`/errands/new?${params.toString()}`);
  };

  const title = isRejected
    ? 'This provider is unable to accept your errand'
    : 'This provider has not responded';

  const explanation = isRejected
    ? 'The requested provider declined this errand request. Choose another available provider or update your errand details.'
    : `The response window (${errand.urgency === 'express' ? '30 minutes' : '12 hours'}) has elapsed without a response. You can match with another provider immediately.`;

  return (
    <div
      role="alert"
      className={`p-4 sm:p-5 rounded-2xl bg-amber-50 border border-amber-200/90 text-amber-950 shadow-sm ${className}`}
    >
      <div className="flex items-start gap-3.5">
        <div className="p-2 rounded-xl bg-amber-100 text-amber-700 shrink-0 mt-0.5">
          {isRejected ? <AlertTriangle className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
        </div>
        <div className="flex-1 space-y-2">
          <div>
            <h4 className="text-sm font-bold text-[#000000]">{title}</h4>
            <p className="text-xs text-[#1F2937] mt-0.5 leading-relaxed">{explanation}</p>
          </div>

          {/* Action buttons (View Other Providers & Edit Errand Details) */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleDefaultViewOther}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#000000] hover:bg-[#1F1F1F] text-white text-xs font-bold rounded-xl shadow-xs transition-colors"
            >
              <Users className="w-3.5 h-3.5" />
              View Other Providers
              <ArrowRight className="w-3.5 h-3.5 ml-0.5" />
            </button>
            <button
              type="button"
              onClick={handleDefaultEditDetails}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-[#F7F7F8] border border-[#E6E7EB] text-[#000000] text-xs font-bold rounded-xl transition-colors"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit Errand Details
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
