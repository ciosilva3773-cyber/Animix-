import React from 'react';
import { AGE_RATING_INFO, AgeRatingCode, normalizeAgeRating } from '../utils/ageRating';

interface AgeRatingBadgeProps {
  rating?: AgeRatingCode | string | null;
  size?: 'xs' | 'sm' | 'md';
  showDescription?: boolean;
  className?: string;
}

export const AgeRatingBadge: React.FC<AgeRatingBadgeProps> = ({
  rating,
  size = 'xs',
  showDescription = false,
  className = '',
}) => {
  const code = normalizeAgeRating(rating) ?? '12';
  const info = AGE_RATING_INFO[code];

  const sizeClass =
    size === 'md'
      ? 'w-[26px] h-[26px] rounded-[6px] text-[12px]'
      : size === 'sm'
        ? 'w-[22px] h-[22px] rounded-[5px] text-[10.5px]'
        : 'w-[18px] h-[18px] rounded-[4px] text-[9.5px]';

  const badge = (
    <span
      className={`inline-flex items-center justify-center font-black leading-none tracking-tight shrink-0 select-none shadow-[0_3px_10px_rgba(0,0,0,0.42),0_1px_3px_rgba(0,0,0,0.28)] ${sizeClass} ${
        showDescription ? '' : className
      }`}
      style={{
        backgroundColor: info.bg,
        color: info.text,
        border: info.border ? `1px solid ${info.border}` : '1px solid rgba(255,255,255,0.18)',
      }}
      title={info.description}
      aria-label={`Classificação indicativa: ${info.description}`}
    >
      {info.shortLabel}
    </span>
  );

  if (!showDescription) return badge;

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      {badge}
      <span className="text-[12px] text-[#D1D1D6] leading-tight">{info.description}</span>
    </span>
  );
};
