import React from 'react';
import { Star } from 'lucide-react';

interface RatingStarsProps {
  score: number;
  count?: number;
  max?: number;
  interactive?: boolean;
  onChange?: (score: 1 | 2 | 3 | 4 | 5) => void;
  size?: 'sm' | 'md' | 'lg';
  showNumber?: boolean;
}

export const RatingStars: React.FC<RatingStarsProps> = ({
  score,
  count,
  max = 5,
  interactive = false,
  onChange,
  size = 'md',
  showNumber = true,
}) => {
  const sizeMap = {
    sm: 'w-3.5 h-3.5',
    md: 'w-4 h-4',
    lg: 'w-6 h-6',
  };

  const starIconSize = sizeMap[size];

  return (
    <div className="inline-flex items-center gap-1.5" role={interactive ? 'radiogroup' : 'group'} aria-label={`Rating: ${score} out of ${max}`}>
      <div className="flex items-center gap-0.5">
        {Array.from({ length: max }, (_, index) => {
          const starValue = index + 1;
          const isFilled = starValue <= Math.round(score);

          if (interactive) {
            return (
              <button
                key={index}
                type="button"
                role="radio"
                aria-checked={starValue === score}
                aria-label={`${starValue} star${starValue > 1 ? 's' : ''}`}
                onClick={() => onChange?.(starValue as 1 | 2 | 3 | 4 | 5)}
                className="p-1 rounded-sm focus:outline-hidden focus:ring-2 focus:ring-brand-primary transition-transform hover:scale-110"
              >
                <Star
                  className={`${starIconSize} ${
                    isFilled
                      ? 'fill-brand-amber text-brand-amber'
                      : 'fill-transparent text-gray-300'
                  }`}
                />
              </button>
            );
          }

          return (
            <Star
              key={index}
              className={`${starIconSize} ${
                isFilled
                  ? 'fill-brand-amber text-brand-amber'
                  : 'fill-transparent text-gray-300'
              }`}
              aria-hidden="true"
            />
          );
        })}
      </div>

      {showNumber && (
        <span className="text-sm font-semibold text-brand-ink ml-1">
          {score > 0 ? score.toFixed(1) : 'New'}
          {count !== undefined && (
            <span className="text-xs text-gray-700 font-medium ml-1">
              ({count})
            </span>
          )}
        </span>
      )}
    </div>
  );
};

