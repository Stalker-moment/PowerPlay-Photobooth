'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface LocalQRCodeProps {
  value: string;
  size?: number;
  className?: string;
  alt?: string;
}

export default function LocalQRCode({
  value,
  size = 260,
  className = 'w-48 h-48 sm:w-56 sm:h-56 object-contain rounded-xs',
  alt = 'QR Code'
}: LocalQRCodeProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    if (!value) return;
    let active = true;

    QRCode.toDataURL(value, {
      width: size * 2, // 2x for retina sharpness
      margin: 2,
      color: {
        dark: '#223751',
        light: '#FFFFFF'
      },
      errorCorrectionLevel: 'M'
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch((err) => {
        console.warn('QR code generation error:', err);
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        className={`${className} flex items-center justify-center bg-gray-100 animate-pulse border border-gray-200`}
        style={{ width: size, height: size }}
      >
        <span className="text-[10px] font-mono text-gray-400 font-bold uppercase">Membuat QR…</span>
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt={alt}
      className={className}
      width={size}
      height={size}
    />
  );
}

