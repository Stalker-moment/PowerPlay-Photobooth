'use client';

import React from 'react';
import Link from 'next/link';
import { X, QrCode, Camera, ArrowRight } from 'lucide-react';
import { useLanguage } from './LanguageProvider';

interface CamBoothModalProps {
  isOpen: boolean;
  onClose: () => void;
  user?: any;
  onSuccess?: () => void;
  initialStyle?: any;
  initialLayout?: any;
  initialCaption?: string;
  overlayUrl?: string | null;
  logoUrl?: string | null;
  eventPoseGuidance?: string[] | null;
  mode?: 'MODEL_1' | 'MODEL_2';
}

export default function ClientBoothNoticeModal({ isOpen, onClose }: CamBoothModalProps) {
  const { language } = useLanguage();

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1E2D4D]/65 backdrop-blur-sm animate-in fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        className="relative max-w-md w-full bg-white rounded-3xl border border-[#2B2B2B]/12 overflow-hidden shadow-2xl text-center"
      >
        <div className="pp-palette-bar" aria-hidden="true" />
        <div className="p-6 sm:p-7 relative">
          <button
            type="button"
            onClick={onClose}
            className="cam-icon-button absolute top-4 right-4 p-2 rounded-xl border border-[#2B2B2B]/10 bg-[#FAF7F0] text-[#1E2D4D] hover:bg-[#425D9A]/10 transition-colors cursor-pointer"
            aria-label={language === 'id' ? 'Tutup dialog' : 'Close dialog'}
          >
            <X className="w-4 h-4" />
          </button>

          <div className="w-14 h-14 rounded-2xl bg-[#425D9A]/12 border border-[#425D9A]/20 text-[#425D9A] flex items-center justify-center mx-auto mb-4">
            <Camera className="w-7 h-7" />
          </div>

          <span className="inline-block px-3 py-1 rounded-full text-[11px] font-bold bg-[#FFD100]/25 text-[#1E2D4D] tracking-wide mb-2">
            PowerPlay 3.0 Photobooth
          </span>

          <h3 className="font-display text-lg font-extrabold text-[#1E2D4D] tracking-tight">
            {language === 'id' ? 'Sesi Foto Tersedia di Booth Fisik' : 'Photobooth Available at Event Stand'}
          </h3>

          <p className="text-sm text-[#526074] mt-2 leading-relaxed">
            {language === 'id'
              ? 'Untuk mengambil foto dengan kamera studio photobooth, silakan kunjungi booth fisik PowerPlay 3.0 di lokasi acara. Jika Anda sudah berfoto, masukkan kode QR struk di bawah ini.'
              : 'To capture photos with the studio photobooth, please visit the physical PowerPlay 3.0 stand at the venue. If you already have your receipt QR, claim it below.'}
          </p>

          <div className="mt-6 flex flex-col gap-2.5">
            <Link
              href="/c"
              onClick={onClose}
              className="w-full py-3 px-4 rounded-xl bg-[#D12730] hover:bg-[#B41E26] text-white text-sm font-bold shadow-sm transition-colors flex items-center justify-center gap-2"
            >
              <QrCode className="w-4 h-4" />
              <span>{language === 'id' ? 'Klaim Kode QR Struk' : 'Claim Receipt QR'}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 px-4 rounded-xl border border-[#2B2B2B]/12 hover:bg-[#FAF7F0] text-sm font-semibold text-[#1E2D4D] transition-colors cursor-pointer"
            >
              {language === 'id' ? 'Kembali ke Galeri' : 'Back to Gallery'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
