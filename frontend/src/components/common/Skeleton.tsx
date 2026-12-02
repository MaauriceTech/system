import React from 'react';

interface SkeletonProps {
  className?: string;
  variant?: 'text' | 'circular' | 'rectangular';
}

export const Skeleton: React.FC<SkeletonProps> = ({
  className = '',
  variant = 'text',
}) => {
  const variantStyles = {
    text: 'h-4 rounded-md',
    circular: 'rounded-full',
    rectangular: 'rounded-2xl',
  }[variant];

  return (
    <div
      className={`animate-pulse bg-gray-200/80 ${variantStyles} ${className}`}
      aria-hidden="true"
    />
  );
};

