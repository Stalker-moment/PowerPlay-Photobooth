'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowRight } from 'lucide-react';
import StudioLoader from '../../components/StudioLoader';
import { exchangeSsoCode } from '../../lib/api';

function SsoExchangeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const code = (searchParams.get('code') || '').trim();
  const rawRedirect = (searchParams.get('redirect') || '').trim();
  const safeRedirect =
    rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') ? rawRedirect : '';

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!code) {
      setError('Kode SSO tidak ditemukan. Silakan masuk manual.');
      return;
    }

    exchangeSsoCode(code)
      .then((res) => {
        if (!active) return;
        const ticketDest =
          res.redirectPath && res.redirectPath.startsWith('/') && !res.redirectPath.startsWith('//')
            ? res.redirectPath
            : '';
        const roleDefault =
          res.user.role === 'ADMIN' || res.user.role === 'ORGANIZER' ? '/portal' : '/events';
        router.replace(safeRedirect || ticketDest || roleDefault);
      })
      .catch((err: any) => {
        if (active) {
          setError(err?.message || 'Tautan SSO sudah kedaluwarsa atau sudah digunakan.');
        }
      });

    return () => {
      active = false;
    };
  }, [code, safeRedirect, router]);

  if (error) {
    return (
      <main className="min-h-screen bg-[#faf3e0] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#fffaf0] rounded-2xl border-[1.5px] border-[#b49c74] p-7 text-center shadow-[0_8px_0_rgba(148,124,84,0.16)] space-y-4">
          <div className="w-12 h-12 rounded-full bg-red-50 border border-red-200 text-[#84254f] flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl text-[#17352f]">Sesi SSO Kedaluwarsa</h1>
          <p className="text-sm text-[#48625a] leading-relaxed">{error}</p>
          <Link href="/login" className="pp-primary w-full h-11 inline-flex items-center justify-center gap-2 text-sm">
            <span>Masuk Manual</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </main>
    );
  }

  return (
    <StudioLoader
      variant="fullscreen"
      label="Menyambungkan Akun PowerPlay SSO…"
      caption="PowerPlay 3.0 · Photobooth & Galeri AI"
    />
  );
}

export default function SsoPage() {
  return (
    <Suspense
      fallback={
        <StudioLoader
          variant="fullscreen"
          label="Menyambungkan Akun PowerPlay SSO…"
          caption="PowerPlay 3.0 · Photobooth & Galeri AI"
        />
      }
    >
      <SsoExchangeContent />
    </Suspense>
  );
}
