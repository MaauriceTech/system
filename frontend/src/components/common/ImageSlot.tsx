import React from 'react';
import { IMAGE_REGISTRY, ImageSlotKey } from '../../data/images';

interface ImageSlotProps {
  slot: ImageSlotKey;
  className?: string;
  altOverride?: string;
  isDecorative?: boolean;
  priority?: boolean;
  aspectRatio?: string;
}

export const ImageSlot: React.FC<ImageSlotProps> = ({
  slot,
  className = '',
  altOverride,
  isDecorative = false,
  priority = false,
  aspectRatio,
}) => {
  const descriptor = IMAGE_REGISTRY[slot];
  if (!descriptor) return null;

  const alt = isDecorative ? '' : altOverride ?? descriptor.alt;
  const isLazy = !priority && !descriptor.preload;

  return (
    <div
      className={`overflow-hidden ${className}`}
      style={aspectRatio ? { aspectRatio } : undefined}
    >
      <img
        src={descriptor.src}
        alt={alt}
        width={descriptor.width}
        height={descriptor.height}
        loading={isLazy ? 'lazy' : 'eager'}
        decoding={isLazy ? 'async' : 'sync'}
        className="w-full h-full object-cover transition-transform duration-300"
      />
    </div>
  );
};

