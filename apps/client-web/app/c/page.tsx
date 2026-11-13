'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { QrCode, ArrowRight, Camera, Sparkles } from 'lucide-react';
import { useLanguage } from '../../components/LanguageProvider';

export default function ClaimIndexPage() {
  const router = useRouter();
  const { language } = useLanguage();
  const [tokenInput, setTokenInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    if (!cleaned) {
      setError(language === 'id' ? 'Masukkan kode token dari struk atau QR Anda.' : 'Please enter the token from your QR receipt.');
      return;
    }
    // Extract token if user pasted full URL
    let token = cleaned;
    if (cleaned.includes('/c/')) {
      token = cleaned.split('/c/')[1].split('?')[0].split('/')[0];
    }
    router.push(`/c/${token}`);
  };

  return (
    <div className="min-h-[80vh] flex flex-col items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-3xl border-3 border-[#233958] p-6 sm:p-8 shadow-[6px_6px_0_#233958] text-center">
        <div className="w-14 h-14 rounded-2xl bg-[#FFCF36] border-2 border-[#233958] text-[#233958] flex items-center justify-center mx-auto mb-4 shadow-[3px_3px_0_#233958]">
          <QrCode className="w-7 h-7 text-[#233958]" />
        </div>

        <span className="inline-block px-3 py-1 rounded-full text-[10px] font-mono font-black bg-[#233958] text-[#FFCF36] uppercase tracking-wider mb-2">
          PHOTOBOOTH RESULT VAULT
        </span>

        <h1 className="text-xl sm:text-2xl font-black text-[#233958] tracking-tight">
          {language === 'id' ? 'Klaim Foto Photobooth Anda' : 'Claim Your Photobooth Photos'}
        </h1>

        <p className="text-xs font-bold text-[#233958]/70 mt-2 leading-relaxed">
          {language === 'id'
            ? 'Pindai kode QR dari layar photobooth atau masukkan token unik dari struk cetak Anda di bawah ini.'
            : 'Scan the QR code from the booth screen or enter your receipt claim token below.'}
        </p>

        {error && (
          <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-300 text-red-700 text-xs font-bold">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-3">
          <input
            type="text"
            value={tokenInput}
            onChange={(e) => {
              setTokenInput(e.target.value);
              setError(null);
            }}
            placeholder="Contoh: X577Khv5Y_UlIFv2wfAWNOzyDWI7zV_Xq"
            className="w-full px-4 py-3 rounded-xl border-2 border-[#233958] bg-[#FFFDF7] text-xs font-mono font-bold text-[#233958] placeholder-[#233958]/40 shadow-xs focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all text-center"
          />

          <button
            type="submit"
            className="w-full py-3.5 px-4 rounded-xl border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_#233958] transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{language === 'id' ? 'Buka Galeri Foto Sesi' : 'Open Photo Session'}</span>
            <ArrowRight className="w-4 h-4 text-[#233958]" />
          </button>
        </form>

        <div className="mt-8 pt-6 border-t-2 border-[#233958]/10 flex flex-col gap-2">
          <span className="text-[11px] font-bold text-[#233958]/60">
            {language === 'id' ? 'Atau ingin mencari foto acara lainnya?' : 'Looking for other event photos?'}
          </span>
          <Link
            href="/events"
            className="text-xs font-black text-[#233958] hover:underline uppercase tracking-wide"
          >
            {language === 'id' ? 'Lihat Semua Galeri Acara →' : 'Browse All Event Galleries →'}
          </Link>
        </div>
      </div>
    </div>
  );
}

