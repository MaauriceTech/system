import React from 'react';

interface BrandLogoProps {
  className?: string;
  bare?: boolean;
}

/**
 * Option B ("Bag Runner") - official Nyeri Errands Connect vector mark.
 * Uses theme CSS variables automatically on public/workspace surfaces.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ className = 'w-7 h-7', bare = false }) => {
  if (bare) {
    return (
      <svg
        viewBox="4 5 32 30"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={className}
      >
        <circle cx="22.5" cy="10" r="2.7" fill="currentColor" />
        <path
          d="M11.5 17L17.5 14L22 17L18 22.5L23.5 27.5L21 32.5"
          stroke="currentColor"
          strokeWidth="2.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M18 22.5L12.5 27L9.5 31.5"
          stroke="currentColor"
          strokeWidth="2.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M25.2 18.5V16.8C25.2 15.8 26 15 27 15C28 15 28.8 15.8 28.8 16.8V18.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M23.5 18.5H30.5L31.4 26.5C31.5 27.1 31 27.6 30.4 27.6H23.6C23 27.6 22.5 27.1 22.6 26.5L23.5 18.5Z"
          fill="currentColor"
        />
        <path
          d="M6.5 15.5H10.5M5.5 20.5H9.8"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="2"
        y="2"
        width="36"
        height="36"
        rx="11"
        fill="var(--pub-primary, var(--primary, #FB7185))"
      />
      <circle
        cx="22.5"
        cy="10"
        r="2.7"
        fill="var(--pub-primary-ink, var(--primary-ink, #23060E))"
      />
      <path
        d="M11.5 17L17.5 14L22 17L18 22.5L23.5 27.5L21 32.5"
        stroke="var(--pub-primary-ink, var(--primary-ink, #23060E))"
        strokeWidth="2.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M18 22.5L12.5 27L9.5 31.5"
        stroke="var(--pub-primary-ink, var(--primary-ink, #23060E))"
        strokeWidth="2.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M25.2 18.5V16.8C25.2 15.8 26 15 27 15C28 15 28.8 15.8 28.8 16.8V18.5"
        stroke="var(--pub-primary-ink, var(--primary-ink, #23060E))"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M23.5 18.5H30.5L31.4 26.5C31.5 27.1 31 27.6 30.4 27.6H23.6C23 27.6 22.5 27.1 22.6 26.5L23.5 18.5Z"
        fill="var(--pub-primary-ink, var(--primary-ink, #23060E))"
      />
      <path
        d="M6.5 15.5H10.5M5.5 20.5H9.8"
        stroke="var(--pub-primary-ink, var(--primary-ink, #23060E))"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
};
