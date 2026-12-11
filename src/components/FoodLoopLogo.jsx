import React from 'react';

export function FoodLoopLogo({ variant = 'hero', className = '' }) {
  const isHero = variant === 'hero';
  const iconColor = isHero ? '#c8f547' : '#2a5a1d';
  const accentColor = isHero ? '#a6f134' : '#74c425';
  const textColor = isHero ? 'text-[#c8f547]' : 'text-[#1c3d13]';

  return (
    <a href="#" className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width="26"
        height="26"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Outer circular redistribution loop */}
        <path
          d="M14 3.2C8.035 3.2 3.2 8.035 3.2 14C3.2 17.55 4.915 20.7 7.56 22.67"
          stroke={iconColor}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M14 24.8C19.965 24.8 24.8 19.965 24.8 14C24.8 10.45 23.085 7.3 20.44 5.33"
          stroke={accentColor}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {/* Serving cloche / food bowl center */}
        <path
          d="M9.2 15.2C9.2 12.55 11.35 10.4 14 10.4C16.65 10.4 18.8 12.55 18.8 15.2H9.2Z"
          fill={iconColor}
        />
        <path
          d="M8 16.9H20"
          stroke={iconColor}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx="14" cy="8.4" r="1.1" fill={accentColor} />
      </svg>
      <span className={`font-bold tracking-[0.09em] text-[15px] uppercase ${textColor}`}>
        FoodLoop
      </span>
    </a>
  );
}
