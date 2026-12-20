'use client';

import React, { useState } from 'react';
import Link from 'next/link';

export interface PowerPlayBrandLogoProps {
  href?: string;
  badge?: string;
  subtitle?: string;
  compact?: boolean;
  showArtwork?: boolean;
  darkText?: boolean;
  className?: string;
}

export default function PowerPlayBrandLogo({
  href = '/',
  badge,
  subtitle,
  compact = false,
  showArtwork = true,
  darkText = true,
  className = '',
}: PowerPlayBrandLogoProps) {
  const [artworkError, setArtworkError] = useState(false);
  const usingArtwork = showArtwork && !artworkError;

  const content = (
    <div className={`inline-flex items-center gap-2.5 sm:gap-3 group select-none min-w-0 ${className}`}>
      {usingArtwork ? (
        <img
          src="/event/powerplay-logo.png"
          alt="PowerPlay 3.0"
          onError={() => setArtworkError(true)}
          className={`${compact ? 'h-8 sm:h-9' : 'h-10 sm:h-11'} w-auto object-contain shrink-0 transition-transform duration-200 group-hover:-rotate-2 group-hover:scale-[1.03]`}
        />
      ) : (
        <span
          className={`font-display tracking-tight leading-none whitespace-nowrap ${
            compact ? 'text-lg' : 'text-xl'
          } ${darkText ? 'text-[#17352f]' : 'text-[#fff5d1]'}`}
        >
          PowerPlay <span className={darkText ? 'text-[#84254f]' : 'text-[#f7c65b]'}>3.0</span>
        </span>
      )}

      <div
        className={`hidden sm:flex items-center gap-2 pl-2.5 border-l ${
          darkText ? 'border-[#8a7351]/35' : 'border-[#fff5d1]/25'
        } min-w-0`}
      >
        <span
          className={`inline-flex items-center px-2 py-1 rounded-md text-[10.5px] font-bold tracking-[0.06em] leading-none whitespace-nowrap ${
            darkText
              ? 'bg-[#17352f] text-[#fff8dd] border border-[#17352f]'
              : 'bg-[#fff5d1]/15 text-[#fff5d1] border border-[#fff5d1]/30'
          }`}
          style={{ fontFamily: 'var(--font-label, Barlow, sans-serif)' }}
        >
          CAM<span className="text-[#f7c65b]">.</span>
        </span>

        {(badge || subtitle) && (
          <div className="hidden xl:flex flex-col justify-center min-w-0">
            {badge && (
              <span
                className={`text-[10.5px] font-bold uppercase tracking-[0.14em] leading-none whitespace-nowrap ${
                  darkText ? 'text-[#84254f]' : 'text-[#f7c65b]'
                }`}
                style={{ fontFamily: 'var(--font-label, Barlow, sans-serif)' }}
              >
                {badge}
              </span>
            )}
            {subtitle && (
              <span
                className={`text-[11px] font-medium leading-tight mt-0.5 truncate max-w-[180px] ${
                  darkText ? 'text-[#48625a]' : 'text-[#dff0e6]'
                }`}
              >
                {subtitle}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );

  if (!href) return content;

  return (
    <Link href={href} aria-label="PowerPlay 3.0 · CAM. Beranda" className="focus:outline-none min-w-0 shrink-0">
      {content}
    </Link>
  );
}
