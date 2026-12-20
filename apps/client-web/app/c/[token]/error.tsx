'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AlertCircle, RefreshCw, Home } from 'lucide-react';

export default function ClaimErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Claim portal client error caught by boundary:', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-[#FAF7F0] flex flex-col items-center justify-center p-4 text-[#2B2B2B]">
      <div className="max-w-md w-full bg-white rounded-3xl border border-[#2B2B2B]/10 shadow-[0_18px_40px_-20px_rgba(24,34,52,0.16)] overflow-hidden text-center">
        <div className="pp-palette-bar" aria-hidden="true" />
        <div className="p-7 sm:p-8">
          <div className="w-14 h-14 rounded-2xl bg-[#FFD100]/25 text-[#1E2D4D] flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-7 h-7" />
          </div>
          <span className="inline-block px-3 py-1 rounded-full text-[11px] font-bold bg-[#425D9A]/10 text-[#425D9A] uppercase tracking-wider mb-2">
            CAM. Vault Recovery
          </span>
          <h2 className="font-display text-xl font-extrabold text-[#1E2D4D] tracking-tight">
            Halaman Klaim Membutuhkan Refresh
          </h2>
          <p className="text-sm text-[#5C6573] mt-2 leading-relaxed">
            Terjadi kendala saat memuat galeri foto. Silakan klik tombol di bawah untuk memuat ulang sesi Anda.
          </p>

          {error?.message && (
            <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-mono text-red-700 text-left overflow-x-auto max-h-24">
              {error.message}
            </div>
          )}

          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                try { reset(); } catch {}
                if (typeof window !== 'undefined') window.location.reload();
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white text-sm font-semibold transition-colors cursor-pointer shadow-xs"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Muat Ulang Halaman</span>
            </button>
            <Link
              href="/"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#2B2B2B]/14 bg-white hover:bg-[#FAF7F0] text-[#2B2B2B] text-sm font-semibold transition-colors"
            >
              <Home className="w-4 h-4 text-[#425D9A]" />
              <span>Ke Beranda</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
