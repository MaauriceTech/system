import React from 'react';
import { Link } from 'react-router-dom';

interface PublicClosingBandProps {
  title: string;
  subtitle: string;
  primaryLabel: string;
  primaryTo: string;
  secondaryLabel: string;
  secondaryTo: string;
}

export const PublicClosingBand: React.FC<PublicClosingBandProps> = ({
  title,
  subtitle,
  primaryLabel,
  primaryTo,
  secondaryLabel,
  secondaryTo,
}) => {
  return (
    <section className="py-12 sm:py-16 lg:py-20">
      <div className="max-w-7xl 2xl:max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10">
        <div
          data-reveal=""
          className="pub-cta-band rounded-[26px] px-6 py-12 sm:px-12 sm:py-16 text-center"
        >
          <div className="relative z-10 max-w-2xl mx-auto">
            <h2 className="text-[1.85rem] sm:text-4xl font-bold tracking-[-0.035em] leading-[1.12] mb-4 pub-ink">
              {title}
            </h2>
            <p className="text-base sm:text-[17px] pub-ink-soft font-medium max-w-[46ch] mx-auto mb-7 leading-relaxed">
              {subtitle}
            </p>
            <div className="flex flex-col sm:flex-row justify-center items-stretch sm:items-center gap-3.5 max-w-sm sm:max-w-none mx-auto">
              <Link
                to={primaryTo}
                className="w-full sm:w-auto pub-btn-primary text-base sm:text-[15px]"
              >
                {primaryLabel}
              </Link>
              <Link
                to={secondaryTo}
                className="w-full sm:w-auto pub-btn-outline text-base sm:text-[15px]"
              >
                {secondaryLabel}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
