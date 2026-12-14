import React from 'react';

interface TaazaOpsLogoProps {
  size?: number;
  showText?: boolean;
}

export const TaazaOpsLogo: React.FC<TaazaOpsLogoProps> = ({ size = 34, showText = true }) => {
  return (
    <div className="flex items-center gap-2.5 shrink-0">
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 drop-shadow-xs"
      >
        <defs>
          <linearGradient id="taazaMarkBg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#064E3B" />
            <stop offset="100%" stopColor="#065F46" />
          </linearGradient>
        </defs>
        <rect width="40" height="40" rx="10" fill="url(#taazaMarkBg)" />
        {/* Smart inventory analytics bars */}
        <rect x="9" y="22" width="4.5" height="9" rx="1.5" fill="#6EE7B7" />
        <rect x="16" y="16" width="4.5" height="15" rx="1.5" fill="#A7F3D0" />
        <rect x="23" y="12" width="4.5" height="19" rx="1.5" fill="#FFFFFF" />
        {/* Fresh leaf curve rising over inventory */}
        <path
          d="M19 21C19 14.2 24.5 9 32 9C32 16.5 26.8 22 20 22C19.6 22 19.3 21.9 19 21Z"
          fill="#10B981"
        />
        <path
          d="M21 20C24 17 27.2 14.5 30.2 12"
          stroke="#064E3B"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
      {showText && (
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          TaazaOps
        </span>
      )}
    </div>
  );
};
