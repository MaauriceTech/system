import React from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Clock,
  MapPin,
  ShoppingBag,
  Truck,
  FileText,
  Users as UsersIcon,
  ArrowRight,
  Info,
  CalendarCheck,
} from 'lucide-react';
import { Errand, ServiceType } from '../../types';
import { clock } from '../../services/clock';

interface UpcomingCommitmentsProps {
  errands: Errand[];
}

export const UpcomingCommitments: React.FC<UpcomingCommitmentsProps> = ({ errands }) => {
  const now = clock.now().getTime();

  // Filter to accepted scheduled errands with a future time, sorted chronologically (earliest first)
  const commitments = errands
    .filter(
      (e) =>
        e.status === 'accepted' &&
        e.urgency === 'scheduled' &&
        e.scheduledFor &&
        new Date(e.scheduledFor).getTime() > now,
    )
    .sort(
      (a, b) =>
        new Date(a.scheduledFor!).getTime() - new Date(b.scheduledFor!).getTime(),
    );

  const getServiceIcon = (type: ServiceType) => {
    switch (type) {
      case 'Shopping':
        return <ShoppingBag className="w-4 h-4 text-emerald-600" />;
      case 'Delivery':
        return <Truck className="w-4 h-4 text-blue-600" />;
      case 'Document collection':
        return <FileText className="w-4 h-4 text-amber-600" />;
      case 'Queueing':
        return <UsersIcon className="w-4 h-4 text-purple-600" />;
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-[#E6E7EB] p-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-[#ECEEF2]">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] flex items-center justify-center">
            <CalendarCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-heading font-bold text-[#000000]">
                Upcoming Commitments
              </h3>
              {commitments.length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46]">
                  {commitments.length}
                </span>
              )}
            </div>
            <p className="text-xs text-[#1F2937]">
              Accepted scheduled errands in chronological order.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 text-[11px] text-[#1F2937] bg-[#F7F7F8] px-2.5 py-1 rounded-lg border border-[#E6E7EB]">
          <Info className="w-3.5 h-3.5 shrink-0 text-[#047857]" />
          <span>Information only - does not alter your general availability</span>
        </div>
      </div>

      {/* Content */}
      {commitments.length === 0 ? (
        <div className="py-8 text-center text-[#1F2937]">
          <Calendar className="w-10 h-10 mx-auto text-[#374151]/60 mb-2" />
          <p className="text-sm font-semibold text-[#000000]">No upcoming commitments</p>
          <p className="text-xs text-[#1F2937] mt-1 max-w-sm mx-auto">
            When you accept scheduled errands from customers, they will appear here in chronological order to help you plan your day.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#ECEEF2] mt-2">
          {commitments.map((errand) => {
            const scheduledDate = new Date(errand.scheduledFor!);
            const hoursUntil = Math.max(
              0,
              Math.round((scheduledDate.getTime() - now) / (1000 * 60 * 60)),
            );

            return (
              <div
                key={errand.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F7F7F8] rounded-xl px-2 transition-colors"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-[#F7F7F8] border border-[#E6E7EB] shrink-0 mt-0.5">
                    {getServiceIcon(errand.serviceType)}
                  </div>

                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-[#000000]">
                        {errand.serviceType}
                      </span>
                      <span className="flex items-center gap-1 text-xs text-[#1F2937] font-medium">
                        <MapPin className="w-3 h-3 text-[#374151]" />
                        {errand.area}
                      </span>
                      {hoursUntil <= 2 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 animate-pulse">
                          In {hoursUntil === 0 ? 'less than 1 hour' : `${hoursUntil}h`}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[#1F2937] line-clamp-1 mt-0.5">
                      {errand.description}
                    </p>

                    <div className="flex items-center gap-3 text-xs text-[#1F2937] mt-1">
                      <span className="flex items-center gap-1 font-mono font-medium text-[#047857]">
                        <Clock className="w-3.5 h-3.5" />
                        {clock.formatEAT(errand.scheduledFor!, 'EEE, d MMM • h:mm a')}
                      </span>
                      <span className="font-semibold text-[#000000]">
                        KES {errand.serviceFee}
                      </span>
                    </div>
                  </div>
                </div>

                <Link
                  to="/provider/requests"
                  className="self-end sm:self-center px-3.5 py-1.5 rounded-full bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#065F46] text-xs font-bold border border-[#A7F3D0] flex items-center gap-1 transition-colors min-h-[36px]"
                >
                  <span>View in Requests</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

