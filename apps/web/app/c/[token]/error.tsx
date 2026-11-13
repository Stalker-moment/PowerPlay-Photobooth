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
    <div className="min-h-screen bg-[#FFF5DC] flex flex-col items-center justify-center p-4 text-[#233958]">
      <div className="max-w-md w-full bg-white rounded-3xl border-3 border-[#233958] p-7 text-center shadow-[6px_6px_0_#233958]">
        <div className="w-14 h-14 rounded-2xl bg-[#FFCF36] border-2 border-[#233958] text-[#233958] flex items-center justify-center mx-auto mb-4 shadow-[3px_3px_0_#233958]">
          <AlertCircle className="w-7 h-7 text-[#233958]" />
        </div>
        <span className="inline-block px-3 py-1 rounded-full text-[10px] font-mono font-black bg-[#233958] text-[#FFCF36] uppercase tracking-wider mb-2">
          CAM. VAULT RECOVERY
        </span>
        <h2 className="text-lg font-black text-[#233958] tracking-tight">
          Halaman Klaim Membutuhkan Refresh
        </h2>
        <p className="text-xs font-bold text-[#233958]/70 mt-2 leading-relaxed">
          Terjadi kendala saat memuat galeri foto. Silakan klik tombol di bawah untuk memuat ulang sesi Anda.
        </p>

        {error?.message && (
          <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-xl text-[11px] font-mono font-bold text-red-700 text-left overflow-x-auto max-h-24">
            {error.message}
          </div>
        )}

        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              try { reset(); } catch {}
              if (typeof window !== 'undefined') window.location.reload();
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] transition-all cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#233958]" />
            <span>Muat Ulang Halaman</span>
          </button>
          <Link
            href="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border-2 border-[#233958] bg-[#233958] hover:bg-[#1a2b40] text-white text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] transition-all"
          >
            <Home className="w-3.5 h-3.5 text-[#FFCF36]" />
            <span>Ke Beranda</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

