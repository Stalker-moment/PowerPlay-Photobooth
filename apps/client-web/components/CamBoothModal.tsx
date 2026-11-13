'use client';

import React from 'react';
import Link from 'next/link';
import { X, QrCode, Sparkles, Camera, ArrowRight } from 'lucide-react';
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
      <div className="relative max-w-md w-full bg-white rounded-3xl border-3 border-[#233958] p-6 sm:p-7 shadow-[6px_6px_0_#233958] text-center">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-xl border-2 border-[#233958] bg-[#FFF5DC] text-[#233958] hover:bg-[#FFCF36] transition-colors"
          aria-label="Tutup dialog"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="w-14 h-14 rounded-2xl bg-[#FFCF36] border-2 border-[#233958] text-[#233958] flex items-center justify-center mx-auto mb-4 shadow-[3px_3px_0_#233958]">
          <Camera className="w-7 h-7 text-[#233958]" />
        </div>

        <span className="inline-block px-3 py-1 rounded-full text-[10px] font-mono font-black bg-[#233958] text-[#FFCF36] uppercase tracking-wider mb-2">
          PHOTOBOOTH STATION
        </span>

        <h3 className="text-lg font-black text-[#233958] tracking-tight">
          {language === 'id' ? 'Sesi Foto Tersedia di Booth Fisik' : 'Photobooth Available at Event Stand'}
        </h3>

        <p className="text-xs font-bold text-[#233958]/70 mt-2 leading-relaxed">
          {language === 'id'
            ? 'Untuk mengambil foto dengan kamera studio photobooth, silakan kunjungi booth fisik PowerPlay di lokasi acara. Jika Anda sudah berfoto, silakan masukkan kode QR struk Anda di bawah ini.'
            : 'To capture photos with the studio photobooth, please visit the physical PowerPlay stand at the venue. If you already have your photo strip receipt, claim it below.'}
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <Link
            href="/c"
            onClick={onClose}
            className="w-full py-3 px-4 rounded-xl border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] transition-all flex items-center justify-center gap-2"
          >
            <QrCode className="w-4 h-4 text-[#233958]" />
            <span>{language === 'id' ? 'Klaim Kode QR Struk' : 'Claim Receipt QR'}</span>
            <ArrowRight className="w-4 h-4 text-[#233958]" />
          </Link>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 px-4 rounded-xl border-2 border-transparent hover:border-[#233958] text-xs font-black uppercase tracking-wider text-[#233958] transition-colors"
          >
            {language === 'id' ? 'Kembali ke Galeri' : 'Back to Gallery'}
          </button>
        </div>
      </div>
    </div>
  );
}

