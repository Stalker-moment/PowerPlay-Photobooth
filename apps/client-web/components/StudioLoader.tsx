'use client';

import React from 'react';

interface StudioLoaderProps {
  label?: string;
  caption?: string;
  variant?: 'fullscreen' | 'section' | 'inline' | 'dark';
  compact?: boolean;
  className?: string;
}

export function ApertureMark({
  size = 44,
  dark = false,
}: {
  size?: number;
  dark?: boolean;
}) {
  const stroke = dark ? '#fff5d1' : '#17352f';
  const accent = '#f7c65b';
  const berry = '#84254f';

  return (
    <div
      className="pp-aperture-shell relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" width={size} height={size} fill="none" className="overflow-visible">
        <circle cx="32" cy="32" r="28" stroke={stroke} strokeOpacity={dark ? 0.28 : 0.18} strokeWidth="1.5" />
        <path
          d="M32 2.5V6.5M32 57.5V61.5M2.5 32H6.5M57.5 32H61.5"
          stroke={berry}
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <g className="pp-aperture-blades">
          <circle cx="32" cy="32" r="21" stroke={stroke} strokeWidth="1.75" />
          <line x1="32" y1="11" x2="42.5" y2="29" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="50.2" y1="21.5" x2="32" y2="32" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="50.2" y1="42.5" x2="29" y2="37.2" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="32" y1="53" x2="21.5" y2="35" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="13.8" y1="42.5" x2="32" y2="32" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="13.8" y1="21.5" x2="35" y2="26.8" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
        </g>
        <circle cx="32" cy="32" r="7.5" fill={dark ? '#174c48' : '#fffaf0'} stroke={stroke} strokeWidth="1.75" />
        <circle cx="32" cy="32" r="3.4" fill={accent} className="pp-aperture-core" />
      </svg>
    </div>
  );
}

export default function StudioLoader({
  label,
  caption,
  variant = 'section',
  compact = false,
  className = '',
}: StudioLoaderProps) {
  const isDark = variant === 'dark';

  if (variant === 'inline') {
    return (
      <div role="status" aria-live="polite" className={`inline-flex items-center gap-3 ${className}`}>
        <ApertureMark size={compact ? 24 : 32} dark={isDark} />
        {label && (
          <div className="min-w-0 text-left">
            <p className={`text-sm font-bold leading-snug ${isDark ? 'text-[#fff5d1]' : 'text-[#17352f]'}`}>
              {label}
            </p>
            {caption && (
              <p className={`text-xs leading-snug ${isDark ? 'text-[#dff0e6]' : 'text-[#48625a]'}`}>
                {caption}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  const containerClass =
    variant === 'fullscreen'
      ? 'min-h-screen w-full bg-[#fff3d1] flex flex-col items-center justify-center p-6 text-center'
      : 'w-full py-16 px-6 flex flex-col items-center justify-center text-center';

  return (
    <div role="status" aria-live="polite" className={`${containerClass} ${className}`}>
      <div className="flex flex-col items-center max-w-xs w-full">
        <ApertureMark size={compact ? 42 : 52} dark={isDark} />
        <div className={`pp-loader-track mt-5 ${compact ? 'w-28' : 'w-36'}`} aria-hidden="true">
          <span className="pp-loader-bar" />
        </div>
        {label && (
          <p className={`mt-4 text-sm font-bold tracking-tight ${isDark ? 'text-[#fff5d1]' : 'text-[#17352f]'}`}>
            {label}
          </p>
        )}
        {caption && (
          <p className={`mt-1 text-xs leading-relaxed ${isDark ? 'text-[#dff0e6]' : 'text-[#48625a]'}`}>
            {caption}
          </p>
        )}
      </div>
    </div>
  );
}

export function ButtonLoader({ className = '' }: { className?: string }) {
  return (
    <span className={`pp-btn-bars ${className}`} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

export function GalleryCardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" aria-hidden="true">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-xl bg-[#fffaf0] border border-[#c5b694] overflow-hidden shadow-[3px_4px_0_#dcd0b1]"
        >
          <div className="aspect-[16/10] pp-shimmer" />
          <div className="p-5 space-y-3">
            <div className="h-3 w-24 rounded-full pp-shimmer" />
            <div className="h-5 w-3/4 rounded-md pp-shimmer" />
            <div className="h-3.5 w-1/2 rounded-md pp-shimmer" />
            <div className="pt-3 border-t border-[#d8c79d] flex items-center justify-between gap-3">
              <div className="h-9 flex-1 rounded-md pp-shimmer" />
              <div className="h-9 w-9 rounded-md pp-shimmer" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
