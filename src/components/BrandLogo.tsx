import React from 'react';

interface BrandLogoProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
  subtitle?: string;
}

// Bespoke Crown Hotel crest monogram: engraved South Indian temple-arch frame, royal 3-point crown, and banana-leaf lotus flourish
export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'light',
  compact = false,
  subtitle,
}) => {
  const isLight = variant === 'light';
  const primaryFill = isLight ? '#F5D57C' : '#7A520B';
  const textColor = isLight ? 'text-[#FAF3E3]' : 'text-[#1D1510]';
  const subColor = isLight ? 'text-[#D6C3A1]' : 'text-[#6B5642]';

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        viewBox="0 0 48 48"
        className={compact ? 'w-8 h-8 shrink-0' : 'w-9 h-9 shrink-0'}
        aria-hidden="true"
      >
        {/* Outer octagonal heritage seal */}
        <polygon
          points="15,2 33,2 46,15 46,33 33,46 15,46 2,33 2,15"
          fill={isLight ? '#2D1D14' : '#F8F2E6'}
          stroke={primaryFill}
          strokeWidth="1.8"
        />
        <polygon
          points="16.5,5.5 31.5,5.5 42.5,16.5 42.5,31.5 31.5,42.5 16.5,42.5 5.5,31.5 5.5,16.5"
          fill="none"
          stroke={primaryFill}
          strokeWidth="0.7"
          strokeOpacity="0.6"
        />
        {/* Royal engraved crown */}
        <path
          d="M12.5 29L11 18L18.5 23L24 13.5L29.5 23L37 18L35.5 29Z"
          fill={primaryFill}
        />
        <circle cx="11" cy="16.2" r="1.8" fill={primaryFill} />
        <circle cx="24" cy="11.6" r="2.1" fill={primaryFill} />
        <circle cx="37" cy="16.2" r="1.8" fill={primaryFill} />
        <rect x="13" y="30.8" width="22" height="2.4" rx="1.2" fill={primaryFill} />
        {/* South Indian banana-leaf lotus underline */}
        <path
          d="M16 36.2 Q24 39.2 32 36.2"
          fill="none"
          stroke={primaryFill}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle cx="24" cy="37.4" r="1.4" fill={primaryFill} />
      </svg>

      <span className="flex flex-col leading-none text-left">
        <span className={`font-display font-bold tracking-[0.04em] ${compact ? 'text-xl' : 'text-[22px]'} ${textColor}`}>
          Crown Hotel
        </span>
        {subtitle && (
          <span className={`text-[9px] uppercase tracking-[0.2em] font-semibold mt-0.5 ${subColor}`}>
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
};
